import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { request, action, ApiError, type Game, type Info, type Mode, type Start, type Filters, type User } from './api'
import './global.css'
import './game.css'
import './learn.css'
import './social.css'
import Home, { Brand } from './Home'

const Round = lazy(() => import('./Round'))
const Results = lazy(() => import('./Results'))
const Library = lazy(() => import('./Library'))
const Duel = lazy(() => import('./Duel'))
const Classroom = lazy(() => import('./Class'))
const Privacy = lazy(() => import('./Pages').then(pages => ({default: pages.Privacy})))
const ResetPassword = lazy(() => import('./Pages').then(pages => ({default: pages.ResetPassword})))
const Admin = lazy(() => import('./Admin'))

function Loading() {
  return <main className="qq-wait" role="status"><Brand/>Жүктелуде…</main>
}
class Boundary extends Component<{children:ReactNode}, {failed:boolean}> {
  state = {failed:false}
  static getDerivedStateFromError() { return {failed:true} }
  render() {
    return this.state.failed
      ? <main className="qq-wait"><Brand/>Ойын жүктелмеді.<button className="qq-primary" onClick={()=>location.reload()}>Қайта жүктеу</button></main>
      : this.props.children
  }
}
function App() {
  const [game, setGame] = useState<Game|null>(null)
  const [info, setInfo] = useState<Info>()
  const [user, setUser] = useState<User|null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [page, setPage] = useState(location.hash.slice(1))
  const [mode, setMode] = useState<Mode>('classic')
  const [filters, setFilters] = useState<Filters>({})
  const [search, setSearch] = useState({q:'',filters:{} as Filters, limit:24})
  function go(next:string, replace=false) {
    if (next!==location.hash.slice(1))
      history[replace?'replaceState':'pushState'](null,'','#'+next)
    setPage(next)
    setError('')
    window.scrollTo(0,0)
  }
  function show(value: Game|null) {
    setGame(value)
    setError('')
    window.scrollTo(0,0)
  }
  // Quietly re-fetch the active game without a loading flash or scroll: a player waiting on a
  // two-player or lesson result screen polls this until everyone advances to the next round.
  async function poll() {
    try { const next = await request<Game|null>('game'); if (next) setGame(next) } catch {}
  }
  async function run(fn:()=>Promise<Game|null>, target?:string) {
    setBusy(true)
    setError('')
    try {
      const value = await fn()
      show(value)
      if (target==='game') go(value?'game':'home')
      else if (!location.hash) go(value?'game':'home',true)
    }
    catch (e) {
      // A student removed from the lesson, or whose lesson has finished, sees the lesson page.
      if (e instanceof ApiError && e.status===410 && game?.class) go('class/'+game.class)
      else setError('Ойын күйі жүктелмеді. Сервермен байланысты тексеріп, қайта көріңіз.')
    }
    finally { setBusy(false) }
  }
  function resume(target?:string) {
    return run(async () => {
      const [settings, current, account] = await Promise.all([
        request<Info>('info'), request<Game|null>('game'), request<User|null>('me')])
      setInfo(settings)
      setUser(account)
      if (!location.hash && current?.status==='game_summary') {
        try { if (localStorage.getItem('qq-dismissed')===current.game_id) return null } catch {}
      }
      return current
    },target)
  }
  function home() {
    if (game?.status==='game_summary') {
      try { localStorage.setItem('qq-dismissed',game.game_id) } catch {}
    }
    go('home')
    void resume('home')
  }
  useEffect(()=>{
    function restore() {
      const route=location.hash.slice(1)
      setPage(route)
      setError('')
      if (!route || route==='game') void resume()
    }
    void resume()
    window.addEventListener('popstate',restore)
    return ()=>window.removeEventListener('popstate',restore)
  }, [])
  const unfinished = game && game.status!=='game_summary' &&
    !(game.status==='round_result' && game.round===game.round_count)
  // Logging in or out switches the profile, so reload the active game for it.
  function signIn(account:User|null) {
    setUser(account)
    void resume()
  }
  async function signOut() {
    try { await request('auth/logout',{}) } catch {}
    signIn(null)
  }
  const start:Start = options => {
    // Daily, two-player and lesson games can be resumed later, so leaving them needs no warning.
    if (unfinished && game.mode!=='daily' && game.mode!=='duel' && game.mode!=='class' &&
      !window.confirm('Ағымдағы ойын аяқталмады. Жаңа ойынды бастасаңыз, тек аяқталған раундтардың нәтижесі сақталады. Жалғастырасыз ба?')) return
    setMode(options.mode)
    void run(()=>request<Game>('game', options),'game')
  }
  if (!info && busy) return <Loading/>
  const shared = {busy, error, onRetry:()=>resume(page), onStart:start, go}
  if (page==='privacy') return <Privacy go={go}/>
  if (page==='admin') return <Admin user={user} go={go}/>
  if (page.startsWith('reset/')) return <ResetPassword key={page} token={page.slice(6)} go={go}/>
  if (info && /^(catalog|progress)(\/|$)/.test(page))
    return <Library key={page} page={page} info={info} search={search} setSearch={setSearch} user={user} {...shared}/>
  if (/^duel(\/|$)/.test(page))
    return <Duel page={page} user={user} onUser={signIn} google={info?.google_client_id} reset={info?.password_reset} {...shared}/>
  if (/^class(\/|$)/.test(page))
    return <Classroom page={page} user={user} info={info} onUser={signIn} google={info?.google_client_id} reset={info?.password_reset} {...shared}/>
  if (page!=='game' || !game) return <Home {...shared} info={info} mode={mode} setMode={setMode}
    user={user} onUser={signIn} onLogout={signOut}
    filters={filters} setFilters={setFilters} current={unfinished || game?.status==='round_result'?game:null}
    resume={()=>resume('game')}/>
  if (game.status === 'round_result' || game.status === 'game_summary')
    return <Results key={game.game_id + game.round + game.status} game={game} {...shared}
      user={user} onHome={home} onNext={()=>run(()=>action(game,'next'))} onPoll={poll}/>
  return <Round key={game.game_id + '/' + game.round} game={game} show={show} home={home}/>
}

createRoot(document.getElementById('root')!).render(
  <Boundary><Suspense fallback={<Loading/>}><App/></Suspense></Boundary>
)
