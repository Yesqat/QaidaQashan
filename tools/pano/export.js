// Offline correction of ImageGen latitude/longitude panoramas.
import sharp from 'sharp'
import { mkdir, readFile, writeFile, stat, rename } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { periodic, fade, clamp, mix, rgb } from './seam.js'
import { root, ids, allowed, json, settingsFor } from './settings.js'

const W = 4096, H = W / 2
const hash = bytes => createHash('sha256').update(bytes).digest('hex')

// The generated cloud/soil patterns are not necessarily radial at the poles.
// Use the original environment's material, mapping it onto horizontal planes
// around the camera. A direction (theta, phi) intersects a plane at radius
// tan(phi) * height, with phi the angular distance from the corresponding pole.
function reproject(image, low, { horizon, slope, top, bottom, table, facade, floor = 0, floorSector }) {
  const out = Buffer.alloc(W * H * 3)
  for (let y = 0; y < H; y++) {
    const v = y / (H - 1)
    const mid = v - .5
    const source = mix(mid * slope + horizon, v, fade((Math.abs(mid) - .15) / .33))
      + floor * fade((v - .60) / .24)
    const d = Math.min(v, 1 - v) * 180
    const { center, radius, degrees } = v < .5 ? top : bottom
    const relative = d / degrees
    const dc = 1 - fade((relative - .17) / .8)
    const ac = 1 - fade((relative - .53) / .47)
    const r = Math.tan(Math.PI * d / 180) / Math.tan(Math.PI * degrees / 180)
    for (let x = 0; x < W; x++) {
      const theta = 2 * Math.PI * (x + .5) / W
      let sampleRow = source
      if (floorSector && v > .6) {
        const distance = Math.abs(x / W - floorSector[0])
        sampleRow -= floorSector[2] * fade((v - .60) / .26) * (1 - fade(distance / floorSector[1]))
      }
      if (facade && v < .5) {
        // Project the sampled roofline onto a vertical plane.
        const u = x / W, along = clamp(u, facade.left, facade.right)
        const d = along - facade.left
        const roof = .249 + .053 * d + 1.39 * d * d
        const distance = Math.cos(2 * Math.PI * (along - facade.center))
        const factor = Math.tan(Math.PI * (horizon - roof)) / (.87 * distance)
        const corrected = horizon + Math.atan(Math.tan(mid * Math.PI) * factor) / Math.PI
        const influence = (1 - fade(Math.abs(u - along) / .11)) * fade((v - .05) / .16)
        sampleRow = mix(source, corrected, influence)
      }
      if (table && v > .5) {
        // Vertical-plane perspective on the table's near edge. In a sphere,
        // a straight horizontal object subtends angle atan(h/d * cos(azimuth)).
        const dx = Math.abs(x / W - table.center), extent = Math.min(1, dx / table.halfWidth)
        const cosine = Math.cos(2 * Math.PI * extent * table.halfWidth)
        const rim = .5 + Math.atan(1.12 * cosine) / Math.PI
        const foot = .5 + Math.atan(2.10 * cosine) / Math.PI
        const rimY = mix(.801, .766, extent * extent)
        const at = v < rim ? mix(horizon, rimY, (v - .5) / (rim - .5))
          : v < foot ? mix(rimY, .954, (v - rim) / (foot - rim))
          : mix(.954, 1, (v - foot) / (1 - foot))
        const influence = 1 - fade((dx - table.halfWidth) / .105)
        sampleRow = mix(source, at, influence * fade((v - .5) / .175))
      }
      const y0 = clamp(sampleRow * (H - 1), 0, H - 1)
      const i0 = 3 * (Math.floor(y0) * W + x)
      const i1 = Math.min(i0 + W * 3, (W * (H - 1) + x) * 3)
      const dest = 3 * (y * W + x)
      const underTable = table && v > .72 && Math.abs(x / W - table.center) < .28
      if (relative >= 1 && !underTable) {
        for (let c = 0; c < 3; c++)
          out[dest + c] = Math.round(mix(image[i0 + c], image[i1 + c], y0 % 1))
        continue
      }
      const patchR = table && v > .5 ? r * .71 : r
      const px = (1 + center[0] + patchR * Math.sin(theta) * radius[0]) % 1 * W
      const py = clamp((center[1] + patchR * Math.cos(theta) * radius[1]) * H, 0, H - 2)
      const p = 3 * (Math.floor(py) * W + Math.floor(px))
      const step = Math.floor(px) === W - 1 ? 3 * (1 - W) : 3
      const sample = (field, idx) => mix(mix(field[idx], field[idx + step], px % 1),
        mix(field[idx + 3 * W], field[idx + 3 * W + step], px % 1), py % 1)
      for (let c = 0; c < 3; c++) {
        const base = mix(image[i0+c], image[i1+c], y0 % 1)
        const baseLow = mix(low[i0+c], low[i1+c], y0 % 1)
        const patchLow = sample(low, p+c)
        const edge = table ? fade((Math.abs(x / W - table.center) - .162) / .03) : 0
        const moved = underTable ? fade((sampleRow - .951 + .117 * edge) / .018)
          * fade((.28 - Math.abs(x / W - table.center)) / .06) * fade((v - .72) / .06) : 0
        const edgeOfGround = floor && fade((sampleRow - .953) / .023) * fade((1 - relative) * 13)
        const value = mix(baseLow, patchLow, Math.max(moved * .42, edgeOfGround * .89, dc)) +
          mix(base - baseLow, sample(image, p+c) - patchLow, Math.max(ac, moved, edgeOfGround))
        out[dest+c] = Math.round(clamp(value, 0, 255))
      }
    }
  }
  return out
}

async function save(path, content) {
  const temp = path+'.'+process.pid+'.part'
  await writeFile(temp,content)
  await rename(temp,path)
}

export async function render(id, {compare=false, skipFresh=false} = {}) {
  if (!allowed(id)) throw new Error('Unknown panorama ID')
  const dir = resolve(root, 'web', id)
  await mkdir(dir, { recursive: true })
  const bytes = await readFile(resolve(root, 'source', id + '.png'))
  const settings = await settingsFor(id, bytes)
  const previous = await json(resolve(dir,'metadata.json'), {})
  const encoders = [['desktop', W, 91], ['mobile', W / 2, 87], ['preview', 480, 72]]
  const same = previous.source?.sha256===hash(bytes) &&
    JSON.stringify(previous.settings)===JSON.stringify(settings)
  const reviewed = await stat(resolve(dir,'verified')).then(()=>true,e=>{
    if(e.code==='ENOENT') return false
    throw e
  })
  if(reviewed && !same) throw new Error(id+' already reviewed. Use a new asset ID.')
  if(same && skipFresh) {
    let intact = true
    for(const [key] of encoders) {
      const stored = await readFile(resolve(dir,key+'.webp')).catch(()=>null)
      if(!stored || hash(stored)!==previous.exports?.[key]?.sha256) intact = false
    }
    if(intact) return previous
  }
  const { data, info } = await sharp(bytes).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const { width, height } = info
  if (width !== 2 * height || settings.overlap) throw new Error('Expected a 2:1 spherical source with no overlap')
  const report = {
    source: { generator: 'ImageGen', format: 'PNG', width, height, bytes: bytes.length, sha256: hash(bytes) },
    projection: 'equirectangular', settings, exports: {}
  }
  let source = rgb(data,width,height)
  if(settings.jamb) {
    // Keep an architectural edge instead of feathering masonry into sky.
    const left = Math.round(width*settings.jamb.cut)
    if(left) source = source.extract({top:0,left,width:width-left,height})
  }
  const large = await source
    .resize(W, H, { fit: 'fill', kernel: sharp.kernel.cubic })
    .sharpen({ sigma: 1, m1: .45, m2: 1.25 }).raw().toBuffer()
  const low = await rgb(large, W, H).blur(15).raw().toBuffer()
  const sphere = periodic(reproject(large, low, settings), W, H, settings.jamb)
  for (const [key, pixels, quality] of encoders) {
    const file = await rgb(sphere, W, H).resize(pixels).webp({ quality, effort: 5 }).toBuffer()
    const sha256 = hash(file)
    if (previous.exports?.[key]?.sha256 !== sha256) {
      if (compare) throw new Error(`Export differs for ${id}/${key}`)
      if (reviewed) throw new Error('Reviewed asset is immutable. Use a new ID.')
    }
    if (!compare) await save(resolve(dir, key + '.webp'), file)
    report.exports[key] = {
      format: 'WebP', quality, width: pixels, height: pixels / 2, bytes: file.length,
      upscaled: pixels > width || pixels / 2 > height, sha256
    }
  }
  if (!compare) await save(resolve(dir, 'metadata.json'), JSON.stringify(report, null, 2) + '\n')
  console.log(id, width, height, report.exports.desktop.bytes)
  return report
}
if(import.meta.main) {
  const args = process.argv.slice(2).filter(arg => arg !== '--compare')
  for (const id of args.length ? args : await ids()) await render(id, {compare:process.argv.includes('--compare')})
}
