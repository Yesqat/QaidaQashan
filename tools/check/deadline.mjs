import {launch} from './browser.mjs'
import assert from 'node:assert/strict'
const base=process.env.APP_URL || 'http://127.0.0.1:8001'
const browser=await launch()
try {
 const page=await browser.newPage({viewport:{width:800,height:530}})
 const state=async()=>(await page.request.get(base+'/api/game')).json()
 await page.goto(base)
 await page.locator('.begin').click()
 for(const year of [1730,null]){
   await page.locator('[data-state=playing]').waitFor()
   if(year) await page.locator('#year-number').fill(String(year))
   await page.locator('[data-state=round_result]').waitFor({timeout:16000})
   const last=(await state()).results.at(-1)
   assert.deepEqual(last.guess,{year,point:null})
   assert.equal(last.timed_out,true)
   assert.equal(last.location_score,0)
   if(!year) assert.equal(last.round_score,0)
   else await page.getByRole('button',{name:'Келесі раунд'}).click()
 }
 console.log('Browser deadline PASS')
} finally {await browser.close()}

