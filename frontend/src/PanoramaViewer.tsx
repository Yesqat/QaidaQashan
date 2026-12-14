import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Cache, SYSTEM, Viewer } from '@photo-sphere-viewer/core'
import '@photo-sphere-viewer/core/index.css'
import { Minus, Plus, RotateCcw } from 'lucide-react'
import { lightMode, type Asset, type Clue } from './api'

export function PanoramaViewer({ asset, onReady, focus, review=false }: {
  asset:Asset; onReady?:()=>void; focus?:Clue; review?:boolean
}) {
  const host = useRef<HTMLDivElement>(null)
  const ref = useRef<Viewer|null>(null)
  const ready = useRef(onReady)
  const ring = useRef<HTMLDivElement>(null)
  ready.current = onReady
  const [retry, setRetry] = useState(0)
  const [state, setState] = useState<'loading'|'ready'|'error'>('loading')
  const yaw = asset.initial_yaw * Math.PI/180
  const pitch = asset.initial_pitch * Math.PI/180
  const initialZoom = () => innerWidth < innerHeight ? 6 : 39

  useEffect(()=>{
    const node = host.current!
    let alive = true
    let failed = false
    setState('loading')
    const fail = () => {
      failed = true
      if (alive) setState('error')
    }
    const timeout = setTimeout(fail, 35000)
    node.addEventListener('webglcontextlost', fail, true)
    try {
      SYSTEM.load()
      SYSTEM.pixelRatio = Math.min(devicePixelRatio, 1.5)
      Cache.enabled = false
      const memory = (navigator as Navigator & {deviceMemory?: number}).deviceMemory
      const small = lightMode() || retry % 2 === 1 || SYSTEM.maxTextureWidth < 4096 ||
        (memory && memory < 4) || Math.min(innerWidth, innerHeight) < 600
      const viewer = new Viewer({
        container: node, navbar: false, keyboard: false,
        defaultYaw: yaw, defaultPitch: pitch, defaultZoomLvl: initialZoom(),
        minFov: 32, maxFov: 96,
        moveInertia: !matchMedia('(prefers-reduced-motion: reduce)').matches,
        lang: {loadError:'Көрініс жүктелмеді',webglError:'WebGL қолдауы қажет'},
      })
      ref.current = viewer
      if (import.meta.env.DEV) Object.assign(window, {viewer})
      // Wait for an actual rendered sphere, not just a downloaded file.
      viewer.addEventListener('ready', ()=>{
        viewer.addEventListener('render', ()=>{
          clearTimeout(timeout)
          if (!alive || failed) return
          setState('ready')
          ready.current?.()
        }, {once:true})
      }, {once:true})
      viewer.setPanorama(small ? asset.panorama_mobile : asset.panorama_desktop,
        {position:{yaw,pitch}, zoom:initialZoom()}).catch(fail)
    } catch { fail() }
    return ()=>{
      alive = false
      clearTimeout(timeout)
      node.removeEventListener('webglcontextlost', fail, true)
      ref.current?.destroy()
      ref.current = null
      node.replaceChildren()
      if (import.meta.env.DEV) Reflect.deleteProperty(window,'viewer')
    }
  }, [asset.asset_id, retry])

  useEffect(()=>{
    if (state!=='ready' || !focus || !ref.current) return
    const viewer = ref.current
    const pos = {yaw:focus.yaw*Math.PI/180,pitch:focus.pitch*Math.PI/180}
    function track() {
      const target = ring.current
      if (!target) return
      target.hidden = !viewer.dataHelper.isPointVisible(pos)
      if (target.hidden) return
      const {x,y} = viewer.dataHelper.sphericalCoordsToViewerCoords(pos)
      target.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`
    }
    if (review) viewer.addEventListener('render', track)
    viewer.rotate(pos)
    viewer.zoom(innerWidth<innerHeight?20:50)
    track()
    return ()=>viewer.removeEventListener('render',track)
  },[focus,state,review])
  function zoom(step:number) {
    const viewer = ref.current
    viewer?.zoom(viewer.getZoomLevel()+step)
  }
  function reset() {
    ref.current?.rotate({yaw,pitch})
    ref.current?.zoom(initialZoom())
  }
  function handleKeys(event:KeyboardEvent) {
    const viewer = ref.current
    if (!viewer || state !== 'ready') return
    const p = viewer.getPosition()
    switch (event.key) {
      case 'ArrowLeft': viewer.rotate({...p, yaw:p.yaw-0.12}); break
      case 'ArrowRight': viewer.rotate({...p, yaw:p.yaw+0.12}); break
      case 'ArrowUp': viewer.rotate({...p, pitch:p.pitch+0.12}); break
      case 'ArrowDown': viewer.rotate({...p, pitch:p.pitch-0.12}); break
      case '+': case '=': zoom(10); break
      case '-': zoom(-10); break
      case 'Home': reset(); break
      default: return
    }
    event.preventDefault()
  }
  return <>
    <div ref={host} tabIndex={0} onKeyDown={handleKeys} role="region"
      aria-label="Панорама. Көріністі бағыттаушы пернелермен бұрыңыз." className="sphere"/>
    {review && focus && state==='ready' && <div ref={ring} className="clue-ring" aria-hidden="true"/>}
    {state !== 'ready' && <div className="sphere-cover" role="status">
      {/* Without a preview, as in an unscored round, the cover keeps its plain background. */}
      {asset.preview && <img src={asset.preview} alt=""/>}
      {state === 'loading'
        ? <span>Көрініс жүктелуде…</span>
        : <div>Көрініс жүктелмеді. Байланысты және браузердің WebGL қолдауын тексеріңіз.
          <button className="qq-light" onClick={()=>setRetry(n=>n+1)}>Қайта жүктеу</button></div>}
    </div>}
    {state === 'ready' && <div className="sphere-tools">
      <button className="sphere-zoom" aria-label="Жақындату" title="Жақындату" onClick={()=>zoom(12)}><Plus/></button>
      <button className="sphere-zoom" aria-label="Алыстату" title="Алыстату" onClick={()=>zoom(-12)}><Minus/></button>
      <button aria-label="Бастапқы бағытқа қайту" title="Бастапқы бағытқа қайту" onClick={reset}><RotateCcw/></button>
    </div>}
  </>
}
