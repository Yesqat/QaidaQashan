import {chromium} from 'playwright'
export async function launch() {
  const violations=new Set()
  const ignore=process.env.CSP_IGNORE ? new RegExp(process.env.CSP_IGNORE) : null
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
    // The browser logs every Content-Security-Policy violation, enforced or report-only.
    // CSP_IGNORE is an optional pattern for scripts this computer injects, such as an antivirus.
    page.on('console',message=>{
      const text=message.text()
      if (/Content.Security.Policy/i.test(text) && !(ignore && ignore.test(text))) violations.add(text.slice(0,300))
    })
    return page
  }
  const close=browser.close.bind(browser)
  browser.close=async()=>{
    await close()
    if (violations.size) {
      console.error(['Content-Security-Policy violations:',...violations].join(String.fromCharCode(10)))
      process.exitCode=1
    }
  }
  return browser
}
