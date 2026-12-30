'use strict'

// No browser profile or login from the desktop is used.
const fs = require('node:fs')
const path = require('node:path')
const {fileURLToPath} = require('node:url')
const {launch} = require('./browser.cjs')
const {elements,titles} = require('./labels.cjs')
const {appearance} = require('./visual-context.cjs')
const {PNG} = require('./vendor/pngjs/lib/png.js')

function inputSource(url, demo) {
  const target = new URL(url)
  if (target.username || target.password) throw Error('地址不能包含登录信息')
  if (demo && target.protocol === 'file:' && !target.host && /\.html$/i.test(target.pathname)) {
    const file = fileURLToPath(target)
    if (fs.statSync(file).size > 1024 * 1024) throw Error('演示页面超出大小限制')
    return {html: fs.readFileSync(file, 'utf8')}
  }
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname) || target.protocol !== 'http:') {
    throw Error('仅可预览本机 HTTP 页面')
  }
  return {target}
}

// Rasterizing a short diagonal can shift coverage at its blended edge. Require
// unchanged light AND dark samples bracketing every changed tone. Solid fills,
// straight rules, alpha changes and individual pixels are still edits.
function edgeNoise(a,b,box) {
  const w=box.r-box.l+1,h=box.b-box.t+1
  if(box.count<4 || box.count>32 || w<2 || h<2 || w>12 || h>12)return false
  const {width,height}=a
  let min=Infinity,max=0
  for(let y=box.t;y<=box.b;y++)for(let x=box.l;x<=box.r;x++){
    const i=4*(y*width+x)
    if(a.data.readUInt32BE(i)===b.data.readUInt32BE(i))continue
    if(a.data[i+3]!==255 || b.data[i+3]!==255)return false
    const d=a.data[i]-b.data[i]
    if(Math.abs(d)>12 || Math.abs(a.data[i+1]-b.data[i+1]-d)>1 ||
       Math.abs(a.data[i+2]-b.data[i+2]-d)>1)return false
    min=Math.min(min,Math.abs(d));max=Math.max(max,Math.abs(d))
    let low=255,high=0
    for(let row=Math.max(0,y-2);row<=Math.min(height-1,y+2);row++){
      for(let col=Math.max(0,x-2);col<=Math.min(width-1,x+2);col++){
        const j=4*(row*width+col)
        if(a.data[j+3]!==255 || a.data.readUInt32BE(j)!==b.data.readUInt32BE(j))continue
        low=Math.min(low,a.data[j]);high=Math.max(high,a.data[j])
      }
    }
    if(high-low<100 || Math.min(a.data[i],b.data[i])<=low || Math.max(a.data[i],b.data[i])>=high)return false
  }
  return max-min>=2
}

// Find connected changed tiles, but keep the exact pixel count and tight
// bounds. A one-tile gap is allowed between characters in the same label.
function changes(a, b, site=false) {
  const {width, height} = b
  const size = 8, cols = Math.ceil(width / size), rows = Math.ceil(height / size)
  const tiles = new Array(rows * cols)
  let changed = 0
  for (let i = 0; i < b.data.length; i += 4) {
    if (a.data.readUInt32BE(i) === b.data.readUInt32BE(i)) continue
    const x = (i >> 2) % width, y = Math.floor((i >> 2) / width)
    const id = Math.floor(y / size) * cols + Math.floor(x / size)
    const t = (tiles[id] ||= {l:x, r:x, t:y, b:y, count:0, faint:site})
    t.count++
    if(t.faint && (a.data[i+3]!==b.data[i+3] || Math.abs(a.data[i]-b.data[i])>1 ||
       Math.abs(a.data[i+1]-b.data[i+1])>1 || Math.abs(a.data[i+2]-b.data[i+2])>1))t.faint=false
    t.l = Math.min(t.l, x); t.r = Math.max(t.r, x); t.b = y
  }
  const regions = []
  for (let seed = 0; seed < tiles.length; seed++) {
    if (!tiles[seed]) continue
    const box = tiles[seed], queue = [seed]
    tiles[seed] = undefined
    while (queue.length) {
      const i = queue.pop(), x = i % cols, y = Math.floor(i / cols)
      for (let ty = Math.max(0,y-1); ty <= Math.min(rows-1,y+1); ty++) {
        for (let tx = Math.max(0,x-2); tx <= Math.min(cols-1,x+2); tx++) {
          const id = ty * cols + tx, cell = tiles[id]
          if (!cell) continue
          box.count+=cell.count; box.faint&&=cell.faint
          box.l = Math.min(box.l, cell.l); box.r = Math.max(box.r, cell.r)
          box.t = Math.min(box.t, cell.t); box.b = Math.max(box.b, cell.b)
          tiles[id] = undefined
          queue.push(id)
        }
      }
    }
    // Tiny rounding differences around rasterized shadows can vary by one
    // RGB level. Keep larger recolors and even a single high-contrast pixel.
    if((box.faint && box.count<=64) || (site && edgeNoise(a,b,box)))continue
    changed+=box.count
    regions.push({x:box.l, y:box.t, w:box.r - box.l + 1, h:box.b - box.t + 1})
  }
  return {changed, regions}
}

function highlight(image, regions) {
  const {width, height, data} = image
  const result = new PNG({width, height})
  for (let i=0; i<data.length; i++) {
    result.data[i] = i % 4 === 3 ? 255 : Math.round(data[i]*0.40+153)
  }
  for (const {x,y,w,h} of regions) {
    const l=Math.max(0,x-5), t=Math.max(0,y-5)
    const r=Math.min(width,x+w+5), b=Math.min(height,y+h+5)
    for(let py=t; py<b; py++) {
      const start = (py*width+l)*4, end = (py*width+r)*4
      data.copy(result.data, start, start, end)
      for(let i=start;i<end;i+=4) {
        if (py<t+2 || py>=b-2 || i<start+8 || i>=end-8) result.data.writeUInt32BE(0xe43444ff, i)
      }
    }
  }
  return PNG.sync.write(result)
}

// Keep the two canvases aligned at the top. Transparent rows represent the
// part of a full document that did not exist in the shorter version.
const maxHeight = width => Math.min(16000, Math.floor(12000000 / width))
function padded(image, height) {
  const extended = new PNG({width:image.width,height,fill:true})
  image.data.copy(extended.data)
  return extended
}

function sameFrame(a,b,site){
  if(a.equals(b))return true
  if(!site)return false
  const left=PNG.sync.read(a),right=PNG.sync.read(b)
  return left.width===right.width && left.height===right.height && !changes(left,right,true).changed
}

function compare(id, imageBuffer, {out,base,profile,baseFile,site}) {
  let next = PNG.sync.read(imageBuffer)
  const {width} = next
  let before, baseBuffer, reason = 'missing'
  if (baseFile && !path.isAbsolute(baseFile)) throw Error('需要绝对截图路径')
  if (baseFile || base) {
    try {
      const file = fs.readFileSync(baseFile || path.join(base,id.split('-').at(-1)+'.png'))
      const height=file.readUInt32BE(20)
      if (file.readUInt32BE(16) === width &&
          (height === next.height || (profile?.fullPage && height <= maxHeight(width)))) {
        before = PNG.sync.read(file)
        baseBuffer = file
      } else reason = 'size'
    } catch (e) { if (e.code !== 'ENOENT') reason = 'invalid' }
  }
  if (before && before.height < next.height) {
    before = padded(before,next.height)
    baseBuffer = PNG.sync.write(before)
  } else if (before && before.height > next.height) {
    // A later "update baseline" must store the actual screenshot, not padding.
    fs.writeFileSync(path.join(out,id+'-raw.png'),imageBuffer)
    next = padded(next,before.height)
    imageBuffer = PNG.sync.write(next)
  }
  const {height} = next
  const {changed,regions} = before ? changes(before,next,site) : {changed:0,regions:[]}
  if (changed) fs.writeFileSync(path.join(out,id+'-base.png'),baseBuffer)
  fs.writeFileSync(path.join(out,id+'.png'),imageBuffer)
  fs.writeFileSync(path.join(out,id+'-diff.png'),changed ? highlight(next,regions) : imageBuffer)
  const contexts=regions.map(box=>appearance(before,next,box))
  return {id,width,height,changed,total:width*height,regions,comparable:!!before,...(before ? {} : {reason}),
    ...(changed ? {contexts} : {})}
}

async function render(browser, source, opts, id, width, height) {
  const {title,buffer,labels,links}=await browser.render(source,{width,height,fullPage:opts.profile.fullPage,limit:maxHeight(width)})
  const view=compare(id,buffer,opts)
  view.elements=elements(labels,view.width,buffer.readUInt32BE(20))
  const matched=titles(view.regions,view.elements)
  if(matched.some(Boolean))view.labels=matched
  return {title,view,links}
}

async function capture(opts, signal) {
  signal?.throwIfAborted()
  const source=inputSource(opts.url,opts.demo)
  if (!path.isAbsolute(opts.out) || (opts.base && !path.isAbsolute(opts.base))) throw Error('需要绝对目录路径')
  const {width=1440,height=900,mobile=false,fullPage=false}=opts.profile || {}
  if (!Number.isInteger(width) || width<800 || width>2560 ||
      !Number.isInteger(height) || height<500 || height>1600) throw Error('桌面截图尺寸超出范围')
  const devices = opts.demo
    ? [['mobile',414,539],['desktop',970,438]]
    : [['desktop',width,height],...(mobile ? [['mobile',390,844]] : [])]
  fs.mkdirSync(opts.out,{recursive:true})
  const browser=await launch(opts,signal)
  try {
    async function frames(input,item) {
      const draw=([device,w,h]) => render(browser,input,{
        out:opts.out, demo:opts.demo, site:!!opts.extend, profile:{fullPage:!opts.demo && fullPage},
        base:item.bases ? item.bases[device] : item.base
      },(item.tag||'')+device,w,h)
      // Decode full-page PNGs one at a time to cap peak memory.
      if (!fullPage) return Promise.all(devices.map(draw))
      const rows=[]
      for (const device of devices) rows.push(await draw(device))
      return rows
    }
    if (opts.pages && !opts.demo) {
      const output={title:'',views:[],issues:[],checked:[]}
      for (const item of opts.pages) {
        const target=inputSource(item.url,false)
        target.singlePage=item.singlePage===true
        target.discover=!!opts.extend && !output.checked.length
        if (target.target.origin !== source.target.origin || !/^(?:p[0-9a-f]{8}-)?$/.test(item.tag))
          throw Error('不支持跨站页面')
        const path=target.target.pathname
        let rows
        try {
          rows=await frames(target,item)
          output.title ||= rows[0].title
          output.checked.push(item.url)
          for (const frame of rows) output.views.push({...frame.view,url:item.url,path,tag:item.tag})
        } catch (e) {
          signal?.throwIfAborted()
          const msg=e.message.split('\n')[0]
          output.issues.push({path,error:/^(本地预览|预览地址|整页高度|系统 WebKit|当前系统未找到)/.test(msg)?msg:'截图失败，请检查本地服务。'})
          if (msg.includes('ERR_CONNECTION_REFUSED')) break
          continue
        }
        if(target.discover)await opts.extend(rows[0].links)
      }
      if (!output.views.length) throw Error(output.issues[0]?.error || '暂时没有可截图的页面。')
      return output
    }
    const rows=await frames(source,{base:opts.base,bases:opts.bases})
    return {title:rows[0].title,views:rows.map(row=>row.view)}
  } finally {await browser.close()}
}

if (require.main === module) {
  Promise.resolve().then(()=>capture(JSON.parse(fs.readFileSync(0,'utf8')))).then(
    result=>process.stdout.write(JSON.stringify(result)),
    e=>{console.error(e.message.split('\n')[0]);process.exitCode=1}
  )
}
module.exports = {capture,changes,sameFrame,compare,inputSource}
