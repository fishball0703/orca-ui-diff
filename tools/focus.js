// Coordinates are in original screenshot pixels. Use one shared transform for
// both sides, so neither the comparison mode nor a resize can skew the pair.
let autoFocus = false
function focusedRegion(){
  return current()?.regions?.[0]
}
function resetFocus(){
  autoFocus=!!focusedRegion()
  $('change-focus').hidden=!autoFocus
  $('compare').classList.toggle('desktop-pair',autoFocus && current().device==='desktop')
}
function refocus(){
  if(!focusedRegion())return
  autoFocus=true
  fitWidth=false
  zoom=0
  placeImages()
}
function wireFocus(){
  $('focus-change').onclick=refocus
  $('focus-full').onclick=()=>magnify(0)
}
function positionFocus(width,height,sw,sh,fit){
  const r=focusedRegion()
  if(!r || !autoFocus)return
  // Leave context around the change. The smaller padding at narrow widths
  // keeps the changed control legible. Don't over-enlarge small icons.
  const spareX=Math.min(72,Math.max(24,r.w*0.16))
  const spareY=Math.min(64,Math.max(24,r.h*0.25))
  const maxZoom=Math.max(r.w,r.h)<100?2:1.6
  // Include the adjacent control on narrow screens where a move can look like an insertion.
  const span=Math.max(r.w+2*spareX,Math.min(448,r.w*2.5,width*1.25))
  zoom=clamp(Math.min(width/span,height/(r.h+2*spareY)),fit,maxZoom)
  point=[(r.x+r.w/2)/sw,(r.y+r.h/2)/sh]
}
function syncFocusControls(){
  const control=$('views').querySelector('[data-view="split"]')
  const stacked=getComputedStyle($('compare')).getPropertyValue('--stacked').trim()==='1'
  const name=stacked?'Stacked':'Side by side'
  if(control.getAttribute('aria-label')!==name){
    control.setAttribute('aria-label',name)
    control.title=name+' ('+control.getAttribute('aria-keyshortcuts')+')'
    control.querySelector('span').textContent=name
    control.classList.toggle('stacked',stacked)
  }
  const region=focusedRegion()
  if(!region)return
  press($('focus-change'),autoFocus)
  press($('focus-full'),!autoFocus && !zoom)
}
