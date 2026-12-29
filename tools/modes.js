// Preferences shared by all reviews in this plugin. Keep review data out of this key.
const modeKey = 'ui-diff:comparison:v1'
const defaultOrder = ['split', 'wipe', 'flip']
const savedModes = localRead(modeKey, window[modeKey]) || {}
const validOrder = Array.isArray(savedModes.order) && savedModes.order.length === defaultOrder.length &&
  defaultOrder.every(id => savedModes.order.includes(id))
let modeOrder = validOrder ? savedModes.order : [...defaultOrder]
let preferredMode = defaultOrder.includes(savedModes.mode) ? savedModes.mode : null

function rememberModes(mode = preferredMode) {
  preferredMode = mode
  const settings = { order: modeOrder, mode }
  if (!localWrite(modeKey, settings)) window[modeKey] = settings
}
function wireModes() {
  const strip = $('views')
  const controls = new Map(all('[data-view]', strip).map(btn => [btn.dataset.view, btn]))
  let move = null, suppressClick = false

  function layout() {
    modeOrder.forEach((id, i) => {
      const button = controls.get(id)
      if (strip.children[i] !== button) strip.insertBefore(button, strip.children[i])
      const key = String(i + 1)
      button.setAttribute('aria-keyshortcuts', key)
      button.querySelector('kbd').textContent = key
      button.title = button.getAttribute('aria-label') + ' (' + key + ')'
    })
  }
  layout()
  function reorder(button, to) {
    const from = modeOrder.indexOf(button.dataset.view)
    if (from === to || to < 0 || to >= modeOrder.length) return
    modeOrder.splice(from, 1)
    modeOrder.splice(to, 0, button.dataset.view)
    layout()
    rememberModes()
    button.focus({ preventScroll: true })
    announce(button.getAttribute('aria-label') + ' · ' + (to + 1) + ' / ' + modeOrder.length)
  }

  strip.addEventListener('keydown', e => {
    const button = e.target.closest('[data-view]')
    if (move || !button || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    reorder(button, modeOrder.indexOf(button.dataset.view) + (e.key === 'ArrowLeft' ? -1 : 1))
  })
  strip.addEventListener('pointerdown', e => {
    if (move || !e.isPrimary || e.button !== 0) return
    suppressClick = false
    const button = e.target.closest('[data-view]')
    if (!button) return
    const items = modeOrder.map(id => controls.get(id))
    const boxes = items.map(el => el.getBoundingClientRect())
    const from = items.indexOf(button)
    move = { button, items, boxes, from, to: from, start: e.clientX, id: e.pointerId, dragging: false }
    button.setPointerCapture(e.pointerId)
  })
  strip.addEventListener('pointermove', e => {
    if (!move || move.id !== e.pointerId) return
    const {button, items, boxes, from, start} = move
    const dx = e.clientX - start
    if (!move.dragging) {
      if (Math.abs(dx) < 5) return
      move.dragging = true
      button.classList.add('moving-mode')
      strip.classList.add('sorting-modes')
    }
    // Use the original slots throughout the drag, even when labels have different widths.
    const box = boxes[from], last = boxes.length - 1
    move.to = boxes.findIndex((b, i) => i === last || e.clientX < (b.right + boxes[i + 1].left) / 2)
    const stride = box.width + boxes[1].left - boxes[0].right
    items.forEach((item, i) => {
      let x = 0
      if (i === from) x = clamp(dx, boxes[0].left - box.left, boxes[last].right - box.right)
      else if (i > from && i <= move.to) x = -stride
      else if (i < from && i >= move.to) x = stride
      item.style.transform = x ? 'translateX(' + x + 'px)' : ''
    })
  })
  function finish(commit) {
    if (!move) return
    const {button, items, to, id, dragging} = move
    move = null
    if (button.hasPointerCapture(id)) button.releasePointerCapture(id)
    if (!dragging) return
    suppressClick = true
    strip.classList.remove('sorting-modes')
    button.classList.remove('moving-mode')
    for (const item of items) item.style.removeProperty('transform')
    if (commit) reorder(button, to)
  }
  strip.addEventListener('pointerup', e => {
    if (move?.id === e.pointerId) finish(true)
  })
  for (const type of ['pointercancel', 'lostpointercapture']) {
    strip.addEventListener(type, e => {
      if (move?.id === e.pointerId) finish(false)
    })
  }
  window.addEventListener('blur', () => finish(false))
  window.addEventListener('resize', () => finish(false))
  window.addEventListener('keydown', e => {
    if (move && e.key === 'Escape') {
      e.preventDefault()
      finish(false)
    }
  }, {capture: true})
  // A pointer drag can synthesize a click. Leave keyboard activation intact.
  strip.addEventListener('click', e => {
    if (suppressClick && e.detail) {
      suppressClick = false
      e.preventDefault()
      e.stopImmediatePropagation()
    }
  }, true)
}
