import { test, mountWorker, mockHost } from 'orca/testing'
import { strict as assert } from 'node:assert'
import * as moduleUnderTest from './worker.mjs'

test('Ignore external URLs and unregistered frame requests', async () => {
  const w = await mountWorker(moduleUnderTest)
  try {
    const result = await w.request('change', {action:'connect',value:'https://example.org/'})
    assert.match(result.actionError,/本机/)
    assert.equal(await w.request('image',{id:'desktop',kind:'after',version:-1}), null)
    assert.equal(w.posts.length,0)
  } finally { await w.deactivate() }
})

test('Only allow a matching local workspace as a source', async () => {
  const host = mockHost({
    capabilities:['workspace:read'],
    results:{
      'workspace.readContext':{workspaceId:'example',displayName:'Remote example',branch:'main',terminals:[]},
      'workspace.list':{workspaces:[{id:'example',hostId:'ssh:remote',kind:'worktree',name:'Remote example',path:'/Users',branch:'main'}],truncated:false,statusTruncated:false}
    }
  })
  const w=await mountWorker(moduleUnderTest,{host})
  try { assert.equal(await w.request('project',{}),null); assert.deepEqual(w.refusals,[]) }
  finally {await w.deactivate()}
})
