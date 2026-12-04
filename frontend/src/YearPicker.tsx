import { Minus, Plus } from 'lucide-react'
import type { CSSProperties } from 'react'
import { MIN_YEAR as MIN, maxYear, yearLabel } from './api'

// The text keeps what the player typed. A leading "-" marks б.з.д., so "-500" is 500 б.з.д.
export function parseYear(raw:string) {
  const bce = raw.startsWith('-')
  const digits = bce ? raw.slice(1) : raw
  if (!/^\d{1,4}$/.test(digits) || Number(digits) < 1) return null
  const year = bce ? 1 - Number(digits) : Number(digits)
  return year >= MIN && year <= maxYear() ? year : null
}
export const yearText = (year:number|null) => year === null ? '' : year <= 0 ? '-' + (1 - year) : String(year)

export function YearPicker({text, change}: {text:string; change:(text:string, slider?:boolean)=>void}) {
  const MAX = maxYear()
  const value = parseYear(text)
  const bce = text.startsWith('-')
  const digits = bce ? text.slice(1) : text
  const invalid = digits !== '' && value === null
  function step(n:number) {
    const next = value === null ? n > 0 ? MIN : MAX : Math.max(MIN, Math.min(MAX, value+n))
    change(yearText(next))
  }
  return <div className="year-picker">
    <label htmlFor="year-number">Жыл</label>
    <div className="year-number" data-invalid={invalid}>
      <button aria-label="Бір жыл азайту" disabled={value===MIN} onClick={()=>step(-1)}><Minus/></button>
      <input id="year-number" value={digits} placeholder="—" inputMode="numeric" autoComplete="off"
        aria-invalid={invalid} aria-label={`Жыл, б.з.д. 5000 жыл мен ${MAX} жыл аралығы`}
        onFocus={e=>e.target.select()}
        onChange={e=>{
          const raw = e.target.value
          change(raw.startsWith('-') ? raw : (bce ? '-' : '') + raw)
        }}
        onKeyDown={e=>{
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            step(e.key === 'ArrowUp' ? 1 : -1)
          }
        }}/>
      <button aria-label="Бір жыл қосу" disabled={value===MAX} onClick={()=>step(1)}><Plus/></button>
    </div>
    <button className="year-era" aria-pressed={bce} title="Біздің заманымызға дейін"
      aria-label="Біздің заманымызға дейінгі жыл" onClick={()=>change(bce ? digits : '-' + digits)}>б.з.д.</button>
    <div className="year-track" data-empty={value===null}
      style={{'--picked': ((value??MIN)-MIN)/(MAX-MIN)*100+'%'} as CSSProperties}>
      <input type="range" aria-label="Жылды таңдау" aria-valuetext={value===null ? 'Таңдалмаған' : yearLabel(value)}
        min={MIN} max={MAX} step={1} value={value??MIN}
        onChange={e=>change(yearText(Number(e.target.value)),true)}
        onPointerUp={e=>change(yearText(Number(e.currentTarget.value)))}
        onKeyUp={e=>{if(e.key==='Home') change(yearText(MIN))}}/>
      <div className="year-scale" aria-hidden="true">
        <span>5000 б.з.д.</span><span>2500 б.з.д.</span><span>1 ж.</span><span>{MAX}</span>
      </div>
    </div>
    {invalid && <small className="year-error" role="status">б.з.д. 5000 жыл мен {MAX} жыл аралығындағы жылды енгізіңіз</small>}
  </div>
}
