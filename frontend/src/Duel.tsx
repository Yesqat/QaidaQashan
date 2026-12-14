import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, Check, Copy, Crown, Hourglass, Share2, Swords, UserRound, Zap } from 'lucide-react'
import { ApiError, formatScore as fmt, problem, request, type Player, type Room, type Start, type User } from './api'
import { Brand } from './Home'
import { AuthForm } from './Account'

const statusText = (p:Player, rounds:number) =>
  p.finished ? 'Аяқтады'
  : p.status==='joined' ? 'Қосылды'
  : p.status==='round_result' ? `${p.round}-раунд аяқталды`
  : `${p.round} / ${rounds} раунд`

/** Scores of both players. Only totals and round scores are shared, never guesses. */
export function DuelBoard({room}:{room:Room}) {
  const players = [...room.players].sort((a,b)=>Number(b.me)-Number(a.me))
  const done = room.status==='finished'
  const [me,rival] = players
  const lead = done && rival ? Math.sign(me.total-rival.total) : 0
  return <div className="duel-board" data-finished={done}>
    {done && rival && <div className="duel-verdict" role="status">
      <Crown/>{lead>0 ? 'Сіз жеңдіңіз!' : lead<0 ? `${rival.name} жеңді` : 'Тең нәтиже'}
    </div>}
    <ul>
      {players.map(p=><li key={p.host ? 'host' : 'guest'} data-me={p.me}
        data-winner={done && rival && p.total===Math.max(me.total,rival.total) && me.total!==rival.total}>
        <div className="duel-name"><UserRound/><span><b>{p.name}</b>{p.me && <small> · сіз</small>}</span>
          <small className="duel-status">{statusText(p,room.round_count)}</small></div>
        <ol className="duel-rounds" aria-label="Раунд ұпайлары">
          {Array.from({length:room.round_count},(_,i)=><li key={i} data-played={i<p.scores.length}>
            {i<p.scores.length ? fmt(p.scores[i]) : i+1}</li>)}
        </ol>
        <strong>{fmt(p.total)}</strong>
      </li>)}
      {!rival && <li className="duel-empty"><Hourglass/>Екінші ойыншы күтілуде…</li>}
    </ul>
  </div>
}

/** A board that keeps polling the room until both players finish. */
export function DuelLive({code}:{code:string}) {
  const [room,setRoom] = useState<Room>()
  useEffect(()=>{
    let alive = true, timer = 0
    async function poll() {
      try {
        const next = await request<Room>('duel/'+code)
        if (!alive) return
        setRoom(next)
        if (next.status==='finished') return
      } catch {}
      if (alive) timer = window.setTimeout(poll,3000)
    }
    void poll()
    return ()=>{alive=false; clearTimeout(timer)}
  },[code])
  return room ? <DuelBoard room={room}/> : null
}

type Props = {
  page: string
  user: User|null
  busy: boolean
  error: string
  onUser: (user:User)=>void
  google?: string|null
  reset?: boolean
  onStart: Start
  onRetry: ()=>void
  go: (page:string)=>void
}

export default function Duel({page, user, busy, error, onUser, google, reset, onStart, onRetry, go}:Props) {
  const code = (page.split('/')[1] ?? '').toUpperCase()
  const [room,setRoom] = useState<Room|null>(null)
  const [input,setInput] = useState(code)
  const [issue,setIssue] = useState('')
  const [working,setWorking] = useState(false)
  const [copied,setCopied] = useState(false)
  const [checked,setChecked] = useState(false)
  const [attempt,setAttempt] = useState(0)
  const [newMode,setNewMode] = useState<'classic'|'blitz'>('classic')
  const waited = useRef(false)
  const started = useRef(false)

  useEffect(()=>{
    setRoom(null)
    setIssue('')
    setChecked(false)
    started.current = false
    if (!user || !code) return
    let alive = true, timer = 0
    async function poll() {
      try {
        const next = await request<Room>('duel/'+code)
        if (!alive) return
        setRoom(next)
        setChecked(true)
        if (next.status==='waiting') {
          waited.current = true
          timer = window.setTimeout(poll,2000)
        }
      } catch (e) {
        if (!alive) return
        setChecked(true)
        // Not a member yet. Offer to join this code.
        if (e instanceof ApiError && e.status===404) setInput(code)
        else {
          setIssue('Бөлме күйі жүктелмеді. Байланыс қалпына келгенде қайта тексеріледі.')
          timer = window.setTimeout(poll,4000)
        }
      }
    }
    void poll()
    return ()=>{alive=false; clearTimeout(timer)}
  },[code,user?.id,attempt])

  const mine = room?.players.find(p=>p.me)
  const open = room && room.status!=='waiting'
  // Start both devices automatically once the second player arrives.
  useEffect(()=>{
    if (open && waited.current && !started.current && !mine?.finished) {
      started.current = true
      onStart({mode:'duel', room:room.code})
    }
  },[open])

  async function create() {
    setWorking(true)
    setIssue('')
    try {
      const next = await request<Room>('duel',{mode:newMode})
      waited.current = true
      go('duel/'+next.code)
    } catch (e) { setIssue(problem(e,'Бөлме ашылмады. Қайта көріңіз.')) }
    finally { setWorking(false) }
  }
  async function join(event:FormEvent) {
    event.preventDefault()
    const target = input.trim().toUpperCase()
    if (!target) return
    setWorking(true)
    setIssue('')
    try {
      await request<Room>('duel/'+encodeURIComponent(target)+'/join',{})
      waited.current = true
      go('duel/'+target)
      setAttempt(n=>n+1)
    } catch (e) { setIssue(problem(e,'Бөлмеге қосылу мүмкін болмады. Қайта көріңіз.')) }
    finally { setWorking(false) }
  }
  const link = room ? location.origin+location.pathname+'#duel/'+room.code : ''
  const canShare = typeof navigator.share==='function'
  async function share() {
    const text = `QaidaQashan: екеуара ойынға қосыл! Бөлме коды — ${room!.code}`
    try {
      if (canShare) await navigator.share({title:'QaidaQashan', text, url:link})
      else {
        await navigator.clipboard.writeText(link)
        setCopied(true)
        setTimeout(()=>setCopied(false),2000)
      }
    } catch {}
  }

  return <main className="qq-results duel">
    <header>
      <button className="brand-link" onClick={()=>go('home')} title="Басты бет"><Brand/></button>
      <button onClick={()=>go(code?'duel':'home')}><ArrowLeft/>{code?'Бөлмелер':'Басты бет'}</button>
    </header>
    {error && <div className="play-warning" role="alert">{error}<button onClick={onRetry}>Қайта көру</button></div>}
    <section className="duel-intro">
      <div className="result-kicker"><Swords/>Екеуара ойын</div>
      <h1>Досыңызбен бірге ойнаңыз</h1>
      <p>Екеуіңізге бірдей бес тарихи көрініс беріледі. Әрқайсыңыз өз құрылғыңызда ойнайсыз:
        ноутбук, телефон не планшет. Ұпайлар бөлмеде қатар көрсетіледі.</p>
    </section>
    {issue && <div className="play-warning" role="alert">{issue}</div>}
    {!user ? <div className="duel-card duel-auth">
        <AuthForm reason="«Екеуара» режимі тіркелген ойыншыларға ашылады. Тіркеліңіз немесе аккаунтыңызға кіріңіз." google={google} reset={reset} onDone={onUser}/>
      </div>
    : room ? <div className="duel-room">
        <div className="duel-card duel-code">
          <span>Бөлме коды</span>
          <strong aria-label={'Бөлме коды '+room.code.split('').join(' ')}>{room.code}</strong>
          <span className="duel-type" data-blitz={room.mode==='blitz'}>
            {room.mode==='blitz' ? <><Zap/>Blitz режимі · 20 сек</> : <><Swords/>Классикалық ойын</>}
          </span>
          {room.status==='waiting' ? <>
            <p>Кодты немесе сілтемені досыңызға жіберіңіз. Ол тіркеліп, осы кодпен қосылғанда ойын екі құрылғыда да басталады.</p>
            <button className="map-open" onClick={share}>{copied ? <><Check/>Көшірілді</> : canShare ? <><Share2/>Сілтемемен бөлісу</> : <><Copy/>Сілтемені көшіру</>}</button>
            <div className="duel-wait" role="status"><i aria-hidden="true"/>Екінші ойыншы күтілуде…</div>
          </> : mine?.finished ? <p>Сіз барлық раундты аяқтадыңыз. Қарсыласыңыздың нәтижесі осында жаңарып тұрады.</p>
          : <button className="qq-primary" disabled={busy} onClick={()=>onStart({mode:'duel',room:room.code})}>
              {mine?.status==='joined' ? 'Ойынды бастау' : 'Ойынға оралу'}<ArrowRight/>
            </button>}
        </div>
        {room.status==='waiting' ? <DuelBoard room={room}/> : <DuelLive key={room.code} code={room.code}/>}
      </div>
    : code && !checked ? <p role="status" className="duel-loading">Бөлме тексерілуде…</p>
    : <div className="duel-choice">
        <div className="duel-card">
          <h2>Жаңа бөлме</h2>
          <p>Бөлме ашып, алты таңбалы кодты досыңызға жіберіңіз.</p>
          <div className="duel-mode" role="group" aria-label="Ойын түрі">
            <button type="button" aria-pressed={newMode==='classic'} onClick={()=>setNewMode('classic')}>Классика</button>
            <button type="button" aria-pressed={newMode==='blitz'} onClick={()=>setNewMode('blitz')}>Blitz режимі</button>
          </div>
          <small className="duel-mode-hint">{newMode==='blitz'
            ? 'Blitz: әр раундқа 20 секунд беріледі.'
            : 'Классика: көрініс ашылған соң толық уақыт беріледі.'}</small>
          <button className="qq-primary" disabled={working} onClick={create}>Бөлме ашу<ArrowRight/></button>
        </div>
        <form className="duel-card" onSubmit={join}>
          <h2>Кодпен қосылу</h2>
          <label htmlFor="room-code">{code ? 'Сізді осы бөлмеге шақырды' : 'Досыңыз жіберген код'}</label>
          <div className="duel-join">
            <input id="room-code" value={input} maxLength={6} autoComplete="off" autoCapitalize="characters"
              spellCheck={false} placeholder="ABC234" onChange={e=>setInput(e.target.value.toUpperCase())}/>
            <button className="qq-primary" disabled={working || input.trim().length<6}>Қосылу</button>
          </div>
        </form>
        <small className="duel-account"><UserRound/>{user.name} ретінде кірдіңіз</small>
      </div>}
  </main>
}
