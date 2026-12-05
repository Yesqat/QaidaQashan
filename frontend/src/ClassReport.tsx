/**
 * Lesson results for the teacher: the rating with statistics, each student's answers and
 * how the class did in every round. Excel comes from the server; PDF is the print view of this page.
 */
import { useEffect, useRef, useState } from 'react'
import { BarChart3, FileSpreadsheet, FileText, GraduationCap, RefreshCw } from 'lucide-react'
import { formatScore as fmt, problem, request, type LessonReport, type ReportAnswer, type ReportStudent } from './api'
import { Avatar, AVATARS } from './avatars'

const MODES = {map:'Жыл жүгірткісі мен карта', choices:'4 нұсқадан таңдау'}
const STATUS = {waiting:'Басталмаған', playing:'Жүріп жатыр', finished:'Аяқталды'}

function Face({student}:{student:Pick<ReportStudent,'name'|'avatar'>}) {
  return student.avatar && AVATARS[student.avatar] ? <Avatar id={student.avatar} className="class-face"/>
    : <span className="class-face class-face-letter" aria-hidden="true">{student.name.trim().charAt(0).toUpperCase()}</span>
}

const dash = (value:number|null|undefined, unit='') => value===null || value===undefined ? '—' : fmt(value)+unit

function Percent({value}:{value:number}) {
  return <span className="report-percent"><span style={{width:Math.min(100,value)+'%'}}/><b>{value}%</b></span>
}

function guessText(answer:ReportAnswer, choices:boolean) {
  if (!answer.answered) return 'Жауап берілмеді'
  const place = choices ? answer.place : answer.distance_km===null ? null : `${fmt(answer.distance_km)} км қашық`
  return [answer.year_text ?? 'жыл жоқ', place ?? 'орын жоқ'].join(' · ')
}

function StudentCard({student, report, current}:{student:ReportStudent; report:LessonReport; current:boolean}) {
  const choices = report.answers==='choices'
  return <article className="report-student duel-card" data-current={current} aria-label={student.name}>
    <header>
      <Face student={student}/>
      <div><h3>{student.name}</h3>
        <span>{student.rank}-орын · {fmt(student.total)} / {fmt(report.max_total)} ұпай · {student.answered} / {report.round_count} раунд</span></div>
      <Percent value={student.percent}/>
    </header>
    <dl className="report-facts">
      <div><dt>Жыл бойынша ұпай</dt><dd>{fmt(student.time_score)}</dd></div>
      <div><dt>Орын бойынша ұпай</dt><dd>{fmt(student.location_score)}</dd></div>
      <div><dt>Жылды дәл тапты</dt><dd>{student.exact_years} / {student.answered}</dd></div>
      <div><dt>Орынды дәл тапты</dt><dd>{student.exact_places} / {student.answered}</dd></div>
      <div><dt>Орташа жыл қателігі</dt><dd>{dash(student.year_error,' жыл')}</dd></div>
      {!choices && <div><dt>Орташа қашықтық</dt><dd>{dash(student.distance_km,' км')}</dd></div>}
      <div><dt>Уақыты біткен раунд</dt><dd>{student.timeouts}</dd></div>
    </dl>
    {(student.best || student.worst) && <p className="report-note">
      {student.best && <>Ең жақсы нәтиже: <b>{student.best.round}-раунд, {student.best.event}</b> ({fmt(student.best.score)}). </>}
      {student.worst && <>Қайталауға кеңес: <b>{student.worst.round}-раунд, {student.worst.event}</b> ({fmt(student.worst.score)}).</>}
    </p>}
    {student.rounds.length ? <div className="report-scroll"><table className="report-table">
      <thead><tr><th>Раунд</th><th>Оқиға</th><th>Дұрыс жауап</th><th>Оқушының жауабы</th>
        <th className="num">Жыл</th><th className="num">Орын</th><th className="num">Барлығы</th></tr></thead>
      <tbody>{student.rounds.map(a=><tr key={a.round}>
        <td className="num">{a.round}</td>
        <td>{a.event}</td>
        <td>{a.date} · {a.location}</td>
        <td>{guessText(a, choices)}{a.timed_out && <em className="report-tag">уақыт бітті</em>}</td>
        <td className="num" data-exact={a.exact_year}>{fmt(a.time_score)}</td>
        <td className="num" data-exact={a.exact_place}>{fmt(a.location_score)}</td>
        <td className="num"><b>{fmt(a.score)}</b></td>
      </tr>)}</tbody>
    </table></div> : <p className="report-note">Бұл оқушы әлі бірде-бір раундқа жауап берген жоқ.</p>}
  </article>
}

export function Report({code}:{code:string}) {
  const [report,setReport] = useState<LessonReport>()
  const [issue,setIssue] = useState('')
  const [loading,setLoading] = useState(false)
  const [chosen,setChosen] = useState<number>()
  const details = useRef<HTMLElement>(null)
  async function load() {
    setLoading(true)
    try { setReport(await request<LessonReport>(`classes/${code}/report`)); setIssue('') }
    catch (e) { setIssue(problem(e,'Сабақ нәтижесі жүктелмеді. Қайта көріңіз.')) }
    finally { setLoading(false) }
  }
  useEffect(()=>{ void load() },[code])
  if (!report) return issue ? <div className="play-warning" role="alert">{issue}<button onClick={load}>Қайта көру</button></div>
    : <p role="status" className="duel-loading">Сабақ нәтижесі жүктелуде…</p>
  const {summary} = report
  const compare = report.rounds.some(r=>r.answered) ? 'салыстыру үшін кемінде 2 раундқа жауап керек' : 'әлі жауап жоқ'
  const current = report.students.find(s=>s.id===chosen) ?? report.students[0]
  function open(student:ReportStudent) {
    setChosen(student.id)
    requestAnimationFrame(()=>details.current?.scrollIntoView({behavior:'smooth', block:'start'}))
  }
  return <div className="report">
    <section className="duel-intro">
      <div className="result-kicker"><GraduationCap/>Сабақ нәтижесі · {STATUS[report.status]}</div>
      <h1>{report.title}</h1>
      <ul className="class-tags">
        <li>{report.teacher_name}</li><li>{report.created_text}</li><li>Код {report.code}</li>
        <li>{report.round_count} раунд · {report.round_seconds} сек</li><li>{MODES[report.answers]}</li>
      </ul>
    </section>
    <div className="report-actions">
      <a className="qq-primary" href={`/api/classes/${report.code}/report.xlsx`} download><FileSpreadsheet/>Excel жүктеу</a>
      <button className="map-open" onClick={()=>window.print()}><FileText/>PDF сақтау</button>
      {report.status!=='finished' && <button className="map-open" disabled={loading} onClick={load}><RefreshCw/>Жаңарту</button>}
      <small>PDF үшін ашылған терезеде «PDF ретінде сақтау» тармағын таңдаңыз.</small>
    </div>
    {issue && <div className="play-warning" role="alert">{issue}</div>}
    {report.status!=='finished' && <p className="report-live">Сабақ әлі аяқталған жоқ. Деректер {report.generated_text} күйі бойынша.</p>}

    <dl className="report-tiles">
      <div><dt>Оқушылар</dt><dd>{summary.played} / {summary.students}</dd><small>ойнағаны / барлығы · {summary.finished} оқушы барлық раундты аяқтады</small></div>
      <div><dt>Орташа ұпай</dt><dd>{dash(summary.average)}</dd><small>{fmt(report.max_total)} ұпайдың ішінен · медиана {dash(summary.median)}</small></div>
      <div><dt>Орташа нәтиже</dt><dd>{dash(summary.percent,'%')}</dd><small>ең жоғары мүмкін ұпайдан</small></div>
      <div><dt>Үздік оқушы</dt><dd className="report-name">{summary.best.join(', ') || '—'}</dd><small>жалпы ұпай бойынша</small></div>
      <div><dt>Ең қиын раунд</dt><dd className="report-name">{summary.hardest ? `${summary.hardest.round}. ${summary.hardest.event}` : '—'}</dd>
        <small>{summary.hardest ? `орташа ${fmt(summary.hardest.average)} ұпай` : compare}</small></div>
      <div><dt>Ең оңай раунд</dt><dd className="report-name">{summary.easiest ? `${summary.easiest.round}. ${summary.easiest.event}` : '—'}</dd>
        <small>{summary.easiest ? `орташа ${fmt(summary.easiest.average)} ұпай` : compare}</small></div>
    </dl>

    <section className="report-section">
      <h2><BarChart3/>Рейтинг және оқушы статистикасы</h2>
      {report.students.length ? <div className="report-scroll"><table className="report-table report-rating">
        <thead><tr><th className="num">Орын</th><th>Оқушы</th><th className="num">Ұпай</th><th>Нәтиже</th><th className="num">Раунд</th>
          <th className="num">Жыл ұпайы</th><th className="num">Орын ұпайы</th><th className="num">Дәл жыл</th><th className="num">Дәл орын</th>
          <th className="num">Орт. жыл қателігі</th>{report.answers==='map' && <th className="num">Орт. қашықтық</th>}<th className="report-screen"/></tr></thead>
        <tbody>{report.students.map(s=><tr key={s.id} data-current={s.id===current?.id}>
          <td className="num"><b>{s.rank}</b></td>
          <td><span className="report-who"><Face student={s}/>{s.name}</span></td>
          <td className="num"><b>{fmt(s.total)}</b></td>
          <td><Percent value={s.percent}/></td>
          <td className="num">{s.answered} / {report.round_count}</td>
          <td className="num">{fmt(s.time_score)}</td>
          <td className="num">{fmt(s.location_score)}</td>
          <td className="num">{s.exact_years}</td>
          <td className="num">{s.exact_places}</td>
          <td className="num">{dash(s.year_error,' жыл')}</td>
          {report.answers==='map' && <td className="num">{dash(s.distance_km,' км')}</td>}
          <td className="report-screen"><button className="report-more" onClick={()=>open(s)}
            aria-label={`${s.name} оқушысының жауаптары`}>Жауаптары</button></td>
        </tr>)}</tbody>
      </table></div> : <p className="report-note">Сабаққа әлі ешкім қосылған жоқ.</p>}
    </section>

    {current && <section className="report-section" ref={details}>
      <div className="report-section-head">
        <h2>Оқушы бойынша</h2>
        <label className="report-pick">Оқушы
          <select value={current.id} onChange={e=>setChosen(Number(e.target.value))}>
            {report.students.map(s=><option key={s.id} value={s.id}>{s.rank}. {s.name}</option>)}
          </select>
        </label>
      </div>
      {report.students.map(s=><StudentCard key={s.id} student={s} report={report} current={s.id===current.id}/>)}
    </section>}

    <section className="report-section">
      <h2>Раундтар бойынша</h2>
      <div className="report-scroll"><table className="report-table">
        <thead><tr><th className="num">Раунд</th><th>Оқиға</th><th>Дұрыс жауап</th><th className="num">Жауап бергені</th>
          <th className="num">Орташа ұпай</th><th className="num">Дәл жыл</th><th className="num">Дәл орын</th><th>Ең жақсы нәтиже</th></tr></thead>
        <tbody>{report.rounds.map(r=><tr key={r.round}>
          <td className="num">{r.round}</td>
          <td>{r.event}</td>
          <td>{r.date} · {r.location}</td>
          <td className="num">{r.answered} / {summary.students}</td>
          <td className="num"><b>{dash(r.average)}</b></td>
          <td className="num">{r.exact_years}</td>
          <td className="num">{r.exact_places}</td>
          <td>{r.best.length ? `${r.best.join(', ')} · ${fmt(r.best_score ?? 0)}` : '—'}</td>
        </tr>)}</tbody>
      </table></div>
    </section>
    <p className="report-foot">QaidaQashan · есеп {report.generated_text} жасалды</p>
  </div>
}
