import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, BarChart3, Check, Copy, Expand, Flag, GraduationCap, Hourglass, Play, QrCode, Search, TrendingUp, UserMinus, UserRound, Users, X } from 'lucide-react'
import { ApiError, formatScore as fmt, problem, request, type Filters, type Info, type Lesson, type LessonItem, type Start, type Student, type User } from './api'
import { Brand, FilterFields, matches } from './Home'
import { AuthForm } from './Account'
import { qrMatrix } from './qr'
import { Avatar, AVATARS, AVATAR_IDS } from './avatars'
import { loadDraft, saveDraft, Picker, PICK_LIMIT, type LessonDraft } from './ClassPick'
import { Report } from './ClassReport'

const statusName = {waiting:'Күтуде', playing:'Жүріп жатыр', finished:'Аяқталды'}
const ROUNDS = [5, 10]
const SECONDS = [60, 90, 120, 180]

/** A QR code drawn as one SVG path, with the standard four-module quiet zone. */
export function QRCode({text, label}:{text:string; label:string}) {
  const {path, size} = useMemo(()=>{
    const matrix = qrMatrix(text)
    let d = ''
    matrix.forEach((row,y)=>row.forEach((dark,x)=>{ if (dark) d += `M${x+4} ${y+4}h1v1h-1z` }))
    return {path:d, size:matrix.length + 8}
  },[text])
  return <svg className="class-qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
    <rect width={size} height={size} fill="#fff"/><path d={path} fill="#10201f"/>
  </svg>
}

function progressText(p:Student, lesson:Lesson) {
  if (p.finished) return 'Аяқтады'
  if (p.status==='joined') return lesson.status==='waiting' ? 'Күтуде' : 'Әлі бастаған жоқ'
  return `${p.scores.length} / ${lesson.round_count} раунд`
}

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** The rating after the first rounds only, so faster students reveal nothing about later rounds. */
export function standings(players:Student[], rounds:number) {
  const rows = players.map(p=>({...p, total:p.scores.slice(0,rounds).reduce((a,b)=>a+b,0),
    gained:rounds>0 ? p.scores[rounds-1] ?? null : null}))
  // Equal totals keep the joining order, as on the server.
  rows.sort((a,b)=>b.total-a.total || a.id-b.id)
  rows.forEach((row,i)=>{ row.rank = i && rows[i-1].total===row.total ? rows[i-1].rank : i+1 })
  return rows
}

/** A number that counts up to its new value. */
function Count({value}:{value:number}) {
  const [shown,setShown] = useState(value)
  const current = useRef(value)
  useEffect(()=>{
    const start = current.current
    if (start===value) return
    if (calm()) { current.current = value; setShown(value); return }
    let frame = 0
    const begin = performance.now()
    const tick = (now:number) => {
      const k = Math.min(1, (now-begin)/1100)
      current.current = Math.round(start + (value-start)*(1-(1-k)**3))
      setShown(current.current)
      if (k<1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return ()=>cancelAnimationFrame(frame)
  },[value])
  return <>{fmt(shown)}</>
}

/**
 * Students ranked by score. When the order changes, rows slide to their new places and
 * students who climbed glow for a moment. With `from`, the board first shows the rating
 * after that many rounds, then moves to the rating after `rounds`.
 */
/** A student's avatar, or the first letter of their name for students who have none. */
function StudentFace({student, big}:{student:Pick<Student,'name'|'avatar'>; big?:boolean}) {
  const cls = big ? 'class-face class-face-big' : 'class-face'
  return student.avatar && AVATARS[student.avatar] ? <Avatar id={student.avatar} className={cls}/>
    : <span className={cls + ' class-face-letter'} aria-hidden="true">{student.name.trim().charAt(0).toUpperCase()}</span>
}

export function ClassBoard({lesson, rounds=lesson.round_count, from, onRemove}:{
  lesson:Lesson; rounds?:number; from?:number; onRemove?:(p:Student)=>void
}) {
  const [stage,setStage] = useState(from ?? rounds)
  useEffect(()=>{
    if (from===undefined || calm()) { setStage(rounds); return }
    setStage(from)
    const timer = window.setTimeout(()=>setStage(rounds), 900)
    return ()=>clearTimeout(timer)
  },[from, rounds])
  const rows = standings(lesson.players, stage)
  const order = rows.map(r=>r.id).join()
  const list = useRef<HTMLOListElement>(null)
  const items = useRef(new Map<number,HTMLLIElement>())
  const tops = useRef(new Map<number,number>())
  const places = useRef(new Map<number,number>())
  const [rises,setRises] = useState<Record<number,number>>({})

  // FLIP: compare each row with its previous position and slide it from there.
  useLayoutEffect(()=>{
    items.current.forEach((el,id)=>{
      const top = el.offsetTop
      const before = tops.current.get(id)
      if (before!==undefined && before!==top && !calm())
        el.animate([{transform:`translateY(${before-top}px)`},{transform:'none'}],
          {duration:950, easing:'cubic-bezier(.22,.9,.24,1)'})
      tops.current.set(id, top)
    })
    // A climb is counted in list places, which is what the eye sees. Ties share a rank number.
    const next:Record<number,number> = {}
    rows.forEach((r,i)=>{
      const before = places.current.get(r.id)
      if (before!==undefined && i<before) next[r.id] = before-i
    })
    places.current = new Map(rows.map((r,i)=>[r.id,i]))
    setRises(next)
    // Keep the viewer's row in sight in a long list.
    const mine = rows.find(r=>r.me)
    const el = mine && items.current.get(mine.id)
    const box = list.current
    if (el && box && box.scrollHeight>box.clientHeight)
      box.scrollTo({top:el.offsetTop - box.clientHeight/2 + el.offsetHeight/2, behavior:calm() ? 'auto' : 'smooth'})
  },[order])
  useEffect(()=>{
    if (!Object.keys(rises).length) return
    const timer = window.setTimeout(()=>setRises({}), 3600)
    return ()=>clearTimeout(timer)
  },[rises])

  const round = from!==undefined
  const pending = lesson.status==='playing' && (lesson.revealed ?? 0) < lesson.round_count
  return <div className="class-board" data-finished={lesson.status==='finished'}>
    <header><Users/><b>Рейтинг</b>
      <small>{round ? `${rounds}-раундтан кейін` : `${lesson.count} / ${lesson.limit} оқушы`}</small>
    </header>
    {onRemove && pending && lesson.answered && lesson.active ? <p className="class-round-state">
      {(lesson.revealed ?? 0)+1}-раунд · {lesson.answered[lesson.revealed ?? 0]} / {lesson.active} оқушы жауап берді
    </p> : null}
    {rows.length ? <ol ref={list}>
      {rows.map(p=><li key={p.id} ref={el=>{ if (el) items.current.set(p.id,el); else items.current.delete(p.id) }}
        data-me={p.me} data-rise={!!rises[p.id] || undefined} data-top={p.total>0 && p.rank<=3 ? p.rank : undefined}>
        <span className="class-who"><span className="class-rank" aria-label={p.rank+'-орын'}>{p.rank}</span>
          <StudentFace student={p}/></span>
        <div className="class-name"><b>{p.name}</b>{p.me && <small> · сіз</small>}
          {rises[p.id] ? <em className="class-rise" aria-label={`${rises[p.id]} орынға көтерілді`}><TrendingUp/>{rises[p.id]}</em> : null}
          <small className="class-status">{!round ? progressText(p,lesson)
            : stage===0 ? 'Нәтиже ашылуда…'
            : p.gained===null ? 'Жауап бермеді' : `${stage}-раунд: +${fmt(p.gained)}`}</small></div>
        <span className="class-progress" aria-hidden="true">
          <i style={{width:Math.min(p.scores.length, stage)/lesson.round_count*100+'%'}}/></span>
        <strong><Count value={p.total}/></strong>
        {onRemove && lesson.status!=='finished' &&
          <button className="class-remove" aria-label={`${p.name} оқушысын сабақтан шығару`} title="Сабақтан шығару"
            onClick={()=>onRemove(p)}><UserMinus/></button>}
      </li>)}
    </ol> : <p className="class-empty"><Hourglass/>Оқушылар әлі қосылған жоқ…</p>}
  </div>
}

/**
 * The rating after a round of a lesson game. It opens once every student has answered
 * that round, then shows how places changed. It keeps polling only while it waits.
 */
export function ClassLive({code, round}:{code:string; round:number}) {
  const [lesson,setLesson] = useState<Lesson>()
  useEffect(()=>{
    let alive = true, timer = 0
    async function poll() {
      try {
        const next = await request<Lesson>('class/'+code)
        if (!alive) return
        setLesson(next)
        if (next.status==='finished' || (next.revealed ?? 0) >= round || !next.me) return
      } catch {}
      if (alive) timer = window.setTimeout(poll,2000)
    }
    void poll()
    return ()=>{alive=false; clearTimeout(timer)}
  },[code, round])
  if (lesson?.removed) return <div className="class-wait-card" role="alert">
    <div><UserMinus/><b>Мұғалім сізді бұл сабақтан шығарды.</b></div>
  </div>
  if (!lesson?.me) return null
  const open = lesson.status==='finished' || (lesson.revealed ?? 0) >= round
  if (!open) {
    const done = lesson.answered?.[round-1] ?? 0, total = Math.max(lesson.active ?? 0, done, 1)
    return <div className="class-wait-card" role="status">
      <div><Hourglass/><b>Басқа оқушылар жауап беруде…</b></div>
      <span className="class-wait-bar" aria-hidden="true"><i style={{width:done/total*100+'%'}}/></span>
      <small>{done} / {total} оқушы {round}-раундқа жауап берді. Рейтинг барлығы жауап бергенде ашылады.</small>
    </div>
  }
  return <ClassBoard lesson={lesson} rounds={round} from={round-1}/>
}

function Choice({label, options, value, onChange, unit, disabled}:{label:string; options:number[]; value:number; onChange:(n:number)=>void; unit:string; disabled?:boolean}) {
  return <div className="class-choice" role="radiogroup" aria-label={label} aria-disabled={disabled || undefined}>
    <span>{label}</span>
    <div>{options.map(n=><button key={n} type="button" role="radio" aria-checked={n===value} disabled={disabled} onClick={()=>onChange(n)}>{n} {unit}</button>)}</div>
  </div>
}

function settingsText(lesson:Pick<Lesson,'round_count'|'round_seconds'|'filters'|'answers'|'picked'>) {
  return [`${lesson.round_count} раунд`, `раундқа ${lesson.round_seconds} сек`,
    ...(lesson.picked ? ['Мұғалім таңдаған оқиғалар'] : []), ...(lesson.answers==='choices' ? ['4 нұсқадан таңдау'] : []),
    ...Object.values(lesson.filters).filter(Boolean)] as string[]
}

function Create({info, go}:{info?:Info; go:(page:string)=>void}) {
  // The form is kept as a draft, so a trip to the catalog to pick events loses nothing.
  const [draft,setDraft] = useState<LessonDraft>(loadDraft)
  const {title, filters, rounds, seconds, answers, manual, picked} = draft
  const change = (patch:Partial<LessonDraft>) => setDraft(d=>{ const next = {...d, ...patch}; saveDraft(next); return next })
  const [working,setWorking] = useState(false)
  const [issue,setIssue] = useState('')
  const available = info?.filters.reduce((sum,group)=>sum+(matches(group,filters)?group.count:0),0) ?? 0
  const ready = manual ? picked.length>0 : available>=rounds
  async function submit(event:FormEvent) {
    event.preventDefault()
    setWorking(true)
    setIssue('')
    try {
      const body = manual ? {title:title.trim(), events:picked.map(p=>p.id), seconds, answers}
        : {title:title.trim(), ...filters, rounds, seconds, answers}
      const lesson = await request<Lesson>('classes', body)
      saveDraft(null)
      go('class/'+lesson.code)
    } catch (e) { setIssue(problem(e,'Сабақ бөлмесі ашылмады. Қайта көріңіз.')) }
    finally { setWorking(false) }
  }
  return <form className="duel-card class-create" onSubmit={submit}>
    <h2>Жаңа сабақ</h2>
    <label className="class-field">Сабақтың атауы
      <input value={title} required minLength={2} maxLength={80} placeholder="Мысалы, 7-сынып · Алтын Орда"
        onChange={e=>change({title:e.target.value})}/>
    </label>
    <fieldset className="class-filters" disabled={manual}>
      <legend className="class-sr">Сүзгілер</legend>
      <FilterFields info={info} filters={filters} setFilters={next=>change({filters:next})}/>
    </fieldset>
    <div className="class-manual">
      <label className="class-check">
        <input type="checkbox" checked={manual} onChange={e=>change({manual:e.target.checked})}/>
        Оқиғаларды каталогтан өзім таңдаймын
      </label>
      <button type="button" className="map-open" disabled={!manual} onClick={()=>go('class/pick')}>
        <Search/>Каталогтан таңдау{manual && picked.length ? ` · ${picked.length}` : ''}
      </button>
      {manual && picked.length>0 && <ol className="class-picked">{picked.map(p=><li key={p.id}>{p.title}</li>)}</ol>}
    </div>
    <Choice label="Раунд саны" options={ROUNDS} value={rounds} onChange={n=>change({rounds:n})} unit="раунд" disabled={manual}/>
    <Choice label="Бір раунд уақыты" options={SECONDS} value={seconds} onChange={n=>change({seconds:n})} unit="сек"/>
    <div className="class-choice" role="radiogroup" aria-label="Жауап беру тәсілі">
      <span>Жауап беру тәсілі</span>
      <div>
        <button type="button" role="radio" aria-checked={answers==='map'} onClick={()=>change({answers:'map'})}>Жыл жүгірткісі мен карта</button>
        <button type="button" role="radio" aria-checked={answers==='choices'} onClick={()=>change({answers:'choices'})}>4 нұсқадан таңдау</button>
      </div>
      <small className="class-choice-note">{answers==='choices'
        ? 'Оқушылар жылды да, орынды да 4 нұсқаның бірін басып таңдайды.'
        : 'Оқушылар жылды жүгірткімен таңдап, орынды картадан белгілейді.'}</small>
    </div>
    <small className="class-count" data-low={!ready}>
      {manual ? (picked.length ? `${picked.length} оқиға таңдалды. Оқушыларға осы ретпен беріледі.`
          : `Каталогтан 1–${PICK_LIMIT} оқиға таңдаңыз.`)
        : available<rounds ? `Сүзгіге сай ${available} оқиға бар. Кемінде ${rounds} оқиға керек.` : `Сүзгіге сай ${available} оқиға бар. Оқушылардың бәріне бірдей ${rounds} оқиға беріледі.`}
    </small>
    {issue && <div className="auth-error" role="alert">{issue}</div>}
    <button className="qq-primary" disabled={working || !ready || title.trim().length<2}>
      {working ? 'Ашылуда…' : 'Сабақ бөлмесін ашу'}<ArrowRight/>
    </button>
  </form>
}

function History({go}:{go:(page:string)=>void}) {
  const [items,setItems] = useState<LessonItem[]>()
  useEffect(()=>{
    let alive = true
    request<LessonItem[]>('classes').then(list=>{ if (alive) setItems(list) }).catch(()=>{ if (alive) setItems([]) })
    return ()=>{ alive = false }
  },[])
  return <div className="duel-card class-history">
    <h2>Менің сабақтарым</h2>
    {!items ? <p>Жүктелуде…</p>
      : !items.length ? <p>Әзірге сабақ жоқ. Сол жақтағы формамен алғашқы бөлмені ашыңыз.</p>
      : <ul>{items.map(item=><li key={item.code}>
          <button onClick={()=>go('class/'+item.code)}>
            <span><b>{item.title}</b>
              <small>{new Date(item.created*1000).toLocaleDateString('kk-KZ',{day:'numeric',month:'long'})} · {item.code} · {item.count} оқушы</small></span>
            <em data-status={item.status}>{statusName[item.status]}</em>
          </button>
        </li>)}</ul>}
  </div>
}

function JoinCode({go, initial=''}:{go:(page:string)=>void; initial?:string}) {
  const [input,setInput] = useState(initial)
  return <form className="duel-card" onSubmit={e=>{e.preventDefault(); if (input.trim().length===6) go('class/'+input.trim().toUpperCase())}}>
    <h2>Кодпен қосылу</h2>
    <label htmlFor="class-code">Мұғалім көрсеткен алты таңбалы код</label>
    <div className="duel-join">
      <input id="class-code" value={input} maxLength={6} autoComplete="off" autoCapitalize="characters"
        spellCheck={false} placeholder="ABC234" onChange={e=>setInput(e.target.value.toUpperCase())}/>
      <button className="qq-primary" disabled={input.trim().length<6}>Ашу</button>
    </div>
    <p>Тіркелу қажет емес. Атыңызды жазып, сабаққа бірден қосыласыз.</p>
  </form>
}

type Props = {
  page: string
  user: User|null
  info?: Info
  busy: boolean
  error: string
  google?: string|null
  reset?: boolean
  onUser: (user:User)=>void
  onStart: Start
  onRetry: ()=>void
  go: (page:string)=>void
}

function Page({go, back, children, error, onRetry}:{go:(page:string)=>void; back:[string,string]; children:ReactNode; error:string; onRetry:()=>void}) {
  return <main className="qq-results duel class">
    <header>
      <button className="brand-link" onClick={()=>go('home')} title="Басты бет"><Brand/></button>
      <button onClick={()=>go(back[0])}><ArrowLeft/>{back[1]}</button>
    </header>
    {error && <div className="play-warning" role="alert">{error}<button onClick={onRetry}>Қайта көру</button></div>}
    {children}
  </main>
}

function Lobby({user, info, google, reset, onUser, go, error, onRetry}:Props) {
  const teacher = user?.role==='teacher'
  return <Page go={go} back={['home','Басты бет']} error={error} onRetry={onRetry}>
    <section className="duel-intro">
      <div className="result-kicker"><GraduationCap/>Сабақ</div>
      <h1>{teacher ? 'Сабақ бөлмелері' : 'Сабаққа қосылу'}</h1>
      <p>{teacher
        ? 'Сабақ бөлмесін ашып, экранға QR-кодты шығарыңыз. Оқушылар телефонмен сканерлеп, тіркелмей қосылады. Барлығына бірдей тарихи көріністер беріледі, ал рейтинг экраныңызда жаңарып тұрады.'
        : 'Мұғалім көрсеткен QR-кодты телефон камерасымен сканерлеңіз немесе сабақ кодын енгізіңіз. Тіркелу қажет емес.'}</p>
    </section>
    {teacher ? <div className="class-lobby"><Create info={info} go={go}/><History go={go}/></div>
    : <div className="duel-choice">
        <JoinCode go={go}/>
        <div className="duel-card class-teacher">
          <h2>Мұғалімсіз бе?</h2>
          {user ? <p>Сабақ бөлмесін тек мұғалім ретінде тіркелген аккаунт аша алады. Сіздің аккаунтыңыз ойыншы ретінде тіркелген. Мұғалім рөлі тек тіркелу кезінде таңдалады.</p>
          : <AuthForm role="teacher" google={google} reset={reset} onDone={onUser}
              reason="Сабақ бөлмесін ашу үшін мұғалім ретінде тіркеліңіз немесе аккаунтыңызға кіріңіз."/>}
        </div>
      </div>}
  </Page>
}

function TeacherRoom({lesson, setLesson, go}:{lesson:Lesson; setLesson:(l:Lesson)=>void; go:(page:string)=>void}) {
  const big = useRef<HTMLDialogElement>(null)
  const [working,setWorking] = useState(false)
  const [issue,setIssue] = useState('')
  const [copied,setCopied] = useState(false)
  const origin = lesson.share_origin || location.origin
  const link = origin + location.pathname + '#class/' + lesson.code
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)
  async function act(path:string) {
    setWorking(true)
    setIssue('')
    try { setLesson(await request<Lesson>(`classes/${lesson.code}/${path}`,{})) }
    catch (e) { setIssue(problem(e,'Әрекет орындалмады. Қайта көріңіз.')) }
    finally { setWorking(false) }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(()=>setCopied(false),2000)
    } catch {}
  }
  const code = <strong className="class-code" aria-label={'Сабақ коды '+lesson.code.split('').join(' ')}>{lesson.code}</strong>
  return <>
    <section className="duel-intro">
      <div className="result-kicker"><GraduationCap/>Сабақ · {statusName[lesson.status]}</div>
      <h1>{lesson.title}</h1>
      <ul className="class-tags">{settingsText(lesson).map(t=><li key={t}>{t}</li>)}</ul>
    </section>
    {issue && <div className="play-warning" role="alert">{issue}</div>}
    <div className="duel-room class-room">
      <div className="duel-card class-join">
        <span className="class-label">Оқушылар осы QR-кодты сканерлейді</span>
        <button className="class-qr-button" onClick={()=>big.current?.showModal()} title="Үлкейту">
          <QRCode text={link} label={'Сабаққа қосылу сілтемесі: '+link}/>
        </button>
        <span className="class-label">немесе кодты енгізеді</span>
        {code}
        <code className="class-link">{link}</code>
        <div className="class-buttons">
          <button className="map-open" onClick={()=>big.current?.showModal()}><Expand/>Экранға шығару</button>
          <button className="map-open" onClick={copy}>{copied ? <><Check/>Көшірілді</> : <><Copy/>Сілтемені көшіру</>}</button>
        </div>
        {local && lesson.share_origin && <small className="class-hint">Оқушылардың телефоны осы компьютермен бір Wi-Fi желісінде болуы керек.</small>}
        {local && !lesson.share_origin && <small className="class-hint">Бұл компьютердің желідегі мекенжайы табылмады. Оқушылар қосылуы үшін сайтты желідегі мекенжаймен ашыңыз.</small>}
        <div className="class-control">
          {lesson.status==='waiting' ? <>
              <button className="qq-primary" disabled={working || !lesson.count} onClick={()=>act('start')}><Play/>Ойынды бастау</button>
              <small>{lesson.count ? 'Басқанда барлық оқушының құрылғысында ойын бірден басталады. Кеш келгендер де қосыла алады.' : 'Алдымен оқушылар қосылсын.'}</small>
            </>
          : lesson.status==='playing' ? <>
              <button className="map-open" disabled={working} onClick={()=>{
                if (window.confirm('Сабақты аяқтайсыз ба? Рейтинг бекітіледі, жаңа оқушы қосыла алмайды.')) void act('finish')
              }}><Flag/>Сабақты аяқтау</button>
              <small>Оқушылар өз қарқынымен ойнайды. Рейтинг автоматты түрде жаңарады.</small>
              <button className="map-open" onClick={()=>go(`class/${lesson.code}/report`)}><BarChart3/>Нәтиже мен статистика</button>
            </>
          : <>
              <p>Сабақ аяқталды. Рейтинг бекітілді.</p>
              <button className="qq-primary" onClick={()=>go(`class/${lesson.code}/report`)}><BarChart3/>Нәтиже мен статистика</button>
              <button className="map-open" onClick={()=>go('class')}>Жаңа сабақ<ArrowRight/></button>
            </>}
        </div>
      </div>
      <ClassBoard lesson={lesson} onRemove={p=>{
        if (window.confirm(`${p.name} сабақтан шығарылсын ба?`)) void act(`players/${p.id}/remove`)
      }}/>
    </div>
    <dialog ref={big} className="instructions class-qr-modal" aria-label="Сабаққа қосылу QR-коды"
      onClick={e=>{if(e.target===big.current) big.current?.close()}}>
      <div>
        <header><h2>{lesson.title}</h2><button aria-label="Жабу" onClick={()=>big.current?.close()}><X/></button></header>
        <QRCode text={link} label={'Сабаққа қосылу сілтемесі: '+link}/>
        <p>Камерамен сканерлеңіз немесе <b>{link.replace(/^https?:\/\//,'').split('#')[0].replace(/\/$/,'')}</b> бетінде кодты енгізіңіз</p>
        {code}
      </div>
    </dialog>
  </>
}

function StudentRoom({lesson, busy, onStart}:{lesson:Lesson; busy:boolean; onStart:Start}) {
  const mine = lesson.players.find(p=>p.me)
  // Students see only the rounds everyone has answered.
  const shown = lesson.status==='finished' ? lesson.round_count : lesson.revealed ?? 0
  const place = standings(lesson.players, shown).find(p=>p.me)
  const started = useRef(false)
  // The game starts on every student's device as soon as the teacher starts the lesson.
  useEffect(()=>{
    if (lesson.status==='playing' && mine?.status==='joined' && !started.current) {
      started.current = true
      onStart({mode:'class', room:lesson.code})
    }
  },[lesson.status, mine?.status])
  return <>
    <section className="duel-intro">
      <div className="result-kicker"><GraduationCap/>{lesson.title}</div>
      <h1>Сәлем, {mine?.name ?? 'оқушы'}!</h1>
      <ul className="class-tags"><li>Мұғалім: {lesson.teacher_name}</li>{settingsText(lesson).map(t=><li key={t}>{t}</li>)}</ul>
    </section>
    <div className="duel-room class-room">
      <div className="duel-card class-me">
        {mine && <StudentFace student={mine} big/>}
        {lesson.status==='waiting' ? <>
            <h2>Сіз сабаққа қосылдыңыз</h2>
            <p>Мұғалім ойынды бастағанда ол осы құрылғыда өзі ашылады.</p>
            <div className="duel-wait" role="status"><i aria-hidden="true"/>Мұғалімнің белгісі күтілуде…</div>
          </>
        : lesson.status==='finished' ? <>
            <h2>Сабақ аяқталды</h2>
            {place && <p className="class-place"><b>{place.rank}</b> орын · {fmt(place.total)} ұпай</p>}
            <p>Жарайсыз! Рейтинг мұғалімнің экранында бекітілді.</p>
          </>
        : mine?.finished ? <>
            <h2>Барлық раунд аяқталды</h2>
            {place && shown>0 && <p className="class-place"><b>{place.rank}</b> орын · {shown}-раундтан кейін</p>}
            <p>Басқа оқушылар ойнап жатыр. Әр раундқа бәрі жауап бергенде рейтинг осында жаңарады.</p>
          </>
        : <>
            <h2>Ойын жүріп жатыр</h2>
            <p>Әр раундта көріністің орны мен жылын табыңыз. Уақыт шектеулі.</p>
            <button className="qq-primary" disabled={busy} onClick={()=>onStart({mode:'class', room:lesson.code})}>
              {mine?.status==='joined' ? 'Ойынды бастау' : 'Ойынға оралу'}<ArrowRight/>
            </button>
          </>}
      </div>
      <ClassBoard lesson={lesson} rounds={shown}/>
    </div>
  </>
}

function JoinForm({lesson, onJoined}:{lesson:Lesson; onJoined:(l:Lesson)=>void}) {
  const [name,setName] = useState('')
  const [step,setStep] = useState<'name'|'avatar'>('name')
  const [avatar,setAvatar] = useState<string|null>(null)
  const [taken,setTaken] = useState<string[]>(lesson.taken ?? [])
  const [working,setWorking] = useState(false)
  const [issue,setIssue] = useState('')
  // While a student chooses, avatars others pick become unavailable.
  useEffect(()=>{
    if (step!=='avatar') return
    let alive = true, timer = 0
    async function poll() {
      try {
        const next = await request<Lesson>('class/'+lesson.code)
        if (alive) setTaken(next.taken ?? [])
      } catch {}
      if (alive) timer = window.setTimeout(poll, 3000)
    }
    void poll()
    return ()=>{alive=false; clearTimeout(timer)}
  },[step, lesson.code])
  useEffect(()=>{
    if (avatar && taken.includes(avatar)) {
      setAvatar(null)
      setIssue('Бұл аватарды басқа оқушы таңдап үлгерді. Басқасын таңдаңыз.')
    }
  },[taken, avatar])
  function next(event:FormEvent) {
    event.preventDefault()
    setIssue('')
    setStep('avatar')
  }
  async function submit(event:FormEvent) {
    event.preventDefault()
    if (!avatar) return
    setWorking(true)
    setIssue('')
    try { onJoined(await request<Lesson>(`class/${lesson.code}/join`,{name:name.trim(), avatar})) }
    catch (e) {
      const message = problem(e,'Сабаққа қосылу мүмкін болмады. Қайта көріңіз.')
      setIssue(message)
      if (e instanceof ApiError && /аватар/i.test(e.detail)) {
        setAvatar(null)
        try { setTaken((await request<Lesson>('class/'+lesson.code)).taken ?? []) } catch {}
      } else if (e instanceof ApiError && (e.status===422 || /атпен/.test(e.detail))) setStep('name')
    }
    finally { setWorking(false) }
  }
  const full = lesson.count>=lesson.limit
  return <>
    <section className="duel-intro">
      <div className="result-kicker"><GraduationCap/>Сабаққа шақыру</div>
      <h1>{lesson.title}</h1>
      <ul className="class-tags"><li>Мұғалім: {lesson.teacher_name}</li>{settingsText(lesson).map(t=><li key={t}>{t}</li>)}</ul>
    </section>
    {lesson.status==='finished' ? <div className="duel-card class-me"><h2>Бұл сабақ аяқталды</h2><p>Жаңа сабаққа қосылу үшін мұғалімнен жаңа QR-кодты сұраңыз.</p></div>
    : step==='avatar' ? <form className="duel-card class-me class-avatar-form" onSubmit={submit}>
        <h2>Аватар таңдаңыз</h2>
        <p>{name.trim()}, рейтингте сізді осы кейіпкер бейнелейді. Біреу таңдаған аватарды басқа оқушы ала алмайды.</p>
        <div className="class-avatar-groups">{([['Ұлдар', true], ['Қыздар', false]] as const).map(([label, boy])=><fieldset key={label} className="class-avatars">
          <legend>{label}</legend>
          <div role="radiogroup" aria-label={label+' аватарлары'}>
            {AVATAR_IDS.filter(id=>AVATARS[id].boy===boy).map(id=>{
              const busy = taken.includes(id)
              return <button key={id} type="button" role="radio" aria-checked={avatar===id} disabled={busy}
                data-avatar={id} onClick={()=>{ setAvatar(id); setIssue('') }}>
                <Avatar id={id}/><span>{AVATARS[id].name}</span>{busy && <em>Таңдалған</em>}
              </button>
            })}
          </div>
        </fieldset>)}</div>
        <div className="class-avatar-actions">
          {issue && <div className="auth-error" role="alert">{issue}</div>}
          <button type="button" className="map-open" onClick={()=>{ setStep('name'); setIssue('') }}><ArrowLeft/><span className="class-back-text">Атты өзгерту</span></button>
          <button className="qq-primary" disabled={working || full || !avatar}>
            {working ? 'Қосылуда…' : 'Сабаққа қосылу'}<ArrowRight/>
          </button>
        </div>
      </form>
    : <form className="duel-card class-me class-name-form" onSubmit={next}>
        <h2>Атыңызды жазыңыз</h2>
        <p>Атыңыз рейтингте көрсетіледі. Тіркелу қажет емес.</p>
        <label className="class-field">Аты-жөніңіз
          <input value={name} required minLength={2} maxLength={24} autoComplete="name" placeholder="Мысалы, Ару Серікқызы"
            onChange={e=>setName(e.target.value)} autoFocus/>
        </label>
        {issue && <div className="auth-error" role="alert">{issue}</div>}
        <button className="qq-primary" disabled={full || name.trim().length<2}>
          Аватар таңдау<ArrowRight/>
        </button>
        <small className="class-count"><UserRound/>{full ? `Сабақта бос орын жоқ: ${lesson.limit} оқушы қосылды.` : `Қосылғандар: ${lesson.count} / ${lesson.limit}`}</small>
      </form>}
  </>
}

function Room({code, busy, error, onStart, onRetry, go}:Props & {code:string}) {
  const [lesson,setLesson] = useState<Lesson|null>(null)
  const [missing,setMissing] = useState(false)
  const [issue,setIssue] = useState('')
  const [attempt,setAttempt] = useState(0)
  // The page is keyed by the code. A new attempt restarts polling after joining.
  useEffect(()=>{
    let alive = true, timer = 0
    async function poll() {
      try {
        const next = await request<Lesson>('class/'+code)
        if (!alive) return
        setLesson(next)
        setIssue('')
        // Visitors who have not joined see a static invitation. Finished lessons do not change.
        if (next.status==='finished' || (!next.teacher && !next.me)) return
        timer = window.setTimeout(poll, next.teacher ? 3000 : next.status==='waiting' ? 2500 : 4000)
      } catch (e) {
        if (!alive) return
        if (e instanceof ApiError && e.status===404) { setMissing(true); return }
        setIssue('Сабақ күйі жүктелмеді. Байланыс қалпына келгенде қайта тексеріледі.')
        timer = window.setTimeout(poll,4000)
      }
    }
    void poll()
    return ()=>{alive=false; clearTimeout(timer)}
  },[code,attempt])
  return <Page go={go} back={lesson?.teacher ? ['class','Сабақтарым'] : ['home','Басты бет']} error={error} onRetry={onRetry}>
    {issue && <div className="play-warning" role="alert">{issue}</div>}
    {missing ? <div className="duel-choice">
        <div className="duel-card"><h2>Сабақ табылмады</h2><p>«{code}» коды бар сабақ жоқ. Кодты тексеріп, қайта енгізіңіз.</p></div>
        <JoinCode go={go}/>
      </div>
    : !lesson ? <p role="status" className="duel-loading">Сабақ тексерілуде…</p>
    : lesson.teacher ? <TeacherRoom lesson={lesson} setLesson={setLesson} go={go}/>
    : lesson.removed ? <div className="duel-choice">
        <div className="duel-card"><h2>Сабақтан шығарылдыңыз</h2>
          <p>Мұғалім сізді «{lesson.title}» сабағынан шығарды. Бұл сабаққа қайта қосыла алмайсыз.</p></div>
      </div>
    : lesson.me ? <StudentRoom lesson={lesson} busy={busy} onStart={onStart}/>
    : <JoinForm lesson={lesson} onJoined={next=>{setLesson(next); setAttempt(n=>n+1)}}/>}
  </Page>
}

export default function Classroom(props:Props) {
  if (props.page==='class/pick' && props.user?.role==='teacher')
    return <Page go={props.go} back={['class','Сабақ бөлмелері']} error={props.error} onRetry={props.onRetry}>
      <Picker info={props.info} go={props.go}/>
    </Page>
  const [, part='', view] = props.page.split('/')
  const code = part.toUpperCase()
  if (code && view==='report' && props.user?.role==='teacher')
    return <Page go={props.go} back={['class/'+code,'Сабақ бөлмесі']} error={props.error} onRetry={props.onRetry}>
      <Report key={code} code={code}/>
    </Page>
  return code ? <Room key={code} code={code} {...props}/> : <Lobby {...props}/>
}
