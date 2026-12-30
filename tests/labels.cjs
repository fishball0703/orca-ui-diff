'use strict'

const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {createServer}=require('node:http')
const {once}=require('node:events')
const {PNG}=require('pngjs')
const {elements,titles,contexts}=require('../labels.cjs')
const {capture,compare}=require('../capture.cjs')

function dir(t) {
  const out=fs.mkdtempSync(path.join(process.env.TMPDIR,'ui-labels-'))
  t.after(()=>fs.rmSync(out,{recursive:true,force:true}))
  return out
}

test('a removed placeholder near one side of an input retains its old or accessible name',()=>{
  const region=[{x:883,y:80,w:53,h:13}]
  const field=['搜索动态',851,69,195,34]
  const unrelated=['搜索人物、观点、主题',1003,11,254,35]
  assert.deepEqual(titles(region,[unrelated],[unrelated,field]),['搜索动态'])
  assert.deepEqual(titles(region,[unrelated,field]),['搜索动态'])
  assert.deepEqual(titles(region,[unrelated,field],[unrelated,field]),['搜索动态'])
})

test('resized control copy, removed controls, newly added controls and shifted neighbors',()=>{
  const regions=[{x:22,y:8,w:50,h:16},{x:150,y:3,w:80,h:34},{x:300,y:3,w:64,h:32}]
  const before=[['保存',12,3,64,32],['移除',150,3,80,34]]
  const after=[['确认保存',12,3,90,32],['插入',300,3,64,32]]
  assert.deepEqual(titles(regions,after,before),['保存 → 确认保存','移除','插入'])
  const swapped=[['移除',12,3,64,32],['保存',150,3,80,34]]
  assert.deepEqual(titles(regions,swapped,before),['移除','保存',''])
})

test('metadata skips malformed or sensitive labels and stays inside the screenshot',()=>{
  const allowed=['筛选',12,5,20,10]
  assert.deepEqual(elements([null,{},[123,1,1,1,1],['outside',10,90,8,8],
    ['bad',NaN,0,4,4],['https://private',10,0,4,5],['\u202ebad',0,0,4,5],
    ['bad',10,0,-3,4],['bad',0,1,3,4,5],allowed],100,80),[allowed])
  assert.deepEqual(elements([[...allowed,{tag:'button',source:'text',aria:'https://private',value:'secret'}]]),
    [[...allowed,{tag:'button',source:'text'}]])
  assert.deepEqual(elements([[...allowed,{tag:'button] invalid',source:'text'}]]),[allowed])
})

test('copy context requires unambiguous evidence for each region, including visible text changes',()=>{
  const regions=[{x:22,y:8,w:50,h:16},{x:150,y:3,w:80,h:34},{x:300,y:3,w:64,h:32}]
  const button=(name,x,w)=>[name,x,3,w,32,{tag:'button',source:'text'}]
  const before=[button('保存',12,64),button('取消',150,72)]
  const after=[button('确认保存',12,90),button('取消',163,72)]
  assert.deepEqual(contexts(regions,after,before),[
    {element:'button「确认保存」',before:'显示「保存」',after:'显示「确认保存」'},
    {element:'button「取消」',before:'左上角 (150, 3)',after:'左上角 (163, 3)'},null])
  const swapped=[button('取消',12,64),button('保存',150,72)]
  assert.ok(contexts(regions,swapped,before).every(row=>!row?.before))
  assert.equal(contexts(regions,[...after,button('取消',300,64)],before)[1],null)
  assert.deepEqual(contexts(regions,after.map(a=>a.slice(0,5)),before),[null,null,null])
  assert.equal(contexts(regions,after,before.map(a=>a.slice(0,5)))[0].before,undefined)
})

test('compare can use an earlier capture by absolute filename without replacing the fixed reference',t=>{
  const base=dir(t),out=dir(t),image=new PNG({width:90,height:55,fill:true})
  const fixed=PNG.sync.write(image)
  fs.writeFileSync(path.join(base,'desktop.png'),fixed)
  image.data[3]=255
  const prev=PNG.sync.write(image)
  const baseFile=path.join(base,'p02345678-desktop-raw.png')
  fs.writeFileSync(baseFile,prev)
  image.data[7]=255
  const current=PNG.sync.write(image)
  const view=compare('desktop',current,{out,base,baseFile})
  assert.equal(view.changed,1)
  assert.deepEqual(fs.readFileSync(path.join(out,'desktop-base.png')),prev)
  assert.deepEqual(fs.readFileSync(path.join(base,'desktop.png')),fixed)
  assert.throws(()=>compare('desktop',current,{out,baseFile:'relative.png'}),/绝对截图路径/)
})

for(const engine of ['auto','webkit'])test(engine+' stores only short labels from the captured frame, including accessible names', {
  skip:engine==='webkit' && process.platform!=='darwin', timeout:25000
},async t=>{
  const server=createServer((req,res)=>{
    res.writeHead(200,{'content-type':'text/html;charset=utf-8'}).end(`<!doctype html>
      <input type="search" aria-label="搜索动态" value="private">
      <input placeholder="搜索条目">
      <input placeholder="不可见提示" value="private">
      <button aria-label="筛选" style="width:42px;height:32px"><svg width="12" height="12"></svg></button>
      <button>保存<kbd>⌘S</kbd></button>
      <button hidden>hidden</button><button style="opacity:0">secret</button>
      <input type="password" aria-label="secret" placeholder="secret">
      <button style="position:absolute;top:950px">outside</button>
      <div contenteditable><strong>private</strong></div>
      <label><textarea>private</textarea></label>`)
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const url='http://127.0.0.1:'+server.address().port+'/'
  const result=await capture({url,engine,out:dir(t),profile:{width:1280,height:800}})
  assert.deepEqual(result.views[0].elements.map(a=>a[0]),['搜索动态','搜索条目','筛选','保存'])
  assert.equal(result.views[0].elements[2][5].source,'aria')
  assert.doesNotMatch(JSON.stringify(result.views[0].elements),/private|secret|不可见提示/)
})

for(const engine of ['auto','webkit'])test(engine+' distinguishes placeholder removal from accessible labels and hidden hints', {
  skip:engine==='webkit' && process.platform!=='darwin', timeout:25000
},async t=>{
  let extra='placeholder="搜索动态"'
  const server=createServer((req,res)=>res.writeHead(200,{'content-type':'text/html;charset=utf-8'}).end(
    '<!doctype html><input type="search" aria-label="搜索动态" '+extra+'>'))
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const url='http://127.0.0.1:'+server.address().port+'/'
  const take=async ()=>(await capture({url,engine,out:dir(t)})).views[0].elements
  const previous=await take(), region=[{x:14,y:10,w:52,h:14}]
  extra=''
  const current=await take()
  const element='input[aria-label="搜索动态"]'
  assert.deepEqual(contexts(region,current,previous),[{element,before:'显示占位文字「搜索动态」',after:'未设置占位文字'}])
  assert.deepEqual(contexts(region,current,previous.map(a=>a.slice(0,5))),[{element}])
  extra='value="private" placeholder="private hint"'
  const filled=await take()
  assert.doesNotMatch(JSON.stringify(filled),/private/)
  assert.deepEqual(contexts(region,filled,previous),[{element}])
})

for(const engine of ['auto','webkit'])test(engine+' refuses a visible dev error without discarding blank pages or hidden markers', {
  skip:engine==='webkit' && process.platform!=='darwin', timeout:30000
},async t=>{
  const content={
    '/vite':'<vite-error-overlay></vite-error-overlay><script>document.querySelector("vite-error-overlay").attachShadow({mode:"open"}).innerHTML=\'<div class="backdrop" style="position:fixed;inset:0">Error</div>\'</script>',
    '/webpack':'<div id="webpack-dev-server-client-overlay">Build failed</div>',
    '/next':'<nextjs-portal></nextjs-portal><script>document.querySelector("nextjs-portal").attachShadow({mode:"open"}).innerHTML=\'<div data-nextjs-dialog-overlay>Build failed</div>\'</script>',
    '/hidden':'<vite-error-overlay hidden>Error</vite-error-overlay><nextjs-portal></nextjs-portal><div id="webpack-dev-server-client-overlay" style="opacity:0">Error</div>',
    '/blank':''
  }
  const server=createServer((req,res)=>res.writeHead(200,{'content-type':'text/html'}).end('<!doctype html>'+content[req.url]))
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const url='http://127.0.0.1:'+server.address().port
  const pages=Object.keys(content).map((route,i)=>({url:url+route,tag:'p'+String(i).padStart(8,'0')+'-'}))
  const result=await capture({url,engine,out:dir(t),pages})
  assert.deepEqual(result.issues.map(v=>v.path),['/vite','/webpack','/next'])
  for(const issue of result.issues)assert.match(issue.error,/开发错误/)
  assert.deepEqual(result.checked,[url+'/hidden',url+'/blank'])
})

test('graphic hints identify the changed part and preserve matched controls and copy context',()=>{
  const image=['状态插图',100,100,300,180,{source:'graphic'}]
  const button=['保存',115,120,40,20,{tag:'button',source:'text'}]
  const regions=[{x:100,y:100,w:300,h:180},{x:115,y:120,w:40,h:20},
    {x:220,y:107,w:10,h:10},{x:270,y:109,w:10,h:10},{x:250,y:186,w:5,h:4}]
  assert.deepEqual(titles(regions,[image,button]),['状态插图 · 整体','保存','状态插图 · 上方 1','状态插图 · 上方 2','状态插图 · 中央'])
  assert.deepEqual(titles(regions,[],[image,button]),titles(regions,[image,button]))
  assert.deepEqual(contexts(regions,[image,button],[]),[null,{element:'button「保存」'},null,null,null])
  assert.deepEqual(elements([['private',0,0,100,100,{source:'graphic'}]]),[])
  const heading=['筛选',10,10,100,20,{tag:'h2',source:'text'}]
  assert.deepEqual(titles([{x:30,y:45,w:40,h:20},{x:30,y:450,w:40,h:20}],[heading]),['筛选下方',''])
})
