import { useEffect, useState, type ReactNode } from 'react'
import { ArrowLeft, RotateCw, Flag, Users, UserRound, Gamepad2, Target, GraduationCap } from 'lucide-react'
import { request, ApiError, formatScore, modeName, type AdminOverview, type AdminReport, type User } from './api'
import { Brand } from './Home'
import './admin.css'

// Relative Kazakh time from a server timestamp in seconds.
function timeAgo(seconds: number) {
  const diff = Date.now() / 1000 - seconds
  if (diff < 60) return 'жаңа ғана'
  if (diff < 3600) return `${Math.floor(diff / 60)} мин бұрын`
  if (diff < 86400) return `${Math.floor(diff / 3600)} сағ бұрын`
  const days = Math.floor(diff / 86400)
  if (days < 30) return `${days} күн бұрын`
  return new Date(seconds * 1000).toLocaleDateString('ru-RU')
}

function Stat({icon, label, value, hint, alert}:
  {icon:ReactNode; label:string; value:number; hint?:string; alert?:boolean}) {
  return <div className={'admin-stat' + (alert && value ? ' alert' : '')}>
    <span className="admin-stat-icon">{icon}</span>
    <strong className="admin-stat-value">{formatScore(value)}</strong>
    <span className="admin-stat-label">{label}</span>
    {hint && <span className="admin-stat-hint">{hint}</span>}
  </div>
}

function Activity({days}:{days:{day:string; count:number}[]}) {
  const max = Math.max(1, ...days.map(d => d.count))
  const total = days.reduce((sum, d) => sum + d.count, 0)
  return <section className="admin-block">
    <div className="admin-block-head">
      <h2>Соңғы 14 күндегі белсенділік</h2>
      <span className="admin-note">{formatScore(total)} раунд</span>
    </div>
    {total === 0
      ? <p className="admin-empty">Бұл аралықта ойналған раунд жоқ.</p>
      : <div className="admin-bars">
        {days.map(d => <div key={d.day} className="admin-bar" title={`${d.day.slice(5)}: ${d.count}`}>
          <div className="admin-bar-fill" style={{height: (d.count / max * 100) + '%'}}/>
          <span className="admin-bar-day">{d.day.slice(8)}</span>
        </div>)}
      </div>}
  </section>
}

function Report({report}:{report:AdminReport}) {
  const meta = [report.location, report.date].filter(Boolean).join(' · ')
  return <article className="report-card">
    <div className="report-top">
      <div className="report-id">
        <h3>{report.title}</h3>
        {meta && <p>{meta}</p>}
      </div>
      <span className="report-count" title="Хабарлама саны">{report.count}</span>
    </div>
    <ul className="report-msgs">
      {report.messages.map((m, i) => <li key={i}>
        <span className="report-msg-text">{m.message}</span>
        <span className="report-msg-meta">
          {m.mode && <em>{modeName[m.mode]}</em>}{timeAgo(m.created)}
        </span>
      </li>)}
    </ul>
  </article>
}

export default function Admin({user, go}:{user:User|null; go:(page:string)=>void}) {
  const [data, setData] = useState<AdminOverview|null>(null)
  const [state, setState] = useState<'loading'|'ready'|'denied'|'error'>('loading')

  async function load() {
    setState('loading')
    try {
      setData(await request<AdminOverview>('admin/overview'))
      setState('ready')
    } catch (e) {
      setState(e instanceof ApiError && (e.status === 404 || e.status === 401) ? 'denied' : 'error')
    }
  }
  useEffect(() => { void load() }, [])

  const header = <header>
    <button className="brand-link" onClick={() => go('home')} title="Басты бет"><Brand/></button>
    <button onClick={() => go('home')}><ArrowLeft/>Басты бет</button>
  </header>

  if (state === 'loading') return <main className="qq-wait" role="status"><Brand/>Жүктелуде…</main>
  if (state === 'denied') return <main className="qq-results duel admin-page">{header}
    <section className="admin admin-denied">
      <h1>Тыйым салынған</h1>
      <p>{user
        ? 'Бұл бет тек әкімшіге арналған.'
        : 'Бұл бет тек әкімшіге арналған. Әкімші аккаунтыңызбен кіріп, қайта көріңіз.'}</p>
      <button className="auth-submit" onClick={() => go('home')}>Басты бетке өту</button>
    </section>
  </main>
  if (state === 'error' || !data) return <main className="qq-results duel admin-page">{header}
    <section className="admin admin-denied">
      <h1>Жүктелмеді</h1>
      <p>Сервермен байланыс болмады. Қайта көріңіз.</p>
      <button className="auth-submit" onClick={() => void load()}>Қайталау</button>
    </section>
  </main>

  const s = data.stats
  return <main className="qq-results duel admin-page">{header}
    <section className="admin">
      <div className="admin-head">
        <h1>Админ панель</h1>
        <button className="admin-refresh" onClick={() => void load()}><RotateCw/>Жаңарту</button>
      </div>

      <div className="admin-cards">
        <Stat icon={<Users/>} label="Ойыншылар" value={s.players} hint="Ойын бастаған бірегей адамдар"/>
        <Stat icon={<UserRound/>} label="Аккаунттар" value={s.accounts}
          hint={s.teachers ? `${s.teachers} мұғалім` : undefined}/>
        <Stat icon={<Gamepad2/>} label="Ойналған ойындар" value={s.games}/>
        <Stat icon={<Target/>} label="Раундтар" value={s.rounds}
          hint={`Бүгін ${s.rounds_today} · 7 күн ${s.rounds_week}`}/>
        <Stat icon={<GraduationCap/>} label="Сабақтар" value={s.classes}/>
        <Stat icon={<Flag/>} label="Қате хабарламалары" value={s.reports} alert
          hint={s.flagged_scenes ? `${s.flagged_scenes} көріністе` : undefined}/>
      </div>

      <Activity days={data.activity_by_day}/>

      <section className="admin-block">
        <div className="admin-block-head">
          <h2>Көрініс қателері</h2>
          <span className="admin-note">{data.reports.length} көрініс</span>
        </div>
        <p className="admin-sub">Ойыншылар «Көріністе қате бар ма?» арқылы жіберген хабарламалар. Ең көп
          хабарланғаны жоғарыда.</p>
        {data.reports.length === 0
          ? <p className="admin-empty">Әзірге бірде-бір хабарлама жоқ. 🎉</p>
          : <div className="admin-reports">
            {data.reports.map(r => <Report key={r.canonical_event_id} report={r}/>)}
          </div>}
      </section>
    </section>
  </main>
}
