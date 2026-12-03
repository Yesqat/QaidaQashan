import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import sharp from 'sharp'
import {resolve} from 'node:path'
import {root} from './settings.js'
import {features,compare} from './similarity.js'

test('detect duplicate, crop and mirrored colour variant; distinguish another panorama',async()=>{
  const source=resolve(root,'web/a1/preview.webp')
  const base=await features(source)
  const crop=await sharp(source).extract({left:48,top:24,width:384,height:192}).png().toBuffer()
  const mirror=await sharp(source).modulate({saturation:.6}).flop().png().toBuffer()
  const distinct=resolve(root,'web/e5/preview.webp')
  assert(compare(base,base).correlation>=.999)
  assert(compare(base,await features(crop)).correlation>=.95)
  assert(compare(base,await features(mirror)).correlation>=.95)
  assert(compare(base,await features(distinct)).correlation<.76)
})

test('identify quarter turn across the wraparound boundary',async()=>{
  const source=resolve(root,'web/b2/preview.webp')
  const part=(left,width)=>sharp(source).extract({left,top:0,width,height:240}).png().toBuffer()
  const rotated=await sharp({create:{width:480,height:240,channels:3,background:'white'}})
    .composite([{input:await part(360,120),top:0,left:0},
      {input:await part(0,360),top:0,left:120}]).png().toBuffer()
  const match=compare(await features(source),await features(rotated))
  assert.equal(match.yaw,90)
  assert.equal(match.mirror,false)
  assert(match.correlation>=.95)
})
