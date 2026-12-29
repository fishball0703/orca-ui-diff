import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { createHash, randomUUID } from 'node:crypto'
import { createRequire, registerHooks } from 'node:module'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const { PNG }=createRequire(import.meta.url)('pngjs')
const work=await mkdtemp(join(process.env.TMPDIR,'profile-test-'))
after(()=>rm(work,{recursive:true,force:true}))
const root=join(work,'site')
await mkdir(root)
const machine=new URL('../machine.mjs',import.meta.url).href
const runtime=new URL('../runtime.mjs',import.meta.url).href
const fixture=`
  export * from ${JSON.stringify(machine)}
  import { childEnv as defaults } from ${JSON.stringify(machine)}
  export const data=${JSON.stringify(work)}
  export const childEnv={ ...defaults, TMPDIR:data }
`
const hook=registerHooks({
  resolve(specifier,ctx,resolve) {
    if(specifier==='./machine.mjs' && ctx.parentURL===runtime)
      return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(fixture)}
    return resolve(specifier,ctx)
  }
})
const {normalizeProfile,loadProfile,saveProfile}=await import('../profile.mjs')
const {accept,compareProject}=await import('../live.mjs')
const {prepare,data}=await import(runtime)
hook.deregister()
assert.equal(data,work)
await prepare()

test('new projects start with a desktop viewport and settings are isolated by project and origin', async()=>{
  const url='http://localhost:5173/'
  const defaults={width:1440,height:900,mobile:false,fullPage:false}
  assert.deepEqual(normalizeProfile(),defaults)
  const custom={width:800,height:1600,mobile:true,fullPage:true}
  assert.deepEqual(await loadProfile(root,url),defaults)
  await saveProfile(root,url,custom)
  assert.deepEqual(await loadProfile(root,url+'pricing'),custom)
  assert.deepEqual(await loadProfile(root+'-2',url),defaults)
  assert.deepEqual(await loadProfile(root,'http://localhost:5174/'),defaults)
  for(const bad of [null,[],{height:499},{height:1601},{width:799},{width:2561},
      {width:850.5},{height:'500'},{mobile:'false'},{fullPage:0}]){
    assert.throws(()=>normalizeProfile(bad))
    await assert.rejects(saveProfile(root,url,bad))
  }
  assert.deepEqual(await loadProfile(root,url),custom)
})

test('a legacy baseline survives desktop-first capture, profile changes and independent mobile updates', {timeout:55000}, async t=>{
  const server=createServer((req,res)=>{
    res.writeHead(200,{'content-type':'text/html'})
    res.end('<!doctype html><style>body{margin:0}main{width:60px;height:20px;background:red}</style><main></main>')
  })
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve))})
  const url='http://127.0.0.1:'+server.address().port+'/'
  const signal=new AbortController().signal
  const old=join(work,'baselines-v1',createHash('sha256').update(root+'\0'+url).digest('hex'))
  const version=randomUUID()
  await mkdir(join(old,version),{recursive:true})
  await writeFile(join(old,'current'),version)
  for(const [name,width,height] of [['desktop',1280,800],['mobile',390,844]]) {
    const img=new PNG({width,height})
    img.data.fill(255)
    await writeFile(join(old,version,name+'.png'),PNG.sync.write(img))
  }
  const src={path:root,url,seeds:[url],demo:false}
  const check=()=>compareProject(src,[],signal)
  const first=await check()
  assert.deepEqual(src.profile,{width:1280,height:800,mobile:false,fullPage:false})
  assert.deepEqual(first.views.map(v=>[v.id,v.changed]),[['desktop',1200]])
  await accept(src,first,signal)
  src.profile.mobile=true
  const both=await check()
  assert.deepEqual(both.views.map(v=>[v.id,v.changed]),[['desktop',0],['mobile',1200]])
  src.profile.width=1440
  const wide=await check()
  assert.deepEqual(wide.newViews,['desktop'])
  assert.deepEqual(wide.newPages,[])
  assert.equal(wide.views[1].changed,1200)
  src.profile.fullPage=true
  const full=await check()
  assert.deepEqual(full.newViews,['desktop','mobile'])
  assert.deepEqual(full.newPages,[url])
  src.profile.fullPage=false
  src.profile.width=1280
  const restored=await check()
  assert.deepEqual(restored.views.map(v=>[v.id,v.changed]),[['desktop',0],['mobile',1200]])
  assert.equal(await readFile(join(old,'current'),'utf8'),version)
  const newSite={path:root,url:url+'catalog',seeds:[url+'catalog'],profile:normalizeProfile()}
  const desktop=await compareProject(newSite,[],signal)
  assert.deepEqual(desktop.newViews,['desktop'])
  newSite.profile.mobile=true
  const added=await compareProject(newSite,[],signal)
  assert.deepEqual(added.newViews,['mobile'])
  assert.ok(added.views[0].comparable)
  assert.deepEqual(added.issues,[])
})
