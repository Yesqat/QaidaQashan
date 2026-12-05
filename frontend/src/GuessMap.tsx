import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Crosshair, Earth, Layers, Minus, Plus } from 'lucide-react'
import { addAtlas, loadAtlas, loadedAtlas } from './atlas'
import type { Facts, Point } from './api'

const bounds = L.latLngBounds([40.55,46.45],[55.45,87.35])
const tileUrl = import.meta.env.VITE_TILE_URL ?? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
function pin(kind:'guess'|'answer') {
  return L.divIcon({className:'map-pin '+kind,html:'<span></span>',iconSize:[28,32],iconAnchor:[14,32]})
}
type Answer = Facts & {effective_distance_km?:number|null}
function drawAnswer(map:L.Map,result:Answer,point:Point|null) {
  const at = L.latLng(result.latitude, result.longitude)
  const circle = L.circle(at,{
    radius: result.accepted_radius_km * 1000, color:'#066159',
    weight:2, fillOpacity:0.22, interactive:false,
  }).addTo(map)
  if (result.location_precision !== 'region')
    L.marker(at, {icon:pin('answer'), keyboard:false, interactive:false}).addTo(map)
  if (point && result.effective_distance_km)
    L.polyline([point,at],{color:'#934c2b',weight:2.5,dashArray:'4 7',interactive:false}).addTo(map)
  const frame = circle.getBounds()
  if (point) frame.extend(point)
  map.fitBounds(frame,{paddingTopLeft:[75,98],paddingBottomRight:[28,38],maxZoom:9,animate:false})
}

export function GuessMap({point, result, change}:{
  point:Point|null; result?:Answer; change?:(point:Point)=>void
}) {
  const host = useRef<HTMLDivElement>(null)
  const ref = useRef<L.Map|null>(null)
  const onChange = useRef(change)
  onChange.current = change
  const [street,setStreet] = useState(false)
  const [wide,setWide] = useState(false)
  const [error,setError] = useState(false)
  const [retry,setRetry] = useState(0)
  const [mounted,setMounted] = useState(false)
  const [atlas,setAtlas] = useState(loadedAtlas)
  const [atlasError,setAtlasError] = useState(false)
  const [atlasRetry,setAtlasRetry] = useState(0)
  function choose({lat,lng}:Point) {
    if (Math.abs(lng)>180 || Math.abs(lat)>85) return
    onChange.current?.({lat,lng})
  }
  useLayoutEffect(()=>{
    const map = L.map(host.current!, {
      zoomControl:false, attributionControl:false, zoomSnap:0.25, minZoom:1, maxZoom:11,
      maxBounds:[[-85,-180],[85,180]], zoomAnimation:false, fadeAnimation:false,
      inertia:!matchMedia('(prefers-reduced-motion: reduce)').matches,
    })
    ref.current = map
    let initialized = false
    // A native dialog has zero width before showModal().
    const observer = new ResizeObserver(()=>{
      if (!host.current?.clientWidth) return
      map.invalidateSize()
      if (initialized) return
      initialized = true
      map.fitBounds(bounds,{padding:[12,24]})
      if (result) drawAnswer(map, result, point)
      else if (point) map.setView(point,7)
      setMounted(true)
    })
    observer.observe(host.current!)
    if (!result) {
      map.on('click',e=>choose(e.latlng))
      map.on('keydown',e=>{if (e.originalEvent.key==='Enter') choose(map.getCenter())})
    }
    return ()=>{
      observer.disconnect()
      map.remove()
      ref.current=null
    }
  },[])
  useEffect(()=>{
    if (atlas) return
    let live = true
    setAtlasError(false)
    loadAtlas().then(shapes=>{if (live) setAtlas(shapes)}, ()=>{if (live) setAtlasError(true)})
    return ()=>{live=false}
  },[atlasRetry])
  useLayoutEffect(()=>{
    const map = ref.current
    if (!mounted || !map) return
    map.setMaxZoom(street?18:11)
    setError(false)
    if (!street) return atlas ? addAtlas(map, atlas) : undefined
    const tiles = L.tileLayer(tileUrl, {maxZoom:18, noWrap:true})
    let timer:number|undefined
    tiles.on('tileerror',()=>setError(true))
    tiles.on('loading',()=>{timer=window.setTimeout(()=>setError(true),15000)})
    tiles.on('load',()=>clearTimeout(timer))
    tiles.addTo(map)
    return ()=>{
      clearTimeout(timer)
      tiles.remove()
      tiles.off()
    }
  },[mounted, street, retry, atlas])
  useLayoutEffect(()=>{
    if (!point || !mounted || !ref.current) return
    const marker = L.marker(point,{icon:pin('guess'),keyboard:false,interactive:false}).addTo(ref.current)
    return ()=>{marker.remove()}
  },[point, mounted])
  return <div className="qq-map">
    <div ref={host} className="map-canvas" role="region" aria-label={result ? 'Нәтиже картасы' :
      'Қазақстан картасы. Пернелермен жылжытып, ортасын Enter арқылы белгілеңіз.'}/>
    {!result && <Crosshair className="map-target"/>}
    <div className="map-zoom">
      <button aria-label="Картаны жақындату" onClick={()=>ref.current?.zoomIn()}><Plus/></button>
      <button aria-label="Картаны алыстату" onClick={()=>ref.current?.zoomOut()}><Minus/></button>
    </div>
    {tileUrl && <button className="map-switch" onClick={()=>setStreet(!street)}>
      <Layers/>{street?'Ел картасы':'Көше картасы'}
    </button>}
    {!result && <button className="map-overview" onClick={()=>{
      ref.current?.fitBounds(wide ? bounds : [[30,-5],[59,116]], {padding:[12,24],animate:false})
      setWide(!wide)
    }}><Earth/>{wide?'Қазақстан':'Еуразия'}</button>}
    {!street && !atlas && (atlasError
      ? <div className="tile-error atlas-state" role="alert">
        Карта жүктелмеді.
        <button onClick={()=>setAtlasRetry(n=>n+1)}>Қайта жүктеу</button>
      </div>
      : <div className="tile-error atlas-state atlas-loading" role="status">Карта жүктеліп жатыр…</div>)}
    {error && <div className="tile-error" role="alert">
      Көше картасы толық жүктелмеді.
      <button onClick={()=>setRetry(n=>n+1)}>Қайта жүктеу</button>
    </div>}
    <a className="map-source" target="_blank" rel="noreferrer" href={street
      ? import.meta.env.VITE_TILE_ATTRIBUTION_LINK ?? 'https://www.openstreetmap.org/copyright'
      : 'https://www.naturalearthdata.com/'}>
      {street ? import.meta.env.VITE_TILE_ATTRIBUTION ?? '© OpenStreetMap contributors' : 'Natural Earth'}
    </a>
  </div>
}
