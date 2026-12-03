// Fast contact sheet centred on the reviewer-supplied clue coordinates.
// Compare with the full spheres in qa/sheets. Source numbers are private.
import sharp from 'sharp'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { root, json } from './settings.js'

const numbers = process.argv.slice(2).map(Number)
if(!numbers.length || numbers.length>12) throw new Error('Supply 1–12 source numbers.')
const rows = await Promise.all(numbers.map(n=>json(resolve(root,'../backend/editorial/reviews',n+'.json'))))
const w=136,h=102, gutter=36
const width=gutter+Math.max(...rows.map(row=>row.clues.length))*w, height=h*rows.length
const grid=Buffer.alloc(width*height*3)
const labels=[]
const rad=Math.PI/180

for(const [r,{asset_id, clues}] of rows.entries()) {
  const {data,info} = await sharp(resolve(root,'web',asset_id,'mobile.webp')).raw().toBuffer({resolveWithObject:true})
  const W=info.width,H=info.height
  labels.push(`<text x="3" y="${r*h+h/2}" fill="white">${numbers[r]}</text>`)
  for(const [i,[,yaw,pitch]] of clues.entries()) {
    const sin=Math.sin(pitch*rad),cos=Math.cos(pitch*rad)
    const left=gutter+w*i,top=r*h
    const cx=left+w/2,cy=top+h/2
    labels.push(`<circle cx="${cx}" cy="${cy}" r="8" stroke="#ffd054" stroke-width="1.2" fill="none"/>`)
    for(let y=0;y<h;y++) {
      const dy=(h/2-y)*.86/w
      for(let x=0;x<w;x++) {
        const dx=(x-w/2)*.86/w
        const u=Math.atan2(dx,cos-dy*sin)/(2*Math.PI)+yaw/360+.5
        const v=.5-Math.asin((sin+dy*cos)/Math.hypot(1,dx,dy))/Math.PI
        const source=3*(Math.min(H-1,Math.floor(v*H))*W + Math.floor((u-Math.floor(u))*W))
        const target=3*((y+top)*width+x+left)
        grid[target]=data[source]
        grid[target+1]=data[source+1]
        grid[target+2]=data[source+2]
      }
    }
  }
}
const markup=Buffer.from(`<svg width="${width}" height="${height}" font-family="sans-serif" font-size="14">${labels.join('')}</svg>`)
const path=resolve(tmpdir(),`qq-targets-${numbers[0]}.jpg`)
await sharp(grid,{raw:{width,height,channels:3}})
  .composite([{input:markup}]).jpeg({quality:93}).toFile(path)
console.log(path)
