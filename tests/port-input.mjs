import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdir,mkdtemp,realpath,rm,writeFile} from 'node:fs/promises'
import {registerHooks} from 'node:module'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'

const root=await realpath(await mkdtemp(join(process.env.TMPDIR,'ui-diff-ports-')))
process.env.UI_DIFF_HOME=join(root,'data')
process.env.UI_DIFF_TMP=join(root,'tmp')
const {connectionInput,localURL,records}=await import('../connection.mjs')

// Simulate only the Orca tab list. The system listener, owner checks, browser,
// workspace switching, confirmation and stored baseline are real.
const discover=new URL('../discover.mjs',import.meta.url).href
const hook=registerHooks({resolve(name,ctx,next){
  if(name!=='node:child_process'||ctx.parentURL!==discover)return next(name,ctx)
  const stub=[
    "import {execFile as run} from 'node:child_process'",
    "export const execFile=(exe,args,options,done)=>args[0]!=='browser'?run(exe,args,options,done):",
    "done(null,JSON.stringify({ok:true,result:{tabs:globalThis.fixtureTabs||[]}}))"
  ].join('\n')
  return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(stub)}
}})
const worker=await import('../worker.mjs')
hook.deregister()
after(()=>rm(root,{recursive:true,force:true}))

test('only a bare port opts into following an active tab',()=>{
  const local='http://127.0.0.1:3300/'
  assert.deepEqual(connectionInput(' 3300 '),{url:local,bare:true})
  for(const [input,url] of [
    ['3300/',local],['3300/exploration',local+'exploration'],
    ['localhost:5173','http://localhost:5173/'],['127.0.0.1:3300/chat',local+'chat'],
    ['[::1]:3000','http://[::1]:3000/'],['http://[::1]:3000/app','http://[::1]:3000/app'],
    [local+'#/graph',local+'#/graph'],['http://localhost','http://localhost/']
  ])assert.deepEqual(connectionInput(input),{url,bare:false})
  assert.throws(()=>localURL('3300'))
})

test('invalid ports, ambiguous URLs, credentials, queries and remote hosts stay out',()=>{
  for(const value of [null,{},0,'','-12','3300.5','0','65536','127.0.0.1:0','localhost:66000',
    'http://localhost:0/','http://localhost:','http://user@localhost:3300','http://127.1:3300/',
    '0.0.0.0:3300','https://localhost:3300','file:///index.html','example.org:3300','//localhost:3300',
    '3300/page?token=abc','localhost:3300?x=1','3300\\@example.org','3300\n/path','localhost:3300@site.net'])
    assert.throws(()=>connectionInput(value),/端口|地址/)
})

async function host(t,name){
  const w={id:'worktree:'+name,path:join(root,name),name,kind:'worktree'}
  const empty={id:'empty',path:join(root,'empty'),name:'Empty',kind:'folder'}
  for(const entry of [w,empty])await mkdir(entry.path,{recursive:true})
  let active=w,state,focus
  const actions={},ctx=()=>({workspaceId:active.id,displayName:active.name})
  worker.default({log(){},host:{async call(k){
    if(k==='workspace.list')return {workspaces:[w,empty]}
    if(k==='workspace.readContext')return ctx()
  }},events:{on(k,f){focus=f}},panels:{handle(n,f){actions[n]=f},post(k,s){state=s}}})
  t.after(()=>{worker.deactivate();delete globalThis.fixtureTabs})
  return {w,actions,connect:(value,token)=>actions.change({action:'connect',value,token,scopeId:state.scopeId}),
    async roundTrip(){active=empty;await focus({context:ctx()});active=w;return focus({context:ctx()})},
    async ready(){
      for(let i=0;i<300;i++){
        if(state?.ready&&!state.busy)return state
        if(state?.error)break
        await sleep(50)
      }
      assert.fail('Could not establish baseline: '+state?.error)
    }}
}
async function serve(t,path,port='0'){
  const proc=spawn('/usr/bin/python3',['-I','-B','-u','-m','http.server',port,'--bind','127.0.0.1'],{cwd:path})
  const site={requests:[],async stop(){
    if(proc.exitCode!==null||proc.signalCode)return
    const exit=once(proc,'exit')
    proc.kill()
    await exit
  }}
  t.after(site.stop)
  proc.stderr.on('data',line=>site.requests.push(String(line)))
  const [line]=await once(proc.stdout,'data',{signal:AbortSignal.timeout(6000)})
  site.port=/port (\d+)/.exec(String(line))[1]
  site.url='http://127.0.0.1:'+site.port+'/'
  return site
}
const options={skip:process.platform!=='darwin',timeout:50000}
test('port input validates the loaded route and locks consent to the exact page',options,async t=>{
  const app=await host(t,'external')
  const dir=join(root,'server')
  await mkdir(dir)
  await writeFile(join(dir,'explore.html'),'<title>Explore</title><button>Ready</button>')
  const site=await serve(t,dir)
  const url=site.url+'explore.html'
  const tab={worktreeId:app.w.id,active:true,loaded:true,url}
  await app.actions.view()
  for(const bad of [{active:false},{worktreeId:'not-this-project'},{loaded:false},{url:url+'?token=x'},
    {url:site.url+'logout'},{url:'http://127.0.0.1:1/chat'}]){
    globalThis.fixtureTabs=[{...tab,...bad}]
    assert.equal((await app.connect(site.port)).confirm.url,site.url)
  }
  globalThis.fixtureTabs=[tab]
  assert.equal((await app.connect(site.port+'/')).confirm.url,site.url)
  assert.equal((await app.connect(site.port+'/chat')).confirm.url,site.url+'chat')
  const {confirm}=await app.connect(site.port)
  assert.equal(confirm.url,url)
  // Orca checks the original return value, before JSON.stringify can strip undefined keys.
  assert.deepEqual(confirm,JSON.parse(JSON.stringify(confirm)))
  assert.ok((await app.connect(site.url,confirm.token)).actionError)
  assert.deepEqual(site.requests,[])
  globalThis.fixtureTabs=[{...tab,url:site.url+'other'}]
  await app.connect(confirm.url,confirm.token)
  const baseline=await app.ready()
  assert.deepEqual(baseline.urls,[url])
  assert.deepEqual((await app.actions.project()).urls,[url])
  const restored=await app.roundTrip()
  assert.equal(restored.url,url)
  assert.equal(restored.sessionId,baseline.sessionId)
})

test('selecting the auto-detected port pins it across outages, new owners and sibling apps',options,async t=>{
  const app=await host(t,'pinned')
  await writeFile(join(app.w.path,'index.html'),'<title>First</title><button>Preview</button>')
  const first=await serve(t,app.w.path)
  await app.actions.view()
  await app.ready()
  await app.connect(first.port)
  const selected=await app.ready()
  assert.equal((await records(app.w.path))[0].mode,'manual')
  const other=await serve(t,app.w.path)
  assert.deepEqual((await app.actions.project()).urls.sort(),[first.url,other.url].sort())
  await first.stop()
  assert.equal((await app.actions.health()).offline,true)
  const offline=await app.roundTrip()
  assert.equal(offline.offline,true)
  assert.equal(offline.sessionId,selected.sessionId)
  assert.deepEqual(other.requests,[])
  const replacement=await serve(t,app.w.path,first.port)
  const answer=await app.actions.change({action:'reconnect'})
  assert.equal(answer.confirm.changed,true)
  assert.equal(answer.confirm.url,first.url)
  assert.deepEqual(replacement.requests,[])
  await app.connect(other.port)
  const switched=await app.ready()
  assert.equal(switched.url,other.url)
  assert.notEqual(switched.sessionId,selected.sessionId)
  assert.equal((await app.roundTrip()).url,other.url)
})

test('choosing a static preview or its subpage keeps the managed server and allows a new port on return',options,async t=>{
  const app=await host(t,'static')
  await writeFile(join(app.w.path,'index.html'),'<title>Home</title><button>Home</button>')
  await writeFile(join(app.w.path,'page.html'),'<title>Page</title><button>Page</button>')
  await app.actions.view()
  const base=await app.ready()
  const port=new URL(base.url).port
  await app.connect(port)
  await app.ready()
  assert.equal((await records(app.w.path))[0].mode,'static')
  await app.connect('localhost:'+port+'/page.html')
  const page=await app.ready()
  assert.equal(page.url,base.url+'page.html')
  assert.equal(page.managed,true)
  assert.equal((await records(app.w.path))[0].mode,'static')
  await app.roundTrip()
  const restored=await app.ready()
  assert.notEqual(new URL(restored.url).port,port)
  assert.equal(new URL(restored.url).pathname,'/page.html')
  assert.equal(restored.sessionId,page.sessionId)
})

test('bare port follows visible navigation, tracks each path, and an explicit address narrows it',options,async t=>{
  const app=await host(t,'navigation')
  const dir=join(root,'multi')
  await mkdir(dir)
  await writeFile(join(dir,'index.html'),`<title>Home</title>
    <nav><a href="/terms.html">Terms</a><a href="/terms.html">Again</a>
    <a href="/missing">Not found</a><a href="/logout">Exit</a><a href="/admin">Admin</a>
    <a href="/login">Login</a><a href="/other?secret=1">Query</a>
    <a href="/hidden" hidden>Hidden</a><a href="/dl" download>Download</a>
    <a href="https://example.org/external">External</a></nav>
    <aside><a href="/data.html">Data</a></aside><a href="/unlisted">Content</a>`)
  for(const name of ['terms','data','tab'])await writeFile(join(dir,name+'.html'),'<button>'+name+'</button>')
  const site=await serve(t,dir)
  await app.actions.view()
  globalThis.fixtureTabs=[{worktreeId:app.w.id,active:false,loaded:true,url:site.url+'tab.html'}]
  const {confirm}=await app.connect(site.port)
  assert.equal(confirm.tracking,'site')
  await app.connect(confirm.url,confirm.token)
  const first=await app.ready()
  const urls=['','tab.html','terms.html','data.html'].map(path=>site.url+path)
  assert.deepEqual(first.checked,urls)
  assert.equal(first.newViews.length,4)
  assert.equal(new Set(first.newViews).size,4)
  assert.doesNotMatch(site.requests.join(' '),/GET \/(?:logout|admin|login|other|hidden|dl|unlisted|external)/)
  await writeFile(join(dir,'terms.html'),'<button>Updated</button>')
  await writeFile(join(dir,'data.html'),'<button>Updated</button>')
  await app.actions.change({action:'refresh',scopeId:first.scopeId})
  const next=await app.ready()
  assert.deepEqual(next.views.filter(v=>v.changed).map(v=>v.url),urls.slice(2))
  assert.equal((await app.roundTrip()).tracking,'site')
  await rm(join(dir,'data.html'))
  await writeFile(join(dir,'terms.html'),'<button>Changed again</button>')
  await app.actions.change({action:'refresh'})
  const partial=await app.ready()
  assert.deepEqual(partial.views.filter(v=>v.changed).map(v=>v.url),[urls[2]])
  assert.deepEqual(partial.issues.map(i=>i.path),['/data.html'])
  await writeFile(join(dir,'data.html'),'<button>Updated</button>')
  await app.connect(site.port+'/')
  const page=await app.ready()
  assert.equal(page.tracking,'page')
  assert.deepEqual(page.checked,[site.url])
  assert.equal((await app.roundTrip()).tracking,'page')
  const again=await app.connect(site.port)
  assert.equal(again.confirm.tracking,'site')
  await app.connect(again.confirm.url,again.confirm.token)
  assert.deepEqual((await app.ready()).checked,urls)
})
