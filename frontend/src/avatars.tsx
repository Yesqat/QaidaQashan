/**
 * Lesson avatars: 30 cute characters in Kazakh historical dress, 15 for boys and 15 for girls.
 * Each one is drawn from parts (headwear, hair, clothes, details) into a small SVG, so they stay
 * sharp at any size and need no image files. The ids match `AVATARS` in backend/classes.py.
 */
import { useId, type ReactNode } from 'react'

type Hat = 'altyn'|'altynAru'|'saq'|'dulyga'|'crown'|'borik'|'qalpaq'|'tymaq'|'takiya'|'ukiTakiya'|'band'
  |'gun'|'shishak'|'saukele'|'kimeshek'|'tomyris'|'circlet'|'tiara'|'none'
type Hair = 'short'|'side'|'part'|'aidar'|'braids'|'braid'|'manyBraids'|'bun'|'long'|'ponytail'|'none'
type Outfit = 'altyn'|'shapan'|'kamzol'|'koilek'|'dress'|'sauyt'|'kebenek'|'leather'
type Extra = 'torc'|'earrings'|'quiver'|'bow'|'spear'|'dombra'|'eagle'|'falcon'|'tumar'|'alqa'|'fur'
  |'cloak'|'veil'|'sholpy'|'uki'|'ornate'

export type Look = {
  name:string; boy:boolean; bg:string; skin:string; hair:string; style:Hair
  hat:Hat; hatColor?:string; fur?:string; outfit:Outfit; cloth:string; cloth2?:string; trim?:string
  metal?:'steel'|'gold'|'bronze'; extras?:Extra[]; eyes?:'round'|'happy'; mouth?:'smile'|'open'|'grin'
}

// The order is the order of the picker and of the server's list.
export const AVATARS: Record<string, Look> = {
  'altyn-adam': {name:'Алтын адам', boy:true, bg:'#f3d9a4', skin:'#f0c49e', hair:'#2b1b14', style:'none', hat:'altyn', hatColor:'#9a2b26', outfit:'altyn', cloth:'#b8322a', extras:['torc']},
  'saq-jauynger': {name:'Сақ жауынгері', boy:true, bg:'#cfe3d4', skin:'#e8b48c', hair:'#2b1b14', style:'none', hat:'saq', hatColor:'#7a3b25', outfit:'leather', cloth:'#8a5a36', extras:['quiver'], mouth:'grin'},
  'batyr': {name:'Батыр', boy:true, bg:'#cdd9e8', skin:'#f0c49e', hair:'#2b1b14', style:'short', hat:'dulyga', outfit:'sauyt', cloth:'#2f4a6b', metal:'steel', mouth:'open'},
  'khan': {name:'Хан', boy:true, bg:'#e2d4f0', skin:'#f3cba6', hair:'#2b1b14', style:'short', hat:'crown', hatColor:'#5b2a86', fur:'#3a2a22', outfit:'shapan', cloth:'#6b3fa0', trim:'#e8c15a', extras:['fur']},
  'bi': {name:'Би', boy:true, bg:'#d4e8d8', skin:'#e8b48c', hair:'#3a2418', style:'short', hat:'borik', hatColor:'#1f5c46', fur:'#7a5232', outfit:'shapan', cloth:'#2e6e54', trim:'#d9b25a', extras:['tumar'], eyes:'happy'},
  'qalpaqty': {name:'Қалпақты жігіт', boy:true, bg:'#e8efe0', skin:'#f0c49e', hair:'#2b1b14', style:'short', hat:'qalpaq', outfit:'kamzol', cloth:'#1f3b63', trim:'#e2b552'},
  'tymaqty': {name:'Тымақты жолаушы', boy:true, bg:'#dfe9f3', skin:'#dca37a', hair:'#2b1b14', style:'short', hat:'tymaq', hatColor:'#a0302a', fur:'#8b5a33', outfit:'kebenek', cloth:'#6b4a2e', extras:['fur'], mouth:'grin'},
  'burkitshi': {name:'Бүркітші', boy:true, bg:'#f1e3cf', skin:'#e8b48c', hair:'#2b1b14', style:'short', hat:'borik', hatColor:'#8c2f2a', fur:'#c06a2b', outfit:'shapan', cloth:'#3b5b3a', trim:'#c9a24a', extras:['eagle']},
  'dombyrashy': {name:'Домбырашы', boy:true, bg:'#d9eaf2', skin:'#f3cba6', hair:'#3a2418', style:'side', hat:'takiya', hatColor:'#1d4f8a', outfit:'shapan', cloth:'#2a6fb0', trim:'#f0c862', extras:['dombra'], eyes:'happy', mouth:'open'},
  'sadaqshy': {name:'Садақшы', boy:true, bg:'#e6efd9', skin:'#e8b48c', hair:'#2b1b14', style:'side', hat:'band', hatColor:'#9b2c2c', outfit:'leather', cloth:'#7b5534', extras:['bow']},
  'gun-jauynger': {name:'Ғұн жауынгері', boy:true, bg:'#e9dccb', skin:'#dca37a', hair:'#2b1b14', style:'short', hat:'gun', fur:'#5a3c26', outfit:'sauyt', cloth:'#5d2e1f', metal:'bronze', cloth2:'#3f5f3a', extras:['cloak'], mouth:'grin'},
  'naizager': {name:'Найзагер', boy:true, bg:'#f0dada', skin:'#f0c49e', hair:'#2b1b14', style:'short', hat:'shishak', outfit:'shapan', cloth:'#a23b2f', trim:'#e2b552', extras:['spear']},
  'aidarly': {name:'Айдарлы бала', boy:true, bg:'#fbe6c4', skin:'#f3cba6', hair:'#2b1b14', style:'aidar', hat:'none', outfit:'kamzol', cloth:'#b2452e', trim:'#f0c862', extras:['tumar'], eyes:'happy', mouth:'open'},
  'seri': {name:'Сері', boy:true, bg:'#e4def3', skin:'#f0c49e', hair:'#2b1b14', style:'short', hat:'borik', hatColor:'#2c2c54', fur:'#2e2420', outfit:'kamzol', cloth:'#3a2f6b', trim:'#e8c15a', extras:['uki']},
  'shapandy': {name:'Шапанды бала', boy:true, bg:'#f6e2d3', skin:'#e8b48c', hair:'#3a2418', style:'side', hat:'none', outfit:'shapan', cloth:'#1f7a7a', trim:'#f0c862', extras:['ornate'], mouth:'grin'},
  'tomyris': {name:'Томирис', boy:false, bg:'#f5d6c6', skin:'#f0c49e', hair:'#2a1712', style:'braids', hat:'tomyris', outfit:'sauyt', cloth:'#8f1f1f', metal:'gold', cloth2:'#b3262b', extras:['cloak','earrings']},
  'altyn-aru': {name:'Алтын ару', boy:false, bg:'#f6e7b9', skin:'#f3cba6', hair:'#2a1712', style:'long', hat:'altynAru', hatColor:'#f5efe2', outfit:'altyn', cloth:'#efe6d2', extras:['earrings','torc']},
  'saukeleli': {name:'Сәукелелі қалыңдық', boy:false, bg:'#f7d9df', skin:'#f3cba6', hair:'#2a1712', style:'part', hat:'saukele', hatColor:'#c0283a', outfit:'koilek', cloth:'#fbf6ee', cloth2:'#b3202f', extras:['veil','alqa'], eyes:'happy'},
  'ukili': {name:'Үкілі қыз', boy:false, bg:'#d8e6f6', skin:'#f0c49e', hair:'#2a1712', style:'braids', hat:'ukiTakiya', hatColor:'#2a4f9a', outfit:'koilek', cloth:'#f4f7ff', cloth2:'#2f56a3', extras:['sholpy','earrings'], mouth:'open'},
  'borikti': {name:'Бөрікті ару', boy:false, bg:'#fde4cf', skin:'#e8b48c', hair:'#2a1712', style:'braids', hat:'borik', hatColor:'#b52a3a', fur:'#c97a3a', outfit:'koilek', cloth:'#fff7ec', cloth2:'#c0303f', extras:['uki','earrings']},
  'kimeshekti': {name:'Кимешекті ана', boy:false, bg:'#efe8dc', skin:'#f0c49e', hair:'#2a1712', style:'none', hat:'kimeshek', outfit:'kamzol', cloth:'#4a2b5e', trim:'#c23b3b', eyes:'happy'},
  'batyr-qyz': {name:'Батыр қыз', boy:false, bg:'#d6e4ec', skin:'#f3cba6', hair:'#2a1712', style:'braid', hat:'dulyga', outfit:'sauyt', cloth:'#5a2a3a', metal:'steel', extras:['uki'], mouth:'grin'},
  'sadaqshy-qyz': {name:'Садақшы қыз', boy:false, bg:'#e3f0dc', skin:'#e8b48c', hair:'#2a1712', style:'ponytail', hat:'band', hatColor:'#2f6a4a', outfit:'leather', cloth:'#86603c', extras:['quiver','earrings']},
  'qusbegi': {name:'Құсбегі қыз', boy:false, bg:'#f3e6d6', skin:'#f0c49e', hair:'#2a1712', style:'bun', hat:'none', outfit:'kebenek', cloth:'#4f6b3b', fur:'#8b5a33', extras:['falcon','earrings']},
  'qyryq-burym': {name:'Қырық бұрым', boy:false, bg:'#f9dfe6', skin:'#f3cba6', hair:'#2a1712', style:'manyBraids', hat:'none', outfit:'koilek', cloth:'#fff3f6', cloth2:'#2f7a5a', extras:['tumar','earrings'], mouth:'open'},
  'alqaly': {name:'Алқалы ару', boy:false, bg:'#efe0f5', skin:'#e8b48c', hair:'#2a1712', style:'long', hat:'circlet', outfit:'dress', cloth:'#6b3a8f', trim:'#f0c862', extras:['alqa','earrings']},
  'hanshaiym': {name:'Ханшайым', boy:false, bg:'#f4ecd8', skin:'#f3cba6', hair:'#2a1712', style:'braids', hat:'tiara', outfit:'shapan', cloth:'#f7f3ea', trim:'#d9a93a', fur:'#f6f1e8', extras:['fur','veil','earrings']},
  'kuishi': {name:'Күйші қыз', boy:false, bg:'#ffe1d0', skin:'#f0c49e', hair:'#2a1712', style:'braid', hat:'takiya', hatColor:'#b8322a', outfit:'dress', cloth:'#e0674a', trim:'#f6d27a', extras:['dombra','earrings'], eyes:'happy', mouth:'open'},
  'tymaqty-qyz': {name:'Тымақты қыз', boy:false, bg:'#e6eef8', skin:'#f3cba6', hair:'#2a1712', style:'braids', hat:'tymaq', hatColor:'#d94f7a', fur:'#f3eee6', outfit:'kebenek', cloth:'#e2789a', extras:['fur'], mouth:'grin'},
  'saq-qyzy': {name:'Сақ қызы', boy:false, bg:'#f6dccb', skin:'#e8b48c', hair:'#2a1712', style:'braids', hat:'saq', hatColor:'#a3262e', outfit:'shapan', cloth:'#c98a2e', trim:'#7a1f1f'},
}

export const AVATAR_IDS = Object.keys(AVATARS)

/** Lighten (t>0) or darken (t<0) a #rrggbb color. */
function tone(hex:string, t:number) {
  const n = parseInt(hex.slice(1), 16)
  const f = (c:number) => Math.round(t > 0 ? c + (255 - c) * t : c * (1 + t))
  return '#' + [n >> 16, (n >> 8) & 255, n & 255].map(c => f(c).toString(16).padStart(2, '0')).join('')
}

const METALS = {
  steel: ['#fbfdff', '#c5ced8', '#7f8a98'],
  gold: ['#fff2bf', '#f0bf4c', '#a8711c'],
  bronze: ['#ffd9a8', '#c98a45', '#7a4a1e'],
}
const BODY = 'M24,200 C24,170 52,151 86,147 L114,147 C148,151 176,170 176,200Z'
const VEST = 'M44,200 C46,178 62,160 85,151 L100,190 L115,151 C138,160 154,178 156,200Z'
const COLLAR = 'M86,146 C92,151 108,151 114,146 L114,153 C108,158 92,158 86,153Z'
const INK = '#2a1a14'

// The ram's horn (қошқар мүйіз), the most common Kazakh ornament.
const HORN = 'M0,5 L0,1 C0,-4 -7,-6 -7,-1 C-7,2 -3,2.5 -3.5,-0.5 M0,1 C0,-4 7,-6 7,-1 C7,2 3,2.5 3.5,-0.5'
function Horn({x, y, s=1, c}:{x:number; y:number; s?:number; c:string}) {
  return <path d={HORN} transform={`translate(${x},${y}) scale(${s})`} fill="none" stroke={c}
    strokeWidth={1.7/s} strokeLinecap="round" strokeLinejoin="round"/>
}

// Owl feathers (үкі), worn on girls' hats and by young men of song.
function Uki({x, y, s=1, r=0}:{x:number; y:number; s?:number; r?:number}) {
  return <g transform={`translate(${x},${y}) rotate(${r}) scale(${s})`}>
    {[-36, -18, 0, 18, 36].map(a => <g key={a} transform={`rotate(${a})`}>
      <path d="M0,0 C-5,-8 -4.5,-20 0,-28 C4.5,-20 5,-8 0,0Z" fill="#fdfcf8" stroke="#d6cfc2" strokeWidth=".8"/>
      <path d="M0,-3 L0,-24" stroke="#d6cfc2" strokeWidth=".6"/>
      <ellipse cy="-21" rx="1.7" ry="3.2" fill="#6b5a48"/>
    </g>)}
    <circle r="3.4" fill="#f0bf4c" stroke="#a8711c" strokeWidth=".8"/>
  </g>
}

/** A fluffy fur band between two curves, bumpy on both edges. */
function furBand(top:number, bottom:number, x0:number, x1:number) {
  const n = 8, w = (x1 - x0) / n
  const sag = (x:number) => 7 * (1 - ((x - 100) / ((x1 - x0) / 2)) ** 2)
  let d = `M${x0},${bottom - 2} C${x0 - 4},${top + 12} ${x0},${top + 2} ${x0 + w / 2},${top + sag(x0 + w / 2)}`
  for (let i = 1; i < n; i++) {
    const x = x0 + w * (i + 0.5)
    d += ` Q${x - w / 2},${top + sag(x - w / 2) - 7} ${x},${top + sag(x)}`
  }
  d += ` C${x1},${top + 2} ${x1 + 4},${top + 12} ${x1},${bottom - 2}`
  for (let i = n - 1; i >= 0; i--) {
    const x = x0 + w * i
    d += ` Q${x + w / 2},${bottom + sag(x + w / 2) + 6} ${x},${bottom + sag(x)}`
  }
  return d + 'Z'
}

function Fur({d, p, texture=true}:{d:string; p:string; texture?:boolean}) {
  return <>
    <path d={d} fill={`url(#${p}fur)`}/>
    {texture && <path d={d} fill={`url(#${p}furTex)`} opacity=".55"/>}
  </>
}

function Braid({x, y, len, c, end, sholpy, thin}:{x:number; y:number; len:number; c:string; end:string; sholpy?:boolean; thin?:boolean}) {
  const step = thin ? 6 : 8, n = Math.round(len / step), rx = thin ? 3.6 : 6.4, ry = thin ? 3.4 : 5.6
  const bottom = y + n * step
  return <g>
    {Array.from({length:n}, (_, i) => {
      const cy = y + i * step + step / 2, cx = x + Math.sin(i / 1.6) * (thin ? .6 : 1.2)
      return <ellipse key={i} cx={cx} cy={cy} rx={rx} ry={ry} transform={`rotate(${i % 2 ? 22 : -22} ${cx} ${cy})`}
        fill={c} stroke={tone(c, -.35)} strokeWidth=".8"/>
    })}
    <rect x={x - rx * .7} y={bottom - 1} width={rx * 1.4} height={thin ? 3 : 4} rx="1.5" fill={end}/>
    <path d={`M${x - rx * .6},${bottom + 3} L${x - rx * .9},${bottom + (thin ? 8 : 11)} L${x + rx * .9},${bottom + (thin ? 8 : 11)} L${x + rx * .6},${bottom + 3}Z`} fill={c}/>
    {sholpy && <g>
      <circle cx={x} cy={bottom + 15} r="4.2" fill="#f0bf4c" stroke="#a8711c" strokeWidth=".8"/>
      <circle cx={x} cy={bottom + 15} r="1.6" fill="#c0283a"/>
      <path d={`M${x - 3},${bottom + 19} L${x - 4},${bottom + 24} M${x + 3},${bottom + 19} L${x + 4},${bottom + 24} M${x},${bottom + 19} L${x},${bottom + 25}`} stroke="#c99a2e" strokeWidth="1.2" strokeLinecap="round"/>
    </g>}
  </g>
}

/** An arrow drawn from its nock (x1,y1) to its point (x2,y2). */
function Arrow({x1, y1, x2, y2, c}:{x1:number; y1:number; x2:number; y2:number; c:string}) {
  const len = Math.hypot(x2 - x1, y2 - y1), dx = (x2 - x1) / len, dy = (y2 - y1) / len
  const hx = x2 - dx * 6, hy = y2 - dy * 6
  return <g stroke={c} strokeLinecap="round" fill={c}>
    <path d={`M${x1},${y1} L${hx},${hy}`} strokeWidth="1.6"/>
    <path d={`M${x2},${y2} L${hx - dy * 3},${hy + dx * 3} L${hx + dy * 3},${hy - dx * 3}Z`} strokeWidth=".6"/>
    <path d={`M${x1 + dx * 5 - dy * 3},${y1 + dy * 5 + dx * 3} L${x1},${y1} L${x1 + dx * 5 + dy * 3},${y1 + dy * 5 - dx * 3}`} fill="none" strokeWidth="1.4"/>
  </g>
}

/** Points on a quadratic curve, for beads and plaques. */
function along(x0:number, y0:number, cx:number, cy:number, x1:number, y1:number, n:number) {
  return Array.from({length:n}, (_, i) => {
    const t = n === 1 ? .5 : i / (n - 1), a = (1 - t) ** 2, b = 2 * (1 - t) * t, c = t * t
    return [a * x0 + b * cx + c * x1, a * y0 + b * cy + c * y1] as const
  })
}

function Pendant({x, y, len}:{x:number; y:number; len:number}) {
  const n = Math.floor(len / 9)
  return <g>
    <path d={`M${x},${y} L${x},${y + n * 9}`} stroke="#c99a2e" strokeWidth="1"/>
    {Array.from({length:n}, (_, i) => i % 2
      ? <circle key={i} cx={x} cy={y + i * 9 + 4.5} r="2.2" fill="#c0283a"/>
      : <rect key={i} x={x - 2.4} y={y + i * 9 + 1} width="4.8" height="7" rx="1.4" fill="#f0bf4c" stroke="#a8711c" strokeWidth=".6"/>)}
    <path d={`M${x - 4},${y + n * 9} L${x + 4},${y + n * 9} L${x},${y + n * 9 + 9}Z`} fill="#f0bf4c" stroke="#a8711c" strokeWidth=".6"/>
  </g>
}

function Art({look:L, p}:{look:Look; p:string}) {
  const u = (n:string) => `url(#${p}${n})`
  const has = (e:Extra) => !!L.extras?.includes(e)
  const trim = L.trim ?? '#e2b552'
  const metal = METALS[L.metal ?? 'steel']
  const hatColor = L.hatColor ?? '#8c2f2a'
  const fur = L.fur ?? '#8b5a33'
  const cloth2 = L.cloth2 ?? tone(L.cloth, -.25)
  const shirt = '#fbf7ee'
  const hairDark = tone(L.hair, -.3)

  // Hair behind the head and body.
  const backHair:ReactNode = {
    long: <path d="M50,92 C46,58 70,44 100,44 C130,44 154,58 150,92 C156,120 160,150 156,180 C150,188 50,188 44,180 C40,150 44,120 50,92Z" fill={u('hair')}/>,
    braids: <path d="M50,98 C46,60 70,44 100,44 C130,44 154,60 150,98 L152,132 C140,140 60,140 48,132Z" fill={u('hair')}/>,
    braid: <path d="M50,98 C46,60 70,44 100,44 C130,44 154,60 150,98 L152,132 C140,140 60,140 48,132Z" fill={u('hair')}/>,
    manyBraids: <path d="M50,96 C46,60 70,44 100,44 C130,44 154,60 150,96 C154,120 156,150 152,172 L48,172 C44,150 46,120 50,96Z" fill={u('hair')}/>,
    ponytail: <g>
      <path d="M126,56 C160,56 172,96 166,136 C162,160 152,174 142,180 C150,150 152,110 134,82Z" fill={u('hair')}/>
      <path d="M140,92 C150,110 152,140 146,168" stroke={hairDark} strokeWidth="1.2" fill="none" opacity=".6"/>
      <rect x="128" y="60" width="14" height="7" rx="3" transform="rotate(35 135 63)" fill={L.hatColor ?? '#c0283a'}/>
    </g>,
    bun: <g>
      <circle cx="100" cy="40" r="17" fill={u('hair')}/>
      <path d="M86,34 C92,28 108,28 114,34 M85,42 C92,48 108,48 115,42" stroke={hairDark} strokeWidth="1.2" fill="none" opacity=".6"/>
      <path d="M78,30 L122,50" stroke={u('gold')} strokeWidth="2.6" strokeLinecap="round"/>
      <circle cx="78" cy="30" r="3.4" fill="#c0283a" stroke="#f0bf4c" strokeWidth="1.2"/>
      <circle cx="122" cy="50" r="2.4" fill="#f0bf4c"/>
    </g>,
    short: null, side: null, part: null, aidar: null, none: null,
  }[L.style]

  // Hair over the forehead.
  const cap:string|null = {
    short: 'M50,102 C44,64 66,44 100,44 C134,44 156,64 150,102 C148,92 146,84 141,80 L137,87 L132,76 L124,83 L118,72 L110,80 L102,70 L94,80 L86,72 L80,82 L72,76 L66,86 L60,80 C55,86 52,94 50,102Z',
    side: 'M50,104 C44,62 68,44 102,44 C136,44 156,66 150,104 C147,90 142,80 134,72 C120,84 94,88 70,72 C60,82 53,92 50,104Z',
    part: 'M50,108 C44,64 68,44 100,44 C132,44 156,64 150,108 C148,88 138,72 122,66 C112,62 104,60 100,57 C96,60 88,62 78,66 C62,72 52,88 50,108Z',
    braids: 'M50,108 C44,64 68,44 100,44 C132,44 156,64 150,108 C148,88 138,72 122,66 C112,62 104,60 100,57 C96,60 88,62 78,66 C62,72 52,88 50,108Z',
    manyBraids: 'M50,108 C44,64 68,44 100,44 C132,44 156,64 150,108 C148,88 138,72 122,66 C112,62 104,60 100,57 C96,60 88,62 78,66 C62,72 52,88 50,108Z',
    long: 'M50,108 C44,64 68,44 100,44 C132,44 156,64 150,108 C148,88 138,72 122,66 C112,62 104,60 100,57 C96,60 88,62 78,66 C62,72 52,88 50,108Z',
    bun: 'M50,104 C44,64 68,46 100,46 C132,46 156,64 150,104 C148,88 138,74 122,68 C112,64 104,62 100,60 C96,62 88,64 78,68 C62,74 52,88 50,104Z',
    braid: 'M50,104 C44,62 68,44 102,44 C136,44 156,66 150,104 C147,90 142,80 134,72 C120,84 94,88 70,72 C60,82 53,92 50,104Z',
    ponytail: 'M50,104 C44,62 68,44 102,44 C136,44 156,66 150,104 C147,90 142,80 134,72 C120,84 94,88 70,72 C60,82 53,92 50,104Z',
    aidar: null, none: null,
  }[L.style]

  const ears = <g>
    {[53, 147].map(x => <g key={x}>
      <ellipse cx={x} cy="106" rx="8" ry="10" fill={L.skin}/>
      <ellipse cx={x + (x < 100 ? 1.5 : -1.5)} cy="106" rx="4" ry="6" fill={tone(L.skin, -.16)}/>
    </g>)}
  </g>

  const lashes = !L.boy
  const eyes = L.eyes === 'happy'
    ? <g stroke={INK} strokeWidth="3.2" strokeLinecap="round" fill="none">
        <path d="M75,106 Q82,97 89,106"/><path d="M111,106 Q118,97 125,106"/>
        {lashes && <path d="M75.5,105 L71.5,102.5 M124.5,105 L128.5,102.5" strokeWidth="1.8"/>}
      </g>
    : <g>
        {[82, 118].map(x => <g key={x}>
          <ellipse cx={x} cy="104" rx="6.8" ry="8.4" fill={INK}/>
          <ellipse cx={x} cy="106.5" rx="4.6" ry="4.8" fill="#6b4532" opacity=".6"/>
          <circle cx={x + 2.4} cy="100.6" r="2.8" fill="#fff"/>
          <circle cx={x - 2.3} cy="108.2" r="1.3" fill="#fff" opacity=".85"/>
        </g>)}
        {lashes && <path d="M75.6,100 L71.4,97 M124.4,100 L128.6,97" stroke={INK} strokeWidth="1.8" strokeLinecap="round"/>}
      </g>
  const mouth = {
    smile: <path d="M93,121 Q100,128 107,121" stroke="#8a3d2c" strokeWidth="2.4" fill="none" strokeLinecap="round"/>,
    open: <g><path d="M92.5,120 Q100,132 107.5,120Z" fill="#8a3d2c" stroke="#8a3d2c" strokeWidth="1.6" strokeLinejoin="round"/>
      <ellipse cx="100" cy="126" rx="3.6" ry="2" fill="#f08a8a"/></g>,
    grin: <path d="M91,121 Q95.5,126 100,121.5 Q104.5,126 109,121" stroke="#8a3d2c" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round"/>,
  }[L.mouth ?? 'smile']
  const face = <g>
    {eyes}
    <path d={L.boy ? 'M73.5,90 Q82,85 90.5,88.5' : 'M75,90 Q82,86.5 89,89'} stroke={L.hair} strokeWidth={L.boy ? 2.9 : 2} fill="none" strokeLinecap="round"/>
    <path d={L.boy ? 'M126.5,90 Q118,85 109.5,88.5' : 'M125,90 Q118,86.5 111,89'} stroke={L.hair} strokeWidth={L.boy ? 2.9 : 2} fill="none" strokeLinecap="round"/>
    <ellipse cx="69" cy="117" rx="7.5" ry="4.4" fill="#ff7f7f" opacity=".36"/>
    <ellipse cx="131" cy="117" rx="7.5" ry="4.4" fill="#ff7f7f" opacity=".36"/>
    <path d="M98,114 Q100,116 102,114" stroke={tone(L.skin, -.32)} strokeWidth="1.6" fill="none" strokeLinecap="round"/>
    {mouth}
  </g>

  // Headwear: what goes behind the head, and what goes over it.
  let hatBack:ReactNode = null, hat:ReactNode = null
  switch (L.hat) {
    case 'altyn': {
      // The Golden Man's headdress (Есік қорғаны): a tall red felt cap with gold arrows,
      // a pair of gold winged horses over a diadem, and a hood that falls to the shoulders.
      const hood = 'M50,70 C42,98 38,134 42,166 C52,170 62,168 70,162 C62,146 58,128 58,110 C58,92 66,80 78,76 L122,76 C134,80 142,92 142,110 C142,128 138,146 130,162 C138,168 148,170 158,166 C162,134 158,98 150,70Z'
      const edge = 'M70,162 C62,146 58,128 58,110 C58,92 66,80 78,76 L122,76 C134,80 142,92 142,110 C142,128 138,146 130,162'
      const horse = <g fill={u('gold')} stroke="#a8711c" strokeWidth=".6" strokeLinejoin="round">
        <path d="M79,62 L78.5,67 M83,62.5 L83.5,67.5 M89,62 L88.5,67 M92.5,61 L93.5,66" stroke="#c99a2e" strokeWidth="1.3" strokeLinecap="round" fill="none"/>
        <path d="M77,61 C76,56 81,54.5 87,55 C90,55.3 92,54 93,51 C93.5,48 95,46 97.5,45.5 C98.5,45.3 99.5,46 99,47 L97.5,48.6 C96.5,51 96,54.5 94.5,57.5 C93,60.5 89.5,62.5 84,62.5 C80,62.5 77.5,62 77,61Z"/>
        <path d="M95.5,45.8 L96.5,42.6 L97.6,45.5Z"/>
        <path d="M83,56 C79,51 76,47 72,45.5 C75.5,45 78,46 80,47.4 C79,45.6 78.4,44 78.6,42.5 C81,44.4 83,47 84.6,49.6 C84.6,48 85,46.6 85.8,45.6 C87,48.6 87.6,52 87,55.4Z"/>
        <path d="M76.8,59.5 C74,59 72.6,61 73,63.5 C74.5,62 75.6,61.3 77.2,61.6Z"/>
        <circle cx="96.6" cy="47.1" r=".7" fill={INK} stroke="none"/>
      </g>
      hatBack = <path d="M50,70 C40,100 40,140 46,168 L154,168 C160,140 160,100 150,70Z" fill={tone(hatColor, -.35)}/>
      hat = <g>
        <path d="M50,74 C46,50 72,38 100,38 C128,38 154,50 150,74Z" fill={u('hat')}/>
        <path d={hood} fill={u('hat')}/>
        <path d={edge} stroke={u('gold')} strokeWidth="3.6" fill="none" strokeLinejoin="round"/>
        <path d={edge} stroke="#a8711c" strokeWidth="3.6" strokeDasharray=".7 3.3" fill="none"/>
        <path d="M42,166 C52,170 62,168 70,162 M130,162 C138,168 148,170 158,166" stroke={u('gold')} strokeWidth="2.6" fill="none" strokeLinecap="round"/>
        {[[48, 104], [46, 128], [152, 104], [154, 128]].map(([x, y]) => <g key={x + '' + y}>
          <path d={`M${x - 4},${y + 3} L${x},${y - 4} L${x + 4},${y + 3}Z`} fill={u('gold')}/>
          <path d={`M${x},${y - 1} L${x},${y + 3}`} stroke="#a8711c" strokeWidth=".8"/></g>)}
        <path d="M66,70 C72,48 86,18 94,-4 L106,-4 C114,18 128,48 134,70 Q100,80 66,70Z" fill={u('hat')}/>
        <path d="M74,58 C80,40 89,16 96,-4" stroke="#fff" strokeOpacity=".16" strokeWidth="3" fill="none" strokeLinecap="round"/>
        {[[72, 60], [128, 60]].map(([x, y]) => <g key={x}>
          <path d={`M${x - 5},${y + 4} L${x},${y - 5} L${x + 5},${y + 4}Z`} fill={u('gold')} stroke="#a8711c" strokeWidth=".5"/>
          <path d={`M${x},${y - 2} L${x},${y + 4} M${x - 2},${y + 1} L${x},${y - 1} L${x + 2},${y + 1}`} stroke="#8a5a14" strokeWidth=".7" fill="none"/></g>)}
        {[[84, 81, 14], [92, 90, 6], [100, 100, 1], [108, 110, 6], [116, 119, 14]].map(([b, t, y]) => <g key={b}>
          <path d={`M${b},60 L${t},${y + 9}`} stroke={u('gold')} strokeWidth="2" strokeLinecap="round"/>
          <path d={`M${t},${y} C${t - 3.2},${y + 4} ${t - 3},${y + 8} ${t},${y + 11} C${t + 3},${y + 8} ${t + 3.2},${y + 4} ${t},${y}Z`} fill={u('gold')} stroke="#a8711c" strokeWidth=".6"/>
          <path d={`M${t},${y + 2.5} L${t},${y + 9}`} stroke="#a8711c" strokeWidth=".6"/>
          {[0, 1, 2].map(k => { const f = .3 + k * .18, x = b + (t - b) * f, yy = 60 + (y + 9 - 60) * f
            return <path key={k} d={`M${x - 1.8},${yy} L${x + 1.8},${yy}`} stroke="#a8711c" strokeWidth=".7"/> })}
        </g>)}
        {horse}
        <g transform="translate(200,0) scale(-1,1)">{horse}</g>
        <path d="M59,68 Q100,78 141,68 L141,76 Q100,86 59,76Z" fill={u('gold')}/>
        {along(61, 69.5, 100, 79.5, 139, 69.5, 15).map(([x, y]) => <circle key={'t' + x} cx={x} cy={y} r="1" fill="#fff4cc"/>)}
        {along(61, 75, 100, 85, 139, 75, 11).map(([x, y]) => <path key={'z' + x} d={`M${x - 2},${y} L${x},${y - 3} L${x + 2},${y}`} stroke="#a8711c" strokeWidth=".8" fill="none"/>)}
      </g>
    } break
    case 'altynAru': hat = <g>
      <path d="M62,72 C68,46 88,12 100,-2 C112,12 132,46 138,72 Q100,82 62,72Z" fill={u('hat')}/>
      <path d="M100,8 L100,72" stroke={u('gold')} strokeWidth="2.2"/>
      <Horn x={100} y={58} s={1.2} c="#d9a93a"/><Horn x={100} y={42} s={1} c="#d9a93a"/><Horn x={100} y={28} s={.8} c="#d9a93a"/>
      <path d="M78,40 c3,-4 8,-4 10,0 c-3,-1 -6,0 -10,0Z M112,40 c2,-4 7,-4 10,0 c-4,0 -7,-1 -10,0Z" fill="#d9a93a"/>
      <circle cx="100" cy="2" r="3" fill={u('gold')}/>
      <path d="M54,70 Q100,80 146,70 L146,80 Q100,90 54,80Z" fill={u('gold')}/>
      {along(58, 75, 100, 85, 142, 75, 9).map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.8" fill="#fff8e1"/>)}
      <Pendant x={56} y={78} len={46}/><Pendant x={144} y={78} len={46}/>
    </g>; break
    case 'saq': hat = <g>
      <path fillRule="evenodd" fill={u('hat')} d="M40,152 C34,112 40,74 60,54 C72,42 84,30 92,14 C96,6 104,1 113,3 C106,12 106,24 112,34 C120,40 134,46 146,58 C164,76 168,112 160,152 C140,164 60,164 40,152Z M56,106 a44,42 0 1,0 88,0 a44,42 0 1,0 -88,0Z"/>
      <ellipse cx="100" cy="106" rx="44" ry="42" fill="none" stroke={u('gold')} strokeWidth="3.6"/>
      <path d="M92,16 C100,22 106,30 112,34" stroke={tone(hatColor, -.3)} strokeWidth="1.4" fill="none"/>
      {[[70, 52], [100, 46], [130, 52], [45, 134], [155, 134]].map(([x, y]) => <g key={x + '' + y}>
        <circle cx={x} cy={y} r="3.6" fill={u('gold')}/><circle cx={x} cy={y} r="1.3" fill={tone(hatColor, -.3)}/></g>)}
          </g>; break
    case 'dulyga':
      hatBack = <g>
        <path d="M46,82 C42,110 40,140 44,160 C70,170 130,170 156,160 C160,140 158,110 154,82Z" fill={metal[1]}/>
        <path d="M46,82 C42,110 40,140 44,160 C70,170 130,170 156,160 C160,140 158,110 154,82Z" fill={u('chain')}/>
      </g>
      hat = <g>
        <path d="M52,74 C48,46 72,28 100,26 C128,28 152,46 148,74 Q100,84 52,74Z" fill={u('metal')}/>
        <path d="M68,50 Q80,38 96,34" stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none" opacity=".6"/>
        <path d="M100,27 L100,76" stroke={u('gold')} strokeWidth="3"/>
        <path d="M50,70 Q100,80 150,70 L150,79 Q100,89 50,79Z" fill={u('gold')}/>
        {along(58, 75, 100, 85, 142, 75, 7).map(([x, y], i) => <circle key={x} cx={x} cy={y} r={i === 3 ? 3.4 : 1.8} fill={i === 3 ? '#c0283a' : '#fff6d6'}/>)}
        <path d="M96,28 L100,6 L104,28Z" fill={u('gold')}/>
        {has('uki') ? <Uki x={100} y={10} s={.75}/>
          : <g><path d="M100,8 C118,4 136,18 140,44 C130,32 118,26 103,22Z" fill="#c0392b"/>
              <path d="M104,12 C118,12 130,22 134,36 M103,17 C114,18 124,26 128,36" stroke="#8e2219" strokeWidth="1" fill="none"/></g>}
      </g>; break
    case 'crown': hat = <g>
      <path d="M58,66 C54,32 82,16 100,14 C118,16 146,32 142,66Z" fill={u('hat')}/>
      <path d="M100,15 L100,64 M100,15 C84,26 74,44 72,66 M100,15 C116,26 126,44 128,66" stroke={u('gold')} strokeWidth="2.4" fill="none"/>
      {[[100, 30], [100, 46], [80, 40], [120, 40]].map(([x, y]) => <circle key={x + '' + y} cx={x} cy={y} r="2.2" fill="#fff6d6"/>)}
      <circle cx="100" cy="52" r="5" fill="#c0283a" stroke={u('gold')} strokeWidth="2"/>
      <circle cx="100" cy="12" r="5" fill={u('gold')}/>
      <path d="M98,9 L100,-1 L102,9Z" fill={u('gold')}/>
      <Fur d={furBand(62, 84, 46, 154)} p={p}/>
    </g>; break
    case 'borik': hat = <g>
      <path d="M56,68 C54,40 80,26 100,24 C120,26 146,40 144,68Z" fill={u('hat')}/>
      <path d="M100,26 L100,64" stroke={u('gold')} strokeWidth="1.4" strokeDasharray="2 2.5"/>
      <Horn x={100} y={46} s={1.2} c="#f0bf4c"/>
      <Horn x={76} y={54} s={.8} c="#f0bf4c"/><Horn x={124} y={54} s={.8} c="#f0bf4c"/>
      <circle cx="100" cy="25" r="3.4" fill={u('gold')}/>
      {has('uki') && <Uki x={114} y={36} s={.8} r={18}/>}
      <Fur d={furBand(62, 84, 46, 154)} p={p}/>
    </g>; break
    case 'qalpaq': hat = <g>
      <path d="M60,74 C58,44 78,22 100,22 C122,22 142,44 140,74Z" fill={u('felt')}/>
      <path d="M72,40 Q100,30 128,40" stroke="#26201c" strokeWidth="1.4" fill="none"/>
      <Horn x={100} y={52} s={1.4} c="#26201c"/>
      <path d="M46,84 C44,75 51,69 61,69.5 C77,70 91,72.5 100,78 C109,72.5 123,70 139,69.5 C149,69 156,75 154,84 C132,80 114,81.5 100,86 C86,81.5 68,80 46,84Z" fill="#1e1a1a" stroke="#fffaf0" strokeWidth="1.2" strokeLinejoin="round"/>
      <path d="M56,76 C70,74 84,76 94,80 M144,76 C130,74 116,76 106,80" stroke="#8c7a5a" strokeWidth=".9" fill="none"/>
    </g>; break
    case 'tymaq': hat = <g>
      <Fur d="M60,72 C42,78 36,104 40,130 C42,146 50,156 58,152 C64,148 63,138 61,128 C57,108 58,90 66,80Z" p={p}/>
      <Fur d="M140,72 C158,78 164,104 160,130 C158,146 150,156 142,152 C136,148 137,138 139,128 C143,108 142,90 134,80Z" p={p}/>
      <path d="M60,72 C60,46 82,30 100,22 C118,30 140,46 140,72Z" fill={u('hat')}/>
      <path d="M100,24 L100,68 M80,34 L76,68 M120,34 L124,68" stroke={u('gold')} strokeWidth="1.6"/>
      <Horn x={88} y={52} s={.8} c="#f0bf4c"/><Horn x={112} y={52} s={.8} c="#f0bf4c"/>
      <circle cx="100" cy="21" r="4.2" fill={tone(hatColor, -.25)}/>
      <path d="M100,24 L96,34 M100,24 L104,34 M100,24 L100,35" stroke={tone(hatColor, -.25)} strokeWidth="1.6" strokeLinecap="round"/>
      <Fur d={furBand(60, 82, 48, 152)} p={p}/>
    </g>; break
    case 'takiya': case 'ukiTakiya': hat = <g>
      <path d="M58,70 C58,46 78,36 100,36 C122,36 142,46 142,70 Q100,62 58,70Z" fill={u('hat')}/>
      <path d="M58,70 Q100,62 142,70" stroke={u('gold')} strokeWidth="3.4" fill="none"/>
      <path d="M62,58 Q100,48 138,58" stroke={u('gold')} strokeWidth="1.2" strokeDasharray="1.5 2.5" fill="none"/>
      <Horn x={100} y={50} s={1.1} c="#f0bf4c"/>
      <circle cx="80" cy="54" r="1.8" fill="#f0bf4c"/><circle cx="120" cy="54" r="1.8" fill="#f0bf4c"/>
      {L.hat === 'ukiTakiya' ? <>
          {along(64, 68, 100, 60, 136, 68, 9).map(([x, y]) => <g key={x}>
            <path d={`M${x},${y} L${x},${y + 4}`} stroke="#c99a2e" strokeWidth=".8"/>
            <circle cx={x} cy={y + 6} r="2.3" fill="#f0bf4c" stroke="#a8711c" strokeWidth=".6"/></g>)}
          <Uki x={106} y={40} s={.85} r={12}/>
        </>
        : <circle cx="100" cy="36" r="2.6" fill={u('gold')}/>}
    </g>; break
    case 'band': hat = <g>
      <path d="M147,72 C158,78 166,92 162,110 L156,108 C159,95 155,84 146,79Z" fill={tone(hatColor, -.15)}/>
      <path d="M147,74 C154,84 156,98 150,114 L145,111 C150,98 148,88 143,80Z" fill={hatColor}/>
      <path d="M52,68 Q100,80 148,68 L148,77 Q100,89 52,77Z" fill={u('hat')}/>
      {along(60, 73, 100, 84, 140, 73, 9).map(([x, y], i) => i !== 4 && <circle key={x} cx={x} cy={y} r="1.5" fill="#f0bf4c"/>)}
      <circle cx="100" cy="78.5" r="5.6" fill={u('gold')}/><circle cx="100" cy="78.5" r="2.4" fill="#c0283a"/>
    </g>; break
    case 'gun': hat = <g>
      <path d="M56,78 C62,52 86,22 100,10 C114,22 138,52 144,78 Q100,88 56,78Z" fill={u('metal')}/>
      <path d="M100,11 L100,76 M100,11 C88,30 76,52 72,76 M100,11 C112,30 124,52 128,76" stroke={u('gold')} strokeWidth="2.8" fill="none"/>
      {[[100, 30], [100, 50], [82, 50], [118, 50], [76, 66], [124, 66]].map(([x, y]) => <circle key={x + '' + y} cx={x} cy={y} r="1.4" fill="#7a4a1e"/>)}
      <path d="M78,46 Q86,34 94,26" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" fill="none" opacity=".5"/>
      <circle cx="100" cy="9" r="3.6" fill={u('gold')}/>
      <Fur d={furBand(68, 90, 46, 154)} p={p}/>
    </g>; break
    case 'shishak': hat = <g>
      <path d="M50,84 C46,100 48,118 56,128 C63,122 63,102 61,86Z" fill={u('metal')} stroke={metal[2]} strokeWidth="1"/>
      <path d="M150,84 C154,100 152,118 144,128 C137,122 137,102 139,86Z" fill={u('metal')} stroke={metal[2]} strokeWidth="1"/>
      <circle cx="56" cy="104" r="1.8" fill={u('gold')}/><circle cx="144" cy="104" r="1.8" fill={u('gold')}/>
      <path d="M54,76 C52,50 74,36 100,34 C126,36 148,50 146,76 Q100,86 54,76Z" fill={u('metal')}/>
      <path d="M70,52 Q82,42 96,39" stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none" opacity=".6"/>
      <path d="M52,72 Q100,82 148,72 L148,81 Q100,91 52,81Z" fill={u('gold')}/>
      {along(60, 77, 100, 87, 140, 77, 9).map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.5" fill="#7a4a1e"/>)}
      <path d="M97,36 L100,12 L103,36Z" fill={u('metal')}/>
      <path d="M100,16 C108,18 116,26 118,40 M100,16 C106,22 110,32 109,46" stroke="#c0392b" strokeWidth="3.2" fill="none" strokeLinecap="round"/>
      <circle cx="100" cy="16" r="2.6" fill={u('gold')}/>
    </g>; break
    case 'saukele': hat = <g>
      <path d="M64,68 C72,46 88,16 95,-2 L105,-2 C112,16 128,46 136,68 Q100,78 64,68Z" fill={u('hat')}/>
      <path d="M100,0 L100,72 M96,4 C88,26 80,48 76,70 M104,4 C112,26 120,48 124,70" stroke={u('gold')} strokeWidth="2.6" fill="none"/>
      {[[100, 16], [100, 34], [100, 52], [86, 40], [114, 40], [80, 58], [120, 58]].map(([x, y], i) =>
        <circle key={i} cx={x} cy={y} r={i < 3 ? 3 : 2} fill={i < 3 ? (i === 1 ? '#2e8b57' : '#fff6e6') : '#fff6e6'} stroke="#c99a2e" strokeWidth=".8"/>)}
      <path d="M93,0 L100,-6 L107,0Z" fill={u('gold')}/>
      <path d="M54,68 Q100,78 146,68 L146,77 Q100,87 54,77Z" fill={u('gold')}/>
      {along(58, 72.5, 100, 82.5, 142, 72.5, 11).map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.6" fill="#fff8e8"/>)}
      {along(80, 79, 100, 85, 120, 79, 6).map(([x, y]) => <g key={x}>
        <path d={`M${x},${y} L${x},${y + 5}`} stroke="#c99a2e" strokeWidth=".8"/><circle cx={x} cy={y + 6} r="1.4" fill="#fff8e8"/></g>)}
      <Pendant x={55} y={76} len={74}/><Pendant x={145} y={76} len={74}/>
    </g>; break
    case 'kimeshek': hat = <g>
      <path fillRule="evenodd" fill={u('felt')} d="M38,162 C30,110 44,58 100,52 C156,58 170,110 162,162 C150,178 50,178 38,162Z M59,106 a41,41 0 1,0 82,0 a41,41 0 1,0 -82,0Z"/>
      <path d="M64,138 Q100,172 136,138" stroke={trim} strokeWidth="4.6" fill="none"/>
      {along(68, 146, 100, 176, 132, 146, 7).map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.6" fill="#f0bf4c"/>)}
      <Horn x={100} y={164} s={1} c={trim}/>
      <path d="M50,76 C46,42 154,42 150,76 C130,62 70,62 50,76Z" fill={u('felt')} stroke="#e2d9c8" strokeWidth="1"/>
      <path d="M58,62 C80,52 120,52 142,62 M54,70 C80,58 120,58 146,70" stroke="#e2d9c8" strokeWidth="1.4" fill="none"/>
      <path d="M56,74 C78,63 122,63 144,74" stroke={trim} strokeWidth="2.6" fill="none"/>
    </g>; break
    case 'tomyris':
      hatBack = <g>
        <path d="M104,14 C140,10 170,40 168,96 C158,64 138,42 106,34Z" fill="#c62f2f"/>
        <path d="M110,20 C138,20 158,44 162,76 M108,27 C130,30 146,48 152,70" stroke="#8e2219" strokeWidth="1.2" fill="none"/>
      </g>
      hat = <g>
        <path d="M54,72 C56,48 80,22 100,8 C120,22 144,48 146,72 Q100,82 54,72Z" fill={u('gold')}/>
        <path d="M76,46 Q86,32 96,22" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" fill="none" opacity=".55"/>
        <Horn x={100} y={54} s={1.7} c="#8a5a14"/>
        <path d="M50,70 Q100,80 150,70 L150,79 Q100,89 50,79Z" fill="#c8922e"/>
        {along(58, 75, 100, 85, 142, 75, 7).map(([x, y], i) => <circle key={x} cx={x} cy={y} r={i === 3 ? 3.6 : 2.2} fill={i % 2 ? '#2e8b57' : '#c0283a'} stroke="#fff2bf" strokeWidth=".8"/>)}
        <circle cx="100" cy="8" r="3.4" fill={u('gold')}/>
      </g>; break
    case 'circlet': hat = <g>
      {along(52, 72, 100, 90, 148, 72, 17).map(([x, y], i) => <circle key={x} cx={x} cy={y} r={i % 2 ? 2.2 : 2.9} fill={i % 2 ? '#f0bf4c' : '#d9485a'} stroke={i % 2 ? '#a8711c' : '#9e2a3a'} strokeWidth=".6"/>)}
      <path d="M100,81 L100,86" stroke="#c99a2e" strokeWidth="1"/>
      <path d="M96,86 L104,86 L100,93Z" fill={u('gold')}/>
      <Pendant x={55} y={76} len={36}/><Pendant x={145} y={76} len={36}/>
    </g>; break
    case 'tiara': hat = <g>
      <path d="M62,67 L64,50 L74,59 L86,42 L94,57 L100,36 L106,57 L114,42 L126,59 L136,50 L138,67 Q100,77 62,67Z" fill={u('gold')} stroke="#a8711c" strokeWidth=".8"/>
      <path d="M62,67 Q100,77 138,67 L138,73 Q100,83 62,73Z" fill="#d9a93a"/>
      {[[64, 50], [86, 42], [114, 42], [136, 50]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="2.4" fill="#fff8e8"/>)}
      <circle cx="100" cy="36" r="3" fill="#c0283a"/>
      <circle cx="100" cy="63" r="4.6" fill="#c0283a" stroke="#fff2bf" strokeWidth="1"/>
      <circle cx="84" cy="66" r="2" fill="#2e8b57"/><circle cx="116" cy="66" r="2" fill="#2e8b57"/>
    </g>; break
    case 'none': break
  }

  // Clothes.
  let outfit:ReactNode
  switch (L.outfit) {
    case 'shapan': outfit = <g>
      <path d={BODY} fill={u('cloth')}/>
      <path d="M86,147 L100,178 L114,147Z" fill={shirt}/>
      <path d={COLLAR} fill="#fffdf6" stroke="#e2d8c4" strokeWidth=".8"/>
      <path d="M48,168 C56,178 60,190 60,200 M152,168 C144,178 140,190 140,200" stroke={tone(L.cloth, -.28)} strokeWidth="2" fill="none" opacity=".55"/>
      <path d="M116,148 C112,158 106,168 100,177" stroke={trim} strokeWidth="9" fill="none"/>
      <path d="M84,148 C90,166 99,184 108,200" stroke={trim} strokeWidth="9" fill="none"/>
      <path d="M116,148 C112,158 106,168 100,177 M84,148 C90,166 99,184 108,200" stroke={tone(trim, .55)} strokeWidth="1.3" strokeDasharray="1.5 3" fill="none"/>
      <Horn x={64} y={184} s={1.2} c={trim}/><Horn x={136} y={184} s={1.2} c={trim}/>
      {has('ornate') && <>
        <Horn x={44} y={194} s={.9} c={trim}/><Horn x={156} y={194} s={.9} c={trim}/>
        <Horn x={80} y={196} s={.8} c={trim}/><Horn x={130} y={170} s={.7} c={trim}/><Horn x={70} y={168} s={.7} c={trim}/>
      </>}
    </g>; break
    case 'altyn': outfit = <g>
      <path d={BODY} fill={u('cloth')}/>
      <path d={BODY} fill={u('plaques')}/>
      <path d="M86,147 L100,176 L114,147Z" fill={tone(L.cloth, -.2)}/>
      <path d="M84,148 L100,178 L116,148" stroke={u('gold')} strokeWidth="6" fill="none" strokeLinejoin="round"/>
      <path d="M100,178 L100,200" stroke={u('gold')} strokeWidth="5"/>
    </g>; break
    case 'kamzol': outfit = <g>
      <path d={BODY} fill={u('shirt')}/>
      <path d="M50,170 C56,180 58,190 58,200 M150,170 C144,180 142,190 142,200" stroke="#d9cfbd" strokeWidth="1.6" fill="none"/>
      <path d={COLLAR} fill="#fffdf6" stroke="#e2d8c4" strokeWidth=".8"/>
      <path d="M100,153 L100,175" stroke="#e2d8c4" strokeWidth="1"/>
      <path d={VEST} fill={u('cloth')}/>
      <path d="M85,151 L100,190 L115,151" stroke={u('gold')} strokeWidth="3" fill="none" strokeLinejoin="round"/>
      <path d="M44,200 C46,178 62,160 85,151 M156,200 C154,178 138,160 115,151" stroke={u('gold')} strokeWidth="2.4" fill="none"/>
      <circle cx="95" cy="174" r="2.2" fill={u('gold')}/><circle cx="105" cy="174" r="2.2" fill={u('gold')}/>
      <circle cx="100" cy="196" r="2.4" fill={u('gold')}/>
      <Horn x={68} y={182} s={1.15} c={trim}/><Horn x={132} y={182} s={1.15} c={trim}/>
    </g>; break
    case 'koilek': case 'dress': {
      const frill = along(80, 149, 100, 160, 120, 149, 7)
      outfit = <g>
        <path d={BODY} fill={u('cloth')}/>
        <path d="M50,170 C56,180 58,190 58,200 M150,170 C144,180 142,190 142,200" stroke={tone(L.cloth, -.15)} strokeWidth="1.6" fill="none"/>
        {L.outfit === 'koilek' ? <>
            <path d={VEST} fill={u('cloth2')}/>
            <path d="M85,151 L100,190 L115,151" stroke={u('gold')} strokeWidth="2.6" fill="none" strokeLinejoin="round"/>
            <path d="M44,200 C46,178 62,160 85,151 M156,200 C154,178 138,160 115,151" stroke={u('gold')} strokeWidth="2.2" fill="none"/>
            <Horn x={68} y={182} s={1.1} c="#f0bf4c"/><Horn x={132} y={182} s={1.1} c="#f0bf4c"/>
          </>
          : <>
            <path d="M54,172 Q100,194 146,172" stroke={trim} strokeWidth="4" fill="none"/>
            <path d="M58,180 Q100,201 142,180" stroke={trim} strokeWidth="1.4" fill="none" strokeDasharray="2 2.5"/>
            {along(66, 180, 100, 200, 134, 180, 3).map(([x, y]) => <Horn key={x} x={x} y={y - 12} s={.9} c={trim}/>)}
          </>}
        <path d={`M80,147 ${frill.slice(1).map(([x, y], i) => `Q${(x + frill[i][0]) / 2},${y + 8} ${x},${y}`).join(' ')} L120,146 Q100,153 80,147Z`}
          fill={L.outfit === 'koilek' ? tone(L.cloth, .4) : tone(L.cloth, .55)} stroke={tone(L.cloth, -.2)} strokeWidth=".8"/>
      </g>
    } break
    case 'sauyt': outfit = <g>
      <path d={BODY} fill={u('metal')}/>
      <path d={BODY} fill={u('scale')}/>
      <path d={COLLAR} fill={L.cloth}/>
      <path d="M84,149 Q100,160 116,149 L118,156 Q100,169 82,156Z" fill={u('gold')}/>
      <path d="M26,198 C22,172 40,156 64,154 C72,164 74,182 68,198Z" fill={u('metal')} stroke={metal[2]} strokeWidth="1.2"/>
      <path d="M174,198 C178,172 160,156 136,154 C128,164 126,182 132,198Z" fill={u('metal')} stroke={metal[2]} strokeWidth="1.2"/>
      <path d="M30,178 C40,166 54,162 66,164 M28,190 C38,178 54,174 68,176 M170,178 C160,166 146,162 134,164 M172,190 C162,178 146,174 132,176" stroke={metal[2]} strokeWidth="1.2" fill="none"/>
      <path d="M64,154 C72,164 74,182 68,198 M136,154 C128,164 126,182 132,198" stroke={u('gold')} strokeWidth="2.4" fill="none"/>
      <circle cx="100" cy="184" r="11" fill={u('gold')}/>
      <circle cx="100" cy="184" r="7.4" fill={u('metal')}/>
      <Horn x={100} y={183} s={.75} c="#8a5a14"/>
    </g>; break
    case 'kebenek': outfit = <g>
      <path d={BODY} fill={u('cloth')}/>
      <path d="M86,147 L100,172 L114,147Z" fill={tone(L.cloth, -.3)}/>
      <path d="M84,148 C90,166 99,184 108,200" stroke={tone(L.cloth, -.3)} strokeWidth="2.4" fill="none"/>
      <path d="M88,150 C94,168 102,184 110,200" stroke={tone(L.cloth, .35)} strokeWidth="1.2" strokeDasharray="2 2.5" fill="none"/>
      <path d="M48,168 C56,178 60,190 60,200 M152,168 C144,180 140,190 140,200" stroke={tone(L.cloth, -.28)} strokeWidth="2" fill="none" opacity=".6"/>
      <Horn x={130} y={186} s={1.1} c={tone(L.cloth, .45)}/><Horn x={66} y={186} s={1.1} c={tone(L.cloth, .45)}/>
    </g>; break
    case 'leather': outfit = <g>
      <path d={BODY} fill={u('cloth')}/>
      <path d="M90,147 L100,178 L110,147Z" fill="#efe4cf"/>
      <path d="M92,154 L108,160 M108,154 L92,160 M94,163 L106,169 M106,163 L94,169" stroke="#3e2716" strokeWidth="1.3" strokeLinecap="round"/>
      <path d="M50,168 C58,178 62,190 62,200 M150,168 C142,178 138,190 138,200" stroke={tone(L.cloth, .35)} strokeWidth="1.2" strokeDasharray="2 2.5" fill="none"/>
      <path d="M90,147 L100,178 L110,147" stroke={tone(L.cloth, -.35)} strokeWidth="2" fill="none" strokeLinejoin="round"/>
    </g>; break
  }

  const furCollar = has('fur') && <g>
    {Array.from({length:13}, (_, i) => {
      const t = Math.PI * i / 12, x = 100 - 42 * Math.cos(t), y = 152 + 13 * Math.sin(t)
      return <circle key={i} cx={x} cy={y} r="8.6" fill={u('fur')}/>
    })}
    <path d="M58,152 Q100,178 142,152" stroke={tone(fur, -.25)} strokeWidth="1" fill="none" opacity=".5"/>
  </g>

  return <>
    <defs>
      <radialGradient id={p + 'bg'} cx="50%" cy="34%" r="72%"><stop offset="0" stopColor={tone(L.bg, .55)}/><stop offset="1" stopColor={L.bg}/></radialGradient>
      <radialGradient id={p + 'skin'} cx="40%" cy="34%" r="74%"><stop offset="0" stopColor={tone(L.skin, .28)}/><stop offset=".7" stopColor={L.skin}/><stop offset="1" stopColor={tone(L.skin, -.12)}/></radialGradient>
      <linearGradient id={p + 'hair'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={tone(L.hair, .28)}/><stop offset="1" stopColor={L.hair}/></linearGradient>
      <linearGradient id={p + 'hat'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={tone(hatColor, .3)}/><stop offset="1" stopColor={tone(hatColor, -.22)}/></linearGradient>
      <linearGradient id={p + 'felt'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffffff"/><stop offset="1" stopColor="#e6dccb"/></linearGradient>
      <linearGradient id={p + 'cloth'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={tone(L.cloth, .22)}/><stop offset="1" stopColor={tone(L.cloth, -.18)}/></linearGradient>
      <linearGradient id={p + 'cloth2'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={tone(cloth2, .2)}/><stop offset="1" stopColor={tone(cloth2, -.2)}/></linearGradient>
      <linearGradient id={p + 'shirt'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fffdf7"/><stop offset="1" stopColor="#e6decd"/></linearGradient>
      <linearGradient id={p + 'gold'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff2bf"/><stop offset=".45" stopColor="#f0bf4c"/><stop offset="1" stopColor="#a8711c"/></linearGradient>
      <linearGradient id={p + 'metal'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={metal[0]}/><stop offset=".5" stopColor={metal[1]}/><stop offset="1" stopColor={metal[2]}/></linearGradient>
      <radialGradient id={p + 'fur'} cx="40%" cy="30%" r="80%"><stop offset="0" stopColor={tone(fur, .35)}/><stop offset="1" stopColor={tone(fur, -.15)}/></radialGradient>
      <pattern id={p + 'furTex'} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(20)">
        <path d="M1,5 Q2,2 1.5,0 M4,6 Q5,3 4.5,1" stroke={tone(fur, -.35)} strokeWidth=".7" fill="none"/>
      </pattern>
      <pattern id={p + 'scale'} width="10" height="14" patternUnits="userSpaceOnUse">
        <path d="M0,0 Q5,9 10,0 M-5,7 Q0,16 5,7 M5,7 Q10,16 15,7" stroke={metal[2]} strokeWidth="1.1" fill="none"/>
        <path d="M2,1.5 Q5,5.5 8,1.5" stroke="#fff" strokeWidth=".8" fill="none" opacity=".45"/>
      </pattern>
      <pattern id={p + 'chain'} width="5" height="5" patternUnits="userSpaceOnUse">
        <circle cx="2.5" cy="2.5" r="1.7" fill="none" stroke={metal[2]} strokeWidth=".8"/>
      </pattern>
      <pattern id={p + 'plaques'} width="12" height="12" patternUnits="userSpaceOnUse">
        <path d="M6,2 L10,9 L2,9Z" fill="#f0bf4c" stroke="#a8711c" strokeWidth=".5"/>
        <circle cx="0" cy="0" r="1.3" fill="#f0bf4c"/><circle cx="12" cy="12" r="1.3" fill="#f0bf4c"/>
      </pattern>
    </defs>
    <rect width="200" height="200" fill={u('bg')}/>
    <circle cx="100" cy="92" r="80" fill="#fff" opacity=".16"/>
    {has('cloak') && <path d="M14,200 C16,160 40,136 72,134 L128,134 C160,136 184,160 186,200Z" fill={u('cloth2')}/>}
    {has('veil') && <path d="M58,56 C30,90 22,150 26,200 L174,200 C178,150 170,90 142,56Z" fill="#fffaf2" opacity=".85" stroke="#ecdcc0" strokeWidth="1"/>}
    {has('quiver') && <g transform="rotate(22 150 150)">
      <Arrow x1={146} y1={104} x2={144} y2={80} c="#e9e2d2"/>
      <Arrow x1={152} y1={104} x2={153} y2={78} c="#e9e2d2"/>
      <path d="M142,82 l-4,-6 l8,0Z M150,80 l-3,-7 l8,1Z" fill="#c0392b"/>
      <rect x="138" y="98" width="22" height="112" rx="7" fill="#7a4a24"/>
      <rect x="138" y="104" width="22" height="5" fill={u('gold')}/>
      <Horn x={149} y={128} s={.8} c="#f0bf4c"/>
    </g>}
    {has('bow') && <g>
      <path d="M44,86 C18,120 18,170 50,206" stroke="#7a4a24" strokeWidth="5" fill="none" strokeLinecap="round"/>
      <path d="M44,86 C40,82 40,78 44,76" stroke="#7a4a24" strokeWidth="4" fill="none" strokeLinecap="round"/>
      <path d="M44,86 L50,206" stroke="#efe6d2" strokeWidth="1.1"/>
      <path d="M26,140 L32,150" stroke="#f0bf4c" strokeWidth="5"/>
    </g>}
    {has('spear') && <g>
      <path d="M158,200 L158,26" stroke="#7a4a24" strokeWidth="4.6" strokeLinecap="round"/>
      <path d="M158,4 C165,14 165,22 158,30 C151,22 151,14 158,4Z" fill={METALS.steel[1]} stroke={METALS.steel[2]} strokeWidth="1"/>
      <path d="M158,32 C152,40 150,50 152,60 M158,32 C164,40 166,50 164,60 M158,32 L158,62" stroke="#c0392b" strokeWidth="3" fill="none" strokeLinecap="round"/>
      <rect x="153.5" y="29" width="9" height="4" rx="1.5" fill={u('gold')}/>
    </g>}
    {has('dombra') && <g>
      <path d="M28,206 L60,98" stroke="#8a5a2b" strokeWidth="9" strokeLinecap="round"/>
      <path d="M28,206 L60,98" stroke="#b07a42" strokeWidth="5" strokeLinecap="round"/>
      {[120, 136, 152].map(y => { const x = 28 + (206 - y) / 108 * 32; return <path key={y} d={`M${x - 4.5},${y - 1.3} L${x + 4.5},${y + 1.3}`} stroke="#5a3a1a" strokeWidth="1"/> })}
      <path d="M29.5,206 L61,98 M26.5,205 L58,97.5" stroke="#f5ecd8" strokeWidth=".6"/>
      <g transform="translate(62,92) rotate(16)">
        <rect x="-5" y="-14" width="10" height="18" rx="3" fill="#7a4a24"/>
        <circle cx="-7.5" cy="-8" r="2.6" fill="#5a3a1a"/><circle cx="7.5" cy="-4" r="2.6" fill="#5a3a1a"/>
      </g>
    </g>}
    {backHair}
    {L.style === 'manyBraids' && [46, 53, 147, 154].map(x => <Braid key={'b' + x} x={x} y={120} len={60} c={L.hair} end={cloth2} thin/>)}
    {ears}
    {hatBack}
    <path d="M87,124 L113,124 L114,151 C107,156 93,156 86,151Z" fill={tone(L.skin, -.08)}/>
    <ellipse cx="100" cy="134" rx="16" ry="6" fill={tone(L.skin, -.28)} opacity=".45"/>
    {outfit}
    {has('cloak') && <g>
      <path d="M28,200 C30,178 46,162 66,157 L72,200Z" fill={u('cloth2')}/>
      <path d="M172,200 C170,178 154,162 134,157 L128,200Z" fill={u('cloth2')}/>
      <circle cx="68" cy="158" r="5.4" fill={u('gold')}/><circle cx="132" cy="158" r="5.4" fill={u('gold')}/>
    </g>}
    {furCollar}
    {has('torc') && <g>
      <path d="M78,150 C84,167 116,167 122,150" stroke={u('gold')} strokeWidth="6" fill="none" strokeLinecap="round"/>
      <circle cx="78" cy="150" r="4.6" fill={u('gold')}/><circle cx="122" cy="150" r="4.6" fill={u('gold')}/>
      <circle cx="77" cy="149" r="1" fill={INK}/><circle cx="123" cy="149" r="1" fill={INK}/>
    </g>}
    {has('tumar') && <g>
      <path d="M86,150 Q100,170 114,150" stroke="#5a3a22" strokeWidth="1.2" fill="none"/>
      <path d="M92,165 L108,165 L100,179Z" fill={u('gold')} stroke="#a8711c" strokeWidth=".8"/>
      <circle cx="100" cy="169" r="2" fill="#c0283a"/>
    </g>}
    {has('alqa') && <g>
      <path d="M80,150 Q100,176 120,150" stroke="#c99a2e" strokeWidth="1.4" fill="none"/>
      {along(82, 153, 100, 175, 118, 153, 7).map(([x, y], i) => <g key={x}>
        <path d={`M${x},${y} L${x},${y + 6}`} stroke="#c99a2e" strokeWidth=".8"/>
        <path d={`M${x - 2},${y + 6} L${x + 2},${y + 6} L${x},${y + 10}Z`} fill="#f0bf4c"/>
        <circle cx={x} cy={y} r={i === 3 ? 4.4 : 3} fill={u('gold')}/>
        <circle cx={x} cy={y} r={i === 3 ? 2 : 1.2} fill={i % 2 ? '#2e8b57' : '#c0283a'}/>
      </g>)}
    </g>}
    <ellipse cx="100" cy="96" rx="48" ry="45" fill={u('skin')}/>
    <ellipse cx="84" cy="74" rx="16" ry="9" fill="#fff" opacity=".22"/>
    {face}
    {L.style === 'aidar' && <g>
      <path d="M53,92 C50,62 72,51 100,51 C128,51 150,62 147,92 C140,74 122,64 100,64 C78,64 60,74 53,92Z" fill={L.hair} opacity=".42"/>
      <path d="M92,60 C82,44 92,24 114,24 C122,24 128,28 130,34 C122,30 112,32 108,40 C106,46 110,52 116,56 C106,54 98,56 100,64Z" fill={u('hair')}/>
      <path d="M100,52 C98,42 104,34 114,32" stroke="#fff" strokeOpacity=".25" strokeWidth="2" fill="none" strokeLinecap="round"/>
    </g>}
    {cap && <path d={cap} fill={u('hair')}/>}
    {cap && L.hat === 'none' && <path d="M70,58 Q84,50 98,50" stroke="#fff" strokeOpacity=".28" strokeWidth="3" fill="none" strokeLinecap="round"/>}
    {L.style === 'braids' && [58, 142].map(x => <Braid key={x} x={x} y={116} len={64} c={L.hair} end={L.cloth2 ?? '#c0283a'} sholpy={has('sholpy')}/>)}
    {L.style === 'braid' && <Braid x={140} y={116} len={70} c={L.hair} end={L.hatColor ?? '#c0283a'}/>}
    {L.style === 'manyBraids' && [61, 139].map(x => <Braid key={x} x={x} y={116} len={54} c={L.hair} end={cloth2} thin/>)}
    {hat}
    {has('earrings') && [52, 148].map(x => <g key={x}>
      <circle cx={x} cy="117" r="2" fill={u('gold')}/>
      <path d={`M${x - 3.4},${120} L${x + 3.4},${120} L${x},${129}Z`} fill={u('gold')}/>
      <circle cx={x} cy="122.5" r="1.5" fill="#c0283a"/>
    </g>)}
    {has('eagle') && <g transform="translate(50,150)">
      <ellipse cx="0" cy="0" rx="17" ry="21" fill="#6b4226"/>
      <ellipse cx="-4" cy="5" rx="9.5" ry="13" fill="#ead6b4"/>
      <path d="M-9,0 l4,3 l4,-3 M-9,8 l4,3 l4,-3" stroke="#a8825a" strokeWidth="1.2" fill="none"/>
      <path d="M-2,-10 C12,-8 18,8 12,24 C4,20 -2,8 -2,-10Z" fill="#4e2f1a"/>
      <circle cx="-2" cy="-23" r="11.5" fill="#6b4226"/>
      <path d="M-14,-25 C-14,-38 10,-38 10,-25 C10,-19 -14,-19 -14,-25Z" fill="#9b2c2c"/>
      <path d="M-14,-25 C-6,-22 2,-22 10,-25" stroke="#f0bf4c" strokeWidth="1.4" fill="none"/>
      <path d="M-2,-35 C-4,-42 0,-46 3,-44 C1,-41 1,-38 -2,-35Z" fill="#f4efe6"/>
      <path d="M-12,-21 C-19,-20 -20,-14 -15,-12 C-15,-15 -13,-17 -9,-17Z" fill="#f2b632"/>
      <path d="M-6,20 L-8,24 M2,20 L1,25" stroke="#f2b632" strokeWidth="2.4" strokeLinecap="round"/>
    </g>}
    {has('falcon') && <g transform="translate(150,152)">
      <ellipse cx="0" cy="0" rx="13" ry="17" fill="#8a7d70"/>
      <ellipse cx="3" cy="4" rx="7.5" ry="10.5" fill="#f2ebe0"/>
      <path d="M0,-2 l3,2 l3,-2 M0,5 l3,2 l3,-2" stroke="#a89a8a" strokeWidth="1" fill="none"/>
      <path d="M-1,-8 C-12,-6 -15,8 -10,20 C-4,16 0,6 -1,-8Z" fill="#6f6357"/>
      <circle cx="2" cy="-18" r="9.5" fill="#8a7d70"/>
      <path d="M-2,-26 C2,-29 8,-26 10,-21 C6,-23 2,-23 -2,-26Z" fill="#5f544a"/>
      <circle cx="5" cy="-19" r="3.4" fill="#f6d36b"/><circle cx="5.4" cy="-19" r="2.2" fill={INK}/><circle cx="6.2" cy="-20" r=".8" fill="#fff"/>
      <path d="M10,-16 C15,-15 15,-10 12,-9 C12,-12 11,-13 9,-13Z" fill="#f2b632"/>
      <path d="M-3,16 L-4,20 M4,16 L5,21" stroke="#f2b632" strokeWidth="2" strokeLinecap="round"/>
    </g>}
  </>
}

/** A lesson avatar by id. Nothing is drawn for an unknown id. */
export function Avatar({id, className}:{id:string|null|undefined; className?:string}) {
  const raw = useId()
  const look = id ? AVATARS[id] : undefined
  if (!look) return null
  const p = 'av' + raw.replace(/[^a-zA-Z0-9]/g, '')
  return <svg viewBox="0 0 200 200" className={className} role="img" aria-label={look.name}>
    <Art look={look} p={p}/>
  </svg>
}
