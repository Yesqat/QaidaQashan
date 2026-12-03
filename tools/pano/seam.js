import sharp from 'sharp'

export const clamp = (x, low, high) => Math.max(low, Math.min(x, high))
export const mix = (a, b, t) => (b - a) * t + a
export function fade(x) {
  const t = clamp(x, 0, 1)
  return t * t * (3 - 2 * t)
}
export const rgb = (data, width, height) => sharp(data, { raw: { width, height, channels: 3 } })

// Avoid a vertical exposure line. Diffuse residual differences between
// matching borders by adjusting each side half way. Integral profiles let
// high frequencies decay with distance while the broader tint correction
// falls off smoothly. Same first and last pixel also works without GL_REPEAT.
export function periodic(data, W, H, jamb) {
  const band = Math.round(W * .028)
  for (let c = 0; c < 3; c++) {
    const sums = new Float64Array(H + 1)
    for (let y = 0; y < H; y++) {
      const first = y * W * 3 + c, last = first + 3 * (W - 1)
      sums[y + 1] = sums[y] + (data[first] - data[last]) / 2
    }
    for (let y = 0; y < H; y++) {
      const width = jamb ? 3 + (band-3) * fade(Math.max(jamb.top-y/H,y/H-jamb.bottom)/.08) : band
      for (let x = 0; x < width; x++) {
        const lo = Math.max(0, y - x), hi = Math.min(H, y + x + 1)
        const offset = (sums[hi] - sums[lo]) / (hi - lo) * (1 - fade(x / width))
        const i = 3 * (y * W + x) + c, j = 3 * ((y + 1) * W - 1 - x) + c
        data[i] = Math.round(clamp(data[i] - offset, 0, 255))
        data[j] = Math.round(clamp(data[j] + offset, 0, 255))
      }
    }
  }
  return jamb?.contour ? coast(data,W,H,jamb) : data
}

// The rocky shore ends exactly at the boundary of one generated panorama.
// Cut the foreground along a hand-traced contour, continuing the adjacent
// sky/water into the recesses. Do not blur or stretch the cliff itself.
function coast(data,W,H,{contour}) {
  const width=Math.round(.04*W)
  for(let y=0;y<H;y++) {
    const v=y/H
    const k=contour.findIndex(([row])=>row>v)
    if(k<=0) continue
    const [v0,x0]=contour[k-1], [v1,x1]=contour[k]
    const irregularity=(Math.sin(y*.31)+.58*Math.sin(y*.563)+.44*Math.sin(y*1.08))
    const inset=mix(x0,x1,(v-v0)/(v1-v0))*W
    const depth=Math.max(0,inset+1.5*irregularity*fade(inset/7))
    const p=3*y*W, source=Buffer.from(data.subarray(p,p+(width+8)*3))
    for(let x=-Math.ceil(depth);x<width;x++) {
      const u=(x+depth)/(width+depth)
      const sx=Math.max(0,x+(depth+4)*(1-fade(u)))
      const j=p+3*((W+x)%W)
      for(let c=0;c<3;c++) {
        const i=3*Math.floor(sx)+c
        const sea=mix(source[i],source[i+3],sx%1)
        data[j+c]=Math.round(mix(data[j+c],sea,fade((x+depth)/2)*fade(depth/5)))
      }
    }
  }
  return data
}

