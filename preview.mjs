// Read-only discovery. Only startPreview executes a user-confirmed plan.
import {createHash} from 'node:crypto'
import {execFile, spawn} from 'node:child_process'
import {createServer, request} from 'node:http'
import {constants} from 'node:fs'
import {access, lstat, open, readdir, realpath} from 'node:fs/promises'
import {homedir} from 'node:os'
import {dirname, join, isAbsolute, relative, sep} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'

const scripts = ['dev','develop','start:dev','start','serve','preview']
const locks = [
  ['pnpm-lock.yaml','pnpm'],['yarn.lock','yarn'],['bun.lock','bun'],
  ['bun.lockb','bun'],['package-lock.json','npm'],['npm-shrinkwrap.json','npm']
]
const mime = {
  html:'text/html',htm:'text/html',css:'text/css',js:'text/javascript',mjs:'text/javascript',
  png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',svg:'image/svg+xml',
  webp:'image/webp',ico:'image/x-icon',avif:'image/avif',woff:'font/woff',woff2:'font/woff2',
  ttf:'font/ttf',otf:'font/otf',mp4:'video/mp4',webm:'video/webm',mp3:'audio/mpeg',wav:'audio/wav'
}
const hidden = /^(?:[._]|node_modules$|vendor$|private$|server$|secrets?$|worktrees$|local$|tests?$|credentials?\.)/i
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const invalid = () => Error('项目或启动命令已变更，请重新查找并确认。')

async function executable(name, root) {
  const dirs=[...(process.env.PATH||'').split(':'),'/opt/homebrew/bin','/usr/local/bin','/usr/bin','/bin',
    join(homedir(),'.volta/bin'),join(homedir(),'.bun/bin'),join(homedir(),'.local/bin')]
  for (const dir of new Set(dirs)) {
    if (!isAbsolute(dir)) continue
    const path=join(dir,name)
    try {
      await access(path,constants.X_OK)
      // Never pick a package runner from the project itself.
      if(relative(root,await realpath(path)).startsWith('..'+sep))return path
    } catch {}
  }
}

async function readLocal(path, max) {
  const file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK)
  try {
    const info=await file.stat()
    if(!info.isFile() || info.size>max || info.nlink>1)throw Error('文件无法用于预览')
    return await file.readFile()
  } finally {await file.close()}
}

export async function previewPlan(root) {
  if(!root || !isAbsolute(root))return null
  try {
    const cwd=await realpath(root)
    if(cwd===dirname(cwd) || cwd===homedir())return null
    const files=new Set((await readdir(cwd,{withFileTypes:true})).filter(e=>e.isFile()).map(e=>e.name))
    if(files.has('package.json')) {
      const raw=await readLocal(join(cwd,'package.json'),512*1024)
      const pkg=JSON.parse(raw)
      const script=scripts.find(k=>typeof pkg.scripts?.[k]==='string' && pkg.scripts[k].trim())
      if(script) {
        const command=pkg.scripts[script].trim()
        const steps=['pre'+script,script,'post'+script].map(k=>pkg.scripts[k]).filter(Boolean)
        if(steps.some(s=>typeof s!=='string'||s.length>1500 || /(?:\bnpx\b|\bbunx\b|\b(?:pnpm|npm|bun|yarn)\s+(?:install|i|ci|add|dlx|exec)\b)/.test(s)))return null
        const manager=/^(npm|pnpm|yarn|bun)(?:@|$)/.exec(pkg.packageManager)?.[1] ||
          locks.find(([file])=>files.has(file))?.[1] || 'npm'
        let bin=manager, args=['run',script]
        let runner=await executable(bin,cwd)
        // Some projects use npm only as a shortcut for an existing runtime.
        const simple=/^(python3|node) (?:\.\/)?([a-zA-Z0-9_-]+\.(?:py|m?js|cjs))$/.exec(command)
        if(!runner && steps.length===1 && simple && files.has(simple[2])) {
          bin=simple[1]; args=[simple[2]]
          runner=await executable(bin,cwd)
        }
        const fingerprint=digest([cwd,'script',raw.toString(),runner,bin,args])
        return {kind:'script',script,command:[bin,...args].join(' '),description:steps.join(' → '),
          fingerprint,runner,bin,args}
      }
    }
    const entry=['index.html','index.htm'].find(n=>files.has(n)) ||
      [...files].filter(n=>!hidden.test(n) && /^[\p{L}\p{N}][\p{L}\p{N} _.\-]*\.html?$/iu.test(n)).sort()[0]
    if(entry)return {kind:'static',command:'本地静态预览',description:entry,entry,fingerprint:digest([cwd,'static',entry])}
  } catch {}
  return null
}

async function serveStatic(root, plan, {signal,onExit}) {
  let origin, stopped=false
  const server=createServer(async(req,res)=>{
    const fail=code=>res.writeHead(code).end()
    if(!['GET','HEAD'].includes(req.method))return fail(405)
    if(!origin || 'http://'+req.headers.host!==origin ||
        (req.headers.origin && req.headers.origin!==origin) ||
        (req.headers.referer && !req.headers.referer.startsWith(origin+'/')) ||
        !['none','same-origin'].includes(req.headers['sec-fetch-site']||'none'))return fail(403)
    try {
      const path=decodeURIComponent(req.url.split('?')[0])
      if(!path.startsWith('/') || /[\\:\x00-\x1f]/.test(path))return fail(404)
      const parts=path.slice(1).split('/')
      if(parts[parts.length-1]==='')parts[parts.length-1]='index.html'
      if(parts.length>24 || parts.some(p=>!p || hidden.test(p)))return fail(404)
      const ext=parts.at(-1).split('.').at(-1).toLowerCase()
      if(!Object.hasOwn(mime,ext) || !parts.at(-1).includes('.'))return fail(404)
      let pathOnDisk=root
      for(const part of parts) {
        pathOnDisk=join(pathOnDisk,part)
        if((await lstat(pathOnDisk)).isSymbolicLink())return fail(404)
      }
      if(!(await realpath(pathOnDisk)).startsWith(root+sep))return fail(404)
      const body=await readLocal(pathOnDisk,20*1024*1024)
      res.writeHead(200,{'Content-Type':mime[ext]+(mime[ext].startsWith('text/')?'; charset=utf-8':''),
        'Content-Length':body.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
        'Cross-Origin-Resource-Policy':'same-origin','Referrer-Policy':'no-referrer',
        'Content-Security-Policy':"default-src 'self' blob: data:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; form-action 'none'; base-uri 'self'"})
      res.end(req.method==='HEAD'?undefined:body)
    } catch {fail(404)}
  })
  const close=()=>{
    if(stopped)return
    stopped=true
    signal?.removeEventListener('abort',close)
    server.close()
    server.closeAllConnections()
  }
  try {
    await new Promise((resolve,reject)=>{
      server.once('error',reject)
      server.listen(0,'127.0.0.1',resolve)
    })
    origin='http://127.0.0.1:'+server.address().port
    server.on('error',()=>{if(!stopped){close(); onExit?.(Error('静态预览已断开。'))}})
    signal?.throwIfAborted()
    signal?.addEventListener('abort',close,{once:true})
    return {url:origin+'/'+(plan.entry==='index.html'?'':encodeURIComponent(plan.entry)),close}
  } catch(e){close(); throw e}
}

// The script and its subprocesses share their own process group. Never adopt
// a port merely because it appeared in a build log or another project started.
async function ownedPorts(group) {
  const tool=process.platform==='darwin'?'/usr/sbin/lsof':'/usr/bin/lsof'
  const text=await new Promise((resolve,reject)=>execFile(tool,
    ['-nP','-a','-g',String(group),'-iTCP','-sTCP:LISTEN','-Ftn0'],
    {cwd:'/',timeout:1200,maxBuffer:128*1024,env:{PATH:'/usr/bin:/bin:/usr/sbin:/sbin'}},
    (err,out)=>err?.code==='ENOENT'?reject(Error('系统未提供 lsof，请先启动项目再输入地址。')):resolve(!err || err.code===1?out:'')))
  const urls=new Set()
  let ipv6=false
  for(const field of text.split('\0')) {
    if(field.startsWith('t'))ipv6=field==='tIPv6'
    const addr=/^n(127\.0\.0\.1|\[::1\]|\*):(\d+)$/.exec(field)
    if(addr && +addr[2]>=1024) urls.add('http://'+(ipv6?'[::1]':'127.0.0.1')+':'+addr[2]+'/')
  }
  return urls
}

function ready(url) {
  return new Promise(resolve=>{
    const req=request(url,{method:'GET',agent:false,headers:{accept:'text/html'},signal:AbortSignal.timeout(1500)},res=>{
      const ok=res.statusCode>=200 && res.statusCode<300 && /^(?:text\/html|application\/xhtml\+xml)\b/i.test(res.headers['content-type']||'')
      res.destroy()
      resolve(ok)
    })
    req.on('error',()=>resolve(false))
    req.end()
  })
}

async function launch(root,plan,{signal,onExit}) {
  if(!plan.runner)throw Error('找不到 '+plan.bin+'，请在已配置项目环境的终端启动预览，然后点击重新查找。')
  if(process.platform==='win32')throw Error('请在终端启动项目后输入本机地址。')
  const env={...process.env,PATH:dirname(plan.runner)+':'+(process.env.PATH||'/usr/bin:/bin')+':/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin',
    HOST:'127.0.0.1',BROWSER:'none',COREPACK_ENABLE_NETWORK:'0',COREPACK_ENABLE_AUTO_PIN:'0',
    npm_config_yes:'false',npm_config_offline:'true',YARN_ENABLE_NETWORK:'0',BUN_CONFIG_NO_INSTALL:'1'}
  for(const k of Object.keys(env))if(/^(ORCA_|ELECTRON_|NODE_OPTIONS$|NODE_PATH$)/.test(k))delete env[k]
  const child=spawn(plan.runner,plan.args,{cwd:root,env,stdio:'ignore',detached:true})
  let stopped=false, started=false, failure
  const close=()=>{
    if(stopped)return
    stopped=true
    signal?.removeEventListener('abort',close)
    process.removeListener('exit',close)
    if(!child.pid)return
    try{process.kill(-child.pid,'SIGTERM')}catch{return}
    setTimeout(()=>{try{process.kill(-child.pid,'SIGKILL')}catch{}},1200).unref()
  }
  const exited=()=>{
    if(stopped)return
    failure=Error('预览命令已退出，请检查项目依赖和启动脚本。')
    close()
    if(started)onExit?.(failure)
  }
  child.once('error',exited)
  child.once('exit',exited)
  process.once('exit',close)
  signal?.addEventListener('abort',close,{once:true})
  try {
    const until=Date.now()+13800
    while(Date.now()<until) {
      await delay(250,undefined,{signal})
      if(failure)throw failure
      const urls=await ownedPorts(child.pid)
      if(urls.size>1 && new Set([...urls].map(u=>new URL(u).port)).size>1)
        throw Error('启动命令打开了多个端口。请在终端启动项目后手动输入页面地址。')
      for(const url of urls) {
        if(await ready(url) && (await ownedPorts(child.pid)).has(url)){
          signal?.throwIfAborted()
          if(failure)throw failure
          started=true
          return {url,close}
        }
      }
    }
    throw Error('未找到可打开的本地页面，请在终端启动项目后输入地址。')
  } catch(e) {close();throw e}
}

export async function startPreview(root,plan,{signal,onExit}={}) {
  signal?.throwIfAborted()
  const cwd=await realpath(root)
  const checked=await previewPlan(cwd)
  if(!checked || checked.fingerprint!==plan?.fingerprint)throw invalid()
  signal?.throwIfAborted()
  return checked.kind==='static'?serveStatic(cwd,checked,{signal,onExit}):launch(cwd,checked,{signal,onExit})
}
