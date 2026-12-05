// Lesson rooms: a teacher opens a room, two students join without an account, the teacher starts
// and finishes the lesson. Run against a server with a scratch database: it registers a test teacher.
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
  page.on('dialog',d=>d.accept())
  await page.route('https://tile.openstreetmap.org/**',r=>r.abort())
  return page
}
async function snap(page,name) {
  await page.evaluate(()=>document.fonts.ready)
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Horizontal overflow '+name)
  await page.screenshot({path:'qa/class-'+name+'.png',fullPage:true})
}
try {
  const teacher=await open({width:1440,height:900})
  await teacher.goto(url+'/#class')
  await teacher.locator('.class-teacher .auth-form').waitFor()
  assert.equal(await teacher.getAttribute('.auth-role [aria-checked=true]','aria-checked'),'true')
  assert.match(await teacher.textContent('.auth-role [aria-checked=true]'),/Мұғалім/)
  await snap(teacher,'join-anonymous')
  const password='T'+Math.random().toString(36).slice(2,12)
  await teacher.fill('.class-teacher input[name=name]','Тексеру мұғалімі')
  await teacher.fill('.class-teacher input[name=email]',`teacher-${Date.now()}@example.test`)
  await teacher.fill('.class-teacher input[name=password]',password)
  await teacher.fill('.class-teacher input[name=repeat]',password)
  await teacher.click('.class-teacher .auth-submit')
  await teacher.locator('.class-create').waitFor()
  await snap(teacher,'lobby')
  await teacher.getByRole('radio',{name:'60 сек'}).click()
  await teacher.fill('.class-field input','7-сынып · Тексеру сабағы')
  await teacher.getByRole('button',{name:'Сабақ бөлмесін ашу'}).click()
  await teacher.locator('.class-qr').first().waitFor()
  const code=(await teacher.textContent('.class-join .class-code')).trim()
  assert.match(code,/^[A-Z2-9]{6}$/)
  assert.ok((await teacher.textContent('.class-link')).endsWith('#class/'+code))
  assert.ok(await teacher.getByRole('button',{name:'Ойынды бастау'}).isDisabled())
  await snap(teacher,'teacher-empty')

  // Students write a name, then pick an avatar that nobody in the lesson has taken.
  async function join(page,name,avatar) {
    await page.fill('.class-name-form input',name)
    await page.getByRole('button',{name:'Аватар таңдау'}).click()
    await page.locator(`.class-avatars [data-avatar="${avatar}"]`).click()
    await page.getByRole('button',{name:'Сабаққа қосылу'}).click()
  }
  const students=[]
  for (const [name,avatar,viewport] of [['Ару Серікқызы','ukili',{width:390,height:844}],['Диас','batyr',{width:360,height:740}],['Артық оқушы','aidarly',{width:390,height:844}]]) {
    const page=await open(viewport)
    await page.goto(url+'/#class/'+code)
    await page.locator('.class-name-form').waitFor()
    if (!students.length) await snap(page,'student-invite')
    if (students.length===1) {
      // Aru's avatar is no longer available to Dias.
      await page.fill('.class-name-form input',name)
      await page.getByRole('button',{name:'Аватар таңдау'}).click()
      await page.waitForFunction(()=>document.querySelector('.class-avatars [data-avatar="ukili"]')?.disabled,null,{timeout:8000})
      await snap(page,'student-avatars')
      await page.getByRole('button',{name:'Атты өзгерту'}).click()
    }
    await join(page,name,avatar)
    await page.locator('.class-me .duel-wait').waitFor()
    assert.equal(await page.getAttribute('.class-me .class-face','aria-label'),
      {ukili:'Үкілі қыз',batyr:'Батыр',aidarly:'Айдарлы бала'}[avatar])
    students.push(page)
  }
  const kicked=students.pop()
  await snap(students[0],'student-wait')
  // A second student cannot take the same name.
  const copy=await open({width:390,height:844})
  await copy.goto(url+'/#class/'+code)
  await join(copy,'ару серікқызы','khan')
  await copy.locator('.class-name-form .auth-error').waitFor()

  await teacher.waitForFunction(()=>document.querySelectorAll('.class-board li svg.class-face').length===3,null,{timeout:8000})
  await teacher.getByRole('button',{name:'Ойынды бастау'}).click()
  for (const page of [...students,kicked]) await page.locator('[data-state="playing"]').waitFor({timeout:20000})
  // The teacher removes a student in the middle of round 1: that game stops for good.
  await teacher.getByRole('button',{name:'Артық оқушы оқушысын сабақтан шығару'}).click()
  await teacher.waitForFunction(()=>document.querySelectorAll('.class-board li').length===2,null,{timeout:8000})
  await kicked.getByRole('heading',{name:'Сабақтан шығарылдыңыз'}).waitFor({timeout:12000})
  assert.equal(await (await kicked.request.get(url+'/api/game')).json(),null)
  assert.equal((await kicked.request.post(url+'/api/game',{data:{mode:'class',room:code}})).status(),410)
  await snap(kicked,'student-removed')
  const state=await (await students[0].request.get(url+'/api/game')).json()
  assert.equal(state.mode,'class')
  assert.equal(state.class,code)
  assert.equal(state.round_seconds,60)
  assert.ok(!state.hints)
  await students[0].waitForTimeout(500)
  await snap(students[0],'student-round')

  // Students answer round 1 through the interface.
  async function answer(page,year,x) {
    await page.fill('#year-number',year)
    await page.getByRole('button',{name:'Картаны ашу'}).click()
    const canvas=page.locator('.map-canvas')
    await canvas.locator('path').first().waitFor({state:'attached'})
    const box=await canvas.boundingBox()
    const saved=page.waitForResponse(r=>r.url().endsWith('/draft') && !!r.request().postDataJSON().point)
    await canvas.click({position:{x:box.width*x,y:box.height*.56}})
    await saved
    await page.getByRole('button',{name:'Дайын'}).click()
    await page.getByRole('button',{name:'Жауап беру'}).click()
  }
  const [aru,dias]=students
  await answer(aru,'-4999',.15)
  // The rating stays closed until every student has answered the round.
  await aru.locator('.result-action .class-wait-card').waitFor({timeout:10000})
  assert.match(await aru.textContent('.class-wait-card'),/1 \/ 2 оқушы 1-раундқа жауап берді/)
  await snap(aru,'student-waiting')
  await teacher.locator('.class-round-state').filter({hasText:'1-раунд · 1 / 2'}).waitFor({timeout:10000})
  await answer(dias,'1900',.5)
  await dias.locator('.result-action .class-board').waitFor({timeout:10000})
  await aru.locator('.result-action .class-board').waitFor({timeout:10000})
  assert.match(await aru.textContent('.result-action .class-board header'),/1-раундтан кейін/)
  const scores=await (await teacher.request.get(url+'/api/class/'+code)).json()
  const total=name=>scores.players.find(p=>p.name===name).total
  if (total('Диас')>total('Ару Серікқызы')) {
    // Dias joined second, so a higher score lifts him above Aru with a badge.
    await dias.locator('.class-board li[data-rise] .class-rise').waitFor({timeout:5000})
    assert.match(await dias.textContent('.class-board li:first-child'),/Диас/)
  }
  await aru.waitForTimeout(1600)
  await snap(aru,'student-result')
  await snap(dias,'student-result-2')
  const page=aru

  await teacher.waitForFunction(()=>[...document.querySelectorAll('.class-board li')].every(li=>li.textContent.includes('1 / 5 раунд')),null,{timeout:10000})
  await snap(teacher,'teacher-playing')
  await teacher.setViewportSize({width:390,height:844})
  await snap(teacher,'teacher-mobile')
  await teacher.setViewportSize({width:1440,height:900})
  await teacher.getByRole('button',{name:'Экранға шығару'}).click()
  await teacher.locator('.class-qr-modal[open]').waitFor()
  await teacher.screenshot({path:'qa/class-projector.png'})
  await teacher.keyboard.press('Escape')

  // Dias moves on to round 2, Aru stays on the round 1 result.
  await dias.getByRole('button',{name:'Келесі раунд'}).click()
  await dias.locator('[data-state="playing"]').waitFor({timeout:20000})
  await teacher.getByRole('button',{name:'Сабақты аяқтау'}).click()
  await teacher.getByText('Сабақ аяқталды. Рейтинг бекітілді.').waitFor()
  // The finish stops every lesson game: a student in a round is sent to the final rating,
  // and the next round no longer opens.
  await dias.getByRole('heading',{name:'Сабақ аяқталды'}).waitFor({timeout:12000})
  assert.equal(await (await dias.request.get(url+'/api/game')).json(),null)
  await aru.getByRole('button',{name:'Келесі раунд'}).click()
  await aru.getByRole('heading',{name:'Сабақ аяқталды'}).waitFor({timeout:10000})
  await students[1].goto(url+'/#class/'+code)
  await students[1].getByRole('heading',{name:'Сабақ аяқталды'}).waitFor({timeout:10000})
  await snap(students[1],'student-finished')
  const late=await open({width:390,height:844})
  await late.goto(url+'/#class/'+code)
  await late.getByRole('heading',{name:'Бұл сабақ аяқталды'}).waitFor()
  assert.deepEqual(errors,[])
  console.log('classroom PASS', code)
} finally { await browser.close() }
