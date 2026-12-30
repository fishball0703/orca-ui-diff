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

test('a pinned WebGL graph renders real pixels without retrying the project URL', {timeout:30000},async t=>{
  const {PNG}=require('pngjs')
  const root=fs.mkdtempSync(join(process.env.TMPDIR,'browser-canvas-'))
  let visits=0
  const server=createServer((req,res)=>{
    if(req.url!=='/graph')return res.writeHead(404).end()
    visits++
    res.writeHead(200,{'content-type':'text/html'}).end(`<!doctype html>
      <style>body{margin:0}</style><canvas width="80" height="40"></canvas>
      <script>
        const gl=document.querySelector('canvas').getContext('webgl2',{preserveDrawingBuffer:true})
        gl.clearColor(1,0,0,1)
        gl.clear(gl.COLOR_BUFFER_BIT)
      </script>`)
  })
  t.after(()=>{server.close();fs.rmSync(root,{recursive:true,force:true})})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const url='http://127.0.0.1:'+server.address().port+'/graph'
  const take=(out,base)=>capture({url,out:join(root,out),profile:{width:800,height:500},
    pages:[{url,tag:'',singlePage:true,base}]})
  await take('first')
  const image=PNG.sync.read(fs.readFileSync(join(root,'first','desktop.png')))
  const pixel=(x,y)=>image.data.readUInt32BE((y*image.width+x)*4)
  assert.equal(pixel(0,0),0xff0000ff)
  assert.equal(pixel(79,39),0xff0000ff)
  assert.equal(pixel(80,40),0xffffffff)
  const again=await take('second',join(root,'first'))
  assert.equal(again.views[0].comparable,true)
  assert.equal(again.views[0].changed,0)
  assert.equal(visits,2)
})

for(const engine of ['auto','webkit'])test(engine+' captures decoded badges and stable small edits in one navigation',{
  skip:engine==='webkit' && process.platform!=='darwin',timeout:30000
},async t=>{
  const root=fs.mkdtempSync(join(process.env.TMPDIR,'late-badges-'))
  let phase=0,visits=0
  const server=createServer((req,res)=>{
    if(req.url==='/tick')return setTimeout(()=>res.end('ok'),35)
    if(req.url==='/badge.svg'){
      const send=()=>res.writeHead(200,{'Content-Type':'image/svg+xml'}).end(
        '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><circle cx="10" cy="10" r="9" fill="blue"/></svg>')
      return phase===1?setTimeout(send,580):send()
    }
    if(req.url!=='/')return res.writeHead(404).end()
    visits++
    // Offscreen WebKit throttles page timers. Drive real changes via the server.
    if(phase===3)return res.writeHead(200,{'Content-Type':'text/html'}).end(`<!doctype html>
      <body><script>async function tick(){for(let n=1;n<=60;n++){await fetch('/tick');document.body.textContent='frame '+n}}tick()</script></body>`)
    res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'}).end(`<!doctype html>
      <style>body{margin:0}img{position:absolute;left:60px}</style>
      <div style="position:absolute;left:250px;top:60px">${phase===2?'B':'A'}</div>
      <div style="position:absolute;left:460px;top:80px;width:1px;height:8px;background:${phase===2?'#111':'#fff'}"></div>
      <script>
        setTimeout(()=>{for(let i=0;i<${phase===2?3:4};i++){
          const img=new Image(20,20);img.style.top=(70+90*i)+'px'
          img.src='/badge.svg'; document.body.append(img)
        }},120)
      </script>`)
  })
  t.after(()=>{server.close();fs.rmSync(root,{recursive:true,force:true})})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const url='http://127.0.0.1:'+server.address().port+'/'
  async function take(n){
    phase=n
    const result=await capture({url,engine,out:join(root,'s'+n),profile:{width:800,height:500},
      pages:[{url,singlePage:true,tag:'',base:n?join(root,'s0'):null}],extend:async()=>{}})
    return result.views[0]
  }
  await take(0)
  assert.equal((await take(1)).changed,0)
  const edits=await take(2)
  assert.equal(edits.regions.length,3)
  assert.ok(edits.regions.some(r=>r.w===1 && r.h===8))
  await assert.rejects(take(3),/预览地址仍在加载/)
  assert.equal(fs.existsSync(join(root,'s3','desktop.png')),false)
  assert.equal(visits,4)
})
