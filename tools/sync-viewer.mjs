// Prepare the local ui-diff UI for Orca's isolated HTML panel.
// No runtime evaluation of HTML/JS from the worker. Only the catalog travels over RPC.
import { readFile, writeFile, copyFile, mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const source = fileURLToPath(new URL('./upstream/', import.meta.url))
const dest = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL('../panel',import.meta.url))
await mkdir(dest,{recursive:true})
const read = name=>readFile(join(source,name),'utf8')
const escape = s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
// Generate the same focus-aware build for the external viewer and the panel.
// Never write to the installed skill or modify its behavior for other projects.
const local = name=>readFile(new URL(name,import.meta.url),'utf8')
const web = resolve(dest,'../viewer')
await mkdir(web,{recursive:true})
const splice=(src,from,to)=>{
  if(!src.includes(from))throw Error('Check upstream ui-diff source: '+from)
  return src.replace(from,to)
}
const heading='<p id="caption"></p>'
// Both views use a plain heading, without the upstream logo or outbound link.
const upstream=await read('review.html')
const brand=upstream.match(/<div class="brand">\s*<a class="brand-mark"[^>]*>J<\/a>\s*<h1>UI review<\/h1>\s*<\/div>/)
if(!brand)throw Error('Check upstream ui-diff sidebar header')
const page=splice(upstream.replace(brand[0],'<h1>UI Diff</h1>'),heading,heading+'\n'+await local('focus.html'))
const css=(await read('review.css'))
  .replace('.brand,\n','')
  .replace(/\.brand-mark(?::hover)? \{[^}]*\}\n/g,'')
  +'\n'+await local('focus.css')+'\n'+await local('feed.css')+'\n'+await local('modes.css')
let compare=(await local('archive.js'))+'\n'+(await local('focus.js'))+'\n'+(await local('modes.js'))+'\n'+await read('compare.js')
for(const [from,to] of [
  ['src="data:image/png;base64,${img[2]}"', '${img[2] ? \'src="data:image/png;base64,\' + img[2] + \'"\' : \'data-archive="\' + key + \'"\'}'],
  ['  placeImages();\n}\nfunction slide', '  showArchived(canvas);\n  placeImages();\n}\nfunction slide'],
  ['if (!view || changed) view = fitMode();', 'if (changed) resetFocus();\n  if (!view || changed) view = fitMode();'],
  ['if (fitWidth) zoom =', 'positionFocus(width,height,sw,sh,fit);\n  if (fitWidth) zoom ='],
  ['if (view === "wipe") slide(wipe);', 'syncFocusControls();\n  if (view === "wipe") slide(wipe);'],
  ['function toggleWidth() {','function toggleWidth() {\n  autoFocus=false;'],
  ['function magnify(value, x = 0, y = 0) {','function magnify(value, x = 0, y = 0) {\n  autoFocus=false;'],
  // A trackpad scroll in the drawer or reader must not pan an auto-focused pair.
  ['if (!metric || !zoom || e.ctrlKey', 'if (autoFocus || !metric || !zoom || e.ctrlKey'],
  ['function pan(x, y) {','function pan(x, y) {\n  autoFocus=false;'],
  ['$("minus").onclick =','wireFocus();\n  wireModes();\n  $("minus").onclick ='],
  ['  prefs[mobile.matches ? "mobileView" : "desktopView"] = next;\n  savePrefs();','  rememberModes(next);'],
  ['    view = "flip";','    rememberModes("flip");\n    view = "flip";'],
  ['const preference = prefs[', 'if (preferredMode) return preferredMode;\n  if (current()?.regions?.length && current().device==="desktop" && !prefs[mobile.matches ? "mobileView" : "desktopView"]) return "split";\n  const preference = prefs[']
]) compare=splice(compare,from,to)
let queue=(await local('region-titles.js'))+'\n'+(await local('capture-time.js'))+'\n'+await read('queue.js')
for(const [from,to] of [
  ['data-row="${id}"', 'data-row="${id}" data-fresh="${r.fresh === true}"'],
  ['html(id + " " + r.title', 'html((r.fresh ? "最新变更，" : "") + id + " " + r.title'],
  ['const state = tag + "-" + selected + "-" + filled(id);',
   'const stamp = captureTime(r.time);\n    const state = tag + "-" + selected + "-" + filled(id) + "-" + stamp.label;'],
  ['r.title + ", " + decisions[tag][0]', 'r.title + stamp.description + ", " + decisions[tag][0]'],
  ['title="${html(r.title)}"', 'title="${html(r.title + stamp.description)}"'],
  ['${tag !== "open" ? " · " + decisions[tag][0] : ""}', '${tag !== "open" ? \`<span class="choice-label">· ${decisions[tag][0]}</span>\` : ""}'],
  ['${filled(id) ? ICON.MessageSquareText : ""}</span>', '${filled(id) ? ICON.MessageSquareText : ""}${stamp.markup}</span>'],
  ['      fitWidth,','      fitWidth, autoFocus,'],
  ['    view = state.view;', '    view = preferredMode || state.view;\n    autoFocus=!!state.autoFocus;'],
  ['  selectRow(id, focus);\n}', '  if (id === active && preserve) refocus();\n  selectRow(id, focus);\n}'],
  ['  $("caption").textContent = r.caption;', '  $("caption").textContent = r.caption;\n  show($("kind"), !r.device);'],
  ['<span>${r.priority === "p0" ? "Fixes" : "Polish"}</span>', '${r.device ? "" : "<span>" + (r.priority === "p0" ? "Fixes" : "Polish") + "</span>"}']
]) queue=splice(queue,from,to)
// The Node catalog builder and the optional loopback transport are maintained in viewer.
let actions=splice(await read('actions.js'),'["Side by side", "1"],\n    ["Slider", "2"],\n    ["Flip", "3"],',
  '...all("[data-view]", $("views")).map(btn => [btn.getAttribute("aria-label"), btn.getAttribute("aria-keyshortcuts")]),\n    ["Reorder focused mode", "Alt", "←", "→"],')
const upstreamReport=actions.match(/function reportText\(\) \{[\s\S]*?\n\}/)
if(!upstreamReport)throw Error('Check upstream Copy for AI')
const report=await local('copy-for-ai.js')
actions=splice(actions,upstreamReport[0],()=>report.trimEnd())
actions=splice(actions,'.disabled = !rows.length;', '.disabled = !decided.length;')
actions=splice(actions,'function summary(filter = "") {\n  const selected = filter === summaryFilter', 'function summary(filter = "", refresh = false) {\n  const selected = !refresh && filter === summaryFilter')
actions=splice(actions,'version: 1,','version: 2,')
actions=splice(actions,'      title: r.title,','      title: r.originalTitle ?? r.title,')
actions=splice(actions,'      id: r.id,','      id: r.id,\n      identity: DATA.bindings[r.id],')
const checkImport=await local('import.js')
actions=splice(actions,'function loadFile(file) {',()=>checkImport+'\nfunction loadFile(file) {')
actions=splice(actions,'const data = validate(JSON.parse(text));','const data = checkedImport(JSON.parse(text));\n      if (!data) return;')
let store=await read('store.js')
store=splice(store,'  entries = merged;', '  const refreshSummary = dialogKind === "summary" && hasDialog() && !sameEntries(entries, merged);\n  entries = merged;\n  if (refreshSummary) summary(summaryFilter, true);')
// One save can edit decisions from several rounds. Their summed revisions
// then advance by more than one. Require that the exact entries also match.
store=splice(store,'remote.revision === saved.revision + 1 &&','(DATA.feed ? advanced : remote.revision === saved.revision + 1) &&')
store=splice(store,'result.revision !== saved.revision + 1 ||','(DATA.feed ? result.revision <= saved.revision : result.revision !== saved.revision + 1) ||')
for (const filename of ['core.js','icons.json','NOTICE'])
  await copyFile(join(source,filename),join(web,filename))
for(const [name,content] of Object.entries({'store.js':store,'actions.js':actions,'compare.js':compare,'queue.js':queue,'review.html':page,'review.css':css}))
  await writeFile(join(web,name),content)
const template = page.split('<body>')[1].split('<script>')[0]
  .replace('%%LICENSE%%',escape(await read('NOTICE')))
const icons = JSON.parse(await read('icons.json'))
let code = [await read('core.js'),store,queue,compare,actions].join('\n')
function replace(pattern,value){
  const updated = code.replace(pattern,value)
  if(updated===code)throw Error('ui-diff has changed, check '+pattern)
  code=updated
}
// Render a fresh instance when a new pair arrives. Old window, document and
// media listeners must not handle keystrokes meant for the next instance.
replace(/(document|window|drawerSize|mobile|systemTheme)\.addEventListener\(/g,'listen($1, ')
replace(/^  addEventListener\(/gm,'  listen(window, ')
replace('new ResizeObserver(placeImages).observe(here);',
  'const observer = new ResizeObserver(placeImages);\n  observer.observe(here);\n  signal.addEventListener("abort", () => observer.disconnect(), {once:true});')
replace('$("topic").textContent = topics.get(r.topic);',
  '$("topic").textContent = topics.get(r.topic); onPageChange?.(DATA.details?.[r.id]?.path);')
replace('$("topic").textContent = "UI review";',
  '$("topic").textContent = "UI review"; onPageChange?.(null);')
replace(/const hosted = .*;/,'const hosted = true;')
// Only the Orca panel has project settings. Reuse the review's keyboard guards.
replace('["Show shortcuts", "?"],',
  '...(openSettings ? [["项目设置", "P"]] : []),\n    ["Show shortcuts", "?"],')
replace('if (hasDialog()) return;',`if (hasDialog()) return;
  if (openSettings && k === "p" && !inField(e.target) && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) {
    e.preventDefault();
    if (!e.repeat) openSettings();
    return;
  }`)
// The panel URL outlives each project. A #UI-02 fragment left by another
// review cannot select an item here. Keep the external viewer deep links.
replace('[location.hash.slice(1).toUpperCase(), prefs.active, DATA.rows[0].id]', '[prefs.active, DATA.rows[0].id]')
replace('const id = history.state?.from;', 'const id = history.state?.scope === scope ? history.state.from : null;')
replace('history.pushState({ from: active }', 'history.pushState({ scope, from: active }')
replace('function restoreRoute() {', 'function restoreRoute() {\n  if (history.state?.scope !== scope) return;')
replace('history.replaceState({ ...history.state, snapshot }', 'history.replaceState({ ...history.state, scope, snapshot }')
// A late save response for one project must touch only its detached subtree.
replace('document.getElementById(id)', 'root.querySelector("#" + CSS.escape(id))')
replace('all = (query, root = document) => Array.from(root.querySelectorAll(query))',
  'all = (query, node = root) => Array.from(node.querySelectorAll(query))')
replace('  await load();', '  await load();\n  if (signal.aborted) return;')
replace('const storageKey = "jstack:review:" + DATA.key,','const storageKey = "orca:review:" + scope + ":" + DATA.key,')
replace('const systemTheme = matchMedia("(prefers-color-scheme: dark)");','const systemTheme = hostTheme;')
replace(/function download\(\) \{[\s\S]*?\n\}/,
  'async function download() {\n  try { await saveFile(JSON.stringify(reportObject(),null,2)+"\\n") }\n  catch { toast("Unable to export. Try Copy instead.") }\n}')
// Remember the view at detachment, not on every pointer move. Never use
// coordinates from another review, row or responsive layout.
replace('void boot();',`await boot();
if (!signal.aborted && current()?.pair) {
  const savedPosition = localRead(prefsKey + ":position", null);
  if (savedPosition?.id === active && Number.isFinite(savedPosition.wipe)) {
    // The divider belongs to the capture even if another workspace selected Flip.
    wipe=clamp(savedPosition.wipe,0,100);
    if(view==="wipe")slide(wipe);
  }
  if (savedPosition?.id === active && savedPosition.view === view &&
      savedPosition.width === innerWidth && savedPosition.height === innerHeight &&
      Array.isArray(savedPosition.point) && savedPosition.point.length===2 &&
      savedPosition.point.every(Number.isFinite) && Number.isFinite(savedPosition.zoom)) {
    ({point,zoom}=savedPosition);
    fitWidth=!!savedPosition.fitWidth;
    autoFocus=!!savedPosition.autoFocus && !!focusedRegion();
    side=savedPosition.side===0 ? 0 : 1;
    displayCanvas();
    $("queue").scrollTop=savedPosition.scroll;
    $("content").scrollTop=savedPosition.position;
  }
  const rememberPosition=()=> {
    if(!current()?.pair)return;
    localWrite(prefsKey + ":position", {id:active,view,side,zoom,fitWidth,autoFocus,point,wipe,
      width:innerWidth,height:innerHeight,scroll:$("queue").scrollTop,position:$("content").scrollTop});
  }
  signal.addEventListener("abort",rememberPosition,{once:true});
  listen(window,"pagehide",rememberPosition);
}`)
const bundle = [
  '// Generated from stablyai/jstack ui-diff by packaging/sync-viewer.mjs.',
  '// The icon notices are embedded in the original Help dialog and included in NOTICE.',
  '"use strict";',
  'window.mountReview = async function({root,DATA,IMAGES,signal,scope,fetch,saveFile,hostTheme,loadImage,openSettings,onPageChange}) {',
  'const listen = (node,type,handler,options)=>node.addEventListener(type,handler,{...options,signal});',
  'root.innerHTML = '+JSON.stringify(template)+';',
  'const ICON = '+JSON.stringify(icons)+';',
  code,
  'signal.addEventListener("abort",()=>{ clearTimeout(delayed); clearTimeout(noticeTimer) },{once:true});',
  'return { toast, closeDrawer:()=>{if(drawerSize.matches)drawer(false,false)},',
  '  refresh:()=>{if(!issue && !collisions.length)return syncRead()},',
  '  canLeave:()=>!(needsSave() || sending || refreshing || collisions.length || issue || noteOpen || hasDialog()),',
  '  flush:async()=>{await syncWrite();return !(needsSave()||sending||collisions.length||issue)} };',
  '};',''
].join('\n')
await writeFile(join(dest,'viewer.js'),bundle)
for(const filename of ['review.css','NOTICE'])await copyFile(join(web,filename),join(dest,filename))

