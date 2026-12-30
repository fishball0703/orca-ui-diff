// One optional, user-local location override for external disks. A clean install
// needs no configuration and never writes generated files in the current project.
import { readFileSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, isAbsolute, dirname, basename } from 'node:path'
const home=homedir()
const mac=process.platform==='darwin'
const support=join(mac?join(home,'Library/Application Support'):process.env.APPDATA||join(home,'.config'),'Orca UI Diff')
let config={}
try {config=JSON.parse(readFileSync(join(support,'paths.json'),'utf8'))}
catch(e){if(e.code!=='ENOENT')throw Error('无法读取 UI Diff 的本地存储配置。')}
const absolute=v=>typeof v==='string' && isAbsolute(v)?v:null
// macOS TMPDIR often starts with /var while the viewer validates /private/var.
// Canonicalize the configured root, not individual sessions inside it.
function canonical(path){
  try{return realpathSync(path)}
  catch(e){
    if(e.code!=='ENOENT' || dirname(path)===path)throw e
    return join(canonical(dirname(path)),basename(path))
  }
}
export const data=canonical(absolute(process.env.UI_DIFF_HOME)||absolute(config.data)||join(support,'data'))
export const childEnv={
  TMPDIR:absolute(process.env.UI_DIFF_TMP)||absolute(config.tmpdir)||join(data,'tmp'),
  PLAYWRIGHT_BROWSERS_PATH:absolute(process.env.PLAYWRIGHT_BROWSERS_PATH)||absolute(config.browsersPath)||undefined
}
