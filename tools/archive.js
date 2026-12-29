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
