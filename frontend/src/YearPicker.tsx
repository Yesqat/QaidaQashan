import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react'
import { MIN_YEAR as MIN, maxYear, yearLabel } from './api'

// The text keeps the chosen year. A leading "-" marks б.з.д., so "-500" is 500 б.з.д.
export function parseYear(raw:string) {
  const bce = raw.startsWith('-')
  const digits = bce ? raw.slice(1) : raw
  if (!/^\d{1,4}$/.test(digits) || Number(digits) < 1) return null
  const year = bce ? 1 - Number(digits) : Number(digits)
  return year >= MIN && year <= maxYear() ? year : null
}
export const yearText = (year:number|null) => year === null ? '' : year <= 0 ? '-' + (1 - year) : String(year)

// A horizontal ruler the player drags, like a measuring tape. Years scroll past a fixed centre
// mark; the chosen year shows above. No year is typed. The ruler floats over the scene.
const PX = 6                 // pixels per year
const DEFAULT = 1000         // where the ruler sits before the player chooses
const MINOR = 10             // a small tick every ten years
const MID = 50               // a taller tick every fifty years
const MAJOR = 100            // a labelled tick every hundred years
// A flick lets the ruler coast and slow down like a tape measure, so crossing many
// years is quick while a slow drag still lands on an exact year.
const FRICTION = 0.004       // how fast the glide slows (per millisecond)
const FLICK_MIN = 0.02       // years/ms; a gentler release just settles, no coasting
const STOP_VEL = 0.012       // years/ms; the glide ends once it slows below this
const MAX_VEL = 0.6          // years/ms; cap so one jump can never fling it far

function clamp(year:number) {
  return Math.max(MIN, Math.min(maxYear(), Math.round(year)))
}

// Static ticks for the whole range, rendered once and then only shifted.
function ticks() {
  const start = Math.floor(MIN / MINOR) * MINOR
  const end = Math.ceil(maxYear() / MINOR) * MINOR
  const items = []
  for (let y = start; y <= end; y += MINOR) {
    const kind = y % MAJOR === 0 ? 'major' : y % MID === 0 ? 'mid' : 'minor'
    items.push(<span key={y} className={'tick ' + kind} style={{left:(y - MIN) * PX + 'px'} as CSSProperties}>
      {kind === 'major' && <b>{yearLabel(y)}</b>}
    </span>)
  }
  return items
}
const TICKS = ticks()

export function YearPicker({text, change}: {text:string; change:(text:string, slider?:boolean)=>void}) {
  const value = parseYear(text)
  const shown = value ?? DEFAULT
  const drag = useRef<{x:number; year:number; moved:boolean; vel:number; lastX:number; lastT:number} | null>(null)
  const spin = useRef<number | undefined>(undefined)
  const strip = useRef<HTMLDivElement>(null)
  const rail = useRef<HTMLDivElement>(null)
  const [width,setWidth] = useState(0)

  // Track the rail's width so the chosen year can sit exactly under the centre mark.
  useEffect(()=>{
    if (!rail.current) return
    const observer = new ResizeObserver(([entry])=>setWidth(entry.contentRect.width))
    observer.observe(rail.current)
    return ()=>observer.disconnect()
  },[])
  // Shift the whole strip so the chosen year sits under the centre mark.
  useEffect(()=>{
    if (strip.current) strip.current.style.transform = `translateX(${width / 2 - (shown - MIN) * PX}px)`
  },[shown, width])
  // Stop any coasting when the ruler goes away (e.g. the round ends).
  useEffect(()=>()=>{ if (spin.current) cancelAnimationFrame(spin.current) },[])

  function set(year:number, sliding:boolean) {
    change(yearText(clamp(year)), sliding)
  }
  function stopSpin() {
    if (spin.current) { cancelAnimationFrame(spin.current); spin.current = undefined }
  }
  // After a flick, keep moving by the release velocity and slow down smoothly.
  function glide(year:number, velocity:number) {
    let pos = year
    let vel = Math.max(-MAX_VEL, Math.min(MAX_VEL, velocity))
    let last = performance.now()
    const tick = (now:number) => {
      const dt = Math.min(now - last, 40); last = now
      pos += vel * dt
      vel *= Math.exp(-FRICTION * dt)
      const edge = pos <= MIN || pos >= maxYear()
      if (edge || Math.abs(vel) < STOP_VEL) { set(pos, false); spin.current = undefined; return }
      set(pos, true)
      spin.current = requestAnimationFrame(tick)
    }
    spin.current = requestAnimationFrame(tick)
  }
  function onPointerDown(e:ReactPointerEvent) {
    stopSpin()
    rail.current?.setPointerCapture(e.pointerId)
    drag.current = {x:e.clientX, year:shown, moved:false, vel:0, lastX:e.clientX, lastT:performance.now()}
  }
  function onPointerMove(e:ReactPointerEvent) {
    if (!drag.current) return
    const dx = e.clientX - drag.current.x
    if (Math.abs(dx) > 2) drag.current.moved = true
    // Track the recent speed (years per ms, smoothed) so a flick can coast on release.
    const now = performance.now()
    const dt = now - drag.current.lastT
    if (dt > 0) {
      const inst = -(e.clientX - drag.current.lastX) / PX / dt
      drag.current.vel = drag.current.vel * 0.6 + inst * 0.4
      drag.current.lastX = e.clientX
      drag.current.lastT = now
    }
    set(drag.current.year - dx / PX, true)
  }
  function onPointerUp(e:ReactPointerEvent) {
    if (!drag.current) return
    rail.current?.releasePointerCapture(e.pointerId)
    const {vel, moved} = drag.current
    drag.current = null
    // A quick flick keeps gliding; a slow release or a tap settles at once.
    if (moved && Math.abs(vel) >= FLICK_MIN) glide(parseYear(text) ?? DEFAULT, vel)
    else set(parseYear(text) ?? DEFAULT, false)
  }
  function onKeyDown(e:ReactKeyboardEvent) {
    stopSpin()
    const step = e.key==='PageUp'||e.key==='PageDown' ? 10 : e.shiftKey ? 10 : 1
    if (e.key==='ArrowLeft'||e.key==='ArrowDown'||e.key==='PageDown') { e.preventDefault(); set(shown - step, false) }
    else if (e.key==='ArrowRight'||e.key==='ArrowUp'||e.key==='PageUp') { e.preventDefault(); set(shown + step, false) }
    else if (e.key==='Home') { e.preventDefault(); set(MIN, false) }
    else if (e.key==='End') { e.preventDefault(); set(maxYear(), false) }
  }
  function onWheel(e:ReactWheelEvent) {
    const d = e.deltaY || e.deltaX
    if (!d) return
    stopSpin()
    set(shown + Math.sign(d) * (e.shiftKey ? 10 : 1), false)
  }

  return <div className="year-ruler">
    <div className="ruler-readout" data-empty={value===null}>
      {value===null ? 'Qashan?' : yearLabel(value)}
    </div>
    <div ref={rail} className="ruler-rail" role="slider" tabIndex={0}
      aria-label="Жылды таңдау" aria-valuemin={MIN} aria-valuemax={maxYear()}
      aria-valuenow={shown} aria-valuetext={value===null ? 'Таңдалмаған' : yearLabel(value)}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp} onKeyDown={onKeyDown} onWheel={onWheel}>
      <div ref={strip} className="ruler-strip" data-empty={value===null}>{TICKS}</div>
      <div className="ruler-center" aria-hidden="true"/>
    </div>
  </div>
}
