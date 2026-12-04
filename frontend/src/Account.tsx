import { useEffect, useRef, useState, type FormEvent } from 'react'
import { LogOut, UserRound, X } from 'lucide-react'
import { problem, request, type User } from './api'

type Tab = 'register' | 'login'
type Google = {accounts:{id:{
  initialize:(options:{client_id:string; callback:(response:{credential:string})=>void})=>void
  renderButton:(parent:HTMLElement, options:Record<string,string|number>)=>void
}}}

let googleScript: Promise<Google>|undefined
function loadGoogle() {
  googleScript ??= new Promise<Google>((resolve,reject)=>{
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.onload = ()=>resolve((window as unknown as {google:Google}).google)
    script.onerror = ()=>{ googleScript = undefined; reject(new Error('google')) }
    document.head.append(script)
  })
  return googleScript
}

/** The official "Sign in with Google" button. Google returns an ID token that the server verifies. */
function GoogleButton({clientId, onDone, onError}:{clientId:string; onDone:(user:User)=>void; onError:(text:string)=>void}) {
  const ref = useRef<HTMLDivElement>(null)
  const latest = useRef({onDone, onError})
  latest.current = {onDone, onError}
  useEffect(()=>{
    let alive = true
    loadGoogle().then(google=>{
      if (!alive || !ref.current) return
      google.accounts.id.initialize({client_id:clientId, callback:async ({credential})=>{
        try { latest.current.onDone(await request<User>('auth/google',{credential})) }
        catch (e) { latest.current.onError(problem(e,'Google арқылы кіру сәтсіз аяқталды. Қайта көріңіз.')) }
      }})
      google.accounts.id.renderButton(ref.current, {theme:'outline', size:'large', shape:'rectangular',
        text:'continue_with', locale:'kk', width:Math.min(400, Math.max(200, ref.current.offsetWidth))})
    }).catch(()=>{ if (alive) latest.current.onError('Google қызметі жүктелмеді. Интернетті тексеріңіз.') })
    return ()=>{ alive = false }
  },[clientId])
  return <div className="auth-google" ref={ref}/>
}

export function AuthForm({onDone, reason, google}:{onDone:(user:User)=>void; reason?:string; google?:string|null}) {
  const [tab,setTab] = useState<Tab>('register')
  const [name,setName] = useState('')
  const [email,setEmail] = useState('')
  const [password,setPassword] = useState('')
  const [repeat,setRepeat] = useState('')
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const register = tab==='register'
  function choose(next:Tab) {
    setTab(next)
    setError('')
  }
  async function submit(event:FormEvent) {
    event.preventDefault()
    if (register && password!==repeat) { setError('Құпиясөздер сәйкес келмейді.'); return }
    setBusy(true)
    setError('')
    const body = register ? {name:name.trim(), email:email.trim(), password} : {email:email.trim(), password}
    try { onDone(await request<User>('auth/'+tab, body)) }
    catch (e) { setError(problem(e,'Сервермен байланыс болмады. Қайта көріңіз.')) }
    finally { setBusy(false) }
  }
  return <form className="auth-form" onSubmit={submit}>
    {reason && <p className="auth-reason">{reason}</p>}
    <div className="auth-tabs" role="tablist" aria-label="Аккаунт">
      <button type="button" role="tab" aria-selected={register} onClick={()=>choose('register')}>Тіркелу</button>
      <button type="button" role="tab" aria-selected={!register} onClick={()=>choose('login')}>Кіру</button>
    </div>
    {google && <>
      <GoogleButton clientId={google} onDone={onDone} onError={setError}/>
      <div className="auth-or"><span>немесе эл. пошта арқылы</span></div>
    </>}
    {register && <label>Атыңыз
      <input name="name" autoComplete="name" required minLength={2} maxLength={40}
        placeholder="Мысалы, Айгерім" value={name} onChange={e=>setName(e.target.value)}/>
    </label>}
    <label>Эл. пошта
      <input name="email" type={register ? 'email' : 'text'} inputMode="email" autoComplete={register ? 'email' : 'username'}
        required maxLength={254} autoCapitalize="none" spellCheck={false} placeholder="name@mail.kz"
        value={email} onChange={e=>setEmail(e.target.value)}/>
    </label>
    <label>Құпиясөз
      <input name="password" type="password" required minLength={6} maxLength={128}
        autoComplete={register?'new-password':'current-password'}
        value={password} onChange={e=>setPassword(e.target.value)}/>
    </label>
    {register && <label>Құпиясөзді қайталаңыз
      <input name="repeat" type="password" required minLength={6} maxLength={128} autoComplete="new-password"
        value={repeat} onChange={e=>setRepeat(e.target.value)}/>
    </label>}
    {error && <div role="alert" className="auth-error">{error}</div>}
    <button className="auth-submit" disabled={busy}>
      {busy ? 'Күте тұрыңыз…' : register ? 'Тіркелу' : 'Кіру'}
    </button>
    <small>{register
      ? 'Тіркелгеннен кейін «Екеуара» режимі ашылады. Осы браузердегі прогресс аккаунтыңызға көшеді.'
      : 'Кірген соң прогресс пен ойындарыңыз кез келген құрылғыда қолжетімді болады.'}</small>
  </form>
}

type DialogProps = {
  open: boolean
  user: User|null
  reason?: string
  google?: string|null
  onClose: ()=>void
  onUser: (user:User)=>void
  onLogout: ()=>void
}

export function AccountDialog({open, user, reason, google, onClose, onUser, onLogout}:DialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const dialog = ref.current!
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  },[open])
  return <dialog ref={ref} className="instructions account-modal" aria-labelledby="account-title" onClose={onClose}
    onClick={e=>{if(e.target===ref.current) ref.current.close()}}>
    <div>
      <header><h2 id="account-title">{user ? 'Аккаунт' : 'Тіркелу және кіру'}</h2>
        <button aria-label="Жабу" onClick={()=>ref.current?.close()}><X/></button>
      </header>
      {user
        ? <div className="account-card">
            <UserRound/>
            <div><strong>{user.name}</strong><small>Прогресс пен екеуара ойындар осы аккаунтқа сақталады.</small></div>
            <button className="auth-logout" onClick={onLogout}><LogOut/>Шығу</button>
          </div>
        : open && <AuthForm reason={reason} google={google} onDone={onUser}/>}
    </div>
  </dialog>
}
