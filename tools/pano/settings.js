import { readdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import sharp from 'sharp'
import presets from './presets.json' with { type: 'json' }

export const root = resolve(import.meta.dirname, '../../assets')
export const allowed = id => Object.hasOwn(presets, id) || /^q[0-9a-f]{1,64}$/.test(id)
export const overridePath = id => resolve(import.meta.dirname, 'overrides', id + '.json')

export async function json(path, fallback) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch (e) {
    if (e.code === 'ENOENT' && fallback !== undefined) return fallback
    throw e
  }
}

export async function ids() {
  return (await readdir(resolve(root, 'source'))).filter(f => f.endsWith('.png'))
    .map(f => f.slice(0, -4)).filter(allowed).sort()
}

// Pick a small representative patch of the same sky and ground for polar
// reprojection. Favour the reference latitude's median colour and avoid
// edges of silhouettes in the downsampled image. This supplies a first
// pass only: review the rendered poles before accepting these settings.
async function automatic(bytes) {
  const w = 192, h = 96
  const data = await sharp(bytes).removeAlpha().resize(w, h).raw().toBuffer()
  function patch(y0, pole) {
    const median = [0, 1, 2].map(c => {
      const values = new Uint8Array(w)
      for(let x=0;x<w;x++) values[x] = data[(w*pole + x)*3 + c]
      return values.sort()[w/2]
    })
    let best = Infinity, center
    for(let x0=18;x0<w-17;x0+=5) {
      let loss = 0
      for(let y=y0-8;y<=y0+8;y++) {
        for(let x=x0-17;x<=x0+17;x++) {
          const r2 = ((y-y0)/8)**2 + ((x-x0)/17)**2
          if(r2>=1) continue
          for(let c=0;c<3;c++) {
            const i=(w*y+x)*3+c
            loss+=(1-r2)*((data[i]-median[c])**2+(data[i]-data[i-3])**2)
          }
        }
      }
      if(loss<best) {best=loss; center=[(x0+.5)/w, (y0+.5)/h]}
    }
    return {center, radius:[.089,.083], degrees:20}
  }
  return {overlap:0, horizon:.5, slope:1.05, top:patch(12,5), bottom:patch(83,90)}
}

export async function settingsFor(id, bytes) {
  if(!allowed(id)) throw new Error('Unknown panorama ID')
  const base = Object.hasOwn(presets, id) ? presets[id] : await automatic(bytes)
  const override = await json(overridePath(id), {})
  const value = {...base, ...override, top:{...base.top,...override.top},
    bottom:{...base.bottom,...override.bottom}}
  const valid = (n,lo,hi) => Number.isFinite(n) && n>=lo && n<=hi
  const pair = (arr,lo,hi) => Array.isArray(arr) && arr.length===2 && arr.every(n=>valid(n,lo,hi))
  if(!valid(value.horizon,.325,.675) || !valid(value.slope,.70,1.4) ||
      !valid(value.floor??0,-.18,.18) || ![value.top,value.bottom].every(
        p=>valid(p.degrees,1,48) && pair(p.center,0,1) && pair(p.radius,.001,.499)))
    throw new Error('Invalid projection settings for '+id)
  return value
}
