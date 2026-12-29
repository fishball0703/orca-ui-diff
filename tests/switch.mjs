import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'

// Only the Orca host is simulated. Two actual processes own the preview ports,
// and the production browser, file watcher and review store run unchanged.
test('workspace focus isolates captures, paused reviews and reused ports',{
  skip:process.platform!=='darwin' && 'macOS listener discovery', timeout:120000
},async t=>{
  assert.ok(process.env.TMPDIR)
  const dir=await mkdtemp(join(process.env.TMPDIR,'ui-diff-switch-'))
  const old={},cache=join(dir,'cache'),tmp=join(dir,'tmp')
  const servers=[]
  let plugin
  for(const [key,value] of Object.entries({UI_DIFF_HOME:cache,UI_DIFF_TMP:tmp,TMPDIR:tmp})){
    old[key]=process.env[key]
    process.env[key]=value
  }
  async function stop(site){
    if(site.proc.exitCode!==null || site.proc.signalCode!==null)return
    const exited=once(site.proc,'exit')
    site.proc.kill()
    await exited
  }
  t.after(async()=>{
    await plugin?.deactivate()
    await Promise.all(servers.map(stop))
    for(const [key,value] of Object.entries(old)){
      if(value===undefined)delete process.env[key]
      else process.env[key]=value
    }
    await rm(dir,{recursive:true,force:true})
  })
  await mkdir(tmp)
  const [a,b]=['A','B'].map(name=>({
    name,path:join(dir,name),hostId:'local',kind:'worktree',id:'worktree:'+name
  }))
  async function paint(w,color){
    const width=w===a?80:120
    await writeFile(join(w.path,'index.html'),'<!doctype html><title>'+w.name+'</title>'+
      '<style>body{margin:0}main{width:'+width+'px;height:40px;background:'+color+'}</style><main></main>')
  }
  async function serve(w,port='0'){
    const proc=spawn('/usr/bin/python3',['-B','-u','-m','http.server',port,'--bind','127.0.0.1'],
      {cwd:w.path,stdio:['ignore','pipe','pipe']})
    const site={proc,requests:0}
    servers.push(site)
    proc.stderr.on('data',chunk=>{if(String(chunk).includes('GET / HTTP'))site.requests++})
    const [line]=await once(proc.stdout,'data',{signal:AbortSignal.timeout(8000)})
    site.port=/port (\d+)/.exec(String(line))?.[1]
    assert.ok(site.port,String(line))
    site.url='http://127.0.0.1:'+site.port+'/'
    return site
  }
  for(const w of [a,b]){
    await mkdir(w.path)
    await writeFile(join(w.path,'package.json'),JSON.stringify({name:'fixture',scripts:{dev:'vite'}}))
    await paint(w,w===a?'red':'blue')
  }
  const first=await serve(a),other=await serve(b)
  const handlers=new Map(),events=new Map(),completed=[]
  let current=a,state
  const context=()=>({workspaceId:current.id,displayName:current.name,branch:'main',terminals:[]})
  const focus=(w,terminals=[])=>{
    current=w
    return events.get('workspace.changed')({context:{...context(),terminals}})
  }
  const change=(action,value)=>handlers.get('change')({action,value,scopeId:state.scopeId})
  async function until(test,message){
    const end=Date.now()+18000
    while(Date.now()<end){
      if(test())return state
      await sleep(30)
    }
    assert.fail(message+' '+JSON.stringify(state)?.slice(0,700))
  }
  const ready=(w,extra=()=>true)=>until(()=>state?.workspace===w.name && state.ready &&
    !state.busy && !state.offline && state.title===w.name && extra(state),'Expected '+w.name)
  async function pair(version){
    let text=''
    for(;;){
      const part=await handlers.get('review.data')({version,offset:text.length})
      assert.ok(part)
      text+=part.part
      if(!part.more)break
    }
    return JSON.parse(text).DATA.rows[0].pair
  }
  plugin=await import('../worker.mjs')
  assert.equal((await import('../runtime.mjs')).data,cache)
  assert.equal((await import('../machine.mjs')).childEnv.TMPDIR,tmp)
  plugin.default({
    panels:{handle(name,fn){handlers.set(name,fn)},post(name,s){
      if(name!=='visual.state')return
      state=structuredClone(s)
      if(state.ready && !state.busy)completed.push({workspace:s.workspace,title:s.title})
    }},
    events:{on(name,fn){events.set(name,fn);return {dispose(){events.delete(name)}}}},
    host:{async call(name){
      if(name==='workspace.readContext')return context()
      if(name==='workspace.list')return {workspaces:[a,b]}
      if(name==='statusBar.update')return {}
      throw Error('Unexpected host call '+name)
    }},
    log(){}
  })
  await handlers.get('view')()
  const initial=await ready(a)
  assert.equal(initial.url,first.url)
  assert.equal(initial.views[0].comparable,false)
  assert.ok(events.has('workspace.changed'),'worker must subscribe to workspace focus changes')
  const requests=first.requests
  await focus(a,[{id:'terminal',title:'renamed'}])
  await sleep(850)
  assert.equal(state.version,initial.version)
  assert.equal(first.requests,requests,'a terminal change must not trigger capture')

  // Both fixture workspaces explicitly opt into watching. Reopening a
  // workspace must preserve its own choice and catch up only when enabled.
  assert.equal(initial.paused,true)
  assert.equal((await change('pause')).paused,false)
  await ready(a)
  const watchedRequests=first.requests
  await focus(b)
  const bBase=await ready(b)
  assert.equal(bBase.url,other.url)
  assert.equal(bBase.views[0].comparable,false,'B has its own initial baseline')
  await paint(a,'green')
  await sleep(1000)
  assert.equal(state.version,bBase.version)
  assert.equal(first.requests,watchedRequests,'background A should not be captured')
  assert.equal(bBase.paused,true)
  assert.equal((await change('pause')).paused,false)
  const bWatched=await ready(b)
  await paint(b,'orange')
  const bDiff=await ready(b,s=>s.version>bWatched.version && s.views[0]?.changed===4800)
  assert.equal(bDiff.views[0].comparable,true)

  await focus(a)
  const aDiff=await ready(a,s=>s.views[0]?.changed===3200)
  assert.ok(aDiff.sessionId)
  const original=await pair(aDiff.version)
  await change('pause')
  assert.equal(state.paused,true)
  await focus(b)
  await ready(b,s=>s.views[0]?.changed===4800)
  assert.equal(state.paused,false)
  await paint(a,'purple')
  const pausedRequests=first.requests

  // Leave during a real HTTP capture. A subsequent focus burst must invalidate
  // all pending B work before it can publish into A's restored review.
  const previous=other.requests
  await change('refresh')
  await until(()=>other.requests>previous,'B did not request its preview')
  const updates=[focus(a),focus(b),focus(a)]
  await Promise.all(updates)
  const restored=await ready(a,s=>s.paused)
  assert.equal(restored.sessionId,aDiff.sessionId)
  assert.deepEqual(await pair(restored.version),original)
  const mark=completed.length
  await sleep(1200)
  assert.ok(completed.slice(mark).every(s=>s.workspace==='A' && s.title==='A'))
  assert.equal(first.requests,pausedRequests,'paused A must restore without a new screenshot')
  await change('refresh')
  const purple=await ready(a,s=>s.version>restored.version)
  const updated=await pair(purple.version)
  assert.equal(updated[0],original[1],'manual refresh must compare to the last green frame')
  assert.notEqual(updated[1],original[1],'manual refresh must capture purple')
  const total=await change('compare','total')
  assert.equal(total.mode,'total')
  assert.deepEqual(await pair(total.version),[original[0],updated[1]],'total keeps the original red baseline')
  assert.deepEqual(purple.rounds.map(r=>r.count),[1,1])
  assert.ok(!purple.rounds.some(r=>r.id===bDiff.rounds[0].id))
  await change('compare','recent')

  // B now owns A's old port. Even an explicit refresh on A must not read B.
  await stop(first)
  await stop(other)
  const reused=await serve(b,first.port)
  await handlers.get('health')()
  await change('refresh')
  await until(()=>!state.busy && (state.offline || state.error || state.idle || state.url!==first.url),
    'A should reject a preview now owned by B')
  assert.equal(reused.requests,0)
  assert.ok(completed.every(s=>s.workspace===s.title),'a screenshot must match its workspace')
  await focus(b)
  const rebound=await ready(b,s=>s.url===reused.url && s.views[0]?.changed===4800)
  assert.equal(rebound.views[0].comparable,true,'B keeps its own baseline on the new port')
})
