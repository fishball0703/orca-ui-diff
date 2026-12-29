// Run by macOS JavaScript for Automation. No scripting of other applications.
// The only connection allowed by WebKit's resource filter is a short-lived,
// authenticated, read-only loopback relay. No Safari profile or cookies.
ObjC.import('AppKit')
ObjC.import('Foundation')
ObjC.import('WebKit')

function wait(test){
  const end=Date.now()+6200
  while(!test()){
    if(Date.now()>end)throw Error('本地预览超时')
    $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.015))
  }
}

function snapshot(cfg){
  $.NSApplication.sharedApplication
  const c=$.WKWebViewConfiguration.alloc.init
  c.websiteDataStore=$.WKWebsiteDataStore.nonPersistentDataStore
  const rules=[
    {trigger:{'url-filter':'.*'},action:{type:'block'}},
    {trigger:{'url-filter':'^http://127\\.0\\.0\\.1:'+cfg.port+'/'},action:{type:'ignore-previous-rules'}},
    {trigger:{'url-filter':'^data:'},action:{type:'ignore-previous-rules'}},
  ]
  const store=$.WKContentRuleListStore.storeWithURL($.NSURL.fileURLWithPath($.NSTemporaryDirectory()))
  let initialized=false,failed=''
  store.compileContentRuleListForIdentifierEncodedContentRuleListCompletionHandler($(cfg.agent),$(JSON.stringify(rules)),function(list,error){
    try{ c.userContentController.addContentRuleList(list) }catch(e){ failed=String(e) }
    initialized=true
  })
  wait(()=>initialized)
  if(failed)throw Error(failed)

  if(!cfg.demo){
    const script=$.WKUserScript.alloc.initWithSourceInjectionTimeForMainFrameOnly(
      $(cfg.initScript),$.WKUserScriptInjectionTimeAtDocumentStart,true)
    c.userContentController.addUserScript(script)
  }
  const w=$.WKWebView.alloc.initWithFrameConfiguration($.NSMakeRect(0,0,cfg.width,cfg.height),c)
  w.customUserAgent=$(cfg.agent)
  w.appearance=$.NSAppearance.appearanceNamed($.NSAppearanceNameAqua)
  w.loadRequest($.NSURLRequest.requestWithURL($.NSURL.URLWithString($(cfg.url))))
  wait(()=>!w.loading)
  const settle=Date.now()+350
  wait(()=>Date.now()>=settle)

  let json=null
  const measure="(function(){ for(const a of document.getAnimations()){try{Number.isFinite(a.effect.getComputedTiming().endTime)?a.finish():a.cancel()}catch{}}const r=document.querySelector('main')?.getBoundingClientRect(); return JSON.stringify({title:document.title.slice(0,140),doc:Math.max(innerHeight,document.documentElement.scrollHeight,document.body?.scrollHeight||0),rect:r&&[r.x,r.y,r.width,r.height]})})()"
  w.evaluateJavaScriptCompletionHandler($(measure),function(value,error){
    json=ObjC.unwrap(value)||'{}'
  })
  wait(()=>json!==null)
  const info=JSON.parse(json)
  if(!Number.isInteger(info.doc))throw Error('本地预览加载失败。')
  const box=cfg.demo?info.rect.map(Math.round):[0,0,cfg.width,cfg.fullPage?info.doc:cfg.height]
  if(!box || !box.every(Number.isFinite) || box[2]>cfg.width || box[3]>cfg.limit || box[2]<=0 || box[3]<=0)
    throw Error('整页高度超过 '+cfg.limit+' px，请切换到首屏截图。')
  if(box[3]>cfg.height)w.setFrameSize($.NSMakeSize(cfg.width,box[3]))
  const s=$.WKSnapshotConfiguration.alloc.init
  s.rect=$.NSMakeRect(box[0],box[1],box[2],box[3])
  s.snapshotWidth=$(box[2]/Number($.NSScreen.mainScreen.backingScaleFactor||1))
  let done=false
  w.takeSnapshotWithConfigurationCompletionHandler(s,function(img,error){
    try{
      if(ObjC.unwrap(error))throw Error('WebKit 截图失败')
      const width=box[2], height=box[3]
      let bmp=$.NSBitmapImageRep.imageRepWithData(img.TIFFRepresentation)
      if(bmp.pixelsWide!==width||bmp.pixelsHigh!==height){
        const scaled=$.NSBitmapImageRep.alloc.initWithBitmapDataPlanesPixelsWidePixelsHighBitsPerSampleSamplesPerPixelHasAlphaIsPlanarColorSpaceNameBytesPerRowBitsPerPixel($(),width,height,8,4,true,false,$.NSDeviceRGBColorSpace,0,0)
        const gc=$.NSGraphicsContext.graphicsContextWithBitmapImageRep(scaled)
        $.NSGraphicsContext.saveGraphicsState
        $.NSGraphicsContext.setCurrentContext(gc)
        img.drawInRectFromRectOperationFraction($.NSMakeRect(0,0,width,height),$.NSMakeRect(0,0,img.size.width,img.size.height),$.NSCompositingOperationCopy,1)
        $.NSGraphicsContext.restoreGraphicsState
        bmp=scaled
      }
      const png=bmp.representationUsingTypeProperties($.NSBitmapImageFileTypePNG,$({}))
      if(!png.writeToFileAtomically($(cfg.output),true))throw Error('写入截图失败')
    }catch(e){ failed=String(e) }
    done=true
  })
  wait(()=>done)
  if(failed)throw Error(failed)
  let labels=null
  w.evaluateJavaScriptCompletionHandler($('JSON.stringify('+cfg.labelScript+')'),function(value,error){
    try { labels=JSON.parse(ObjC.unwrap(value)) || [] } catch(e) { labels=[] }
  })
  wait(()=>labels!==null)
  return {title:info.title,labels}
}
function run(argv){
  try{return JSON.stringify(snapshot(JSON.parse(argv[0])))}
  catch(e){ return JSON.stringify({error:String(e.message)}) }
}
