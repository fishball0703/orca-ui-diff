import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { data } from './runtime.mjs'

const hash = text => createHash('sha256').update(text).digest('hex')
const settings = (root,url) => join(data,'profiles-v1',hash(root+'\0'+new URL(url).origin)+'.json')

export function normalizeProfile(value={}) {
  if (!value || typeof value!=='object' || Array.isArray(value)) throw Error('截图设置无效。')
  const {width=1440,height=900,mobile=false,fullPage=false}=value
  if (!Number.isInteger(width) || width<800 || width>2560) throw Error('桌面宽度应为 800 到 2560 之间的整数。')
  if (!Number.isInteger(height) || height<500 || height>1600) throw Error('桌面高度应为 500 到 1600 之间的整数。')
  if (typeof mobile!=='boolean' || typeof fullPage!=='boolean') throw Error('请选择截图范围和设备。')
  return {width,height,mobile,fullPage}
}

// v0.2 stored both devices side by side behind a single pointer. Keep these
// directories read-only: either device can still be needed after the other moves.
export async function legacyReference(root,url) {
  const dir=join(data,'baselines-v1',hash(root+'\0'+url))
  let key
  try { key=await readFile(join(dir,'current'),'utf8') }
  catch(e) { if(e.code==='ENOENT')return null; throw e }
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/.test(key)) return null
  return join(dir,key)
}

export async function loadProfile(root,url) {
  const canonical=new URL(url)
  try {
    return normalizeProfile(JSON.parse(await readFile(settings(root,url),'utf8')))
  } catch(e) {
    if (e.code!=='ENOENT') throw e
  }
  const home=canonical.origin+'/'
  const old=await legacyReference(root,url) || (home!==url && await legacyReference(root,home))
  return normalizeProfile(old ? {width:1280,height:800} : {})
}

export async function saveProfile(root,url,value) {
  const profile=normalizeProfile(value)
  const target=settings(root,url), tmp=target+'.'+randomUUID()+'.tmp'
  await mkdir(join(data,'profiles-v1'),{recursive:true,mode:0o700})
  try {
    await writeFile(tmp,JSON.stringify(profile),{mode:0o600,flag:'wx'})
    await rename(tmp,target)
  } finally { await rm(tmp,{force:true}) }
  return profile
}
