import { useState, type FormEvent, type ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import { problem, request } from './api'
import { Brand } from './Home'

// Who runs the site. Requests to erase an anonymous player's data come to this address.
const OPERATOR = {name:'Азатұлы Есқат', email:'eskat2006a@gmail.com', telegram:'https://t.me/yeskatx'}

function Layout({go, children, className=''}:{go:(page:string)=>void; children:ReactNode; className?:string}) {
  return <main className={'qq-results duel '+className}>
    <header>
      <button className="brand-link" onClick={()=>go('home')} title="Басты бет"><Brand/></button>
      <button onClick={()=>go('home')}><ArrowLeft/>Басты бет</button>
    </header>
    {children}
  </main>
}

/** Opened from the link in the reset e-mail: #reset/<token>. */
export function ResetPassword({token, go}:{token:string; go:(page:string)=>void}) {
  const [password,setPassword] = useState('')
  const [repeat,setRepeat] = useState('')
  const [busy,setBusy] = useState(false)
  const [done,setDone] = useState(false)
  const [error,setError] = useState('')
  async function submit(event:FormEvent) {
    event.preventDefault()
    if (password!==repeat) { setError('Құпиясөздер сәйкес келмейді.'); return }
    setBusy(true)
    setError('')
    try {
      await request('auth/reset', {token, password})
      setDone(true)
    }
    catch (e) { setError(problem(e,'Сервермен байланыс болмады. Қайта көріңіз.')) }
    finally { setBusy(false) }
  }
  return <Layout go={go} className="reset-page">
    <section className="duel-intro">
      <h1>Жаңа құпиясөз</h1>
      {done
        ? <div className="auth-form">
          <div role="status" className="auth-done">Құпиясөз өзгерді. Барлық құрылғыдағы кіру сессиялары жабылды.
            Енді жаңа құпиясөзбен кіріңіз.</div>
          <button className="auth-submit" onClick={()=>go('home')}>Басты бетке өту</button>
        </div>
        : <form className="auth-form" onSubmit={submit}>
          <label>Жаңа құпиясөз
            <input name="password" type="password" required minLength={6} maxLength={128} autoComplete="new-password"
              value={password} onChange={e=>setPassword(e.target.value)}/>
          </label>
          <label>Құпиясөзді қайталаңыз
            <input name="repeat" type="password" required minLength={6} maxLength={128} autoComplete="new-password"
              value={repeat} onChange={e=>setRepeat(e.target.value)}/>
          </label>
          {error && <div role="alert" className="auth-error">{error}</div>}
          <button className="auth-submit" disabled={busy}>{busy ? 'Күте тұрыңыз…' : 'Сақтау'}</button>
        </form>}
    </section>
  </Layout>
}

/** What the site stores, why, for how long, and how to remove it. Linked from the home page and registration. */
export function Privacy({go}:{go:(page:string)=>void}) {
  return <Layout go={go} className="privacy-page">
    <article className="duel-intro privacy">
      <h1>Құпиялылық саясаты</h1>
      <p>QaidaQashan — Қазақстан тарихы туралы білім беру ойыны. Бұл бетте ойын қандай дерек сақтайтыны,
        оны не үшін қолданатыны және қалай өшіруге болатыны жазылған. Жарнама да, аналитика да, бақылау cookie-лері де жоқ.</p>

      <h2>Сайт иесі және байланыс</h2>
      <ul className="privacy-contacts">
        <li>Иесі: {OPERATOR.name}</li>
        <li>Эл. пошта: <a href={'mailto:'+OPERATOR.email}>{OPERATOR.email}</a></li>
        <li>Telegram: <a href={OPERATOR.telegram} target="_blank" rel="noopener">
          {OPERATOR.telegram.replace('https://t.me/','@')}</a></li>
      </ul>

      <h2>Браузерде сақталатыны</h2>
      <ul>
        <li><b>qq_session</b> cookie — тіркелмеген ойыншының кездейсоқ кілті. Ол ойыныңыз бен прогресіңізді
          сақтауға керек. Мерзімі — 1 жыл.</li>
        <li><b>qq_login</b> cookie — аккаунтқа кірген сессия. Мерзімі — 1 жыл немесе «Шығу» батырмасын басқанша.</li>
        <li>Браузер жадында (localStorage, sessionStorage): панораманың жеңіл нұсқасы таңдалғаны, аяқталған ойынның
          қорытындысы жабылғаны және мұғалім сабаққа таңдап жатқан оқиғалар.</li>
      </ul>
      <p>Cookie-лер тек осы сайттың API сұрауларына жіберіледі. Оларды JavaScript оқи алмайды.</p>

      <h2>Серверде сақталатыны</h2>
      <ul>
        <li><b>Аккаунт:</b> атыңыз, эл. поштаңыз, рөліңіз (ойыншы немесе мұғалім), тіркелген уақыт. Құпиясөздің өзі
          емес, тек оның scrypt хеші сақталады. Google арқылы кірсеңіз, Google аккаунтының идентификаторы, аты мен поштасы.</li>
        <li><b>Ойындар мен прогресс:</b> картадағы белгі, жыл, ұпай және жауап берілген уақыт.</li>
        <li><b>Екеуара ойын:</b> қарсыласыңыз аккаунтыңыздың атын және әр раундтағы ұпайыңызды көреді.</li>
        <li><b>Сабақ:</b> оқушы өзі жазған аты, таңдаған аватары және жауаптары. Оларды сабақты ашқан мұғалім көреді
          және Excel немесе PDF есебіне сақтай алады. Оқушыларға толық аты-жөнін емес, атын не лақап атын жазуды ұсынамыз.</li>
        <li><b>IP мекенжай:</b> кіру, тіркелу, бөлме ашу, сабаққа қосылу және құпиясөзді қалпына келтіру сұрауларын
          шектеу үшін 24 сағатқа дейін сақталады. Сервер мен прокси журналдарында да IP мекенжай мен сұралған бет жазылуы мүмкін.</li>
      </ul>

      <h2>Басқа қызметтер</h2>
      <ul>
        <li><b>Google</b> — тіркелу немесе кіру терезесін ашқанда Google арқылы кіру батырмасы Google серверлерінен
          жүктеледі. Осы батырманы басқанда Google-дың өз құпиялылық саясаты қолданылады.</li>
        <li><b>Көше картасы</b> — «Көше картасы» қабатын қоссаңыз ғана браузер карта плиткаларын сол қызметтен
          (әдепкі бойынша OpenStreetMap) сұрайды. Ол IP мекенжайыңызды көреді.</li>
        <li><b>Эл. пошта</b> — құпиясөзді қалпына келтіру хаты пошта қызметі арқылы жіберіледі.</li>
      </ul>

      <h2>Қанша уақыт сақталады</h2>
      <ul>
        <li>Кіру сессиялары — 1 жыл, құпиясөзді қалпына келтіру сілтемесі — 30 минут, сұрау шектері — 24 сағат.
          Мерзімі өткен соң олар өздігінен өшеді.</li>
        <li>Белсенді емес жеке ойындар 1 жылдан кейін өшеді. Жеке прогресс аккаунт өшірілгенше сақталады.</li>
        <li>Сабақ пен екеуара ойындардың нәтижелері мұғалімнің есебі мен қарсыласыңыздың көрінісі үшін сақталады.
          Мұғалім аккаунтын жойғанда оның сабақтары да нәтижелерімен бірге өшеді.</li>
      </ul>

      <h2>Деректеріңізді өшіру</h2>
      <p>Аккаунтты «Аккаунт» терезесіндегі «Аккаунтты жою» батырмасымен өзіңіз өшіре аласыз. Сонда атыңыз,
        поштаңыз, кіру сессияларыңыз, жеке прогресіңіз бен ойындарыңыз өшеді. Ойыншының сабақ пен екеуара ойындағы ұпайлары
        атсыз қалады. Мұғалімнің барлық сабағы оқушылар тізімімен және нәтижелерімен бірге өшеді, ал оқушылардың өз прогресі
        сақталады. Тіркелмеген ойыншының деректерін өшіру үшін сайт иесіне хабарласыңыз.</p>
    </article>
  </Layout>
}
