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
    if(!url.search && url.port!=='0' && url.protocol==='http:' && ['127.0.0.1','localhost','[::1]'].includes(url.hostname) && !url.username && !url.password)return url.href
  } catch {}
  throw Error('请输入不含查询参数的本机页面地址，例如 http://localhost:5173/')
}
// Expand only explicit local input. Persisted addresses and listener checks
// always require complete URLs, and an explicit slash means the home page.
export function connectionInput(input){
  const text=typeof input==='string'?input.trim():''
  const short=/^(\d+)([\/#].*)?$/.exec(text)
  const address=/^(http:\/\/)?(localhost|127\.0\.0\.1|\[::1\])(?::(\d+))?([\/#].*)?$/i.exec(text)
  if(text.includes('?'))throw Error('请移除地址中的查询参数。')
  if(/[\\\u0000-\u001f\u007f]/.test(text) || (!short && !address))
    throw Error('请输入端口或本机 HTTP 地址，例如 3300/exploration。')
  const port=short?.[1]||address?.[3]
  if(port && (port.length>5 || Number(port)<1 || Number(port)>65535))
    throw Error('请输入 1 到 65535 之间的端口。')
  const full=short?'http://127.0.0.1:'+text:address[1]?text:'http://'+text
  return {url:localURL(full),bare:!!short && !short[2]}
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
    return {url,baseOrigin,app,paused:record.paused===true,mode:record.mode,tracking:['site','page'].includes(record.tracking)?record.tracking:'',explicitPage:record.explicitPage===true,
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
  const {workspacePath:root,path:app,url,baseOrigin,mode,owner,split,storageRoot,tracking,explicitPage}=source
  const save=async()=>{
    await mkdir(join(data,'projects-v1'),{recursive:true,mode:0o700})
    const dest=file(root), temp=dest+'.'+randomUUID()
    const others=(await readRecords(root)).filter(r=>r.app!==app || r.baseOrigin!==baseOrigin)
    const contents=JSON.stringify({url,baseOrigin,app,mode,paused,last,owner,split,storageRoot,tracking,explicitPage,others})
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
