// Docker Desktop owns many host ports with one process. Identify each binding
// through the local engine, never by the process alone or a request to the app.
import {realpath,stat} from 'node:fs/promises'
import {homedir} from 'node:os'
import {join} from 'node:path'

export const dockerListener=name=>/^com\.docker\.(backend|vpnkit)$/.test(name)

// Only request the two Compose labels, published ports and paths of known app
// root binds. Do not retain the container environment, command, secrets or logs.
const appRoots=['/app','/app/src','/src','/usr/src/app','/usr/src/app/src','/frontend','/workspace','/web','/usr/share/nginx/html']
const destinations=appRoots.map(path=>'(eq .Destination "' + path + '")').join(' ')
const format='{"id":{{json .Id}},"name":{{json .Name}},"running":{{json .State.Running}},'+
  '{{with .Config.Labels}}"service":{{json (index . "com.docker.compose.service")}},'+
  '"projectDir":{{json (index . "com.docker.compose.project.working_dir")}},{{end}}'+
  '"ports":{{json .NetworkSettings.Ports}},"sources":[{{range .Mounts}}'+
  '{{if and (eq .Type "bind") (or '+destinations+')}}{{json .Source}},{{end}}{{end}}null]}'

async function dockerCLI() {
  for(const file of ['/Applications/Docker.app/Contents/Resources/bin/docker','/usr/local/bin/docker','/opt/homebrew/bin/docker']){
    const path=await realpath(file).catch(()=>null)
    if(path && (path===file || /^\/(?:opt\/homebrew|usr\/local)\/Cellar\/docker\/[\w.-]+\/bin\/docker$/.test(path)))return path
  }
}

export async function dockerBindings(read) {
  const cli=await dockerCLI()
  if(!cli)return []
  for(const socket of [join(homedir(),'.docker/run/docker.sock'),'/var/run/docker.sock']){
    if(!(await stat(socket).catch(()=>null))?.isSocket())continue
    // Ignore DOCKER_HOST, contexts and CLI settings supplied by a workspace.
    const args=['--config','/var/empty','--host','unix://'+socket,'container']
    const text=await read(cli,[...args,'ls','--no-trunc','--filter','status=running','--format','{{.ID}}'],1200)
    const ids=text.trim().split(/\s+/)
    if(ids.length>64 || !ids.every(id=>/^[a-f0-9]{64}$/.test(id)))return []
    const details=await read(cli,[...args,'inspect','--format',format,...ids],1600)
    try {
      const containers=details.trim().split('\n').map(line=>JSON.parse(line))
      if(ids.length!==containers.length || containers.some(c=>!ids.includes(c.id)))return []
      return publishedPorts(containers)
    } catch { return [] }
  }
  return []
}

const localHosts=new Map([['127.0.0.1','127.0.0.1'],['0.0.0.0','127.0.0.1'],['::1','[::1]'],['::','[::1]']])
const validPort=value=>typeof value==='string' && /^[1-9]\d{0,4}$/.test(value) && +value<=65535
export function publishedPorts(containers) {
  const bindings=[]
  for(const c of containers){
    if(c.running!==true || !/^[a-f0-9]{64}$/.test(c.id))continue
    const service=c.service || c.name?.replace(/^\//,'')
    if(typeof service!=='string' || !/^[a-zA-Z0-9][\w.-]{0,254}$/.test(service))continue
    const projectDir=typeof c.projectDir==='string' && c.projectDir.startsWith('/') && c.projectDir.length<4096?c.projectDir:''
    const sources=c.sources.filter(x=>typeof x==='string')
    for(const [spec,ports] of Object.entries(c.ports || {})){
      const targetPort=/^(\d+)\/tcp$/.exec(spec)?.[1]
      if(!validPort(targetPort) || !Array.isArray(ports))continue
      for(const {HostIp,HostPort:port} of ports){
        const host=localHosts.get(HostIp)
        if(host && validPort(port))bindings.push({host,port,sources,docker:{id:c.id,service,projectDir,targetPort}})
      }
    }
  }
  return bindings
}

export function bindingFor(bindings,host,port) {
  const matches=bindings.filter(b=>b.port===port && (host==='localhost' || b.host===host))
  const first=matches[0]
  // Dual-stack mappings for the same destination are a single endpoint.
  if(first && matches.every(b=>b.docker.id===first.docker.id && b.docker.targetPort===first.docker.targetPort))return first
  return null
}

export function needsTab(bindings,{id,service}) {
  if(!/(?:^|[-_.])(?:frontend|front-end|web|webapp|ui|vite|nextjs)(?:$|[-_.])/i.test(service) ||
      /(?:^|[-_.])(?:api|admin|backend|db|debug|metrics|auth|gateway|proxy|worker|socket)(?:$|[-_.])/i.test(service))return true
  return new Set(bindings.filter(b=>b.docker.id===id).map(b=>b.port)).size!==1
}
