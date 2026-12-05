// From project root, after starting production build. The map outlines fail once, then load on retry.
import assert from 'node:assert/strict'
import {launch} from './browser.mjs'
const browser=await launch()
try {
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
  await page.route('https://tile.openstreetmap.org/**',r=>r.abort())
  let requests=0
  await page.route('**/atlas.json',r=>{requests++; return requests===1 ? r.abort() : r.continue()})
  await page.goto(process.env.APP_URL || 'http://127.0.0.1:8000')
  await page.getByRole('button',{name:'Ойынды бастау',exact:true}).tap()
  await page.locator('[data-state="playing"]').waitFor()
  await page.locator('.map-open').tap()
  const alert=page.locator('dialog[open] .tile-error[role=alert]')
  await alert.waitFor()
  assert.match(await alert.innerText(),/Карта жүктелмеді/)
  await alert.getByRole('button',{name:'Қайта жүктеу'}).tap()
  await page.locator('.atlas-name').first().waitFor()
  assert.equal(await page.locator('dialog[open] .tile-error').count(),0)
  // A second map in the same visit draws at once from the kept outlines.
  await page.getByRole('button',{name:'Картаны жабу'}).tap()
  await page.locator('.map-open').tap()
  await page.locator('dialog[open] .atlas-name').first().waitFor()
  assert.equal(requests,2)
  console.log('atlas error and retry ok')
} finally { await browser.close() }
