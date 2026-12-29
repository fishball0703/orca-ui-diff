// Old pairs share one catalog with the latest edit. Load just the selected
// pixels; a slow response can only paint the image node that requested it.
const archiveCache = new Map();
function archiveSource(key) {
  let pending = archiveCache.get(key);
  if (!pending) {
    pending = typeof loadImage === "function" ? loadImage(key) :
      fetch("image-" + key, {headers:catalogHeader}).then(response => {
        if (!response.ok) throw Error("Missing archive image");
        return response.json();
      });
    archiveCache.set(key, pending);
    if (archiveCache.size > 4) archiveCache.delete(archiveCache.keys().next().value);
  }
  return pending;
}
function showArchived(canvas) {
  for (const img of canvas.querySelectorAll("img[data-archive]")) {
    const key = img.dataset.archive;
    archiveSource(key).then(data => {
      if (img.isConnected) img.src = "data:image/png;base64," + data;
    }).catch(() => {
      archiveCache.delete(key);
      if (img.isConnected) toast("无法读取这张截图，请重新选择记录。");
    });
  }
}

// Coordinates are in original screenshot pixels. Use one shared transform for
// both sides, so neither the comparison mode nor a resize can skew the pair.
let autoFocus = false
function focusedRegion(){
  return current()?.regions?.[0]
}
function resetFocus(){
  autoFocus=!!focusedRegion()
  $('change-focus').hidden=!autoFocus
  $('compare').classList.toggle('desktop-pair',autoFocus && current().device==='desktop')
}
function refocus(){
  if(!focusedRegion())return
  autoFocus=true
  fitWidth=false
  zoom=0
  placeImages()
}
function wireFocus(){
  $('focus-change').onclick=refocus
  $('focus-full').onclick=()=>magnify(0)
}
function positionFocus(width,height,sw,sh,fit){
  const r=focusedRegion()
  if(!r || !autoFocus)return
  // Leave context around the change. The smaller padding at narrow widths
  // keeps the changed control legible. Don't over-enlarge small icons.
  const spareX=Math.min(72,Math.max(24,r.w*0.16))
  const spareY=Math.min(64,Math.max(24,r.h*0.25))
  const maxZoom=Math.max(r.w,r.h)<100?2:1.6
  // Include the adjacent control on narrow screens where a move can look like an insertion.
  const span=Math.max(r.w+2*spareX,Math.min(448,r.w*2.5,width*1.25))
  zoom=clamp(Math.min(width/span,height/(r.h+2*spareY)),fit,maxZoom)
  point=[(r.x+r.w/2)/sw,(r.y+r.h/2)/sh]
}
function syncFocusControls(){
  const control=$('views').querySelector('[data-view="split"]')
  const stacked=getComputedStyle($('compare')).getPropertyValue('--stacked').trim()==='1'
  const name=stacked?'Stacked':'Side by side'
  if(control.getAttribute('aria-label')!==name){
    control.setAttribute('aria-label',name)
    control.title=name+' ('+control.getAttribute('aria-keyshortcuts')+')'
    control.querySelector('span').textContent=name
    control.classList.toggle('stacked',stacked)
  }
  const region=focusedRegion()
  if(!region)return
  press($('focus-change'),autoFocus)
  press($('focus-full'),!autoFocus && !zoom)
}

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

let fitWidth = false,
  metric = null,
  drag = null,
  pointers = new Map(),
  pinch = null;
function fitMode() {
  if (preferredMode) return preferredMode;
  if (current()?.regions?.length && current().device==="desktop" && !prefs[mobile.matches ? "mobileView" : "desktopView"]) return "split";
  const preference = prefs[mobile.matches ? "mobileView" : "desktopView"];
  return ["flip", "wipe", "split"].includes(preference)
    ? preference
    : mobile.matches
      ? "flip"
      : "split";
}
const sideName = (k) => (k ? "After" : "Before");
function switchView(next, keyboard = false) {
  if (!current()?.pair) return;
  const control = $("views").querySelector('[data-view="' + next + '"]');
  if (!control) return;
  rememberModes(next);
  if (view !== next) {
    view = next;
    displayCanvas();
  }
  if (keyboard) control.focus({ preventScroll: true });
  announce(view === "flip" ? "Flip · " + sideName(side) : control.getAttribute("aria-label"));
}
function sideImg(k) {
  const key = current().pair[k],
    img = IMAGES[key];
  return `<img data-side="${k}" width="${img[0]}" height="${img[1]}" alt="${sideName(k) + " · " + html(current().title)}" ${img[2] ? 'src="data:image/png;base64,' + img[2] + '"' : 'data-archive="' + key + '"'} draggable="false">`;
}
function panel(k) {
  const [w, h] = IMAGES[current().pair[k]];
  return `<figure class="panel"><header><span>${sideName(k)}</span><span class="dim">${w} × ${h}</span></header><div class="plane" tabindex="0" role="group" aria-label="${sideName(k)}. Click to zoom.">${sideImg(k)}</div></figure>`;
}
function displayCanvas(changed = false) {
  if (!current()?.pair) return;
  if (changed) resetFocus();
  if (!view || changed) view = fitMode();
  pointers.clear();
  drag = null;
  pinch = null;
  metric = null;
  document.body.classList.remove("dragging");
  const canvas = $("canvas"),
    [w, h] = IMAGES[current().pair[side]];
  canvas.dataset.pane = view;
  canvas.classList.toggle("tall", h > w * 1.14);
  for (const btn of all("[data-view]")) press(btn, view === btn.dataset.view);
  if (view === "split") canvas.innerHTML = panel(0) + panel(1);
  if (view === "flip")
    canvas.innerHTML = `<figure class="panel"><header><div class="flip-choice" role="group" aria-label="Version">
  <button data-side-button="0" aria-pressed="${side === 0}" title="Before">Before</button><button data-side-button="1" aria-pressed="${side === 1}" title="After">After</button></div><span class="flip-hint"><kbd>Space</kbd> to flip</span><span class="dim">${w} × ${h}</span></header>
  <div class="plane" tabindex="0" role="group" aria-label="Screenshot. Space switches versions." aria-keyshortcuts="Space">${sideImg(0)}${sideImg(1)}</div></figure>`;
  if (view === "wipe")
    canvas.innerHTML = `<figure class="panel"><header><span>Before</span><span class="dim">${ICON.MoveHorizontal}</span><span>After</span></header>
 <div class="plane" tabindex="0" role="group" aria-label="Drag the divider to compare">
  <div class="curtain before">${sideImg(0)}</div><div class="curtain after">${sideImg(1)}</div>
  <div class="handle" role="slider" aria-label="Before image share" tabindex="0" aria-valuemin="0" aria-valuemax="100" aria-orientation="horizontal"><span>${ICON.MoveHorizontal}</span></div>
 </div></figure>`;
  if (view === "flip")
    for (const img of all("img", canvas)) img.hidden = Number(img.dataset.side) !== side;
  showArchived(canvas);
  placeImages();
}
function slide(amount) {
  wipe = Math.min(100, Math.max(0, amount));
  const x = wipe + "%",
    handle = $("canvas").querySelector(".handle");
  if (!handle) return;
  handle.setAttribute("aria-valuenow", Math.round(wipe));
  handle.setAttribute("aria-valuetext", Math.round(wipe) + "% before");
  handle.style.left = x;
  $("canvas").querySelector(".before").style.clipPath = "inset(0 " + (100 - wipe) + "% 0 0)";
  $("canvas").querySelector(".after").style.clipPath = "inset(0 0 0 " + x + ")";
}
function flip(k) {
  if (!current()?.pair) return;
  const focused = document.activeElement;
  const canvas = $("canvas");
  side = k;
  if (view !== "flip") {
    rememberModes("flip");
    view = "flip";
    displayCanvas();
  } else {
    const [w, h] = IMAGES[current().pair[side]];
    canvas.querySelector(".dim").textContent = w + " × " + h;
    for (const button of all("[data-side-button]", canvas))
      press(button, +button.dataset.sideButton === side);
    for (const img of all("img", canvas)) img.hidden = +img.dataset.side !== side;
  }
  if (focused.closest("[data-side-button]"))
    canvas.querySelector('[data-side-button="' + side + '"]').focus({ preventScroll: true });
  else if (focused.matches(".plane,.handle"))
    canvas.querySelector(".plane").focus({ preventScroll: true });
  else if (focused.closest("button,[data-view],a,input"))
    $("views").querySelector('[data-view="flip"]').focus({ preventScroll: true });
  announce(sideName(side));
}
const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
function placeImages() {
  if (!current()?.pair || $("compare").hidden || !$("canvas").children.length || !view) return;
  const planes = all(".plane", $("canvas")),
    sizes = current().pair.map((k) => IMAGES[k]);
  const sw = Math.max(...sizes.map((a) => a[0])),
    sh = Math.max(...sizes.map((a) => a[1]));
  const width = Math.min(...planes.map((p) => p.clientWidth)),
    height = Math.min(...planes.map((p) => p.clientHeight));
  if (width < 2 || height < 2) return;
  const pad = mobile.matches ? 16 : 24;
  const fit = Math.max(0.01, Math.min((width - pad) / sw, (height - pad) / sh, 1));
  positionFocus(width,height,sw,sh,fit);
  if (fitWidth) zoom = clamp((width - pad) / sw, fit, 4);
  const scale = zoom ? clamp(zoom, fit, 4) : fit;
  if (scale <= fit + 0.0001) {
    zoom = 0;
    point = [0.5, 0.5];
  }
  const extent = [sw * scale, sh * scale];
  point = point.map((v, i) => {
    const lim = Math.min(0.5, [width, height][i] / extent[i] / 2);
    return clamp(v, lim, 1 - lim);
  });
  metric = { width, height, sw, sh, fit, scale };
  for (const p of planes) {
    p.classList.toggle("can-drag", extent[0] > width || extent[1] > height);
    for (const img of all("img", p)) {
      const [nw, nh] = sizes[+img.dataset.side],
        w = nw * scale,
        h = nh * scale;
      Object.assign(img.style, {
        width: w + "px",
        height: h + "px",
        left: Math.round(width / 2 - point[0] * extent[0]) + "px",
        top: Math.round(height / 2 - point[1] * extent[1]) + "px",
      });
    }
  }
  syncFocusControls();
  if (view === "wipe") slide(wipe);
  press($("width"), fitWidth);
  tip($("width"), fitWidth ? "Fit full image (W)" : "Fit width (W)");
  $("minus").disabled = !zoom;
  $("plus").disabled = zoom >= 4;
  $("size").textContent = (zoom ? "" : "Fit ") + Math.round(scale * 100) + "%";
  tip($("size"), zoom ? "Fit images in view" : "View at " + (fit >= 0.999 ? "200" : "100") + "%");
}
function toggleWidth() {
  autoFocus=false;
  fitWidth = !fitWidth;
  zoom = 0;
  point = [0.5, 0];
  placeImages();
}
function magnify(value, x = 0, y = 0) {
  autoFocus=false;
  fitWidth = false;
  if (!metric) return;
  const { sw, sh, fit, scale } = metric,
    next = value ? clamp(value, fit, 4) : fit;
  point = [
    point[0] + (x / sw) * (1 / scale - 1 / next),
    point[1] + (y / sh) * (1 / scale - 1 / next),
  ];
  zoom = next;
  placeImages();
}
function fitOrZoom(x, y) {
  magnify(zoom ? 0 : metric?.fit >= 0.999 ? 2 : 1, x, y);
}
function pan(x, y) {
  autoFocus=false;
  if (!metric) return;
  point = [point[0] + x / metric.sw / metric.scale, point[1] + y / metric.sh / metric.scale];
  placeImages();
}
function toggleWide(state = !isWide()) {
  const main = $("main");
  if (state && (!current()?.pair || isWide())) return;
  if (drawerSize.matches && document.body.classList.contains("drawer")) drawer(false, false);
  if (!state && !isWide()) return;
  main.classList.toggle("inspect", state);
  for (const id of ["nav", "heading", "dock", "rail"]) $(id).inert = state;
  $("expand").innerHTML = state ? ICON.Minimize2 : ICON.Maximize2;
  tip($("expand"), state ? "Exit full screen (Esc)" : "Full screen (F)");
  $(state ? "leave" : "expand").focus({ preventScroll: true });
  placeImages();
}
function gesturePoint() {
  const [a, b] = [...pointers.values()];
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
  };
}
function initImages() {
  const here = $("canvas");
  new ResizeObserver(placeImages).observe(here);
  document.fonts.ready.then(placeImages);
  $("views").onclick = (e) => {
    const btn = e.target.closest("[data-view]");
    if (!btn) return;
    switchView(btn.dataset.view);
  };
  here.onclick = (e) => {
    const el = e.target.closest("[data-side-button]");
    if (el) flip(+el.dataset.sideButton);
  };
  here.addEventListener("pointerdown", (e) => {
    const p = e.target.closest(".plane");
    if (!p || e.button !== 0 || !metric) return;
    const handle = e.target.closest(".handle");
    p.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      pinch = { ...gesturePoint(), scale: metric.scale };
      drag = null;
      return;
    }
    drag = { p, x: e.clientX, y: e.clientY, initial: [...point], handle, slid: false };
    if (handle) handle.focus({ preventScroll: true });
  });
  here.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId) || !metric) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size === 2) {
      const g = gesturePoint(),
        box = e.target.getBoundingClientRect();
      magnify(
        (metric.scale * g.d) / pinch.d,
        g.x - box.left - box.width / 2,
        g.y - box.top - box.height / 2,
      );
      pan(pinch.x - g.x, pinch.y - g.y);
      pinch = g;
    } else if (drag) {
      const box = drag.p.getBoundingClientRect();
      if (drag.handle) {
        slide((100 * (e.clientX - box.left)) / box.width);
        return;
      }
      const x = e.clientX - drag.x,
        y = e.clientY - drag.y;
      if (!drag.slid && Math.abs(x) + Math.abs(y) < 4) return;
      drag.slid = true;
      point = drag.initial;
      pan(-x, -y);
      document.body.classList.add("dragging");
    }
  });
  function release(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (!pinch && drag && !drag.slid && !drag.handle && e.type === "pointerup") {
      const r = drag.p.getBoundingClientRect();
      fitOrZoom(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2);
    }
    pinch = null;
    drag = null;
    document.body.classList.remove("dragging");
  }
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"])
    here.addEventListener(name, release);
  here.addEventListener(
    "wheel",
    (e) => {
      if (autoFocus || !metric || !zoom || e.ctrlKey || e.metaKey) return;
      const before = [...point];
      pan(e.deltaX || (e.shiftKey && e.deltaY) || 0, e.shiftKey ? 0 : e.deltaY);
      if (point.some((v, i) => v !== before[i])) e.preventDefault();
    },
    { passive: false },
  );
  here.onkeydown = (e) => {
    const handle = e.target.closest(".handle");
    if (handle) {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      slide(
        e.key === "Home"
          ? 0
          : e.key === "End"
            ? 100
            : wipe + (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 1 : 5),
      );
    } else if (!e.target.matches(".plane")) return;
    else if (e.key === "Enter") {
      e.preventDefault();
      fitOrZoom();
    } else if (e.key.startsWith("Arrow") && zoom) {
      e.preventDefault();
      e.stopPropagation();
      pan(
        (e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0) * 40,
        (e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0) * 40,
      );
    }
  };
  $("width").onclick = toggleWidth;
  $("size").onclick = () => fitOrZoom();
  wireFocus();
  wireModes();
  $("minus").onclick = () => magnify(metric.scale / 1.4);
  $("plus").onclick = () => magnify(metric.scale * 1.4);
  $("expand").onclick = () => toggleWide();
  $("leave").onclick = () => toggleWide(false);
}
