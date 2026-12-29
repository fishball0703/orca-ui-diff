import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { connect } from 'node:net'
import { data } from './runtime.mjs'

const key=root=>createHash('sha256').update(root).digest('hex')
const file=root=>join(data,'projects-v1',key(root)+'.json')
export function localURL(input){
  try {
    const url=new URL(input)
    if(!url.search && url.protocol==='http:' && ['127.0.0.1','localhost','[::1]'].includes(url.hostname) && !url.username && !url.password)return url.href
  } catch {}
  throw Error('请输入不含查询参数的本机页面地址，例如 http://localhost:5173/')
}
export function listening(input){
  const u=new URL(localURL(input))
  return new Promise(resolve=>{
    const socket=connect({host:u.hostname==='[::1]'?'::1':u.hostname,port:Number(u.port)||80})
    const finish=up=>{socket.destroy();resolve(up)}
    socket.setTimeout(1000,()=>finish(false))
    socket.once('connect',()=>finish(true))
    socket.once('error',()=>finish(false))
  })
}
// Keep the selected application and a separate record for each sibling app.
// The top-level fields also read v0.5 projects without moving their baselines.
function parseRecord(record,root){
  try{
    const url=localURL(record.url)
    const baseOrigin=new URL(localURL(record.baseOrigin)).origin
    const app=typeof record.app==='string'?record.app:root
    return {url,baseOrigin,app,paused:record.paused===true,mode:record.mode,
      owner:record.owner,split:record.split===true,storageRoot:record.storageRoot,
      last:/^shot-[a-zA-Z0-9]{6}$/.test(record.last)?record.last:null}
  }catch{return null}
}
let writes=Promise.resolve()
async function readRecords(root){
  try{
    const record=JSON.parse(await readFile(file(root),'utf8'))
    const selected=parseRecord(record,root)
    const others=Array.isArray(record.others)?record.others.map(r=>parseRecord(r,root)).filter(Boolean):[]
    return selected?[selected,...others]:[]
  }catch(e){if(e.code==='ENOENT'||e instanceof SyntaxError)return [];throw e}
}
export async function records(root){
  await writes.catch(()=>{})
  return readRecords(root)
}
export function remember(source,paused,last){
  if(!source || source.demo)return Promise.resolve()
  const {workspacePath:root,path:app,url,baseOrigin,mode,owner,split,storageRoot}=source
  const save=async()=>{
    await mkdir(join(data,'projects-v1'),{recursive:true,mode:0o700})
    const dest=file(root), temp=dest+'.'+randomUUID()
    const others=(await readRecords(root)).filter(r=>r.app!==app || r.baseOrigin!==baseOrigin)
    const contents=JSON.stringify({url,baseOrigin,app,mode,paused,last,owner,split,storageRoot,others})
    try {
      await writeFile(temp,contents,{flag:'wx',mode:0o600})
      await rename(temp,dest)
    } finally {await rm(temp,{force:true})}
  }
  return writes=writes.catch(()=>{}).then(save)
}
// A port change alone must never merge baselines across different projects.
// Only call this with URLs discovered from listeners in the selected workspace.
export function replacement(old,urls){
  const origins=[...new Set(urls.map(u=>new URL(u).origin))]
  if(!old)return urls[0]
  const prior=new URL(old)
  if(origins.includes(prior.origin))return prior.href
  if(origins.length!==1)return null
  return origins[0]+prior.pathname+prior.hash
}
