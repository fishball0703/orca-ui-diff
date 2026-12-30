import { realpath,stat,readFile } from 'node:fs/promises'
import { basename,relative,join,sep,isAbsolute } from 'node:path'
import { createHash } from 'node:crypto'
import { discoverSites,ownerFor,suggestURL } from './discover.mjs'
import { listening,records } from './connection.mjs'

export const origin=url=>new URL(url).origin
export const port=url=>new URL(url).port||'80'
// Docker Desktop multiplexes many different apps through one macOS PID.
export function ownedBy(a,b){
  if(!a || !b || a.pid!==b.pid)return false
  if(!a.docker && !b.docker)return a.root===b.root
  return !!a.docker?.id && a.docker.id===b.docker?.id && a.docker.targetPort===b.docker.targetPort
}
export const siteOwner=site=>site.owner || {root:site.root,pid:site.pid,...(site.docker?{docker:site.docker}:{})}
// This key is only hashed, never used for filesystem access. A confirmed
// Compose rebuild may resume the same service. Other containers start fresh.
export function bindingRoot(workspace,app,owner){
  const d=owner.docker
  const key=d ? ['docker',d.projectDir||d.id,d.service,d.targetPort] : ['process',owner.root,owner.pid]
  return JSON.stringify(['binding-v1',workspace,app,...key])
}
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
    // v1.0 could guess a report as the entry. Do not re-open or discard its screenshots.
    if(r.mode==='static' && !r.explicitPage && !['/','/index.html','/index.htm'].includes(new URL(r.url).pathname))continue
    if(!isAbsolute(r.app) || !within(workspace.path,r.app))continue
    if(r.owner?.docker || r.mode==='bound'){
      if(!r.owner?.pid || !r.owner.root)continue
      r.storageRoot=bindingRoot(workspace.path,r.app,r.owner)
    }else if(r.storageRoot && await realpath(r.storageRoot).catch(()=>null)!==r.app)delete r.storageRoot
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
// Only a loaded, safe tab from this worktree can supply an implicit route.
// A tab on another loopback alias must also resolve to one unambiguous owner.
// The normal connect/confirmation checks still apply to the resolved URL.
export async function portPage(w,url,sites){
  const active=sites.filter(site=>site.active && port(site.url)===port(url))
  if(active.length>1)return url
  const page=active[0]?.url || await suggestURL(w)
  if(!page || port(page)!==port(url))return url
  if(origin(page)!==origin(url)){
    const all=await ownerFor('http://localhost:'+port(url))
    if(!ownedBy(all,await ownerFor(page)))return url
  }
  return page
}
export const options=sites=>Array.from(new Map(sites.map(s=>[origin(s.url),s])).values())
export function choices(w,sites) {
  return options(sites).map(s=>({url:s.url,label:relative(w.path,s.root)||basename(s.root)}))
}
export function matchRecord(site,sites,saved) {
  const owner=siteOwner(site)
  const group=saved.filter(r=>{
    if(r.app!==site.root)return false
    if(owner.docker || r.owner?.docker || r.mode==='bound' || site.external)
      return ownedBy(r.owner,owner) && origin(r.url)===origin(site.url)
    return (site.static===true)===(r.mode==='static')
  })
  const exact=group.find(r=>port(r.url)===port(site.url))
  if(exact)return exact
  // Ambiguous same-directory servers are separate applications. Never
  // transfer an old app's settings solely because it lost its listener.
  if(group.length===1 && !group[0].split && options(sites).filter(s=>s.root===site.root).length===1)return group[0]
}
export function select(sites,saved){
  const prior=saved[0]
  const same=prior && sites.find(site=>matchRecord(site,sites,saved)===prior)
  if(same && (prior.mode==='manual'||prior.mode==='bound'))return same
  const active=sites.filter(s=>s.active)
  if(options(active).length===1)return active[0]
  if(same)return same
  if(options(sites).length===1)return sites[0]
}
// Manual URLs may use an unsupported framework. Pin their actual process;
// never let an old explicit address silently bind to another project.
export async function manualSite(w,url) {
  const owner=await ownerFor(url)
  if(!owner)throw Error('无法确认本机预览，请检查地址和服务。')
  const inWorkspace=within(w.path,owner.root)
  const self=owner.pid===String(process.pid)
  if(!self && !owner.docker && w.others.some(p=>p!==w.path && !within(p,w.path) && within(p,owner.root)))
    throw Error('这个预览属于另一个工作区。')
  const external=!!owner.docker || (!inWorkspace && !self)
  // No connection or screenshot of an unverified service before consent.
  return {root:external||!inWorkspace?w.path:owner.root,url,pid:owner.pid,owner,external}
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
