// One optional, user-local location override for external disks. A clean install
// needs no configuration and never writes generated files in the current project.
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, isAbsolute } from 'node:path'
const home=homedir()
const mac=process.platform==='darwin'
const support=join(mac?join(home,'Library/Application Support'):process.env.APPDATA||join(home,'.config'),'Orca UI Diff')
let config={}
try {config=JSON.parse(readFileSync(join(support,'paths.json'),'utf8'))}
catch(e){if(e.code!=='ENOENT')throw Error('无法读取 UI Diff 的本地存储配置。')}
const absolute=v=>typeof v==='string' && isAbsolute(v)?v:null
export const data=absolute(process.env.UI_DIFF_HOME)||absolute(config.data)||join(support,'data')
export const childEnv={
  TMPDIR:absolute(process.env.UI_DIFF_TMP)||absolute(config.tmpdir)||join(data,'tmp'),
  PLAYWRIGHT_BROWSERS_PATH:absolute(process.env.PLAYWRIGHT_BROWSERS_PATH)||absolute(config.browsersPath)||undefined
}
