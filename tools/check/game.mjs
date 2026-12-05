// From project root, after starting production build. No external tiles requested.
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {launch} from './browser.mjs'
const browser=await launch()
const url=process.env.APP_URL || 'http://127.0.0.1:8000'
await mkdir('qa',{recursive:true})
try {
 for (const device of process.argv.slice(2).length ? process.argv.slice(2) : ['desktop','mobile']) {
  const mobile=device==='mobile'
  const page=await browser.newPage({
   viewport:mobile?{width:390,height:844}:{width:1440,height:900},
   hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce',
  })
  const errors=[]
  page.on('pageerror',e=>errors.push(String(e)))
  await page.route('https://tile.openstreetmap.org/**',r=>r.abort())
  const $=css=>page.locator(css)
  const button=name=>page.getByRole('button',{name,exact:true})
  const click=async locator=>mobile?locator.tap():locator.click()
  const state=async()=> (await page.request.get(url+'/api/game')).json()
  const snap=async name=>{
   await page.evaluate(()=>document.fonts.ready)
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Horizontal overflow '+name)
   await page.screenshot({path:'qa/'+device+'-'+name+'.png',fullPage:true})
  }
  try {
   await page.goto(url)
   await $('.home').waitFor()
   await snap('home')
   await click(button('Қалай ойнаймыз?'))
   await snap('help')
   await click(button('Жабу'))
   if(mobile) await page.route('**/mobile.webp',route=>route.abort(),{times:1})
   await click(button('Ойынды бастау'))
   if(mobile) {
     await button('Қайта жүктеу').waitFor()
     assert.equal((await state()).deadline,null)
     await click(button('Қайта жүктеу'))
   }
   const seen=new Set()
   let total=0
   for(let round=1;round<=5;round++){
     await $('[data-state="playing"]').waitFor()
     const current=await state()
     const id=current.asset.asset_id
     assert.equal(current.round,round)
     assert.equal(current.mode,'classic')
     assert.ok(!current.hints && !current.visible_clues && !current.asset.visible_clues)
     // The round's images come from a game-scoped route that does not name the catalog asset.
     assert.ok(current.asset.panorama_desktop.startsWith(`/api/game/${current.game_id}/${round}/panorama/`))
     assert.ok(!seen.has(id))
     seen.add(id)
     await page.waitForTimeout(500)
     await snap(id)
     const input=$('#year-number')
     const submit=button('Жауап беру')
     assert.equal(await input.inputValue(),'')
     assert.ok(await submit.isDisabled())
     await input.fill('1950')
     await click(button('Картаны ашу'))
     const canvas=$('.map-canvas')
     await canvas.locator('path').first().waitFor({state:'attached'})
     if(round===1){
       await snap('map')
       if(await button('Көше картасы').count()) {
        await click(button('Көше картасы'))
        await $('.tile-error').waitFor()
        await click(button('Қайта жүктеу'))
        await click(button('Ел картасы'))
       }
     }
     const box=await canvas.boundingBox()
     async function mark(x) {
       const response=page.waitForResponse(r=>r.url().endsWith('/draft') && !!r.request().postDataJSON().point)
       const pos={position:{x:box.width*x,y:box.height*.56}}
       await (mobile?canvas.tap(pos):canvas.click(pos))
       return (await (await response).json()).draft.point
     }
     const first=await mark(.42)
     const last=await mark(.68)
     assert.notDeepEqual(first,last)
     await click(button('Дайын'))
     if(round===1){
       await page.reload()
       await $('[data-state="playing"]').waitFor()
       assert.equal((await state()).deadline,current.deadline)
       assert.equal(await input.inputValue(),'1950')
       assert.ok(await submit.isEnabled())
       const year=new Date().getFullYear()
       await input.fill(String(year+1))
       assert.ok(await submit.isDisabled())
       await $('input[type=range]').press('End')
       assert.equal(await input.inputValue(),String(year))
     }
     await input.fill('1969')
     await click(submit)
     await $('[data-state="round_result"]').waitFor()
     const result=(await state()).results.at(-1)
     assert.equal(await $('.clues li').count(),3)
     assert.ok(result.visible_clues.length>=3)
     assert.deepEqual(result.guess,{year:1969,point:last})
     total+=result.round_score
     await snap(id+'-result')
     await click(button(round===5?'Қорытындыны көру':'Келесі раунд'))
   }
   await $('[data-state="game_summary"]').waitFor()
   assert.equal((await state()).total_score,total)
   const progress=await (await page.request.get(url+'/api/progress')).json()
   assert.equal(progress.played_count,5)
   assert.equal(progress.attempts,5)
   await snap('summary')
   await click(button('Қайта ойнау'))
   await $('[data-state="playing"]').waitFor()
   assert.equal((await state()).round,1)
   assert.deepEqual(errors,[])
   console.log(device,'PASS',Array.from(seen),total)
  } catch(e) {
   await page.screenshot({path:'qa/'+device+'-error.png'})
   console.error(errors)
   throw e
  } finally { await page.close() }
 }
} finally { await browser.close() }

