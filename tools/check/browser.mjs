import {chromium} from 'playwright'
export async function launch() {
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || undefined,
    args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  // The AI notice opens on a first visit. Mark it as read so it does not cover the checked pages.
  const newPage=browser.newPage.bind(browser)
  browser.newPage=async options=>{
    const page=await newPage(options)
    await page.addInitScript(()=>{try{localStorage.setItem('qq-notice','1')}catch{}})
    return page
  }
  return browser
}
