import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { createServer } from 'node:http'
import { readFile, mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { once } from 'node:events'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

// The production worker and capture process run as-is. Redirect the machine's
// cache paths into a private run so trimming or cleanup cannot touch live data.
async function isolatedWorker(dir) {
  const machine = new URL('../machine.mjs', import.meta.url).href
  const runtime = new URL('../runtime.mjs', import.meta.url).href
  const fixture = `
    export * from ${JSON.stringify(machine)}
    import { childEnv as defaults } from ${JSON.stringify(machine)}
    export const data = ${JSON.stringify(dir)}
    export const childEnv = { ...defaults, TMPDIR:data }
  `
  const hook = registerHooks({
    resolve(specifier, ctx, resolve) {
      if (specifier === './machine.mjs' && ctx.parentURL === runtime) {
        return {shortCircuit:true, url:'data:text/javascript,'+encodeURIComponent(fixture)}
      }
      return resolve(specifier, ctx)
    }
  })
  try {
    const worker = await import('../worker.mjs')
    assert.equal((await import(runtime)).live, join(dir, 'live'))
    return worker
  } finally {
    hook.deregister()
  }
}

test('local worker detects real source saves, resets its baseline and catches up after a pause', {timeout:90000}, async t => {
  assert.ok(process.env.TMPDIR, 'TMPDIR is required')
  const dir = await mkdtemp(join(process.env.TMPDIR,'worker-integration-'))
  const root = join(dir,'workspace')
  await mkdir(root)
  const css = join(root, 'card.css')
  const paint = color => writeFile(css, 'body {margin:0} main {width:80px;height:40px;background:'+color+'}')
  await paint('red')
  const server = createServer(async (req, res) => {
    if (req.url === '/card.css') {
      res.writeHead(200, {'Content-Type':'text/css'})
      res.end(await readFile(css))
    } else if (req.url === '/') {
      res.writeHead(200, {'Content-Type':'text/html'})
      res.end('<!doctype html><title>Card QA</title><link rel="stylesheet" href="/card.css"><main></main>')
    } else res.writeHead(404).end()
  })
  t.after(async () => {
    server.closeAllConnections()
    await new Promise(resolve => server.close(resolve))
    await rm(dir,{recursive:true,force:true})
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const local = 'http://127.0.0.1:'+server.address().port+'/'
  const {default:activate, deactivate} = await isolatedWorker(join(dir,'cache'))
  t.after(deactivate)

  const handlers = new Map()
  const states = []
  const statuses = []
  const workspace = {id:'worktree:fixture',hostId:'local',name:'Card QA',path:root,kind:'worktree'}
  activate({
    panels:{
      handle(name, fn) {handlers.set(name,fn)},
      post(name, state) {if(name==='visual.state') states.push(structuredClone(state))}
    },
    host:{async call(method, data) {
      if (method==='workspace.readContext') return {workspaceId:workspace.id,displayName:workspace.name}
      if (method==='workspace.list') return {workspaces:[workspace]}
      if (method==='statusBar.update') {statuses.push(data); return {}}
      throw Error('unexpected host method: '+method)
    }},
    log() {}
  })
  const change = (action,value) => handlers.get('change')({action,value})
  const latest = () => states.at(-1)
  async function finished(after = 0) {
    for(let i=0;i<560;i++) {
      const state = latest()
      assert.ok(!state?.error, state?.error)
      if(state?.ready && !state.busy && state.version>after) return state
      await sleep(50)
    }
    assert.fail('Worker timed out, expected a version after '+after)
  }
  function pixels(state, count) {
    assert.deepEqual(state.views.map(v => v.id), ['desktop','mobile'])
    for(const view of state.views) {
      assert.equal(view.comparable,true)
      assert.equal(view.changed,count)
      assert.equal(view.count,count ? 1 : 0)
      if(count) assert.deepEqual(view.regions,[{x:0,y:0,w:80,h:40}])
    }
  }

  for(const url of ['https://example.org', 'http://example.org', 'http://localhost@invalid.invalid/', 'file:///etc/hosts']) {
    const response = await change('connect',url)
    assert.ok(response.actionError, 'expected rejection: '+url)
  }
  assert.equal(states.length,0)
  // Let macOS flush the initial fixture write before starting the watcher.
  await sleep(600)
  const response = await change('connect',local)
  assert.ok(!response.actionError,response.actionError)
  const first = await finished()
  assert.equal(first.demo,false)
  assert.equal(first.title,'Card QA')
  assert.equal(first.hasBase,false)
  assert.deepEqual(first.views.map(v=>[v.id,v.width,v.height,v.comparable]),
    [['desktop',1440,900,false]])

  assert.equal(first.paused,true)
  assert.equal((await change('pause')).paused,false)
  const watching=await finished()
  await paint('orange')
  const orange=await finished(watching.version)
  assert.deepEqual(orange.views.map(v=>[v.id,v.changed]),[['desktop',3200]])
  assert.deepEqual((await loadReview(orange.version)).DATA.rows.map(r=>r.id),['UI-01'])

  // Adding a phone does not erase the desktop diff. The very first phone
  // capture records its own baseline and must not reach the review yet.
  const both={width:1440,height:900,mobile:true,fullPage:false}
  const setProfile=async(profile,after)=>{
    const result=await change('profile',profile)
    assert.ok(!result.actionError,result.actionError)
    assert.equal(result.busy,true)
    return finished(after)
  }
  const mobileAdded=await setProfile(both,orange.version)
  assert.deepEqual(mobileAdded.views.map(v=>[v.id,v.width,v.height,v.comparable,v.changed]),
    [['desktop',1440,900,true,3200],['mobile',390,844,false,0]])
  assert.deepEqual((await loadReview(mobileAdded.version)).DATA.rows.map(r=>r.id),['UI-01'])

  await paint('blue')
  const blue = await finished(mobileAdded.version)
  assert.ok(blue.files.includes('card.css'))
  pixels(blue,3200)
  // Real captures must reach the same review surface as the example.
  assert.ok(blue.review && !blue.sampleQueue, blue.detailError)
  async function loadReview(version) {
    let payload=''
    for (;;) {
      const chunk=await handlers.get('review.data')({version,offset:payload.length})
      assert.ok(chunk?.part)
      payload+=chunk.part
      if (!chunk.more) return JSON.parse(payload)
    }
  }
  const {DATA,IMAGES}=await loadReview(blue.version)
  assert.deepEqual(DATA.rows.map(r=>r.id),['UI-01','UI-02'])
  assert.deepEqual(DATA.rows.map(r=>IMAGES[r.pair[0]].slice(0,2)),[[1440,900],[390,844]])
  for (const row of DATA.rows) {
    assert.equal(row.caption,'')
    assert.deepEqual(row.regions,[{x:0,y:0,w:80,h:40}])
    const [a,b]=row.pair.map(id=>IMAGES[id])
    assert.deepEqual(a.slice(0,2),b.slice(0,2))
    assert.notEqual(a[2],b[2])
  }
  for(const id of ['desktop','mobile']) {
    const images = []
    for(const kind of ['before','after','diff']) {
      const result=await handlers.get('image')({version:blue.version,id,kind})
      assert.equal(result.more,false)
      assert.equal(Buffer.from(result.part,'base64').readUInt32BE(),0x89504e47)
      images.push(result.part)
    }
    assert.equal(new Set(images).size,3)
  }

  await change('base')
  const base = await finished(blue.version)
  pixels(base,0)
  await paint('red')
  const red = await finished(base.version)
  pixels(red,3200)
  assert.equal((await change('pause')).paused,true)
  const paused = states.length
  await paint('blue')
  await sleep(1250)
  assert.equal(states.length,paused)
  await change('refresh')
  const manual=await finished(red.version)
  assert.equal(manual.paused,true)
  pixels(manual,3200)
  assert.equal(manual.mode,'recent')
  const total=await change('compare','total')
  pixels(total,0)
  assert.ok(!total.review)
  assert.equal((await change('pause')).paused,false)
  const resumed = await finished()
  pixels(resumed,0)
  assert.deepEqual(resumed.rounds,manual.rounds)
  await paint('green')
  const green=await finished(resumed.version)
  pixels(green,3200)
  // Updates arrived during editing. The note must stay with the blue pair.
  const sync=handlers.get('review.sync')
  const save={version:blue.version,key:DATA.key,method:'POST',body:JSON.stringify({
    revision:0,entries:{'UI-02':{choice:'revise',note:'Check blue'}}
  })}
  assert.equal((await sync(save)).status,200)
  assert.equal((await sync(save)).status,409)
  const fresh=await loadReview(green.version)
  const current=await sync({version:green.version,key:fresh.DATA.key})
  assert.equal(current.status,200)
  assert.deepEqual(JSON.parse(current.body).entries,{})
  assert.equal((await sync({...save,version:green.version})).status,412)
  // A different desktop width records a fresh reference, without resetting
  // the phone or the original desktop's accepted blue frame.
  const resized=await setProfile({...both,width:1280,height:800},green.version)
  assert.deepEqual(resized.views.map(v=>[v.id,v.width,v.comparable,v.changed]),
    [['desktop',1280,false,0],['mobile',390,true,3200]])
  const restored=await setProfile(both,resized.version)
  pixels(restored,3200)
  assert.ok(statuses.length>0)
})
