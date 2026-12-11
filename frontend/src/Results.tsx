import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Award, CalendarDays, ExternalLink, Flag, Hourglass, MapPin, RotateCcw, Send, Star, Swords, Users, X } from 'lucide-react'
import { dateLabel, formatScore as fmt, reportScene, scoreBand, yearLabel, type Facts, type Game, type Result, type Start, type User } from './api'
import { Brand } from './Home'
import { GuessMap } from './GuessMap'
import { Clues } from './Clues'
import { DuelLive } from './Duel'
import { ClassLive } from './Class'

type Props = {game:Game; busy:boolean; error:string; onRetry:()=>void; onNext:()=>void; onPoll?:()=>void; onStart:Start; onHome:()=>void; go:(page:string)=>void; user:User|null}

// Report a wrong 360° scene for this round. Shown to everyone except lesson students without an account.
function ReportScene({game}:{game:Game}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [text,setText] = useState('')
  const [state,setState] = useState<'idle'|'sending'|'done'|'error'>('idle')
  async function send() {
    const message = text.trim()
    if (!message || state==='sending') return
    setState('sending')
    try { await reportScene(game, message); setState('done') }
    catch { setState('error') }
  }
  return <>
    <button type="button" className="report-open" onClick={()=>{setState('idle'); ref.current?.showModal()}}>
      <Flag/>Көріністе қате бар ма?
    </button>
    <dialog ref={ref} className="qq-dialog report-dialog" aria-labelledby="report-title" onClose={()=>setText('')}>
      <header>
        <h2 id="report-title">Көрініс туралы хабарлау</h2>
        <button aria-label="Жабу" onClick={()=>ref.current?.close()}><X/></button>
      </header>
      {state==='done'
        ? <div className="report-body"><p>Рахмет! Хабарламаңыз жіберілді. Біз тексереміз.</p></div>
        : <div className="report-body">
            <label htmlFor="report-text">Бұл раундтың 360° көрінісінде не қате? (жер, жыл немесе нысан дұрыс емес пе?)</label>
            <textarea id="report-text" value={text} maxLength={500} rows={4} autoFocus
              onChange={e=>setText(e.target.value)} placeholder="Қатені қысқаша жазыңыз…"/>
            {state==='error' && <span role="alert" className="report-error">Жіберілмеді. Қайта көріңіз.</span>}
          </div>}
      <footer>
        {state==='done'
          ? <button className="qq-primary" onClick={()=>ref.current?.close()}>Жабу</button>
          : <button className="qq-primary" disabled={!text.trim()||state==='sending'} onClick={send}>
              {state==='sending'?'Жіберілуде…':<><Send/>Жіберу</>}</button>}
      </footer>
    </dialog>
  </>
}

function Story({result:r,kicker}:{result:Facts;kicker:string}) {
  const links = r.source_links.filter(link=>link.url && /^https?:\/\//i.test(link.url))
  return <article className="result-story">
    <div className="result-kicker">{kicker}</div>
    <h1>{r.title_kk}</h1>
    <div className="result-details">
      <span><CalendarDays/>{r.source_date_text}</span>
      <span><MapPin/>{r.location_label}</span>
    </div>
    {r.event_geography && r.event_geography !== r.location_label && <p className="geography">Деректе көрсетілген жер — {r.event_geography}</p>}
    <p>{r.explanation_kk || r.description_kk}</p>
    {links.length>0 && <div className="result-links">{links.map(({title,url},i)=>
      <a key={i} target="_blank" rel="noopener noreferrer" href={url!}>
        {title || 'Дереккөз '+(i+1)} <ExternalLink size={14}/>
      </a>)}</div>}
    <aside><b>Көркем реконструкция.</b> {r.art_note || 'Көріністегі адамдар мен тұрмыстық бөлшектер автордың қиялымен берілген.'}</aside>
  </article>
}

function Score({result:r}:{result:Result}) {
  const location = r.distance_km === null ? 'Белгіленбеді'
    : fmt(Math.round(r.distance_km))+' км'
  const time = r.year_error === null ? 'Таңдалмады'
    : fmt(r.year_error)+' жыл'
  return <div className="score-card">
    <div className="round-score" data-band={scoreBand(r.round_score)}>
      <span>Раунд ұпайы</span><strong>{fmt(r.round_score)} <small>/ 5 000</small></strong>
    </div>
    <div className="point-split">
      <div><span>Орталыққа дейін</span><strong>{location}</strong><small>Орын үшін {fmt(r.location_score)}</small></div>
      <div><span>Жыл айырмасы</span><strong>{time}</strong><small>Уақыт үшін {fmt(r.time_score)}</small></div>
    </div>
  </div>
}

function AnswerMap({result:r}:{result:Facts & Partial<Result>}) {
  const fullYears = r.date_kind==='alternatives' ? r.accepted_years.join(' немесе ')
    : r.year_start===r.year_end ? r.year_start : r.year_start+'–'+r.year_end
  return <div className="answer-map">
      <GuessMap result={r} point={r.guess?.point??null}/>
      <div className="answer-legend">
        <span><i/>Көріністің орны</span>
        {r.guess?.point && <span><i/>Сіздің белгіңіз</span>}
        {r.guess?.year!=null && <span>Таңдаған жылыңыз <b>{yearLabel(r.guess.year)}</b></span>}
      </div>
      <div className="answer-radius">
        Орын шамамен көрсетілген.{' '}
        Орталықтан {r.accepted_radius_km} км шегінде орынға толық ұпай беріледі.
        {r.date_kind!=='exact' && <div>Уақыт үшін толық ұпай берілетін жылдар — {fullYears}.</div>}
      </div>
    </div>
}

export function EventDetail({facts,busy,onStart}:{facts:Facts;busy:boolean;onStart:Start}) {
  return <>
    <div className="result-grid">
      <Story result={facts} kicker={facts.topic}/>
      <AnswerMap result={facts}/>
      <button className="qq-primary" disabled={busy}
        onClick={()=>onStart({mode:'practice',canonical_event_id:facts.canonical_event_id})}>Осы оқиғамен жаттығу<ArrowRight/></button>
    </div>
    <Clues facts={facts}/>
  </>
}

function RoundResult({game,busy,onNext,onPoll,user}:Props) {
  const r = game.results.at(-1)!
  // Lesson students who joined without an account do not see the report button.
  const canReport = !(game.class && !user)
  // Two-player and lesson rounds advance together: once this player presses "next" they wait on the
  // result screen until everyone is ready, polling so they move on the moment the round clears.
  const waiting = !!game.sync?.waiting
  useEffect(()=>{
    if (!waiting || !onPoll) return
    const timer = setInterval(onPoll, 3000)
    return ()=>clearInterval(timer)
  },[waiting, game.round, onPoll])
  return <><div className="result-grid">
    <Story result={r} kicker={r.timed_out?'Уақыт аяқталды':'Раунд нәтижесі'}/>
    <AnswerMap result={r}/>
    <div className="result-action">
      <Score result={r}/>
      {game.duel && <DuelLive code={game.duel}/>}
      {game.class && <ClassLive code={game.class} round={game.round}/>}
      {waiting
        ? <div className="sync-wait" role="status" aria-live="polite">
            <Hourglass/>{game.duel?'Қарсыласыңыз дайын болғанша күтудеміз…':'Басқа оқушылар дайын болғанша күтудеміз…'}
          </div>
        : <button disabled={busy} className="qq-primary" onClick={onNext}>
            {game.round===game.round_count?'Қорытындыны көру':'Келесі раунд'}<ArrowRight/>
          </button>}
      {canReport && <ReportScene game={game}/>}
    </div>
  </div><Clues facts={r} asset={r.asset??game.asset}/></>
}

function GameSummary({game,busy,onHome,onStart,go}:Props) {
  const best = Math.max(...game.results.map(r=>r.round_score))
  return <div className="summary">
    <h1>{game.daily_key?'Күндік тапсырма · '+dateLabel(game.daily_key):game.mode==='practice'?'Жаттығу қорытындысы'
      :game.duel?'Екеуара ойын қорытындысы':game.class?'Сабақ қорытындысы':'Ойын қорытындысы'}</h1>
    <div className="summary-total">
      <span>Жалпы ұпай</span>
      <strong>{fmt(game.total_score)} <small>/ {fmt(game.round_count*5000)}</small></strong>
      {game.round_count>1 && <span><Star/>Ең жақсы нәтиже · {fmt(best)} ұпай</span>}
    </div>
    {game.duel && <DuelLive code={game.duel}/>}
    {game.class && <ClassLive code={game.class} round={game.round_count}/>}
    <ol>{game.results.map(r=><li key={r.round}>
      <div className="summary-preview"><img src={r.preview} alt=""/><b>{r.round}</b></div>
      <div><h2>{r.title_kk}</h2><small>{r.location_label} · {r.source_date_text}</small></div>
      <strong className="summary-score" data-band={scoreBand(r.round_score)}>{r.round_score===best && <Star aria-label="Ең жақсы нәтиже"/>}{fmt(r.round_score)}</strong>
    </li>)}</ol>
    <div className="summary-actions">
      <button className="map-open" onClick={onHome} disabled={busy}>Басты бет</button>
      {game.duel
        ? <button className="qq-primary" onClick={()=>go('duel')}><Swords/>Жаңа бөлме</button>
        : game.class
        ? <button className="qq-primary" onClick={()=>go('class/'+game.class)}><Users/>Сабақ рейтингі</button>
        : game.mode==='daily'
        ? <button className="qq-primary" onClick={()=>go('progress')}>Жеке прогресс<ArrowRight/></button>
        : <button className="qq-primary" onClick={()=>onStart({mode:game.mode,...game.filters})} disabled={busy}><RotateCcw/>Қайта ойнау</button>}
    </div>
  </div>
}

export default function Results(props:Props) {
  const summary = props.game.status==='game_summary'
  return <main className="qq-results" data-state={props.game.status}>
    <header>
      <button className="brand-link" onClick={props.onHome} title="Басты бет"><Brand/></button>
      {!summary && <span>{props.game.mode==='practice'?'Жаттығу':'Раунд '+props.game.round+' / '+props.game.round_count}</span>}
      <b><Award/>{fmt(props.game.total_score)} ұпай</b>
    </header>
    {props.error && <div className="play-warning" role="alert">{props.error}
      <button onClick={props.onRetry}>Қайта көру</button></div>}
    {summary ? <GameSummary {...props}/> : <RoundResult {...props}/>}
  </main>
}
