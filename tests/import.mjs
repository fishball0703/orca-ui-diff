import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp,cp,readFile,rm,writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { startViewer,reviewHandlers } from '../review.mjs'
import { build,buildFeed } from '../viewer/render.mjs'
const {chromium}=createRequire(import.meta.url)('playwright')

async function fixture(t) {
  const root=await mkdtemp(join(process.env.TMPDIR,'import-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  const a=join(root,'A'), b=join(root,'B')
  for(const path of [a,b])await cp(new URL('../demo-review/',import.meta.url),path,{recursive:true})
  return {a,b}
}

test('identities survive archiving without reading old PNGs or changing the saved catalog key',async t=>{
  const {a,b}=await fixture(t)
  const first={root:a,start:1,time:1},next={root:b,start:4,time:2}
  const original=build(a)
  const one=buildFeed([first],original,false)
  const more=buildFeed([next,first],build(b),false)
  const data=JSON.parse(one.DATA)
  const identity=data.bindings['UI-01']
  assert.match(identity,/^[a-f0-9]{64}$/)
  assert.equal(JSON.parse(more.DATA).bindings['UI-01'],identity)
  assert.doesNotMatch(more.DATA,/\/Volumes\/|\/Users\//)
  assert.equal(JSON.parse(more.IMAGES)[JSON.parse(more.DATA).rows[3].pair[0]][2],null)
  assert.notEqual(JSON.parse(buildFeed([{...first,root:b}],build(b),false).DATA).bindings['UI-01'],identity)
  const list=join(a,'review.json')
  const rows=JSON.parse(await readFile(list,'utf8'))
  const binding=()=>JSON.parse(buildFeed([first],build(a),false).DATA).bindings['UI-01']
  rows[0].regions=[{x:1,y:1,w:10,h:10}]
  await writeFile(list,JSON.stringify(rows))
  assert.notEqual(binding(),identity)
  delete rows[0].regions
  ;[rows[0].before,rows[0].after]=[rows[0].after,rows[0].before]
  await writeFile(list,JSON.stringify(rows))
  assert.notEqual(binding(),identity)
  assert.equal(original.digest,JSON.parse(original.DATA).key)
})

test('imports require the original review and matching rows, allow cancel, restore and undo', {timeout:45000},async t=>{
  const {a,b}=await fixture(t)
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const errors=[]
  async function open(root,feed=true){
    const parts=[{root,start:1,time:1}]
    if(feed==='grown')parts.unshift({root:b,start:4,time:2})
    const url=await startViewer(parts[0].root,h=>t.after(()=>h.kill()),{panelOnly:true,feed:feed?parts:undefined})
    const handlers={}
    reviewHandlers({panels:{handle(k,f){handlers[k]=f}}},()=>({url,version:1}))
    handlers.view=handlers.health=()=>({review:url,version:1,scopeId:1,ready:true,mode:feed?"recent":"total",rounds:parts})
    const page=await browser.newPage({viewport:{width:1120,height:900}})
    page.setDefaultTimeout(5000)
    page.on('pageerror',e=>errors.push(e.message))
    await page.exposeFunction('bridge',(k,v)=>handlers[k](v))
    await page.addInitScript(()=>{
      window.orca={plugin:{request:window.bridge,on(){}},files:{saveAs:async o=>window.backup=o.data}}
    })
    await page.goto(new URL('../panel/index.html',import.meta.url).href)
    await saved(page)
    return page
  }
  const saved=p=>p.waitForSelector('#save:has-text("Saved locally")',{state:'attached'})
  async function backup(p){
    await saved(p)
    await p.click('#summary')
    await p.click('[data-command="export"]')
    await p.keyboard.press('Escape')
    return JSON.parse(await p.evaluate(()=>window.backup))
  }
  async function load(p,data){
    await p.click('#summary')
    await p.setInputFiles('#import',{name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))})
    await p.waitForFunction(()=>document.getElementById('dialog-title').textContent!=='Decisions')
    return p.locator('#dialog-title').innerText()
  }
  const apply='[data-command="apply"]'
  async function blocked(p,data,title='Import blocked'){
    const before=(await backup(p)).entries
    assert.equal(await load(p,data),title)
    assert.equal(await p.locator(apply).count(),0)
    if(data.version===1){
      assert.match(await p.locator('#dialog-content').innerText(),/<strong>old note<\/strong>/)
      assert.equal(await p.locator('#dialog-content strong:text("old note")').count(),0)
    }
    await p.keyboard.press('Escape')
    assert.deepEqual((await backup(p)).entries,before)
  }
  // Legacy labels can be improved in the UI without invalidating a downloaded backup.
  const list=join(a,'review.json')
  const manifest=JSON.parse(await readFile(list,'utf8'))
  for(const [i,row] of manifest.slice(0,2).entries())Object.assign(row,{
    title:'中部',area:'首页',device:'desktop',before:manifest[0].before,after:manifest[0].after,
    regions:[{x:10+i*20,y:10,w:8,h:8}]})
  await writeFile(list,JSON.stringify(manifest))
  const original=await open(a)
  assert.equal(await original.innerText('#title'),'中部 · 细节 1')
  await original.click('[data-choice="take"]')
  await original.click('#feedback')
  await original.fill('#note','<strong>old note</strong>')
  await original.click('#feedback')
  const file=await backup(original)
  assert.equal(file.entries['UI-01'].choice,'take')
  assert.equal(file.changes[0].title,'中部')
  await original.close()
  const other=await open(b)
  await other.click('[data-choice="skip"]')
  await blocked(other,file)
  await other.close()
  const fixed=await open(a,false)
  await blocked(fixed,file)
  await fixed.close()
  const p=await open(a,'grown')
  await p.click('[data-row="UI-01"]')
  await p.click('[data-choice="skip"]')
  await p.click('[data-row="UI-04"]')
  await p.click('[data-choice="take"]')
  const current=await backup(p)
  assert.equal(current.entries['UI-01'].choice,'skip')
  assert.equal(file.version,2)
  assert.ok(!JSON.stringify(file).includes(a))
  const legacy=structuredClone(file)
  legacy.version=1
  for(const item of legacy.changes)delete item.identity
  await blocked(p,legacy,'Review older backup')
  for(const changes of [[],[...file.changes,...file.changes],[{...file.changes[0],identity:undefined}],
      [{...file.changes[0],title:'other title'}],[{...file.changes[0],note:'other note'}]]){
    await blocked(p,{...file,changes})
  }
  const mixed=structuredClone(current)
  mixed.changes.find(x=>x.id==='UI-04').identity='0'.repeat(64)
  mixed.changes[mixed.changes.findIndex(x=>x.id==='UI-01')]=file.changes[0]
  mixed.entries['UI-01']=file.entries['UI-01']
  await blocked(p,mixed)
  assert.equal(await load(p,file),'Import decisions')
  await p.click('[data-command="close"]')
  assert.deepEqual((await backup(p)).entries,current.entries)
  await load(p,file)
  await p.click(apply)
  assert.deepEqual((await backup(p)).entries,{...current.entries,...file.entries})
  await p.click('#undo')
  assert.deepEqual((await backup(p)).entries,current.entries)
  assert.deepEqual(errors,[])
})
