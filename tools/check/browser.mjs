import {chromium} from 'playwright'
export function launch() {
  return chromium.launch({executablePath:process.env.CHROME_PATH || undefined,
    args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
}

