// Review data stays inside the worker. Only an explicit review.url request needs an HTTP
// listener. Its capability is random per session and disappears on release.
import { randomBytes } from 'node:crypto'
import { EventEmitter, once } from 'node:events'
import { realpathSync,constants } from 'node:fs'
import { open } from 'node:fs/promises'
import { createServer, STATUS_CODES } from 'node:http'
import { build, buildFeed, render } from './viewer/render.mjs'
import { decisionStore, feedStore, limit } from './viewer/decisions.mjs'

const sessions = new Map()
const chunkLength = 360000
const random = () => randomBytes(32).toString('hex')
const failure = status => ({status, ok:false, body:'{}'})

// A key refers only to a PNG inside the pinned review catalog. Use a
// multiple-of-three byte count so base64 chunks can be concatenated.
async function archiveImage(catalog,key,offset=0,whole=false){
  const asset=catalog?.assets?.get(key)
  if(!asset || !Number.isSafeInteger(offset) || offset<0 || offset>=asset.size)return null
  const file=await open(asset.file,constants.O_RDONLY|constants.O_NOFOLLOW)
  try{
    const stat=await file.stat()
    if(!stat.isFile() || stat.size!==asset.size || stat.mtimeMs!==asset.mtimeMs)return null
    const bytes=Buffer.alloc(whole?asset.size:Math.min(asset.size-offset,270000))
    let n=0
    while(n<bytes.length){
      const {bytesRead}=await file.read(bytes,n,bytes.length-n,offset+n)
      if(!bytesRead)return null
      n+=bytesRead
    }
    return {part:bytes.toString('base64'),next:offset+n,more:offset+n<asset.size}
  }finally{await file.close()}
}

function browserTransport(catalog, sync) {
  const base = '/' + random() + '/'
  let host, server, opening, closed = false

  async function handle(req, res) {
    function reply(status, data = {error:STATUS_CODES[status]}, html = false) {
      res.writeHead(status, {
        'Content-Type': (html ? 'text/html' : 'application/json') + '; charset=utf-8',
        'Cache-Control':'no-store',
        'Referrer-Policy':'no-referrer',
        'Content-Security-Policy':"frame-ancestors 'none'",
        'X-Frame-Options':'DENY',
        'X-Content-Type-Options':'nosniff',
        'Cross-Origin-Resource-Policy':'same-origin'
      })
      res.end(html ? data : JSON.stringify(data))
    }
    try {
      const h = req.headers, post = req.method === 'POST'
      if (!post && req.method !== 'GET') return reply(405)
      if (h.host !== host || req.headersDistinct.host?.length !== 1 ||
          ((post || h.origin !== undefined) && h.origin !== 'http://' + host))
        return reply(403)
      if (!post && req.url === base) return reply(200,render(catalog),true)
      if (!post && req.url.startsWith(base+'image-') && h['x-review-catalog']===catalog.digest) {
        const image=await archiveImage(catalog,req.url.slice(base.length+6),0,true)
        return image?reply(200,image.part):reply(404)
      }
      if (req.url !== base + 'decisions') return reply(404)
      if (h['x-review-catalog'] !== catalog.digest) return reply(412)
      if (!post) return reply(...sync())
      if (req.headersDistinct['content-type']?.length !== 1 ||
          h['content-type'].split(';')[0].trim().toLowerCase() !== 'application/json') return reply(415)
      if (h['transfer-encoding'] || !/^\d+$/.test(h['content-length'])) return reply(400)
      if (Number(h['content-length']) > limit) return reply(413)
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      if (!closed) reply(...sync(Buffer.concat(chunks)))
    } catch {
      if (!res.headersSent && !res.destroyed) reply(500)
    }
  }
  async function listen() {
    const local = createServer({requestTimeout:15000,headersTimeout:10000}, handle)
    server = local
    local.listen(0,'127.0.0.1')
    local.unref()
    await once(local,'listening')
    if (closed) { local.close(); return null }
    host = '127.0.0.1:' + local.address().port
    return 'http://' + host + base
  }
  return {
    open(){
      if (closed) return null
      return opening ||= listen().catch(error => { opening = null; throw error })
    },
    close(){
      closed = true
      if (host) {
        server.close()
        server.closeAllConnections()
      }
    }
  }
}

// Standalone callers receive a URL. A worker panel instead gets an opaque
// review ID; the panel never supplies a path or an HTTP destination.
export async function startViewer(out, watchChild, {panelOnly=false,legacy=false,feed} = {}) {
  const root = realpathSync(out)
  const catalog = build(root,legacy)
  const sync = decisionStore(root,catalog.ids,legacy)
  const transport = browserTransport(catalog,sync)
  const handle = new EventEmitter()
  const id = panelOnly ? 'review-' + random() : await transport.open()
  const session = {catalog,sync,open:transport.open}
  if(feed?.length){
    const combined=buildFeed(feed,catalog,legacy)
    const sync=feedStore(combined.parts)
    const browser=browserTransport(combined,sync)
    session.feed={catalog:combined,sync,open:browser.open,close:browser.close}
  }
  sessions.set(id, session)
  handle.kill = () => {
    if (!sessions.delete(id)) return
    transport.close()
    session.feed?.close()
    handle.emit('exit',0)
  }
  try { watchChild(handle) } catch (error) { handle.kill(); throw error }
  return id
}

export function reviewHandlers(orca, getActiveReview) {
  function active(version, forSync=false) {
    if (!Number.isSafeInteger(version) || version < 0) return null
    const current = getActiveReview(version, forSync)
    return current?.version === version ? sessions.get(current.url) : null
  }
  orca.panels.handle('review.url', async input => {
    const version = input?.version
    const session = active(version,true)
    if (!session) return null
    const url = await (input.feed && session.feed || session).open()
    return active(version,true) === session ? url : null
  })
  orca.panels.handle('review.data', async input => {
    const {version, offset=0} = input ?? {}
    if (!Number.isSafeInteger(offset) || offset < 0) return null
    const session = active(version)
    if (!session) return null
    const {DATA,IMAGES} = (input.feed && session.feed || session).catalog
    // Slice over the serialized fields directly. Keeping another concatenated
    // copy would double the memory used by large full-page image sets.
    let start = 0, part = ''
    for (const block of ['{"DATA":', DATA, ',"IMAGES":', IMAGES, '}']) {
      const end = start + block.length
      if (end > offset && start < offset + chunkLength)
        part += block.slice(Math.max(0,offset - start), offset + chunkLength - start)
      start = end
    }
    if (offset >= start) return null
    const next = offset + part.length
    return {part, next, more:next < start}
  })
  orca.panels.handle('review.image',async input=>{
    const {version,key,offset}=input||{}
    const session=active(version,true)
    if(!session?.feed)return null
    const part=await archiveImage(session.feed.catalog,key,offset)
    return active(version,true)===session?part:null
  })
  orca.panels.handle('review.sync', async input => {
    const {version, key, method='GET', body} = input ?? {}
    const current=active(version,true)
    const session=current?.feed?.catalog.digest===key ? current?.feed : current
    if (!session || session.catalog.digest !== key) return failure(412)
    if (method !== 'GET' && method !== 'POST') return failure(405)
    if (method === 'POST') {
      if (typeof body !== 'string') return failure(400)
      if (Buffer.byteLength(body) > limit) return failure(413)
    }
    const [status,data] = session.sync(method === 'POST' ? Buffer.from(body) : undefined)
    return {status,ok:status===200,body:JSON.stringify(data ?? {})}
  })
}
