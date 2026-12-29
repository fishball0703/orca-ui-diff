import { observe, gitChanges } from '../observe.mjs'
import { mkdtemp, mkdir, rm, writeFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'
import test from 'node:test'

const build = process.env.TMPDIR
async function fixture(t) {
  const dir = await mkdtemp(join(build, 'visual-observe-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

test('recursive watch groups edits and ignores hidden and dependency folders', async t => {
  const dir = await fixture(t)
  const seen = [], errors = []
  for (const sub of ['web', 'src/相册', 'node_modules/pkg', '.cache']) await mkdir(join(dir,sub), {recursive:true})
  const save = file => writeFile(join(dir,file), 'change')
  await save('pricing.html')
  const stop = observe(dir, paths => seen.push(paths), error => errors.push(error))
  t.after(stop)
  await wait(100)
  await save('pricing.html')
  await wait(100)
  await save('pricing.html')
  await save('web/app.js')
  await save('src/相册/新 按钮.tsx')
  await save('node_modules/pkg/test.css')
  await save('.cache/ignore.vue')
  await save('notes.txt')
  await save('web/theme.tmp')
  await rename(join(dir,'web/theme.tmp'),join(dir,'web/theme.css'))
  for (let i=0;i<30 && !seen.length;i++) await wait(100)
  assert.deepEqual(errors, [])
  assert.deepEqual(seen, [['pricing.html','src/相册/新 按钮.tsx','web/app.js','web/theme.css']])
  await save('paused.vue')
  await wait(100)
  stop()
  stop()
  await save('stopped.js')
  await wait(650)
  assert.equal(seen.length,1)
})

test('missing directory reports watcher error and returns no git results', async t => {
  const dir = await fixture(t)
  const missing = join(dir,'missing')
  let error
  const stop = observe(missing, () => assert.fail(), err => error=err)
  await wait(30)
  assert.equal(error?.code,'ENOENT')
  stop()
  assert.deepEqual(await gitChanges(missing), [])
  assert.deepEqual(await gitChanges(dir), [])
})

test('git returns staged and untracked frontend files relative to subfolder', async t => {
  const dir=await fixture(t)
  const git = (...args) => execFileSync('git',args,{cwd:dir,env:{PATH:process.env.PATH,HOME:dir}})
  git('init','-q')
  const root=join(dir,'站点')
  for (const sub of ['web', '.cache', 'node_modules/pkg']) await mkdir(join(root,sub),{recursive:true})
  await writeFile(join(dir,'outside.html'),'')
  for(const name of ['pricing.html','web/app.js','web/icon.svg','web/界面 2.svelte','.cache/ignore.ts','node_modules/pkg/no.js','notes.md']) await writeFile(join(root,name),'')
  git('add','--','站点/web/app.js')
  assert.deepEqual(await gitChanges(root), ['pricing.html','web/app.js','web/icon.svg','web/界面 2.svelte'])
  await Promise.all(Array.from({length:95},(_,i)=>writeFile(join(root,i+'.css'),'')))
  assert.equal((await gitChanges(root)).length,80)
})
