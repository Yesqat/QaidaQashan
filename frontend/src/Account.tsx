import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Gamepad2, GraduationCap, LogOut, Trash2, UserRound, X } from 'lucide-react'
import { problem, request, type Role, type User } from './api'
import { Avatar, AVATARS, AVATAR_IDS } from './avatars'

type Tab = 'register' | 'login' | 'forgot'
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

/** The official "Sign in with Google" button. Google returns an ID token that the server verifies.
 * With onCredential, the token is handed over instead, for example to confirm deleting the account. */
function GoogleButton({clientId, role, onDone, onError, onCredential}:{clientId:string; role:Role; onDone:(user:User)=>void
  onError:(text:string)=>void; onCredential?:(credential:string)=>void}) {
  const ref = useRef<HTMLDivElement>(null)
  const latest = useRef({onDone, onError, role, onCredential})
  latest.current = {onDone, onError, role, onCredential}
  useEffect(()=>{
    let alive = true
    loadGoogle().then(google=>{
      if (!alive || !ref.current) return
      google.accounts.id.initialize({client_id:clientId, callback:async ({credential})=>{
        if (latest.current.onCredential) return latest.current.onCredential(credential)
        try { latest.current.onDone(await request<User>('auth/google',{credential, role:latest.current.role})) }
        catch (e) { latest.current.onError(problem(e,'Google арқылы кіру сәтсіз аяқталды. Қайта көріңіз.')) }
      }})
      google.accounts.id.renderButton(ref.current, {theme:'outline', size:'large', shape:'rectangular',
        text:'continue_with', locale:'kk', width:Math.min(400, Math.max(200, ref.current.offsetWidth))})
    }).catch(()=>{ if (alive) latest.current.onError('Google қызметі жүктелмеді. Интернетті тексеріңіз.') })
    return ()=>{ alive = false }
  },[clientId])
  return <div className="auth-google" ref={ref}/>
}

/** Player or teacher. A teacher also opens lesson rooms and plays like everyone else. */
function RoleChoice({role, setRole}:{role:Role; setRole:(role:Role)=>void}) {
  const options = [
    {key:'player' as const, icon:<Gamepad2/>, name:'Ойыншы', text:'Өзім ойнаймын'},
    {key:'teacher' as const, icon:<GraduationCap/>, name:'Мұғалім', text:'Сабақ өткіземін'},
  ]
  return <div className="auth-role" role="radiogroup" aria-label="Сіз кімсіз?">
    {options.map(o=><button key={o.key} type="button" role="radio" aria-checked={role===o.key} onClick={()=>setRole(o.key)}>
      {o.icon}<span><b>{o.name}</b><small>{o.text}</small></span>
    </button>)}
  </div>
}

const PRIVACY = <a href="/#privacy" target="_blank" rel="noopener">құпиялылық саясатында</a>

/** Asks for a password reset link. The reply is the same whether or not the address has an account. */
function Forgot({email, setEmail, back}:{email:string; setEmail:(email:string)=>void; back:()=>void}) {
  const [busy,setBusy] = useState(false)
  const [sent,setSent] = useState(false)
  const [error,setError] = useState('')
  async function submit(event:FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await request('auth/reset/request', {email:email.trim()})
      setSent(true)
    }
    catch (e) { setError(problem(e,'Сервермен байланыс болмады. Қайта көріңіз.')) }
    finally { setBusy(false) }
  }
  return <form className="auth-form" onSubmit={submit}>
    <p className="auth-reason">Аккаунтыңыздың эл. поштасын жазыңыз. Жаңа құпиясөз қоюға арналған сілтеме жібереміз.</p>
    {sent
      ? <div role="status" className="auth-done">Бұл мекенжаймен аккаунт болса, сілтеме жіберілді. Поштаңызды,
          оның ішінде «Спам» қалтасын тексеріңіз. Сілтеме 30 минут жарамды.</div>
      : <>
        <label>Эл. пошта
          <input name="email" type="email" inputMode="email" autoComplete="username" required maxLength={254}
            autoCapitalize="none" spellCheck={false} placeholder="name@mail.kz" value={email} onChange={e=>setEmail(e.target.value)}/>
        </label>
        {error && <div role="alert" className="auth-error">{error}</div>}
        <button className="auth-submit" disabled={busy}>{busy ? 'Күте тұрыңыз…' : 'Сілтеме жіберу'}</button>
      </>}
    <button type="button" className="auth-link" onClick={back}>Кіру бетіне оралу</button>
  </form>
}

export function AuthForm({onDone, reason, google, reset, role:initial='player'}:{onDone:(user:User)=>void; reason?:string
  google?:string|null; reset?:boolean; role?:Role}) {
  const [tab,setTab] = useState<Tab>('register')
  const [role,setRole] = useState<Role>(initial)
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
    const body = register ? {name:name.trim(), email:email.trim(), password, role} : {email:email.trim(), password}
    try { onDone(await request<User>('auth/'+tab, body)) }
    catch (e) { setError(problem(e,'Сервермен байланыс болмады. Қайта көріңіз.')) }
    finally { setBusy(false) }
  }
  if (tab==='forgot') return <Forgot email={email} setEmail={setEmail} back={()=>choose('login')}/>
  return <form className="auth-form" onSubmit={submit}>
    {reason && <p className="auth-reason">{reason}</p>}
    <div className="auth-tabs" role="tablist" aria-label="Аккаунт">
      <button type="button" role="tab" aria-selected={register} onClick={()=>choose('register')}>Тіркелу</button>
      <button type="button" role="tab" aria-selected={!register} onClick={()=>choose('login')}>Кіру</button>
    </div>
    {register && <RoleChoice role={role} setRole={setRole}/>}
    {register && <p className="auth-role-note">{role==='teacher'
      ? 'Мұғалім сабақ бөлмесін ашып, оқушыларды QR-код арқылы қосады. Оқушыларға тіркелу қажет емес.'
      : 'Мұғалім болсаңыз, осы жерде «Мұғалім» рөлін таңдаңыз.'} Рөлді кейін өзгерту мүмкін емес.</p>}
    {google && <>
      <GoogleButton clientId={google} role={register ? role : 'player'} onDone={onDone} onError={setError}/>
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
    {!register && reset && <button type="button" className="auth-link" onClick={()=>choose('forgot')}>Құпиясөзді ұмыттыңыз ба?</button>}
    {register && <label>Құпиясөзді қайталаңыз
      <input name="repeat" type="password" required minLength={6} maxLength={128} autoComplete="new-password"
        value={repeat} onChange={e=>setRepeat(e.target.value)}/>
    </label>}
    {error && <div role="alert" className="auth-error">{error}</div>}
    <button className="auth-submit" disabled={busy}>
      {busy ? 'Күте тұрыңыз…' : register ? 'Тіркелу' : 'Кіру'}
    </button>
    <small>{register
      ? role==='teacher'
        ? 'Тіркелгеннен кейін «Сабақ» бөлімінде бөлме аша аласыз. Барлық ойын режимі де ашық.'
        : 'Тіркелгеннен кейін «Екеуара» режимі ашылады. Осы браузердегі прогресс аккаунтыңызға көшеді.'
      : 'Кірген соң прогресс пен ойындарыңыз кез келген құрылғыда қолжетімді болады.'}</small>
    {register && <small>Қандай дерек сақталатыны {PRIVACY} жазылған.</small>}
  </form>
}

/** Deleting the account needs a second step: the password, or a fresh Google sign-in. */
function DeleteAccount({user, google, onDeleted}:{user:User; google?:string|null; onDeleted:()=>void}) {
  const [open,setOpen] = useState(false)
  const [password,setPassword] = useState('')
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  if (!open) return <button className="account-delete-open" onClick={()=>setOpen(true)}><Trash2/>Аккаунтты жою</button>
  async function remove(body:{password?:string; credential?:string}) {
    setBusy(true)
    setError('')
    try {
      await request('account/delete', body)
      onDeleted()
    }
    catch (e) { setError(problem(e,'Аккаунт жойылмады. Қайта көріңіз.')) }
    finally { setBusy(false) }
  }
  const cancel = <button type="button" onClick={()=>{setOpen(false); setPassword(''); setError('')}}>Бас тарту</button>
  return <form className="account-delete" onSubmit={e=>{e.preventDefault(); void remove({password})}}>
    <h3>Аккаунтты жою</h3>
    {user.role==='teacher'
      ? <p>Аккаунтыңыздың аты мен поштасы, жеке прогресіңіз бен ойындарыңыз біржола өшіріледі. Барлық сабағыңыз
          оқушылар тізімімен және нәтижелерімен бірге өшеді, есептерін қайта ашу мүмкін болмайды. Қажет болса, алдымен
          Excel есебін жүктеп алыңыз. Жүріп жатқан сабақты алдымен аяқтаңыз. Бұл әрекетті қайтару мүмкін емес.</p>
      : <p>Аккаунтыңыздың аты мен поштасы, жеке прогресіңіз бен ойындарыңыз біржола өшіріледі. Сабақ пен екеуара
          ойындағы ұпайларыңыз мұғалімнің есебінде және қарсыласыңызда атсыз қалады. Бұл әрекетті қайтару мүмкін емес.</p>}
    {user.has_password!==false
      ? <>
        <label>Растау үшін құпиясөзді жазыңыз
          <input name="password" type="password" required maxLength={128} autoComplete="current-password"
            value={password} onChange={e=>setPassword(e.target.value)}/>
        </label>
        {error && <div role="alert" className="auth-error">{error}</div>}
        <div className="account-delete-actions">{cancel}
          <button className="account-delete-confirm" disabled={busy || !password}>{busy ? 'Күте тұрыңыз…' : 'Біржола жою'}</button>
        </div>
      </>
      : <>
        {google
          ? <><p>Растау үшін Google арқылы қайта кіріңіз. Сосын аккаунт бірден жойылады.</p>
            <GoogleButton clientId={google} role="player" onDone={()=>{}} onError={setError}
              onCredential={credential=>void remove({credential})}/></>
          : <p>Google арқылы кіру қазір бапталмаған. Сайт иесіне хабарласыңыз.</p>}
        {error && <div role="alert" className="auth-error">{error}</div>}
        <div className="account-delete-actions">{cancel}</div>
      </>}
  </form>
}

/** Registered players set a profile avatar from the shared set. Duplicates are allowed, so any
 * avatar can be chosen even if another player already uses it. Choosing one saves it at once. */
function AvatarSection({user, onUser}:{user:User; onUser:(user:User)=>void}) {
  const [open,setOpen] = useState(false)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  async function pick(avatar:string|null) {
    if (busy) return
    setBusy(true); setError('')
    try { onUser(await request<User>('account/avatar', {avatar})); setOpen(false) }
    catch (e) { setError(problem(e,'Аватар сақталмады. Қайта көріңіз.')) }
    finally { setBusy(false) }
  }
  return <div className="account-avatar">
    <button type="button" className="auth-link" onClick={()=>setOpen(o=>!o)} aria-expanded={open}>
      {user.avatar ? 'Аватарды өзгерту' : 'Аватар таңдау'}
    </button>
    {open && <div className="account-avatar-pick">
      {error && <div role="alert" className="auth-error">{error}</div>}
      <div className="account-avatar-groups">
        {([['Ұлдар', true], ['Қыздар', false]] as const).map(([label, boy])=>
          <fieldset key={label} className="account-avatars" disabled={busy}>
            <legend>{label}</legend>
            <div role="radiogroup" aria-label={label}>
              {AVATAR_IDS.filter(id=>AVATARS[id].boy===boy).map(id=>
                <button key={id} type="button" role="radio" aria-checked={user.avatar===id} aria-label={AVATARS[id].name}
                  onClick={()=>pick(id)}><Avatar id={id}/><span>{AVATARS[id].name}</span></button>)}
            </div>
          </fieldset>)}
      </div>
      {user.avatar && <button type="button" className="auth-link" disabled={busy}
        onClick={()=>pick(null)}>Аватарды алып тастау</button>}
    </div>}
  </div>
}

type DialogProps = {
  open: boolean
  user: User|null
  reason?: string
  google?: string|null
  reset?: boolean
  onClose: ()=>void
  onUser: (user:User)=>void
  onLogout: ()=>void
  onDeleted: ()=>void
}

export function AccountDialog({open, user, reason, google, reset, onClose, onUser, onLogout, onDeleted}:DialogProps) {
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
            {user.avatar && AVATARS[user.avatar]
              ? <Avatar id={user.avatar} className="account-face"/>
              : user.role==='teacher' ? <GraduationCap/> : <UserRound/>}
            <div><strong>{user.name}</strong>
              <span className="account-role">{user.role==='teacher' ? 'Мұғалім' : 'Ойыншы'}</span>
              <small>{user.role==='teacher'
                ? 'Сабақ бөлмесін ашып, оқушыларды QR-код арқылы қоса аласыз. Барлық ойын режимі де ашық.'
                : 'Прогресс пен екеуара ойындар осы аккаунтқа сақталады.'}</small></div>
            <AvatarSection user={user} onUser={onUser}/>
            <button className="auth-logout" onClick={onLogout}><LogOut/>Шығу</button>
            <DeleteAccount user={user} google={google} onDeleted={onDeleted}/>
          </div>
        : open && <AuthForm reason={reason} google={google} reset={reset} onDone={onUser}/>}
    </div>
  </dialog>
}
