// Run from the repository root, with frontend and check dependencies installed.
import {launch} from './browser.mjs'
import sharp from 'sharp'
import {mkdir} from 'node:fs/promises'
import path from 'node:path'

const browser=await launch()
try {
 const page=await browser.newPage({viewport:{width:860,height:540}})
 page.on('pageerror',console.error)
 let image
 const core='/@photo-sphere-viewer/core/'
 const html=`<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/":"/three/"}}</script>
 <link rel="stylesheet" href="${core}index.css"><div id="scene" style="position:absolute;inset:0"></div>
 <script type="module">import {Viewer} from "${core}index.module.js";
 window.v=new Viewer({container:document.getElementById('scene'),navbar:false,panorama:'/texture.webp',defaultZoomLvl:32});
 v.addEventListener('ready',()=>window.loaded=true)</script>`
 await page.route('http://localhost/**',route=>{
   const url=new URL(route.request().url()).pathname
   if(url==='/') return route.fulfill({contentType:'text/html',body:html})
   if(url==='/texture.webp') return route.fulfill({path:image})
   if(url.startsWith(core)||url.startsWith('/three/')) return route.fulfill({path:path.join('frontend/node_modules',url)})
   return route.abort()
 })
 await mkdir('qa',{recursive:true})
 for (const id of process.argv.slice(2)){
   image=id.endsWith('.png')?'assets/source/'+id:'assets/web/'+id+'/desktop.webp'
   await page.goto('http://localhost/')
   await page.waitForFunction(()=>window.loaded)
   await page.waitForTimeout(950)
   const frames=[]
   for(const [yaw,pitch] of [[0,0],[90,0],[180,0],[270,0],[165,0],[195,0],[0,90],[0,-90]]){
     await page.evaluate(([y,p])=>window.v.rotate({yaw:y*Math.PI/180,pitch:p*Math.PI/180}),[yaw,pitch])
     await page.waitForTimeout(200)
     const shot=await page.screenshot({path:'qa/'+id+'-'+yaw+'-'+pitch+'.png'})
     frames.push({input:await sharp(shot).resize(430,270).png().toBuffer(),left:frames.length%2*430,top:Math.floor(frames.length/2)*270})
   }
   await sharp({create:{width:860,height:1080,channels:3,background:'white'}}).composite(frames).jpeg({quality:90}).toFile('qa/'+id+'.jpg')
 }
} finally { await browser.close() }

