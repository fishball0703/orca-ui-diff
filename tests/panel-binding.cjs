'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const {pathToFileURL}=require('node:url')
const {join}=require('node:path')

test('pasted URL stays local until confirmed; cancel returns focus, switching invalidates it',async t=>{
  const b=await chromium.launch()
  t.after(()=>b.close())
  const p=await b.newPage({viewport:{width:219,height:520}})
  p.setDefaultTimeout(4000)
  const url='http://127.0.0.1:3300/exploration'
  const workspace='Noah Ontology'
  const state={version:1,scopeId:1,idle:true,workspace,suggestion:url}
  const actions=[]
  await p.exposeFunction('request',(key,input)=>{
    if(key!=='change')return state
    actions.push(input)
    if(input.action==='auto')return state
    if(input.value!==url)return {actionError:'请检查地址'}
    if(input.token)return state
    return {confirm:{workspace,url,token:'valid',service:'frontend'}}
  })
  await p.addInitScript(()=>{window.orca={plugin:{request:window.request,on:(_,f)=>window.send=f}}})
  await p.goto(pathToFileURL(join(__dirname,'../panel/index.html')).href)
  const field=p.locator('#entry-url'),btn=p.locator('#entry button'),dialog=p.locator('#bind-dialog')
  await field.waitFor()
  assert.equal(await field.inputValue(),url)
  assert.equal(actions.length,0)
  await p.locator('#refresh').click()
  await p.waitForSelector('#wait-text:has-text("未找到预览")')
  await field.fill('http://localhost:9999')
  await btn.click()
  await p.waitForSelector('#entry-url[aria-invalid=true]:focus')
  await field.fill(url)
  for(const mode of ['cancel','escape','accept','switch']){
    await btn.click()
    await dialog.waitFor()
    assert.equal(await dialog.locator('code').innerText(),url)
    assert.ok(await dialog.evaluate(n=>n.scrollWidth<=n.clientWidth))
    if(mode==='escape')await p.keyboard.press('Escape')
    if(mode==='cancel')await p.locator('#bind-cancel').click()
    if(mode==='accept')await p.locator('#bind-confirm').click()
    if(mode==='switch')await p.evaluate(s=>window.send(s),{...state,version:2,scopeId:2,workspace:'Empty',suggestion:''})
    await dialog.waitFor({state:'hidden'})
    if(mode==='escape'||mode==='cancel'){
      await p.waitForSelector('#entry-url:focus')
      assert.equal(await field.inputValue(),url)
      assert.ok(!actions.some(a=>a.token))
    }
  }
  assert.equal(await field.inputValue(),'')
  assert.deepEqual(actions.filter(a=>a.token),[{action:'connect',scopeId:1,value:url,token:'valid'}])
})
