// References are local to a workspace, URL, viewport and capture extent. The
// mobile reference is independent of the selected desktop dimensions.
import { createHash, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { access, copyFile, mkdir, rename, rm, readFile, writeFile } from 'node:fs/promises'
import { capture, data } from './runtime.mjs'
import names from './labels.cjs'
import { planRoutes } from './routes.mjs'
import { legacyReference, loadProfile, normalizeProfile } from './profile.mjs'

const hash = text => createHash('sha256').update(text).digest('hex')
const tagFor = (url,first) => url===first?'':'p'+hash(url).slice(0,8)+'-'
const deviceOf = view => view.id.endsWith('mobile')?'mobile':'desktop'

// Keep an established identity across a verified dev-server restart, even if
// the server picks a new port. Explicitly connecting another site starts fresh.
function referenceURL(source,url) {
  const page=new URL(url)
  return source.baseOrigin ? source.baseOrigin+page.pathname+page.search+page.hash : url
}
function folder(source,url,device) {
  const {width,height,fullPage}=source.profile
  const size=device==='desktop'?width+'x'+height:'390x844'
  const key=hash([source.storageRoot||source.path,referenceURL(source,url),device,size,fullPage?'full':'viewport'].join('\0'))
  return source.demo ? join(source.path,'.baseline',key) : join(data,'baselines-v2',key)
}

async function reference(source,url,device) {
  const dir=folder(source,url,device)
  try {
    await access(join(dir,device+'.png'))
    return dir
  } catch(e) { if (e.code!=='ENOENT') throw e }
  const {width,height,fullPage}=source.profile
  const legacySize=device==='mobile' || (width===1280 && height===800)
  if (!source.demo && !fullPage && legacySize) return legacyReference(source.storageRoot||source.path,referenceURL(source,url))
  return null
}

async function remember(source,out,view,signal) {
  const device=deviceOf(view), dir=folder(source,view.url,device)
  const temp=join(dir,randomUUID()+'.tmp')
  await mkdir(dir,{recursive:true,mode:0o700})
  try {
    // A shorter full-page capture may have a padded display copy for ui-diff.
    // Preserve the real height as the starting point for the next comparison.
    const file=join(out,view.id)
    try { await copyFile(file+'-raw.png',temp) }
    catch(e) { if(e.code!=='ENOENT')throw e; await copyFile(file+'.png',temp) }
    const labels={hash:hash(await readFile(temp)),elements:view.elements||[]}
    await writeFile(temp+'.json',JSON.stringify(labels),{mode:0o600})
    signal?.throwIfAborted()
    await rename(temp,join(dir,device+'.png'))
    await rename(temp+'.json',join(dir,device+'.json'))
  } finally { await Promise.all([temp,temp+'.json'].map(f=>rm(f,{force:true}))) }
}

export async function accept(source,snapshot,signal) {
  const selected=snapshot.views.filter(v=>snapshot.checked.includes(v.url))
  const repairs=selected.filter(v=>v.repairable)
  for (const view of repairs.length?repairs:selected) {
    await remember(source,snapshot.out,view,signal)
  }
}

async function original(out,id){
  const file=join(out,id)
  try{return await readFile(file+'-raw.png')}
  catch(e){if(e.code!=='ENOENT')throw e;return readFile(file+'.png')}
}

// Recheck the live page first. Never silently accept unseen edits made while
// the user was reviewing, or update a reference during an outage.
export async function resetBase(source,result,signal){
  const prior=source.book.head
  const repairs=result.views.filter(v=>v.repairable)
  const selected=repairs.length?repairs:result.views
  const frames=[]
  for(const view of selected){
    const bytes=await original(result.out,view.id)
    const previous=prior.views.find(v=>deviceOf(v)===deviceOf(view) && referenceURL(source,v.url)===referenceURL(source,view.url))
    if(!view.repairable && (previous ? !bytes.equals(await original(prior.out,previous.id)) : view.changed))
      throw Error('页面已变化，请先刷新再更新基准。')
    frames.push([view,bytes])
  }
  await accept(source,result,signal)
  for(const [v,bytes] of frames){
    const file=join(result.out,v.id)
    await writeFile(file+'.png',bytes)
    await writeFile(file+'-diff.png',bytes)
    await rm(file+'-raw.png',{force:true})
    await rm(file+'-base.png',{force:true})
    const height=bytes.readUInt32BE(20)
    Object.assign(v,{changed:0,comparable:true,regions:[],labels:[],contexts:[],height,total:height*v.width})
    delete v.repairable
    delete v.reason
  }
  result.rebased=true
  result.issues=[]
  result.newViews=[]
  result.newPages=[]
  source.dirty=new Set(result.views.filter(v=>v.changed).map(v=>v.url))
}

export async function compareProject(source,files,signal) {
  source.profile=source.profile===undefined && !source.demo
    ? await loadProfile(source.path,source.url) : normalizeProfile(source.profile)
  const {urls,affected}=await planRoutes(source.path,source.seeds,files)
  const pages=[]
  for(const url of urls) {
    const bases={desktop:await reference(source,url,'desktop')}
    if(source.profile.mobile)bases.mobile=await reference(source,url,'mobile')
    // Recheck outstanding changes and initialize any newly enabled viewport.
    if (Object.values(bases).every(Boolean) && affected && !affected.includes(url) && !source.dirty?.has(url)) continue
    pages.push({url,tag:tagFor(url,source.url),bases})
  }
  signal.throwIfAborted()
  const result=await capture(source.url,false,null,signal,pages,source.profile)
  signal.throwIfAborted()
  result.views.sort((a,b)=>Number(deviceOf(a)==='mobile')-Number(deviceOf(b)==='mobile'))
  // A service can exit while the browser is rendering. Verify the same
  // listener still owns the preview before saving even a first baseline.
  await source.verify?.()
  signal.throwIfAborted()
  result.urls=urls
  result.newPages=[]
  result.newViews=[]
  for (const page of pages) {
    const frames=result.views.filter(v=>v.url===page.url)
    if (!frames.length)continue
    for(const view of frames) {
      if(view.comparable){
        if(view.changed){
          const device=deviceOf(view),base=page.bases[device]
          const saved=await readFile(join(base,device+'.json'),'utf8').then(JSON.parse).catch(()=>null)
          let prior
          if(saved && saved.hash===hash(await readFile(join(base,device+'.png')))){
            prior=saved.elements
            const labels=names.titles(view.regions,view.elements,saved.elements)
            if(labels.some(Boolean))view.labels=labels
          }
          names.describe(view,view.elements,prior)
        }
        continue
      }
      if(page.bases[deviceOf(view)]) {
        view.repairable=true
        view.changed=0
        view.regions=[]
      } else {
        await remember(source,result.out,view,signal)
        result.newViews.push(view.id)
      }
    }
    if(frames.some(v=>v.repairable)) {
      result.issues.push({path:frames[0].path,repairable:true,url:page.url,error:'基准不完整，请在项目设置中修复基准。'})
    } else if(frames.every(v=>!v.comparable)) result.newPages.push(page.url)
  }
  source.dirty=new Set([...result.issues.filter(i=>i.repairable).map(i=>i.url),...result.views.filter(v=>v.changed).map(v=>v.url),
    ...pages.filter(p=>!result.checked.includes(p.url)).map(p=>p.url)])
  return result
}
