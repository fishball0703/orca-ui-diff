// Each session root is the fixed-baseline comparison. Its recent/ directory
// owns an independent review against the last successful frame, including
// independent decisions. A small atomic index is the only moving pointer.
import { createHash, randomUUID } from 'node:crypto'
import { basename, join } from 'node:path'
import { access, copyFile, link, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { data } from './runtime.mjs'
import { replacement } from './connection.mjs'
import engine from './capture.cjs'
import names from './labels.cjs'

const directory = join(data,'rounds-v1')
const validId = id => typeof id==='string' && /^shot-[a-zA-Z0-9]{6}$/.test(id)
const session = id => {
  if(!validId(id))throw Error('无效的截图编号。')
  return join(data,'sessions',id)
}
const route = url => { const u=new URL(url);return u.pathname+u.search+u.hash }
const entryKey=source=>source.tracking==='site'?'[site]':route(source.url)
const key = v => route(v.url)+'\0'+v.id.split('-').at(-1)
const count = r => r.views.reduce((n,v)=>n+(v.changed?v.regions.length:0),0)
const indexPath = source => {
  const {width,height,mobile,fullPage}=source.profile
  const scope=[source.storageRoot||source.path,source.baseOrigin,entryKey(source),width,height,mobile,fullPage]
  return join(directory,createHash('sha256').update(JSON.stringify(scope)).digest('hex')+'.json')
}
async function exists(file) {
  try{await access(file);return true}catch(e){if(e.code!=='ENOENT')throw e;return false}
}

async function saveRecord(source,result,incremental=false) {
  const {out,title,views,checked,urls,issues,time,files,newViews,newPages}=result
  const record={title,views,checked,urls,issues,time,files,newViews,newPages,incremental,missed:result.missed,
    rebased:result.rebased,app:source.path,baseOrigin:source.baseOrigin,profile:source.profile,entry:entryKey(source)}
  await writeFile(join(out,'capture.json'),JSON.stringify(record),{mode:0o600,flag:'wx'})
}

async function readRecord(source,id,incremental=false) {
  const out=incremental?join(session(id),'recent'):session(id)
  const r=JSON.parse(await readFile(join(out,'capture.json'),'utf8'))
  if((r.app && r.app!==source.path) || (r.baseOrigin && r.baseOrigin!==source.baseOrigin) ||
     (r.entry && r.entry!==entryKey(source)) ||
     (r.profile && JSON.stringify(r.profile)!==JSON.stringify(source.profile)) ||
     !r.views?.length || !r.views.every(v=>/^(?:p[0-9a-f]{8}-)?(?:mobile|desktop)$/.test(v.id)))
    throw Error('截图与当前项目不匹配。')
  const reurl=url=>replacement(url,[source.url])
  for(const v of r.views)v.url=reurl(v.url)
  for(const k of ['checked','urls'])r[k]=(r[k]||[]).map(reurl)
  for(const issue of r.issues||[])if(issue.url)issue.url=reurl(issue.url)
  return {...r,out}
}

async function reviewed(id){
  for(const dir of [session(id),join(session(id),'recent')]){
    const files=await readdir(dir).catch(e=>{if(e.code==='ENOENT')return [];throw e})
    if(files.some(name=>name.startsWith('decisions.')||name==='.decisions.lock'))return true
  }
  return false
}

function numberRows(rounds){
  // Keep UI numbers stable even when an old round expires. Upgrade 0.7
  // indexes in memory, writing the offsets with the next actual change.
  let next=1
  for(let i=rounds.length-1;i>=0;i--){
    const r=rounds[i]
    if(!Number.isSafeInteger(r.start) || r.start<next)r.start=next
    next=r.start+r.count
  }
  return rounds
}

// Keep the newest 30 rounds per scope, plus older reviews with notes or
// decisions. A hard link in a retained pair keeps its pixels alive on its own.
async function retain(rounds){
  numberRows(rounds)
  const retained=rounds.slice(0,30)
  for(const item of rounds.slice(30))if(await reviewed(item.id))retained.push(item)
  return retained
}

async function publish(source,head,retained,signal){
  const record={head:basename(head.out),rounds:retained}
  await mkdir(directory,{recursive:true,mode:0o700})
  const file=indexPath(source),tmp=file+'.'+randomUUID()
  try{
    await writeFile(tmp,JSON.stringify(record),{mode:0o600,flag:'wx'})
    signal?.throwIfAborted()
    await rename(tmp,file)
  }finally{await rm(tmp,{force:true})}
  return {head,rounds:retained}
}

export async function openBook(source){
  let index
  try{index=JSON.parse(await readFile(indexPath(source),'utf8'))}
  catch(e){if(e.code!=='ENOENT' && !(e instanceof SyntaxError))throw e}
  if(index && Array.isArray(index.rounds)){
    const rounds=numberRows(index.rounds.filter(r=>validId(r.id)&&Number.isSafeInteger(r.time)&&Number.isSafeInteger(r.count)&&r.count>0))
    // A user may have cleared individual local captures. Do not strand the
    // worker in the loading state or pick up a directory from another scope.
    const head=await readRecord(source,index.head).catch(()=>null)
    if(head && (await Promise.all(head.views.map(v=>exists(join(head.out,v.id+'.png'))))).every(Boolean))
      return {head,rounds}
    return {head:null,rounds}
  }
  // Only adopt an older installation's explicitly saved project pointer.
  // Unscoped files found by walking the sessions directory are not evidence
  // of project identity (ports are reused).
  if(source.last){
    const head=await readRecord(source,source.last).catch(()=>null)
    if(head){
      const rounds=count(head)?[{id:source.last,time:head.time,count:count(head),start:1}]:[]
      return {head,rounds}
    }
  }
  return {head:null,rounds:[]}
}

// resolve paths only from the current workspace index, never from panel input
export async function feedSources(source,book){
  const parts=[]
  for(const r of book.rounds){
    try{
      const capture=await readRecord(source,r.id,r.incremental===true)
      if(count(capture)!==r.count)throw Error("对比记录不完整。")
      parts.push({root:capture.out,start:r.start,time:r.time,id:r.id})
    }catch(e){
      if(!parts.length)throw e
      // A missing archived screenshot must not block the newest comparison.
    }
  }
  return parts
}

// Show an archived cumulative entry only if it has its own review. A
// previous cumulative UI-01 may not refer to that round's incremental UI-01.
export async function menuRows(book){
  const list=[]
  for(const {id,time,count:n,incremental} of book.rounds){
    list.push({id,time,count:n})
    if(!incremental || id===basename(book.head.out))continue
    const file=join(session(id),'decisions.json')
    if(!await exists(file))continue
    try{
      const {entries}=JSON.parse(await readFile(file,'utf8'))
      if(!Object.values(entries).some(d=>d.note || d.choice))continue
      const capture=JSON.parse(await readFile(join(session(id),'capture.json'),'utf8'))
      list.push({id:id+'-total',time,count:count(capture),total:true})
    }catch{ /* A damaged note should not block the rest of the menu. */ }
  }
  return list
}

export async function selectRound(source,book,value){
  const {head,rounds}=book
  if(!head)throw Error('请先截图。')
  const current=basename(head.out)
  if(value==='total' || (value==='recent' && !rounds.length))
    return {result:head,mode:value,roundId:current}
  const historicalTotal=typeof value==='string' && value.endsWith('-total')
  const id=historicalTotal?value.slice(0,-6):value
  const selected=value==='recent'?rounds[0]:rounds.find(item=>item.id===id)
  if(!selected)throw Error('找不到这轮对比。')
  if(historicalTotal)return {result:await readRecord(source,id),mode:'history',roundId:value}
  const mode=selected.id===rounds[0].id?'recent':'history'
  const result=selected.incremental ? await readRecord(source,selected.id,true)
    : selected.id===current ? head : await readRecord(source,selected.id)
  return {result,mode,roundId:selected.id}
}

async function share(file,target){
  try{await link(file,target)}
  catch(e){
    if(!['ENOTSUP','EPERM','EXDEV','EMLINK','EOPNOTSUPP'].includes(e.code))throw e
    await copyFile(file,target)
  }
}

async function raw(snapshot,v){
  const file=join(snapshot.out,v.id)
  return await exists(file+'-raw.png')?file+'-raw.png':file+'.png'
}

async function deltaView(head,view,prior,previous,out,profile,site){
  const {id,url,path,tag,elements}=view
  const dest=join(out,id),file=join(head.out,id)
  let diff
  // A previous frame can have matched a baseline that has since changed
  // in a different profile. When present, always use that frame itself.
  if(!previous || !view.comparable){
    for(const suffix of view.changed?['-base.png','.png','-diff.png']:['.png','-diff.png'])
      await share(file+suffix,dest+suffix)
    const {elements:unused,...rest}=view
    diff=rest
  }else{
    const baseFile=await raw(prior,previous)
    const current=await raw(head,view)
    const buffer=await readFile(current)
    const before=await readFile(baseFile)
    if(before.equals(buffer)){
      await share(current,dest+'.png')
      await share(current,dest+'-diff.png')
      const width=buffer.readUInt32BE(16),height=buffer.readUInt32BE(20)
      diff={id,width,height,changed:0,total:width*height,regions:[],comparable:true}
    }else{
      diff=engine.compare(id,buffer,{out,baseFile,profile,site})
      if(!diff.comparable)throw Error('无法读取上一次截图，请检查本地记录。')
      // Padded full-page pairs are display copies. Only link originals when
      // their real heights match the display height.
      for(const [src,bytes,suffix] of [[current,buffer,'.png'],[baseFile,before,'-base.png']]){
        if(diff.height!==bytes.readUInt32BE(20) || (!diff.changed && suffix==='-base.png'))continue
        await rm(dest+suffix)
        await share(src,dest+suffix)
      }
    }
  }
  const labels=names.titles(diff.regions,elements,previous?.elements)
  if(labels.some(Boolean))diff.labels=labels
  // The previous successful frame and fixed reference can differ.
  if(previous && view.comparable && diff.changed)
    names.describe(diff,elements,previous.elements)
  return {...diff,url,path,tag}
}

export async function stageRound(source,book,head,signal,{rebase=false}={}){
  if(rebase){
    await saveRecord(source,head)
    return {head,rounds:book.rounds,mode:'total',commit:()=>publish(source,head,book.rounds,signal)}
  }
  const prior=book.head, old=new Map(prior?.views.map(v=>[key(v),v]))
  const out=join(head.out,'recent')
  await mkdir(out,{mode:0o700})
  const views=[]
  for(const v of head.views){
    signal?.throwIfAborted()
    views.push(await deltaView(head,v,prior,old.get(key(v)),out,source.profile,source.tracking==='site'))
  }
  const recent={...head,out,views}
  const n=count(recent)
  // A different viewport selection can update a shared fixed reference.
  // Refresh the cumulative copy even if the latest two frames are identical.
  let sameBase=true
  for(const v of head.views){
    const prev=old.get(key(v))
    if(!prev)continue
    if(!!v.changed!==!!prev.changed){sameBase=false;continue}
    if(!v.changed)continue
    const before=join(prior.out,prev.id+'-base.png'),current=join(head.out,v.id+'-base.png')
    if(!(await readFile(current)).equals(await readFile(before))){sameBase=false;continue}
    await rm(current)
    await share(before,current)
  }
  const same=prior && !head.missed?.length && !prior.missed?.length && sameBase && !n && !head.issues.length && !prior.issues.length &&
    !head.newViews?.length && head.urls.map(route).sort().join('\n')===prior.urls.map(route).sort().join('\n')
  if(same){
    await rm(head.out,{recursive:true,force:true})
    return null
  }
  // A partial failure must not consume a successful frame. The next retry
  // still compares every affected page against the same prior capture.
  if(head.issues.length && prior){
    await rm(head.out,{recursive:true,force:true})
    return {failed:true,issues:head.issues,checked:head.checked,urls:head.urls}
  }
  const rounds=[...book.rounds]
  if(n && !head.issues.length){
    await saveRecord(source,recent,true)
    rounds.unshift({id:basename(head.out),time:head.time,count:n,incremental:true})
  }else await rm(out,{recursive:true,force:true})
  await saveRecord(source,head)
  // Do not publish this candidate until the viewer has accepted its images.
  const kept=await retain(rounds)
  return {head,rounds:kept,mode:'recent',commit:()=>publish(source,head,kept,signal)}
}
