import {launch} from './browser.mjs'
import assert from 'node:assert/strict'
const browser=await launch()
try {
 const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,reducedMotion:'reduce'})
 const session=await page.context().newCDPSession(page)
 const wait=()=>page.waitForTimeout(600)
 const frame=async()=>{await wait();return page.screenshot({clip:{x:28,y:185,width:240,height:250}})}
 async function swipe(pinch=false){
   for(let t=0;t<11;t++){
     const touchPoints=pinch?[{x:140-t*7,y:300},{x:210+t*7,y:300}]:[{x:105+t*14,y:300}]
     await session.send('Input.dispatchTouchEvent',{type:t?'touchMove':'touchStart',touchPoints})
   }
   await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
 }
 await page.goto(process.env.APP_URL||'http://127.0.0.1:8000')
 await page.locator('.begin').tap()
 await page.locator('[data-state=playing]').waitFor()
 const start=await frame()
 await swipe()
 const turned=await frame()
 assert(!start.equals(turned),'Touch drag')
 await swipe(true)
 const zoomed=await frame()
 assert(!turned.equals(zoomed),'Pinch')
 await page.getByRole('button',{name:'Бастапқы бағытқа қайту'}).tap()
 const reset=await frame()
 assert(!zoomed.equals(reset),'Reset')
 await page.locator('.map-open').tap()
 await page.locator('.map-zoom button').first().tap()
 const before=await frame()
 await swipe()
 assert(!before.equals(await frame()),'Map drag')
 await page.getByRole('button',{name:'Картаны жабу'}).tap()
 assert(reset.equals(await frame()),'Map gesture must not move panorama')
 console.log('Touch drag, pinch, reset and map isolation PASS')
} finally {await browser.close()}

