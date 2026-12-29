import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises'
import {registerHooks} from 'node:module'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'

// Only the test site uses Python. Render, compare and reopen cached reviews in
// the plugin worker, with no project processes started by the simulated host.
async function workerAt(root,cache,generation) {
  const machine = new URL('../machine.mjs',import.meta.url).href
  const fixture = `
    export * from ${JSON.stringify(machine)}
    import {childEnv as defaults} from ${JSON.stringify(machine)}
    export const data=${JSON.stringify(cache)}
    export const childEnv={...defaults,TMPDIR:data}
  `
  const hook=registerHooks({
    resolve(specifier,context,resolve){
      if(specifier==='./machine.mjs')return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(fixture)}
      return resolve(specifier,context)
    }
  })
  let plugin
  try {
    plugin=await import('../worker.mjs?reconnect='+generation)
    assert.equal((await import('../runtime.mjs')).data,cache)
  } finally {hook.deregister()}
  const workspace={id:'worktree:'+root,path:root,hostId:'local',kind:'worktree',name:'Restart'}
  const handlers=new Map()
  let state
  plugin.default({
    panels:{
      handle(name,fn){handlers.set(name,fn)},
      post(name,next){if(name==='visual.state')state=structuredClone(next)}
    },
    host:{async call(name){
      if(name==='workspace.readContext')return {workspaceId:workspace.id,displayName:workspace.name}
      if(name==='workspace.list')return {workspaces:[workspace]}
      if(name==='statusBar.update')return {}
      throw Error('Unexpected Orca call: '+name)
    }},
    log(){}
  })
  return {
    stop:plugin.deactivate,
    request:(name,input)=>handlers.get(name)(input),
    async ready(after=-1){
      const end=Date.now()+25000
      while(Date.now()<end){
        if(state?.ready && !state.busy && state.version>after)return state
        if(state?.error && !state.busy)break
        await sleep(50)
      }
      assert.fail('Expected a completed comparison after '+after+', got '+JSON.stringify(state))
    },
    async pair(version){
      let text=''
      for(;;){
        const chunk=await handlers.get('review.data')({version,offset:text.length})
        assert.ok(chunk,'The previous review should remain readable')
        text+=chunk.part
        if(!chunk.more)break
      }
      const {DATA,IMAGES}=JSON.parse(text)
      assert.deepEqual(DATA.rows.map(row=>row.id),['UI-01'])
      const row=DATA.rows[0]
      assert.deepEqual(row.regions,[{x:0,y:0,w:80,h:40}])
      assert.ok(row.pair.every(hash=>IMAGES[hash][2].length>0))
      return row.pair
    }
  }
}

test('paused comparison survives a preview outage, port reassignment and offline worker restart',{
  skip:process.platform!=='darwin' && 'macOS listener discovery',timeout:105000
},async t=>{
  assert.ok(process.env.TMPDIR)
  const dir=await mkdtemp(join(process.env.TMPDIR,'ui-diff-reconnect-'))
  const root=join(dir,'site'), cache=join(dir,'cache')
  let server,app
  async function stopSite(){
    if(server && server.exitCode===null && !server.signalCode){
      const exited=once(server,'exit')
      server.kill()
      await exited
    }
  }
  async function startSite(avoid){
    for(let i=0;i<3;i++){
      server=spawn('/usr/bin/python3',['-B','-u','-m','http.server','0','--bind','127.0.0.1'],{
        cwd:root,stdio:['ignore','pipe','ignore']
      })
      const [line]=await once(server.stdout,'data',{signal:AbortSignal.timeout(8000)})
      const port=/port (\d+)/.exec(String(line))?.[1]
      assert.ok(port,String(line))
      const address='http://127.0.0.1:'+port+'/'
      if(address!==avoid)return address
      await stopSite()
    }
    assert.fail('Test server failed to choose another port')
  }
  t.after(async()=>{
    await app?.stop()
    await stopSite()
    await rm(dir,{recursive:true,force:true})
  })
  await mkdir(root)
  const paint=color=>writeFile(join(root,'index.html'),
    '<!doctype html><title>Restart</title><style>body{margin:0}main{width:80px;height:40px;background:'+color+'}</style><main></main>')
  await writeFile(join(root,'package.json'),JSON.stringify({name:'site',scripts:{dev:'vite'}}))
  await paint('red')
  const first=await startSite()
  await sleep(450)
  app=await workerAt(root,cache,1)
  await app.request('view')
  const base=await app.ready()
  assert.equal(base.url,first)
  assert.equal(base.views[0].comparable,false)
  assert.equal(base.paused,true)
  await paint('blue')
  await app.request('change',{action:'refresh'})
  const blue=await app.ready(base.version)
  assert.equal(blue.paused,true)
  assert.equal(blue.views[0].changed,3200)
  const bluePair=await app.pair(blue.version)

  await stopSite()
  const offline=await app.request('health')
  assert.equal(offline.offline,true)
  assert.equal(offline.paused,true)
  assert.equal(offline.ready,true)
  assert.deepEqual(await app.pair(offline.version),bluePair)

  // One change while offline proves the new screenshot is not just a replay.
  await paint('green')
  const second=await startSite(first)
  await app.request('health')
  const green=await app.ready(offline.version)
  assert.equal(green.url,second)
  assert.equal(green.paused,true)
  assert.equal(green.offline,false)
  assert.equal(green.views[0].comparable,true)
  assert.equal(green.views[0].changed,3200)
  const greenPair=await app.pair(green.version)
  assert.equal(greenPair[0],bluePair[1],'the previous blue frame must survive a port change')
  assert.notEqual(greenPair[1],bluePair[1],'the new capture must show green')
  const total=await app.request('change',{action:'compare',value:'total'})
  assert.equal(total.mode,'total')
  assert.deepEqual(await app.pair(total.version),[bluePair[0],greenPair[1]],
    'the original red baseline must survive a port change')
  await app.request('change',{action:'compare',value:'recent'})

  await stopSite()
  await app.stop()
  app=await workerAt(root,cache,2)
  const restored=await app.request('view')
  assert.equal(restored.offline,true)
  assert.equal(restored.paused,true)
  assert.equal(restored.ready,true)
  assert.equal(restored.url,second)
  assert.deepEqual(await app.pair(restored.version),greenPair)
  assert.deepEqual(restored.rounds,green.rounds)
  const old=await app.request('change',{action:'compare',value:blue.rounds[0].id})
  assert.equal(old.offline,true)
  assert.deepEqual(await app.pair(old.version),bluePair)
})
