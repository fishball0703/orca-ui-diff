// Adapted from ui-diff's local store. The panel and browser share one revision.
import { randomBytes } from 'node:crypto'
import * as fs from 'node:fs'
import { join } from 'node:path'

export const limit = 10 * 1024 * 1024
const random = () => randomBytes(32).toString('hex')

function exists(path) {
  const stat = fs.lstatSync(path, { throwIfNoEntry: false });
  if (stat && !stat.isFile()) throw Error("Expected regular file: " + path);
  return !!stat;
}

function atomicWrite(root, path, raw) {
  const tmp = join(root, "." + random());
  const fd = fs.openSync(tmp, "wx", 0o600);
  try {
    try {
      fs.writeFileSync(fd, raw);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, path);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

function object(value, fields) {
  return (
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((k) => Object.hasOwn(value, k))
  );
}
function snapshot(raw, ids) {
  const data = JSON.parse(typeof raw === "string" ? raw : new TextDecoder("utf-8", { fatal: true }).decode(raw));
  if (
    !object(data, ["revision", "entries"]) ||
    !Number.isSafeInteger(data.revision) ||
    data.revision < 0 ||
    !data.entries ||
    typeof data.entries !== "object" ||
    Array.isArray(data.entries)
  )
    throw Error("Invalid review snapshot");
  for (const [id, item] of Object.entries(data.entries)) {
    if (
      !ids.has(id) ||
      !object(item, ["choice", "note"]) ||
      !["", "take", "skip", "revise"].includes(item.choice) ||
      typeof item.note !== "string" ||
      item.note.length > 8000 ||
      /[\ud800-\udfff]/u.test(item.note)
    )
      throw Error("Invalid decision: " + id);
  }
  return data;
}
function read(path, ids) {
  if (fs.statSync(path).size > limit) throw Error("Snapshot too large");
  return snapshot(fs.readFileSync(path), ids);
}

function sameDecisions(old, next) {
  return Object.keys(old).length === Object.keys(next).length &&
    Object.entries(old).every(([id, item]) =>
      next[id]?.choice === item.choice && next[id].note === item.note);
}

function files({ root, legacy, ids }, index, publicIds) {
  const stem = legacy ? "decisions.regions" : "decisions";
  const current = join(root, stem + ".json");
  const previous = join(root, stem + ".previous.json");
  const lock = join(root, ".decisions.lock");
  const localIds = new Map();
  for (const [global, local] of ids) {
    if (publicIds.has(global) || localIds.has(local)) throw Error("Duplicate decision ID");
    publicIds.set(global, { index, local });
    localIds.set(local, global);
  }
  return { root, current, previous, lock, localIds };
}

// Readers and writers continue to share each round's original decisions.json.
// Summing the individual revisions makes a write to *any* round visible to a
// second window, even when it has a different set of rounds in its list.
function collect(parts) {
  const aggregate = { revision: 0, entries: {} };
  const saved = parts.map(({ current, previous, localIds }) => {
    if (!exists(current)) {
      if (exists(previous)) throw Error("Missing decisions.json with existing backup");
      return null;
    }
    const data = read(current, localIds);
    aggregate.revision += data.revision;
    if (!Number.isSafeInteger(aggregate.revision)) throw Error("Invalid review revision");
    for (const [id, item] of Object.entries(data.entries))
      aggregate.entries[localIds.get(id)] = item;
    return data;
  });
  return { saved, aggregate };
}

function save(parts, publicIds, submitted) {
  const { saved, aggregate } = collect(parts);
  if (aggregate.revision !== submitted.revision) return [409, aggregate];
  const entries = parts.map(() => ({}));
  for (const [global, item] of Object.entries(submitted.entries)) {
    const { index, local } = publicIds.get(global);
    entries[index][local] = item;
  }
  const touched = parts.map((_, i) => i).filter(i =>
    !sameDecisions(saved[i]?.entries || {}, entries[i]));
  // A reverted in-flight edit can send an identical payload to reserve a
  // revision. Acknowledge it in one round, never in every round.
  if (!touched.length) touched.push(0);
  const revision = aggregate.revision + touched.length;
  if (!Number.isSafeInteger(revision)) return [400];

  // Check all target files before replacing any. If a later rename fails,
  // restore the earlier files while their original locks are still held.
  const writes = [];
  for (const i of touched) {
    const { root, current, previous, localIds } = parts[i];
    const old = saved[i] || { revision: 0, entries: {} };
    const raw = JSON.stringify({ revision: old.revision + 1, entries: entries[i] });
    if (Buffer.byteLength(raw) > limit) return [413];
    const backup = exists(previous) ? read(previous, localIds) : null;
    writes.push({ root, path: previous, raw: JSON.stringify(old), before: backup },
                { root, path: current, raw, before: saved[i] });
  }
  const done = [];
  try {
    for (const write of writes) {
      atomicWrite(write.root, write.path, write.raw);
      done.push(write);
    }
  } catch (error) {
    for (const { root, path, before } of done.reverse()) {
      if (before) atomicWrite(root, path, JSON.stringify(before));
      else fs.rmSync(path, { force: true });
    }
    throw error;
  }
  return [200, { revision, entries: submitted.entries }];
}

export function feedStore(records) {
  if (!records.length) throw Error("Expected a review");
  const publicIds = new Map();
  const parts = records.map((r, i) => files(r, i, publicIds));
  collect(parts);
  return function sync(raw) {
    const locks = [];
    try {
      if (raw === undefined) return [200, collect(parts).aggregate];
      if (Buffer.byteLength(raw) > limit) return [413];
      let data;
      try { data = snapshot(raw, publicIds); } catch { return [400]; }
      // Claim all represented rounds before checking the aggregate revision.
      // mkdir is non-blocking, so overlapping writers can retry without a deadlock.
      for (const { lock } of parts) {
        fs.mkdirSync(lock, { mode: 0o700 });
        locks.push(lock);
      }
      return save(parts, publicIds, data);
    } catch (error) {
      return [error.code === "EEXIST" ? 503 : 500];
    } finally {
      for (const lock of locks) fs.rmdirSync(lock);
    }
  };
}

export function decisionStore(root, ids, legacy=false) {
  return feedStore([{ root, legacy, ids: new Map(Array.from(ids, id => [id, id])) }]);
}
