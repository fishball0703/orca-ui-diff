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
    back.hidden=true
    el('refresh').before(back)
    clearTimeout(noticeTimer)
    controller?.abort()
    controller=viewer=shown=null
    root.replaceChildren()
    document.body.classList.remove('drawer','folded','dragging')
    document.documentElement.classList.toggle('dark',hostTheme.matches)
    document.title='UI Diff'
    el('pending').hidden=true
  }
  let launchPlan
  function leaveScope(){
    // Send delayed edits to the old review by version, even when an Orca
    // workspace switch happens with a note or dialog open.
    renders={}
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
    el('wait-title').textContent=s.offline?problem:problem?'截图失败':s.newViews?.length||!s.hasBase?'基准截图':'暂无变化'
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
        el('manage').textContent='输入地址'
        el('refresh').textContent='重新查找'
        el('refresh').classList.remove('primary')
        return
      }
      const title=failed?(s.offline?'预览已断开':'暂时无法显示对比'):s.plan?'预览尚未启动':'UI Diff'
      waiting(title,failed&&!s.offline?failed:s.plan?s.workspace:'')
      el('empty-mark').hidden=el('example').hidden=!s.idle
      el('start-preview').hidden=!s.plan
      el('manage').textContent=s.idle?'输入地址':'项目设置'
      el('refresh').textContent=s.idle?'重新查找':s.offline?'重连':'刷新'
      el('refresh').classList.toggle('primary',!s.plan)
      return
    }
    if(!s.ready) {
      waiting(s.demo?'正在载入示例…':'正在截图…','',false)
      return
    }
    if(!s.review) {
      waiting('')
      emptyStatus(s)
      if(s.views?.length) {
        const data=await readParts('image',{version:s.version,id:s.views[0].id,kind:'after'})
        if(s.scopeId!==latest.scopeId || s.version!==latest.version)return
        const image=new Image()
        image.alt='桌面端截图'
        image.src='data:image/png;base64,'+data
        el('baseline').replaceChildren(image)
        el('baseline').hidden=false
      }
      shown=s
      showBack(s)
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
    el('url').value=latest?.url||''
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
  async function change(action,value=''){
    const scopeId=latest?.scopeId
    const saved=!viewer || await viewer.flush()
    if(scopeId!==latest?.scopeId)return
    if(!saved){if(settings.open)tell('请先保存本轮意见。');else viewer.toast('请先保存本轮意见。');return}
    try{
      const state=await rpc('change',scopeId==null?{action,value}:{action,value,scopeId})
      if(scopeId!==latest?.scopeId)return
      if(state.actionError)throw Error(state.actionError)
      if(action!=='pause' && settings.open)settings.close()
      if(action==='reconnect' && state.offline && !state.busy && viewer)viewer.toast('还没找到可用的预览。')
      await receive(state,!['pause','reconnect','refresh'].includes(action) && !state.busy && state.version!==shown?.version)
    }catch(e){
      if(scopeId!==latest?.scopeId)return
      if(settings.open)tell(message(e))
      else if(viewer)viewer.toast(message(e))
      else {el('wait-text').textContent=message(e);el('start-preview').disabled=false}
    }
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
  el('connect').onsubmit=e=>{e.preventDefault();change('connect',el('url').value.trim())}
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
  back.onclick=()=>change('compare','recent')
  el('pause').onclick=()=>change('pause')
  el('new-base').onclick=()=>change('base')
  el('refresh').onclick=()=>change(latest?.idle?'auto':latest?.demo?'demo':latest?.offline?'reconnect':'refresh')
  el('demo').onclick=()=>change('demo')
  el('pending').onclick=()=>receive(latest,true)
  settings.addEventListener('keydown',e=>e.stopPropagation())
  window.addEventListener('focus',()=>viewer?.refresh())
  window.orca.plugin.on('visual.state',s=>receive(s))
  // An open idle panel can pick up a dev server started after the plugin.
  let looking=false
  setInterval(async()=>{
    if(!latest || latest.demo || latest.busy || looking || settings.open || el('launch-dialog').open || document.hidden)return
    looking=true
    try{
      const state=await rpc(latest.idle?'view':'health')
      if(state && (state.scopeId!==latest.scopeId||state.version!==latest.version||state.offline!==latest.offline||state.idle!==latest.idle||state.busy!==latest.busy||state.workspace!==latest.workspace||state.plan?.fingerprint!==latest.plan?.fingerprint||JSON.stringify(state.choices)!==JSON.stringify(latest.choices)))await receive(state)
    }
    catch{}finally{looking=false}
  },6000)
  rpc('view').then(s=>receive(s)).catch(e=>{if(!latest)waiting('插件载入失败',message(e))})
})()
