import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,writeFile,mkdir,rm,symlink,chmod} from 'node:fs/promises'
import {join,dirname} from 'node:path'
import {previewPlan,startPreview} from '../preview.mjs'

async function fixture(t){
  const dir=await mkdtemp(join(process.env.TMPDIR,'preview-test-'))
  const root=join(dir,'项目')
  await mkdir(root)
  t.after(()=>rm(dir,{recursive:true,force:true}))
  return {root,dir,put:(k,text)=>writeFile(join(root,k),text)}
}

test('only a regular root index makes a static preview eligible',async t=>{
  const {root,put}=await fixture(t)
  const report='singapore-ontology-assessment-20261226.html'
  await put(report,'<p>report</p>')
  assert.equal(await previewPlan(root),null)
  await put('summary.htm','<p>summary</p>')
  await mkdir(join(root,'docs'))
  await put('docs/index.html','<p>docs</p>')
  await symlink(report,join(root,'index.html'))
  assert.equal(await previewPlan(root),null)
  await put('index.htm','<p>site</p>')
  const plan=await previewPlan(root)
  assert.equal(plan.entry,'index.htm')
  const {url,close}=await startPreview(root,plan)
  t.after(close)
  for(const page of [url,new URL('/',url)])assert.equal(await (await fetch(page)).text(),'<p>site</p>')
  await rm(join(root,'index.html'))
  await put('index.html','<p>preferred</p>')
  assert.equal((await previewPlan(root)).entry,'index.html')
  await assert.rejects(startPreview(root,plan),/变更/)
})

test('static preview serves HTML, denies secrets, symlinks and cross-site reads and stops on abort',async t=>{
  const {root,dir,put}=await fixture(t)
  assert.equal(await previewPlan(root),null)
  await put('index.html','<p>hello</p>')
  await put('app.css','body{}')
  await put('private.json','{}')
  await put('.env','secret')
  await writeFile(join(dir,'other.js'),'no')
  await symlink(join(dir,'other.js'),join(root,'no.js'))
  await symlink(dir,join(root,'no'))
  const plan=await previewPlan(root)
  assert.equal(plan.kind,'static')
  const controller=new AbortController()
  const {url,close}=await startPreview(root,plan,{signal:controller.signal})
  t.after(close)
  assert.equal(await (await fetch(url)).text(),'<p>hello</p>')
  assert.equal(await (await fetch(url+'app.css?x')).text(),'body{}')
  for(const name of ['private.json','.env','no.js','no/other.js','%2e%2e%2fother.js'])
    assert.equal((await fetch(url+name)).status,404)
  assert.equal((await fetch(url,{headers:{origin:'https://example.org'}})).status,403)
  assert.equal((await fetch(url,{method:'POST'})).status,405)
  controller.abort()
  await assert.rejects(fetch(url))
})

test('launches only a revalidated project script and follows its actual listener', {skip:process.platform!=='darwin'},async t=>{
  const {root,dir,put}=await fixture(t)
  // Simulate a package runner without installation, internet access or user projects.
  const original=process.env.PATH
  process.env.PATH=dir+':'+dirname(process.execPath)+':'+original
  t.after(()=>{process.env.PATH=original})
  await writeFile(join(dir,'pnpm'),'#!/bin/sh\n[ "$1 $2" = "run dev" ] || exit 1\nnode app.cjs\n')
  await chmod(join(dir,'pnpm'),0o700)
  await put('pnpm-lock.yaml','')
  await put('app.cjs',`require('node:http').createServer((req,res)=>res.writeHead(200,{'Content-Type':'text/html'}).end('ok')).listen(0,'127.0.0.1')`)
  await put('package.json',JSON.stringify({scripts:{dev:'bad',start:'ignored'}}))
  const old=await previewPlan(root)
  await put('package.json',JSON.stringify({scripts:{dev:'node app.cjs'}}))
  await assert.rejects(startPreview(root,old),/变更/)
  const plan=await previewPlan(root)
  assert.equal(plan.command,'pnpm run dev')
  const server=await startPreview(root,plan)
  t.after(server.close)
  assert.equal(await (await fetch(server.url)).text(),'ok')
  server.close()
  await new Promise(resolve=>setTimeout(resolve,200))
  await assert.rejects(fetch(server.url))
})

test('ignores installation scripts and refuses unconfirmed plans',async t=>{
  const {root,put}=await fixture(t)
  await put('package.json',JSON.stringify({scripts:{dev:'npm install && vite'}}))
  assert.equal(await previewPlan(root),null)
  await put('package.json',JSON.stringify({scripts:{dev:'vite',predev:'npx some-tool'}}))
  assert.equal(await previewPlan(root),null)
  await put('package.json',JSON.stringify({scripts:{dev:'vite'},packageManager:'pnpm@10.0.0'}))
  assert.equal((await previewPlan(root)).command,'pnpm run dev')
  await assert.rejects(startPreview(root,{kind:'static'}),/变更/)
})
