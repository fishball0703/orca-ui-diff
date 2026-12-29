import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {mkdtemp,rm,copyFile,writeFile,readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {startViewer,reviewHandlers} from '../review.mjs'
const {chromium}=createRequire(import.meta.url)('playwright')

test('Copy for AI follows Decisions filters in both viewers while Download JSON stays complete', {timeout:45000},async t=>{
  const dir=await mkdtemp(join(process.env.TMPDIR,'copy-filter-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const demo=new URL('../demo-review/',import.meta.url)
  const [sample]=JSON.parse(await readFile(new URL('review.json',demo),'utf8'))
  for(const file of [sample.before,sample.after])await copyFile(new URL(file,demo),join(dir,file))
  const ids=['UI-01','UI-02','UI-03','UI-04','UI-05']
  await writeFile(join(dir,'review.json'),JSON.stringify(ids.map((id,i)=>({...sample,id,title:'按钮 '+(i+1)}))))
  const url=await startViewer(dir,h=>t.after(()=>h.kill()),{panelOnly:true})
  const handlers={}
  reviewHandlers({panels:{handle(k,f){handlers[k]=f}}},()=>({url,version:1}))
  handlers.view=handlers.health=()=>({review:url,version:1,scopeId:1,ready:true})
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const errors=[]
  async function open(panel){
    const page=await browser.newPage({viewport:panel?{width:1140,height:920}:{width:390,height:844}})
    page.setDefaultTimeout(5000)
    page.on('pageerror',e=>errors.push(e.message))
    if(panel)await page.exposeFunction('bridge',(k,v)=>handlers[k](v))
    await page.addInitScript(()=>{
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copied=text}})
      if(window.bridge)window.orca={plugin:{request:window.bridge,on(){}},files:{saveAs:async o=>window.backup=o.data}}
    })
    await page.goto(panel?new URL('../panel/index.html',import.meta.url).href:await handlers['review.url']({version:1}))
    await page.waitForSelector('#save:has-text("Saved locally")',{state:'attached'})
    return page
  }
  const copy=async page=>{
    await page.evaluate(()=>window.copied=null)
    await page.click('[data-command="copy"]')
    return page.evaluate(()=>window.copied)
  }
  const panel=await open(true)
  const copyButton=panel.locator('[data-command="copy"]')
  await panel.click('#summary')
  assert.ok(await copyButton.isDisabled())
  await panel.click('[data-summary="open"]')
  assert.ok(await copyButton.isEnabled())
  assert.deepEqual((await copy(panel)).match(/UI-\d+/g),ids)
  await panel.keyboard.press('Escape')
  const entries={
    'UI-01':{choice:'revise',note:'恢复提示文字'},
    'UI-02':{choice:'take',note:'保留现有颜色'},
    'UI-03':{choice:'skip',note:'暂缓移动位置'},
    'UI-04':{choice:'',note:'等设计确认'}
  }
  for(const [id,{choice,note}] of Object.entries(entries)){
    await panel.click('[data-row="'+id+'"]')
    if(choice)await panel.click('[data-choice="'+choice+'"]')
    if(!await panel.isVisible('#note'))await panel.click('#feedback')
    await panel.fill('#note',note)
    if(choice==='revise'){
      await panel.click('#summary')
      await panel.click('[data-summary="take"]')
      assert.ok(await copyButton.isDisabled())
      await panel.keyboard.press('Escape')
    }
  }
  await panel.waitForSelector('#save:has-text("Saved locally")')
  for(const page of [panel,await open(false)]){
    await page.click('#summary')
    const all=await copy(page)
    assert.deepEqual(all.match(/UI-\d+/g),ids.slice(0,4))
    assert.match(all,/只按 Needs work/)
    for(const [state,expected] of Object.entries({take:['UI-02'],skip:['UI-03'],revise:['UI-01'],open:['UI-04','UI-05']})){
      await page.click('[data-summary="'+state+'"]')
      const visible=await page.locator('.decided [data-link]').evaluateAll(els=>els.map(el=>el.dataset.link))
      assert.deepEqual(visible,expected)
      const report=await copy(page)
      assert.deepEqual(report.match(/UI-\d+/g),visible)
      for(const [id,{note}] of Object.entries(entries))assert.equal(report.includes(note),visible.includes(id))
      if(state==='revise')assert.match(report,/只按 Needs work/)
      else{
        assert.doesNotMatch(report,/Needs work|本轮没有返工请求/)
        assert.match(report,/请勿修改代码/)
      }
    }
    if(page===panel){
      await page.click('[data-command="export"]')
      const backup=JSON.parse(await page.evaluate(()=>window.backup))
      assert.deepEqual(backup.entries,entries)
      assert.deepEqual(backup.unreviewed,['UI-04','UI-05'])
    }
    await page.click('[data-summary="open"]')
    assert.equal(await copy(page),all)
    await page.click('[data-summary="take"]')
    await page.click('[data-command="all-decisions"]')
    assert.equal(await copy(page),all)
    await page.click('[data-summary="skip"]')
    await page.keyboard.press('Escape')
    await page.click('#summary')
    assert.equal(await copy(page),all)
    await page.keyboard.press('Escape')
  }
  // A saved edit in another window should refresh an open filter on focus.
  await panel.click('#summary')
  await panel.click('[data-summary="take"]')
  const other=await open(true)
  await other.click('[data-row="UI-03"]')
  await other.click('[data-choice="take"]')
  await other.waitForSelector('#save:has-text("Saved locally")')
  await panel.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await panel.waitForSelector('[data-row="UI-03"].take')
  const visible=await panel.locator('.decided [data-link]').evaluateAll(els=>els.map(el=>el.dataset.link))
  assert.deepEqual(visible,['UI-02','UI-03'])
  assert.deepEqual((await copy(panel)).match(/UI-\d+/g),visible)
  await panel.click('[data-summary="revise"]')
  await other.click('[data-row="UI-01"]')
  await other.click('[data-choice="skip"]')
  await other.waitForSelector('#save:has-text("Saved locally")')
  await panel.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await panel.waitForSelector('[data-row="UI-01"].skip')
  assert.ok(await copyButton.isDisabled())
  assert.equal(await panel.locator('.decided [data-link]').count(),0)
  assert.deepEqual(errors,[])
})
