// Static hints only. Do not evaluate project code, start its server, or crawl links.
import { request } from 'node:http'
import { opendir, readFile, stat } from 'node:fs/promises'
import { join, posix } from 'node:path'

export const limit = 12
const skip = /^(?:[._].*|node_modules|vendor|build|dist|coverage|storybook-static|target|out|test[s]?|fixtures|__tests__|e2e|docs|examples|test-results|playwright-report|worktrees|packages|apps|server|api|cache|tmp|private|secrets)$/i
const action = /(?:^|[-_/])(?:api|admin|private|auth|oauth|logout|login|sign[-_]?(?:in|out|up)|callback|tokens?|secrets?|password|webhook|session|reset|revoke|remove|delete|destroy|purge|cancel|download|export|unsubscribe|confirm|verify|activate|shutdown|restart|install|debug|clear|pay|submit|退出|删除|注销)(?:$|[./_-])/i
// Navigation is a hint from an untrusted renderer. Revalidate every route here.
export function navigationURL(base,value){
  if(typeof value!=='string'||value.length>540||/[?#\\\s]|%2f|%5c/i.test(value))return
  try{
    const u=new URL(value,base),path=decodeURIComponent(u.pathname)
    if(u.origin!==new URL(base).origin||u.username||u.password||path.length>180||
       /[^\p{L}\p{N}._/-]|\/\.|\/\/|[a-f\d]{16,}|[\w-]{32,}/iu.test(path)||
       action.test(path)||/(?:^|[._/-])(?:settings|account|invite|redirect|oauth2|sso|log[-_](?:out|in)|create|save|update|edit|new|billing|purchase|checkout|switch|accept|join|退出|登录)(?:[._/-]|$)/i.test(path)||
       /\.[\w]+$/i.test(path)&&!/\.html?$/i.test(path))return
    return u.href
  }catch{}
}
// Resolve one same-origin home redirect without visiting an auth endpoint.
export async function homeRoute(url,signal){
  if(new URL(url).pathname!=='/')return url
  return new Promise(resolve=>{
    const req=request(url,{method:'HEAD',agent:false,signal:AbortSignal.any([signal,AbortSignal.timeout(1600)])},res=>{
      res.destroy()
      const location=[301,302,303,307,308].includes(res.statusCode)&&res.headers.location
      resolve(navigationURL(url,location)||url)
    })
    req.once('error',()=>resolve(url))
    req.end()
  })
}
const code = /\.(?:[cm]?[jt]sx?|vue|svelte|astro|mdx|html?|css|scss|less|sass|styl|pcss)$/i
const suffixes = ['', '.tsx', '.ts', '.jsx', '.js', '.mjs', '.vue', '.svelte', '.astro', '/index.tsx', '/index.ts', '/index.jsx', '/index.js', '/index.vue']

async function inventory(root) {
  const files = new Set(), queue = ['']
  let complete = true, seen = 0
  for (let i=0; i<queue.length; i++) {
    const folder = queue[i]
    if (i >= 180) { complete=false; break }
    try {
      const entries = []
      for await (const entry of await opendir(join(root,folder))) {
        if (++seen > 6000) return {files,complete:false}
        if (!folder || entry.name !== 'package.json') entries.push(entry)
        else { entries.length=0; break } // Separate package, potentially a different server.
      }
      for (const item of entries.sort((a,b)=>a.name.localeCompare(b.name))) {
        if (skip.test(item.name) || item.isSymbolicLink()) continue
        const name = posix.join(folder,item.name)
        if (item.isDirectory()) {
          if (name.split('/').length <= 9) queue.push(name)
          else complete=false
        } else if (item.isFile() && code.test(item.name) && !/\.(?:min|spec|test|stories|d)\./.test(name)) files.add(name)
      }
    } catch { complete=false }
  }
  return {files,complete}
}

function resolve(files, from, ref, local=false) {
  if (!ref || ref.startsWith('//') || /[:\\]/.test(ref)) return
  const path=ref.split(/[?#]/)[0]
  const candidates = path.startsWith('/') ? [path.slice(1),'public'+path] :
    /^[@~]\//.test(path) ? ['src/'+path.slice(2),path.slice(2)] :
    path.startsWith('.') || local ? [posix.join(posix.dirname(from),path)] : []
  for (const candidate of candidates) for (const suffix of suffixes) {
    if (files.has(candidate+suffix)) return candidate+suffix
  }
}

function pagePath(name) {
  const app=name.match(/^(?:src\/)?app\/(.*)page\.(?:[jt]sx?|mdx)$/)
  if (app && (!app[1] || app[1].endsWith('/'))) return '/'+app[1].replace(/\([\w-]+\)\//g,'').replace(/\/$/,'')
  const page=name.match(/^(?:src\/)?pages\/(.+)\.(?:[jt]sx?|vue|astro|mdx)$/)
  if (page) return ('/'+page[1]).replace(/\/index$/,'') || '/'
}

function parseRouter(text, name, files, add) {
  const imports=new Map()
  for (const m of text.matchAll(/\bimport\s+([\w$]+)\s+from\s*['"]([^'"]+)['"]/g))
    imports.set(m[1],resolve(files,name,m[2]))
  for (const m of text.matchAll(/<Route\b[^<>]{0,250}?\bpath\s*=\s*['"](\/[^'"]*)['"]([^<>]{0,220})(?:<([\w$]+))?/g)) {
    const tag=m[3] || m[2].match(/\b[Cc]omponent\s*=\s*\{\s*([\w$]+)/)?.[1]
    if (tag || /\belement\s*=/.test(m[2])) add(m[1],imports.get(tag))
  }
  for (const m of text.matchAll(/\bpath\s*:\s*['"](\/[^'"]*)['"][^{}]{0,200}?\b(?:component|Component|element)\s*:\s*([^,}\n]{1,220})/g)) {
    const lazy=m[2].match(/import\s*\(\s*['"]([^'"]+)['"]/)
    add(m[1],lazy ? resolve(files,name,lazy[1]) : imports.get(m[2].match(/^<?([\w$]+)/)?.[1]))
  }
}

export async function planRoutes(root, seeds, changed=[]) {
  const urls=[], seedPaths=new Map()
  let origin
  for (const seed of seeds) {
    if (urls.length>=limit) break
    try {
      const u=new URL(seed), path=decodeURIComponent(u.pathname)
      if (u.protocol!=='http:' || u.username || u.password || !['localhost','127.0.0.1','[::1]'].includes(u.hostname)) continue
      if (origin && origin!==u.origin) continue
      origin=u.origin
      if (!urls.includes(u.href)) urls.push(u.href)
      seedPaths.set(u.href,path)
    } catch {}
  }
  const all=()=>({urls,affected:null})
  if (!origin) return all()
  const {files,complete}=await inventory(root)
  const pages=new Map(), contents=new Map()
  let budget=4*1024*1024, uncertain=!complete
  async function source(file) {
    if (contents.has(file)) return contents.get(file)
    try {
      const size=(await stat(join(root,file))).size
      if (size<=256*1024 && size<=budget && contents.size<360) {
        budget-=size
        const text=await readFile(join(root,file),'utf8')
        contents.set(file,text)
        return text
      }
    } catch {}
    uncertain=true
    return ''
  }
  function add(path,file) {
    if (!path || !path.startsWith('/') || path.length>180 || path.includes('//') || action.test(path)) return
    if (path.split('/').some(part=>part && (!/^[\p{L}\p{N}][\p{L}\p{N}_.-]*$/u.test(part) || /[\w-]{32,}/.test(part)))) return
    if (path.length>1) path=path.replace(/\/$/,'')
    if (!pages.has(path)) pages.set(path,new Set())
    if (file) pages.get(path).add(file)
  }
  for (const file of files) {
    if (/^(?:src\/)?(?:routers?\/(?:index|routes)|App|main|routes?|router|index)\.[jt]sx?$/i.test(file))
      parseRouter(await source(file),file,files,add)
  }
  if (!pages.size) for (const file of files) add(pagePath(file),file)
  // Restrict static discovery to a recognizable web root or a seed's sibling pages.
  const roots=new Set(['','public/'])
  for (const path of seedPaths.values()) {
    const local=path.slice(1)
    if (files.has(local) || files.has(local+'index.html')) roots.add(local.slice(0,local.lastIndexOf('/')+1))
  }
  for (const file of files) {
    if (!/\.html?$/i.test(file)) continue
    const dir=file.slice(0,file.lastIndexOf('/')+1)
    if (!roots.has(dir) && !(files.has('index.html') && /^[\w-]+\/index\.html?$/.test(file))) continue
    const path='/'+file.replace(/^public\//,'')
    if (path==='/index.html' && pages.has('/')) continue
    add([...seedPaths.values()].includes(path) ? path : path.replace(/\/index\.html?$/,'/') || '/',file)
  }
  const key=path=>path.replace(/\/$/,'') || '/'
  const known=new Set([...seedPaths.values()].map(key))
  for (const path of pages.keys()) {
    if (urls.length>=limit) break
    if (!known.has(path)) urls.push(new URL(path,origin).href)
  }
  if (!changed.length || uncertain || changed.some(name=>!files.has(name) || /(?:^|\/)(?:app|main|layout|globals?|theme|reset|router|routes?)\./i.test(name))) return all()
  const hits=changed.map(()=>[])
  for (const url of urls) {
    const u=new URL(url)
    const roots=pages.get(key(decodeURIComponent(u.pathname)))
    if (!roots?.size || u.hash) return all()
    const deps=new Set(roots)
    for (const file of deps) {
      const text=await source(file)
      if (uncertain) return all()
      const link=(ref,local=false)=>{
        const dep=resolve(files,file,ref,local)
        if (dep) deps.add(dep)
        else if (ref.startsWith('.') || /^[@~]\//.test(ref)) uncertain=true
      }
      for (const m of text.matchAll(/(?:\b(?:from|import|require)\s*\(?\s*|@(?:import|use)\s+)['"]([^'"]+)['"]/g)) link(m[1],file.endsWith('.css'))
      for (const m of text.matchAll(/<(?:script|link|style)\b[^>]{0,600}?\b(?:src|href)\s*=\s*['"]([^'"]+)['"]/gi)) link(m[1],true)
      if (uncertain || /import\.meta\.glob|require\.context|import\s*\(\s*[`\w$]/.test(text)) return all()
    }
    changed.forEach((name,i)=>{if(deps.has(name)) hits[i].push(url)})
  }
  if (hits.some(routes=>routes.length!==1)) return all()
  const selected=new Set(hits.flat())
  return {urls,affected:urls.filter(url=>selected.has(url))}
}
