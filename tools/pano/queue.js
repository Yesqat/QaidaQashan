// Run once after a batch, or leave --watch running while images arrive.
import { resolve } from 'node:path'
import { stat,readFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { render } from './export.js'
import { ids,root,overridePath } from './settings.js'
import { startReviewer } from '../check/sheets.mjs'

const sheets = resolve(root,'../qa/sheets')
const watch = process.argv.includes('--watch')
const seen = new Map()
let reviewer=null, frames=0, last=0, stopped=false
process.on('SIGINT',()=>{ stopped=true })
process.on('SIGTERM',()=>{ stopped=true })

async function changed(path) {
  return stat(path).then(s=>s.mtimeMs,err=>{
    if(err.code==='ENOENT') return 0
    throw err
  })
}

async function closeViewer() {
  if(reviewer) await reviewer.close().catch(()=>{})
  reviewer = null
  frames = 0
}

async function scan() {
  for(const id of await ids()) {
    if(stopped) break
    const source=resolve(root,'source',id+'.png')
    const key=[await changed(source),await changed(overridePath(id))].join('/')
    const old=seen.get(id)
    const state = old?.key===key ? old : {key, failures:0}
    if(state.success || state.failures>=3) continue
    seen.set(id,state)
    try {
      const meta=await render(id,{skipFresh:true})
      const hash=meta.exports.desktop.sha256
      const existing=await readFile(resolve(sheets,id+'.sha256'),'utf8').catch(()=>'')
      if(hash!==existing.trim() || !await changed(resolve(sheets,id+'.jpg'))) {
        reviewer ??= await startReviewer()
        await reviewer.render(id)
        last=Date.now()
        if(++frames>=12) await closeViewer()
      }
      state.success=true
    } catch(err) {
      console.error(id, 'attempt', ++state.failures, err.message)
      await closeViewer()
      if(!watch) process.exitCode=1
    }
  }
}

console.log('Panorama queue', watch?'watch':'batch', process.pid)
try {
  do {
    await scan()
    if (Date.now()-last>120000) await closeViewer()
    if (watch && !stopped) await sleep(3000)
  } while(watch && !stopped)
} finally { await closeViewer() }
