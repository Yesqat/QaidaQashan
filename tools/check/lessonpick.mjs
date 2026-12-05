// Lesson rooms with hand-picked events and four-choice answers. Run against a server with a
// scratch database: it registers a test teacher.
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {launch} from './browser.mjs'
const browser=await launch()
const url=process.env.APP_URL || 'http://127.0.0.1:8000'
await mkdir('qa',{recursive:true})
const errors=[]
async function open(viewport) {
  const page=await browser.newPage({viewport, reducedMotion:'reduce'})
  page.on('pageerror',e=>errors.push(String(e)))
  await page.route('https://tile.openstreetmap.org/**',r=>r.abort())
  return page
}
async function snap(page,name) {
  await page.evaluate(()=>document.fonts.ready)
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Horizontal overflow '+name)
  await page.screenshot({path:'qa/pick-'+name+'.png',fullPage:true})
}
try {
  const teacher=await open({width:1440,height:900})
  await teacher.goto(url+'/#class')
  await teacher.locator('.class-teacher .auth-form').waitFor()
  const password='T'+Math.random().toString(36).slice(2,12)
  await teacher.fill('.class-teacher input[name=name]','Тексеру мұғалімі')
  await teacher.fill('.class-teacher input[name=email]',`picker-${Date.now()}@example.test`)
  await teacher.fill('.class-teacher input[name=password]',password)
  await teacher.fill('.class-teacher input[name=repeat]',password)
  await teacher.click('.class-teacher .auth-submit')
  await teacher.locator('.class-create').waitFor()

  // The usual filters work until the teacher chooses to pick events by hand.
  const catalogButton=teacher.getByRole('button',{name:/Каталогтан таңдау/})
  assert.ok(await catalogButton.isDisabled())
  assert.ok(!await teacher.locator('fieldset.class-filters select').first().isDisabled())
  await teacher.getByRole('radio',{name:'60 сек'}).click()
  await teacher.fill('.class-field input','8-сынып · Таңдау сабағы')
  await teacher.getByLabel('Оқиғаларды каталогтан өзім таңдаймын').check()
  assert.ok(await teacher.locator('fieldset.class-filters select').first().isDisabled())
  assert.ok(!await catalogButton.isDisabled())
  assert.ok(await teacher.getByRole('button',{name:'Сабақ бөлмесін ашу'}).isDisabled())
  await snap(teacher,'form-manual-empty')

  await catalogButton.click()
  await teacher.locator('.class-pick .event-card').first().waitFor()
  const cards=teacher.locator('.class-pick .event-card')
  const first=await cards.nth(3).getAttribute('data-event')
  const second=await cards.nth(0).getAttribute('data-event')
  await cards.nth(3).click()
  await cards.nth(0).click()
  await cards.nth(5).click()
  await cards.nth(5).click() // A second click takes the event back.
  assert.equal(await cards.nth(3).getAttribute('aria-pressed'),'true')
  assert.equal(await cards.nth(5).getAttribute('aria-pressed'),'false')
  assert.equal((await teacher.textContent(`[data-event="${first}"] .class-pick-badge`)).trim(),'1')
  assert.equal((await teacher.textContent(`[data-event="${second}"] .class-pick-badge`)).trim(),'2')
  assert.match(await teacher.textContent('.class-pick-bar'),/2 \/ 10/)
  await snap(teacher,'catalog')
  await teacher.setViewportSize({width:390,height:844})
  await snap(teacher,'catalog-mobile')
  await teacher.setViewportSize({width:1440,height:900})
  await teacher.getByRole('button',{name:'Дайын',exact:true}).click()

  // The form kept the title and settings while the teacher was in the catalog.
  await teacher.locator('.class-create').waitFor()
  assert.equal(await teacher.inputValue('.class-field input'),'8-сынып · Таңдау сабағы')
  assert.equal(await teacher.getAttribute('.class-choice [aria-checked=true]:text("60 сек")','aria-checked'),'true')
  assert.equal(await teacher.locator('ol.class-picked li').count(),2)
  assert.ok(await teacher.locator('fieldset.class-filters select').first().isDisabled())
  await teacher.getByRole('radio',{name:'4 нұсқадан таңдау'}).click()
  await snap(teacher,'form-manual')
  await teacher.getByRole('button',{name:'Сабақ бөлмесін ашу'}).click()
  await teacher.locator('.class-qr').first().waitFor()
  const code=(await teacher.textContent('.class-join .class-code')).trim()
  const lesson=await (await teacher.request.get(url+'/api/class/'+code)).json()
  assert.equal(lesson.answers,'choices')
  assert.equal(lesson.picked,true)
  assert.equal(lesson.round_count,2)

  const student=await open({width:390,height:844})
  await student.goto(url+'/#class/'+code)
  await student.fill('.class-name-form input','Әлия')
  await student.getByRole('button',{name:'Аватар таңдау'}).click()
  await student.locator('.class-avatars [data-avatar="ukili"]').click()
  await student.getByRole('button',{name:'Сабаққа қосылу'}).click()
  await student.locator('.class-me .duel-wait').waitFor()
  await teacher.waitForFunction(()=>document.querySelectorAll('.class-board li').length===1,null,{timeout:8000})
  await teacher.getByRole('button',{name:'Ойынды бастау'}).click()
  await student.locator('[data-state="playing"]').waitFor({timeout:20000})

  // The student answers with buttons: no year slider and no map.
  const state=await (await student.request.get(url+'/api/game')).json()
  assert.equal(state.round_count,2)
  assert.equal(state.choices.years.length,4)
  assert.equal(state.choices.places.length,4)
  assert.equal(await student.locator('#year-number').count(),0)
  assert.equal(await student.getByRole('button',{name:'Картаны ашу'}).count(),0)
  const submit=student.getByRole('button',{name:'Жауап беру'})
  assert.ok(await submit.isDisabled())
  const years=student.getByRole('radiogroup',{name:'Жылды таңдаңыз'}).getByRole('radio')
  const places=student.getByRole('radiogroup',{name:'Орынды таңдаңыз'}).getByRole('radio')
  assert.equal(await years.count(),4)
  assert.equal(await places.count(),4)
  let saved=student.waitForResponse(r=>r.url().endsWith('/draft'))
  await years.nth(1).click()
  await saved
  saved=student.waitForResponse(r=>r.url().endsWith('/draft'))
  await places.nth(2).click()
  await saved
  assert.equal(await years.nth(1).getAttribute('aria-checked'),'true')
  assert.equal(await places.nth(2).getAttribute('aria-checked'),'true')
  await snap(student,'round-mobile')
  await student.setViewportSize({width:1440,height:900})
  await snap(student,'round')
  // A refresh keeps the chosen options.
  await student.reload()
  await student.locator('[data-state="playing"]').waitFor({timeout:20000})
  assert.equal(await years.nth(1).getAttribute('aria-checked'),'true')
  assert.equal(await places.nth(2).getAttribute('aria-checked'),'true')
  await submit.click()
  await student.locator('.result-action .class-board').waitFor({timeout:10000})
  const result=(await (await student.request.get(url+'/api/game')).json()).results[0]
  assert.equal(result.guess.year,state.choices.years[1])
  assert.equal(result.canonical_event_id,first)
  await snap(student,'result')
  // Values outside the options are refused by the server.
  await student.getByRole('button',{name:'Келесі раунд'}).click()
  await student.locator('[data-state="playing"]').waitFor({timeout:20000})
  const next=await (await student.request.get(url+'/api/game')).json()
  assert.equal(next.results.length,1)
  const odd=await student.request.post(url+`/api/game/${next.game_id}/${next.round}/draft`,{data:{year:[1,2,3].find(y=>!next.choices.years.includes(y)),point:null,revision:5}})
  assert.equal(odd.status(),409)

  // The teacher opens the lesson results: statistics by student and round, Excel and PDF.
  await teacher.setViewportSize({width:1440,height:900})
  await teacher.getByRole('button',{name:'Нәтиже мен статистика'}).click()
  await teacher.locator('.report-rating').waitFor()
  assert.match(await teacher.textContent('.report-rating tbody'),/Әлия/)
  assert.match(await teacher.textContent('.report-tiles'),/1 \/ 1/)
  const card=teacher.locator('.report-student[data-current=true]')
  assert.equal(await card.locator('tbody tr').count(),1)
  assert.ok((await card.textContent()).includes(state.choices.places[2].label))
  assert.equal(await teacher.locator('.report-section table').nth(2).locator('tbody tr').count(),2)
  const [download]=await Promise.all([teacher.waitForEvent('download'),teacher.getByRole('link',{name:'Excel жүктеу'}).click()])
  assert.equal(download.suggestedFilename(),`QaidaQashan-сабақ-${code}.xlsx`)
  await download.saveAs('qa/pick-report.xlsx')
  await snap(teacher,'report')
  await teacher.pdf({path:'qa/pick-report.pdf'})
  await teacher.setViewportSize({width:390,height:844})
  await snap(teacher,'report-mobile')
  // Students cannot open the results.
  assert.equal((await student.request.get(url+`/api/classes/${code}/report`)).status(),401)
  await student.goto(url+`/#class/${code}/report`)
  await student.locator('.report').waitFor({state:'detached',timeout:3000})
  assert.equal(await student.locator('.report').count(),0)
  assert.deepEqual(errors,[])
  console.log('lessonpick PASS', code)
} finally { await browser.close() }
