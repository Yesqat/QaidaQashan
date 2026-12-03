import { Minus, Plus } from 'lucide-react'
import type { CSSProperties } from 'react'

const MIN = 552, MAX = 2006
export function parseYear(raw:string) {
  const n = Number(raw)
  return /^\d{3,4}$/.test(raw) && n >= MIN && n <= MAX ? n : null
}

export function YearPicker({text, change}: {text:string; change:(text:string, slider?:boolean)=>void}) {
  const value = parseYear(text)
  const invalid = text !== '' && value === null
  function step(n:number) {
    const next = value === null ? n > 0 ? MIN : MAX : Math.max(MIN, Math.min(MAX, value+n))
    change(String(next))
  }
  return <div className="year-picker">
    <label htmlFor="year-number">Жыл</label>
    <div className="year-number" data-invalid={invalid}>
      <button aria-label="Бір жыл азайту" disabled={value===MIN} onClick={()=>step(-1)}><Minus/></button>
      <input id="year-number" value={text} placeholder="—" inputMode="numeric" autoComplete="off"
        aria-invalid={invalid} aria-label="Жыл, 552 мен 2006 аралығы"
        onFocus={e=>e.target.select()} onChange={e=>change(e.target.value)}
        onKeyDown={e=>{
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            step(e.key === 'ArrowUp' ? 1 : -1)
          }
        }}/>
      <button aria-label="Бір жыл қосу" disabled={value===MAX} onClick={()=>step(1)}><Plus/></button>
    </div>
    <div className="year-track" data-empty={value===null}
      style={{'--picked': ((value??MIN)-MIN)/(MAX-MIN)*100+'%'} as CSSProperties}>
      <input type="range" aria-label="Жылды таңдау" aria-valuetext={value?.toString()??'Таңдалмаған'}
        min={MIN} max={MAX} step={1} value={value??MIN}
        onChange={e=>change(e.target.value,true)}
        onPointerUp={e=>change(e.currentTarget.value)}
        onKeyUp={e=>{if(e.key==='Home') change(String(MIN))}}/>
      <div className="year-scale" aria-hidden="true">
        <span>552</span><span>1000</span><span>1500</span><span>2006</span>
      </div>
    </div>
    {invalid && <small className="year-error" role="status">552 мен 2006 аралығындағы жылды енгізіңіз</small>}
  </div>
}
