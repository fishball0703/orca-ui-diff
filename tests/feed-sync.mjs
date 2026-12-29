import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { join } from 'node:path'
import { decisionStore, feedStore, limit } from '../viewer/decisions.mjs'

function fixture(t) {
  const root=fs.mkdtempSync(join(process.env.TMPDIR,'feed-sync-'))
  t.after(()=>fs.rmSync(root,{force:true,recursive:true}))
  const rounds=['new','old'].map((id,i)=>{
    const dir=join(root,id)
    fs.mkdirSync(dir)
    return {root:dir,legacy:i===1,ids:i===1
      ? new Map([['UI-01','UI-01'],['UI-02','UI-02']])
      : new Map([['UI-03','UI-01']])}
  })
  const local=rounds.map(({root,ids,legacy})=>decisionStore(root,new Set(ids.values()),legacy))
  return {rounds,local,feed:feedStore(rounds)}
}
const update=(store,revision,entries)=>store(JSON.stringify({revision,entries}))
const green={choice:'take',note:'搜索动态'}
const edit={choice:'revise',note:'旧记录'}
const skip={choice:'skip',note:''}

test('the feed maps repeated local IDs, saves and undoes across rounds without rewriting unrelated notes',t=>{
  const {rounds,local,feed}=fixture(t)
  const untouched=join(rounds[1].root,'decisions.json')
  fs.writeFileSync(untouched,'earlier page review')
  assert.equal(update(local[1],0,{'UI-01':edit})[0],200)
  assert.deepEqual(feed(),[200,{revision:1,entries:{'UI-01':edit}}])
  assert.deepEqual(fs.readdirSync(rounds[0].root),[])
  const both={'UI-03':green,'UI-01':edit}
  assert.deepEqual(update(feed,1,both),[200,{revision:2,entries:both}])
  assert.deepEqual(local[0](),[200,{revision:1,entries:{'UI-01':green}}])
  assert.deepEqual(local[1](),[200,{revision:1,entries:{'UI-01':edit}}])
  const changed={'UI-03':skip,'UI-02':edit}
  assert.deepEqual(update(feed,2,changed),[200,{revision:4,entries:changed}])
  assert.deepEqual(local[0](),[200,{revision:2,entries:{'UI-01':skip}}])
  assert.deepEqual(local[1](),[200,{revision:2,entries:{'UI-02':edit}}])
  assert.deepEqual(update(feed,4,both),[200,{revision:6,entries:both}])
  assert.deepEqual(feedStore(rounds)(),[200,{revision:6,entries:both}])
  assert.deepEqual(update(feed,6,{}),[200,{revision:8,entries:{}}])
  assert.deepEqual(update(feed,8,{}),[200,{revision:9,entries:{}}])
  assert.equal(fs.readFileSync(untouched,'utf8'),'earlier page review')
})

test('stale feed and per-round windows conflict, and malformed writes never reach disk',t=>{
  const {rounds,local,feed}=fixture(t)
  const second=feedStore(rounds)
  assert.equal(feed('not json')[0],400)
  assert.equal(feed('x'.repeat(limit+1))[0],413)
  assert.equal(update(feed,0,{'UI-10':green})[0],400)
  assert.equal(update(feed,0,{'UI-01':{...green,note:'n'.repeat(8001)}})[0],400)
  assert.equal(update(feed,0,{'UI-01':{...green,choice:'invalid'}})[0],400)
  assert.ok(rounds.every(r=>fs.readdirSync(r.root).length===0))
  assert.throws(()=>feedStore([rounds[0],rounds[0]]),/Duplicate/)
  assert.equal(update(local[1],0,{'UI-02':edit})[0],200)
  assert.deepEqual(update(feed,0,{'UI-03':green}),[409,{revision:1,entries:{'UI-02':edit}}])
  const both={'UI-03':green,'UI-02':skip}
  assert.equal(update(feed,1,both)[0],200)
  assert.deepEqual(update(second,1,{}),[409,{revision:3,entries:both}])
  assert.deepEqual(update(local[0],0,{}),[409,{revision:1,entries:{'UI-01':green}}])
  assert.deepEqual(update(local[1],1,{}),[409,{revision:2,entries:{'UI-02':skip}}])
  const lock=join(rounds[1].root,'.decisions.lock')
  fs.mkdirSync(lock)
  assert.equal(update(feed,3,{})[0],503)
  assert.equal(fs.existsSync(join(rounds[0].root,'.decisions.lock')),false)
  assert.ok(fs.existsSync(lock))
  fs.rmdirSync(lock)
  assert.deepEqual(feed(),[200,{revision:3,entries:both}])
})

test('an invalid backup or failure committing the second round cannot discard earlier decisions',t=>{
  const {rounds,feed}=fixture(t)
  const first={'UI-03':green,'UI-01':edit}
  const old=join(rounds[1].root,'decisions.regions.json')
  const backup=join(rounds[1].root,'decisions.regions.previous.json')
  assert.equal(update(feed,0,first)[0],200)
  const good=fs.readFileSync(backup)
  fs.writeFileSync(backup,'invalid')
  assert.equal(update(feed,2,{})[0],500)
  fs.writeFileSync(backup,good)
  assert.deepEqual(feed(),[200,{revision:2,entries:first}])
  const rename=fs.renameSync
  const stub=t.mock.method(fs,'renameSync',(from,to)=>{
    if(to===old)throw Error('simulated disk error')
    rename(from,to)
  })
  syncBuiltinESMExports()
  try{
    assert.equal(update(feed,2,{})[0],500)
  }finally{
    stub.mock.restore()
    syncBuiltinESMExports()
  }
  assert.deepEqual(feedStore(rounds)(),[200,{revision:2,entries:first}])
  assert.deepEqual(fs.readFileSync(backup),good)
  assert.deepEqual(fs.readFileSync(join(rounds[0].root,'decisions.previous.json')),good)
  assert.equal(update(feed,2,{})[0],200)
})
