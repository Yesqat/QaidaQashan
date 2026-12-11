import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, Clock, MapPin, Map, Maximize2, Orbit, X, Lightbulb, Focus } from 'lucide-react'
import { action, ApiError, request, yearLabel, type Clue, type Draft, type Game, type Lesson, type Point } from './api'
import { Brand } from './Home'
import { PanoramaViewer } from './PanoramaViewer'
import { GuessMap } from './GuessMap'
import { YearPicker, parseYear, yearText } from './YearPicker'

function Timer({seconds}:{seconds:number}) {
  const m = Math.floor(seconds/60).toString().padStart(2,'0')
  const s = (seconds%60).toString().padStart(2,'0')
  return <span className="round-time" role="timer" data-low={seconds<=15}><Clock/>{m}:{s}</span>
}

function RoundHUD({game, seconds, home, hint}:{game:Game;seconds:number;home:()=>void;hint:()=>void}) {
  return <header className="round-hud">
    <div className="hud-logo"><button onClick={home} title="Басты бет" aria-label="Басты бет"><Brand/></button>
      <span className="hud-360"><Orbit/>360°</span>
    </div>
    {game.mode==='practice'
      ? <div className="hud-progress practice"><span>Жаттығу</span><button onClick={hint}><Lightbulb/>Көмек</button></div>
      : <div className="hud-progress"><span>Раунд <b>{game.round}</b> / {game.round_count}</span><Timer seconds={seconds}/></div>}
  </header>
}

// Lesson rounds may ask for one of four years and one of four places instead of the slider and the map.
function Choices({game, draft, pick}:{game:Game; draft:Draft; pick:(changes:Partial<Draft>)=>void}) {
  const options = game.choices!
  return <>
    <div className="answer-options answer-years" role="radiogroup" aria-label="Жылды таңдаңыз">
      <span>Жыл</span>
      <div>{options.years.map(year=><button key={year} type="button" role="radio" aria-checked={draft.year===year}
        onClick={()=>pick({year})}>{yearLabel(year)}</button>)}</div>
    </div>
    <div className="answer-options" role="radiogroup" aria-label="Орынды таңдаңыз">
      <span>Орын</span>
      <div>{options.places.map(place=><button key={place.label} type="button" role="radio"
        aria-checked={draft.point?.lat===place.lat && draft.point?.lng===place.lng}
        onClick={()=>pick({point:{lat:place.lat, lng:place.lng}})}>{place.label}</button>)}</div>
    </div>
  </>
}

function MapDialog({point, change, close, seconds}:{
  point: Point|null; change:(point:Point)=>void; close:()=>void; seconds:number|null
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(()=>{ref.current!.showModal()},[])
  return <dialog ref={ref} className="qq-dialog" onClose={close} aria-labelledby="map-heading">
    <header>
      <h2 id="map-heading">Орынды белгілеңіз</h2>
      {seconds!==null && <Timer seconds={seconds}/>}
      <button aria-label="Картаны жабу" onClick={()=>ref.current!.close()}><X/></button>
    </header>
    <GuessMap point={point} change={change}/>
    <footer>
      <span role="status">{point ? 'Орын белгіленді. Оны өзгертуге болады.' : 'Көріністе бейнеленген жерді түртіңіз.'}</span>
      <button className="qq-primary" onClick={()=>ref.current!.close()}>{point ? <><Check/>Дайын</> : 'Жабу'}</button>
    </footer>
  </dialog>
}

type Phase = 'loading' | 'playing' | 'submitting' | 'error'

// The teacher removed the student or finished the lesson: show the lesson page.
function removed(game:Game, error:unknown) {
  if (!(error instanceof ApiError && error.status===410 && game.class)) return false
  location.hash = '#class/' + game.class
  return true
}

export default function Round({game, show, home}:{game:Game; show:(g:Game|null)=>void; home:()=>void}) {
  const practice = game.mode==='practice'
  const help = useRef<HTMLDialogElement>(null)
  const [focus,setFocus] = useState<Clue>()
  const [phase, setPhase] = useState<Phase>('loading')
  const [mapOpen,setMapOpen] = useState(false)
  const [text,setText] = useState(yearText(game.draft.year))
  const [draft,setDraft] = useState(game.draft)
  const [failed,setFailed] = useState(false)
  const [seconds,setSeconds] = useState(()=>game.deadline ? Math.max(0,Math.ceil(game.deadline-game.server_time)) : game.round_seconds)
  const loaded = useRef(false)
  const locked = useRef(false)
  const alive = useRef(true)
  const revision = useRef(draft.revision)
  const lastSent = useRef(0)
  const pending = useRef<number|undefined>(undefined)

  useEffect(()=>()=>{alive.current=false; window.clearTimeout(pending.current)},[])
  useEffect(()=>{
    // A lesson student learns soon if the teacher removes them or finishes the lesson, even before answering.
    if (!game.class) return
    const timer = setInterval(async ()=>{
      try {
        const lesson = await request<Lesson>('class/'+game.class)
        if ((lesson.removed || lesson.status==='finished') && alive.current) location.hash = '#class/' + game.class
      } catch {}
    }, 6000)
    return ()=>clearInterval(timer)
  },[game.class])

  async function sync(kind:'ready'|'submit'|'refresh') {
    if (locked.current || !alive.current) return
    locked.current = true
    if (kind !== 'ready') {
      window.clearTimeout(pending.current)
      setPhase('submitting')
      setMapOpen(false)
    }
    try {
      let next = kind === 'refresh'
        ? await request<Game|null>('game')
        : await action(game,kind,kind==='submit' ? {point:draft.point,year:game.choices ? draft.year : parseYear(text)} : {})
      if (next?.game_id===game.game_id && next.round===game.round && next.status==='loading' && loaded.current)
        next = await action(next, 'ready')
      if (!alive.current) return
      if (!next && game.class) { location.hash = '#class/' + game.class; return }
      if (next?.status==='playing' && loaded.current) {
        revision.current = Math.max(revision.current, next.draft.revision)
        setPhase('playing')
      } else setPhase('loading')
      show(next)
    } catch (e) {
      if (alive.current && !removed(game, e)) setPhase('error')
    } finally { locked.current = false }
  }
  useEffect(()=>{
    if (game.deadline===null) return
    // Absolute deadline survives refresh. Only the server decides when to finalize.
    const until = performance.now() + (game.deadline-game.server_time)*1000
    function tick() {
      const left = Math.max(0, Math.ceil((until-performance.now())/1000))
      setSeconds(left)
      if (!left && !locked.current) {
        clearInterval(interval)
        void sync('refresh')
      }
    }
    const interval = setInterval(tick, 200)
    tick()
    return ()=>clearInterval(interval)
  },[game])

  async function save(next:Draft) {
    lastSent.current = performance.now()
    try {
      const state = await action(game,'draft',next)
      if (next.revision !== revision.current || !alive.current || locked.current) return
      if (state.status==='round_result') {show(state); return}
      revision.current = Math.max(next.revision, state.draft.revision)
      setFailed(next.year!==state.draft.year || next.point?.lat!==state.draft.point?.lat || next.point?.lng!==state.draft.point?.lng)
    } catch (e) {
      if (alive.current && !removed(game, e) && next.revision===revision.current) setFailed(true)
    }
  }
  function update(changes:Partial<Draft>, slider=false) {
    if (locked.current || phase !== 'playing') return
    const next = {...draft, ...changes, revision:++revision.current}
    setDraft(next)
    clearTimeout(pending.current)
    // Throttle continuous drags. Release, typing and clicks send immediately.
    const delay = slider ? lastSent.current + 120 - performance.now() : 0
    if (delay > 0) pending.current = window.setTimeout(()=>save(next), delay)
    else void save(next)
  }
  const playable = phase==='playing' && (practice || seconds>0)
  return <main className="qq-play" data-state={phase}>
    <PanoramaViewer asset={game.asset} focus={focus} onReady={()=>{loaded.current=true; void sync('ready')}}/>
    <RoundHUD game={game} home={home} hint={()=>help.current?.showModal()} seconds={seconds}/>
    <div className="dock-wrap">
      {phase==='error' && <div className="play-warning" role="alert">Сервермен байланыс үзілді.
        <button onClick={()=>sync('refresh')}>Қайта қосылу</button></div>}
      {failed && playable && <div className="play-warning" role="alert">Соңғы таңдау сақталмады.
        <button onClick={()=>update({})}>Қайта сақтау</button></div>}
      <div className="art-label">Көркем реконструкция</div>
      <div className="play-row">
        {game.choices ? <>
          <fieldset className="answer-dock answer-choices" disabled={!playable}>
            <Choices game={game} draft={draft} pick={update}/>
            <button className="qq-primary" onClick={()=>sync('submit')}
              disabled={!draft.point || draft.year===null}>
              {phase==='submitting'?'Жіберілуде…':'Жауап беру'}<ArrowRight/>
            </button>
          </fieldset>
        </> : <>
          <fieldset className="answer-dock answer-play" disabled={!playable}>
            <YearPicker text={text} change={(raw,slider)=>{setText(raw); update({year:parseYear(raw)},slider)}}/>
          </fieldset>
          {/* Laptop and tablet: the map sits above the submit button, at the right. Phones hide
              the map and the Qaida? button opens it; the submit button is the same in both. */}
          <div className="play-side">
            <div className="play-map-slot">
              <div className="play-map" data-set={!!draft.point}>
                <GuessMap point={draft.point} change={point=>update({point})}/>
                <button type="button" className="play-map-expand" onClick={()=>setMapOpen(true)}
                  aria-label="Картаны үлкейту"><Maximize2/></button>
              </div>
            </div>
            <div className="play-actions">
              <button type="button" className="map-open phone-map" disabled={!playable}
                onClick={()=>setMapOpen(true)}>
                {draft.point ? <><MapPin/>Орынды өзгерту</> : <><Map/>Qaida?</>}
              </button>
              <button className="qq-primary" onClick={()=>sync('submit')}
                disabled={!playable || !draft.point || parseYear(text)===null}>
                {phase==='submitting'?'Жіберілуде…':'Жауап беру'}<ArrowRight/>
              </button>
            </div>
          </div>
        </>}
      </div>
    </div>
    {mapOpen && <MapDialog seconds={practice?null:seconds} point={draft.point} change={point=>update({point})} close={()=>setMapOpen(false)}/>}
    {practice && <dialog className="instructions hint-modal" aria-labelledby="hint-title" ref={help}>
      <div>
        <header><h2 id="hint-title">Неге назар аудару керек?</h2>
          <button aria-label="Жабу" onClick={()=>help.current?.close()}><X/></button>
        </header>
        <p>Белгіні таңдаңыз. Көрініс сол жаққа бұрылады.</p>
        {game.hints?.map(clue=><button key={clue.id} onClick={()=>{
          setFocus({...clue}); help.current?.close()
        }}><Focus/>{clue.description_kk}</button>)}
      </div>
    </dialog>}
  </main>
}
