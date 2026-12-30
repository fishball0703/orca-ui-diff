import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,writeFile,rm} from 'node:fs/promises'
import {once} from 'node:events'
import {createServer} from 'node:http'
import {join} from 'node:path'
import engine from '../capture.cjs'

async function fixture(t,serve){
  const dir=await mkdtemp(join(process.env.TMPDIR,'ui-diff-pinned-'))
  const seen=[]
  const server=createServer((req,res)=>{
    seen.push(req.url)
    res.setHeader('Content-Type','text/html; charset=utf-8')
    serve(req.url,res)
  })
  t.after(async()=>{server.close();await rm(dir,{force:true,recursive:true})})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  return {dir,seen,origin:'http://127.0.0.1:'+server.address().port}
}

test('a pinned URL never adds report files, sibling tabs or routes, and a login does not replace its baseline',
  {timeout:45000},async t=>{
    let login=true, color='red'
    const {dir,seen,origin}=await fixture(t,(path,res)=>{
      if(login)return res.end('<form><input type="password"><button>登录</button></form>')
      res.end('<!doctype html><style>body{margin:0}main{width:80px;height:40px;background:'+color+'}</style><main></main>')
    })
    process.env.UI_DIFF_HOME=join(dir,'cache')
    process.env.UI_DIFF_TMP=join(dir,'tmp')
    const {prepare}=await import('../runtime.mjs')
    const {compareProject}=await import('../live.mjs')
    await prepare()
    await writeFile(join(dir,'singapore-ontology-assessment.html'),'<title>Report</title>')
    await writeFile(join(dir,'App.tsx'),'<Route path="/other" element={<Other/>} />')
    const url=origin+'/exploration'
    const source={path:dir,url,seeds:[url,origin+'/sibling'],singlePage:true,baseOrigin:origin}
    const check=()=>compareProject(source,['App.tsx'],new AbortController().signal)
    await assert.rejects(check(),/预览地址.*登录/)
    login=false
    const first=await check()
    assert.deepEqual(first.urls,[url])
    assert.deepEqual(first.checked,[url])
    assert.equal(first.views[0].comparable,false)
    login=true
    await assert.rejects(check(),/预览地址.*登录/)
    login=false
    color='blue'
    const second=await check()
    assert.deepEqual(second.views.map(v=>[v.path,v.changed]),[['/exploration',3200]])
    assert.ok(seen.every(path=>['/exploration','/favicon.ico'].includes(path)),seen.join(' '))
  })

for(const engineName of ['auto','webkit'])test(engineName+' checks the rendered route of pinned pages without exposing redirect queries',{
  skip:engineName==='webkit' && process.platform!=='darwin',timeout:50000
},async t=>{
  const {dir,seen,origin}=await fixture(t,(path,res)=>{
    const redirect=location=>res.writeHead(302,{location}).end()
    if(path==='/blocked')return redirect('/login?next=private')
    if(path==='/auth-required')return res.writeHead(401).end()
    if(path==='/spa')return res.end('<script>history.replaceState(null,"","/different")</script>')
    if(path==='/hash')return res.end('<script>location.hash="#/sign-in"</script>')
    if(path==='/auth-form' || path==='/ordinary')return res.end('<form><input type="password"><button>Sign in</button></form>')
    if(path==='/normal')return redirect('/normal/')
    res.end('<button>Explore</button><form hidden><input type="password"><button>Login</button></form>'+
      '<form><input type="password"><button>Save</button></form>')
  })
  const pages=['/blocked','/auth-required','/spa','/hash#/exploration','/auth-form','/normal','/ordinary','/hash-ok#/exploration']
    .map((path,i)=>({url:origin+path,tag:'p'+String(i).padStart(8,'0')+'-',singlePage:path!=='/ordinary'}))
  const result=await engine.capture({engine:engineName,url:origin,out:join(dir,'out'),pages,profile:{width:800,height:500}})
  assert.deepEqual(result.checked,pages.slice(5).map(p=>p.url))
  assert.deepEqual(result.issues.map(i=>i.path),['/blocked','/auth-required','/spa','/hash','/auth-form'])
  for(const issue of result.issues){
    assert.match(issue.error,issue.path==='/spa'?/跳转/:/登录/)
    assert.doesNotMatch(issue.error,/private/)
  }
  assert.ok(!seen.some(path=>path.startsWith('/login')))
  assert.ok(result.views[0].elements.some(e=>e[0]==='Explore'))
})

for(const engineName of ['auto','webkit'])test(engineName+' waits for a central SPA loader before committing a screenshot',{
  skip:engineName==='webkit' && process.platform!=='darwin',timeout:30000
},async t=>{
  const {dir,origin}=await fixture(t,(path,res)=>res.end(`<title>Loading</title>
    <img style="position:fixed;top:40%;left:40%;height:100px;width:200px" src="/project-loader.svg">
    <span aria-busy="true" style="position:absolute;top:0;width:20px;height:20px"></span>
    <script>setTimeout(()=>{document.querySelector('img').remove();document.title='Loaded'},950)</script>`))
  const url=origin+'/exploration'
  const result=await engine.capture({engine:engineName,url,out:join(dir,'out'),pages:[{url,tag:'',singlePage:true}],tmpdir:dir},new AbortController().signal)
  assert.equal(result.title,'Loaded')
})
