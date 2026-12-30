import { createRequire } from 'node:module'
import { mkdir, readFile, writeFile, mkdtemp, readdir, rm, stat } from 'node:fs/promises'
import { join, dirname, basename } from 'node:path'
import { fileURLToPath } from 'node:url'
export { data } from './machine.mjs'
import { childEnv, data } from './machine.mjs'
import { startViewer } from './review.mjs'

export const file = name => fileURLToPath(new URL(name, import.meta.url))
export const live = join(data, 'live')

export async function prepare() {
  // A configured external location must not silently fall back to the boot disk.
  for(const path of [data,childEnv.TMPDIR]){
    if(process.platform==='darwin' && path.startsWith('/Volumes/')){
      const volume=path.split('/').slice(0,3).join('/')
      const mount=await stat(volume).catch(()=>null)
      if(!mount || mount.dev===(await stat('/Volumes')).dev)throw Error('请先挂载 '+volume+' 再重试。')
    }
  }
  for (const d of [live, join(data,'sessions'), childEnv.TMPDIR]) await mkdir(d,{recursive:true,mode:0o700})
}

// Render locally. Only a separately opened browser view needs a listener.
function decodePath(path='/') {
  try{return path==='/'?'首页':decodeURIComponent(path)}catch{return path}
}
function position({x,y,w,h},{width,height}) {
  const col=w>width*.6?1:Math.floor((x+w/2)*3/width)
  const row=Math.floor((y+h/2)*3/height)
  if(col===1 && row===1 && (y+h/2)<height*.42)return '中上方'
  return [['左上方','顶部','右上方'],['左侧','中部','右侧'],['左下方','底部','右下方']][row][col]
}
export async function runViewer(out,views,isDemo,watchChild,{panelOnly,restored,feed}={}) {
  const pairs = []
  const devices = new Set(views.map(v=>v.id.endsWith('mobile')?'手机':'桌面'))
  for (const v of views) {
    if (!v.comparable || !v.changed) continue
    const device = v.id.endsWith('mobile') ? 'mobile' : 'desktop'
    const page = isDemo ? (v.path==='/pricing.html'?'套餐页':'个人空间') : decodePath(v.path)
    const area = devices.size>1 ? page+' · '+(device==='mobile'?'手机':'桌面') : page
    // One decision per region. All rows for a viewport share the same two images.
    const regions = v.regions?.length ? v.regions : [null]
    for (const [index,region] of regions.entries()) {
      const id = 'UI-'+String(pairs.length+1).padStart(2,'0')
      pairs.push({id, area, type:'fix', device,
        title:v.labels?.[index] || (region ? position(region,v) : page), caption:'',
        path:v.path, context:v.contexts?.[index],
        before:v.id+'-base.png', after:v.id+'.png', regions:region?[region]:[]})
    }
  }
  if (!pairs.length) return null
  // A cached page-level decision must never be silently applied to each region.
  // Keep the previous manifest and notes untouched when reopening an old session.
  let legacy = false
  if (restored) {
    const prior = await readFile(join(out,'review.json'),'utf8').catch(e=>{
      if (e.code!=='ENOENT')throw e
      return '[]'
    })
    legacy = /^(?:P[0-9A-F]{8}-)?(?:DESKTOP|MOBILE)$/.test(JSON.parse(prior)[0]?.id)
  }
  await writeFile(join(out,legacy?'review.regions.json':'review.json'),JSON.stringify(pairs,null,2))
  return startViewer(out,watchChild,{panelOnly,legacy,feed})
}

export async function capture(url,demo,base,signal,pages,profile,extend) {
  const out=await mkdtemp(join(data,'sessions','shot-'))
  try {
    const engine=createRequire(import.meta.url)('./capture.cjs')
    const timeout=AbortSignal.timeout(30000+(extend?12:pages?.length||0)*12000)
    const stop=signal?AbortSignal.any([signal,timeout]):timeout
    const info=await engine.capture({url,demo,out,base:base||null,pages,profile,extend,
      browsersPath:childEnv.PLAYWRIGHT_BROWSERS_PATH,tmpdir:childEnv.TMPDIR},stop)
    return {...info, out}
  } catch(e) {
    await rm(out,{recursive:true,force:true}).catch(()=>{})
    throw e
  }
}

// Keep the latest local captures and any reviewed pairs. Only prune our own session directories.
export async function trim(keep) {
  const root=join(data,'sessions')
  const dirs=await readdir(root,{withFileTypes:true})
  const own=dirs.filter(d=>d.isDirectory() && /^shot-[a-zA-Z0-9]{6}$/.test(d.name)).map(d=>join(root,d.name))
  if(own.length<31) return
  // Do not evict the latest resumable review of a rarely visited workspace.
  const pinned=new Set(keep.map(p=>basename(p)==='recent'?dirname(p):p))
  const indexes=join(data,'rounds-v1')
  for(const file of await readdir(indexes).catch(e=>{if(e.code==='ENOENT')return [];throw e})){
    if(!/^[a-f0-9]{64}\.json$/.test(file))continue
    const index=JSON.parse(await readFile(join(indexes,file),'utf8'))
    for(const id of [index.head,...index.rounds.map(item=>item.id)]){
      if(/^shot-[a-zA-Z0-9]{6}$/.test(id))pinned.add(join(root,id))
    }
  }
  const projects=join(data,'projects-v1')
  for(const entry of await readdir(projects).catch(()=>[])){
    if(!/^[a-f0-9]{64}\.json$/.test(entry))continue
    try{
      const record=JSON.parse(await readFile(join(projects,entry),'utf8'))
      for(const saved of [record,...(record.others||[])]){
        if(/^shot-[a-zA-Z0-9]{6}$/.test(saved.last))pinned.add(join(root,saved.last))
      }
    }catch{}
  }
  const ordered=await Promise.all(own.map(async path=>({path,time:(await stat(path)).mtimeMs})))
  for(const {path} of ordered.sort((a,b)=>b.time-a.time).slice(30)){
    if(pinned.has(path))continue
    // Keep decisions, unknown files and in-flight writes, even if not indexed.
    const safe=n=>/^(?:(?:p[0-9a-f]{8}-)?(?:mobile|desktop)(?:-base|-diff|-raw)?\.png|capture\.json|review\.json|\.key)$/.test(n)
    const files=await readdir(path,{withFileTypes:true})
    if(!files.every(f=>f.isFile()?safe(f.name):f.isDirectory()&&f.name==='recent'))continue
    if(files.some(f=>f.name==='recent')){
      const extra=await readdir(join(path,'recent'),{withFileTypes:true})
      if(!extra.every(f=>f.isFile()&&safe(f.name)))continue
    }
    await rm(path,{recursive:true,force:true})
  }
}
