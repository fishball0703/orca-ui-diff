// Optional real Docker Desktop smoke test. Point to a local image with Node.
// Does not pull an image, start the image's own app or touch the active workspace.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtemp,mkdir,writeFile,rm,realpath,symlink} from 'node:fs/promises'
import {join} from 'node:path'
import {homedir} from 'node:os'
import {setTimeout as sleep} from 'node:timers/promises'
import {randomUUID} from 'node:crypto'
const image=process.argv[2]
assert.ok(image && !image.startsWith('-'),'Pass a local Node image, e.g. node:22-alpine')
const tmp=await realpath(await mkdtemp(join(process.env.TMPDIR,'ui-diff-container-')))
const service='ui-diff-web-'+randomUUID().slice(0,10)
const socket=join(homedir(),'.docker/run/docker.sock')
const docker=(...args)=>execFileSync('docker',['--host','unix://'+socket,...args],{encoding:'utf8',timeout:20000}).trim()
const [a,b]=['Mounted','Separate'].map(name=>({id:name,kind:'folder',path:join(tmp,name),name}))
let container,port,active=a,worker,focus,state
const actions={}
const ctx=()=>({workspaceId:active.id,displayName:active.name})
const change=(action,value,token)=>actions.change({action,value,token,scopeId:state.scopeId})
const switchTo=async w=>{active=w;await focus({context:ctx()})}
async function ready(){
  for(let i=0;i<500;i++){
    if(state?.error)throw Error(state.error)
    if(state?.ready&&!state.busy){assert.deepEqual(state.issues,[]);return state}
    await sleep(70)
  }
  throw Error('No capture '+JSON.stringify(state).slice(0,350))
}
async function paint(color){
  await writeFile(join(a.path,'site.html'),'<title>Container</title><style>body{margin:0}main{width:80px;height:40px;background:'+color+'}</style><main></main>')
}
const server=`require('node:http').createServer((req,res)=>{
 console.log(req.url)
 res.setHeader('Content-Type','text/html')
 if(req.url==='/')return res.end('<nav><a href="/exploration">Graph</a><a href="/analysis">Analysis</a></nav>')
 if(req.url==='/analysis')return res.end('<h1>Analysis</h1>')
 if(req.url!=='/exploration'){res.writeHead(404).end();return}
 res.end(require('node:fs').readFileSync('/app/src/site.html'))
}).listen(3000,'0.0.0.0')`
async function start(){
  container=docker('run','--rm','--pull=never','-d','--name',service,'--cap-drop','ALL','--read-only',
    '-p','127.0.0.1:'+(port||'')+':3000','--mount','type=bind,source='+a.path+',target=/app/src,readonly',
    '--entrypoint','node',image,'-e',server)
  port=docker('port',container,'3000/tcp').split(':').at(-1)
  assert.match(port,/^\d+$/)
  await sleep(900)
}
function stop(){
  if(container){docker('rm','-f',container);container=null}
}
try{
  await Promise.all([a,b].map(w=>mkdir(w.path)))
  await writeFile(join(b.path,'report.html'),'<title>Report</title>')
  await symlink(tmp,join(tmp,'alias'))
  process.env.UI_DIFF_HOME=join(tmp,'alias','data')
  process.env.UI_DIFF_TMP=join(tmp,'scratch')
  worker=await import('../worker.mjs')
  const {ownerFor,discoverSites}=await import('../discover.mjs')
  await paint('red')
  await start()
  const url='http://127.0.0.1:'+port+'/exploration'
  const first=await ownerFor(url)
  assert.equal(first?.docker?.id,container)
  assert.equal((await discoverSites(a))[0]?.url,new URL(url).origin+'/')
  assert.deepEqual(await discoverSites(b),[])
  console.log('PASS Docker Desktop ownership + source mount discovery')
  worker.default({log(){},host:{async call(n){
    if(n==='workspace.readContext')return ctx()
    if(n==='workspace.list')return {workspaces:[a,b]}
  }},panels:{post(n,s){state=s},handle(n,f){actions[n]=f}},events:{on(n,f){focus=f}}})
  await actions.view()
  const firstView=await ready()
  assert.equal(firstView.hasBase,false)
  await switchTo(b)
  assert.ok(state.idle)
  const preview=await change('connect',url)
  assert.equal(preview.confirm.service,service)
  assert.ok(!docker('logs',container).includes('/exploration'))
  const wrong=await change('connect',url+'-other',preview.confirm.token)
  assert.ok(wrong.actionError)
  await change('connect',url,preview.confirm.token)
  const base=await ready()
  assert.deepEqual(base.urls,[url])
  assert.equal(base.hasBase,false)
  console.log('PASS explicit binding limited to /exploration')
  await paint('blue')
  await change('refresh')
  const diff=await ready()
  assert.equal(diff.views[0].changed,3200)
  assert.equal(diff.views[0].regions.length,1)
  assert.ok(diff.review)
  assert.ok(!docker('logs',container).includes('report.html'))
  await switchTo(a)
  assert.equal((await ready()).sessionId,firstView.sessionId)
  await switchTo(b)
  assert.equal((await ready()).sessionId,diff.sessionId)
  await change('refresh')
  assert.equal((await ready()).sessionId,diff.sessionId)
  console.log('PASS actual screenshot diff 80x40, unchanged refresh + workspace isolation')
  stop()
  await start()
  assert.notEqual(container,first.docker.id)
  assert.equal((await actions.health()).offline,true)
  const check=await change('reconnect')
  assert.equal(check.confirm?.changed,true)
  assert.equal(docker('logs',container),'')
  await change('connect',url,check.confirm.token)
  const renewed=await ready()
  assert.equal(renewed.hasBase,false)
  assert.notEqual(renewed.sessionId,diff.sessionId)
  console.log('PASS same port, new container requires confirmation before capture')
  const site=await change('connect',port)
  if(site.confirm){
    assert.equal(site.confirm.tracking,'site')
    await change('connect',site.confirm.url,site.confirm.token)
  }
  const multi=await ready()
  assert.equal(multi.tracking,'site')
  assert.deepEqual(multi.views.map(v=>v.path).sort(),['/','/analysis','/exploration'])
  await paint('red')
  await change('refresh')
  const edited=await ready()
  assert.deepEqual(Object.fromEntries(edited.views.map(v=>[v.path,v.changed])),
    {'/':0,'/analysis':0,'/exploration':3200})
  console.log('PASS bare port discovers 3 pages, only /exploration changed (3200 pixels)')
}finally{
  worker?.deactivate()
  stop()
  await rm(tmp,{recursive:true,force:true})
}
