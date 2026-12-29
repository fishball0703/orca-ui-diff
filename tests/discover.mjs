import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile, realpath, symlink } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { join } from 'node:path'
import { discover, discoverSites, orderPreviews, orderSites, ownerFor } from '../discover.mjs'

const workspace = {id:'worktree:repo::/project',path:'/project'}
const servers = [{host:'127.0.0.1',port:'5173'},{host:'[::1]',port:'3000'}]
const tab = (url, fields={}) => ({url,worktreeId:'repo::/project',loaded:true,httpStatus:200,...fields})

test('prefer an active page, group by server and use home only without a known page', () => {
  const pages = [
    tab('http://localhost:5173/pricing'),
    tab('http://localhost:5173/offers.html',{active:true}),
    tab('http://localhost:5173/pricing'),
    tab('http://localhost:5173/other',{worktreeId:'repo::/other'}),
    tab('http://127.0.0.1:5173/missing',{httpStatus:404}),
    tab('http://127.0.0.1:8888/unknown')
  ]
  assert.deepEqual(orderPreviews(workspace,servers,pages),
    ['http://localhost:5173/offers.html','http://localhost:5173/pricing','http://[::1]:3000/'])
})

test('no remote, private, non-document, token, query, hash or mutating paths', () => {
  const urls = [
    'https://localhost:5173/', 'http://example.com:5173/', 'http://user:secret@localhost:5173/',
    'http://127.0.0.2:5173/', 'file:///index.html', 'bad URI',
    ...['?x=1','#page','credentials.json','logout','account/sign-out','foo/DELETE','%61pi/posts',
      'test%2freset','admin/settings','.env','token/123','a'.repeat(64)+'/'].map(s=>'http://localhost:5173/'+s)
  ]
  assert.deepEqual(orderPreviews(workspace,servers,urls.map(url=>tab(url))),
    ['http://127.0.0.1:5173/','http://[::1]:3000/'])
})

test('discovery never attaches to a remote host or a broad root', async () => {
  for (const w of [null,{path:'/'},{path:'../project'},{path:process.cwd(),hostId:'remote'}]) {
    assert.deepEqual(await discover(w),[])
  }
})

test('sites normalize loopback aliases without losing same-origin routes or sibling apps', () => {
  const web={...servers[0],pid:'1234',root:'/project/apps/web'}
  const dashboard={...servers[1],pid:'5678',root:'/project/apps/dashboard'}
  const pages=[
    tab('http://127.0.0.1:5173/pricing'),
    tab('http://localhost:5173/checkout',{active:true}),
    tab('http://127.0.0.1:5173/checkout'),
    tab('http://localhost:3000/dead',{active:true,loaded:false})
  ]
  assert.deepEqual(orderSites(workspace,[web,dashboard],pages),[
    {url:'http://localhost:5173/checkout',pid:web.pid,root:web.root,active:true},
    {url:'http://localhost:5173/pricing',pid:web.pid,root:web.root,active:false},
    {url:'http://[::1]:3000/',pid:dashboard.pid,root:dashboard.root,active:false}
  ])
  for(let i=0;i<20;i++)pages.push(tab('http://localhost:5173/blog/'+i))
  const many=orderSites(workspace,[web,dashboard],pages)
  assert.equal(many.length,12)
  assert.ok(many.some(s=>s.pid===dashboard.pid))
})

test('discover monorepo apps, exclude another worktree and recheck a reused port without HTTP', {
  skip:process.platform!=='darwin',timeout:18000
},async t=>{
  const root=await realpath(await mkdtemp(join(process.env.TMPDIR,'site-identity-')))
  const workspace=join(root,'工作区'), alias=join(root,'alias')
  const web=join(workspace,'apps/web'), admin=join(workspace,'apps/admin panel')
  const branch=join(workspace,'parallel-branch'), nested=join(branch,'apps/web')
  const children=[]
  async function stop(child) {
    if(child.exitCode===null && !child.signalCode) {
      const done=once(child,'exit')
      child.kill()
      await done
    }
  }
  t.after(async()=>{
    await Promise.all(children.map(stop))
    await rm(root,{recursive:true,force:true})
  })
  async function listen(cwd) {
    await mkdir(cwd,{recursive:true})
    await writeFile(join(cwd,'index.html'),'<main>Preview</main>')
    const child=spawn('/usr/bin/python3',['-I','-B','-u','-m','http.server','0','--bind','127.0.0.1'],{cwd})
    children.push(child)
    const [line]=await once(child.stdout,'data',{signal:AbortSignal.timeout(5000)})
    const port=String(line).match(/port (\d+)/)[1]
    return {child,port,site:{pid:String(child.pid),root:cwd,url:'http://127.0.0.1:'+port+'/',active:false}}
  }
  const [a,b,c]=await Promise.all([web,admin,nested].map(listen))
  await writeFile(join(branch,'.git'),'gitdir: ../.git/worktrees/branch')
  await symlink(workspace,alias)
  const byRoot=(a,b)=>a.root.localeCompare(b.root)
  assert.deepEqual((await discoverSites({path:alias})).sort(byRoot),[a.site,b.site].sort(byRoot))
  assert.deepEqual(await discoverSites({path:branch}),[c.site])
  assert.deepEqual(await ownerFor(a.site.url),{pid:a.site.pid,root:web})
  assert.deepEqual(await ownerFor('http://localhost:'+a.port+'/offers'),{pid:a.site.pid,root:web})
  assert.equal(await ownerFor('http://example.org:'+a.port+'/'),null)
  await stop(a.child)
  assert.equal(await ownerFor(a.site.url),null)
  // This deliberately unrecognized listener exits if anything connects.
  const other=spawn(process.execPath,['-e',
    'require("node:net").createServer(()=>process.exit(1)).listen('+a.port+',"127.0.0.1",()=>console.log("ready"))'
  ],{cwd:nested})
  children.push(other)
  await once(other.stdout,'data',{signal:AbortSignal.timeout(5000)})
  assert.deepEqual(await ownerFor(a.site.url),{pid:String(other.pid),root:nested})
  assert.deepEqual(await discoverSites({path:workspace}),[b.site])
  assert.equal(other.exitCode,null)
})

test('real listener must be owned by a recognized frontend in this workspace', {
  skip:process.platform!=='darwin',timeout:15000
}, async t => {
  const root = await mkdtemp(join(process.env.TMPDIR,'discover-'))
  const cwd = join(root,'Web UI')
  const other = join(root,'Other')
  t.after(() => rm(root,{recursive:true,force:true}))
  await Promise.all([cwd,other].map(async path => {
    await mkdir(path)
    await writeFile(join(path,'index.html'),'<main>Preview</main>')
  }))
  const children = []
  t.after(async () => {
    for (const child of children) if (child.exitCode===null && !child.killed) {
      const exit = once(child,'exit')
      child.kill()
      await exit
    }
  })
  async function serve(path, args) {
    const child = spawn('/usr/bin/python3',['-I','-u','-m','http.server','0','--bind','127.0.0.1',...args],{cwd:path})
    children.push(child)
    const [line] = await once(child.stdout,'data')
    return String(line).match(/port (\d+)/)[1]
  }
  const [port] = await Promise.all([serve(cwd,[]),serve(other,[]),serve(cwd,['--directory',other])])
  const nonWeb = spawn(process.execPath,['-e',"require('node:net').createServer().listen(0,'127.0.0.1',()=>console.log('listening'))"],{cwd})
  children.push(nonWeb)
  await once(nonWeb.stdout,'data')
  assert.deepEqual(await discover({path:cwd}), ['http://127.0.0.1:'+port+'/'])
})
