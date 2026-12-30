import { randomUUID } from 'node:crypto'
import { join,basename } from 'node:path'
import {saveProfile,loadProfile,normalizeProfile} from './profile.mjs'
import { example } from './example.mjs'
import { readFile } from 'node:fs/promises'
import { reviewHandlers } from './review.mjs'
import { observe,gitChanges } from './observe.mjs'
import { prepare,runViewer,trim } from './runtime.mjs'

import { openBook, selectRound, stageRound, menuRows, feedSources } from './rounds.mjs'
import {ownerFor,suggestURL,portTabs} from './discover.mjs'
import {focused,history,sitesFor,select,choices,options,matchRecord,manualSite,validListener,origin,port,portPage,ownedBy,siteOwner,bindingRoot} from './workspace.mjs'
import { compareProject, resetBase } from './live.mjs'
import { connectionInput, remember, replacement } from './connection.mjs'
import { previewPlan, startPreview } from './preview.mjs'

let dispose=()=>{}
export function deactivate(){dispose()}

const fresh=()=>({idle:true,demo:false,busy:false,paused:false,ready:false,reason:'',error:'',
  files:[],views:[],url:'',title:'UI Diff',workspace:'',choices:[],sessionId:'',review:'',issues:[],urls:[],newViews:[],newPages:[]})
const offlineError=()=>Object.assign(Error('预览已断开。'),{offline:true})
// Pin the service independently from route discovery. A manually selected
// in-project dev server can still have several pages, just not a new port.
const pinned=source=>source?.mode==='manual' || source?.mode==='bound' || !!source?.owner?.docker

export default function activate(orca){
  let model={...fresh(),version:0,scopeId:0}
  let stop=null,target=null,snapshot=null,seq=0,active=null,pending=new Set(),requested=false,loop=null
  let confirmation=null
  let contextId,selecting=false,loading=null,checking=null,launching=null,closed=false,subscription
  const launched=new Map()
  // A review can still be flushing a note as focus moves to another workspace.
  // Map the old version to its own handle until the final write finishes.
  const processes=new Map(),reviews=new Map()
  let displayed=null
  const currentContext=()=>orca.host.call('workspace.readContext',{})
  const persist=()=>remember(target,model.paused,target?.book?.head?basename(target.book.head.out):target?.last)
    .catch(e=>orca.log('无法保存预览设置 '+message(e)))
  reviewHandlers(orca, (version, forSync) => {
    if (forSync && reviews.has(version)) return reviews.get(version)
    if (!forSync && version===model.version) displayed=reviews.get(version)?.out
    return model.review ? {url:model.review,version:model.version} : null
  })
  const message=e=>String(e?.message||e||'未知错误').slice(0,260)
  function emit(patch){
    model={...model,...patch}
    orca.panels.post('visual.state',model)
    const tone=model.error||model.issues?.length?'warning':model.review?'accent':'neutral'
    orca.host.call('statusBar.update',{id:'visual-status',text:'UI Diff',tone}).catch(()=>{})
  }
  function reset(ctx){
    ++seq
    confirmation=null
    contextId=ctx?.workspaceId??null
    launching?.abort();launching=null
    active?.abort();active=null
    stop?.();stop=null
    pending.clear();requested=false;selecting=false;loop=checking=loading=null
    target?.close?.()
    target=snapshot=displayed=null
    for(const item of processes.values()){
      if(!item.timer)item.timer=setTimeout(()=>item.handle.kill(),30000).unref()
    }
    // Bound memory even when switching through many large reviews quickly.
    while(processes.size>3)processes.values().next().value.handle.kill()
    model={...fresh(),version:model.version+1,scopeId:seq,workspace:ctx?.displayName||''}
    return seq
  }
  dispose=()=>{
    closed=true
    subscription?.dispose?.()
    reset(null)
    for(const item of processes.values())item.handle.kill()
    for(const site of launched.values())site.owned.close()
    launched.clear()
  }
  function watch(){
    stop?.()
    if(model.paused||!target)return
    const id=seq
    stop=observe(target.path,paths=>{
      if(id!==seq||model.paused)return
      return enqueue(paths,'文件保存')
    },e=>{if(id===seq)emit({paused:true,error:'监听中断，点击继续重试。'+message(e)})})
  }

  async function display(id,source,selection,git,{candidate,switching=false}={}){
    const {result,mode,roundId}=selection
    const files=result.files||[]
    let review='',detailError=''
    const version=model.version+1
    let feed
    const watchChild=handle=>{
      if(id!==seq){handle.kill();return}
      const item={handle,out:result.out,roots:feed?.map(part=>part.root)||[result.out]}
      processes.set(version,item)
      handle.once('exit',()=>{
        clearTimeout(item.timer)
        processes.delete(version)
        reviews.delete(version)
      })
    }
    try{
      const book=candidate||source.book
      feed=mode==='recent' && book?.rounds.length?await feedSources(source,book):null
      if(id!==seq)return
      review=(await runViewer(result.out,result.views,source.demo,watchChild,{panelOnly:true,restored:!source.demo,feed}))||''
      if(id!==seq)return
      if(candidate){
        source.book=await candidate.commit()
        if(id!==seq)return
        await persist()
      }
    }catch(e){
      processes.get(version)?.handle.kill()
      throw e
    }
    if(id!==seq)return
    if(review)reviews.set(version,{url:review,version,out:result.out})
    // The latest review may predate newly discovered, unchanged pages.
    snapshot=source.tracking==='site' && mode==='recent'?source.book.head:result
    while(processes.size>3){
      const victim=[...processes.values()].find(i=>i.out!==displayed && i.out!==result.out) || processes.values().next().value
      victim.handle.kill()
    }
    const views=snapshot.views.map(({labels,elements,contexts,...v})=>({...v,count:v.regions.length,regions:v.regions.slice(0,48)}))
    const rounds=source.book?await menuRows(source.book):[]
    if(id!==seq)return
    const scope=roundId || basename(result.out)
    emit({sessionId:scope+(result.incremental?'-recent':''),mode,rounds,roundId,unchanged:0,
      offline:switching && model.offline,plan:switching?model.plan:null,managed:!!source.owned,
      url:source.demo?'':source.url,ready:true,busy:false,version,title:source.demo?'Folio 套餐页':result.title||source.name,
      views,profile:source.profile,newViews:result.newViews||[],files,git,review,detailError,time:result.time??null,
      error:switching?model.error:'',hasBase:views.some(v=>v.comparable),
      urls:snapshot.urls||[],checked:snapshot.checked||[],newPages:snapshot.newPages||[],
      issues:switching?model.issues:[...(snapshot.issues||[]),...(snapshot.missed||[])]})
    if(candidate || source.demo)trim([result.out,...[...processes.values()].flatMap(p=>p.roots)]).catch(()=>{})
  }

  async function restore(id,source){
    if(source.demo)return false
    source.book=await openBook(source)
    const head=source.book.head
    if(!head || id!==seq)return false
    source.dirty=new Set(head.views.filter(v=>v.changed||v.repairable).map(v=>v.url))
    const selection=await selectRound(source,source.book,'recent')
      .catch(()=>selectRound(source,source.book,'total'))
    if(id!==seq)return false
    if(model.paused && !source.disconnected)await persist()
    if(id!==seq)return false
    try{await display(id,source,selection,[])}
    catch(e){
      if(id!==seq)return false
      if(selection.mode==='total')throw e
      await display(id,source,await selectRound(source,source.book,'total'),[])
    }
    return id===seq
  }
  async function choose(id,source,value){
    if(model.busy||selecting||!source.book?.head)return model
    if(!['total','recent'].includes(value) && !model.rounds.some(row=>row.id===value))
      throw Error('找不到这轮对比。')
    selecting=true
    try{
      const selected=await selectRound(source,source.book,value)
      if(id!==seq)return model
      if(model.mode!==selected.mode || model.roundId!==selected.roundId)
        await display(id,source,selected,model.git,{switching:true})
      return model
    }finally{
      if(id===seq){
        selecting=false
        if(requested)void enqueue([],source.reason)
      }
    }
  }
  const seedPages=(url,sites)=>[...new Set([url,...sites.map(s=>s.url).filter(u=>origin(u)===origin(url))])]
  function retarget(source,site,sites){
    source.url=replacement(source.url,[site.url])
    source.owner=siteOwner(site)
    source.seeds=seedPages(source.url,sites)
    source.dirty=null
    source.disconnected=false
    if(source===target)emit({url:source.url,busy:true,offline:false,plan:null,error:'',managed:!!source.owned})
  }
  async function online(source){
    if(await validListener(source))return true
    if(source!==target || source.demo || pinned(source) || source.owned?.kind==='static')return false
    const sites=await sitesFor(source.workspace,launched)
    if(source!==target)return false
    const next=sites.find(s=>matchRecord(s,sites,[{...source,app:source.path}]))
    if(!next)return false
    retarget(source,next,sites)
    return validListener(source)
  }
  async function verify(source){
    if(source!==target || !await validListener(source))throw offlineError()
    if(source!==target)return
    const ctx=await currentContext()
    if(source!==target || ctx?.workspaceId!==source.workspaceId){
      if(source===target)void follow(ctx)
      throw offlineError()
    }
  }
  async function offline(source,note=''){
    if(source!==target)return
    const plan=pinned(source)?null:await planFor(source.workspace)
    if(source!==target)return
    source.disconnected=true
    emit({busy:false,offline:true,plan,managed:false,error:note||'预览已断开，等待重新连接。'})
  }
  async function pump(id){
    while(id===seq && requested){
      const files=[...pending].slice(0,80);pending.clear();requested=false
      const source=target,ctrl=new AbortController()
      active=ctrl
      emit({busy:true,error:'',unchanged:0,reason:source.reason})
      try{
        const rebase=source.rebase
        source.rebase=false
        if(!source.demo){
          if(!await online(source))throw offlineError()
          if(id!==seq)return
          await verify(source)
          if(id!==seq)return
        }
        if(source.tracking==='site'){
          const tabs=await portTabs(source.workspace,source.url)
          if(id!==seq)return
          source.seeds=[...new Set([source.url,...tabs])]
        }
        const result=await compareProject(source,files,ctrl.signal)
        if(id!==seq)return
        if(source.edit){
          await source.edit()
          source.edit=null
          continue
        }
        const git=source.demo?[]:await gitChanges(source.path)
        if(id!==seq)return
        Object.assign(result,{time:Date.now(),files})
        if(source.demo){
          await display(id,source,{result},git)
          continue
        }
        if(rebase){
          if(result.missed?.length||result.issues.some(i=>!i.repairable))throw Error('部分页面截图失败，基准未更新。')
          await resetBase(source,result,ctrl.signal)
          if(id!==seq)return
        }
        const candidate=await stageRound(source,source.book,result,ctrl.signal,{rebase})
        if(id!==seq)return
        if(candidate?.failed){
          // Retain the previous review, including its version and pending edits.
          source.dirty=new Set(result.urls)
          const {issues,urls,checked}=candidate
          emit({busy:false,issues,urls,checked,unchanged:0})
          continue
        }
        if(!candidate){
          await persist()
          if(id!==seq)return
          // A settings change may return to a previously saved viewport.
          if(!snapshot){
            const selected=await selectRound(source,source.book,'recent')
            if(id===seq)await display(id,source,selected,git)
          }else emit({busy:false,ready:true,offline:false,error:'',issues:[],files,git,url:source.url,
            unchanged:source.reason==='手动刷新'?Date.now():0})
          continue
        }
        const selected=await selectRound(source,candidate,candidate.mode)
        if(id===seq)await display(id,source,selected,git,{candidate})
      }catch(e){
        if(id!==seq)return
        if(e.offline || (!source.demo && !await validListener(source)))await offline(source)
        else if(id===seq)emit({busy:false,offline:false,error:message(e)})
      }finally{if(id===seq)active=null}
    }
  }
  function enqueue(paths,reason){
    if(!target)return Promise.resolve()
    target.reason=reason
    for(const p of paths)if(pending.size<80)pending.add(p)
    requested=true
    if(selecting)return Promise.resolve()
    if(!loop){
      const id=seq
      loop=pump(id).finally(()=>{if(id===seq)loop=null})
    }
    return loop
  }
  const referencePage=source=>source.baseOrigin+(source.tracking==='site'?'/':new URL(source.url).pathname+new URL(source.url).hash)
  async function start(id,source){
    await prepare()
    if(id!==seq)return model
    if(source.demo)source=await example()
    source.baseOrigin ||= origin(source.url)
    source.profile=source.demo?normalizeProfile():await loadProfile(source.storageRoot||source.path,referencePage(source))
    if(id!==seq){source.close?.();return model}
    target=source
    if(!source.demo)source.verify=()=>verify(source)
    emit({idle:false,managed:!!source.owned,offline:false,plan:null,profile:source.profile,tracking:source.tracking||'',singlePage:!!source.singlePage,choices:[],demo:!!source.demo,ready:false,
      paused:!!source.paused,error:'',title:source.demo?'Folio 套餐页':source.name,url:source.demo?'':source.url,workspace:source.name||'',busy:true})
    const restored=await restore(id,source)
    if(id!==seq)return model
    watch()
    if(source.disconnected)await offline(source)
    else if(!restored || !model.paused || source.refreshBinding)void enqueue([],source.demo?'示例对比':'检查页面')
    return model
  }
  const planFor=async w=>{
    const p=w && await previewPlan(w.path).catch(()=>null)
    return p?{kind:p.kind,command:p.command,description:p.description||'',fingerprint:p.fingerprint,workspace:w.id}:null
  }
  function connect(id,w,site,sites,saved,{manual=false,owned,tracking,refreshBinding=false}={}){
    const owner=siteOwner(site)
    const prior=matchRecord(site,sites,manual?saved.filter(r=>port(r.url)===port(site.url)):saved)
    tracking??=prior?.tracking||''
    const bound=!!owner.docker || !!site.external || prior?.mode==='bound'
    const singlePage=tracking?tracking==='page':bound
    const url=manual || (site.active && prior?.mode!=='manual')?site.url:replacement(prior?.url,[site.url])
    const current=launched.get(w.path)
    if(!owned && current && ownedBy(current.owner,site))owned=current.owned
    const mode=site.static?'static':site.external||prior?.mode==='bound'?'bound':
      manual||prior?.mode==='manual'?'manual':owned?.kind||'detected'
    const source={...w,workspace:w,workspacePath:w.path,path:site.root,owner,singlePage,tracking,refreshBinding,
      url,seeds:singlePage?[url]:seedPages(url,sites),
      storageRoot:bound?bindingRoot(w.path,site.root,owner):prior?.storageRoot,baseOrigin:prior?.baseOrigin||origin(url),
      split:!!prior?.split || options(sites).filter(s=>s.root===site.root).length>1,
      mode,owned,paused:prior?.paused??true,explicitPage:site.static && (manual||prior?.explicitPage),
      last:prior && (prior.tracking||"")===tracking && replacement(prior.url,[url])===url?prior.last:null}
    if(owned?.kind==='static')source.close=()=>{source.closed=true;owned.close()}
    return start(id,source)
  }
  async function launch(id,w,value,automatic=false){
    if(!w || value?.workspace!==w.id)throw Error('工作区已切换，请重试。')
    const plan=await previewPlan(w.path)
    if(!plan || plan.fingerprint!==value.fingerprint || (automatic && plan.kind!=='static'))
      throw Error('项目启动命令已修改，请重新查找预览并确认。')
    if(id!==seq || launching)return model
    const ctrl=new AbortController()
    launching=ctrl
    emit({busy:true,error:'',reason:'启动预览',workspace:w.name,plan:value})
    const transition=async()=>{
      let owned
      try{
        const saved=await history(w)
        if(id!==seq)return
        const service=await startPreview(w.path,plan,{signal:ctrl.signal,onExit:e=>{
          if(owned && launched.get(w.path)?.owned===owned)launched.delete(w.path)
          if(owned && target?.owned===owned){
            target.owned=null
            void offline(target,message(e))
          }
        }})
        owned={...service,kind:plan.kind}
        if(id!==seq || ctrl.signal.aborted){owned.close();return}
        const owner=plan.kind==='static'?{pid:String(process.pid),root:w.path}:await ownerFor(service.url)
        if(!owner)throw offlineError()
        if(id!==seq){owned.close();return}
        const site={url:service.url,root:w.path,pid:owner.pid,owner,static:plan.kind==='static'}
        if(plan.kind==='script')launched.set(w.path,{path:w.path,url:service.url,owned,owner})
        launching=null
        if(target && !target.demo && !target.singlePage && target.path===w.path && target.mode===plan.kind){
          target.close?.()
          Object.assign(target,{owned,close:plan.kind==='static'?owned.close:null,mode:plan.kind})
          retarget(target,site,[site])
          target.owner=owner
          void enqueue([],'启动预览')
        }else await connect(id,w,site,[site],saved,{owned})
      }catch(e){
        owned?.close()
        if(id===seq)emit({busy:false,error:message(e),offline:!!target,plan:value})
      }finally{if(launching===ctrl)launching=null}
    }
    void transition()
    return model
  }
  async function locate(id,ctx){
    const w=await focused(orca,ctx)
    if(id!==seq)return model
    const [sites,saved,plan]=w?await Promise.all([sitesFor(w,launched),history(w),planFor(w)]):[[],[],null]
    if(id!==seq)return model
    const prior=saved[0]
    // An explicit binding is not a candidate for port migration.
    // Keep its last valid frames offline until the same owner returns or
    // the user confirms the new one, even if another project tab is active.
    if(pinned(prior)){
      const owner=await ownerFor(prior.url)
      if(id!==seq)return model
      if(ownedBy(prior.owner,owner)){
        const site={url:prior.url,root:prior.app,pid:owner.pid,owner,external:prior.mode==='bound'}
        return connect(id,w,site,[site,...sites],saved,{manual:true})
      }
      return start(id,{...w,...prior,workspace:w,path:prior.app,workspacePath:w.path,
        singlePage:prior.tracking?prior.tracking==='page':prior.mode==='bound'||!!prior.owner?.docker,disconnected:true,seeds:[prior.url]})
    }
    const picked=select(sites,saved)
    if(picked)return connect(id,w,picked,sites,saved)
    if(id!==seq)return model
    const suggestion=w && !sites.length && !prior ? await suggestURL(w) : ''
    if(id!==seq)return model
    if(!suggestion && !sites.length && plan?.kind==='static' && (!prior||prior.mode==='static') && !model.error)
      return launch(id,w,plan,true)
    if(!sites.length && prior && prior.mode!=='static'){
      return start(id,{...w,...prior,workspace:w,path:prior.app,workspacePath:w.path,disconnected:true,seeds:[prior.url]})
    }
    const list=w?choices(w,sites):[]
    const effectivePlan=list.length||suggestion?null:plan
    if(model.busy || !model.idle || model.suggestion!==suggestion || model.workspace!==(w?.name||'') || model.plan?.fingerprint!==effectivePlan?.fingerprint ||
      JSON.stringify(model.choices)!==JSON.stringify(list) || model.error){
      emit({idle:true,ready:false,busy:false,workspace:w?.name||'',suggestion,plan:effectivePlan,choices:list,error:''})
    }
    return model
  }
  function follow(ctx,probe=false){
    if(closed || (contextId===undefined && !ctx?.workspaceId))return model
    const changed=contextId!==(ctx?.workspaceId??null)
    if(changed){
      reset(ctx)
      emit({busy:!!ctx?.workspaceId,idle:!ctx?.workspaceId})
    }else if(loading)return loading
    else if(!probe || target || model.busy)return model
    if(!ctx?.workspaceId)return model
    const id=seq
    loading=locate(id,ctx).catch(e=>{
      if(id===seq)emit({idle:true,ready:false,busy:false,error:message(e)})
      return model
    }).finally(()=>{if(id===seq)loading=null})
    return loading
  }
  async function health(){
    const source=target
    if(!source||source.demo||launching||model.busy||selecting)return model
    const ok=await online(source)
    if(source!==target || loop)return model
    if(!ok){
      if(!model.offline)await offline(source)
      return model
    }
    if(model.offline || model.busy && !loop){
      source.disconnected=false
      emit({offline:false,plan:null,error:'',url:source.url})
      void enqueue([],'预览已恢复')
    }
    return model
  }
  async function align(probe=false){
    const id=seq
    const ctx=await currentContext()
    return id===seq?follow(ctx,probe):model
  }
  orca.panels.handle('health',async()=>{
    const id=seq
    await align()
    if(id!==seq)return model
    checking ||= health().finally(()=>{if(id===seq)checking=null})
    return checking
  })
  orca.panels.handle('view',()=>align(true))
  orca.panels.handle('project',async()=>{
    const id=seq
    const ctx=await currentContext()
    const w=await focused(orca,ctx)
    if(!w || id!==seq)return null
    const same=target?.workspacePath===w.path
    const urls=(await sitesFor(w,launched)).map(s=>s.url)
    if(same && !model.offline && !urls.includes(target.url) && await validListener(target))urls.unshift(target.url)
    return id===seq?{name:w.name,path:w.path,urls,same}:null
  })
  orca.panels.handle('change',async({action,value,scopeId,token})=>{
    try{
      if(scopeId!=null && scopeId!==seq)return model
      const retry=(action==='reconnect' || action==='refresh') && pinned(target) && model.offline
      const input=action==='connect'?connectionInput(value):retry?{url:target.url}:null
      const id=seq
      const ctx=await currentContext()
      if(id!==seq)return model
      if(contextId!==undefined && (ctx?.workspaceId??null)!==contextId)return follow(ctx)
      if(action==='disconnect'){
        reset(ctx)
        emit({busy:false})
        return follow(ctx,true)
      }
      if(action==='demo')return await start(reset(ctx),{demo:true})
      if(action==='reconnect' && !input)return await health()
      if(action==='auto')return follow(ctx,true)
      if(action==='launch'){
        if(model.busy)return model
        const w=await focused(orca,ctx)
        if(id!==seq)return model
        if(!w || w.id!==value?.workspace)throw Error('工作区已切换，请重试。')
        const sites=await sitesFor(w,launched)
        if(id!==seq)return model
        if(sites.length){
          if(target)return health()
          return follow(ctx,true)
        }
        return await launch(id,w,value)
      }
      if(input){
        const w=await focused(orca,ctx)
        if(!w)throw Error('找不到当前本机工作区。请在本机项目的标签页中重试。')
        if(id!==seq)return model
        const [sites,saved]=await Promise.all([sitesFor(w,launched),history(w)])
        if(id!==seq)return model
        const tracking=token?confirmation?.tracking:retry?target.tracking:input.bare?'site':'page'
        let manual=input.bare?await portPage(w,input.url,sites):input.url
        if(id!==seq)return model
        // Our own static server verifies its Host header and gets a new port
        // on each launch. Reuse its handle and remember only the chosen path.
        const localStatic=target?.owned?.kind==='static' && target.workspacePath===w.path &&
          port(target.url)===port(manual) && new URL(manual).hostname!=='[::1]'
        if(localStatic)manual=replacement(manual,[target.url])
        if(!token && target?.workspacePath===w.path && target.url===manual && target.tracking===tracking && await validListener(target)){
          if(id!==seq)return model
          if(!pinned(target) && target.mode!=='static'){
            target.mode='manual'
            if(model.ready)await persist()
          }
          if(id===seq)void enqueue([],'手动刷新')
          return model
        }
        const known=localStatic?{root:w.path,pid:String(process.pid),static:true}:sites.find(s=>origin(s.url)===origin(manual))
        const site=known?{...known,url:manual}:await manualSite(w,manual)
        if(id!==seq)return model
        const owner=siteOwner(site)
        const prior=saved.find(r=>pinned(r) && port(r.url)===port(manual))
        const changed=!!prior && !ownedBy(prior.owner,owner)
        const approved=confirmation && confirmation.token===token && confirmation.url===manual &&
          confirmation.scope===seq && confirmation.workspace===w.path && ownedBy(confirmation.owner,owner)
        if(token && !approved)throw Error('预览已变更，请重新连接。')
        if(!approved && (changed || site.external && !(prior?.url===manual && (tracking!=='site'||prior.tracking==='site') && ownedBy(prior.owner,owner)))){
          confirmation={tracking,token:randomUUID(),url:manual,scope:seq,workspace:w.path,owner}
          return {confirm:{tracking:tracking||'',token:confirmation.token,workspace:w.name,url:manual,service:owner.docker?.service??null,changed}}
        }
        const current=await currentContext()
        if(id!==seq || current?.workspaceId!==w.workspaceId)return model
        const owned=localStatic?target.owned:null
        if(owned)target.close=null
        const next=reset(ctx)
        emit({busy:true,idle:false})
        return await connect(next,w,site,sites,saved,{manual:true,tracking,refreshBinding:changed||tracking!==prior?.tracking,owned})
      }
      if(!target)return follow(ctx,true)
      if(selecting && action!=='refresh')return model
      if(action==='compare')return await choose(id,target,value)
      if(action==='profile'){
        if(model.offline)throw Error('请先重新连接预览。')
        if(model.busy || target.demo)throw Error('请在项目截图完成后调整设置。')
        const source=target
        const profile=await saveProfile(source.storageRoot||source.path,referencePage(source),value)
        if(source!==target)return model
        source.profile=profile
        source.book=await openBook(source)
        if(source!==target)return model
        source.dirty=new Set(source.book.head?.views.filter(v=>v.changed).map(v=>v.url))
        source.rebase=false
        snapshot=null
        emit({profile,ready:false,views:[],review:'',issues:[],newViews:[],newPages:[],busy:true})
        void enqueue([],'更新截图设置')
      }else if(action==='pause'){
        if(model.paused){emit({paused:false,error:''});watch();void enqueue([],'继续监听')}
        else {stop?.();stop=null;emit({paused:true})}
        await persist()
      }else if(action==='refresh'){void enqueue([],'手动刷新')}
      else if(action==='base' && snapshot && !model.busy){
        if(model.mode==='history')throw Error('请先返回本次变更或累计变更。')
        if(model.offline||model.error||model.issues?.some(i=>!i.repairable))throw Error('请先重新截图，确认所有页面都能打开。')
        target.rebase=true
        void enqueue([],'更新基准')
      }
      return model
    }catch(e){
      if(!target && !loading && !launching && model.busy)emit({idle:true,busy:false,error:message(e)})
      return {actionError:message(e)}
    }
  })
  orca.panels.handle('image',async({version,id,kind,offset=0})=>{
    if(!snapshot || version!==model.version || !snapshot.views.some(v=>v.id===id) || !['before','after','diff'].includes(kind) || !Number.isSafeInteger(offset) || offset<0) return null
    const view=snapshot.views.find(v=>v.id===id)
    const suffix=kind==='diff'?'-diff':kind==='before' && view.changed?'-base':''
    const bytes=await readFile(join(snapshot.out,id+suffix+'.png'))
    const chunk=bytes.subarray(offset,offset+390000)
    return {part:chunk.toString('base64'),more:bytes.length>offset+chunk.length,next:offset+chunk.length}
  })
  subscription=orca.events?.on('workspace.changed',({context})=>follow(context))
  orca.log('UI Diff 已就绪。')
}
