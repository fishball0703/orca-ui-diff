import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,rm,writeFile,symlink} from 'node:fs/promises'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
const tmp=await mkdtemp(join(process.env.TMPDIR,'static-follow-'))
process.env.UI_DIFF_HOME=join(tmp,'cache')
process.env.UI_DIFF_TMP=tmp
after(()=>rm(tmp,{force:true,recursive:true}))
const {select,matchRecord,choices}=await import('../workspace.mjs')

test('a deliberate app selection wins over tab activity, and unrelated servers never inherit it',()=>{
  const web={url:'http://127.0.0.1:5173/',active:true,root:'/repo/apps/web'}
  const admin={url:'http://127.0.0.1:5180/',root:'/repo/apps/admin'}
  const list=[web,admin]
  const saved=[{url:'http://localhost:5100/',app:admin.root,mode:'manual'}]
  assert.equal(select(list,saved),admin)
  assert.equal(select(list,[]),web)
  web.active=false
  assert.equal(select(list,[]),undefined)
  assert.deepEqual(choices({path:'/repo'},list).map(c=>c.label),['apps/web','apps/admin'])
  assert.equal(matchRecord({...web,url:admin.url},list,saved),undefined)
  assert.equal(matchRecord(admin,list,[{...saved[0],split:true}]),undefined)
  assert.equal(matchRecord(admin,list,saved),saved[0])
})

test('static projects restore through aliases, and a stale Update baseline is ignored',async t=>{
  const w=await import('../worker.mjs')
  t.after(()=>w.deactivate())
  const folder=join(tmp,'site'),alias=join(tmp,'alias')
  await mkdir(folder)
  await symlink(folder,alias,'dir')
  const write=c=>writeFile(join(folder,'index.html'),'<body style="background:'+c+'"><title>Example</title>')
  await write('red')
  const entries=[folder,alias].map((path,i)=>({id:'folder:'+i,name:'Site'+i,kind:'folder',path}))
  let active=entries[0],state
  const ctx=()=>({workspaceId:active.id,displayName:active.name})
  const handlers={},events={}
  w.default({host:{async call(n){
    if(n==='workspace.readContext')return ctx()
    if(n==='workspace.list')return {workspaces:entries}
  }},events:{on(n,fn){events[n]=fn}},panels:{handle(n,fn){handlers[n]=fn},post(n,s){state=s}},log(){}})
  const ready=async check=>{
    for(let i=0;i<300;i++){
      if(state?.ready&&!state.busy&&check(state))return state
      await sleep(50)
    }
    assert.fail(JSON.stringify(state).slice(0,520))
  }
  await handlers.view()
  const first=await ready(s=>!s.hasBase)
  assert.equal(first.paused,true)
  await write('blue')
  await handlers.change({action:'refresh'})
  const before=await ready(s=>s.review)
  active=entries[1]
  await events['workspace.changed']({context:ctx()})
  const resumed=await ready(s=>s.workspace==='Site1' && s.review)
  assert.equal(resumed.sessionId,before.sessionId)
  assert.equal(resumed.paused,true)
  assert.notEqual(resumed.url,first.url)
  const rejected=await handlers.change({action:'base',scopeId:first.scopeId})
  assert.equal(rejected.busy,false)
  assert.equal(rejected.version,resumed.version)
})

test('ignore an old guessed report without discarding its saved record',async t=>{
  const dir=join(tmp,'stale')
  await mkdir(dir)
  await writeFile(join(dir,'assessment.html'),'<title>Report</title>')
  const {remember,records}=await import('../connection.mjs')
  const {history}=await import('../workspace.mjs')
  const w={path:dir,alias:dir,id:'folder:stale',kind:'folder',name:'Stale'}
  const baseOrigin='http://127.0.0.1:49570'
  await remember({workspacePath:dir,path:dir,url:baseOrigin+'/assessment.html',baseOrigin,mode:'static'},true,'shot-123456')
  assert.deepEqual(await history(w),[])
  const worker=await import('../worker.mjs')
  const handlers={}
  worker.default({host:{async call(n){
    if(n==='workspace.readContext')return {workspaceId:w.id,displayName:w.name}
    if(n==='workspace.list')return {workspaces:[w]}
  }},panels:{handle(k,f){handlers[k]=f},post(){}},log(){}})
  t.after(worker.deactivate)
  const model=await handlers.view()
  assert.equal(model.idle,true)
  assert.equal(model.url,'')
  assert.equal(model.busy,false)
  assert.equal((await records(dir))[0].last,'shot-123456')
})
