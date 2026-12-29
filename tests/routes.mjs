import { planRoutes } from '../routes.mjs'
import { mkdtemp, mkdir, rm, writeFile, symlink } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'

const url='http://localhost:8973/'
async function fixture(t,files) {
  const root=await mkdtemp(join(process.env.TMPDIR,'route-test-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  for (const [file,text] of Object.entries(files)) {
    await mkdir(dirname(join(root,file)),{recursive:true})
    await writeFile(join(root,file),text)
  }
  return root
}

test('isolated static CSS and scripts map to their owning page, shared or unknown changes select all',async t=>{
  const root=await fixture(t,{
    'index.html':'<link rel="stylesheet" href="nav.css"><script src="./home.js"></script>',
    'home.js':'','nav.css':'','price.css':'',
    'pricing.html':'<link href="/nav.css"><link href="price.css?v=2">',
    'node_modules/ignored.html':'','build/index.html':'','admin.html':'','logout.html':'',
    'backup/package.json':'{}','backup/index.html':'','private/index.html':'',
    'a6f14ceaaf89425af14ceaaf894256af14ceaaf8942.html':''
  })
  await symlink(join(root,'pricing.html'),join(root,'copy.html'))
  const expected=[url,url+'pricing.html']
  assert.deepEqual(await planRoutes(root,[url],['price.css']),{urls:expected,affected:[expected[1]]})
  assert.deepEqual((await planRoutes(root,[url],['home.js'])).affected,[url])
  for(const files of [['nav.css'],['deleted.css'],[],['home.js','unknown.jsx']])
    assert.deepEqual(await planRoutes(root,[url],files),{urls:expected,affected:null})
})

test('React explicit routes and nested imports take priority over page filenames',async t=>{
  const root=await fixture(t,{
    'src/App.tsx':`import Home from './pages/Home'
      import Plans from './pages/Pricing'
      export default ()=> <Routes><Route path="/" element={<Home/>}/><Route path="/plans" element={<Plans/>}/>
        <Route path="/:id" element={<Plans/>}/><Route path="/api/logout" element={<Home/>}/></Routes>`,
    'src/pages/Home.tsx':"import Header from '../Header'",
    'src/pages/Pricing.tsx':"import Header from '../Header'; import Card from '@/Card'",
    'src/Header.tsx':'', 'src/Card.tsx':"import './card.css'",'src/card.css':'',
    'index.html':'<script src="/src/main.tsx"></script>'
  })
  assert.deepEqual(await planRoutes(root,[url],['src/card.css']),{urls:[url,url+'plans'],affected:[url+'plans']})
  assert.equal((await planRoutes(root,[url],['src/Header.tsx'])).affected,null)
  assert.equal((await planRoutes(root,[url],['src/App.tsx'])).affected,null)
})

test('Vue router lazy component and direct component routes map to files',async t=>{
  const root=await fixture(t,{
    'src/router/index.js':`import Home from '../Home.vue'
       const routes=[{path:'/',component:Home},{path:'/docs', component:()=>import('../Help.vue')},{path:'/thing/:id',component:Home}]`,
    'src/Home.vue':'', 'src/Help.vue':'',
  })
  assert.deepEqual(await planRoutes(root,[url],['src/Help.vue']),{urls:[url,url+'docs'],affected:[url+'docs']})
})

test('Next app groups, dynamic routes, nested projects, unknown seeds and bounded work',async t=>{
  const root=await fixture(t,{
    'src/app/page.tsx':'', 'src/app/(main)/pricing/page.tsx':'', 'src/app/[id]/page.tsx':'',
    'src/app/api/page.tsx':'', 'src/app/confirm/page.tsx':'','src/app/login/page.tsx':'',
    'other/package.json':'{}', 'other/app/private/page.tsx':''
  })
  assert.deepEqual(await planRoutes(root,[url+'pricing',url,url,'http://localhost:8888/','https://example.com/'],['src/app/page.tsx']),{urls:[url+'pricing',url],affected:[url]})
  assert.equal((await planRoutes(root,[url+'missing'],['src/app/page.tsx'])).affected,null)
  assert.deepEqual(await planRoutes(root,['https://example.com/']),{urls:[],affected:null})
  for(let i=0;i<24;i++) await writeFile(join(root,i+'.html'),'')
  assert.equal((await planRoutes(root,[url])).urls.length,12)
})
