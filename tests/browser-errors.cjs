'use strict'

const {test}=require('node:test')
const assert=require('node:assert/strict')
const {createServer}=require('node:http')
const {once}=require('node:events')
const fs=require('node:fs')
const {join}=require('node:path')
const {capture}=require('../capture.cjs')

for(const engine of ['auto','webkit'])test(engine+' excludes broken script graphs from captures and keeps the last good frame', {
  skip:engine==='webkit' && process.platform!=='darwin', timeout:45000
},async t=>{
  const root=fs.mkdtempSync(join(process.env.TMPDIR,'browser-errors-'))
  t.after(()=>fs.rmSync(root,{force:true,recursive:true}))
  const app='<div id="app"></div><script type="module" src="/main.js"></script>'
  const pages={
    '/':app,
    '/missing-import':'<script type="module" src="/entry"></script>',
    '/inline':'<script type="module">import "/broken.vue"</script>',
    '/fallback':'<script type="module" src="/blank"></script>',
    '/syntax':'<script type="module" src="/syntax.js"></script>',
    '/classic':'<script src="/missing.js"></script>',
    '/blank':'<div id="app"></div>',
    '/optional':'<img src="/missing.png"><link rel="modulepreload" href="/missing.js">'+
      '<script src="http://127.0.0.1:1/external.js"></script>'+
      '<script>fetch("/missing.js");import("/broken.vue").catch(()=>{})</script>'+app
  }
  let broken=false
  const server=createServer((req,res)=>{
    const js=(text,status=200)=>res.writeHead(status,{'content-type':'text/javascript'}).end(text)
    if(req.url in pages)return res.writeHead(200,{'content-type':'text/html'}).end('<!doctype html>'+pages[req.url])
    if(req.url==='/main.js')return broken ? js('private compiler details',500)
      : js('document.getElementById("app").innerHTML="<button>Save</button>"')
    if(req.url==='/entry')return js('import "/missing.js"')
    if(req.url==='/broken.vue')return js('private compiler details',500)
    if(req.url==='/syntax.js')return js('export const syntaxError = {')
    res.writeHead(404).end()
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const origin='http://127.0.0.1:'+server.address().port
  const url=origin+'/', out=join(root,'last')
  const take=options=>capture({engine,url,out,profile:{width:800,height:500},...options})
  const first=await take()
  assert.equal(first.views[0].elements[0][0],'Save')
  const saved=fs.readFileSync(join(out,'desktop.png'))
  broken=true
  await assert.rejects(take(),/本地预览.*脚本/)
  assert.ok(fs.readFileSync(join(out,'desktop.png')).equals(saved))
  broken=false
  const restored=await take({out:join(root,'restored'),base:out})
  assert.equal(restored.views[0].changed,0)
  const mixed=await take({out:join(root,'mixed'),pages:Object.keys(pages).filter(path=>path!=='/').map((path,i)=>({
    url:origin+path,tag:'p'+String(i).padStart(8,'0')+'-'
  }))})
  assert.deepEqual(mixed.issues.map(i=>i.path),['/missing-import','/inline','/fallback','/syntax','/classic'])
  for(const issue of mixed.issues){
    assert.match(issue.error,/本地预览.*脚本/)
    assert.doesNotMatch(issue.error,/private/)
  }
  assert.deepEqual(mixed.checked,[origin+'/blank',origin+'/optional'])
  assert.equal(mixed.views[1].elements[0][0],'Save')
})
