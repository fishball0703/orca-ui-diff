import { realpath,stat,readFile } from 'node:fs/promises'
import { basename,relative,join,sep,isAbsolute } from 'node:path'
import { createHash } from 'node:crypto'
import { discoverSites,ownerFor } from './discover.mjs'
import { listening,records } from './connection.mjs'

export const origin=url=>new URL(url).origin
const port=url=>new URL(url).port||'80'
export const ownedBy=(a,b)=>!!a && !!b && a.pid===b.pid && a.root===b.root
export function within(root,path) {
  const part=relative(root,path)
  return !isAbsolute(part) && !part.split(sep).includes('..')
}
export async function focused(orca,ctx) {
  if(!ctx?.workspaceId)return null
  const {workspaces}=await orca.host.call('workspace.list',{})
  const matches=workspaces.filter(w=>w.id===ctx.workspaceId || w.id===w.kind+':'+ctx.workspaceId || w.kind+':'+w.id===ctx.workspaceId)
  const w=matches.length===1?matches[0]:null
  if(!w || (w.hostId && w.hostId!=='local') || !w.path)return null
  const path=await realpath(w.path).catch(()=>null)
  if(!path || !(await stat(path)).isDirectory())return null
  return {path,alias:w.path,name:ctx.displayName||w.name,id:w.id,workspaceId:ctx.workspaceId,
    others:workspaces.filter(x=>x!==w && x.path && (!x.hostId||x.hostId==='local')).map(x=>x.path)}
}
export async function history(workspace){
  let rows=await records(workspace.path)
  if(!rows.length && workspace.alias!==workspace.path){
    rows=(await records(workspace.alias)).map(row=>({...row,app:workspace.path,storageRoot:workspace.alias}))
  }
  const valid=[]
  for(const r of rows){
    if(!isAbsolute(r.app) || !within(workspace.path,r.app))continue
    if(r.storageRoot && await realpath(r.storageRoot).catch(()=>null)!==r.app)delete r.storageRoot
    valid.push(r)
  }
  return valid
}
export async function validListener(source) {
  if(source.demo)return true
  if(source.owned?.kind==='static')return !source.closed
  if(!source.owner)return false
  return ownedBy(source.owner,await ownerFor(source.url)) && await listening(source.url)
}
export async function sitesFor(w,launched) {
  const sites=await discoverSites(w)
  const owned=launched.get(w.path)
  if(owned && await validListener(owned) && !sites.some(s=>s.pid===owned.owner.pid && port(s.url)===port(owned.url))){
    sites.push({url:owned.url,root:owned.path,pid:owned.owner.pid,active:false})
  }
  return sites
}
export const options=sites=>Array.from(new Map(sites.map(s=>[origin(s.url),s])).values())
export function choices(w,sites) {
  return options(sites).map(s=>({url:s.url,label:relative(w.path,s.root)||basename(s.root)}))
}
export function matchRecord(site,sites,saved) {
  const group=saved.filter(r=>r.app===site.root)
  const exact=group.find(r=>port(r.url)===port(site.url))
  if(exact)return exact
  // Ambiguous same-directory servers are separate applications. Never
  // transfer an old app's settings solely because it lost its listener.
  if(group.length===1 && !group[0].split && options(sites).filter(s=>s.root===site.root).length===1)return group[0]
}
export function select(sites,saved){
  const prior=saved[0]
  const same=prior && sites.find(site=>matchRecord(site,sites,saved)===prior)
  if(same && prior.mode==='manual')return same
  const active=sites.filter(s=>s.active)
  if(options(active).length===1)return active[0]
  if(same)return same
  if(options(sites).length===1)return sites[0]
}
// Manual URLs may use an unsupported framework. Pin their actual process;
// never let an old explicit address silently bind to another project.
export async function manualSite(w,url) {
  const owner=await ownerFor(url)
  if(!owner || !await listening(url))throw Error('无法确认本机预览，请检查地址和服务。')
  const inWorkspace=within(w.path,owner.root)
  if(owner.pid!==String(process.pid) && (!inWorkspace || w.others.some(p=>p!==w.path && within(w.path,p) && within(p,owner.root)))){
    throw Error('这个预览不属于当前工作区。')
  }
  return {root:inWorkspace?owner.root:w.path,url,pid:owner.pid,owner}
}
// Reopening an unchanged comparison must not reset its review. Only reuse a
// session when the actual before and after images, row order and labels match.
export async function signature(result){
  const hash=createHash('sha256')
  for(const v of result.views){
    hash.update(JSON.stringify([v.path,v.id.endsWith('mobile'),v.comparable,v.regions,v.labels]))
    for(const suffix of v.changed?['-base.png','.png']:['.png']){
      hash.update(await readFile(join(result.out,v.id+suffix)))
    }
  }
  return hash.digest('hex')
}
