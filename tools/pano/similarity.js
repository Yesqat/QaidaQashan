// Compare the structure of the action band, discounting plain sky/soil.
// Brightness and contrast offsets, cyclic yaw shifts, horizontal mirroring
// and modest centred crops are allowed. This flags pairs for human review.
import { resolve } from 'node:path'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { root, allowed } from './settings.js'

const w=24,h=8, scales=[1,.9,.8,.7]
const threshold=.76
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')

export async function features(bytes) {
  const out=[]
  const {width,height}=await sharp(bytes).metadata()
  for(const scale of scales) {
    const x=Math.round(width*(1-scale)*.5),y=Math.round(height*(1-scale*.58)*.5)
    const intensity=await sharp(bytes).extract({left:x,top:y,width:width-2*x,height:height-2*y})
      .resize(w,h,{fit:'fill'}).greyscale().raw().toBuffer()
    const feature=new Float32Array(w*h)
    for(let y=0;y<h;y++) {
      let total=0
      for(let x=0;x<w;x++) total+=intensity[y*w+x]
      for(let x=0;x<w;x++) feature[x*h+y]=intensity[y*w+x]-total/w
    }
    const norm=Math.max(1,Math.hypot(...feature))
    for(let j=0;j<feature.length;j++) feature[j]/=norm
    out.push(feature)
  }
  return out
}

function correlation(a,b,shift,mirror) {
  let score=0
  for(let x=0; x<w; x++) {
    const base=x*h, paired=(shift+(mirror ? w-x-1 : x))%w*h
    for(let y=0;y<h;y++) score+=a[base+y]*b[paired+y]
  }
  return score
}

export function compare(a,b) {
  let best={correlation:-1}
  for(const mirror of [true,false]) {
    for(let shift=0; shift<w; shift++) {
      const score=correlation(a[0],b[0],shift,mirror)
      if(score>best.correlation) best={correlation:score,mirror,yaw:360*shift/w}
    }
    for(let i=1;i<scales.length;i++) {
      for(const [lhs,rhs,crop] of [[a[i],b[0],'a'],[a[0],b[i],'b']]) {
        const score=correlation(lhs,rhs,0,mirror)
        if(score>best.correlation) best={correlation:score,mirror,scale:scales[i],crop}
      }
    }
  }
  best.correlation=Number(best.correlation.toFixed(4))
  return best
}

async function audit(destination) {
  const items=[],skipped=[],pairs=[]
  let closest=null
  for(const id of (await readdir(resolve(root,'web'))).filter(allowed).sort()) {
    try {
      const dir=resolve(root,'web',id)
      const preview=await readFile(resolve(dir,'preview.webp'))
      const desktop=digest(await readFile(resolve(dir,'desktop.webp')))
      const source=digest(await readFile(resolve(root,'source',id+'.png')))
      items.push({id,source,desktop,preview:digest(preview),features:await features(preview)})
    } catch(e) {
      skipped.push({id,error:e.code??e.message})
      process.exitCode=1
    }
  }
  for(let i=0;i<items.length;i++) for(let j=i+1;j<items.length;j++) {
    const a=items[i],b=items[j]
    const exact=a.desktop===b.desktop || a.source===b.source
    const match=compare(a.features,b.features)
    if(!closest || match.correlation>closest.correlation)
      closest={a:a.id,b:b.id,...match}
    if(exact || match.correlation>=threshold)
      pairs.push({a:a.id,b:b.id,exact,...match})
  }
  pairs.sort((a,b)=>b.correlation-a.correlation)
  const inventoryHash=digest(items.map(i=>[i.id,i.source,i.desktop,i.preview].join(' ')).join('\n'))
  const audit={algorithm:'action-band-ncc-1',threshold,checked:items.length,
    comparisons:items.length*(items.length-1)/2,inventoryHash,closest,skipped,flagged:pairs}
  await mkdir(resolve(destination,'..'),{recursive:true})
  await writeFile(destination,JSON.stringify(audit,null,2)+'\n')
  console.log(destination,audit)
}
if(import.meta.main) await audit(process.argv[2] || resolve(root,'../qa/similarity.json'))
