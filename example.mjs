// A real, isolated site. The watcher sees exactly one CSS save after the baseline.
// The HTTP endpoint can only return the four files in this example.
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { live, file } from './runtime.mjs'

export async function example() {
  const path=await mkdtemp(join(live,'folio-'))
  const files=new Map([['/','index.html'],['/help.html','help.html'],['/pricing.html','pricing.html'],['/buttons.css','buttons.css']])
  const server=createServer(async(req,res)=>{
    const name=files.get(req.url)
    if(!name || !['GET','HEAD'].includes(req.method)) return res.writeHead(404).end()
    try{
      const body=await readFile(join(path,name))
      res.writeHead(200,{'content-type':(name.endsWith('.css')?'text/css':'text/html')+'; charset=utf-8','cache-control':'no-store'})
      res.end(body)
    }catch{res.writeHead(404).end()}
  })
  const close=()=>{
    server.close()
    server.closeAllConnections()
    rm(path,{recursive:true,force:true}).catch(()=>{})
  }
  try{
    const original=await readFile(file('demo/before.html'),'utf8')
    const before='@media(max-width:699px){.pro .cta{transform:translateX(68px)}}'
    const after='.cta{background:#d4fa84;border-color:transparent;color:#11382b}'
    const template=original.replace(before,'').replace('</style>','</style>\n<link rel="stylesheet" href="/buttons.css">')
    const header=template.slice(0,template.indexOf('<h1>')).replace('按月订阅','个人空间')
    const overview=header+'<h1>我的云相册</h1><section><article><div><h2>个人版</h2><div class="price">4.8<span>/ 5 GB</span></div><small>还有 200 MB 可用</small></div><div class="cta">升级空间</div></article></section></main></html>'
    const help=header.replace(/<link[^>]+>/,'')+'<h1>帮助中心</h1><p>如何管理云相册的存储空间？</p></main></html>'
    const save=css=>writeFile(join(path,'buttons.css'),css)
    await Promise.all([writeFile(join(path,'index.html'),overview),writeFile(join(path,'help.html'),help),
      writeFile(join(path,'pricing.html'),template),save(before)])
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    const url='http://127.0.0.1:'+server.address().port+'/pricing.html'
    return {path,url,seeds:[url],demo:true,name:'Folio 示例',close,edit:()=>save(after)}
  } catch(e){close();throw e}
}
