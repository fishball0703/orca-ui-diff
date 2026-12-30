// macOS: select existing preview listeners without probing ports or running project scripts.
import { execFile } from 'node:child_process'
import { bindingFor, dockerBindings, dockerListener, needsTab } from './docker.mjs'
import { lstat, realpath, readdir, readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, isAbsolute, relative, resolve } from 'node:path'

const CLI = '/Applications/Orca.app/Contents/Resources/bin/orca'
const LSOF = '/usr/sbin/lsof'
const local = new Set(['127.0.0.1', 'localhost', '[::1]'])
const denied = /(?:^|[._/-])(?:api|admin|private|auth|oauth|callback|sign[-_]?(?:in|out|up)|log[-_]?(?:in|out)|reset|delete|remove|destroy|revoke|tokens?|redirect|invite|confirm|verify|unsubscribe|shutdown|restart|session|secrets?|password|download|webhook|purge|cancel|export|activate|install|debug|clear|pay|submit|退出|删除|注销)(?:[._/-]|$)/i

function read(binary, args, timeout = 800) {
  // No CLI handoff, remote override, inherited NODE_OPTIONS or workspace executables.
  return new Promise(done => execFile(binary, args, {
    env: { HOME: homedir(), PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LANG: 'en_US.UTF-8' },
    cwd: '/', timeout, killSignal: 'SIGKILL', maxBuffer: 512 * 1024
  }, (err, data) => {
    // A viewer may exit between listing listeners and asking lsof for their
    // working directories. macOS reports exit 1 even for the remaining PIDs.
    const partialCwd = binary===LSOF && args.includes('cwd') && err?.code===1 && !err.killed
    done(!err || partialCwd ? data : '')
  }))
}

async function tabsFor(workspace) {
  const text = await read(CLI, ['browser','tab','list','--environment','local','--worktree',
    'path:' + workspace.path,'--json'], 1400)
  try {
    const result = JSON.parse(text)
    return result.ok && Array.isArray(result.result?.tabs) ? result.result.tabs : []
  } catch { return [] }
}

function fields(text, callback) {
  // lsof -F0 separates fields with NUL and records with an extra newline.
  let pid, command
  for (const raw of text.split('\0')) {
    const field = raw.replace(/^\n/, '')
    if (field[0] === 'p') { pid = field.slice(1); command = '' }
    if (field[0] === 'c') command = field.slice(1)
    if (field[0] === 'n' && /^\d+$/.test(pid)) callback(pid, command, field.slice(1))
  }
}

function inside(root, path) {
  const rel = relative(root, path)
  return !isAbsolute(rel) && !rel.split('/').some(s => s.startsWith('.') || s === 'node_modules' || s === 'worktrees')
}

// A monorepo app belongs to its parent. A nested checkout (including worktrees
// with a .git file and an arbitrary folder name) must be opened separately.
async function belongs(root, path) {
  if (!inside(root, path)) return false
  for (let dir=path; dir!==root; dir=dirname(dir)) {
    try {
      await lstat(resolve(dir,'.git'))
      return false
    } catch (e) { if(e.code!=='ENOENT')return false }
  }
  return true
}

async function frontend(command, cwd, root) {
  if (!command || /(?:--(?:https|ssl|inspect|debug|eval)| -[ec])\b/.test(command)) return false
  // A package can declare a local Python front-end launcher. Match both
  // the manifest entry and its actual running command in this exact directory.
  if (/(?:^|[ /])python(?:3(?:\.\d+)?)? /.test(command)) {
    const manifest=resolve(cwd,'package.json')
    try {
      if((await stat(manifest)).size<256000){
        const scripts=JSON.parse(await readFile(manifest,'utf8')).scripts
        for(const name of ['dev','start','serve']){
          const file=/^python3?\s+([\w-]+\.py)$/.exec(scripts?.[name])?.[1]
          if(file && command.split(/\s+/).includes(file) &&
             /(?:^|[ /])python(?:3(?:\.\d+)?)? (?:-[BuI]+ )*[\w-]+\.py(?: |$)/.test(command))return true
        }
      }
    }catch{}
  }
  // Restrict automatic selection to known dev commands, never a generic node, python or API server.
  if (/(?:^|[ /])(?:vite(?:\.js)?|next(?:\.js)? (?:dev|start)|nuxt(?:\.mjs)? (?:dev|preview)|nuxi(?:\.mjs)? dev|astro(?:\.mjs)? (?:dev|preview)|ng serve|webpack-dev-server(?:\.js)?|react-scripts\/(?:scripts\/start|bin\/react-scripts)\.js|parcel(?:\.js)?)(?: |$)/.test(command) ||
      /^next-server \(v[\d.]+\)/.test(command)) return true
  if (!/(?: -m http\.server|[ /]http-server(?:\.js)?|[ /]serve\/build\/main\.js)(?: |$)/.test(command)) return false
  const directory = command.match(/(?:^| )(?:--directory|-d)(?: |=)(.*?)(?= -|$)/)?.[1]
  const base = directory ? await realpath(resolve(cwd, directory)).catch(() => null) : cwd
  if (!base || (directory && !await belongs(root,base))) return false
  const files = await readdir(base, {withFileTypes:true}).catch(() => [])
  return files.some(file => file.isFile() && /^index\.html?$/.test(file.name))
}

async function sockets(port) {
  const rows = []
  const text = await read(LSOF, ['-nP','-a','-u',String(process.getuid()),port?'-iTCP:'+port:'-iTCP','-sTCP:LISTEN','-Fpcn0'])
  fields(text, (pid, name, address) => {
    const match = /^(127\.0\.0\.1|\[::1\]|\*):(\d+)$/.exec(address)
    if (match && (!port || match[2]===port)) rows.push({pid,name,host:match[1],port:match[2]})
  })
  return rows
}

async function workingDirs(pids) {
  const entries=[]
  if (pids.length) fields(await read(LSOF, ['-nP','-a','-p',pids.join(','),'-d','cwd','-Fpn0']),
    (pid, _, cwd) => {
      if (isAbsolute(cwd)) entries.push({pid,cwd})
    })
  return entries
}

// Check the current socket owner, even if the old app has been replaced by a
// different project or a completely unrelated command. No HTTP probe or cache.
export async function ownerFor(url) {
  if (process.platform!=='darwin')return null
  try {
    const u=new URL(url)
    if (u.protocol!=='http:' || u.username || u.password || !local.has(u.hostname))return null
    const rows=await sockets(u.port || '80')
    const pids=[...new Set(rows.filter(s=>s.host==='*' || s.host===u.hostname || u.hostname==='localhost').map(s=>s.pid))]
    if(pids.length!==1)return null
    const entry=(await workingDirs(pids)).find(e=>e.pid===pids[0])
    if(!entry)return null
    const owner={pid:entry.pid,root:await realpath(entry.cwd)}
    if(rows.some(s=>s.pid===entry.pid && dockerListener(s.name))){
      const binding=bindingFor(await dockerBindings(read),u.hostname,u.port || '80')
      if(!binding)return null
      owner.docker=binding.docker
    }
    return owner
  } catch { return null }
}

// Only canonical in-project directories may establish project identity. A
// regular mounted config or cache file is never a source directory.
export async function dockerServers(workspace,rows,bindings) {
  const {path:root,alias,others=[]}=workspace
  async function appDir(name) {
    if(!name || !isAbsolute(name))return null
    const path=name.replace(/^\/host_mnt(?=\/)/,'')
    if(!inside(root,path) && !(alias && inside(alias,path)))return null
    const dir=await realpath(path).catch(()=>null)
    if(!dir || !await belongs(root,dir) || !(await stat(dir).catch(()=>null))?.isDirectory())return null
    if(others.some(p=>p!==root && inside(root,p) && inside(p,dir)))return null
    return dir
  }
  const sites=[]
  const seen=new Set()
  for(const row of rows){
    if(!dockerListener(row.name) || seen.has(row.port) ||
       rows.some(other=>other.port===row.port && other.pid!==row.pid))continue
    seen.add(row.port)
    const binding=bindingFor(bindings,'localhost',row.port)
    if(!binding || !rows.some(s=>s.port===row.port && (s.host==='*' || s.host===binding.host)))continue
    const {host,port,docker,sources}=binding
    // A source bind wins over a broad Compose directory. Conflicting roots
    // (e.g. a nested worktree bind) require explicit manual confirmation.
    const apps=new Set(await Promise.all(sources.map(appDir)))
    if(apps.size>1)continue
    const app=apps.size?[...apps][0]:await appDir(docker.projectDir)
    if(!app)continue
    sites.push({host,port,pid:row.pid,root:app,docker,needsTab:needsTab(bindings,docker)})
  }
  return sites
}

async function listeners(root,workspace) {
  const candidates = new Map()
  const owners = new Map()
  const rows=await sockets()
  const docker=rows.some(s=>dockerListener(s.name))
    ? dockerBindings(read).then(bindings=>dockerServers({...workspace,path:root,alias:workspace.alias || workspace.path},rows,bindings)).catch(()=>[])
    : []
  for (const {pid,name,host,port} of rows) {
    if (+port < 1024 || +port > 65535) continue
    if (!owners.has(port)) owners.set(port,new Set())
    owners.get(port).add(pid)
    if (!/^(?:node|bun|next-serv.*|deno|python[\d.]*|vite|nuxt.*)$/i.test(name)) continue
    if (!candidates.has(pid)) candidates.set(pid, new Map())
    candidates.get(pid).set(port, host==='[::1]' ? '[::1]' : '127.0.0.1')
  }
  const matching = []
  for (const entry of await workingDirs([...candidates.keys()])) {
    if (candidates.has(entry.pid) && inside(root,entry.cwd)) matching.push(entry)
  }
  const urls = await Promise.all(matching.slice(0, 12).map(async ({pid, cwd:path}) => {
    const cwd=await realpath(path).catch(()=>null)
    if(!cwd || !await belongs(root,cwd))return null
    const cmd = (await read('/bin/ps',['-ww','-p',pid,'-o','command='])).trim()
    if (!await frontend(cmd,cwd,root)) return null
    const ports = candidates.get(pid)
    // Ambiguous listener sets (e.g. detached HMR) need an explicit web port.
    const port = ports.size === 1 ? ports.keys().next().value : cmd.match(/(?:--port|-p)[ =](\d+)\b/)?.[1]
    return ports.has(port) && owners.get(port).size===1 ? {host:ports.get(port),port,pid,root:cwd} : null
  }))
  return urls.filter(Boolean).concat(await docker)
}

// Prefer a loaded page for this exact worktree over the same server's guessed home page.
export function orderSites(workspace, servers, tabs) {
  const pages = new Map(), origins = new Map()
  function append(server,u,active) {
    // The first valid (preferably active) tab chooses the spelling of the host.
    // Keep its sibling paths as same-origin seeds, never as competing apps.
    if (!origins.has(server.port)) origins.set(server.port,u.origin)
    const url=origins.get(server.port)+u.pathname
    if (!pages.has(url)) pages.set(url,{url,root:server.root,pid:server.pid,active,...(server.docker?{docker:server.docker}:{})})
  }
  const id = String(workspace.id || '').replace(/^worktree:/,'')
  for (const tab of [...tabs].sort((a,b) => Number(!!b.active) - Number(!!a.active))) {
    if (typeof tab.worktreeId!=='string' || !tab.worktreeId ||
        (tab.worktreeId !== id && tab.worktreeId!==workspace.id && !tab.worktreeId.endsWith('::'+workspace.path))) continue
    if (tab.loaded === false || tab.loadError || (tab.httpStatus && tab.httpStatus !== 200)) continue
    try {
      const u = new URL(tab.url)
      if (u.protocol !== 'http:' || !local.has(u.hostname) || u.username || u.password ||
          u.search || u.hash || /%2f|%5c/i.test(u.pathname)) continue
      const server=servers.find(s => s.port === (u.port || '80') && (s.host === u.hostname || u.hostname === 'localhost'))
      if (!server || server.needsTab && !(tab.loaded===true || tab.httpStatus===200))continue
      const path = decodeURIComponent(u.pathname)
      if (path.length > 180 || /[^\p{L}\p{N}._/-]|\/\.|\/\/|[a-f\d]{16,}|[\w-]{32,}/iu.test(path) || denied.test(path) ||
          /\.[\w]+$/i.test(path) && !/\.html?$/i.test(path)) continue
      append(server,u,tab.active===true && (tab.loaded===true || tab.httpStatus===200))
    } catch { /* Invalid or incomplete tab. */ }
  }
  for (const s of servers) if (!s.needsTab && !origins.has(s.port)) append(s,new URL('http://'+s.host+':'+s.port+'/'),false)
  const all=[...pages.values()]
  if(all.length<=12)return all
  // A long tab history for one app must not hide a second running app.
  const seen=new Set(), first=[], extra=[]
  for(const page of all){
    const origin=new URL(page.url).origin
    if(seen.has(origin)) extra.push(page)
    else {first.push(page);seen.add(origin)}
  }
  return first.concat(extra).slice(0,12)
}

// A loaded tab alone may suggest an address, never authorize a screenshot.
// Reuse the same worktree, URL and route checks as verified previews.
export async function portTabs(workspace,url){
  const u=new URL(url)
  const tabs=(await tabsFor(workspace)).filter(t=>{
    try{return new URL(t.url).origin===u.origin}catch{return false}
  })
  return orderSites(workspace,[{host:u.hostname,port:u.port||'80',needsTab:true}],tabs).map(s=>s.url)
}

export function suggestedTab(workspace,tabs) {
  const candidates=[]
  for(const tab of tabs){
    if(!tab.active)continue
    try{
      const u=new URL(tab.url)
      candidates.push({host:u.hostname,port:u.port||'80',needsTab:true})
    }catch{}
  }
  const pages=orderSites(workspace,candidates,tabs.filter(t=>t.active))
  return pages.length===1 && pages[0].active ? pages[0].url : ''
}
export async function suggestURL(workspace){
  return process.platform==='darwin'?suggestedTab(workspace,await tabsFor(workspace)):''
}

export function orderPreviews(workspace, servers, tabs) {
  return orderSites(workspace,servers,tabs).map(site=>site.url)
}

export async function discoverSites(workspace) {
  if (process.platform !== 'darwin' || !workspace?.path || !isAbsolute(workspace.path) ||
      (workspace.hostId && workspace.hostId !== 'local')) return []
  try {
    const root = await realpath(workspace.path)
    if (root === '/' || root === homedir()) return []
    const servers = await listeners(root,workspace)
    return servers.length ? orderSites(workspace,servers,await tabsFor(workspace)) : []
  } catch { return [] } // Missing tools or permissions: leave manual connection available.
}

export async function discover(workspace) {
  return (await discoverSites(workspace)).map(site=>site.url)
}
