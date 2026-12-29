import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {createRequire} from 'node:module'
const {chromium}=createRequire(import.meta.url)('playwright')

test('Copy for AI uses real frame evidence and notes without device, time or private input', {timeout:45000},async t=>{
  const dir=await mkdtemp(join(process.env.TMPDIR,'copy-fixture-'))
  process.env.UI_DIFF_HOME=join(dir,'profile')
  process.env.UI_DIFF_TMP=join(dir,'tmp')
  const {prepare,runViewer}=await import('../runtime.mjs')
  const {compareProject}=await import('../live.mjs')
  const {openBook,stageRound,selectRound,feedSources}=await import('../rounds.mjs')
  const {reviewHandlers}=await import('../review.mjs')
  const {build}=await import('../viewer/render.mjs')
  await prepare()
  let hint='placeholder="搜索动态"', handle
  const server=createServer((req,res)=>res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'}).end(
    '<!doctype html><input aria-label="搜索动态" '+hint+' style="font-size:18px"><input aria-label="其他" value="privateValue">'))
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const url='http://127.0.0.1:'+server.address().port+'/'
  const browser=await chromium.launch()
  t.after(async()=>{handle?.kill();server.close();await browser.close();await rm(dir,{recursive:true,force:true})})
  const source={path:dir,url,seeds:[url],baseOrigin:new URL(url).origin,profile:{width:1280,height:800,mobile:false,fullPage:false}}
  const signal=new AbortController().signal
  async function capture(){
    const shot=await compareProject(source,[],signal)
    assert.deepEqual(shot.issues,[])
    shot.time=Date.parse('2026-12-29T14:40:22Z')
    const candidate=await stageRound(source,await openBook(source),shot,signal)
    return candidate.commit()
  }
  await capture()
  hint=''
  const book=await capture()
  const {result}=await selectRound(source,book,'recent')
  const expected={element:'input[aria-label="搜索动态"]',before:'显示占位文字「搜索动态」',after:'未设置占位文字'}
  assert.deepEqual(result.views[0].contexts,[expected])
  assert.deepEqual(book.head.views[0].contexts,[expected])
  const feed=await feedSources(source,book)
  const urlId=await runViewer(result.out,result.views,false,h=>handle=h,{panelOnly:true,feed})
  const handlers={}
  reviewHandlers({panels:{handle(k,f){handlers[k]=f}}},()=>({url:urlId,version:1}))
  handlers.view=handlers.health=()=>({review:urlId,version:1,scopeId:1,mode:'recent',ready:true,rounds:book.rounds})
  const page=await browser.newPage({viewport:{width:1040,height:890}})
  page.setDefaultTimeout(5000)
  await page.exposeFunction('bridge',(k,v)=>handlers[k](v))
  const init=()=>{
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>window.copied=t}})
    if(window.bridge)window.orca={plugin:{request:window.bridge,on(){}}}
  }
  await page.addInitScript(init)
  await page.goto(new URL('../panel/index.html',import.meta.url).href)
  await page.waitForSelector('#queue time')
  await page.click('[data-choice="revise"]')
  await page.fill('#note','恢复原来的灰色提示文字。')
  await page.waitForSelector('#save:has-text("Saved locally")')
  async function copy(p){
    await p.click('#summary')
    await p.click('[data-command="copy"]')
    const result=await p.evaluate(()=>window.copied)
    await p.keyboard.press('Escape')
    return result
  }
  const report=await copy(page)
  for(const field of ['## Needs work','### UI-01 · 搜索动态','- 页面：首页 /','- 元素：'+expected.element,
    '- 变更前：'+expected.before,'- 变更后：'+expected.after,'- 用户批注：恢复原来的灰色提示文字。']){
    assert.ok(report.includes(field),report)
  }
  assert.doesNotMatch(report,/设备|视口|变更时间|2026|22:40|14:40|1280|800|desktop|mobile|privateValue|127\.0\.0|shot-/i)
  const external=await browser.newPage()
  external.setDefaultTimeout(5000)
  await external.addInitScript(init)
  await external.goto(await handlers['review.url']({version:1,feed:true}))
  await external.waitForSelector('#queue time')
  assert.equal(await copy(external),report)
  const file=join(result.out,'review.json')
  const saved=JSON.parse(await readFile(file,'utf8'))
  const digest=build(result.out).digest
  delete saved[0].context
  delete saved[0].path
  await writeFile(file,JSON.stringify(saved))
  const old=build(result.out)
  assert.equal(old.digest,digest)
  const fallback=JSON.parse(old.DATA).details['UI-01']
  assert.equal(fallback.element,undefined)
  assert.equal(fallback.after,'该区域为纯白')
})
