import {chromium} from 'playwright'
export async function launch() {
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || undefined,
    args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  // The AI notice opens on every visit. Keep it closed so it does not cover the checked pages.
  const newPage=browser.newPage.bind(browser)
  browser.newPage=async options=>{
    const page=await newPage(options)
    await page.addInitScript(()=>{
      const show=HTMLDialogElement.prototype.showModal
      HTMLDialogElement.prototype.showModal=function(){ if (!this.classList.contains('notice-modal')) show.call(this) }
    })
    return page
  }
  return browser
}
