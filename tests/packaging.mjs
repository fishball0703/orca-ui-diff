import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

// A development directory can contain modules absent from a fresh checkout.
// Exercise the real entry without inheriting workspace packages via NODE_PATH.
test('the trusted worker loads from the Git file list or an extracted bundle',async t=>{
  const root=fileURLToPath(new URL('../',import.meta.url))
  const out=await mkdtemp(join(process.env.TMPDIR,'ui-package-'))
  t.after(()=>rm(out,{force:true,recursive:true}))
  const tracked=existsSync(join(root,'.git'))
  if(tracked){
    const names=execFileSync('git',['ls-files','-z'],{cwd:root,encoding:'utf8'}).split('\0').filter(Boolean)
    for(const name of names){
      await mkdir(dirname(join(out,name)),{recursive:true})
      await copyFile(join(root,name),join(out,name))
    }
  }
  const cwd=tracked?out:root
  const {main}=JSON.parse(await readFile(join(cwd,'orca-plugin.json'),'utf8'))
  const result=execFileSync(process.execPath,['--input-type=module','-e',
    'const mod=await import("./"+process.argv[1]);console.log(typeof mod.default)',main],
    {cwd,encoding:'utf8',env:{...process.env,NODE_PATH:'',UI_DIFF_HOME:join(out,'data')}})
  assert.equal(result.trim(),'function')
})
