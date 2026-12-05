import { useEffect, useRef } from 'react'
import { Send, TriangleAlert, X } from 'lucide-react'

// Set VITE_TELEGRAM_URL in frontend/.env.local, for example https://t.me/your_username, then rebuild.
// Without it, the Telegram button and the sentence about it are hidden.
export const TELEGRAM_URL = import.meta.env.VITE_TELEGRAM_URL?.trim() || ''
// The notice opens every time the site is opened. Once closed, it stays closed until the next visit,
// so moving between pages of the site does not bring it back.
let seen = false

export function noticeSeen() {
  return seen
}

export function Notice({open, onClose}:{open:boolean; onClose:()=>void}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const dialog = ref.current!
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  },[open])
  function close() {
    seen = true
    onClose()
  }
  return <dialog ref={ref} className="instructions notice-modal" aria-labelledby="notice-title"
    aria-describedby="notice-text" onClose={close}>
    <div>
      <header>
        <h2 id="notice-title"><span className="notice-icon" aria-hidden="true"><TriangleAlert/></span>Ескерту!</h2>
        <button aria-label="Ескертуді жабу" onClick={()=>ref.current?.close()}><X/></button>
      </header>
      <div id="notice-text">
        <p>Ойындағы тарихи оқиғаларға арналған 360° суреттер <b>жасанды интеллект (ЖИ) көмегімен</b> жасалған.
          Сондықтан киімде, ғимаратта, адам бейнесінде немесе басқа бөлшектерде қателер кездесуі мүмкін.
          Түсіністікпен қарауыңызды сұраймыз.</p>
        {TELEGRAM_URL && <p>Түзетуді қажет ететін тұстарды байқасаңыз немесе ойынды жақсарту туралы идеяңыз болса,
          ұсыныстарыңызды бізге Telegram арқылы жібере аласыз.</p>}
      </div>
      <footer>
        {TELEGRAM_URL && <a className="notice-telegram" href={TELEGRAM_URL} target="_blank" rel="noopener noreferrer"><Send/>Telegram-ға жазу</a>}
        <button className="notice-ok" onClick={()=>ref.current?.close()}>Түсіндім</button>
      </footer>
    </div>
  </dialog>
}
