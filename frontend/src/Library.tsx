import { lazy, useEffect, useState, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, ChartColumn, MapPin, RotateCcw, Search } from 'lucide-react'
import { formatScore, request, type Card, type Facts, type Filters, type Info, type Progress, type Start, type User } from './api'
import { Brand, FilterFields, matches } from './Home'

const EventDetail = lazy(()=>import('./Results').then(m=>({default:m.EventDetail})))
type SearchOptions = {q:string;filters:Filters;limit:number}
type Props = {
  page:string
  info:Info
  busy:boolean
  error:string
  go:(page:string)=>void
  onStart:Start
  onRetry:()=>void
  search:SearchOptions
  setSearch:(next:SearchOptions)=>void
  user?:User|null
}
const difficulty = {easy:'Жеңіл',medium:'Орташа',hard:'Күрделі'}

function Load<T>({path,children}:{path:string; children:(data:T)=>ReactNode}) {
  const [attempt,retry] = useState(0)
  const [data,setData] = useState<T>()
  const [failed,setFailed] = useState(false)
  useEffect(()=>{
    let mounted = true
    setFailed(false)
    request<T>(path).then(value=>{if(mounted)setData(value)})
      .catch(()=>{if(mounted)setFailed(true)})
    return ()=>{mounted=false}
  },[path,attempt])
  if (failed) return <div className="play-warning" role="alert">Дерек жүктелмеді.
    <button onClick={()=>retry(v=>v+1)}>Қайта жүктеу</button></div>
  return data ? children(data) : <p role="status">Жүктелуде…</p>
}

function Catalog({info,search,setSearch,cards,go}:Props & {cards:Card[]}) {
  const {q,filters,limit} = search
  const selected = cards.filter(c=>matches(c,filters) &&
    [c.title_kk,c.location_label,c.source_date_text,c.region].some(s=>s.toLocaleLowerCase('kk').includes(q.trim().toLocaleLowerCase('kk'))))
  const filtered = q || Object.values(filters).some(Boolean)
  return <>
    <div className="library-head">
      <h1>Оқиғалар каталогы</h1>
      <label className="search-box"><Search/>
        <input type="search" aria-label="Іздеу" placeholder="Атауы, орны, жылы" value={q}
          onChange={e=>setSearch({filters,q:e.target.value,limit:24})}/>
      </label>
    </div>
    <FilterFields info={info} filters={filters} setFilters={filters=>setSearch({q,filters,limit:24})}/>
    <div className="library-count">
      <span role="status">{selected.length?selected.length+' оқиға':'Оқиға табылмады.'}</span>
      {filtered && <button onClick={()=>setSearch({filters:{},q:'',limit:24})}>Тазарту</button>}
    </div>
    <ul className="catalog-list">
      {selected.slice(0,limit).map(c=><li key={c.canonical_event_id}>
        <button className="event-card" onClick={()=>go('catalog/'+encodeURIComponent(c.canonical_event_id))}>
          <span className="catalog-preview"><img src={c.preview} alt="" loading="lazy"/></span>
          <span className="event-meta">{c.source_date_text} · {difficulty[c.difficulty]}</span>
          <strong>{c.title_kk}</strong>
          <span className="event-location"><MapPin/>{c.location_label}</span>
        </button>
      </li>)}
    </ul>
    {selected.length>limit && <button className="map-open more" onClick={()=>setSearch({...search,limit:limit+24})}>Көбірек көрсету</button>}
  </>
}

function Records({progress,go,busy,onStart,info,user}:Props & {progress:Progress}) {
  const [weak,setWeak] = useState(false)
  const rows = weak ? [...progress.events].sort((a,b)=>a.last_score-b.last_score) : progress.events
  const played = rows.filter(c=>c.available).length
  return <div className="records">
    <h1>Жеке прогресс</h1>
    <p>{user ? `Нәтижелер «${user.name}» аккаунтыңызға сақталады. Кез келген құрылғыдан кіріп көре аласыз.`
      : 'Нәтижелер осы браузердегі анонимді профиліңізге сақталады.'}</p>
    {!rows.length ? <div className="records-empty">
      <ChartColumn/><p>Алғашқы раундтан кейін мұнда нәтижеңіз бен қайта жаттығуға болатын оқиғалар көрсетіледі.</p>
      <button className="qq-primary" onClick={()=>go('home')}>Ойынға өту<ArrowRight/></button>
    </div> : <>
      <div className="record-stats">
        <span>Жинақтан ойналды<b>{played} / {info.ready_count}</b></span>
        <span>Өткен раунд<b>{formatScore(progress.attempts)}</b></span>
        <span>Үздік ұпай<b>{formatScore(progress.best_score)}</b></span>
      </div>
      <div className="records-head">
        <h2>Ойналған оқиғалар</h2>
        <select aria-label="Нәтижелерді сұрыптау" value={weak?'score':'date'} onChange={e=>setWeak(e.target.value==='score')}>
          <option value="date">Жуырда ойналғандар</option><option value="score">Төмен ұпайдан бастап</option>
        </select>
      </div>
      <ul>{rows.map(c=><li key={c.canonical_event_id}>
        {c.available && <div className="summary-preview"><img loading="lazy" src={c.preview} alt=""/></div>}
        <div className="record-story">
          {c.available
            ? <button onClick={()=>go('progress/'+encodeURIComponent(c.canonical_event_id))}>{c.title_kk}</button>
            : <strong>{c.title_kk}</strong>}
          <small>{c.attempts} раунд · Соңғы ұпай {formatScore(c.last_score)} · Үздік ұпай {formatScore(c.best_score)}</small>
        </div>
        {c.available
          ? <button className="map-open" aria-label="Қайта жаттығу" disabled={busy}
            onClick={()=>onStart({mode:'practice',canonical_event_id:c.canonical_event_id})}>
            <RotateCcw/><span>Қайта жаттығу</span>
          </button>
          : <small>Көрініс қолжетімсіз</small>}
      </li>)}</ul>
    </>}
  </div>
}

export default function Library(props:Props) {
  const [section,id] = props.page.split('/')
  const catalog = section==='catalog'
  const back = id ? section : 'home'
  return <main className="qq-results library" data-state={id?'detail':section}>
    <header>
      <button className="brand-link" onClick={()=>props.go('home')} title="Басты бет"><Brand/></button>
      <button onClick={()=>props.go(back)}><ArrowLeft/>{id ? catalog?'Каталог':'Жеке прогресс' : 'Басты бет'}</button>
    </header>
    {props.error && <div className="play-warning" role="alert">{props.error}
      <button onClick={props.onRetry}>Қайта көру</button></div>}
    {id ? <Load<Facts> path={'catalog/'+id}>{facts=><EventDetail facts={facts} {...props}/>}</Load>
      : catalog ? <Load<Card[]> path="catalog">{cards=><Catalog cards={cards} {...props}/>}</Load>
      : <Load<Progress> path="progress">{progress=><Records progress={progress} {...props}/>}</Load>}
  </main>
}
