'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { execFileSync } = require('node:child_process')
const { PNG } = require('pngjs')
const { compare, inputSource } = require('../capture.cjs')

function tmp(t) {
  const root = process.env.TMPDIR
  const dir = fs.mkdtempSync(path.join(root,'visual-engine-'))
  t.after(() => fs.rmSync(dir,{force:true,recursive:true}))
  return dir
}

test('only plain local HTTP is accepted for a live session', () => {
  for (const url of ['http://localhost:3000/', 'http://127.0.0.1/page', 'http://[::1]:3100']) {
    assert.ok(inputSource(url, false).target)
  }
  for (const url of ['file:///private/test.html', 'https://example.org/',
                     'http://127.0.0.1.example.org/', 'http://user:pass@localhost/']) {
    assert.throws(() => inputSource(url, false))
  }
})

test('exact count, bounds at edges, mismatched and invalid reference images', t => {
  const out=tmp(t), base=tmp(t)
  const image = new PNG({width:100,height:75})
  image.data.fill(255)
  const run = () => compare('mobile', PNG.sync.write(image), {out,base})
  assert.equal(run().reason,'missing')
  const file=path.join(base,'mobile.png')
  fs.writeFileSync(file,'not a png')
  assert.equal(run().reason,'invalid')
  fs.writeFileSync(file,PNG.sync.write(new PNG({width:3,height:8})))
  assert.equal(run().reason,'size')
  fs.writeFileSync(file, PNG.sync.write(image))
  assert.equal(run().changed,0)
  image.data[0]--
  image.data[4]--
  image.data[image.data.length-2]--
  const result=run()
  assert.equal(result.changed,3)
  assert.equal(result.total,7500)
  assert.equal(result.comparable,true)
  assert.deepEqual(result.regions,[{x:0,y:0,w:2,h:1},{x:99,y:74,w:1,h:1}])
  const diff=PNG.sync.read(fs.readFileSync(path.join(out,'mobile-diff.png')))
  assert.equal(diff.data.readUInt32BE(0),0xe43444ff)
})

test('real Chromium captures, two independent views and one responsive regression', t => {
  const root = tmp(t)
  const html=path.join(root,'pricing.html')
  const url=pathToFileURL(html).href
  function run(name, base=null) {
    const out=path.join(root,name)
    const buffer=execFileSync(process.execPath,[require.resolve('../capture.cjs')],{
      input:JSON.stringify({url,out,base,demo:true}), timeout:20_000
    })
    const {title,views}=JSON.parse(buffer.toString())
    assert.equal(title,'相册')
    for (const view of views) {
      for (const suffix of ['.png','-diff.png']) {
        const image=PNG.sync.read(fs.readFileSync(path.join(out,view.id+suffix)))
        assert.equal(image.width,view.width)
        assert.equal(image.height,view.height)
      }
    }
    return views
  }
  const page=color=>'<title>相册</title><style>body{margin:0}main{height:230px}div{width:80px;height:32px;margin-bottom:64px;background:white}@media(max-width:500px){div{background:'+color+'}}</style><main><div></div><div></div></main>'
  fs.writeFileSync(html,page('white'))
  const before=run('before')
  assert.deepEqual(before.map(v=>v.reason),['missing','missing'])
  assert.deepEqual(before.map(v=>v.width),[414,970])
  fs.writeFileSync(html,page('#123456'))
  const [mobile,desktop]=run('after',path.join(root,'before'))
  assert.equal(mobile.changed,2*80*32)
  assert.equal(mobile.regions.length,2)
  assert.equal(desktop.comparable,true)
  assert.equal(desktop.changed,0)
  assert.deepEqual(desktop.regions,[])
})

test('desktop first, optional mobile, full-page growth, shrink, and bounded height', {timeout:45000}, async t => {
  const {createServer} = require('node:http')
  const {once} = require('node:events')
  const {capture} = require('../capture.cjs')
  let height=1010
  const server=createServer((req,res)=>{
    res.writeHead(200,{'Content-Type':'text/html'})
    res.end('<!doctype html><title>Demo</title><style>body{margin:0}main{width:105%;background:blue;height:'+height+'px}</style><main></main>')
  })
  t.after(()=>server.close())
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const url='http://127.0.0.1:'+server.address().port+'/'
  const root=tmp(t)
  const dir=name=>path.join(root,name)
  const shot=(name,profile,bases)=>capture({url,out:dir(name),profile,pages:[{tag:'',url,bases}]})
  const png=(folder,file)=>PNG.sync.read(fs.readFileSync(path.join(dir(folder),file+'.png')))
  const original=await shot('default')
  assert.deepEqual(original.views.map(v=>[v.id,v.width,v.height]),[['desktop',1440,900]])
  const profile={width:994,height:560,mobile:true,fullPage:true}
  const both=await shot('both',profile)
  assert.deepEqual(both.views.map(v=>[v.id,v.width,v.height]),[['desktop',994,1010],['mobile',390,1010]])
  height=1030
  const longer=await shot('grow',profile,{desktop:dir('both'),mobile:null})
  const [desktop,mobile]=longer.views
  assert.equal(mobile.comparable,false)
  assert.equal(desktop.changed,994*20)
  assert.deepEqual(desktop.regions,[{x:0,y:1010,w:994,h:20}])
  assert.equal(png('grow','desktop-base').height,1030)
  assert.equal(png('grow','desktop-base').data.at(-1),0)
  assert.equal(png('grow','desktop').data.at(-1),255)
  height=1005
  const shorter=await shot('shrink',{...profile,mobile:false},{desktop:dir('both')})
  assert.equal(shorter.views[0].changed,994*5)
  assert.equal(png('shrink','desktop-base').height,1010)
  assert.equal(png('shrink','desktop').height,1010)
  assert.equal(png('shrink','desktop').data.at(-1),0)
  assert.equal(png('shrink','desktop-raw').height,1005)
  height=90000
  await assert.rejects(shot('oversize',profile),/整页高度超过/)
  await assert.rejects(shot('invalid',{width:-1}),/尺寸/)
})

for (const engine of ['auto', 'webkit']) test(engine+' isolates pages and supports script, style, full-page and mobile captures', {skip:engine==='webkit'&&process.platform!=='darwin', timeout:35000}, async t=>{
  const {createServer}=require('node:http')
  const {once}=require('node:events')
  const {capture}=require('../capture.cjs')
  const hits=[]
  const other=createServer((req,res)=>{hits.push('unexpected external');res.end('')})
  other.listen(0,'127.0.0.1')
  await once(other,'listening')
  const outside='http://127.0.0.1:'+other.address().port+'/other'
  const html='<!doctype html><title>Web</title><link rel="stylesheet" href="/doc.css"><div></div>'+
    '<img src="'+outside+'"><img src="/go"><script src="/app.js"></script>'
  const server=createServer((req,res)=>{
    hits.push(req.method+' '+req.url)
    if(req.url==='/doc.css')return res.writeHead(200,{'content-type':'text/css'}).end(
      'body{margin:0;min-height:1011px;background:#ffeedd}div{height:60px;background:red}@media(max-width:500px){div{background:blue}}')
    if(req.url==='/app.js')return res.writeHead(200,{'content-type':'text/javascript'}).end(
      'document.title="Loaded";fetch("/change",{method:"POST"}).catch(()=>{});fetch("'+outside+'").catch(()=>{});')
    if(req.url==='/go')return res.writeHead(302,{location:outside}).end()
    res.writeHead(200,{'Content-Type':'text/html'}).end(html)
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{other.close();server.close()})
  const url='http://127.0.0.1:'+server.address().port+'/'
  const out=tmp(t)
  const result=await capture({engine,url,out,profile:{width:991,height:601,mobile:true,fullPage:true}})
  assert.equal(result.title,'Loaded')
  assert.deepEqual(result.views.map(v=>[v.width,v.height]),[[991,1011],[390,1011]])
  for(const [name,color] of [['desktop',0xff0000ff],['mobile',0x0000ffff]]){
    const image=PNG.sync.read(fs.readFileSync(path.join(out,name+'.png')))
    assert.equal(image.data.readUInt32BE(0),color)
    assert.notEqual(image.data.at(-1),0)
  }
  assert.ok(!hits.includes('unexpected external'),hits.join(', '))
  assert.ok(!hits.some(s=>s.includes('/change')),hits.join(', '))
})

test('labels stay with the smallest matching region and ignore unrelated controls',()=>{
  const {titles}=require('../labels.cjs')
  const regions=[{x:0,y:0,w:700,h:60},{x:30,y:10,w:70,h:35},{x:0,y:100,w:25,h:20}]
  assert.deepEqual(titles(regions,[
    ['OK',35,12,60,26],['Cancel',120,10,90,33],['Cancel',120,10,90,33],
    ['Other',120,80,80,20],['Too long to serve as a short control label',215,10,300,33]
  ]),['Cancel','OK',''])
})
