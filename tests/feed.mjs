import assert from 'node:assert/strict'
import {test} from 'node:test'
import {cp,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createRequire} from 'node:module'
import {startViewer,reviewHandlers} from '../review.mjs'
const {chromium}=createRequire(import.meta.url)('playwright')

test('newest entries lead one searchable review, with original screenshots and isolated notes',async t=>{
  const root=await mkdtemp(join(process.env.TMPDIR,'merged-'))
  const browser=await chromium.launch()
  let handle
  t.after(async()=>{await browser.close();handle?.kill();await rm(root,{force:true,recursive:true})})
  const demo=fileURLToPath(new URL('../demo-review',import.meta.url))
  const parts=[]
  for(const [id,start,n] of [['now',13,1],['older',1,12]]){
    const out=join(root,id)
    await cp(demo,out,{recursive:true})
    const base=JSON.parse(await readFile(join(out,'review.json'),'utf8'))
    const rows=Array.from({length:n},(_,i)=>({...base[id==='now'?0:1],area:'首页',
      id:'UI-'+String(i+1).padStart(2,'0'),title:id==='now'?'搜索动态':'之前 '+(i+1)}))
    Object.assign(rows[0],{device:'desktop',area:'首页 · 桌面',
      path:(id==='now'?'/':'/timeline')+'?token=secret#private',
      context:id==='now'?{element:'input[aria-label="搜索动态"]',before:'显示占位文字「搜索动态」',after:'未设置占位文字'}:
        {element:'button「时间线」',before:'显示「旧版」',after:'显示「时间线」'}})
    await writeFile(join(out,'review.json'),JSON.stringify(rows))
    const when = id === 'now' ? new Date(2026,11,29,15,4,30) : new Date(2026,11,28,8,1,13)
    parts.push({root:out,id,start,time:when.getTime()})
  }
  const calls={}
  const review=await startViewer(parts[0].root,h=>handle=h,{panelOnly:true,feed:parts})
  const url='http://127.0.0.1:3300/'
  const state={ready:true,version:1,scopeId:1,review,mode:'recent',rounds:parts,url,tracking:'site',
    views:[{url,path:'/'},{url:url+'timeline',path:'/timeline'}]}
  reviewHandlers({panels:{handle(n,f){calls[n]=f}}},version=>({version:1,url:review}))
  calls.view=calls.health=()=>state
  const errors=[],assets=[]
  const p=await browser.newPage({viewport:{width:1040,height:1020}})
  await p.clock.setFixedTime(new Date(2026,11,29,16,1,0))
  p.setDefaultTimeout(4500)
  p.on('pageerror',e=>errors.push(e.message))
  await p.exposeFunction('bridge',(name,input)=>{
    if(name==='review.image')assets.push(input.key)
    return calls[name](input)
  })
  await p.addInitScript(()=>{
    window.orca={plugin:{request:window.bridge,on(){}}}
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>window.report=t}})
  })
  await p.goto(new URL('../panel/index.html',import.meta.url).href)
  const row=(page,id)=>page.locator('[data-row="UI-'+id+'"]')
  await row(p,'13').waitFor()
  assert.equal(await p.locator('#compare-mode').count(),0)
  assert.equal(await p.locator('#queue [data-row]').count(),13)
  assert.equal(await p.locator('#queue [data-fresh=true]').count(),1)
  assert.equal(await p.locator('#queue [data-row]').first().getAttribute('data-row'),'UI-13')
  assert.equal(await p.locator('#title').innerText(),'搜索动态')
  assert.equal(await row(p,'13').locator('time').textContent(),'15:04')
  assert.match(await row(p,'13').getAttribute('title'),/2026\/12\/29 15:04:30/)
  assert.equal(await row(p,'01').locator('time').textContent(),'12/28 08:01')
  assert.equal(await row(p,'12').locator('time').textContent(),'12/28 08:01')
  assert.equal(await row(p,'12').locator('time').getAttribute('datetime'),new Date(parts[1].time).toISOString())
  assert.ok(await p.locator('#queue .subline').evaluateAll(lines=>lines.every(el=>el.scrollWidth<=el.clientWidth)))
  assert.equal(assets.length,0)
  const loaded=page=>page.waitForFunction(()=>{const imgs=[...document.querySelectorAll('#canvas img[data-archive]')];return imgs.length===2&&imgs.every(img=>img.naturalWidth>0)})
  await row(p,'01').click()
  await loaded(p)
  assert.equal(new Set(assets).size,2)
  assert.equal(await p.locator('#title').innerText(),'之前 1')
  assert.ok((await p.locator('#switch-trigger').ariaSnapshot()).includes('当前地址 '+url+'timeline"'))
  // A historical selection owns the only highlight. Other pending rows
  // distinguish recency through their markers alone.
  const background=el=>getComputedStyle(el).backgroundColor
  const marker=el=>getComputedStyle(el.querySelector('.state'),'::before').backgroundColor
  assert.equal(await row(p,'01').evaluate(background),await p.locator('#queue').evaluate(el=>{
    const c=getComputedStyle(el).getPropertyValue('--queue-selected').trim()
    return 'rgb('+c.slice(1).match(/../g).map(n=>parseInt(n,16)).join(', ')+')'
  }))
  assert.equal(await row(p,'13').evaluate(background),'rgba(0, 0, 0, 0)')
  assert.equal(await row(p,'02').evaluate(background),'rgba(0, 0, 0, 0)')
  assert.equal(await row(p,'13').evaluate(marker),await row(p,'01').evaluate(background))
  assert.notEqual(await row(p,'13').evaluate(marker),await row(p,'02').evaluate(marker))
  await p.locator('#feedback').click()
  await p.locator('#note').fill('旧记录')
  await row(p,'13').click()
  await p.waitForSelector('#save:has-text("Saved locally")')
  assert.equal(await row(p,'01').locator('time').textContent(),'12/28 08:01')
  assert.ok((await p.locator('#switch-trigger').ariaSnapshot()).includes('当前地址 '+url+'"'))
  assert.equal(await p.locator('#note').inputValue(),'')
  assert.equal(JSON.parse(await readFile(join(root,'older','decisions.json'))).entries['UI-01'].note,'旧记录')
  await p.click('[data-choice="take"]')
  const copy=async()=>{
    await p.click('#summary')
    await p.click('[data-command="copy"]')
    await p.keyboard.press('Escape')
    return p.evaluate(()=>window.report)
  }
  const accepted=await copy()
  assert.match(accepted,/## Take\n\n- UI-13 · 搜索动态 · 首页 \/ · input/)
  assert.match(accepted,/## 待决定\n\n### UI-01 · 之前 1\n\n- 页面：\/timeline\n- 元素：button/)
  assert.match(accepted,/本轮没有返工请求/)
  assert.doesNotMatch(accepted,/桌面|手机|desktop|mobile|secret|private|2026|15:04|08:01|UI-02/i)
  await row(p,'02').click()
  await p.click('[data-choice="skip"]')
  await row(p,'13').click()
  await p.click('[data-choice="revise"]')
  await p.locator('#note').fill('恢复提示\n保留图标')
  const request=await copy()
  assert.match(request,/^## Needs work\n\n### UI-13/)
  assert.match(request,/用户批注：恢复提示\n  保留图标/)
  assert.match(request,/## Skip\n\n- UI-02/)
  assert.doesNotMatch(request,/## Take|本轮没有返工请求/)
  await p.locator('#search').fill('之前 11')
  await p.waitForSelector('[data-row="UI-11"]')
  assert.equal(await p.locator('#queue [data-row]').count(),1)
  const link=await calls['review.url']({version:1,feed:true})
  const q=await browser.newPage({viewport:{width:1200,height:920}})
  await q.clock.setFixedTime(new Date(2027,0,1,0,5,0))
  q.on('pageerror',e=>errors.push(e.message))
  q.setDefaultTimeout(5000)
  await q.goto(link+'#UI-01')
  await loaded(q)
  assert.equal(await q.locator('#note').inputValue(),'旧记录')
  assert.equal(await q.locator('#queue [data-row]').count(),13)
  assert.equal(await row(q,'01').locator('time').textContent(),'2026/12/28 08:01')
  await q.locator('[data-choice="revise"]').click()
  await q.setViewportSize({width:219,height:844})
  await q.click('#open-nav')
  await row(q,'01').waitFor()
  assert.match(await row(q,'01').getAttribute('aria-label'),/2026\/12\/28 08:01:13.*Needs work/)
  assert.ok(await row(q,'01').locator('.subline').evaluate(el=>el.scrollWidth<=el.clientWidth))
  assert.equal(await calls['review.image']({version:42,key:assets[0]}),null)
  assert.equal(await calls['review.image']({version:1,key:'../decisions.json'}),null)
  assert.deepEqual(errors,[])
})
