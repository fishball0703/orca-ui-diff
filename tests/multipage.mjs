import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'

// Use the actual macOS listener discovery, filesystem watcher, Chromium and
// review server. The simulated host only provides the focused workspace.
async function startWorker(dir,root,generation) {
  const machine = new URL('../machine.mjs',import.meta.url).href
  const runtime = new URL('../runtime.mjs',import.meta.url).href
  const fixture = `
    export * from ${JSON.stringify(machine)}
    import { childEnv as defaults } from ${JSON.stringify(machine)}
    export const data = ${JSON.stringify(dir)}
    export const childEnv = { ...defaults, TMPDIR:data }
  `
  const hook=registerHooks({
    resolve(specifier,ctx,resolve) {
      if (specifier==='./machine.mjs' && ctx.parentURL===runtime)
        return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(fixture)}
      return resolve(specifier,ctx)
    }
  })
  let worker
  try {
    worker=await import('../worker.mjs?restart='+generation)
    assert.equal((await import(runtime)).live,join(dir,'live'))
  } finally { hook.deregister() }

  const handlers=new Map(), workspace={id:'worktree:'+root,path:root,kind:'worktree',hostId:'local',name:'Three Pages'}
  let state,status
  worker.default({
    panels:{
      handle(name,fn) { handlers.set(name,fn) },
      post(name,next) { if (name==='visual.state') state=structuredClone(next) }
    },
    host:{async call(method,data) {
      if (method==='workspace.readContext') return {workspaceId:workspace.id,displayName:workspace.name}
      if (method==='workspace.list') return {workspaces:[workspace]}
      if (method==='statusBar.update') { status=data; return {} }
      throw Error('Unexpected host method: '+method)
    }},
    log() {}
  })
  return {
    handlers, stop:worker.deactivate, status:()=>status,
    async finished(after=0,check=()=>true) {
      const deadline=Date.now()+35000
      while(Date.now()<deadline) {
        assert.ok(!state?.error,state?.error)
        if (state?.ready && !state.busy && state.version>after && check(state)) return state
        await sleep(50)
      }
      assert.fail('Expected a completed capture after '+after+'; last status: '+status)
    }
  }
}

const runRoot=await mkdtemp(join(process.env.TMPDIR,'ui-diff-multipage-'))
after(()=>rm(runRoot,{recursive:true,force:true}))

test('automatic multi-page discovery, selective capture, restart and partial failures', {
  timeout:150000, skip:process.platform!=='darwin' && 'macOS listener discovery'
},async t=>{
  assert.ok(process.env.TMPDIR,'TMPDIR is required')
  const dir=runRoot
  const root=join(dir,'site'), cache=join(dir,'cache')
  let app,server
  t.after(async()=>{
    app?.stop()
    if (server?.pid && server.exitCode===null && !server.signalCode) {
      const done=once(server,'exit')
      server.kill()
      await done
    }

  })
  await mkdir(root)
  const paint=(name,color)=>writeFile(join(root,name+'.css'),
    'body{margin:0}main{width:80px;height:40px;background:'+color+'}')
  for (const name of ['index','pricing','about']) {
    await paint(name,'red')
    await writeFile(join(root,name+'.html'),
      '<!doctype html><title>'+name+'</title><link rel="stylesheet" href="'+name+'.css"><main></main>')
  }

  // Python picks an unused loopback port. No manual connect action is invoked.
  server=spawn('/usr/bin/python3',['-u','-m','http.server','0','--bind','127.0.0.1'],{
    cwd:root,stdio:['ignore','pipe','ignore'],env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}
  })
  const [line]=await once(server.stdout,'data',{signal:AbortSignal.timeout(8000)})
  const port=/port (\d+)/.exec(String(line))?.[1]
  assert.ok(port,String(line))
  const home='http://127.0.0.1:'+port+'/', pricing=home+'pricing.html', about=home+'about.html'
  const all=[home,pricing,about].sort()
  const compare=(state,changed)=>{
    assert.deepEqual(state.views.filter(v=>v.changed).map(v=>v.url).sort(),
      changed.flatMap(url=>[url,url]).sort())
    for(const url of changed) {
      const pair=state.views.filter(v=>v.url===url)
      assert.deepEqual(pair.map(v=>v.width),[1440,390])
      assert.ok(pair.every(v=>v.comparable && v.changed===3200))
    }
    if (changed.length) assert.ok(state.review && !state.sampleQueue,state.detailError)
  }
  await sleep(600)
  app=await startWorker(cache,root,1)
  await app.handlers.get('view')()
  const first=await app.finished()
  assert.equal(first.demo,false)
  assert.deepEqual([...first.urls].sort(),all)
  assert.deepEqual([...first.checked].sort(),all)
  assert.equal(first.views.length,3)
  assert.ok(first.views.every(v=>v.id.endsWith('desktop') && v.width===1440 && v.height===900 && !v.comparable))
  compare(first,[])

  // A saved opt-in applies on every page, and survives the worker restart.
  const result=await app.handlers.get('change')({action:'profile',
    value:{width:1440,height:900,mobile:true,fullPage:false}})
  assert.ok(!result.actionError,result.actionError)
  assert.equal(result.busy,true)
  const enabled=await app.finished(first.version)
  assert.deepEqual([...enabled.checked].sort(),all)
  assert.equal(enabled.views.length,6)
  for (const url of all) {
    assert.deepEqual(enabled.views.filter(v=>v.url===url).map(v=>[v.width,v.comparable]),[[1440,true],[390,false]])
  }
  compare(enabled,[])

  assert.equal(enabled.paused,true)
  assert.equal((await app.handlers.get('change')({action:'pause'})).paused,false)
  const watching=await app.finished()
  await paint('pricing','blue')
  const one=await app.finished(watching.version)
  assert.deepEqual(one.checked,[pricing])
  compare(one,[pricing])

  await paint('about','green')
  const two=await app.finished(one.version)
  assert.ok(two.checked.includes(about))
  compare(two,[about])
  const total=await app.handlers.get('change')({action:'compare',value:'total'})
  assert.equal(total.mode,'total')
  compare(total,[pricing,about])

  app.stop()
  app=await startWorker(cache,root,2)
  await app.handlers.get('view')()
  const restored=await app.finished()
  assert.equal(restored.paused,false)
  assert.deepEqual(restored.rounds,two.rounds)
  const cumulative=await app.handlers.get('change')({action:'compare',value:'total'})
  assert.ok(cumulative.views.every(v=>v.comparable))
  compare(cumulative,[pricing,about])
  const recent=await app.handlers.get('change')({action:'compare',value:'recent'})
  compare(recent,[about])

  await app.handlers.get('change')({action:'base'})
  const reset=await app.finished(recent.version)
  assert.deepEqual([...reset.checked].sort(),all)
  compare(reset,[])
  assert.equal(reset.views.length,6)
  assert.ok(reset.views.every(v=>v.comparable))
  assert.ok(!reset.review)

  // A static server returns 404 for a newly declared client route. Successful
  // pages stay visible, but the failed route cannot be reported as unchanged.
  await writeFile(join(root,'App.tsx'),'<Route path="/missing" element={<Missing/>} />')
  const partial=await app.finished(0,s=>s.issues?.some(i=>i.path==='/missing'))
  assert.equal(partial.sessionId,reset.sessionId)
  assert.deepEqual(partial.rounds,reset.rounds)
  assert.ok(partial.urls.includes(home+'missing'))
  assert.ok(partial.issues.some(issue=>issue.path==='/missing'))
  assert.deepEqual([...partial.checked].sort(),all)
  assert.equal(app.status().text,'UI Diff')
  assert.equal(app.status().tone,'warning')
})

test('Folio example changes an actual stylesheet on a three-page server', {timeout:55000}, async t=>{
  const session=await startWorker(join(runRoot,'cache'),runRoot,'example')
  t.after(session.stop)
  const result=await session.handlers.get('change')({action:'demo'})
  assert.ok(!result.actionError,result.actionError)
  const model=await session.finished()
  assert.ok(model.review,model.detailError||model.error||'No review')
  assert.equal(model.demo,true)
  assert.equal(model.urls.length,3)
  assert.equal(model.checked.length,3)
  assert.deepEqual(model.files,['buttons.css'])
  assert.equal(model.views.length,3)
  assert.ok(model.views.every(v=>v.id.endsWith('desktop') && v.width===1440 && v.height===900))
  assert.deepEqual(model.views.filter(v=>v.changed).map(v=>v.path).sort(),['/','/pricing.html'])
  assert.equal(model.views.find(v=>v.path==='/help.html')?.changed,0)
})
