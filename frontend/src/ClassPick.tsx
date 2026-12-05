/**
 * Picking lesson events by hand. The lesson form keeps its settings in a draft, so the teacher
 * can open the catalog, choose events in round order and come back without losing anything.
 */
import { useEffect, useState } from 'react'
import { ArrowLeft, Check, MapPin, Search } from 'lucide-react'
import { request, type Card, type Filters, type Info } from './api'
import { FilterFields, matches } from './Home'

export const PICK_LIMIT = 10
export type Picked = {id:string; title:string}
export type LessonDraft = {
  title:string; filters:Filters; rounds:number; seconds:number
  answers:'map'|'choices'; manual:boolean; picked:Picked[]
}
const KEY = 'qq-lesson-draft'
const EMPTY:LessonDraft = {title:'Қазақстан тарихы', filters:{}, rounds:5, seconds:120, answers:'map', manual:false, picked:[]}

export function loadDraft():LessonDraft {
  try { return {...EMPTY, ...JSON.parse(sessionStorage.getItem(KEY) ?? '{}')} } catch { return EMPTY }
}
export function saveDraft(draft:LessonDraft|null) {
  try { if (draft) sessionStorage.setItem(KEY, JSON.stringify(draft)); else sessionStorage.removeItem(KEY) } catch {}
}

export function Picker({info, go}:{info?:Info; go:(page:string)=>void}) {
  const [draft,setDraft] = useState(loadDraft)
  const [cards,setCards] = useState<Card[]>()
  const [failed,setFailed] = useState(false)
  const [q,setQ] = useState('')
  const [filters,setFilters] = useState<Filters>({})
  useEffect(()=>{
    let alive = true
    request<Card[]>('catalog').then(list=>{ if (alive) setCards(list) }).catch(()=>{ if (alive) setFailed(true) })
    return ()=>{ alive = false }
  },[])
  function toggle(card:Card) {
    const has = draft.picked.some(p=>p.id===card.canonical_event_id)
    if (!has && draft.picked.length>=PICK_LIMIT) return
    const picked = has ? draft.picked.filter(p=>p.id!==card.canonical_event_id)
      : [...draft.picked, {id:card.canonical_event_id, title:card.title_kk}]
    const next = {...draft, manual:true, picked}
    setDraft(next)
    saveDraft(next)
  }
  const needle = q.trim().toLocaleLowerCase('kk')
  const shown = (cards ?? []).filter(c=>matches(c,filters) &&
    [c.title_kk,c.location_label,c.source_date_text,c.region].some(s=>s.toLocaleLowerCase('kk').includes(needle)))
  const full = draft.picked.length>=PICK_LIMIT
  return <div className="library class-pick">
    <div className="library-head">
      <h1>Сабаққа оқиға таңдау</h1>
      <label className="search-box"><Search/>
        <input type="search" aria-label="Іздеу" placeholder="Атауы, орны, жылы" value={q} onChange={e=>setQ(e.target.value)}/>
      </label>
    </div>
    <p className="class-pick-lead">Оқиғаны басып таңдаңыз, қайта басса таңдау алынады. Оқушыларға оқиғалар осы ретпен беріледі.
      Ең көбі {PICK_LIMIT} оқиға.</p>
    <FilterFields info={info} filters={filters} setFilters={setFilters}/>
    {failed ? <div className="play-warning" role="alert">Каталог жүктелмеді. Бетті жаңартып көріңіз.</div>
      : !cards ? <p role="status">Жүктелуде…</p>
      : <>
        <div className="library-count"><span role="status">{shown.length ? shown.length+' оқиға' : 'Оқиға табылмады.'}</span></div>
        <ul className="catalog-list">
          {shown.map(c=>{
            const index = draft.picked.findIndex(p=>p.id===c.canonical_event_id)
            return <li key={c.canonical_event_id}>
              <button type="button" className="event-card" aria-pressed={index>=0} disabled={index<0 && full}
                data-event={c.canonical_event_id} onClick={()=>toggle(c)}>
                <span className="catalog-preview"><img src={c.preview} alt="" loading="lazy"/></span>
                {index>=0 && <span className="class-pick-badge" aria-label={`${index+1}-раунд`}>{index+1}</span>}
                <span className="event-meta">{c.source_date_text}</span>
                <strong>{c.title_kk}</strong>
                <span className="event-location"><MapPin/>{c.location_label}</span>
              </button>
            </li>
          })}
        </ul>
      </>}
    <div className="class-pick-bar">
      <span><b>{draft.picked.length} / {PICK_LIMIT}</b> оқиға таңдалды{full ? ' · шегіне жетті' : ''}</span>
      <button type="button" className="qq-primary" onClick={()=>go('class')}>
        {draft.picked.length ? <><Check/>Дайын</> : <><ArrowLeft/>Формаға оралу</>}
      </button>
    </div>
  </div>
}
