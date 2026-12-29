'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const {join,resolve}=require('node:path')
const {pathToFileURL}=require('node:url')
const {chromium}=require('playwright')

const plugin=resolve(__dirname,'..',process.env.VC_PANEL_DIR||'.')
test('feed and baseline reviews retain notes across narrow layouts, empty results, errors and repeated refresh', {timeout:45000},async t=>{
  const dir=await fs.mkdtemp(join(process.env.TMPDIR,'panel-rounds-'))
  const {startViewer,reviewHandlers}=await import(pathToFileURL(join(plugin,'review.mjs')).href)
  const browser=await chromium.launch(),calls=new Map(),handles=[],errors=[]
  t.after(async()=>{
    await browser.close()
    handles.forEach(h=>h.kill())
    await fs.rm(dir,{recursive:true,force:true})
  })
  const reviews={},versions=new Map()
  for(const key of ['recent','history']){
    const out=join(dir,key)
    await fs.cp(join(plugin,'demo-review'),out,{recursive:true})
    reviews[key]=await startViewer(out,h=>handles.push(h),{panelOnly:true})
  }
  const rounds=Array.from({length:30},(_,i)=>({id:'shot-'+String(i).padStart(6,'0'),time:Date.now()-10000*i,count:i+1}))
  rounds.splice(2,0,{...rounds[1],id:rounds[1].id+'-total',time:Date.now()-86400000,total:true,count:12})
  let state={scopeId:1,version:0,ready:true,paused:true,hasBase:true,views:[],rounds}
  function update(mode,roundId=rounds[0].id){
    const version=state.version+1,review=reviews[mode]||''
    versions.set(version,{version,url:review})
    state={...state,sessionId:mode,version,mode,review,roundId,unchanged:null,error:''}
    return state
  }
  update('recent')
  reviewHandlers({panels:{handle:(k,v)=>calls.set(k,v)}},v=>versions.get(v))
  calls.set('view',()=>state)
  calls.set('health',()=>state)
  calls.set('project',()=>({name:'Site',urls:[],same:true}))
  calls.set('change',({action,value,scopeId})=>{
    assert.equal(scopeId,state.scopeId)
    if(action==='refresh')return state={...state,unchanged:Date.now(),issues:[],error:''}
    assert.equal(action,'compare')
    return value.startsWith('shot-')?update('history',value):update(value)
  })
  const p=await browser.newPage({viewport:{width:730,height:803}})
  p.setDefaultTimeout(5000)
  p.on('pageerror',e=>errors.push(e.message))
  const requests=[]
  await p.exposeFunction('bridge',(k,v)=>{
    if(k==='review.data'||k==='review.url'){
      requests.push({name:k,feed:v.feed})
      // This fixture uses a single demo catalog as the complete feed.
      delete v.feed
    }
    return calls.get(k)(v)
  })
  await p.addInitScript(()=>{
    const handlers=new Map(),on=(name,fn)=>handlers.set(name,fn)
    window.orca={plugin:{request:window.bridge,on},on}
    window.send=value=>handlers.get('visual.state')(value)
  })
  await p.goto(pathToFileURL(join(plugin,'panel/index.html')).href)
  const back=p.locator('#back-to-feed')
  async function settings(){
    await p.locator('#quick-refresh').press('p')
    await p.waitForSelector('#source-dialog[open]')
  }
  const sizes=async()=>{
    for(const width of [219,263,299,320,350,390,421,461,707,1021,1280]){
      await p.setViewportSize({width,height:width<300?343:860})
      const clipped=await p.evaluate(()=>[...document.querySelectorAll('#rail #back-to-feed,#quick-refresh,#summary')].filter(b=>{
        const r=b.getBoundingClientRect()
        return r.x<0 || r.right>innerWidth || !b.contains(document.elementFromPoint(r.right-1,r.y+r.height/2))
      }).map(b=>b.id))
      assert.deepEqual(clipped,[],String(width))
    }
  }
  await p.waitForSelector('#quick-refresh')
  assert.equal(await p.locator('#compare-menu,#compare-mode').count(),0)
  assert.equal(await p.locator('#plugin-tools,#project-source,#full-review').count(),0)
  assert.deepEqual(await p.locator('.aside-bottom > *').evaluateAll(els=>els.map(el=>el.id)),['auto-small','progress'])
  assert.ok(await back.isHidden())
  assert.equal(requests[0].feed,true)
  await sizes()
  await p.locator('#help').click()
  await p.waitForSelector('#dialog .hotkeys li:has-text("项目设置") kbd:has-text("P")')
  await p.keyboard.press('p')
  assert.ok(await p.locator('#source-dialog').isHidden())
  await p.keyboard.press('Escape')
  await p.locator('#search').press('p')
  assert.equal(await p.locator('#search').inputValue(),'p')
  assert.ok(await p.locator('#source-dialog').isHidden())
  await p.locator('#search').press('Escape')
  await p.locator('#feedback').click()
  await p.locator('#note').press('p')
  assert.equal(await p.locator('#note').inputValue(),'p')
  assert.ok(await p.locator('#source-dialog').isHidden())
  await p.locator('#note').fill('只保留搜索图标')
  await settings()
  await p.locator('#compare-base').press('Enter')
  await p.waitForSelector('#wait-buttons #back-to-feed')
  assert.equal(await p.innerText('#wait-title'),'暂无变化')
  assert.equal(JSON.parse(await fs.readFile(join(dir,'recent','decisions.json'),'utf8')).entries['UI-01'].note,'只保留搜索图标')
  const failed=[{path:'/other',error:'未能加载页面。'}]
  await p.evaluate(s=>window.send(s),state={...state,issues:failed})
  assert.match(await p.innerText('#wait-text'),/\/other 未能加载页面/)
  assert.equal(await p.innerText('#refresh'),'重试')
  await p.locator('#refresh').click()
  await p.waitForSelector('#wait-text:has-text("没有新变化")')
  assert.equal(await p.innerText('#wait-title'),'暂无变化')
  await p.locator('#manage').click()
  await p.locator('#annotated-comparisons summary').click()
  await p.locator('#annotated-list button').click()
  await p.waitForSelector('#rail #back-to-feed')
  assert.equal(state.roundId,'shot-000001-total')
  assert.equal(requests.at(-1).feed,undefined)
  assert.equal(await p.locator('#note').inputValue(),'')
  await settings()
  assert.ok(await p.locator('#new-base').isDisabled())
  await p.keyboard.press('Escape')
  await sizes()
  await back.click()
  await p.waitForFunction(()=>document.querySelector('#note')?.value==='只保留搜索图标')
  await p.waitForSelector('#quick-refresh')
  assert.ok(await back.isHidden())
  assert.equal(requests.at(-1).feed,true)
  await p.locator('#quick-refresh').click()
  await p.waitForSelector('#toast:has-text("没有新变化")')
  await p.evaluate(s=>window.send(s),state={...state,issues:failed})
  assert.match(await p.innerText('#stale-review'),/\/other 未能加载页面/)
  await p.locator('#stale-review button').click()
  await p.locator('#stale-review').waitFor({state:'hidden'})
  assert.equal(await p.locator('#note').inputValue(),'只保留搜索图标')
  await p.evaluate(s=>window.send(s),state={...state,error:'截图失败。'})
  assert.ok(await p.locator('#canvas img').first().isVisible())
  await p.locator('#stale-review button').click()
  await p.locator('#stale-review').waitFor({state:'hidden'})
  await settings()
  await p.evaluate(s=>window.send(s),state={scopeId:2,version:state.version+1,idle:true})
  assert.ok(await p.locator('#source-dialog').isHidden())
  assert.equal(await p.locator('#annotated-list button').count(),0)
  assert.ok(requests.every(request=>request.name!=='review.url'))
  assert.deepEqual(errors,[])
})
