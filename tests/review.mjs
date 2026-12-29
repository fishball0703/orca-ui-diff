import test from 'node:test'
import assert from 'node:assert/strict'
import {cp, mkdtemp, readFile, rm, symlink, writeFile} from 'node:fs/promises'
import {Server} from 'node:net'
import {join} from 'node:path'
import {startViewer, reviewHandlers} from '../review.mjs'

async function fixture(t) {
  const root = await mkdtemp(join(process.env.TMPDIR,'review-'))
  t.after(() => rm(root,{recursive:true, force:true}))
  const dir=join(root,'review')
  await cp(new URL('../demo-review/', import.meta.url),dir,{recursive:true})
  const file=join(dir,'review.json')
  const manifest=JSON.parse(await readFile(file,'utf8'))
  manifest[0].title='</script> · 测试'
  manifest[0].regions=[{x:3,y:3,w:48,h:25}]
  await writeFile(file,JSON.stringify(manifest))
  return {dir,file,manifest}
}

test('panel uses no ports; browser opens on request and shares notes with revision checks',async t=>{
  const {dir}=await fixture(t)
  const listen=t.mock.method(Server.prototype,'listen')
  let session
  const url=await startViewer(dir,p=>{session=p},{panelOnly:true})
  t.after(()=>session.kill())
  assert.match(url,/^review-[a-f0-9]{64}$/)
  const calls=new Map(), version=3
  reviewHandlers({panels:{handle:(name,f)=>calls.set(name,f)}},()=>({version,url}))
  const open = calls.get('review.url'), sync=calls.get('review.sync'), data=calls.get('review.data')
  assert.equal(await open({version:2}),null)
  assert.equal(await data({version:2}),null)
  assert.equal(await data({version,offset:-1}),null)
  let text=''
  for(;;){
    const chunk=await data({version,offset:text.length})
    text+=chunk.part
    if(!chunk.more) break
  }
  const {DATA,IMAGES}=JSON.parse(text)
  assert.ok(IMAGES[DATA.rows[0].pair[0]][0]>0)
  assert.equal(DATA.rows[0].regions[0].w,48)
  const key=DATA.key
  const entry=(note,revision=0,id='UI-01') => JSON.stringify({revision,entries:{[id]:{note,choice:'revise'}}})
  const save=(body) => sync({version,key,method:'POST',body})
  assert.equal((await save('no JSON')).status,400)
  assert.equal((await save(entry('note',0,'UNKNOWN'))).status,400)
  assert.equal((await save(entry('x'.repeat(8001)))).status,400)
  assert.equal((await save('x'.repeat(10*1024*1024+1))).status,413)
  assert.equal((await save(entry('panel'))).status,200)
  assert.equal((await save(entry('conflict'))).status,409)
  assert.equal((await sync({version,key:'unrelated'})).status,412)
  assert.equal(listen.mock.callCount(),0)
  const [link,second]=await Promise.all([open({version}),open({version})])
  assert.equal(listen.mock.callCount(),1)
  assert.equal(link,second)
  assert.match(link,/^http:\/\/127\.0\.0\.1:\d+\/[a-f0-9]{64}\/$/)
  const html=await (await fetch(link)).text()
  assert.match(html, /<h1>UI Diff<\/h1>/)
  assert.doesNotMatch(html, /class="brand-mark"|href="https:\/\/github\.com\/stablyai\/jstack"/)
  assert.ok(!html.includes('</script> · 测试'))
  assert.deepEqual(JSON.parse(/^const DATA=(.+);$/m.exec(html)[1]),DATA)
  const headers={'X-Review-Catalog':key,'Content-Type':'application/json',Origin:new URL(link).origin}
  const target=link+'decisions'
  const post=(body,override={})=>fetch(target,{method:'POST',headers:{...headers,...override},body})
  assert.equal((await fetch(target)).status,412)
  assert.equal((await fetch(link+'review.json')).status,404)
  assert.equal((await fetch(link,{headers:{Origin:'https://example.org'}})).status,403)
  assert.equal((await post(entry('x',1),{Origin:'https://example.org'})).status,403)
  assert.equal((await post(entry('x',1),{'Content-Type':'text/plain'})).status,415)
  const conflict=await post(entry('stale'))
  assert.equal(conflict.status,409)
  assert.equal((await conflict.json()).entries['UI-01'].note,'panel')
  assert.equal((await post(entry('浏览器',1))).status,200)
  const current=JSON.parse((await sync({version,key})).body)
  assert.equal(current.entries['UI-01'].note,'浏览器')
  assert.equal(current.revision,2)
  const old=JSON.parse(await readFile(join(dir,'decisions.previous.json'),'utf8'))
  assert.equal(old.revision,1)
  session.kill()
  await assert.rejects(fetch(link))
  assert.equal(await open({version}),null)
  assert.equal(await data({version}),null)
  assert.equal((await sync({version,key})).status,412)
})

test('catalog rejects an image outside its folder and symlinked decisions',async t=>{
  const {dir,file,manifest}=await fixture(t)
  const load=()=>startViewer(dir,p=>p.kill(),{panelOnly:true})
  await symlink(new URL('../demo-review/UI-01-before.png',import.meta.url), join(dir,'outside.png'))
  const original=manifest[0].before
  manifest[0].before='outside.png'
  await writeFile(file,JSON.stringify(manifest))
  await assert.rejects(load(),/PNG inside/)
  manifest[0].before=original
  await writeFile(file,JSON.stringify(manifest))
  await symlink(file,join(dir,'decisions.json'))
  await assert.rejects(load(),/regular file/)
})

test('reopening a 0.4 page review never transfers its choice to individual changes',async t=>{
  const {runViewer}=await import('../runtime.mjs')
  const {dir,file,manifest}=await fixture(t)
  const old=JSON.stringify([{...manifest[0],id:'DESKTOP'}])
  await writeFile(file,old)
  const choices=join(dir,'decisions.json')
  const original=JSON.stringify({revision:1,entries:{DESKTOP:{choice:'take',note:'Whole page'}}})
  await writeFile(choices,original)
  for(const [key,suffix] of [['before','-base'],['after','']])
    await cp(join(dir,manifest[0][key]),join(dir,'desktop'+suffix+'.png'))
  const views=[{id:'desktop',width:390,height:800,comparable:true,changed:40,
    regions:[{x:1,y:2,w:4,h:5},{x:36,y:28,w:4,h:5}]}]
  for(const revision of [0,1]){
    let session
    const url=await runViewer(dir,views,false,p=>{session=p},{panelOnly:true,restored:true})
    t.after(()=>session.kill())
    const calls=new Map(),version=1
    reviewHandlers({panels:{handle:(n,f)=>calls.set(n,f)}},()=>({version,url}))
    const {DATA}=JSON.parse((await calls.get('review.data')({version,offset:0})).part)
    assert.deepEqual(DATA.rows.map(r=>r.id),['UI-01','UI-02'])
    const key=DATA.key
    const sync=calls.get('review.sync')
    const next={revision:0,entries:{'UI-02':{choice:'skip',note:'Just this change'}}}
    const saved=JSON.parse((await sync({version,key})).body)
    assert.equal(saved.revision,revision)
    assert.deepEqual(saved.entries,revision?next.entries:{})
    if(!revision)assert.ok((await sync({version,key,method:'POST',body:JSON.stringify(next)})).ok)
    session.kill()
    assert.equal(await readFile(file,'utf8'),old)
    assert.equal(await readFile(choices,'utf8'),original)
  }
})
