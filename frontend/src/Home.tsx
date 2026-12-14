import { useRef, useState } from 'react'
import { ArrowRight, CircleHelp, MapPin, Rotate3D, Trophy, X, RefreshCcw, BookOpen, ChartColumn, SlidersHorizontal, Play, Lock, UserRound, TriangleAlert, GraduationCap, ShieldCheck } from 'lucide-react'
import { dateLabel, lightMode, maxYear, MIN_YEAR, modeName, yearLabel, type Facets, type Filters, type Game, type Info, type Mode, type Start, type User } from './api'
import { AccountDialog } from './Account'
import { Notice, noticeSeen } from './Notice'

export function Brand() {
  return <span className="qq-brand"><img src="/mark.svg" alt="" />QaidaQashan</span>
}

type HomeProps = {
  onStart: Start
  info?: Info
  busy: boolean
  error: string
  onRetry: () => void
  mode: Mode
  setMode: (m:Mode)=>void
  filters: Filters
  setFilters: (f:Filters)=>void
  current: Game|null
  resume: ()=>void
  go: (page:string)=>void
  user: User|null
  onUser: (user:User)=>void
  onLogout: ()=>void
}

const facetNames = {era:'Кезең',topic:'Тақырып',region:'Өңір'}
const keys = Object.keys(facetNames) as (keyof Facets)[]
export const matches = (row:Facets, filters:Filters) =>
  keys.every(key => !filters[key] || filters[key]===row[key])

export function FilterFields({filters, setFilters, info}:Pick<HomeProps,'filters'|'setFilters'|'info'>) {
  return <div className="filter-fields">
    {keys.map(key=><label key={key}>{facetNames[key]}
      <span className="filter-select"><span aria-hidden="true">{filters[key] || 'Барлығы'}</span>
      <select aria-label={facetNames[key]} value={filters[key]??''} onChange={e=>setFilters({...filters,[key]:e.target.value || undefined})}>
        <option value="">Барлығы</option>
        {[...new Set(info?.filters.map(row=>row[key]))].sort((a,b)=>key==='era'?0:a.localeCompare(b,'kk',{numeric:true}))
          .map(option=><option key={option}>{option}</option>)}
      </select></span>
    </label>)}
  </div>
}

const duelReason = '«Екеуара» режимі тіркелген ойыншыларға ашылады. Тіркеліңіз немесе аккаунтыңызға кіріңіз.'

export function Home({onStart, info, busy, error, onRetry, mode, setMode, filters, setFilters, current, resume, go, user, onUser, onLogout}: HomeProps) {
  const help = useRef<HTMLDialogElement>(null)
  const options = useRef<HTMLDialogElement>(null)
  const [notice,setNotice] = useState(()=>!noticeSeen())
  // null keeps the account dialog closed. A reason means it opened from the two-player mode.
  const [account,setAccount] = useState<{reason?:string}|null>(null)
  const readyCount = info?.ready_count ?? 0
  const lesson = mode==='class'
  const teacher = user?.role==='teacher'
  const filterCount = mode==='daily' || mode==='duel' || lesson ? 0 : keys.filter(key=>!!filters[key]).length
  const count = filterCount
    ? info?.filters.reduce((sum,group)=>sum+(matches(group,filters)?group.count:0),0)??0
    : readyCount
  const required = mode==='practice' ? 1 : 5
  const duel = mode==='duel'
  const blitz = mode==='blitz'
  // A lesson's events are chosen by the teacher when the room opens.
  const unavailable = lesson ? false : mode==='daily' ? !info?.daily_available : count < required
  const issue = `Бұл режимге кемінде ${required} оқиға қажет. ${filterCount?'Сүзгіге сай':'Жинақта'} ${count} оқиға бар.`
  const nav = <>
    <button onClick={()=>go('catalog')} disabled={!info}><BookOpen/>Каталог</button>
    <button onClick={()=>go('progress')} disabled={!info}><ChartColumn/>Жеке прогресс</button>
    {user?.admin && <button className="admin-link" onClick={()=>go('admin')}><ShieldCheck/>Админ</button>}
    <button className="account-btn" onClick={()=>setAccount({})}><UserRound/><span className="account-name">{user ? user.name : 'Кіру'}</span></button>
  </>
  return <main className="home">
    <div className="steppe" aria-hidden="true" />
    <header className="home-head">
      <Brand/>
      <nav className="home-nav">
        {nav}
        <button className="help-btn" onClick={()=>help.current?.showModal()}><CircleHelp/>Қалай ойнаймыз?</button>
      </nav>
    </header>
    <section className="welcome">
      <div className="eyebrow"><span className="flourish" aria-hidden="true"/>
        {mode==='practice'?'Таймерсіз': lesson ? '20 оқушыға дейін' : '5 раунд'} <b>·</b>
        {mode==='daily' && info ? dateLabel(info.daily_key) : duel ? 'Екі ойыншы' : blitz ? 'Әр раундқа 20 секунд' : lesson ? 'Сынып бөлмесі' : 'Қазақстан тарихы'}
      </div>
      <h1>Тарихтың ішінде тұрсыз.<span>Қайда? <em>Қашан?</em></span></h1>
      <p>360° көріністі зерттеңіз. Бейнеленген жер<br className="desktop-break"/> мен оқиға жылын табыңыз.</p>
      <div className="mode-select" role="group" aria-label="Ойын режимі">
        {(['classic','blitz','practice','daily','duel','class'] as const).map(key=>
          <button key={key} aria-pressed={key===mode} onClick={()=>setMode(key)}>
            {key==='classic'?'Классика':key==='duel'?'Екеуара':modeName[key]}
            {key==='class' && <GraduationCap className="mode-lock" aria-hidden="true"/>}
            {key==='duel' && !user && <Lock className="mode-lock" aria-label="тіркелу керек"/>}
          </button>)}
      </div>
      <div className="home-cta">
        <button className="begin" disabled={busy || unavailable} onClick={()=>lesson ? go('class') : duel
          ? user ? go('duel') : setAccount({reason:duelReason})
          : onStart({mode,...(filterCount?filters:{})})}>
          {busy?'Жүктелуде…': mode==='classic'?'Ойынды бастау':blitz?'Blitz бастау':mode==='practice'?'Жаттығуды бастау'
            :lesson?(teacher?'Сабақ бөлмелері':'Сабаққа қосылу')
            :duel?(user?'Бөлмеге өту':'Тіркеліп ойнау'):'Тапсырманы ашу'}
          <ArrowRight size={22}/>
        </button>
        {mode!=='daily' && !duel && !lesson && <button className="filter-btn" aria-label="Сүзгілер" onClick={()=>options.current?.showModal()}>
          <SlidersHorizontal/><span>Сүзгілер</span>{filterCount>0 && <b>{filterCount}</b>}
        </button>}
      </div>
      {mode==='daily' && <small>Бүгін барлық ойыншыға бірдей бес оқиға беріледі.</small>}
      {blitz && <small>Әр раундқа бар-жоғы 20 секунд беріледі. Бес көрініс — жылдам ойлап, тез шешіңіз.</small>}
      {mode==='practice' && <small>Бір көріністі асықпай қарап, белгілерге қатысты көмек алыңыз.</small>}
      {duel && <small>Екі ойыншыға бірдей бес оқиға беріледі. Әрқайсыңыз өз құрылғыңызда ойнайсыз.</small>}
      {lesson && <small>{teacher
        ? 'Сабақ бөлмесін ашып, оқушыларды QR-код арқылы қосыңыз. Рейтинг экраныңызда жаңарып тұрады.'
        : 'Мұғалім берген QR-кодты сканерлеңіз немесе сабақ кодын енгізіңіз. Оқушыларға тіркелу қажет емес.'}</small>}
      {current && <div className="resume">
        <button disabled={busy} onClick={resume}><Play size={16}/>
          {current.status==='round_result'?'Нәтижеге оралу':'Ойынды жалғастыру'}
        </button>
        <small>{modeName[current.mode]}{current.status==='playing' && current.deadline && ' · Уақыт жүріп жатыр'}</small>
      </div>}
      {(error || unavailable) && <div role="alert" className="home-error">
        {error || issue}
        {!error && filterCount ? <button onClick={()=>options.current?.showModal()}>Сүзгілерді өзгерту</button>
          : <button onClick={onRetry}><RefreshCcw size={17}/>Қайталау</button>}
      </div>}
    </section>
    <nav className="mobile-nav">{nav}</nav>
    <div className="time-rule" aria-label={`Ойын жылдары ${yearLabel(MIN_YEAR)} жыл мен ${maxYear()} жыл аралығында`}>
      <span>{yearLabel(MIN_YEAR)}</span><i aria-hidden="true"/><span>{maxYear()}</span>
    </div>
    <a className="home-privacy" href="#privacy" onClick={e=>{e.preventDefault(); go('privacy')}}>Құпиялылық саясаты</a>
    <dialog ref={help} className="instructions" aria-labelledby="help-title"
      onClick={e=>{if(e.target===help.current) help.current?.close()}}>
      <div>
        <header><h2 id="help-title">Қалай ойнаймыз?</h2><button onClick={()=>help.current?.close()} aria-label="Жабу"><X/></button></header>
        <ol>
          <li><Rotate3D/><div><strong>Айналаны қараңыз</strong><p>Көріністі саусақпен не тінтуірмен бұрыңыз. Киім, ғимарат пен табиғатқа назар аударыңыз.</p></div></li>
          <li><MapPin/><div><strong>Орын мен жылды таңдаңыз</strong><p>Картаға белгі қойып, жылды енгізіңіз. Классикалық ойын мен күндік тапсырмада көрініс ашылған соң {info?.round_seconds??120} секунд беріледі. Уақыт бітсе, сақталған таңдауыңыз бағаланады.</p></div></li>
          <li><Trophy/><div><strong>Нәтижені көріңіз</strong><p>Орын үшін де, жыл үшін де 2 500 ұпайға дейін беріледі. Бес раундта 25 000 ұпай жинауға болады.</p></div></li>
        </ol>
        <footer>Жинақта {readyCount} оқиға бар. Классикалық ойында көрмеген оқиғаларыңызға басымдық беріледі. Жаттығуда уақыт шектелмейді.
          <label className="light-mode"><input type="checkbox" defaultChecked={lightMode()} onChange={e=>{
            try { localStorage.setItem('qq-light',e.target.checked?'1':'0') } catch {}
          }}/>Панораманың жеңіл нұсқасын пайдалану</label>
          <button className="notice-link" onClick={()=>{help.current?.close(); setNotice(true)}}>
            <TriangleAlert/>Суреттер туралы ескерту және кері байланыс
          </button>
          <button className="notice-link" onClick={()=>{help.current?.close(); go('privacy')}}>
            <ShieldCheck/>Құпиялылық саясаты
          </button>
        </footer>
      </div>
    </dialog>
    <dialog ref={options} className="instructions filters-modal" aria-labelledby="filter-title">
      <div>
        <header><h2 id="filter-title">Ойын сүзгілері</h2><button onClick={()=>options.current?.close()} aria-label="Жабу"><X/></button></header>
        <FilterFields info={info} filters={filters} setFilters={setFilters}/>
        <div role="status">{unavailable?issue:`Ойнауға болатын оқиғалар саны — ${count}.`}</div>
        <footer>
          <button onClick={()=>setFilters({})}>Тазарту</button>
          <button onClick={()=>options.current?.close()}>Дайын</button>
        </footer>
      </div>
    </dialog>
    <AccountDialog open={!!account} user={user} reason={account?.reason} google={info?.google_client_id}
      reset={info?.password_reset} onClose={()=>setAccount(null)}
      onUser={next=>{
        const toDuel = !!account?.reason
        setAccount(null)
        onUser(next)
        if (toDuel) go('duel')
      }}
      onLogout={()=>{setAccount(null); onLogout()}}
      onDeleted={()=>{setAccount(null); onLogout()}}/>
    <Notice open={notice} onClose={()=>setNotice(false)}/>
  </main>
}
export default Home

