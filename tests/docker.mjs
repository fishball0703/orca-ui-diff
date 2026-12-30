import test from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import {mkdtemp,mkdir,realpath,rm,symlink,writeFile} from 'node:fs/promises'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {registerHooks} from 'node:module'
import {bindingFor,dockerListener,publishedPorts} from '../docker.mjs'
import {discoverSites,dockerServers,orderSites,suggestedTab} from '../discover.mjs'

const host='127.0.0.1',port='3300',id='a'.repeat(64)
const row={host,port,name:'com.docker.backend',pid:'47801'}
const doc={id,name:'/auto-ontology-frontend',running:true,ports:{'3000/tcp':[{HostIp:host,HostPort:port}]},sources:[null]}
const url='http://127.0.0.1:3300/exploration'
const tab={worktreeId:'noah',url,active:true,loaded:true,httpStatus:200}
async function fixture(t){
  const base=await realpath(await mkdtemp(join(process.env.TMPDIR,'ui-diff-docker-')))
  t.after(()=>rm(base,{recursive:true,force:true}))
  const path=join(base,'Noah Ontology')
  await mkdir(path)
  return {path,id:'worktree:noah'}
}

test('Docker Desktop requires a live unique TCP binding, including host and target, not just a shared PID',()=>{
  assert.equal(dockerListener(row.name),true)
  assert.equal(dockerListener('my-com.docker.backend'),false)
  const bound=publishedPorts([doc])
  assert.deepEqual(bindingFor(bound,host,port)?.docker,{id,service:'auto-ontology-frontend',targetPort:'3000',projectDir:''})
  assert.equal(bindingFor(bound,'[::1]',port),null)
  assert.equal(bindingFor(bound,'localhost','3301'),null)
  const v6={'3000/tcp':[{HostIp:'::',HostPort:port}]}
  const dual=publishedPorts([doc,{...doc,ports:v6}])
  assert.ok(bindingFor(dual,'localhost',port))
  const mixed=publishedPorts([doc,{...doc,id:'b'.repeat(64),ports:v6}])
  assert.equal(bindingFor(mixed,'localhost',port),null)
  assert.equal(bindingFor(mixed,host,port)?.docker.id,id)
  assert.deepEqual(publishedPorts([{...doc,running:false},{...doc,id:'ab1'},{...doc,ports:{
    '8080/udp':doc.ports['3000/tcp'],'80/tcp':null,'3000/tcp':[{HostIp:'192.168.1.3',HostPort:port}]
  }}]),[])
})

test('verified Compose discovery tracks the tab route, with no fallback to an unrelated checkout',async t=>{
  const w=await fixture(t)
  const projectDir=join(w.path,'frontend')
  await mkdir(projectDir)
  const bindings=publishedPorts([{...doc,projectDir,service:'frontend'}])
  const servers=await dockerServers(w,[row],bindings)
  const expected={url,root:projectDir,pid:row.pid,active:true,docker:bindings[0].docker}
  assert.deepEqual(orderSites(w,servers,[tab]),[expected])
  const regular='http://127.0.0.1/exploration'
  assert.deepEqual(orderSites(w,[{...servers[0],port:'80'}],[{...tab,url:regular}]),[{...expected,url:regular}])
  assert.deepEqual(orderSites(w,servers,[]),[{...expected,url:'http://127.0.0.1:3300/',active:false}])
  assert.deepEqual(await dockerServers(w,[row],publishedPorts([{...doc,projectDir:join(w.path,'..')}])),[])
  assert.deepEqual(await dockerServers(w,[row,{...row,pid:'6543'}],bindings),[])
  assert.deepEqual(await dockerServers({...w,others:[projectDir]},[row],bindings),[])
  await writeFile(join(projectDir,'.git'),'gitdir: ../.git/worktrees/checkout')
  assert.deepEqual(await dockerServers(w,[row],bindings),[])
})

test('a verified app source bind can match when Compose runs elsewhere, but no arbitrary file, symlink escape or absent mount can',async t=>{
  const w=await fixture(t)
  const file=join(w.path,'report.html'),dir=join(w.path,'foreign')
  await writeFile(file,'report')
  await symlink(join(w.path,'..'),dir)
  const match=sources=>dockerServers(w,[row],publishedPorts([{...doc,projectDir:join(w.path,'..'),sources}]))
  assert.deepEqual(await match([file,dir,null]),[])
  assert.deepEqual(await match([]),[])
  const conflicting=publishedPorts([{...doc,projectDir:w.path,sources:[dir,null]}])
  assert.deepEqual(await dockerServers(w,[row],conflicting),[])
  assert.equal((await match(['/host_mnt'+w.path]))[0].root,w.path)
})

test('unknown Docker service or ambiguous ports need a safe loaded tab in this workspace',async t=>{
  const w=await fixture(t)
  for (const override of [{service:'api'},{service:'web-admin'},{ports:{...doc.ports,'9229/tcp':[{HostIp:host,HostPort:'9229'}]}}]){
    const bindings=publishedPorts([{...doc,...override,projectDir:w.path}])
    const servers=await dockerServers(w,[row],bindings)
    assert.deepEqual(orderSites(w,servers,[{...tab,worktreeId:'other'},{...tab,url:url+'?token=test'},
      {...tab,url:url+'/logout'},{...tab,loaded:false},{...tab,httpStatus:404}]),[])
    assert.equal(orderSites(w,servers,[tab])[0].url,url)
  }
})

test('an already running static server with only an assessment report is not a project homepage',{
  skip:process.platform!=='darwin',timeout:12000
},async t=>{
  const w=await fixture(t)
  await writeFile(join(w.path,'singapore-ontology-assessment-20261226.html'),'<main>Report</main>')
  const child=spawn('/usr/bin/python3',['-I','-B','-u','-m','http.server','0','--bind',host],{cwd:w.path})
  t.after(async()=>{
    if(child.exitCode===null && !child.signalCode){
      const exit=once(child,'exit')
      child.kill()
      await exit
    }
  })
  await once(child.stdout,'data',{signal:AbortSignal.timeout(5000)})
  assert.deepEqual(await discoverSites(w),[])
  await writeFile(join(w.path,'index.htm'),'<main>App</main>')
  assert.equal((await discoverSites(w))[0].pid,String(child.pid))
})

test('Docker uses a fixed local socket and bounded, read-only metadata commands, failing closed on bad answers',async t=>{
  const moduleURL=new URL('../docker.mjs?cli',import.meta.url).href
  const mockFS='export const realpath=async p=>p, stat=async()=>({isSocket:()=>true})'
  const hook=registerHooks({
    resolve(name,ctx,next){
      if(name==='node:fs/promises' && ctx.parentURL===moduleURL)
        return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(mockFS)}
      return next(name,ctx)
    }
  })
  t.after(()=>hook.deregister())
  const {dockerBindings}=await import(moduleURL)
  const calls=[]
  const read=async (exe,args,timeout)=>{
    calls.push(args[5])
    assert.equal(exe,'/Applications/Docker.app/Contents/Resources/bin/docker')
    assert.ok(timeout>0 && timeout<2000)
    assert.deepEqual(args.slice(0,3),['--config','/var/empty','--host'])
    assert.ok(args[3].startsWith('unix:///'))
    assert.equal(args[4],'container')
    if(args[5]==='ls'){
      assert.deepEqual(args.slice(6),['--no-trunc','--filter','status=running','--format','{{.ID}}'])
      return id+'\n'
    }
    assert.equal(args[5],'inspect')
    assert.equal(args[6],'--format')
    assert.doesNotMatch(args[7],/\.Env|\.Cmd|\.Args|json \.Config[ }]|json \.Mounts/)
    assert.deepEqual(args.slice(8),[id])
    return JSON.stringify(doc)
  }
  assert.deepEqual(await dockerBindings(read),publishedPorts([doc]))
  assert.deepEqual(calls,['ls','inspect'])
  for (const data of ['',id+'\nmalformed',(id+'\n').repeat(65)]){
    assert.deepEqual(await dockerBindings(async(_,args)=>{assert.equal(args[5],'ls');return data}),[])
  }
  for (const data of ['bad response',JSON.stringify({...doc,id:'b'.repeat(64)})]){
    assert.deepEqual(await dockerBindings(async(_,args)=>args[5]==='ls'?id:data),[])
  }
})

test('only a safe active tab in the matching worktree can prefill an unverified address',()=>{
  const w={id:'worktree:noah'}
  assert.equal(suggestedTab(w,[tab]),url)
  for(const override of [{active:false},{url:url+'?token=x'},{url:url+'/logout'},{loaded:false},{worktreeId:'other'},{url:'https://example.org'}])
    assert.equal(suggestedTab(w,[{...tab,...override}]),'')
})

test('a shared broker PID does not authorize a different container or port; scope is separate by workspace',async()=>{
  const {bindingRoot,ownedBy,matchRecord}=await import('../workspace.mjs')
  const docker={id,projectDir:'/compose',service:'frontend',targetPort:'3000'}
  const owner={pid:'1',root:'/engine',docker}
  const changed={...owner,docker:{...docker,id:'b'.repeat(64)}}
  assert.ok(ownedBy(owner,{...owner,root:'/app'}))
  assert.ok(!ownedBy(owner,changed))
  assert.ok(!ownedBy(owner,{...owner,docker:{...docker,targetPort:'8000'}}))
  assert.ok(!ownedBy(owner,{...owner,docker:undefined}))
  const site={url,root:'/work',pid:owner.pid,docker}
  assert.equal(matchRecord(site,[site],[{url,app:'/work',mode:'static'}]),undefined)
  assert.equal(matchRecord(site,[site],[{url,app:'/work',mode:'bound',owner:changed}]),undefined)
  const scope=(w,o)=>bindingRoot(w,'/work',o)
  assert.notEqual(scope('A',owner),scope('B',owner))
  assert.equal(scope('A',owner),scope('A',changed))
  assert.notEqual(scope('A',owner),scope('A',{...owner,docker:{...docker,service:'unrelated'}}))
})
