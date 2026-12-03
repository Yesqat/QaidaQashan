// These checks measure integrity and colour continuity. They do not replace
// reviewing the composition, scale and lighting inside the actual viewer.
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { settingsFor, allowed, ids, root } from './settings.js'

const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const seenHashes = new Map()
async function check(id) {
  assert(allowed(id))
  const dir = resolve(root, 'web', id)
  const meta = await readFile(resolve(dir, 'metadata.json'),'utf8')
  const report = JSON.parse(meta)
  const bytes = await readFile(resolve(root, 'source', id + '.png'))
  const source = await sharp(bytes).metadata()
  assert.equal(source.format,'png')
  assert.equal(source.width,report.source.width)
  assert.equal(source.height,report.source.height)
  assert.equal(source.width,2*source.height)
  assert.equal(bytes.length,report.source.bytes)
  assert.deepEqual(report.settings, await settingsFor(id,bytes))
  assert.equal(hash(bytes), report.source.sha256)
  const mark = await readFile(resolve(dir,'verified'),'utf8').catch(e=>{
    if(e.code==='ENOENT') return null
    throw e
  })
  if(mark!==null) {
    assert.equal(mark.trim().split(/\r?\n/)[0], hash(meta.replaceAll('\r\n','\n')))
    for(const sha of [report.source.sha256, report.exports.desktop.sha256]) {
      assert(!seenHashes.has(sha),'Exact duplicate of '+seenHashes.get(sha))
      seenHashes.set(sha,id)
    }
  }
  for (const [name, width] of [['desktop', 4096], ['mobile', 2048], ['preview', 480]]) {
    const height = width / 2
    const file = await readFile(resolve(dir, name + '.webp'))
    assert.equal(hash(file), report.exports[name].sha256)
    assert.equal(file.length, report.exports[name].bytes)
    const info = await sharp(file).metadata()
    assert.equal(info.format, 'webp')
    assert.equal(info.width, width)
    assert.equal(info.height, height)
    assert.equal(info.channels, 3)
    assert(!info.exif && !info.xmp && !info.iptc)
    const pixels = await sharp(file).raw().toBuffer()
    if (name === 'preview') continue
    let sum = 0
    for (let y = 0; y < height; y++) {
      for (let channel = 0; channel < 3; channel++) {
        const edge = y * width * 3 + channel
        sum += Math.abs(pixels[edge] - pixels[edge + 3 * (width - 1)])
      }
    }
    const seam = sum / (3 * height)
    function pole(row) {
      let deviation = 0, residual = 0
      const start = row * width * 3
      // A polar texel row covers a small circle, especially after resampling.
      // A continuous local gradient has the form a+b*cos(theta)+c*sin(theta).
      // Report the absolute deviation too; validate the residual after fitting
      // the first harmonic to distinguish a smooth slope from a pinched pole.
      for (let c=0;c<3;c++) {
        let mean=0, dx=0, dy=0
        for(let x=0;x<width;x++) {
          const angle=2*Math.PI*x/width, value=pixels[start+x*3+c]/width
          mean+=value
          dx+=2*value*Math.cos(angle)
          dy+=2*value*Math.sin(angle)
        }
        for(let x=0;x<width;x++) {
          const angle=2*Math.PI*x/width, delta=pixels[start+x*3+c]-mean
          deviation+=Math.abs(delta)
          residual+=Math.abs(delta-dx*Math.cos(angle)-dy*Math.sin(angle))
        }
      }
      return {deviation:deviation/(3*width), residual:residual/(3*width)}
    }
    const zenith = pole(0), nadir = pole(height - 1)
    console.log(id, name, file.length, 'bytes | seam, zenith, nadir, pole residuals:',
      ...[seam, zenith.deviation, nadir.deviation, zenith.residual, nadir.residual].map(n => n.toFixed(1)))
    assert(seam < 12 && zenith.residual < 10 && nadir.residual < 10, `${name}: inspect wrap and poles`)
  }
}
const args=process.argv.slice(2)
const all=new Set([...await ids(),...(await readdir(resolve(root,'web'))).filter(allowed)])
let passed=0, failed=0
for(const id of args.length ? args : all) {
  try { await check(id); passed++ }
  catch(err) { console.error(id,err.message); failed++ }
}
console.log({passed,failed})
if(failed) process.exitCode=1
