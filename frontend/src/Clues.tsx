import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Focus, Rotate3D, X } from 'lucide-react'
import type { Asset, Clue, Facts } from './api'

const Viewer = lazy(()=>import('./PanoramaViewer').then(m=>({default:m.PanoramaViewer})))
export const clueRole = {location:'Орын',time:'Кезең',event:'Оқиға'}

function position(c:Clue,asset:Asset) {
  const sectors = ['Алда','Алда, оң жақта','Оң жақта','Артта, оң жақта','Артта','Артта, сол жақта','Сол жақта','Алда, сол жақта']
  const direction = Math.round((c.yaw-asset.initial_yaw)/45)
  const vertical = c.pitch>20?', жоғарыда':c.pitch< -20?', төменде':''
  return sectors[(direction%8+8)%8] + vertical
}

function Review({asset,clues,initial,onClose}:{
  asset:Asset; clues:Clue[]; initial:number; onClose:()=>void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [focus,setFocus] = useState<Clue|undefined>(clues[initial])
  const index = clues.findIndex(c=>c.id===focus?.id)
  function step(n:number) {
    setFocus(clues[(index+n+clues.length)%clues.length])
  }
  useLayoutEffect(()=>{
    ref.current!.showModal()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return ()=>{document.body.style.overflow=overflow}
  },[])
  return <dialog className="review qq-play" ref={ref} aria-label="Көріністі зерттеу" onClose={onClose}>
    <Suspense fallback={<div className="sphere-cover">Жүктелуде…</div>}>
      <Viewer asset={asset} focus={focus} review/>
    </Suspense>
    <div className="review-head">
      <span className="art-label">Көркем реконструкция</span>
      <button className="qq-light" onClick={()=>ref.current!.close()}><X/>Жабу</button>
    </div>
    {focus ? <div className="review-card">
      <header>
        <span>{clueRole[focus.supports]} · {index+1} / {clues.length}</span>
        <button onClick={()=>setFocus({...focus})} title="Белгіге оралу" aria-label="Белгіге оралу"><Focus/></button>
        <button onClick={()=>step(-1)} aria-label="Алдыңғы белгі"><ArrowLeft/></button>
        <button onClick={()=>step(1)} aria-label="Келесі белгі"><ArrowRight/></button>
      </header>
      <div key={index} aria-live="polite">
        <strong>{focus.description_kk}</strong>
        <p>{focus.reveal_text_kk}</p>
      </div>
    </div> : clues.length>0 && <button className="qq-light reveal-first" onClick={()=>setFocus(clues[0])}>
      <Focus/>Белгілерді көрсету
    </button>}
  </dialog>
}

// Retain all clues in the review, with at least one of each kind in the first row.
function order(clues:Clue[]) {
  const sorted = [...clues].sort((a,b)=>Number(b.importance==='primary')-Number(a.importance==='primary'))
  const main = Object.keys(clueRole).map(kind=>sorted.find(c=>c.supports===kind)).filter(c=>!!c)
  return [...new Set([...main,...sorted])]
}
export function Clues({facts,asset=facts.asset}:{facts:Facts; asset?:Asset}) {
  const [open,setOpen] = useState<number|null>(null)
  if (!asset) return null
  const clues = order(facts.visible_clues??[])
  return <section className="clues">
    <header>
      {clues.length>0 && <h2>Қалай тануға болатын еді?</h2>}
      <button className="map-open" onClick={()=>setOpen(-1)}><Rotate3D/>Көріністі зерттеу</button>
    </header>
    {clues.length>0 && <>
      <p>Бағыттар бастапқы көрініске қатысты берілген. Бұл белгілердің өзі нақты жыл мен орынды дәлелдемейді.</p>
      <ul>{clues.slice(0,3).map((clue,i)=><li key={clue.id}>
        <span>{clueRole[clue.supports]} · {position(clue,asset)}</span>
        <h3>{clue.description_kk}</h3>
        <p>{clue.reveal_text_kk}</p>
        <button onClick={()=>setOpen(i)}><Focus/>Белгіні көру</button>
      </li>)}</ul>
    </>}
    {open!==null && <Review asset={asset} clues={clues} initial={open} onClose={()=>setOpen(null)}/>}
  </section>
}
