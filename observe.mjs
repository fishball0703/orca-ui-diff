import { watch } from 'node:fs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { isAbsolute, normalize, sep } from 'node:path'

const run = promisify(execFile)
const maxPaths = 80
const frontend = /\.(?:html?|[cm]?[jt]sx?|vue|svelte|astro|mdx|css|pcss|scss|sass|less|styl|svg|webp|avif|png|jpe?g|gif|ico|woff2?|ttf|otf)$/i
const ignore = new Set(['node_modules', 'coverage', '__pycache__', 'vendor', 'playwright-report', 'test-results', 'storybook-static'])

function candidate(name) {
  if (!name || isAbsolute(name) || !frontend.test(name)) return
  const parts = normalize(name).split(sep)
  if (parts.some(p => p.startsWith('.') || ignore.has(p))) return
  return parts.join('/')
}

// File writes from editors and build tools usually arrive in bursts. Never
// read file contents, and keep only a bounded list of unique paths per burst.
export function observe(root, onChange, onError = () => {}) {
  const pending = new Set()
  let closed = false, timer, watcher
  function stop() {
    closed = true
    clearTimeout(timer)
    pending.clear()
    watcher?.close()
  }
  function fail(error) {
    if (closed) return
    stop()
    onError(error)
  }
  try {
    watcher = watch(root, { recursive: true }, (_, name) => {
      if (closed) return
      const path = candidate(name)
      if (!path) return
      if (pending.size < maxPaths) pending.add(path)
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (closed) return
        const paths = [...pending].sort()
        pending.clear()
        try {
          Promise.resolve(onChange(paths)).catch(onError)
        } catch (error) {
          onError(error)
        }
      }, 500)
    })
    watcher.on('error', fail)
  } catch (error) {
    queueMicrotask(() => fail(error))
  }
  return stop
}

export async function gitChanges(root) {
  // Porcelain paths are relative to the repo, even inside a subfolder.
  // Treat renames as delete + add to keep NUL-delimited records uniform.
  const env = { ...process.env, GIT_OPTIONAL_LOCKS: '0' }
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE']) delete env[key]
  const git = async args => (await run('git', ['-c', 'core.fsmonitor=false', ...args], {
    cwd: root, env, timeout: 4000, maxBuffer: 2 * 1024 * 1024, windowsHide: true,
  })).stdout
  try {
    const prefix = (await git(['rev-parse', '--show-prefix'])).replace(/\r?\n$/, '')
    const output = await git(['status', '--porcelain=v1', '-z', '--no-renames', '--ignore-submodules=all', '--untracked-files=all', '--', '.'])
    const paths = new Set()
    for (const record of output.split('\0')) {
      const file = record.slice(3)
      if (!file.startsWith(prefix)) continue
      const path = candidate(file.slice(prefix.length))
      if (path) paths.add(path)
      if (paths.size === maxPaths) break
    }
    return [...paths].sort()
  } catch {
    return []
  }
}
