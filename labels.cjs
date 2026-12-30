'use strict'

// Serialized into the preview by both browser engines. Never inspect form values,
// editable text, passwords, destinations or referenced accessibility subtrees.
function collectLabels() {
  const labels=[]
  const nodes=document.querySelectorAll('button,a[href],label,h1,h2,h3,h4,strong,[role="tab"],[role="button"],[role="heading"],input[placeholder],input[aria-label]')
  for (let i=0;i<Math.min(nodes.length,1500) && labels.length<400;i++) {
    const node=nodes[i]
    if(node.isContentEditable || node.closest('[hidden],[inert],[contenteditable],[role="textbox"]:not(input)') ||
       node.querySelector('[contenteditable],textarea,select,[role="textbox"]:not(input)'))continue
    const r=node.getBoundingClientRect()
    if (r.width<6 || r.height<6 || r.right<=0 || r.bottom<=0 || r.left>=innerWidth)continue
    if (node.checkVisibility && !node.checkVisibility({opacityProperty:true,visibilityProperty:true}))continue
    const style=getComputedStyle(node)
    if(style.visibility!=='visible' || style.opacity==='0')continue
    let label
    const info={tag:node.localName,source:'text'}
    if(node.tagName==='INPUT'){
      if(!['text','search'].includes(node.type) || /password|one-time-code|cc-/i.test(node.autocomplete))continue
      if(node.matches(':placeholder-shown')){
        label=node.placeholder
        info.source='placeholder'
      }
      if(!node.hasAttribute('placeholder'))info.noPlaceholder=true
    }else{
      label=node.innerText?.trim()
      const key=node.querySelector('kbd')?.innerText
      if(key && label?.endsWith(key))label=label.slice(0,-key.length)
    }
    // Icon buttons and fields can retain an accessible name after visible text
    // disappears. Use only the control's own short label.
    const aria=node.getAttribute('aria-label')
    if(aria?.trim() && aria.length<=24)info.aria=aria
    if(!label?.trim()){
      label=aria
      info.source='aria'
    }
    const text=label?.replace(/\s+/g,' ').trim()
    if(text && text.length<=24)labels.push([text,r.x,r.y,r.width,r.height,info])
  }
  // Geometry only, after controls so a gallery cannot displace control labels.
  // Do not read image URLs, alt text or the contents of a live region.
  const media=document.querySelectorAll('img,svg,canvas,[role="img"]')
  for(let i=0;i<Math.min(media.length,500) && labels.length<400;i++){
    const node=media[i], r=node.getBoundingClientRect()
    if(r.width<64 || r.height<48 || r.right<=0 || r.bottom<=0 || r.left>=innerWidth ||
       node.closest('[hidden],[inert],[contenteditable],[role="textbox"],button,a[href]') ||
       (node.checkVisibility && !node.checkVisibility({opacityProperty:true,visibilityProperty:true})))continue
    const style=getComputedStyle(node)
    if(style.visibility!=='visible' || style.opacity==='0')continue
    const kind=node.closest('[role="status"]')?'状态插图':node.localName==='canvas'?'画布':'图像'
    labels.push([kind,r.x,r.y,r.width,r.height,{source:'graphic'}])
  }
  return labels
}

// Bound what crosses from page scripts into local capture metadata. Use the
// actual PNG size so a full-page capture may include labels below the fold.
function shortLabel(label){
  return typeof label==='string' && label.length<=24 && !!label.trim() &&
    !/[\u0000-\u001f\u007f\u2028-\u202e\u2066-\u2069]|(?:\w+:\/\/|mailto:|data:|javascript:)/i.test(label)
}

function elements(items,width=Infinity,height=Infinity){
  if(!Array.isArray(items))return []
  const result=[]
  for(const a of items.slice(0,400)){
    if(!Array.isArray(a) || (a.length!==5 && a.length!==6))continue
    const [label,x,y,w,h,info]=a
    if(!shortLabel(label) || ![x,y,w,h].every(Number.isFinite) ||
       w<=0 || h<=0 || x+w<=0 || y+h<=0 || x>=width || y>=height)continue
    const row=[label,x,y,w,h]
    if(a.length===6){
      if(!info || typeof info!=='object' || Array.isArray(info))continue
      const {tag,source,aria,noPlaceholder}=info
      if(source==='graphic'){
        if(['状态插图','画布','图像'].includes(label))result.push([...row,{source}])
        continue
      }
      // Preserve old label-only records and never forward arbitrary DOM properties.
      if(typeof tag==='string' && /^(?:input|button|a|label|h[1-4]|strong|div|span|li)$/.test(tag) &&
         (source==='aria' || (tag==='input' ? source==='placeholder' : source==='text'))){
        const metadata={tag,source}
        if(shortLabel(aria))metadata.aria=aria
        if(tag==='input' && source==='aria' && noPlaceholder===true)metadata.noPlaceholder=true
        row.push(metadata)
      }
    }
    result.push(row)
  }
  return result
}

function matches(regions,items) {
  const rows=regions.map(()=>[])
  for(const item of items){
    const [,l,t,width,height]=item
    let match=-1, size=Infinity
    for (let i=0;i<regions.length;i++){
      const {x,y,w,h}=regions[i]
      if(w*h>=size)continue
      const dx=Math.min(l+width,x+w)-Math.max(l,x)
      const dy=Math.min(t+height,y+h)-Math.max(t,y)
      // The changed pixels may be only a glyph at one edge of a wide input.
      // Conversely a whole toolbar may move. Match either containment direction
      // and give a control only to its smallest qualifying region.
      if(dx<=0 || dy<=0 || dx*dy<Math.min(w*h,width*height)*.5)continue
      match=i
      size=w*h
    }
    if(match>=0)rows[match].push(item)
  }
  return rows
}

// Allow a button to resize with its copy. Avoid inferring a rename from two
// unrelated controls that happen to move through the same large region.
function aligned([,x,y,w,h],[,l,t,width,height]){
  return Math.abs(y-t)<=2 && Math.abs(h-height)<=3 &&
    Math.min(Math.abs(x-l),Math.abs(x+w-l-width),Math.abs(x+w/2-l-width/2))<=2
}

const graphic = a=>a[5]?.source==='graphic'
const controls = items=>items.filter(a=>!graphic(a))

function nearby(region,items){
  const {x,y,w,h}=region, cx=x+w/2, cy=y+h/2
  let best, heading
  for(const a of items){
    const [,l,t,width,height,info]=a
    if(graphic(a)){
      if(cx>=l && cx<l+width && cy>=t && cy<t+height &&
         w*h<=width*height*1.3 && (!best || width*height<best[3]*best[4]))best=a
    }else if(/^h[1-4]$/.test(info?.tag) && t+height<=y && y-t-height<=180 &&
        l<x+w+40 && l+width>x-40 && (!heading || t>heading[2]))heading=a
  }
  if(!best)return heading && heading[0].length<=18 ? heading[0]+'下方' : ''
  const [name,l,t,width,height]=best
  if(w*h>=width*height*.65)return name+' · 整体'
  const col=Math.floor((cx-l)*3/width), row=Math.floor((cy-t)*3/height)
  const part=[['左上','上方','右上'],['左侧','中央','右侧'],['左下','下方','右下']][row][col]
  return name+' · '+part
}

function titles(regions,current,previous){
  const now=elements(current), old=elements(previous)
  const next=controls(now), prior=controls(old)
  if(!regions.length || (!now.length && !old.length))return []
  const before=matches(regions,prior)
  const oldNames=new Set(prior.map(a=>a[0])), newNames=new Set(next.map(a=>a[0]))
  const hints=new Map()
  const result=matches(regions,next).map((row,i)=>{
    const names=[]
    const add=name=>{
      if(names.length<3 && !names.includes(name) && [...names,name].join('、').length<=25)names.push(name)
    }
    for(const item of row){
      const label=item[0]
      const renamed=!oldNames.has(label) && before[i].find(a=>!newNames.has(a[0]) && aligned(a,item))
      const change=renamed && renamed[0]+' → '+label
      add(change && change.length<=25 ? change : label)
    }
    if(!names.length)for(const [label] of before[i])add(label)
    if(names.length)return names.join('、')
    const hint=nearby(regions[i],now) || nearby(regions[i],old)
    if(hint){
      if(!hints.has(hint))hints.set(hint,[])
      hints.get(hint).push(i)
    }
    return hint
  })
  // Number ambiguous hints in sidebar order without changing review IDs.
  for(const [hint,ids] of hints)if(ids.length>1){
    ids.forEach((id,i)=>result[id]=hint+' '+(i+1))
  }
  return result
}

// A short name alone is not proof of visible copy. In particular an input can
// keep its accessible name when the visible placeholder has been removed.
function visible([label,,,,,info]){
  if(info.source==='text')return '显示「'+label+'」'
  if(info.source==='placeholder')return '显示占位文字「'+label+'」'
  if(info.noPlaceholder)return '未设置占位文字'
}

function contexts(regions,current,previous){
  const next=controls(elements(current)),prior=controls(elements(previous))
  const before=matches(regions,prior)
  return matches(regions,next).map((row,i)=>{
    if(row.length!==1 || !row[0][5])return null
    const item=row[0], {tag,aria}=item[5]
    const sameControl=a=>a[5]?.tag===tag && (aria ? a[5].aria===aria : a[0]===item[0])
    if(next.filter(sameControl).length!==1)return null
    const element=aria ? tag+'[aria-label='+JSON.stringify(aria)+']' : tag+'「'+item[0]+'」'
    const result={element}
    if(before[i].length!==1)return result
    const old=before[i][0]
    if(old[5]?.tag!==tag || old[5].aria!==aria)return result
    const stable=prior.filter(sameControl).length===1 && sameControl(old)
    // A rename needs a single aligned control and no evidence of a swap.
    const rename=!aria && aligned(item,old) && !prior.some(a=>a[0]===item[0]) &&
      !next.some(a=>a[0]===old[0]) && prior.filter(a=>a[0]===old[0]).length===1
    if(!stable && !rename)return result
    const from=visible(old),to=visible(item)
    if(from && to && from!==to)return {element,before:from,after:to}
    if(stable){
      const box=a=>a.slice(1,5).map(Math.round)
      const [l,t,w,h]=box(old), [x,y,width,height]=box(item)
      const moved=l!==x || t!==y, resized=w!==width || h!==height
      if(moved || resized){
        const describe=(x,y,w,h)=>[moved ? '左上角 ('+x+', '+y+')' : '',
          resized ? '尺寸 '+w+' × '+h : ''].filter(Boolean).join('，')
        return {element,before:describe(l,t,w,h),after:describe(x,y,width,height)}
      }
    }
    return result
  })
}
function describe(view,current,previous){
  // Prefer the matched control over a description of the same pixels.
  const controls=contexts(view.regions,current,previous)
  view.contexts=controls.map((item,i)=>item ? {...view.contexts?.[i],...item} : view.contexts?.[i] || null)
}
module.exports={collectLabels,elements,titles,contexts,describe}
