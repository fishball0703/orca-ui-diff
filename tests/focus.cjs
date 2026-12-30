'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const {join,resolve} = require('node:path')
const {pathToFileURL} = require('node:url')
const {PNG} = require('pngjs')
const {chromium} = require('playwright')
const {changes} = require('../capture.cjs')

const plugin=resolve(__dirname,'..')
const width=1440, height=900
const interior={x:814,y:293,w:254,h:35}
const topRight={x:1164,y:12,w:254,h:35}, bottomLeft={x:19,y:818,w:109,h:54}
async function pair(dir,id,areas,includeRegions=true) {
  const a=new PNG({width,height}), b=new PNG({width,height})
  a.data.fill(255); b.data.fill(255)
  for(const {x,y,w,h} of areas) {
    for(let row=y;row<y+h;row++) {
      for(let col=x;col<x+w;col++) b.data.writeUInt32BE(0x4f79dbff,(row*width+col)*4)
    }
  }
  await fs.writeFile(join(dir,id+'-base.png'),PNG.sync.write(a))
  await fs.writeFile(join(dir,id+'.png'),PNG.sync.write(b))
  const result=changes(a,b)
  assert.deepEqual(result.regions,areas)
  return {id,path:'/'+id,comparable:true,width,height,changed:result.changed,
    regions:includeRegions?result.regions:[]}
}

// Measure the rendered screenshots in CSS pixels, including when a change
// is too close to an edge to center without exposing blank space.
async function checkPlacement(page,region) {
  await page.waitForFunction(()=>[...document.querySelectorAll('#canvas img')].every(i=>i.naturalWidth===1440))
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
  assert.equal(await page.locator('#canvas .focus-frame').count(),0)
  const geometry=await page.locator('#canvas .plane').evaluateAll((planes,region)=>planes.map(plane=>{
    const p=plane.getBoundingClientRect()
    const img=Array.from(plane.querySelectorAll('img')).find(i=>!i.hidden)
    const r=img.getBoundingClientRect()
    const scale=r.width/img.naturalWidth
    const inView=box=>box.left>=p.left-1 && box.top>=p.top-1 && box.right<=p.right+1 && box.bottom<=p.bottom+1
    const target=region ? new DOMRect(r.left+region.x*scale,r.top+region.y*scale,region.w*scale,region.h*scale) : r
    function offset(viewSize,imageSize,center){
      if(imageSize<=viewSize)return (viewSize-imageSize)/2
      return Math.max(viewSize-imageSize,Math.min(0,viewSize/2-center))
    }
    const left=offset(p.width,r.width,target.left-r.left+target.width/2)
    const top=offset(p.height,r.height,target.top-r.top+target.height/2)
    return {scale,visible:inView(target),zoomed:r.width>p.width || r.height>p.height,
      dx:r.left-p.left-left,dy:r.top-p.top-top}
  }),region||null)
  assert.ok(geometry.length)
  for (const view of geometry) {
    const details=JSON.stringify({region,geometry})
    assert.equal(view.visible,true,details)
    assert.equal(view.zoomed,!!region,details)
    assert.ok(Math.abs(view.dx)<=1.5 && Math.abs(view.dy)<=1.5,details)
    assert.ok(Math.abs(view.scale-geometry[0].scale)<0.001)
  }
  return geometry[0].scale
}
const ids=['UI-01','UI-02','UI-03','UI-04']
async function checkCurrent(page,index,region) {
  assert.equal(await page.textContent('#indicator'),index+' / '+ids.length)
  assert.equal(await page.getAttribute('#queue [aria-current="true"]','data-row'),ids[index-1])
  return checkPlacement(page,region)
}
async function checkModes(page) {
  await page.waitForSelector('#canvas img:visible')
  await page.waitForSelector('#change-focus:visible')
  await page.waitForSelector('#save:has-text("Saved locally")')
  assert.deepEqual(await page.locator('#queue [data-row]').evaluateAll(rows=>rows.map(r=>r.dataset.row)),ids)
  assert.doesNotMatch(await page.innerText('body'),/已检查|已暂停|相对基准|个像素|处变化|本次保存|search\.css/)
  assert.equal(await page.locator('#focus-change').getAttribute('aria-pressed'),'true')
  assert.equal(await page.locator('#region-nav').count(),0)
  const initial=await checkCurrent(page,1,interior)
  await page.locator('#canvas .plane').first().hover()
  await page.mouse.wheel(0,670)
  assert.equal(await checkCurrent(page,1,interior),initial)
  await page.click('#focus-full')
  assert.equal(await page.locator('#focus-full').getAttribute('aria-pressed'),'true')
  const fit=await checkPlacement(page)
  assert.ok(initial>fit*1.5)
  await page.click('#focus-change')
  assert.equal(await checkPlacement(page,interior),initial)

  await page.click('#next')
  await checkCurrent(page,2,topRight)
  for (const w of [390,219,707,1440]) {
    await page.setViewportSize({width:w,height:900})
    await checkPlacement(page,topRight)
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    if(w===219)await page.keyboard.press('ArrowRight')
    else await page.click('#next')
    await checkCurrent(page,3,bottomLeft)
    if(w===219)await page.keyboard.press('ArrowLeft')
    else await page.click('#actions [data-go="-1"]')
    await checkCurrent(page,2,topRight)
  }
  for(const mode of ['wipe','flip','split']) {
    await page.click('[data-view="'+mode+'"]')
    if(mode==='wipe'){
      await page.locator('.handle').press('Home')
      await page.locator('.handle').press('ArrowRight')
      assert.equal(await page.getAttribute('.handle','aria-valuenow'),'5')
    }
    await checkCurrent(page,2,topRight)
  }
  await page.click('#focus-full')
  await checkPlacement(page)
  await page.click('#queue [data-row="UI-02"]')
  await checkCurrent(page,2,topRight)
  await page.click('#queue [data-row="UI-03"]')
  await checkCurrent(page,3,bottomLeft)
  await page.click('#next')
  await page.waitForSelector('#change-focus',{state:'hidden'})
  await checkCurrent(page,4)
}

async function checkDecisions(page,panel,dir) {
  // UI-02 and UI-03 share an image pair. The panel reads the browser's votes
  // and edits one note without moving it to the other region or taking a page.
  const note='Keep this corner'
  assert.equal(await page.textContent('#total'),(panel?'2':'0')+' of 4 reviewed')
  await page.click('#queue [data-row="UI-02"]')
  if(panel){
    assert.equal(await page.getAttribute('[data-choice="take"]','aria-pressed'),'true')
    assert.equal(await page.inputValue('#note'),note)
  }else{
    await page.click('[data-choice="take"]')
    assert.equal(await page.textContent('#total'),'1 of 4 reviewed')
  }
  if(await page.locator('#note').isHidden())await page.click('#feedback')
  const edit=panel?note+' only':note
  await page.fill('#note',edit)
  await page.click('#done')
  await page.click('#next')
  await checkCurrent(page,3,bottomLeft)
  assert.equal(await page.inputValue('#note'),'')
  assert.equal(await page.getAttribute('[data-choice="take"]','aria-pressed'),'false')
  if(!panel)await page.click('[data-choice="skip"]')
  assert.equal(await page.getAttribute('[data-choice="skip"]','aria-pressed'),'true')
  assert.equal(await page.textContent('#total'),'2 of 4 reviewed')
  assert.equal(await page.textContent('#percent'),'50%')
  await page.waitForSelector('#save:has-text("Saved locally")')
  const saved=JSON.parse(await fs.readFile(join(dir,'decisions.json'),'utf8'))
  assert.deepEqual(saved.entries,{
    'UI-02':{choice:'take',note:edit},
    'UI-03':{choice:'skip',note:''}
  })
}

test('each changed region has independent focus, note and decision in the browser and panel', {timeout:45000}, async t=>{
  const dir=await fs.mkdtemp(join(process.env.TMPDIR,'ui-diff-focus-'))
  let child,browser
  t.after(async()=>{
    await browser?.close()
    child?.kill()
    await fs.rm(dir,{recursive:true,force:true})
  })
  const {runViewer}=await import('../runtime.mjs')
  const {reviewHandlers}=await import('../review.mjs')
  const views=[
    await pair(dir,'desktop',[interior]),
    await pair(dir,'p00000001-desktop',[topRight,bottomLeft]),
    await pair(dir,'p00000002-desktop',[bottomLeft],false)
  ]
  const url=await runViewer(dir,views,false,p=>{child=p})
  const manifest=JSON.parse(await fs.readFile(join(dir,'review.json'),'utf8'))
  assert.deepEqual(manifest.map(r=>r.id),ids)
  assert.deepEqual(manifest.map(r=>r.regions),[[interior],[topRight],[bottomLeft],[]])
  assert.equal(manifest[1].before,manifest[2].before)
  assert.equal(manifest[1].after,manifest[2].after)
  const model={ready:true,busy:false,demo:false,review:url,version:1,time:Date.now(),
    files:['search.css'],views,title:'Search',paused:true,urls:['/'],checked:['/']}
  const calls=new Map([['view',()=>model]])
  reviewHandlers({panels:{handle:(n,f)=>calls.set(n,f)}},()=>({url,version:1}))
  browser=await chromium.launch()
  const errors=[]
  for (const panel of [false,true]) {
    const page=await browser.newPage({viewport:{width:707,height:1020}})
    page.setDefaultTimeout(4200)
    page.on('pageerror',e=>errors.push(e.message))
    if(panel) {
      await page.exposeFunction('bridge',(name,input)=>calls.get(name)(input))
      await page.addInitScript(()=>{
        window.orca={plugin:{request:window.bridge,on(){}},on(){},theme:{colorScheme:'dark'}}
      })
    }
    await page.goto(panel ? pathToFileURL(join(plugin,'panel/index.html')).href : url)
    await checkModes(page)
    await checkDecisions(page,panel,dir)
    await page.close()
    assert.deepEqual(errors,[])
  }
})

test('changing capture settings uses one explicit screenshot without resuming a paused project',async t=>{
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:390,height:760}})
  page.setDefaultTimeout(4000)
  const changes=[]
  const model={ready:true,demo:false,paused:true,version:1,url:'http://127.0.0.1:4111/',
    profile:{width:1280,height:800,mobile:false,fullPage:false},views:[],hasBase:true}
  await page.exposeFunction('bridge',(name,input)=>{
    if(name==='view')return model
    if(name==='project')return {name:'Page',same:true,urls:[model.url]}
    if(name==='change'){
      changes.push(input)
      return {...model,profile:input.value,version:2}
    }
    throw Error(name)
  })
  await page.addInitScript(()=>{window.orca={plugin:{request:window.bridge,on(){}},on(){}}})
  await page.goto(pathToFileURL(join(plugin,'panel/index.html')).href)
  await page.click('#manage')
  assert.equal(await page.inputValue('#desktop-width'),'1280')
  assert.equal(await page.inputValue('#desktop-height'),'800')
  assert.equal(await page.isChecked('#include-mobile'),false)
  await page.click('#standard-size')
  await page.fill('#desktop-height','720')
  await page.check('#include-mobile')
  await page.check('#full-page')
  assert.ok(await page.locator('#source-dialog').evaluate(e=>e.scrollWidth<=e.clientWidth))
  await page.click('#apply-profile')
  await page.waitForSelector('#source-dialog',{state:'hidden'})
  assert.deepEqual(changes,[{action:'profile',value:{width:1440,height:720,mobile:true,fullPage:true}}])
  await page.click('#manage')
  assert.equal(await page.innerText('#pause'),'开启自动刷新')
  assert.equal(await page.inputValue('#desktop-height'),'720')
  assert.equal(await page.isChecked('#include-mobile'),true)
  assert.equal(await page.isChecked('#full-page'),true)
})

test('site capture ignores only tiny rounding noise and retains visible edits',()=>{
  const a=new PNG({width:128,height:32}),b=new PNG({width:128,height:32})
  a.data.fill(255);b.data.fill(255)
  b.data[0]=254
  assert.equal(changes(a,b).changed,1)
  assert.equal(changes(a,b,true).changed,0)
  b.data[127*4]=253
  assert.equal(changes(a,b,true).changed,1)
  for(let i=0;i<65;i++)b.data[i*4]=254
  assert.equal(changes(a,b,true).changed,66)
})

test('site filters subpixel diagonal coverage reversibly, without discarding small edits',()=>{
  const a=new PNG({width:96,height:24})
  a.data.fill(255)
  // A diagonal edge has stable dark and light neighbours on either side.
  const rows=[[43,90,234,255,255],[43,43,64,208,255],[43,43,43,48,172]]
  const draw=(img,rows)=>rows.forEach((row,y)=>row.forEach((c,x)=>{
    for(const line of [5+y,10-y])img.data.fill(c,4*(line*96+6+x),4*(line*96+6+x)+3)
  }))
  draw(a,rows)
  const b=PNG.sync.read(PNG.sync.write(a))
  draw(b,[[43,90,222,255,255],[43,43,55,198,255],[43,43,43,45,169]])
  assert.equal(changes(a,b).changed,10)
  assert.equal(changes(a,b,true).changed,0)
  assert.equal(changes(b,a,true).changed,0)
  // Single dot, tiny fill change, 1px rule, and an adjacent real edit.
  b.data.writeUInt32BE(0x000000ff,4*45)
  assert.equal(changes(a,b,true).changed,1)
  for(let i=70;i<76;i++)b.data.fill(248,4*i,4*i+3)
  assert.equal(changes(a,b,true).changed,7)
  b.data.writeUInt32BE(0xf5f5f5ff,4*(6*96+13))
  assert.ok(changes(a,b,true).changed>=8)
})
