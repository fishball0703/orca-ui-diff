'use strict'

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { join, resolve } = require('node:path')
const { pathToFileURL } = require('node:url')
const { chromium } = require('playwright')

const plugin = resolve(__dirname, '..', process.env.VC_PANEL_DIR || '.')
const panel = pathToFileURL(join(plugin, 'panel/index.html')).href

async function checkLayout(page, width, mode) {
  const issues = await page.evaluate(() => {
    const result = []
    if (document.documentElement.scrollWidth > innerWidth) result.push('document overflow')
    // Body overflow can be hidden while e.g. Previous covers the note button.
    const controls = '#summary,#views button,#expand,#votes button,#actions .previous,#next'
    for (const el of document.querySelectorAll(controls)) {
      const box = el.getBoundingClientRect()
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
      if (box.x < -1 || box.right > innerWidth + 1 || !el.contains(hit)) {
        result.push(el.id || el.title || el.textContent)
      }
    }
    return result
  })
  assert.deepEqual(issues, [], width + 'px ' + mode + ' controls outside panel or covered: ' + issues)
}

test('ui-diff in Orca: three modes, responsive layout, persisted decisions and notes', {timeout:60000}, async t => {
  assert.ok(process.env.TMPDIR, 'Use an independent TMPDIR test directory')
  const root = await fs.mkdtemp(join(process.env.TMPDIR, 'panel-review-test-'))
  const { startViewer, reviewHandlers } = await import(pathToFileURL(join(plugin, 'review.mjs')).href)
  let browser, child
  t.after(async () => {
    await browser?.close()
    child?.kill()
    await fs.rm(root, {recursive:true, force:true})
  })

  // Never use the plugin's persistent demo directory for test decisions.
  const fixture = join(plugin, 'demo-review')
  const rows = JSON.parse(await fs.readFile(join(fixture,'review.json'),'utf8'))
  for (const name of ['review.json', ...rows.flatMap(r => [r.before,r.after])]) {
    await fs.copyFile(join(fixture,name), join(root,name))
  }
  const url = await startViewer(root, p => { child=p }, {panelOnly:true})
  const model = {
    ready:true, busy:false, demo:true, paused:false, review:url, version:1,
    sampleQueue:true, variant:'first', title:'Folio 套餐页', error:'',
    files:['pricing.html'], views:[], time:Date.now(), reason:'示例对比'
  }
  const calls = new Map([['view', () => model], ['project', () => ({name:'Example'})]])
  reviewHandlers({panels:{handle:(name,fn) => calls.set(name,fn)}}, (version, forSync) =>
    ({url, version:forSync && version === model.version - 1 ? version : model.version}))

  browser = await chromium.launch()
  const errors = []
  async function openPanel() {
    // A new browser context cannot see decisions cached by a previous panel.
    const page = await browser.newPage({viewport:{width:707,height:1020}, colorScheme:'dark'})
    page.setDefaultTimeout(5000)
    page.on('pageerror', err => errors.push(err.message))
    await page.exposeFunction('bridge', (name, input) => {
      assert.ok(calls.has(name), 'Unexpected worker request: ' + name)
      return calls.get(name)(input)
    })
    await page.addInitScript(() => {
      const listeners = new Map()
      const on = (event,fn) => {
        listeners.set(event,fn)
        return () => listeners.delete(event)
      }
      window.orca = {plugin:{request:window.bridge,on},on,theme:{colorScheme:'dark'}}
      window.sendState = value => listeners.get('visual.state')(value)
    })
    await page.goto(panel)
    await page.waitForSelector('#canvas img:visible')
    await page.waitForSelector('#save:has-text("Saved locally")')
    return page
  }

  const sorting = await openPanel()
  const mode = id => sorting.locator('#views [data-view="' + id + '"]')
  const order = () => sorting.locator('#views [data-view]').evaluateAll(ns =>
    ns.map(b => [b.dataset.view,b.querySelector('kbd').textContent,b.getAttribute('aria-keyshortcuts')]))
  const sliderFirst = [['wipe','1','1'],['split','2','2'],['flip','3','3']]
  assert.equal(await sorting.locator('#queue time').count(),0, 'No synthetic times for the demo')
  await mode('split').click()
  await mode('wipe').dragTo(mode('split'))
  assert.deepEqual(await order(),sliderFirst)
  assert.equal(await sorting.locator('#canvas').getAttribute('data-pane'),'split')
  assert.equal(await mode('wipe').getAttribute('title'),'Slider (1)')
  await sorting.keyboard.press('1')
  await sorting.waitForSelector('#canvas[data-pane=wipe] img:visible')
  await mode('flip').press('Alt+ArrowLeft')
  assert.deepEqual(await order(),[['wipe','1','1'],['flip','2','2'],['split','3','3']])
  await mode('flip').press('Alt+ArrowRight')
  const destination = await mode('wipe').boundingBox()
  await mode('flip').hover()
  await sorting.mouse.down()
  await sorting.mouse.move(destination.x + destination.width/2,destination.y + destination.height/2,{steps:4})
  await sorting.waitForSelector('#views.sorting-modes')
  await sorting.keyboard.press('Escape')
  await sorting.mouse.up()
  assert.deepEqual(await order(),sliderFirst)
  await sorting.reload()
  await sorting.waitForSelector('#canvas[data-pane=wipe] img:visible')
  await sorting.setViewportSize({width:390,height:844})
  assert.deepEqual(await order(),sliderFirst)
  await sorting.keyboard.press('2')
  await sorting.waitForSelector('#canvas[data-pane=split] img:visible')
  await sorting.close()

  const page = await openPanel()
  assert.equal(await page.locator('#nav header h1').textContent(), 'UI Diff')
  assert.equal(await page.locator('#nav header a, #nav .brand-mark').count(), 0)
  assert.deepEqual(await page.locator('#queue [data-row]').evaluateAll(els => els.map(el => el.dataset.row)), ['UI-01','UI-02','UI-03'])
  assert.equal(await page.locator('#total').textContent(), '0 of 3 reviewed')
  for (const width of [219,390,707,1280]) {
    await page.setViewportSize({width,height:900})
    for (const mode of ['wipe','flip','split']) {
      await page.locator('[data-view="' + mode + '"]').click()
      await page.waitForSelector('#canvas[data-pane="' + mode + '"] img:visible')
      await checkLayout(page,width,mode)
      if (mode === 'wipe') {
        const handle = page.locator('.handle')
        await handle.press('Home')
        await handle.press('ArrowRight')
        assert.equal(await handle.getAttribute('aria-valuenow'), '5')
        await handle.press('Shift+ArrowRight')
        assert.equal(await handle.getAttribute('aria-valuenow'), '6')
      } else if (mode === 'flip') {
        for (const side of ['0','1']) {
          await page.locator('[data-side-button="' + side + '"]').click()
          assert.equal(await page.locator('#canvas img:visible').getAttribute('data-side'),side)
        }
      } else {
        assert.equal(await page.locator('#canvas img:visible').count(),2)
        await page.waitForFunction(() => [...document.querySelectorAll('#canvas img')].every(img => img.naturalWidth > 0))
      }
    }
  }

  const note = '请保留两侧白色按钮。'
  for (const [i,choice] of ['take','revise','skip'].entries()) {
    assert.equal(await page.locator('#title').textContent(),rows[i].title)
    await page.locator('[data-choice="' + choice + '"]').click()
    if (choice === 'revise') {
      await page.locator('#note').fill(note)
      await page.locator('#done').click()
    }
    await page.waitForSelector('#save:has-text("Saved locally")')
    await page.locator('#next').click()
  }
  await page.waitForSelector('#dialog[open] .decided [data-link="UI-02"]')
  assert.equal(await page.locator('.decided [data-link]').count(),3)
  assert.equal(await page.locator('.decided [data-link="UI-02"] p').textContent(),note)
  await page.close()
  const saved = JSON.parse(await fs.readFile(join(root,'decisions.json'),'utf8'))
  assert.deepEqual(saved.entries, {
    'UI-01':{choice:'take',note:''},
    'UI-02':{choice:'revise',note},
    'UI-03':{choice:'skip',note:''}
  })
  const reopened = await openPanel()
  assert.equal(await reopened.locator('#total').textContent(),'3 of 3 reviewed')
  await reopened.locator('#next').click()
  assert.equal(await reopened.locator('#note').inputValue(),note)
  assert.equal(await reopened.locator('[data-choice="revise"]').getAttribute('aria-pressed'),'true')

  // A new capture must leave the current note intact until it has been saved.
  const edited = note + '再检查一下手机端。'
  if (await reopened.locator('#note').isHidden()) await reopened.locator('#feedback').click()
  await reopened.locator('#note').fill(edited)
  model.version++
  await reopened.evaluate(state => window.sendState(state), model)
  await reopened.waitForSelector('#pending')
  assert.equal(await reopened.locator('#note').inputValue(),edited)
  await reopened.locator('#done').click()
  await reopened.waitForSelector('#save:has-text("Saved locally")')
  await reopened.locator('#pending').click()
  await reopened.waitForSelector('#pending', {state:'hidden'})
  await reopened.waitForSelector('#save:has-text("Saved locally")')
  assert.equal(JSON.parse(await fs.readFile(join(root,'decisions.json'),'utf8')).entries['UI-02'].note,edited)

  calls.set('change',() => ({actionError:'仅允许本机地址'}))
  assert.equal(await reopened.locator('#plugin-tools,#project-source,#full-review').count(),0)
  await reopened.locator('#demo-connect').click()
  await reopened.locator('#url').fill('https://example.org/')
  await reopened.locator('#record').click()
  await reopened.waitForSelector('#problem:has-text("仅允许本机地址")')
  await reopened.keyboard.press('Escape')
  await reopened.waitForSelector('#source-dialog', {state:'hidden'})
  await reopened.evaluate(state => window.sendState({...state,version:1,error:'stale'}), model)
  assert.ok(await reopened.locator('#canvas').isVisible())
  assert.deepEqual(errors,[])
})
