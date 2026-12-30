'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const {join,resolve} = require('node:path')
const {pathToFileURL} = require('node:url')
const {chromium} = require('playwright')

const plugin=resolve(__dirname,'..',process.env.VC_PANEL_DIR || '.')
const url='http://127.0.0.1:3300/exploration', candidate='http://127.0.0.1:4173/'
const workspace='Folio'

async function open(t,initial,handlers={}) {
  let state={scopeId:1,version:1,workspace,...initial}
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const p=await browser.newPage({viewport:{width:320,height:740}})
  p.setDefaultTimeout(5000)
  const actions=[],errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.exposeFunction('request',(key,input)=>{
    if(key==='view'||key==='health')return state
    if(key==='project')return {name:workspace,same:true,urls:[url,candidate]}
    if(key==='change'){
      actions.push(input)
      if(input.value==='65536')return {actionError:'端口超出范围'}
      if(input.token || input.value===candidate)return state
      return {confirm:{url,workspace,token:'resolved'}}
    }
    return handlers[key](input)
  })
  await p.addInitScript(()=>{
    window.orca={plugin:{request:window.request,on:(_,f)=>window.send=f}}
  })
  await p.goto(pathToFileURL(join(plugin,'panel/index.html')).href)
  const send=async next=>{
    state={...next,version:state.version+1}
    await p.evaluate(s=>window.send(s),state)
  }
  return {p,actions,errors,send}
}

async function submit(p,selector,value) {
  const field=p.locator(selector)
  await field.fill(' '+value+' ')
  await field.press('Enter')
}

test('port entry and settings submit shorthand, confirmation uses the resolved page',async t=>{
  const {p,actions,errors,send}=await open(t,{idle:true})
  for(const selector of ['#entry-url','#url']){
    if(selector==='#url'){
      await send({scopeId:1,workspace,url,ready:true,views:[]})
      await p.click('#manage')
      await p.waitForSelector('#record:enabled')
    }
    for(const value of ['3300','3300/exploration']){
      await submit(p,selector,value)
      await p.waitForSelector('#bind-dialog[open]')
      assert.deepEqual(actions.at(-1),{action:'connect',value,scopeId:1})
      assert.equal(await p.innerText('#bind-url'),url)
      await p.click('#bind-cancel')
      await p.waitForSelector(selector+':focus')
    }
  }
  await submit(p,'#url','3300')
  await p.click('#bind-confirm')
  await p.locator('#source-dialog').waitFor({state:'hidden'})
  assert.deepEqual(actions.at(-1),{action:'connect',scopeId:1,value:url,token:'resolved'})
  assert.deepEqual(errors,[])
})

test('preview switcher works from the baseline and the review without covering toolbar actions',async t=>{
  const root=await fs.mkdtemp(join(process.env.TMPDIR,'panel-ports-'))
  const {startViewer,reviewHandlers}=await import(pathToFileURL(join(plugin,'review.mjs')).href)
  let child
  t.after(async()=>{child?.kill();await fs.rm(root,{recursive:true,force:true})})
  await fs.cp(join(plugin,'demo-review'),root,{recursive:true})
  const review=await startViewer(root,h=>{child=h},{panelOnly:true})
  const image=await fs.readFile(join(root,'UI-01-before.png'),'base64')
  const handlers={image:()=>({part:image,more:false})}
  reviewHandlers({panels:{handle:(k,fn)=>{handlers[k]=fn}}},version=>({version,url:review}))
  const base={scopeId:1,workspace,url,ready:true,paused:true,views:[{id:'desktop'}]}
  const {p,actions,send,errors}=await open(t,base,handlers)
  const trigger=p.locator('#switch-trigger'),menu=p.locator('#switcher')
  await p.waitForSelector('#baseline img')
  await trigger.click()
  await p.fill('#switch-url','5200')
  await send({...base,busy:true})
  await send({...base,busy:false,hasBase:true})
  assert.equal(await p.inputValue('#switch-url'),'5200')
  assert.ok(await p.locator('#switch-url:focus').count())
  await p.keyboard.press('Escape')
  await p.waitForSelector('#wait-title:has-text("暂无变化")')
  await trigger.click()
  await submit(p,'#switch-url','3300/exploration')
  await p.waitForSelector('#bind-dialog[open]')
  assert.deepEqual(actions.at(-1),{action:'connect',scopeId:1,value:'3300/exploration'})
  await p.click('#bind-cancel')
  if(await menu.isVisible())await p.keyboard.press('Escape')
  await send({...base,review,sessionId:'shot-123456',mode:'recent'})
  await p.waitForSelector('#quick-refresh')
  for(const width of [320,510,1280]){
    await p.setViewportSize({width,height:740})
    const clipped=await p.evaluate(()=>['switch-trigger','quick-refresh','summary'].filter(id=>{
      const el=document.getElementById(id)
      const r=el.getBoundingClientRect()
      return !r.width || r.left<0 || r.right>innerWidth ||
        !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    }))
    assert.deepEqual(clipped,[],width+'px')
    assert.match(await trigger.ariaSnapshot(),/button "[^"]+"/)
    await trigger.press('Enter')
    await menu.waitFor()
    await menu.getByText(/4173/).first().waitFor()
    assert.match(await menu.innerText(),/3300/)
    assert.ok(await menu.evaluate(el=>{
      const r=el.getBoundingClientRect()
      return r.x>=0 && r.right<=innerWidth && el.scrollWidth<=el.clientWidth
    }),width+'px')
    await p.keyboard.press('Escape')
    await menu.waitFor({state:'hidden'})
    await p.waitForSelector('#switch-trigger:focus')
    await trigger.click()
    await p.mouse.click(width-5,700)
    await menu.waitFor({state:'hidden'})
  }
  await send({...base,tracking:'site',views:[{id:'desktop',url,path:'/exploration'}],review,sessionId:'shot-123456',mode:'recent'})
  await p.waitForSelector('#quick-refresh')
  await trigger.click()
  await p.click('#switch-list button[title="'+url+'"]')
  await p.waitForSelector('#baseline img')
  await p.click('#back-to-feed')
  await p.waitForSelector('#quick-refresh')
  assert.equal(actions.length,1,'opening or dismissing the switcher must not reconnect')
  await trigger.click()
  await submit(p,'#switch-url','65536')
  await p.waitForSelector('#switch-problem:not(:empty)')
  assert.ok(await menu.isVisible())
  assert.ok(await p.locator('#canvas img').first().isVisible())
  await menu.getByText(/4173/).first().click()
  await menu.waitFor({state:'hidden'})
  assert.deepEqual(actions.at(-1),{action:'connect',scopeId:1,value:candidate})
  await trigger.click()
  await p.fill('#switch-url','5173')
  await send({scopeId:2,workspace:'Empty',idle:true})
  await p.waitForSelector('#entry-url')
  assert.ok(await menu.isHidden())
  assert.equal(await p.inputValue('#entry-url'),'')
  assert.deepEqual(errors,[])
})

test('browse sibling captures without changing the bound port or adding a row',async t=>{
  const data=new URL('/data',url).href
  const views=[{id:'desktop',url,path:'/exploration'},{id:'p12345678-desktop',url:data,path:'/data'}]
  const image=await fs.readFile(join(plugin,'demo-review','UI-01-before.png'),'base64')
  const ids=[]
  const {p,actions,errors}=await open(t,{url,ready:true,views,tracking:'site'},{
    image:input=>{ids.push(input.id);return {part:image,more:false}}
  })
  await p.waitForSelector('#baseline img')
  await p.click('#switch-trigger')
  await p.click('#switch-list button[title="'+data+'"]')
  await p.waitForSelector('#baseline img[alt*="data"]')
  assert.match(await p.innerText('#switch-trigger'),/\/data/)
  assert.match(await p.locator('#switch-trigger').ariaSnapshot(),/当前地址 http:\/\/127\.0\.0\.1:3300\/data"/)
  assert.equal(ids.at(-1),views[1].id)
  await p.click('#manage')
  assert.equal(await p.inputValue('#url'),'3300')
  assert.deepEqual(actions,[])
  assert.deepEqual(errors,[])
})
