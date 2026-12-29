'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { join, resolve } = require('node:path')
const { pathToFileURL } = require('node:url')
const { chromium } = require('playwright')

const plugin=resolve(__dirname,'..',process.env.VC_PANEL_DIR || '.')
const panel=pathToFileURL(join(plugin,'panel/index.html')).href

test('per-workspace review, late saves, stale loads, settings and preview selection', {timeout:45000}, async t=>{
  assert.ok(process.env.TMPDIR)
  const root=await fs.mkdtemp(join(process.env.TMPDIR,'panel-workspaces-'))
  const {startViewer,reviewHandlers}=await import(pathToFileURL(join(plugin,'review.mjs')).href)
  const browser=await chromium.launch()
  const children=[],errors=[],actions=[]
  t.after(async()=>{
    await browser.close()
    for(const child of children)child.kill()
    await fs.rm(root,{recursive:true,force:true})
  })

  // Intentionally use the same review catalog and clock time for both projects.
  const ids={}
  for(const name of ['A','B']){
    const dir=join(root,name)
    await fs.cp(join(plugin,'demo-review'),dir,{recursive:true})
    ids[name]=await startViewer(dir,p=>children.push(p),{panelOnly:true})
  }
  const page=await browser.newPage({viewport:{width:707,height:980}})
  page.setDefaultTimeout(4800)
  page.on('pageerror',e=>errors.push(e.message))
  let version=0
  const reviews=new Map()
  function state(workspace,extras={}){
    const s={version:++version,scopeId:'scope-'+version,workspace,ready:true,review:ids[workspace],
      sessionId:'shot-'+workspace,time:12,demo:false,idle:false,busy:false,views:[],...extras}
    reviews.set(s.version,{url:s.review,version:s.version})
    return s
  }
  let current=state('A')
  const calls=new Map()
  reviewHandlers({panels:{handle:(name,fn)=>calls.set(name,fn)}},v=>reviews.get(v))
  const save=Promise.withResolvers(),loaded=Promise.withResolvers(),stale=Promise.withResolvers()
  let slow
  calls.set('view',()=>current)
  calls.set('health',()=>current)
  calls.set('project',()=>({name:current.workspace,urls:[],same:true}))
  calls.set('change',arg=>{actions.push(arg);return current})
  await page.exposeFunction('bridge',async(name,input)=>{
    assert.ok(calls.has(name),name)
    if(name==='review.sync' && input.method==='POST' && input.version===1)await save.promise
    if(name==='review.data' && input.version===slow){
      loaded.resolve()
      await stale.promise
    }
    return calls.get(name)(input)
  })
  await page.addInitScript(()=>{
    const listeners=new Map()
    const on=(k,fn)=>listeners.set(k,fn)
    document.addEventListener('DOMContentLoaded',()=>document.documentElement.classList.add('dark'))
    window.orca={plugin:{request:window.bridge,on},on}
    window.sendState=s=>{void listeners.get('visual.state')(s)}
  })
  const send=async s=>{
    current=s
    await page.evaluate(state=>window.sendState(state),s)
  }
  const selected=id=>page.waitForSelector('[data-row="'+id+'"][aria-current=true]',{state:'attached'})
  await page.goto(panel)
  await page.waitForSelector('#save:has-text("Saved locally")')
  await page.locator('#next').click()
  await selected('UI-02')
  await page.locator('[data-view="wipe"]').click()
  await page.locator('[data-view="wipe"]').dragTo(page.locator('[data-view="split"]'))
  const first=()=>page.locator('#views button').first().getAttribute('data-view')
  assert.equal(await first(),'wipe')
  await page.locator('.handle').press('Home')
  await page.locator('.handle').press('ArrowRight')
  assert.equal(await page.locator('.handle').getAttribute('aria-valuenow'),'5')
  await page.locator('#feedback').click()
  await page.locator('#note').fill('A：保留原来的按钮')

  await send(state('B'))
  await selected('UI-01')
  await page.waitForSelector('#canvas[data-pane="wipe"] img:visible')
  assert.equal(await first(),'wipe')
  assert.equal(await page.locator('.handle').getAttribute('aria-valuenow'),'50')
  assert.equal(await page.locator('#note').inputValue(),'')
  save.resolve()
  await page.waitForSelector('#save:has-text("Saved locally")')
  await page.locator('[data-view="flip"]').click()
  await page.keyboard.press('p')
  await page.waitForSelector('#source-dialog[open]')
  assert.equal(await page.locator('#record').textContent(),'切换预览')
  await send(state('A'))
  await selected('UI-02')
  await page.waitForSelector('#canvas[data-pane="flip"] img:visible')
  assert.equal(await first(),'wipe')
  await page.waitForSelector('#source-dialog',{state:'hidden'})
  await page.locator('[data-view="wipe"]').click()
  assert.equal(await page.locator('.handle').getAttribute('aria-valuenow'),'5')
  await page.locator('[data-view="flip"]').click()
  assert.equal(await page.locator('#note').inputValue(),'A：保留原来的按钮')
  const notes=JSON.parse(await fs.readFile(join(root,'A','decisions.json'),'utf8'))
  assert.equal(notes.entries['UI-02'].note,'A：保留原来的按钮')
  await assert.rejects(()=>fs.access(join(root,'B','decisions.json')),{code:'ENOENT'})

  const abandoned=state('A')
  slow=abandoned.version
  await send(abandoned)
  await loaded.promise
  await send(state('B'))
  await selected('UI-01')
  await page.waitForSelector('#canvas[data-pane="flip"] img:visible')
  stale.resolve()
  await page.locator('#quick-refresh').click()
  await page.waitForFunction(()=>document.querySelector('#canvas')?.dataset.pane==='flip')
  assert.equal(actions.at(-1).scopeId,current.scopeId)
  assert.equal(await page.locator('#note').inputValue(),'')

  const idle={ready:false,idle:true,review:''}
  await send(state('C',{...idle,plan:{kind:'script',command:'npm run dev'}}))
  await page.locator('#start-preview').click()
  await page.waitForSelector('#launch-dialog[open]')
  const choices=[{url:'http://127.0.0.1:5173/',label:'Web'},{url:'http://127.0.0.1:4174/',label:'管理后台'}]
  await send(state('D',{...idle,choices}))
  await page.waitForSelector('#launch-dialog',{state:'hidden'})
  assert.equal(await page.locator('#wait-title').textContent(),'选择预览')
  assert.equal(await page.locator('#review img').count(),0)
  assert.equal(await page.locator('#preview-choices button').count(),2)
  assert.ok(await page.locator('#example').isHidden())
  for(const width of [219,390,707,1280]){
    await page.setViewportSize({width,height:760})
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll('#preview-choices button')].every(b=>b.scrollWidth<=b.clientWidth)))
  }
  await page.locator('#preview-choices button').last().click()
  await page.waitForSelector('#preview-choices button')
  assert.deepEqual(actions.at(-1),{action:'connect',value:choices[1].url,scopeId:current.scopeId})
  const long=Array.from({length:12},(_,i)=>({url:'http://127.0.0.1:'+(8100+i)+'/',label:'apps/product-catalog/enterprise/panel/'+i}))
  await page.setViewportSize({width:219,height:370})
  await send(state('E',{...idle,choices:long}))
  await page.waitForSelector('#preview-choices button:nth-child(12)')
  assert.ok(await page.locator('#preview-choices button').evaluateAll(bs=>bs.every(b=>b.scrollHeight<=b.clientHeight+1 && b.scrollWidth<=b.clientWidth+1)))
  assert.deepEqual(errors,[])
})

