'use strict'
const {collectLabels}=require('./labels.cjs')
// A development server may return valid HTML and fail to compile the entry or
// one of its static imports. Both browsers report this at the owning script,
// even without a visible error overlay. Listen before the first script runs.
// Failed images, preloads, fetches and handled dynamic imports are unrelated.
function watchScripts(){
  const local=url=>!url || new URL(url,location.href).origin===location.origin
  window.addEventListener('error',event=>{
    if(!event.isTrusted)return
    const node=event.target
    const loadFailed=node instanceof HTMLScriptElement && local(node.src)
    const syntaxError=node===window && event.error instanceof SyntaxError && local(event.filename)
    if(loadFailed || syntaxError)window.__uiDiffScriptFailed=true
  },true)
}
const initScript='('+watchScripts.toString()+')()'

// Only inspect known overlay markers, never page copy, a blank document or
// the presence of ordinary tooling.
function devErrorVisible(){
  function visible(node){
    if(!node || node.closest('[hidden]'))return false
    if(node.checkVisibility && !node.checkVisibility({opacityProperty:true,visibilityProperty:true}))return false
    const style=getComputedStyle(node), r=node.getBoundingClientRect()
    return style.visibility==='visible' && style.opacity!=='0' && r.width>0 && r.height>0 &&
      r.right>0 && r.bottom>0 && r.left<innerWidth && r.top<innerHeight
  }
  for(const node of document.querySelectorAll('vite-error-overlay,#webpack-dev-server-client-overlay,nextjs-portal')){
    if(node.localName==='nextjs-portal'){
      if(visible(node.shadowRoot?.querySelector('[data-nextjs-dialog-overlay],[data-nextjs-error-overlay]')))return true
    }else if(visible(node) || visible(node.shadowRoot?.querySelector('.backdrop,.window')))return true
  }
  return false
}
const labelScript=`(()=>{
  try{
    if(window.__uiDiffScriptFailed===true)return {scriptFailed:true}
    if((${devErrorVisible.toString()})())return {overlay:true}
    return (${collectLabels.toString()})()
  }catch{return []}
})()`
function checkedLabels(value){
  if(value?.scriptFailed)throw Error('本地预览脚本加载或解析失败，请修复后刷新。')
  if(value?.overlay)throw Error('本地预览显示开发错误，请修复后刷新。')
  return Array.isArray(value)?value:[]
}
const {spawn,execFile} = require('node:child_process')
const {once}=require('node:events')
const http=require('node:http')
const path=require('node:path')
const fs=require('node:fs')
const {randomBytes}=require('node:crypto')
const {homedir,tmpdir}=require('node:os')
const {promisify}=require('node:util')
const {setTimeout:sleep}=require('node:timers/promises')
const exec=promisify(execFile)
const mac=process.platform==='darwin'
function executable(opts) {
  if(opts.engine==='webkit')return
  if(opts.browserPath && path.isAbsolute(opts.browserPath))return opts.browserPath
  const candidates=[]
  for(const cache of [opts.browsersPath,process.env.PLAYWRIGHT_BROWSERS_PATH,path.join(homedir(),'Library/Caches/ms-playwright')]){
    if(!cache || !path.isAbsolute(cache))continue
    let names
    try{ names=fs.readdirSync(cache) }catch{ continue }
    for(const folder of names.filter(n=>/^chromium_headless_shell-\d+$/.test(n)).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))){
      for(const dir of ['chrome-headless-shell-mac-'+(process.arch==='x64'?'x64':'arm64'),'chrome-headless-shell-linux64'])
        candidates.push(path.join(cache,folder,dir,'chrome-headless-shell'))
    }
  }
  for(const app of ['Google Chrome','Chromium','Microsoft Edge','Brave Browser']){
    for(const dir of ['/Applications',path.join(homedir(),'Applications')]) candidates.push(path.join(dir,app+'.app','Contents/MacOS',app))
  }
  candidates.push('/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser')
  return candidates.find(file=>{try{ fs.accessSync(file,fs.constants.X_OK); return true }catch{return false}})
}

// Fetch each resource once, without credentials or automatic redirects. The
// renderer cannot send project mutations. Never forward the browser's headers.
const policy="sandbox allow-same-origin allow-scripts; default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; worker-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'self'"
async function resource(source, target, method, signal) {
  if(!source.target || target.origin!==source.target.origin || target.username || target.password || !['GET','HEAD'].includes(method))throw Error('禁止访问')
  const req=http.request(target,{method,signal,agent:false,headers:{'Accept-Language':'zh-CN,zh;q=0.9','Accept-Encoding':'identity'}})
  req.setTimeout(5800,()=>req.destroy(Error('本地预览超时')))
  const waiting=once(req,'response')
  req.end()
  const [res]=await waiting
  const headers={'cache-control':'no-store','content-security-policy':policy}
  for(const name of ['content-type','content-encoding','x-content-type-options'])if(res.headers[name])headers[name]=res.headers[name]
  if(res.headers['content-security-policy'])headers['content-security-policy']+=', '+res.headers['content-security-policy']
  if(res.headers.location) {
    let redirect
    try { redirect=new URL(res.headers.location,target) } catch(e) {res.destroy();throw e}
    if(redirect.origin!==target.origin || redirect.username || redirect.password || redirect.pathname.startsWith('//')) {
      res.destroy()
      throw Error('禁止跨站重定向')
    }
    headers.location=redirect.pathname+redirect.search
  }
  const chunks=[]
  let size=0
  for await(const chunk of res){
    size+=chunk.length
    if(size>32*1024*1024)throw Error('资源过大')
    chunks.push(chunk)
  }
  return {status:res.statusCode,headers,body:Buffer.concat(chunks)}
}

function validate(response) {
  if(response.status<200 || response.status>=300)throw Error('本地预览返回 HTTP '+response.status)
  if(!/^(?:text\/html|application\/xhtml\+xml)\b/i.test(response.headers['content-type']||''))throw Error('预览地址没有返回 HTML 页面')
}
// A temporary profile and CDP pipes keep page snapshots isolated from the
// user's actual tabs and expose no debugging port.
function launchChrome(file,dir,signal){
  const child=spawn(file,['--headless','--disable-field-trial-config','--mute-audio','--hide-scrollbars',
    '--disable-background-timer-throttling','--enable-features=CDPScreenshotNewSurface',
    '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4',
    '--remote-debugging-pipe','--user-data-dir='+dir,'--disable-background-networking',
    '--disable-dev-shm-usage','--disable-default-apps','--disable-extensions','--no-default-browser-check','--disable-sync',
    '--no-first-run','--disable-component-update','--disable-breakpad','--force-color-profile=srgb',
    '--host-resolver-rules=MAP * ~NOTFOUND','--disable-features=Translate,MediaRouter,OptimizationHints','--no-startup-window'],
    {stdio:['ignore','ignore','ignore','pipe','pipe'],env:{HOME:homedir(),PATH:'/usr/bin:/bin',TMPDIR:dir,LANG:'en_US.UTF-8'}})
  const listeners=new Map(),pending=new Map()
  let tail='',sequence=0,stopped=false
  function rejectAll(error){
    stopped=true
    for(const task of pending.values())task.reject(error)
    pending.clear()
  }
  function send(method,params={},sessionId){
    if(stopped)return Promise.reject(Error('浏览器已退出'))
    return new Promise((resolve,reject)=>{
      const id=++sequence
      pending.set(id,{resolve,reject})
      child.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0')
    })
  }
  child.stdio[4].setEncoding('utf8')
  child.stdio[4].on('data',chunk=>{
    const parts=(tail+chunk).split('\0')
    tail=parts.pop()
    for(const part of parts){
      let msg
      try{msg=JSON.parse(part)}catch{continue}
      const task=pending.get(msg.id)
      if(task){
        pending.delete(msg.id)
        if(msg.error)task.reject(Error(msg.error.message))
        else task.resolve(msg.result)
      }else listeners.get(msg.sessionId)?.(msg)
    }
  })
  child.stdio[3].on('error',rejectAll)
  child.stdio[4].on('error',rejectAll)
  child.once('error',rejectAll)
  const exited=new Promise(done=>child.once('close',()=>{rejectAll(Error('截图浏览器已关闭'));done()}))
  const abort=()=>child.kill('SIGKILL')
  signal.addEventListener('abort',abort,{once:true})
  return {send,listeners,async close(){
    signal.removeEventListener('abort',abort)
    if(!stopped)send('Browser.close').catch(()=>{})
    const timer=setTimeout(abort,850)
    await exited
    clearTimeout(timer)
  }}
}

async function chromium(browser,source,config,signal) {
  const {width,height,fullPage,limit}=config
  const {browserContextId}=await browser.send('Target.createBrowserContext',{disposeOnDetach:true})
  let sessionId, error, documentResponse
  try{
    const {targetId}=await browser.send('Target.createTarget',{url:'about:blank',browserContextId})
    ;({sessionId}=await browser.send('Target.attachToTarget',{targetId,flatten:true}))
    const cmd=(name,args)=>browser.send(name,args,sessionId)
    const evaluate=async expression=>(await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})).result.value
    browser.listeners.set(sessionId,async ({method,params})=>{
      if(method!=='Fetch.requestPaused')return
      const {requestId,request,resourceType}=params
      try{
        const resp=await resource(source,new URL(request.url),request.method,signal)
        if(resourceType==='Document' && !resp.headers.location) {
          validate(resp)
          documentResponse=resp.status
        }
        await cmd('Fetch.fulfillRequest',{requestId,responseCode:resp.status,body:resp.body.toString('base64'),
          responseHeaders:Object.entries(resp.headers).map(([name,value])=>({name,value}))})
      }catch(e){
        if(resourceType==='Document')error=e
        await cmd('Fetch.failRequest',{requestId,errorReason:'BlockedByClient'}).catch(()=>{})
      }
    })
    await Promise.all([
      cmd('Page.enable'),cmd('Fetch.enable',{patterns:[{urlPattern:'*'}]}),
      ...(mac?[cmd('Page.setFontFamilies',{
        fontFamilies:{standard:'Times',fixed:'Courier',serif:'Times',sansSerif:'Helvetica',cursive:'Apple Chancery',fantasy:'Papyrus'},
        forScripts:[
          {script:'hans',fontFamilies:{standard:',PingFang SC,STHeiti',serif:'Songti SC',sansSerif:',PingFang SC,STHeiti',cursive:'Kaiti SC'}},
          {script:'hant',fontFamilies:{standard:',PingFang TC,Heiti TC',serif:'Songti TC',sansSerif:',PingFang TC,Heiti TC',cursive:'Kaiti TC'}}
        ]
      }).catch(()=>{})]:[]),
      cmd('Emulation.setDeviceMetricsOverride',{width,height,screenWidth:width,screenHeight:height,deviceScaleFactor:1,mobile:false}),
      cmd('Emulation.setUserAgentOverride',{userAgent:'',acceptLanguage:'zh-CN'}),cmd('Emulation.setFocusEmulationEnabled',{enabled:true}),cmd('Emulation.setLocaleOverride',{locale:'zh-CN'}),
      cmd('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:'light'},{name:'prefers-reduced-motion',value:'reduce'}]})
    ])
    if(source.target){
      await cmd('Page.addScriptToEvaluateOnNewDocument',{source:initScript})
      const result=await cmd('Page.navigate',{url:source.target.href})
      if(error)throw error
      if(result.errorText || !documentResponse) throw Error(result.errorText||'页面加载失败')
    }else{
      const {frameTree}=await cmd('Page.getFrameTree')
      await cmd('Page.setDocumentContent',{frameId:frameTree.frame.id,html:source.html})
    }
    for(let i=0;i<150;i++){
      if(await evaluate('document.readyState==="complete"'))break
      if(i===149)throw Error('预览加载超时')
      await sleep(40,undefined,{signal})
    }
    if(source.target)await sleep(320,undefined,{signal})
    const info=await evaluate(`(async()=>{
      await document.fonts.ready
      for(const a of document.getAnimations()){ try{Number.isFinite(a.effect.getComputedTiming().endTime)?a.finish():a.cancel()}catch{} }
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))
      const b=document.querySelector('main')?.getBoundingClientRect()
      return {title:document.title.slice(0,140),doc:Math.max(innerHeight,document.documentElement.scrollHeight,document.body?.scrollHeight||0),
        rect:b&&{x:b.left,y:b.top,width:b.width,height:b.height}}
    })()`)
    if(error)throw error
    const clip=source.target?{x:0,y:0,width,height:fullPage?info.doc:height}:info.rect
    if(!clip||!Object.values(clip).every(Number.isFinite)||clip.height>limit||clip.width>width||clip.width<=0||clip.height<=0)throw Error('整页高度超过 '+limit+' px，请切换到首屏截图。')
    const result=await cmd('Page.captureScreenshot',{format:'png',captureBeyondViewport:!!fullPage,clip:{...clip,scale:1}})
    const labels = source.target ? await evaluate(labelScript).catch(()=>[]) : []
    return {title:info.title,labels:checkedLabels(labels),buffer:Buffer.from(result.data,'base64')}
  }finally{
    browser.listeners.delete(sessionId)
    await browser.send('Target.disposeBrowserContext',{browserContextId}).catch(()=>{})
  }
}

async function launch(opts,signal){
  const base=opts.tmpdir || process.env.AIHAN_TMP || process.env.TMPDIR || tmpdir()
  fs.mkdirSync(base,{recursive:true})
  const dir=fs.mkdtempSync(path.join(base,'ui-diff-'))
  const controller=new AbortController()
  const finish=()=>controller.abort()
  signal?.addEventListener('abort',finish,{once:true})
  const timeout=setTimeout(finish,24000+8000*(opts.pages?.length||0))
  const file=executable(opts)
  let browser=null
  if(file){
    let setupTimer
    try{
      browser=launchChrome(file,dir,controller.signal)
      await Promise.race([
        browser.send('Browser.getVersion'),
        new Promise((_,reject)=>{setupTimer=setTimeout(()=>reject(Error('浏览器启动超时')),5000)})
      ])
    }catch{
      if(browser)await browser.close()
      browser=null
    }finally{clearTimeout(setupTimer)}
  }
  return {
    async render(source,viewport){
      controller.signal.throwIfAborted()
      if(browser)return chromium(browser,source,viewport,controller.signal)
      if(!mac)throw Error('当前系统未找到可用的 Chromium 浏览器。')
      return webkit(dir,source,viewport,controller.signal)
    },
    async close(){
      clearTimeout(timeout)
      signal?.removeEventListener('abort',finish)
      if(browser)await browser.close()
      finish()
      await fs.promises.rm(dir,{force:true,recursive:true,maxRetries:3}).catch(()=>{})
    }
  }
}
module.exports={launch}

// WKWebView is available on macOS without any developer tools. A one-page
// loopback relay enforces the same method, origin and redirect rules as CDP.
// It lives only for this snapshot and accepts only the isolated WebKit client.
async function webkit(dir,source,config,signal){
  const nonce=randomBytes(16).toString('hex')
  const output=path.join(dir,nonce+'.png')
  const origin=source.target?.origin || 'http://127.0.0.1'
  const agent='UI-Diff-'+nonce
  const initial=source.target?.pathname || '/'
  let port, documentOK=false, failure
  const proxy=http.createServer(async(req,res)=>{
    if(req.headers.host!=='127.0.0.1:'+port || req.headers['user-agent']!==agent ||
      !['GET','HEAD'].includes(req.method) || !req.url.startsWith('/') || req.url.startsWith('//')){
      res.writeHead(403).end()
      return
    }
    const main=!documentOK && (req.url===initial || req.headers['sec-fetch-dest']==='document')
    try{
      const result=source.target?await resource(source,new URL(req.url,origin),req.method,signal)
        :{headers:{'content-security-policy':policy,'content-type':'text/html; charset=utf-8'},
          status:req.url==='/'?200:404,body:req.url==='/'?Buffer.from(source.html):Buffer.alloc(0)}
      if(main && !result.headers.location) {
        validate(result)
        documentOK=true
      }
      res.writeHead(result.status,result.headers)
      res.end(result.body)
    }catch(e){
      if(main)failure=e
      res.writeHead(502).end()
    }
  })
  try{
    proxy.listen(0,'127.0.0.1')
    await once(proxy,'listening')
    port=proxy.address().port
    const url='http://127.0.0.1:'+port+initial+(source.target?.hash||'')
    const args={...config,url,agent,port,output,initScript,labelScript,demo:!source.target}
    const {stdout}=await exec('/usr/bin/osascript',['-l','JavaScript',path.join(__dirname,'browser-webkit.js'),JSON.stringify(args)],
      {signal,timeout:12000,maxBuffer:256*1024,env:{HOME:homedir(),PATH:'/usr/bin:/bin',TMPDIR:dir}})
    if(failure)throw failure
    if(!documentOK)throw Error('预览地址加载失败。')
    const result=JSON.parse(stdout.trim())
    if(result.error)throw Error(result.error)
    return {title:result.title,labels:checkedLabels(result.labels),buffer:fs.readFileSync(output)}
  }catch(e){
    signal.throwIfAborted()
    if(failure)throw failure
    if(e.code==='ENOENT' || e.killed || e.code==='EACCES' || e.cmd)
      throw Error('系统 WebKit 未能启动或截图超时，请检查本机预览。')
    throw e
  }finally{
    proxy.close()
    proxy.closeAllConnections()
  }
}
