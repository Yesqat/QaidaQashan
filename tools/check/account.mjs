// From project root, after starting production build. Run against a server with a scratch database:
// it registers a test player and deletes the account. Privacy page, password reset link and
// reset page, and account deletion on desktop and phone.
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {launch} from './browser.mjs'
const url=process.env.APP_URL || 'http://127.0.0.1:8000'
const browser=await launch()
await mkdir('qa',{recursive:true})
try {
  for (const device of ['desktop','mobile']) {
    const mobile=device==='mobile'
    const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:900},
      hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce'})
    const errors=[]
    page.on('pageerror',e=>errors.push(String(e)))
    const snap=async name=>{
      await page.evaluate(()=>document.fonts.ready)
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Horizontal overflow '+name)
      await page.screenshot({path:`qa/${device}-account-${name}.png`,fullPage:true})
    }
    const button=name=>page.getByRole('button',{name,exact:true})
    const info=await (await page.request.get(url+'/api/info')).json()

    // The privacy page opens from the home page and returns to it.
    await page.goto(url)
    await page.locator('.home').waitFor()
    await page.getByRole('link',{name:'Құпиялылық саясаты'}).click()
    await page.getByRole('heading',{name:'Құпиялылық саясаты'}).waitFor()
    assert.match(await page.locator('.privacy').innerText(),/qq_session[\s\S]*qq_login[\s\S]*Аккаунтты жою/)
    await snap('privacy')
    await page.locator('.privacy-page header').getByRole('button',{name:'Басты бет'}).click()
    await page.locator('.home').waitFor()

    // Registration links to the policy. The reset link is shown only when the server can send e-mail.
    await page.locator('.account-btn:visible').first().click()
    const dialog=page.locator('dialog.account-modal')
    await dialog.locator('.auth-form').waitFor()
    assert.equal(await dialog.locator('a[href="/#privacy"]').getAttribute('target'),'_blank')
    await dialog.getByRole('tab',{name:'Кіру'}).click()
    const forgot=dialog.getByRole('button',{name:'Құпиясөзді ұмыттыңыз ба?'})
    assert.equal(await forgot.count(),info.password_reset?1:0)
    if (info.password_reset) {
      await forgot.click()
      await dialog.locator('input[name=email]').fill(`nobody-${Date.now()}@example.test`)
      await button('Сілтеме жіберу').click()
      await dialog.locator('.auth-done').waitFor()
      await snap('forgot')
      await button('Кіру бетіне оралу').click()
    }
    await dialog.getByRole('tab',{name:'Тіркелу'}).click()

    const password='T'+Math.random().toString(36).slice(2,12)
    await dialog.locator('input[name=name]').fill('Тексеру ойыншысы')
    await dialog.locator('input[name=email]').fill(`player-${device}-${Date.now()}@example.test`)
    await dialog.locator('input[name=password]').fill(password)
    await dialog.locator('input[name=repeat]').fill(password)
    await dialog.locator('.auth-submit').click()
    // Signing in closes the dialog. Open it again to reach the account.
    await dialog.waitFor({state:'hidden'})
    await page.locator('.account-btn:visible').first().click()
    await dialog.locator('.account-card').waitFor()
    assert.equal((await (await page.request.get(url+'/api/me')).json()).has_password,true)

    // Deleting asks again, and a wrong password changes nothing.
    await button('Аккаунтты жою').click()
    await dialog.locator('.account-delete').waitFor()
    await snap('delete')
    await button('Бас тарту').click()
    assert.equal(await dialog.locator('.account-delete').count(),0)
    await button('Аккаунтты жою').click()
    assert.ok(await button('Біржола жою').isDisabled())
    await dialog.locator('.account-delete input[name=password]').fill('wrong-password')
    await button('Біржола жою').click()
    assert.equal(await dialog.locator('.account-delete [role=alert]').innerText(),'Құпиясөз қате.')
    assert.ok(await page.request.get(url+'/api/me').then(r=>r.json()))
    await dialog.locator('.account-delete input[name=password]').fill(password)
    await button('Біржола жою').click()
    await dialog.waitFor({state:'hidden'})
    await page.waitForFunction(()=>document.querySelector('.account-name')?.textContent==='Кіру')
    assert.equal(await (await page.request.get(url+'/api/me')).json(),null)

    // The page behind the e-mail link reports a spent or wrong link.
    await page.goto(url+'/#reset/not-a-real-token')
    await page.getByRole('heading',{name:'Жаңа құпиясөз'}).waitFor()
    await page.fill('input[name=password]','secret-2')
    await page.fill('input[name=repeat]','secret-3')
    await button('Сақтау').click()
    assert.equal(await page.locator('.auth-error').innerText(),'Құпиясөздер сәйкес келмейді.')
    await page.fill('input[name=repeat]','secret-2')
    await button('Сақтау').click()
    await page.waitForFunction(()=>document.querySelector('.auth-error')?.textContent!=='Құпиясөздер сәйкес келмейді.')
    assert.match(await page.locator('.auth-error').innerText(),
      info.password_reset?/Сілтеме жарамсыз/:/Сервермен байланыс болмады|бапталмаған/)
    await snap('reset')
    assert.deepEqual(errors,[])
    await page.close()
    console.log(device,'account PASS',info.password_reset?'with reset':'without reset')
  }

  // A teacher finishes a running lesson before deleting the account, which deletes the lessons too.
  const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'})
  const button=name=>page.getByRole('button',{name,exact:true})
  await page.goto(url)
  await page.locator('.account-btn:visible').first().click()
  const dialog=page.locator('dialog.account-modal')
  await dialog.getByRole('radio',{name:/Мұғалім/}).click()
  const password='T'+Math.random().toString(36).slice(2,12)
  await dialog.locator('input[name=name]').fill('Тексеру мұғалімі')
  await dialog.locator('input[name=email]').fill(`teacher-delete-${Date.now()}@example.test`)
  await dialog.locator('input[name=password]').fill(password)
  await dialog.locator('input[name=repeat]').fill(password)
  await dialog.locator('.auth-submit').click()
  await dialog.waitFor({state:'hidden'})
  const post=async path=>(await page.request.post(url+'/api/'+path,{data:path==='classes'?{title:'Жойылатын сабақ'}:{}})).json()
  const {code}=await post('classes')
  await post(`classes/${code}/start`)
  await page.locator('.account-btn:visible').first().click()
  await button('Аккаунтты жою').click()
  assert.match(await dialog.locator('.account-delete p').first().innerText(),/сабағыңыз/)
  await dialog.locator('.account-delete input[name=password]').fill(password)
  await button('Біржола жою').click()
  assert.match(await dialog.locator('.account-delete [role=alert]').innerText(),/сабақты аяқтаңыз/)
  await page.screenshot({path:'qa/desktop-account-teacher.png'})
  await post(`classes/${code}/finish`)
  await button('Біржола жою').click()
  await dialog.waitFor({state:'hidden'})
  assert.equal(await (await page.request.get(url+'/api/me')).json(),null)
  assert.equal((await page.request.get(url+'/api/class/'+code)).status(),404)
  console.log('teacher account PASS')
} finally { await browser.close() }
