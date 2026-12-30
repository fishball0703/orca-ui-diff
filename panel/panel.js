'use strict';
(() => {
  const el = id => document.getElementById(id)
  const rpc = (name, data={}) => window.orca.plugin.request(name, data, {timeoutMs:18000})
  const root = el('review'), settings = el('source-dialog')
  const hostTheme = new EventTarget()
  let latest, shown, controller, viewer, renders = {}
  hostTheme.matches = document.documentElement.classList.contains('dark')
  window.orca.on?.('theme', ({colorScheme}) => {
    hostTheme.matches = colorScheme === 'dark'
    hostTheme.dispatchEvent(new Event('change'))
    if(!controller)document.documentElement.classList.toggle('dark',hostTheme.matches)
  })
  const tell = message => {
    el('problem').textContent = message
    el('problem').hidden = !message
  }
  const message = e => e?.message || '载入失败，请重试。'
  const saveFile = data => window.orca.files.saveAs({
    suggestedName:'ui-diff-'+new Date().toISOString().slice(0,10)+'.json', mimeType:'application/json', data
  })

  let lastNotice, noticeTimer
  const back=el('back-to-feed')
  const catalog=s=>s.mode==='recent'?{version:s.version,feed:true}:{version:s.version}
  function showBack(s) {
    if(!['total','history'].includes(s.mode) || !s.rounds?.length)return
    back.hidden=false
    back.disabled=!!s.busy
    if(s.review)el('quick-refresh').before(back)
  }
  function comparisonSettings(s) {
    const compare=el('compare-base')
    compare.hidden=!s.rounds?.length || s.mode==='total'
    compare.disabled=!!s.busy
    const archive=el('annotated-comparisons')
    const rows=s.rounds?.filter(r=>r.total)||[]
    archive.hidden=!rows.length
    if(!rows.length){el('annotated-list').replaceChildren();return}
    const fmt=new Intl.DateTimeFormat('zh-CN',{dateStyle:'short',timeStyle:'medium',hourCycle:'h23'})
    el('annotated-list').replaceChildren(...rows.map(({id,time})=>{
      const button=document.createElement('button')
      button.className='textlink'
      button.textContent=fmt.format(time)
      button.disabled=!!s.busy || id===s.roundId
      button.onclick=()=>change('compare',id)
      return button
    }))
  }
  // Screenshots for older entries are fetched only when the row is opened.
  async function readParts(name, input) {
    let offset=0, result=''
    for (;;) {
      const chunk=await rpc(name,{...input,offset})
      if(input.version!==latest.version && !(name==='review.image' && input.version===shown?.version))throw Error('截图已更新。')
      if(!chunk)throw Error('这份截图已更新，请重新加载。')
      result+=chunk.part
      if(!chunk.more)return result
      if(chunk.next<=offset)throw Error('截图数据不完整。')
      offset=chunk.next
    }
  }

  function waiting(title,detail='',actions=true) {
    el('start-preview').hidden=el('empty-mark').hidden=el('example').hidden=true
    el('entry').hidden=true
    el('manage').hidden=false
    el('manage').textContent='项目设置'
    el('refresh').textContent='刷新'
    el('refresh').classList.add('primary')
    root.hidden=true
    el('waiting').hidden=false
    el('wait-title').textContent=title
    el('wait-text').textContent=detail
    el('preview-choices').hidden=true
    el('preview-choices').replaceChildren()
    el('wait-buttons').hidden=!actions
    el('baseline').hidden=true
    el('baseline').replaceChildren()
  }
  function showChoices(choices){
    const list=el('preview-choices')
    for(const {url,label} of choices){
      const button=document.createElement('button')
      button.className='action'
      button.title=url
      button.textContent=label||url
      const port=new URL(url).port
      if(port && label && !label.includes(port)){
        const value=document.createElement('span')
        value.textContent=':'+port
        button.append(value)
      }
      button.onclick=async()=>{
        const buttons=[...list.querySelectorAll('button')]
        if(button.disabled)return
        const focused=button===document.activeElement
        for(const b of buttons)b.disabled=true
        try{await change('connect',url)}
        finally{
          for(const b of buttons)b.disabled=false
          if(focused && button.isConnected && document.activeElement===document.body)button.focus()
        }
      }
      list.append(button)
    }
    list.hidden=false
  }
  function dispose() {
    closeSwitch()
    el('wait-title').replaceChildren()
    back.hidden=true
    el('refresh').before(back)
    clearTimeout(noticeTimer)
    controller?.abort()
    controller=viewer=shown=null
    reviewPath=null
    root.replaceChildren()
    document.body.classList.remove('drawer','folded','dragging')
    document.documentElement.classList.toggle('dark',hostTheme.matches)
    document.title='UI Diff'
    el('pending').hidden=true
  }
  let launchPlan,binding
  const bindDialog=el('bind-dialog')
  // The switcher is shared by the baseline title and the viewer's live topic.
  const switcher=el('switcher'),switchField=el('switch-url'),switchList=el('switch-list')
  let switchRequest=0,deferredPreview,previewUrl
  function previewView(s){
    return s.views?.find(v=>v.url===previewUrl)||s.views?.[0]
  }
  function showPage(url){
    if(viewer&&!viewer.canLeave())return switchProblem('请先保存本轮意见。')
    closeSwitch()
    previewUrl=url
    receive(latest,true).then(()=>el('switch-trigger')?.focus({preventScroll:true}))
  }
  let reviewPath
  function currentAddress(){
    if(!viewer)return previewView(latest)?.url || latest.url
    // Match a captured URL, never construct an address from a page title.
    const view=reviewPath && latest.views?.find(v=>v.path===reviewPath)
    return view?.url || latest.url
  }
  function updateAddress(){
    const hint=el('switch-trigger')?.querySelector('.sr')
    if(hint)hint.textContent='切换前端，当前地址 '+currentAddress()
  }
  function addSwitch(label){
    const button=el('switch-control').content.firstElementChild.cloneNode(true)
    button.title='切换前端'
    const hint=document.createElement('span')
    hint.className='sr'
    button.append(hint)
    button.onclick=()=>switcher.hidden?openSwitch():closeSwitch(true)
    button.onkeydown=e=>{
      if(e.key==='ArrowDown'){
        e.stopPropagation();e.preventDefault()
        if(switcher.hidden)openSwitch()
        else switchField.focus()
      }
    }
    label.replaceWith(button)
    button.prepend(label)
    updateAddress()
  }
  function switchProblem(message='',invalid=false){
    const warning=el('switch-problem')
    warning.hidden=!message
    warning.textContent=message
    if(invalid)switchField.setAttribute('aria-invalid','true')
    else switchField.removeAttribute('aria-invalid')
  }
  function closeSwitch(restore=false){
    if(switcher.hidden)return
    switchRequest++
    switcher.hidden=true
    switchList.replaceChildren()
    switchField.value=''
    switchProblem()
    const trigger=el('switch-trigger')
    trigger?.setAttribute('aria-expanded','false')
    if(restore)trigger?.focus({preventScroll:true})
    const next=deferredPreview
    deferredPreview=null
    if(next)queueMicrotask(async()=>{
      if(next.scopeId!==latest?.scopeId || next.version<=latest.version)return
      await receive(next)
      if(restore && document.activeElement===document.body)el('switch-trigger')?.focus({preventScroll:true})
    })
  }
  function positionSwitch(){
    if(switcher.hidden)return
    const trigger=el('switch-trigger')
    if(!trigger)return closeSwitch()
    const r=trigger.getBoundingClientRect()
    const left=el('wait-title').contains(trigger)?r.left+(r.width-switcher.offsetWidth)/2:r.left
    const below=innerHeight-r.bottom-14,above=r.top-14
    const flip=below<Math.min(switcher.scrollHeight,240) && above>below
    switcher.style.maxHeight=Math.max(0,flip?above:below)+'px'
    switcher.style.left=Math.max(8,Math.min(left,innerWidth-switcher.offsetWidth-8))+'px'
    switcher.style.top=(flip?r.top-6-switcher.offsetHeight:r.bottom+6)+'px'
  }
  function appendAddress(url,current,preview=false){
    const u=new URL(url)
    const button=document.createElement('button')
    button.type='button'
    button.title=url
    button.setAttribute('aria-current',String(current))
    const mark=document.createElement('span')
    mark.setAttribute('aria-hidden','true')
    if(current)mark.innerHTML='<svg width="15" height="15" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4 4L19 6"/></svg>'
    const text=document.createElement('span')
    text.textContent=u.host+(u.pathname==='/' && !u.hash?'':u.pathname+u.hash)
    button.append(mark,text)
    button.disabled=connecting
    button.onclick=preview?()=>showPage(url):()=>change('connect',url)
    switchList.append(button)
  }
  async function openSwitch(){
    const request=++switchRequest,trigger=el('switch-trigger')
    const current=latest.url
    if(connecting)return
    switchList.replaceChildren()
    const pages=new Set(latest.tracking==='site'&&!latest.offline?latest.views?.map(v=>v.url).filter(Boolean):[])
    if(pages.size){
      const selected=currentAddress()
      for(const url of pages)appendAddress(url,url===selected,true)
    }else if(current)appendAddress(current,true)
    trigger.setAttribute('aria-expanded','true')
    switcher.hidden=false
    positionSwitch()
    switchField.focus({preventScroll:true})
    try{
      const project=await rpc('project')
      if(request!==switchRequest || !project?.same)return
      for(const url of new Set(project.urls))if(url!==current&&!pages.has(url)&&(!pages.size||new URL(url).origin!==new URL(current).origin))appendAddress(url,false)
      positionSwitch()
    }catch(e){if(request===switchRequest)switchProblem(message(e))}
  }
  el('switch-form').onsubmit=e=>{e.preventDefault();change('connect',switchField.value.trim(),undefined,switchField)}
  switcher.onkeydown=e=>{
    e.stopPropagation()
    if(e.isComposing)return
    if(e.key==='Escape'){e.preventDefault();closeSwitch(true)}
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault()
      const items=[...switchList.children,switchField]
      const i=items.indexOf(e.target)
      items[(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus()
    }
  }
  function dismissSwitch(e){
    if(switcher.hidden || bindDialog.open || switcher.contains(e.target) || el('switch-trigger')?.contains(e.target))return
    closeSwitch()
  }
  document.addEventListener('pointerdown',dismissSwitch,true)
  document.addEventListener('focusin',dismissSwitch,true)
  window.addEventListener('resize',positionSwitch)
  new ResizeObserver(positionSwitch).observe(switcher)
  function offerBinding(info){
    binding=info
    el('bind-title').textContent=info.changed?'预览服务已更换':'确认连接'
    const service=info.service?' Docker 服务「'+info.service+'」':'工作区外的本机服务'
    el('bind-message').textContent='将'+service+'绑定到「'+info.workspace+'」'+(info.tracking==='site'?'并跟踪同一来源的多个页面？':'并记住此页面？')
    const address=new URL(info.url)
    el('bind-url').replaceChildren(address.origin,document.createElement('wbr'),address.pathname+address.hash)
    bindDialog.showModal()
    el('bind-cancel').focus()
  }
  function leaveScope(){
    previewUrl=null
    // Send delayed edits to the old review by version, even when an Orca
    // workspace switch happens with a note or dialog open.
    renders={}
    connectingState(false)
    bindDialog.close()
    binding=null
    el('entry-url').value=''
    el('entry-url').removeAttribute('aria-invalid')
    settings.close()
    el('launch-dialog').close()
    launchPlan=null
    root.querySelector('dialog[open]')?.close()
    void viewer?.flush()
    dispose()
    lastNotice=null
    el('annotated-list').replaceChildren()
    waiting('正在载入…','',false)
  }
  function offerLaunch(){
    const plan=latest?.plan
    if(!plan||latest.busy)return
    if(plan.kind==='static')return change('launch',plan)
    launchPlan=plan
    el('launch-note').textContent=latest.workspace
    el('launch-command').textContent=plan.command+(plan.description && plan.description!==plan.command?'\n'+plan.description:'')
    el('launch-dialog').showModal()
    el('launch-cancel').focus()
  }
  const firstIssue=s=>s.issues?.find(i=>!i.repairable)||s.issues?.[0]
  function failure(s){
    if(s.offline)return '预览已断开'
    const issue=firstIssue(s)
    return s.error || (issue?[issue.path,issue.error].filter(Boolean).join(' '):'')
  }
  function emptyStatus(s){
    clearTimeout(noticeTimer)
    const problem=failure(s)
    const title=s.offline?problem:problem?'截图失败':s.newViews?.length||!s.hasBase?'基准截图':'暂无变化'
    const heading=el('wait-title')
    if(s.url && !s.demo){
      if(!heading.querySelector('#switch-trigger')){
        const label=document.createElement('span')
        heading.replaceChildren(label)
        addSwitch(label)
      }
      const view=previewView(s)
      const label=heading.querySelector('#switch-trigger span')
      label.textContent=s.tracking==='site'&&view?.url&&!problem?
        (s.review?'页面截图':title)+' · '+new URL(view.url).pathname:title
    }else heading.textContent=title
    el('wait-text').textContent=s.offline?'':problem
    el('refresh').textContent=s.offline?'重连':problem?'重试':'刷新'
    el('start-preview').hidden=!s.plan
  }
  function status(s){
    const refresh=el('quick-refresh')
    if(!refresh)return
    refresh.disabled=s.busy
    refresh.setAttribute('aria-busy',String(!!s.busy))
    refresh.querySelector('span').textContent=s.busy?'截图中':s.offline?'重连':'刷新'
    refresh.title=s.offline?'重新连接预览':'刷新截图'
    refresh.setAttribute('aria-label',refresh.title)
    let warning=el('stale-review')
    const problem=failure(s)
    if(!problem||s.busy){warning?.remove();return}
    if(!warning){
      warning=document.createElement('div')
      warning.id='stale-review'
      warning.lang='zh-CN'
      warning.setAttribute('role','status')
      root.querySelector('#rail').after(warning)
    }
    const hint=document.createElement('span'),button=document.createElement('button')
    hint.textContent=problem
    const needsSettings=s.offline||firstIssue(s)?.repairable
    button.className=s.plan?'action primary':'textlink'
    button.textContent=s.plan?'启动预览':needsSettings?'项目设置':'重试'
    button.onclick=s.plan?offerLaunch:needsSettings?openSettings:()=>change('refresh')
    warning.replaceChildren(hint,button)
  }
  function mountTools(s) {
    if(s.demo){
      const button=document.createElement('button')
      button.id='demo-connect';button.className='textlink'
      button.textContent='连接项目'
      button.onclick=openSettings
      root.querySelector('#rail .left').append(button)
    }else{
      if(s.url)addSwitch(el('topic'))
      root.querySelector('#rail .left').append(el('quick-tools').content.cloneNode(true))
      showBack(s)
      el('quick-refresh').onclick=()=>change(latest.offline?'reconnect':'refresh')
      status(s)
    }
  }
  async function render(s,force) {
    if(shown?.version===s.version && s.ready && shown.review===s.review && !force){
      if(viewer)status(s)
      else emptyStatus(s)
      shown=s
      return
    }
    if(viewer && !force && (!viewer.canLeave() || settings.open)) {
      el('pending').hidden=false
      return
    }
    const saved=!viewer || await viewer.flush()
    if(s.scopeId!==latest.scopeId || s.version!==latest.version)return
    if(!saved) {
      el('pending').hidden=false
      viewer.toast('请先保存本轮意见。')
      return
    }
    if(s.version!==shown?.version)previewUrl=null
    dispose()
    if(s.busy && !s.ready){
      waiting(s.reason==='启动预览'?'正在启动预览…':'正在截图…','',false)
      return
    }
    if((s.error && !s.ready) || s.detailError || s.idle){
      const failed=s.error||s.detailError
      if(s.idle && s.choices?.length && !failed){
        const previous=el('preview-choices').contains(document.activeElement)?document.activeElement.title:null
        waiting('选择预览')
        showChoices(s.choices)
        if(previous){
          const buttons=[...el('preview-choices').querySelectorAll('button')]
          ;(buttons.find(b=>b.title===previous)||buttons[0])?.focus()
        }
        el('manage').textContent='输入端口或地址'
        el('refresh').textContent='重新查找'
        el('refresh').classList.remove('primary')
        return
      }
      if(s.idle && s.workspace && !failed && !s.plan){
        waiting('连接前端')
        if(s.suggestion && !el('entry-url').value)el('entry-url').value=s.suggestion
        el('entry').hidden=false
        el('manage').hidden=true
        el('refresh').textContent='重新查找'
        el('refresh').classList.remove('primary')
        return
      }
      const title=failed?(s.offline?'预览已断开':'暂时无法显示对比'):s.plan?'预览尚未启动':'UI Diff'
      waiting(title,failed&&!s.offline?failed:s.plan?s.workspace:'')
      el('empty-mark').hidden=el('example').hidden=!s.idle
      el('start-preview').hidden=!s.plan
      el('manage').textContent=s.idle?'输入端口或地址':'项目设置'
      el('refresh').textContent=s.idle?'重新查找':s.offline?'重连':'刷新'
      el('refresh').classList.toggle('primary',!s.plan)
      return
    }
    if(!s.ready) {
      waiting(s.demo?'正在载入示例…':'正在截图…','',false)
      return
    }
    if(!s.views?.some(v=>v.url===previewUrl))previewUrl=null
    if(!s.review || previewUrl) {
      waiting('')
      emptyStatus(s)
      if(s.views?.length) {
        const view=previewView(s)
        const data=await readParts('image',{version:s.version,id:view.id,kind:'after'})
        if(view.id!==previewView(latest)?.id)return
        if(s.scopeId!==latest.scopeId || s.version!==latest.version)return
        const image=new Image()
        image.alt=(view.path||'')+' 页面截图'
        image.src='data:image/png;base64,'+data
        el('baseline').replaceChildren(image)
        el('baseline').hidden=false
      }
      shown=s
      if(s.review)back.hidden=false
      else showBack(s)
      return
    }
    const {DATA,IMAGES}=JSON.parse(await readParts('review.data',catalog(s)))
    if(s.scopeId!==latest.scopeId || s.version!==latest.version)return
    if(!s.demo && !DATA.feed && s.time){
      for(const row of DATA.rows)row.time??=s.time
    }
    controller=new AbortController()
    const {signal}=controller
    const host=document.createElement('div')
    root.replaceChildren(host)
    el('waiting').hidden=true
    root.hidden=false
    const mounted=await window.mountReview({
      root:host,DATA,IMAGES,hostTheme,saveFile,signal,openSettings:s.demo?null:openSettings,
      onPageChange:path=>{
        if(signal.aborted)return
        reviewPath=path
        updateAddress()
      },
      loadImage:key=>readParts('review.image',{version:s.version,key}),
      scope:s.demo?'folio-live':s.sessionId||String(s.time),
      fetch:async(path,{method='GET',body}={})=>{
        if(path!=='decisions')throw Error('Unsupported review resource')
        const request={version:s.version,key:DATA.key,method}
        if(body!==undefined)request.body=body
        const reply=await rpc('review.sync',request)
        return {ok:reply.ok,status:reply.status,json:async()=>JSON.parse(reply.body)}
      }
    })
    if(signal.aborted)return
    viewer=mounted
    shown=s
    mountTools(s)
  }
  // A capture can finish while a previous catalog is still being decoded.
  async function receive(state,force=false) {
    if(!state || state.version<(latest?.version??0))return
    // Hold a same-page background capture while the user is typing.
    // A real workspace/connection change must still dismiss the old picker.
    if(!switcher.hidden && !force && latest?.scopeId===state.scopeId && latest.url===state.url && state.version>latest.version){
      if(!deferredPreview || state.version>=deferredPreview.version)deferredPreview=state
      return
    }
    if(latest && latest.scopeId!==state.scopeId)leaveScope()
    latest=state
    if(settings.open)showPages(state)
    el('apply-profile').disabled=!!state.busy
    el('pause').textContent=state.paused?'开启自动刷新':'关闭自动刷新'
    el('new-base').textContent=state.issues?.some(i=>i.repairable)?'修复基准':'更新基准'
    el('new-base').disabled=state.mode==='history'||state.offline||state.busy||!state.ready||!!state.error||!!state.issues?.some(i=>!i.repairable)
    back.disabled=state.busy || state.version!==shown?.version
    el('refresh').disabled=!!state.busy
    if(viewer)status(state)
    if(state.busy && state.ready){el('refresh').textContent='截图中…';return}
    if(!state.busy && state.ready)el('refresh').textContent=state.offline?'重连':'刷新'
    const jobs=renders
    jobs.pending={state,force}
    if(jobs.running)return
    jobs.running=true
    try {
      while(jobs===renders && jobs.pending){
        const task=jobs.pending
        jobs.pending=null
        try{
          await render(task.state,task.force)
          const s=task.state
          if(!s.busy && !failure(s) && s.unchanged && s.unchanged!==lastNotice && s.version===shown?.version && s.scopeId===latest.scopeId){
            lastNotice=s.unchanged
            if(viewer)viewer.toast('没有新变化')
            else if(!el('wait-text').textContent){
              el('wait-text').textContent='没有新变化'
              noticeTimer=setTimeout(()=>{el('wait-text').textContent=''},2000)
            }
          }
        }
        catch(e){
          if(jobs!==renders || jobs.pending)continue
          dispose()
          waiting('暂时无法显示对比',message(e))
        }
      }
    }finally{jobs.running=false}
  }
  function showPages(s){
    comparisonSettings(s)
    const box=el('sources')
    box.replaceChildren()
    box.hidden=!s?.issues?.length
    for(const issue of s?.issues||[]){
      const error=document.createElement('p')
      error.className='problem'
      error.textContent=issue.path+' '+issue.error
      box.append(error)
    }
  }
  async function findPreview(manual){
    const scope=latest?.scopeId
    const field=el('url')
    el('find').disabled=true
    el('suggestions').hidden=true
    if(manual)tell('')
    try{
      const current=await rpc('project')
      if(!settings.open || scope!==latest?.scopeId)return
      const urls=current?.urls||[]
      const active=latest?.workspace && !latest.demo && !latest.idle
      if(!current)tell('请先选择本机工作区。')
      el('record').disabled=!current
      if(active && !current?.same && field.value===latest.url)field.value=''
      if(urls.length===1 && (manual||!field.value))field.value=urls[0]
      if(manual&&!urls.length && current)tell('未找到本机预览。')
      const choices=el('suggestions')
      choices.replaceChildren()
      choices.hidden=urls.length<2
      if(urls.length>1)for(const url of urls){
        const button=document.createElement('button')
        button.type='button';button.className='textlink';button.textContent=url
        button.onclick=()=>{field.value=url;field.focus()}
        choices.append(button)
      }
    }catch(e){if(scope===latest?.scopeId)tell(message(e))}
    finally{if(scope===latest?.scopeId)el('find').disabled=false}
  }
  async function openSettings(){
    viewer?.closeDrawer()
    tell('')
    el('url').removeAttribute('aria-invalid')
    el('url').value=latest?.tracking==='site'?(new URL(latest.url).port||'80'):latest?.url||''
    const active=!latest?.demo && !latest?.idle
    el('monitor').hidden=el('demo').hidden=el('capture-options').hidden=!active
    if(active){
      const p=latest.profile
      el('desktop-width').value=p?.width??1440
      el('desktop-height').value=p?.height??900
      el('full-page').checked=!!p?.fullPage
      el('include-mobile').checked=!!p?.mobile
    }
    el('leave-example').hidden=!latest?.demo
    el('source-title').textContent=active?'项目设置':'连接项目'
    el('record').textContent=active?'切换预览':'连接项目'
    el('record').disabled=true
    el('annotated-comparisons').open=false
    showPages(latest)
    settings.showModal()
    if(!active)el('url').focus()
    await findPreview(false)
  }
  let connecting=false
  function connectingState(busy){
    connecting=busy
    switcher.setAttribute('aria-busy',String(busy))
    for(const b of switcher.querySelectorAll('button'))b.disabled=busy
    switchField.readOnly=busy
  }
  async function change(action,value='',token,field){
    if(action!=='connect')return requestChange(action,value,token)
    if(connecting)return
    const scope=latest?.scopeId
    connectingState(true)
    switchProblem()
    try{await requestChange(action,value,token,field)}
    finally{if(scope===latest?.scopeId)connectingState(false)}
  }
  async function requestChange(action,value,token,field){
    const scopeId=latest?.scopeId
    const saved=!viewer || await viewer.flush()
    if(scopeId!==latest?.scopeId)return
    if(!saved){if(settings.open)tell('请先保存本轮意见。');else viewer.toast('请先保存本轮意见。');return}
    try{
      const request={action,value}
      if(scopeId!=null)request.scopeId=scopeId
      if(token)request.token=token
      const state=await rpc('change',request)
      if(scopeId!==latest?.scopeId)return
      if(state.confirm)return offerBinding(state.confirm)
      if(state.actionError)throw Error(state.actionError)
      if(action==='auto' && state.idle && !state.error && !state.plan && !state.choices?.length && !el('entry').hidden){
        el('wait-text').textContent='未找到预览，请启动项目或输入本机地址。'
        return
      }
      if(action==='connect')closeSwitch(true)
      if(action!=='pause' && settings.open)settings.close()
      if(action==='reconnect' && state.offline && !state.busy && viewer)viewer.toast('还没找到可用的预览。')
      await receive(state,!['pause','reconnect','refresh'].includes(action) && !state.busy && state.version!==shown?.version)
    }catch(e){
      if(scopeId!==latest?.scopeId)return
      if(!switcher.hidden)switchProblem(message(e),field===switchField)
      else if(settings.open)tell(message(e))
      else if(viewer)viewer.toast(message(e))
      else {el('wait-text').textContent=message(e);el('start-preview').disabled=false}
      if(field && !token){
        field.setAttribute('aria-invalid','true')
        field.focus()
      }
    }
  }
  el('entry').onsubmit=async e=>{
    e.preventDefault()
    const button=el('entry').querySelector('button')
    if(button.disabled)return
    button.disabled=true
    el('wait-text').textContent=''
    try{await change('connect',el('entry-url').value.trim(),undefined,el('entry-url'))}finally{button.disabled=false}
  }
  bindDialog.addEventListener('keydown',e=>e.stopPropagation())
  switchField.oninput=()=>switchProblem()
  el('entry-url').oninput=()=>{
    el('entry-url').removeAttribute('aria-invalid')
    el('wait-text').textContent=''
  }
  el('url').oninput=()=>{el('url').removeAttribute('aria-invalid');tell('')}
  bindDialog.addEventListener('close',()=>{
    // A queued close event can arrive after a second submit has reopened the dialog.
    if(!binding || bindDialog.open)return
    binding=null
    if(!switcher.hidden)switchField.focus()
    else if(settings.open)el('url').focus()
    else if(!el('entry').hidden)el('entry-url').focus()
  })
  el('bind-cancel').onclick=()=>bindDialog.close()
  el('bind-confirm').onclick=()=>{
    const info=binding
    binding=null
    bindDialog.close()
    if(info)change('connect',info.url,info.token)
  }
  el('start-preview').onclick=offerLaunch
  el('launch-cancel').onclick=()=>el('launch-dialog').close()
  el('launch-confirm').onclick=()=>{el('launch-dialog').close();change('launch',launchPlan)}
  el('launch-dialog').addEventListener('keydown',e=>e.stopPropagation())
  el('find').onclick=()=>findPreview(true)
  el('leave-example').onclick=()=>change('disconnect')
  el('example').onclick=()=>change('demo')
  el('manage').onclick=openSettings
  el('cancel').onclick=()=>settings.close()
  el('connect').onsubmit=e=>{e.preventDefault();change('connect',el('url').value.trim(),undefined,el('url'))}
  el('standard-size').onclick=()=>{
    el('desktop-width').value=1440
    el('desktop-height').value=900
  }
  el('capture-options').onsubmit=e=>{
    e.preventDefault()
    change('profile',{
      width:el('desktop-width').valueAsNumber,
      height:el('desktop-height').valueAsNumber,
      fullPage:el('full-page').checked,
      mobile:el('include-mobile').checked
    })
  }
  el('compare-base').onclick=()=>change('compare','total')
  back.onclick=()=>previewUrl&&latest.review?showPage(null):change('compare','recent')
  el('pause').onclick=()=>change('pause')
  el('new-base').onclick=()=>change('base')
  el('refresh').onclick=async()=>{
    el('refresh').disabled=true
    try{await change(latest?.idle?'auto':latest?.demo?'demo':latest?.offline?'reconnect':'refresh')}
    finally{el('refresh').disabled=!!latest?.busy}
  }
  el('demo').onclick=()=>change('demo')
  el('pending').onclick=()=>receive(latest,true)
  settings.addEventListener('keydown',e=>e.stopPropagation())
  window.addEventListener('focus',()=>viewer?.refresh())
  window.orca.plugin.on('visual.state',s=>receive(s))
  // An open idle panel can pick up a dev server started after the plugin.
  let looking=false
  setInterval(async()=>{
    if(!latest || latest.demo || latest.busy || looking || !switcher.hidden || bindDialog.open || settings.open || el('launch-dialog').open || document.hidden)return
    looking=true
    try{
      const state=await rpc(latest.idle?'view':'health')
      if(state && (state.scopeId!==latest.scopeId||state.version!==latest.version||state.offline!==latest.offline||state.idle!==latest.idle||state.busy!==latest.busy||state.workspace!==latest.workspace||state.suggestion!==latest.suggestion||state.plan?.fingerprint!==latest.plan?.fingerprint||JSON.stringify(state.choices)!==JSON.stringify(latest.choices)))await receive(state)
    }
    catch{}finally{looking=false}
  },6000)
  rpc('view').then(s=>receive(s)).catch(e=>{if(!latest)waiting('插件载入失败',message(e))})
})()
