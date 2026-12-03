import {launch} from './browser.mjs'
import {mkdir} from 'node:fs/promises'
const browser=await launch()
try {
 const page=await browser.newPage()
 await mkdir('qa',{recursive:true})
 await page.goto(process.env.APP_URL||'http://127.0.0.1:8000')
 await page.waitForSelector('.welcome')
 for (const [width,height] of [[1440,900],[1024,768],[390,844],[320,580]]){
   await page.setViewportSize({width,height})
   await page.evaluate(()=>document.fonts.ready)
   await page.screenshot({path:'qa/home-'+width+'.png',fullPage:true})
 }
 await page.evaluate(()=>{
   document.body.replaceChildren()
   for(const f of ['Sans','Serif']){
     const el=document.createElement('p')
     el.style.font='26px "Noto '+f+' Variable"'
     el.textContent='Ә Ғ Қ Ң Ө Ұ Ү Һ І ә ғ қ ң ө ұ ү һ і'
     document.body.append(el)
   }
   return document.fonts.ready
 })
 await page.screenshot({path:'qa/glyphs.png',clip:{x:0,y:0,width:320,height:240}})
}finally{await browser.close()}

