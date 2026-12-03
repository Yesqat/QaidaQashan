// Render perspective frames by intersecting a gnomonic camera's rays with
// the panorama sphere. Yaw zero faces the centre of the equirectangular file.
import sharp from 'sharp'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'

const [id, variant = 'desktop', sizeArg = '480', ...custom] = process.argv.slice(2)
const root = resolve(import.meta.dirname, '../../assets')
const file = variant === 'source'
  ? resolve(root, 'source', id + '.png')
  : resolve(root, 'web', id, variant + '.webp')
const { data, info: { width: W, height: H } } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true })
const views = custom.length
  ? custom.map(args => args.split(',').map(Number))
  : [[0, 0], [90, 0], [270, 0], [180, 0], [0, 90], [0, -90]]
const rad = Math.PI / 180
const size = Number(sizeArg)
const cols = Math.min(2, views.length), rows = Math.ceil(views.length / cols)
const width = size * cols, height = size * rows
const output = Buffer.alloc(width * height * 3)

for (const [i, [yaw, pitch, fov = 95]] of views.entries()) {
  const scale = 2 * Math.tan(fov * rad / 2) / size
  const sin = Math.sin(pitch * rad), cos = Math.cos(pitch * rad)
  for (let y = 0; y < size; y++) {
    const dy = ((size - 1) / 2 - y) * scale
    for (let x = 0; x < size; x++) {
      const dx = (x - (size - 1) / 2) * scale
      const u = Math.atan2(dx, cos - dy * sin) / (2 * Math.PI) + yaw / 360 + 0.5
      const v = 0.5 - Math.asin((sin + dy * cos) / Math.sqrt(1 + dx * dx + dy * dy)) / Math.PI
      const sx = (u - Math.floor(u)) * W - 0.5 + W, sy = Math.max(0, Math.min(H - 1, v * H - 0.5))
      const bx = Math.floor(sx), by = Math.floor(sy)
      const tx = sx - bx, ty = sy - by
      const sample = (x, y, c) => data[3 * (Math.min(H - 1, y) * W + x % W) + c]
      const target = 3 * ((Math.floor(i / cols) * size + y) * width + i % cols * size + x)
      for (let c = 0; c < 3; c++) {
        const top = sample(bx, by, c) * (1 - tx) + sample(bx + 1, by, c) * tx
        const bot = sample(bx, by + 1, c) * (1 - tx) + sample(bx + 1, by + 1, c) * tx
        output[target + c] = Math.round(top * (1 - ty) + bot * ty)
      }
    }
  }
}
const target = resolve(tmpdir(), `qq-inspect-${id}.jpg`)
await sharp(output, { raw: { width, height, channels: 3 } }).jpeg({ quality: 95 }).toFile(target)
console.log(target)
