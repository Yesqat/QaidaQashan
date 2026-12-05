/**
 * A small QR code encoder for lesson links: byte mode, error correction level M, versions 1–10.
 * It follows ISO/IEC 18004 and needs no dependency. A version 10 code holds 213 bytes.
 */

// Error correction codewords per block and the number of blocks, level M, versions 1–10.
const ECC_PER_BLOCK = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26]
const BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5]

function rawModules(version:number) {
  let result = (16*version + 128)*version + 64
  if (version >= 2) {
    const align = Math.floor(version/7) + 2
    result -= (25*align - 10)*align - 55
    if (version >= 7) result -= 36
  }
  return result
}

const dataCodewords = (version:number) =>
  Math.floor(rawModules(version)/8) - ECC_PER_BLOCK[version-1]*BLOCKS[version-1]

function multiply(x:number, y:number) {
  let z = 0
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d)
    z ^= ((y >>> i) & 1) * x
  }
  return z
}

export function divisor(degree:number) {
  const result = new Array<number>(degree).fill(0)
  result[degree-1] = 1
  let root = 1
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = multiply(result[j], root)
      if (j+1 < degree) result[j] ^= result[j+1]
    }
    root = multiply(root, 2)
  }
  return result
}

export function remainder(data:number[], div:number[]) {
  const result = div.map(()=>0)
  for (const byte of data) {
    const factor = byte ^ result.shift()!
    result.push(0)
    div.forEach((coefficient,i)=>{ result[i] ^= multiply(coefficient, factor) })
  }
  return result
}

function alignment(version:number) {
  if (version === 1) return []
  const count = Math.floor(version/7) + 2
  const step = Math.floor((version*8 + count*3 + 5) / (count*4 - 4)) * 2
  const result = [6]
  for (let pos = version*4 + 10; result.length < count; pos -= step) result.splice(1, 0, pos)
  return result
}

/** The 15 format bits for level M and a mask, with BCH error correction. */
export function formatBits(mask:number) {
  const data = mask // Level M is 00.
  let rem = data
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537)
  return ((data << 10) | rem) ^ 0x5412
}

function codewords(text:string) {
  const bytes = [...new TextEncoder().encode(text)]
  let version = 1
  while (version <= 10 && bytes.length + (version < 10 ? 2 : 3) > dataCodewords(version)) version++
  if (version > 10) throw new Error('QR: сілтеме тым ұзын')
  const bits:number[] = []
  const put = (value:number, length:number) => {
    for (let i = length-1; i >= 0; i--) bits.push((value >>> i) & 1)
  }
  const capacity = dataCodewords(version) * 8
  put(4, 4)
  put(bytes.length, version < 10 ? 8 : 16)
  bytes.forEach(b=>put(b, 8))
  put(0, Math.min(4, capacity - bits.length))
  put(0, (8 - bits.length % 8) % 8)
  for (let pad = 0xec; bits.length < capacity; pad ^= 0xec ^ 0x11) put(pad, 8)
  const data:number[] = []
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i+8).join(''), 2))

  // Split into blocks, add error correction, and interleave.
  const blocks = BLOCKS[version-1], ecc = ECC_PER_BLOCK[version-1]
  const raw = Math.floor(rawModules(version)/8)
  const short = blocks - raw % blocks
  const shortLength = Math.floor(raw / blocks)
  const div = divisor(ecc)
  const parts:number[][] = []
  for (let i = 0, k = 0; i < blocks; i++) {
    const block = data.slice(k, k + shortLength - ecc + (i < short ? 0 : 1))
    k += block.length
    const check = remainder(block, div)
    if (i < short) block.push(0)
    parts.push(block.concat(check))
  }
  const result:number[] = []
  for (let i = 0; i < parts[0].length; i++)
    parts.forEach((block,j)=>{ if (i !== shortLength - ecc || j >= short) result.push(block[i]) })
  return {version, result}
}

const masks: ((x:number, y:number)=>boolean)[] = [
  (x,y)=>(x+y)%2===0, (_x,y)=>y%2===0, (x)=>x%3===0, (x,y)=>(x+y)%3===0,
  (x,y)=>(Math.floor(x/3)+Math.floor(y/2))%2===0, (x,y)=>x*y%2 + x*y%3===0,
  (x,y)=>(x*y%2 + x*y%3)%2===0, (x,y)=>((x+y)%2 + x*y%3)%2===0,
]

function penalty(grid:boolean[][]) {
  const size = grid.length
  let score = 0, dark = 0
  const line = (get:(i:number)=>boolean) => {
    let run = 1
    for (let i = 1; i <= size; i++) {
      if (i < size && get(i) === get(i-1)) run++
      else { if (run >= 5) score += run - 2; run = 1 }
    }
    // Patterns that look like a finder: 1:1:3:1:1 with four light modules on one side.
    for (let i = 0; i + 11 <= size; i++) {
      const seq = Array.from({length:11},(_,k)=>get(i+k))
      const core = [true,false,true,true,true,false,true]
      const a = core.every((v,k)=>seq[k+4]===v) && seq.slice(0,4).every(v=>!v)
      const b = core.every((v,k)=>seq[k]===v) && seq.slice(7).every(v=>!v)
      if (a || b) score += 40
    }
  }
  for (let y = 0; y < size; y++) line(x=>grid[y][x])
  for (let x = 0; x < size; x++) line(y=>grid[y][x])
  for (let y = 0; y < size-1; y++) for (let x = 0; x < size-1; x++) {
    const c = grid[y][x]
    if (c===grid[y][x+1] && c===grid[y+1][x] && c===grid[y+1][x+1]) score += 3
  }
  grid.forEach(row=>row.forEach(cell=>{ if (cell) dark++ }))
  score += Math.floor(Math.abs(dark*20 - size*size*10) / (size*size)) * 10
  return score
}

/** The modules of a QR code: true is dark. The quiet zone is not included. */
export function qrMatrix(text:string) {
  const {version, result} = codewords(text)
  const size = version*4 + 17
  const grid = Array.from({length:size},()=>new Array<boolean>(size).fill(false))
  const fixed = Array.from({length:size},()=>new Array<boolean>(size).fill(false))
  const set = (x:number, y:number, dark:boolean) => { grid[y][x] = dark; fixed[y][x] = true }

  for (let i = 0; i < size; i++) { set(6, i, i%2===0); set(i, 6, i%2===0) }
  for (const [cx,cy] of [[3,3],[size-4,3],[3,size-4]])
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx+dx, y = cy+dy
      if (x >= 0 && x < size && y >= 0 && y < size) {
        const d = Math.max(Math.abs(dx), Math.abs(dy))
        set(x, y, d !== 2 && d !== 4)
      }
    }
  const align = alignment(version), last = align.length-1
  align.forEach((ax,i)=>align.forEach((ay,j)=>{
    if ((i===0 && j===0) || (i===0 && j===last) || (i===last && j===0)) return
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++)
      set(ax+dx, ay+dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
  }))
  const drawFormat = (mask:number) => {
    const bits = formatBits(mask)
    const bit = (i:number) => ((bits >>> i) & 1) === 1
    for (let i = 0; i <= 5; i++) set(8, i, bit(i))
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8))
    for (let i = 9; i < 15; i++) set(14-i, 8, bit(i))
    for (let i = 0; i < 8; i++) set(size-1-i, 8, bit(i))
    for (let i = 8; i < 15; i++) set(8, size-15+i, bit(i))
    set(8, size-8, true)
  }
  drawFormat(0)
  if (version >= 7) {
    let rem = version
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25)
    const bits = (version << 12) | rem
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) === 1
      const a = size - 11 + i%3, b = Math.floor(i/3)
      set(a, b, dark); set(b, a, dark)
    }
  }

  // Place the codewords in the zigzag order, skipping the vertical timing column.
  let index = 0
  for (let right = size-1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j
      const upward = ((right + 1) & 2) === 0
      const y = upward ? size-1-vert : vert
      if (!fixed[y][x] && index < result.length*8) {
        grid[y][x] = ((result[index >>> 3] >>> (7 - (index & 7))) & 1) === 1
        index++
      }
    }
  }

  // Try every mask and keep the one with the lowest penalty.
  let best: boolean[][] = grid, bestScore = Infinity
  masks.forEach((mask,m)=>{
    drawFormat(m)
    const candidate = grid.map((row,y)=>row.map((cell,x)=>!fixed[y][x] && mask(x,y) ? !cell : cell))
    const score = penalty(candidate)
    if (score < bestScore) { best = candidate; bestScore = score }
  })
  return best
}
