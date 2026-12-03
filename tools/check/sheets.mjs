// Local Photo Sphere Viewer review. Outputs never go to the web directory.
import {launch} from './browser.mjs'
import {resolve, join} from 'node:path'
import {mkdir, writeFile, readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import sharp from 'sharp'

const root = resolve(import.meta.dirname,'../..')
const target = resolve(root,'qa/sheets')
const directions = [[0,0],[90,0],[180,0],[270,0],[165,0],[195,0],[0,90],[0,-90]]
const core = '/@photo-sphere-viewer/core/'
const html = `<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/":"/three/"}}</script>
<link rel="stylesheet" href="${core}index.css">
<div id="pano" style="position:absolute;inset:0"></div>
<script type="module">
import {Viewer,Cache} from "${core}index.module.js"
Cache.enabled = false
window.viewer = new Viewer({container:document.getElementById("pano"),navbar:false,defaultZoomLvl:0,maxFov:94})
</script>`

function scale(id) {
  const lines=[], labels=[]
  for(let yaw=-170;yaw<180;yaw+=10) {
    const x=720+4*yaw
    if(yaw%30===0) lines.push(`M${x},22v675`)
    labels.push(`<text x="${x}" y="20">${yaw}</text>`)
  }
  for(let pitch=-80;pitch<=80;pitch+=10) {
    const y=360-4*pitch
    if(pitch%30===0) lines.push(`M27,${y}h1386`)
    for(const x of [16,1424]) labels.push(`<text x="${x}" y="${y+4}">${pitch}</text>`)
  }
  labels.push(`<text x="720" y="704">${id} · 4 px/° · origin (720,360)</text>`)
  directions.forEach(([y,p],i)=>{
    labels.push(`<text x="${180+i%4*360}" y="${742+Math.floor(i/4)*330}">${y}° / ${p}°</text>`)
  })
  const svg=`<svg width="1440" height="1380">
    <g stroke-dasharray="2 5"><path d="${lines.join(' ')}" stroke="black" opacity=".37" stroke-width="3"/>
    <path d="${lines.join(' ')}" stroke="white" opacity=".68"/></g>
    <g font-family="sans-serif" font-size="14" text-anchor="middle">
    <g stroke="#172121" stroke-width="3">${labels.join('')}</g>
    <g fill="white">${labels.join('')}</g></g></svg>`
  return Buffer.from(svg)
}

// Read the canvas during the rendered frame, before Chromium discards it.
async function capture(page, yaw, pitch) {
  const bytes = await page.evaluate(([yaw,pitch])=>new Promise((resolve,reject)=>{
    const timer = setTimeout(()=>reject(new Error('PSV render timeout')),10000)
    viewer.addEventListener('render',()=>{
      clearTimeout(timer)
      resolve(document.querySelector('canvas.psv-canvas').toDataURL('image/jpeg', .98).split(',')[1])
    },{once:true})
    viewer.rotate({yaw:yaw*Math.PI/180,pitch:pitch*Math.PI/180})
    viewer.needsUpdate()
  }),[yaw,pitch])
  return sharp(Buffer.from(bytes,'base64')).resize(360,300).png().toBuffer()
}

export async function startReviewer() {
  await mkdir(target,{recursive:true})
  const browser = await launch()
  try {
    const page = await browser.newPage({viewport:{width:648,height:540}})
    page.on('pageerror',console.error)
    let webp
    await page.route('http://localhost/**',route=>{
      const url=new URL(route.request().url()).pathname
      if(url==='/') return route.fulfill({contentType:'text/html',body:html})
      if(url==='/texture.webp') return route.fulfill({contentType:'image/webp',body:webp})
      if(url.startsWith(core)||url.startsWith('/three/'))
        return route.fulfill({path:join(root,'frontend/node_modules',url)})
      return route.abort()
    })
    await page.goto('http://localhost/')
    await page.waitForFunction(()=>!!window.viewer)
    return {
      async render(id) {
        if(!/^[a-z0-9_-]+$/.test(id)) throw new Error('Invalid asset ID')
        webp=await readFile(resolve(root,'assets/web',id,'desktop.webp'))
        const digest=createHash('sha256').update(webp).digest('hex')
        const layers=[{input:await sharp(webp).resize(1440,720).png().toBuffer(),left:0,top:0}]
        await page.evaluate(async digest=>{
          await viewer.setPanorama('/texture.webp?v='+digest,{transition:false,zoom:0})
        },digest)
        for(const [i,angles] of directions.entries()) {
          layers.push({input:await capture(page,...angles),left:i%4*360,top:750+Math.floor(i/4)*330})
        }
        layers.push({input:scale(id),left:0,top:0})
        const file=resolve(target,id+'.jpg')
        await sharp({create:{width:1440,height:1380,channels:3,background:'#172121'}})
          .composite(layers).jpeg({quality:89}).toFile(file)
        await writeFile(resolve(target,id+'.sha256'),digest+'\n')
        console.log(file)
      },
      close:()=>browser.close(),
    }
  } catch(error) { await browser.close(); throw error }
}
if(import.meta.main) {
  const reviewer=await startReviewer()
  try { for(const id of process.argv.slice(2)) await reviewer.render(id) }
  finally { await reviewer.close() }
}
