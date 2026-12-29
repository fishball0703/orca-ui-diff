import test,{after} from 'node:test'
import assert from 'node:assert/strict'
import {mkdir, mkdtemp, readFile, rename, rm, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'

assert.ok(process.env.TMPDIR)
const root=await mkdtemp(join(process.env.TMPDIR,'worker-rounds-'))
process.env.UI_DIFF_HOME=join(root,'home')
process.env.UI_DIFF_TMP=join(root,'tmp')
after(()=>rm(root,{recursive:true,force:true}))

// The actual worker serves a private static page, opens a browser, and stores
// reviews on disk. Only the two workspace calls and panel bridge are simulated.
test('manual refresh follows the last good frame, preserves history and can return to the fixed baseline', {timeout:100000}, async t=>{
  const site=join(root,'site'), index=join(site,'index.html')
  await mkdir(site)
  const worker=await import('../worker.mjs')
  assert.equal((await import('../runtime.mjs')).data,process.env.UI_DIFF_HOME)
  t.after(worker.deactivate)

  const paint=(color,placeholder=true)=>writeFile(index,
    '<!doctype html><meta charset="utf-8"><title>Rounds</title>'+
    '<style>body{margin:0}div{background:'+color+';width:60px;height:30px}'+
    'input{position:absolute;left:400px;top:60px;width:350px;font-size:16px}</style>'+
    '<div></div><input '+(placeholder?'placeholder="搜索动态"':'')+'>')
  const workspace={id:'folder:rounds',name:'Rounds',path:site,kind:'folder'}
  const handlers={}
  let state
  const change=async(action,value)=>{
    const result=await handlers.change({action,value,scopeId:state.scopeId})
    assert.ok(!result.actionError,result.actionError)
    return result
  }
  async function wait(check=s=>s.ready && !s.busy && !s.error){
    const end=Date.now()+18000
    while(Date.now()<end){
      if(state && check(state))return state
      await sleep(40)
    }
    assert.fail('Worker did not settle: '+JSON.stringify(state)?.slice(0,800))
  }
  const boot=async()=>{
    state=undefined
    worker.default({
      panels:{handle(n,fn){handlers[n]=fn},post(n,s){if(n==='visual.state')state=structuredClone(s)}},
      host:{async call(name){
        if(name==='workspace.readContext')return {workspaceId:workspace.id,displayName:workspace.name}
        if(name==='workspace.list')return {workspaces:[workspace]}
        assert.equal(name,'statusBar.update')
      }},log(){}
    })
    await handlers.view()
    return wait()
  }
  async function review(){
    let text=''
    for(;;){
      const part=await handlers['review.data']({version:state.version,offset:text.length})
      assert.ok(part)
      text+=part.part
      if(!part.more)return JSON.parse(text).DATA
    }
  }
  const decisions=async(data,body)=>{
    const result=await handlers['review.sync']({version:state.version,key:data.key,
      ...(body?{method:'POST',body:JSON.stringify(body)}:{})})
    assert.equal(result.status,200)
    return JSON.parse(result.body)
  }
  const refresh=async()=>{await change('refresh');return wait()}
  const compare=async mode=>{await change('compare',mode);return wait()}

  await paint('red')
  const first=await boot()
  assert.equal(first.paused,true,'manual refresh is the default')
  assert.ok(!first.review)
  assert.deepEqual(first.rounds,[])
  await paint('blue')
  await sleep(750)
  assert.equal(state.version,first.version,'saving alone does not create a new comparison')
  const blue=await refresh()
  assert.equal(blue.mode,'recent')
  assert.equal(blue.rounds.length,1)
  assert.equal(blue.rounds[0].count,1)
  const blueData=await review()
  const [redFrame,blueFrame]=blueData.rows[0].pair
  const note={'UI-01':{choice:'revise',note:'Keep this with the blue change'}}
  await decisions(blueData,{revision:0,entries:note})

  await paint('blue',false)
  const deleted=await refresh()
  assert.equal(deleted.mode,'recent')
  assert.deepEqual(deleted.rounds.map(r=>r.count),[1,1])
  assert.equal(deleted.rounds[1].id,blue.rounds[0].id)
  const deletion=await review()
  assert.equal(deletion.rows.length,1)
  assert.equal(deletion.rows[0].title,'搜索动态','the deleted text can only come from the previous page')
  const [before,emptyFrame]=deletion.rows[0].pair
  assert.equal(before,blueFrame)
  assert.notEqual(emptyFrame,before)
  assert.deepEqual((await decisions(deletion)).entries,{})
  const repeat=await refresh()
  assert.ok(repeat.unchanged)
  assert.equal(repeat.sessionId,deleted.sessionId)
  assert.deepEqual(repeat.rounds,deleted.rounds)
  assert.deepEqual((await review()).rows,deletion.rows)

  const total=await compare('total')
  assert.equal(total.mode,'total')
  const accumulated=await review()
  assert.equal(accumulated.rows.length,2)
  for(const row of accumulated.rows)assert.deepEqual(row.pair,[redFrame,emptyFrame])
  const old=await compare(blue.rounds[0].id)
  assert.equal(old.mode,'history')
  assert.equal(old.roundId,blue.rounds[0].id)
  assert.deepEqual((await review()).rows,blueData.rows)
  assert.deepEqual((await decisions(blueData)).entries,note)
  const rejected=await handlers.change({action:'base',scopeId:old.scopeId})
  assert.ok(rejected.actionError)
  assert.equal(state.version,old.version)
  await compare('recent')
  assert.deepEqual((await review()).rows,deletion.rows)

  // A real 404 must not displace the latest successful round.
  await rename(index,join(site,'parked'))
  await change('refresh')
  const failed=await wait(s=>!s.busy && (s.error || s.issues?.length))
  assert.equal(failed.sessionId,deleted.sessionId)
  assert.deepEqual(failed.rounds,deleted.rounds)
  assert.deepEqual((await review()).rows,deletion.rows)
  await paint('red')
  const reverted=await refresh()
  assert.equal(reverted.mode,'recent')
  assert.deepEqual(reverted.rounds.map(r=>r.count),[2,1,1])
  const reversal=await review()
  assert.equal(reversal.rows.length,2)
  for(const row of reversal.rows)assert.deepEqual(row.pair,[emptyFrame,redFrame])
  const emptyTotal=await compare('total')
  assert.equal(emptyTotal.mode,'total')
  assert.ok(!emptyTotal.review)
  assert.deepEqual(emptyTotal.rounds,reverted.rounds)

  worker.deactivate()
  const restored=await boot()
  assert.equal(restored.paused,true)
  assert.deepEqual(restored.rounds,reverted.rounds)
  await compare('recent')
  assert.deepEqual((await review()).rows,reversal.rows)
  await compare(blue.rounds[0].id)
  assert.deepEqual((await decisions(blueData)).entries,note)
  await compare('recent')
  const feedRows=async()=>{
    let text=''
    for(;;){
      const part=await handlers['review.data']({version:state.version,offset:text.length,feed:true})
      text+=part.part
      if(!part.more)return JSON.parse(text).DATA
    }
  }
  const feed=await feedRows()
  assert.deepEqual(feed.rows.map(r=>r.id),['UI-03','UI-04','UI-02','UI-01'])
  assert.deepEqual(feed.rows.map(r=>r.fresh),[true,true,false,false])
  assert.deepEqual((await decisions(feed)).entries,note)
  await paint('green',false)
  const next=await refresh()
  assert.equal(next.rounds.length,4)
  const added=await feedRows()
  assert.deepEqual(added.rows.map(r=>r.id),['UI-05','UI-06','UI-03','UI-04','UI-02','UI-01'])
  assert.equal(added.rows[2].fresh,false)
  assert.deepEqual((await decisions(added)).entries,note)
  await change('base')
  const rebased=await wait()
  assert.ok(!rebased.review)
  assert.equal(rebased.mode,'total')
  assert.deepEqual(rebased.rounds,next.rounds)
  await compare(blue.rounds[0].id)
  assert.deepEqual((await decisions(blueData)).entries,note)
})

test('retain 30 rounds per scope plus older notes in either mode', async()=>{
  const {prepare,data,trim}=await import('../runtime.mjs')
  assert.equal(data,process.env.UI_DIFF_HOME)
  await prepare()
  const {stageRound,openBook,selectRound,menuRows}=await import('../rounds.mjs')
  const {default:{PNG}}=await import('../vendor/pngjs/lib/png.js')
  const {default:{compare}}=await import('../capture.cjs')
  const source={path:join(root,'other-app'),baseOrigin:'http://127.0.0.1:5173',
    url:'http://127.0.0.1:5173/',profile:{width:1440,height:900,mobile:false,fullPage:false}}
  const baseFile=join(root,'fixed.png')
  const frame=i=>{
    const image=new PNG({width:20,height:20,fill:true})
    image.data.writeUInt32BE((i<<8)+255,0)
    return PNG.sync.write(image)
  }
  await writeFile(baseFile,frame(0))
  let book=await openBook(source)
  const ids=[], notes=[]
  for(let i=1;i<=33;i++){
    const out=await mkdtemp(join(data,'sessions','shot-'))
    const view={...compare('desktop',frame(i),{out,baseFile,profile:source.profile}),
      url:source.url,path:'/',tag:''}
    const candidate=await stageRound(source,book,{out,title:'Rounds',views:[view],
      checked:[source.url],urls:[source.url],issues:[],time:i,files:[]})
    book=await candidate.commit()
    ids.push(book.rounds[0].id)
    if(i<=2){
      const {result}=await selectRound(source,book,i===1?'total':'recent')
      const note={revision:1,entries:{'UI-01':{choice:'revise',note:'Keep '+i}}}
      const file=join(result.out,'decisions.json')
      await writeFile(file,JSON.stringify(note))
      notes.push({file,note})
    }
  }
  await trim([book.head.out])
  const restored=await openBook(source)
  assert.deepEqual(restored.rounds.map(r=>r.start),[...Array.from({length:30},(_,i)=>33-i),2,1])
  assert.deepEqual(restored.rounds.map(r=>r.id),[...ids.slice(3).reverse(),ids[1],ids[0]])
  const archived=(await menuRows(restored)).filter(r=>r.total)
  assert.deepEqual(archived.map(r=>r.id),[ids[0]+'-total'])
  const annotated=await selectRound(source,restored,archived[0].id)
  assert.equal(annotated.mode,'history')
  assert.equal(join(annotated.result.out,'decisions.json'),notes[0].file)
  await assert.rejects(selectRound(source,restored,ids[2]))
  await assert.rejects(selectRound(source,restored,'../other'))
  for(const {file,note} of notes)assert.deepEqual(JSON.parse(await readFile(file,'utf8')),note)
  for(const i of [0,1,3,32]){
    const {result}=await selectRound(source,restored,ids[i])
    assert.deepEqual(await readFile(join(result.out,'desktop-base.png')),frame(i))
    assert.deepEqual(await readFile(join(result.out,'desktop.png')),frame(i+1))
  }
  for(const changes of [{path:join(root,'sibling')},{url:source.url+'pricing'},
    {baseOrigin:'http://127.0.0.1:5180'},{profile:{...source.profile,width:1280}},
    {profile:{...source.profile,fullPage:true}}]){
    const other=await openBook({...source,...changes})
    assert.deepEqual(other.rounds,[])
    assert.equal(other.head,null)
  }
})
