// From project root, after starting production build. Page description, the web app manifest
// and the Telegram button, which is shown only when the build sets VITE_TELEGRAM_URL.
import assert from 'node:assert/strict'
import {launch} from './browser.mjs'
const url=process.env.APP_URL || 'http://127.0.0.1:8000'
const browser=await launch()
try {
  const page=await browser.newPage()
  await page.goto(url)
  await page.locator('.home').waitFor()
  const meta=name=>page.locator(`meta[name="${name}"],meta[property="${name}"]`).getAttribute('content')
  assert.match(await meta('description'),/Қазақстан тарихы/)
  assert.equal(await meta('og:title'),await page.title())
  const manifest=await page.request.get(url+await page.locator('link[rel=manifest]').getAttribute('href'))
  assert.equal(manifest.status(),200)
  assert.match(manifest.headers()['content-type'],/application\/manifest\+json/)
  const {name,start_url,icons}=await manifest.json()
  assert.match(name,/QaidaQashan/)
  assert.equal(start_url,'/')
  for (const icon of icons) assert.equal((await page.request.get(url+icon.src)).status(),200)
  assert.equal(await page.evaluate(()=>navigator.serviceWorker?.controller ?? null),null)
  const telegram=page.locator('.notice-telegram')
  const expected=process.env.VITE_TELEGRAM_URL?.trim()
  assert.equal(await telegram.count(),expected ? 1 : 0)
  if (expected) assert.equal(await telegram.getAttribute('href'),expected)
  console.log('meta, manifest and Telegram button ok')
} finally { await browser.close() }
