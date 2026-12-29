import { createHash } from "node:crypto";
import { existsSync,openSync,closeSync,readSync,lstatSync, readFileSync, realpathSync } from "node:fs";
import { extname, isAbsolute, relative, resolve, sep } from "node:path";
import png from "../vendor/pngjs/lib/png.js";
import visual from "../visual-context.cjs";

const asset = (name) =>
  readFileSync(new URL(name, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const sha = (data) => createHash("sha256").update(data).digest("hex");

// Keep ui-diff’s portable ASCII JSON format for stable keys and safe HTML embedding.
function payload(data) {
  return JSON.stringify(data).replace(
    /[<\x7f-\uffff]/g,
    (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
  );
}

const limit = 48 * 1024 * 1024;
function screenshot(folder, name, images, budget) {
  const file = realpathSync(resolve(folder, name));
  const local = relative(folder, file);
  if (isAbsolute(local) || local.split(sep)[0] === ".." || extname(file).toLowerCase() !== ".png")
    throw Error("Expected a PNG inside the review folder: " + name);
  if (budget.files.has(file)) return budget.files.get(file);
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.size > 36 * 1024 * 1024)
    throw Error("审阅图片无效或过大。");
  // Archive rows need only the dimensions until the user selects a pair.
  // No filesystem path is sent to either frontend.
  // A capture owns an immutable directory. Use the same file identity for
  // embedded and lazy images so a newer round cannot invalidate a backup.
  const identity = sha(JSON.stringify([file,stat.size,stat.mtimeMs]));
  if (budget.assets) {
    const raw = Buffer.alloc(24);
    const fd = openSync(file,"r");
    try {
      if (readSync(fd,raw,0,24,0)!==24 || raw.toString("hex",0,16)!=="89504e470d0a1a0a0000000d49484452")
        throw Error("Invalid archived screenshot");
    } finally { closeSync(fd); }
    const key = identity;
    images[key] = [raw.readUInt32BE(16),raw.readUInt32BE(20),null];
    budget.assets.set(key,{file,size:stat.size,mtimeMs:stat.mtimeMs});
    budget.files.set(file,{key,identity});
    return budget.files.get(file);
  }
  const raw = readFileSync(file);
  if (raw.length < 33 || raw.toString("hex", 0, 16) !== "89504e470d0a1a0a0000000d49484452")
    throw Error("Invalid PNG: " + name);
  const key = sha(raw);
  if (!images[key]) {
    budget.bytes += 4 * Math.ceil(raw.length / 3);
    if (budget.bytes > limit) throw Error("审阅图片超出 48 MB，请减少页面或缩小截图范围。");
    images[key] = [raw.readUInt32BE(16), raw.readUInt32BE(20), raw.toString("base64")];
  }
  budget.files.set(file,{key,identity});
  return budget.files.get(file);
}

// Export-only metadata is outside the catalog digest. An upgrade must not
// invalidate saved picks, pending notes or the current selection.
function copyDetail(item) {
  const info = {};
  const path = typeof item.path === "string" && item.path.split(/[?#]/)[0];
  if (path && /^\/(?![\/\\])/.test(path) && path.length <= 512 && !/[\x00-\x20\x7f\u2028-\u202e\u2066-\u2069]/.test(path))
    info.path = path;
  for (const field of ["element", "before", "after"]) {
    const value = item.context?.[field];
    if (typeof value === "string" && value.length <= 180 && !/[\x00-\x1f\x7f\u2028-\u202e\u2066-\u2069]/.test(value))
      info[field] = value;
  }
  return info;
}

export function build(folder,legacy=false,assets=null) {
  const file = resolve(folder, legacy ? "review.regions.json" : "review.json");
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.size > limit) throw Error("审阅清单无效或过大。");
  const manifest = JSON.parse(readFileSync(file, "utf8"));
  const budget = { assets, bytes: 0, files: new Map() };
  if (!Array.isArray(manifest) || !manifest.length)
    throw Error("Expected a nonempty review.json array");
  const images = {},
    areas = new Map(),
    ids = new Set();
  const details = Object.create(null), bindings = Object.create(null);
  let lastPair, frames;
  const rows = manifest.map((item, i) => {
    const automatic = ["desktop","mobile"].includes(item?.device);
    const required = ["id", "title", "area", "type", "before", "after"];
    if (!automatic || item.caption !== "") required.push("caption");
    for (const field of required)
      if (typeof item?.[field] !== "string" || !item[field].trim())
        throw Error("Missing " + field + " at row " + (i + 1));
    const { id, title, area, type, caption } = item;
    if (!/^[A-Z0-9][A-Z0-9-]{0,31}$/.test(id) || ids.has(id))
      throw Error("Invalid or duplicate ID: " + id);
    ids.add(id);
    if (!["fix", "polish"].includes(type)) throw Error(id + " needs type fix or polish");
    const files = [item.before, item.after].map((name) => screenshot(folder, name, images, budget));
    const pair = files.map(f => f.key);
    if (pair[0] === pair[1]) throw Error(id + " has identical screenshots");
    if ([0, 1].some((i) => images[pair[0]][i] !== images[pair[1]][i]))
      throw Error(id + " needs matching screenshot dimensions");
    if (!areas.has(area)) areas.set(area, String(areas.size));
    const regions = item.regions ?? [];
    const [width, height] = images[pair[0]];
    if (!Array.isArray(regions) || !regions.every((r) =>
        r && [r.x,r.y,r.w,r.h].every(Number.isSafeInteger) &&
        r.x >= 0 && r.y >= 0 && r.w > 0 && r.h > 0 &&
        r.x + r.w <= width && r.y + r.h <= height))
      throw Error(id + " has invalid change regions");
    // The owning manifest distinguishes workspaces, rounds and baselines.
    // Keep absolute paths private and leave the existing local storage key intact.
    bindings[id] = sha(payload([file,id,title,area,item.path,item.device,regions,files.map(f => f.identity)]));
    if (automatic) {
      const info = copyDetail(item);
      // Only older, already embedded pairs lack capture context. Do not
      // fetch the archive or replay a live page to infer historical DOM.
      if (!assets && item.context === undefined && regions.length === 1 &&
          width * height <= 12000000 && width <= 2560 && height <= 16000) {
        const key = pair.join(":");
        if (lastPair !== key) {
          lastPair = key;
          frames = null;
          try { frames = pair.map(k => png.PNG.sync.read(Buffer.from(images[k][2], "base64"))); }
          catch { /* Nonessential evidence. Retain the original title and region. */ }
        }
        if (frames) Object.assign(info, visual.appearance(frames[0],frames[1],regions[0]));
      }
      if (Object.keys(info).length) details[id] = info;
    }
    const row = {
      id,
      title,
      caption,
      topic: areas.get(area),
      pair,
      regions,
      ...(automatic ? {device:item.device} : {}),
      priority: type === "fix" ? "p0" : "p1",
    };
    for (const field of ["confidence", "risk"]) {
      if (!Object.hasOwn(item, field)) continue;
      const value = item[field];
      if (!Number.isInteger(value) || value < 0 || value > 100)
        throw Error(id + " needs an integer " + field + " from 0 to 100");
      row[field] = value;
    }
    return row;
  });
  const data = { rows, topics: Array.from(areas, ([name, id]) => [id, name]) };
  const digest = sha(payload(data));
  const DATA = payload({ ...data, key: digest, details, bindings });
  const IMAGES = payload(images);
  if (DATA.length + IMAGES.length + 19 > limit) throw Error("审阅数据超出大小限制。");
  return { DATA, IMAGES, ids, digest };
}

// Each source has its own UI-01 and its own notes. Number the display
// rows globally but keep local IDs for reading and writing their decisions.
export function buildFeed(sources,latest,legacy) {
  const assets=new Map(), parts=[], rows=[], images={}, areas=new Map();
  const details=Object.create(null), bindings=Object.create(null);
  for(const [index,source] of sources.entries()){
    const root=realpathSync(source.root);
    if(root!==source.root)throw Error("无效的对比目录。");
    const oldFormat=index===0?legacy:existsSync(resolve(root,"review.regions.json"));
    let catalog;
    try{catalog=index===0?latest:build(root,oldFormat,assets);}
    catch(e){if(index===0)throw e;continue;}
    const data=JSON.parse(catalog.DATA), topics=new Map(data.topics), ids=new Map();
    Object.assign(images,JSON.parse(catalog.IMAGES));
    for(const [i,row] of data.rows.entries()){
      const name=topics.get(row.topic);
      if(!areas.has(name))areas.set(name,String(areas.size));
      const id="UI-"+String(source.start+i).padStart(2,"0");
      ids.set(id,row.id);
      bindings[id]=sha("feed:"+data.bindings[row.id]);
      if(data.details?.[row.id])details[id]=data.details[row.id];
      rows.push({...row,id,topic:areas.get(name),fresh:index===0,time:source.time});
    }
    parts.push({root,legacy:oldFormat,ids});
  }
  const data={rows,topics:Array.from(areas,([name,id])=>[id,name]),feed:true};
  const digest=sha(payload(data));
  return {DATA:payload({...data,key:digest,details,bindings}),IMAGES:payload(images),digest,assets,parts};
}

export function render({ DATA, IMAGES }) {
  const parts = {
    DATA, IMAGES,
    ICONS: asset("icons.json"),
    CSS: asset("review.css"),
    LICENSE: asset("NOTICE")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#x27;"),
    CODE: ["core", "store", "queue", "compare", "actions"]
      .map((name) => asset(name + ".js"))
      .join("\n"),
  };
  return asset("review.html").replace(/%%([A-Z]+)%%/g, (_, key) => parts[key]);
}
