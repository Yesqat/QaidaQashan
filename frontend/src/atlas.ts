import L from 'leaflet'

// Natural Earth 1:50m, simplified. Labels refer to present-day places.
const colors: Record<string,L.PathOptions> = {
  land:{color:'#cec7b7', fillColor:'#e6e2d6',weight:.8},
  kaz:{color:'#a78b57', fillColor:'#faf3dc',weight:1.6},
  river:{color:'#95c0c5',weight:1},
  lake:{color:'#87b8bf', fillColor:'#b2d5d6',weight:.8},
}
type Label = [string,number,number,number?,('water'|'neighbor')?]
const labels: Label[] = [
  ['Астана',51.17,71.43],['Алматы',43.24,76.95],['Атырау',47.1,51.92],
  ['Шымкент',42.32,69.59],['Ақтөбе',50.29,57.17],['Семей',50.41,80.23],
  ['Қостанай',53.21,63.63],['Ақтау',43.65,51.17],['Қызылорда',44.85,65.51],
  ['Петропавл',54.87,69.14],['Қарағанды',49.81,73.1],['Тараз',42.9,71.37],
  ['Өскемен',49.96,82.61],['Орал',51.22,51.37],['Павлодар',52.29,76.95],
  ['Жезқазған',47.8,67.71],['Талдықорған',45.02,78.37],['Көкшетау',53.29,69.39],
  ['Түркістан',43.3,68.27,4.5],['Байқоңыр',45.63,63.31,5],['Ақсу',52.04,76.93,6],
  ['Каспий',42,50,3,'water'],['Балқаш',46.31,76.17,4,'water'],['Арал',45.25,59.2,4,'water'],
  ['Зайсан',48.06,82.48,6,'water'],['Алакөл',46.17,81.6,6,'water'],
  ['Ресей',55.35,61,3,'neighbor'],['Қытай',42.3,84,3,'neighbor'],
  ['Өзбекстан',40.96,63.8,3,'neighbor'],['Қырғызстан',40.82,75,3,'neighbor'],
  ['Түрікменстан',39.1,58.4,3,'neighbor'],
  ['Арқалық',50.24,66.91,5],['Аягөз',47.96,80.43,5],['Балқаш',46.84,74.98,5],
  ['Екібастұз',51.73,75.32,5],['Жаңаөзен',43.34,52.86,5],['Степногорск',52.35,71.89,5],
  ['Қонаев',43.87,77.08,6],['Қарқаралы',49.41,75.47,6],['Курчатов',50.72,78.54,6],
  ['Зайсан',47.47,84.87,6],['Құлсары',46.95,54.01,6],['Шу',43.6,73.75,6],
  ['Үшарал',46.17,80.94,6],['Жаркент',44.17,80.0,6],['Арал',46.8,61.67,6],
  ['Сарыағаш',41.46,69.17,6],['Теміртау',50.06,72.96,7],['Риддер',50.34,83.51,7],
  ['Қаскелең',43.2,76.62,7],['Есік',43.35,77.46,7],['Талғар',43.3,77.24,8],
  ['Қордай',43.04,74.72,7],['Меркі',42.87,73.18,7],['Арыс',42.43,68.8,7],
  ['Бурабай',53.08,70.3,7],['Шалқар',47.83,59.61,6],['Бейнеу',45.32,55.19,6],
  ['Мәскеу',55.76,37.62],['Париж',48.86,2.35],['Ұланбатыр',47.92,106.92],
  ['Бейжің',39.9,116.41],['Бағдад',33.31,44.36],['Берлин',52.52,13.4],
  ['Ыстанбұл',41.01,28.97],['Минск',53.9,27.56,3],['Киев',50.45,30.52,3],
  ['Санкт-Петербург',59.94,30.32,3],['Лондон',51.51,-.13,3],['Варшава',52.23,21.01,3],
  ['Қазан',55.8,49.11,4],['Уфа',54.73,55.96,4],['Омбы',54.99,73.37,4],
  ['Самара',53.2,50.15,4],['Орынбор',51.77,55.1,4],['Екатеринбург',56.84,60.61,4],
  ['Астрахан',46.35,48.04,5],['Троицк',54.09,61.57,6],['Челябі',55.16,61.4,5],
  ['Невель',56.02,29.93,5],['Касимов',54.94,41.39,5],['Саратов',51.54,46,5],
  ['Ташкент',41.3,69.24,4],['Самарқанд',39.65,66.96,4],['Бішкек',42.87,74.59,4],
  ['Бұхара',39.77,64.43,5],['Хиуа',41.38,60.36,5],['Қоқан',40.53,70.94,5],
  ['Қашғар',39.47,75.99,4],['Үрімші',43.83,87.62,4],['Құлжа',43.91,81.32,5],
  ['Ыстықкөл',42.43,77.26,5,'water'],['Тоқмақ',42.84,75.3,7],['Ош',40.52,72.8,5],
  ['Байкал',53.23,107.62,3,'water'],['Орхон',48,102.7,5,'water'],
  ['Онон',48.95,110.42,5,'water'],['Қарақорым',47.19,102.83,5],
  ['Сағыз',48.67,54.89,7],['Доссор',47.53,52.98,7],['Мақат',47.65,53.34,8],
  ['Сәтбаев',47.9,67.53,7],['Долинка',49.68,72.68,8],['Қоянды',49.87,75.67,7],
  ['Нілді',48.67,72.71,7],['Жаңаарқа',48.69,71.65,7],['Ақмол',51.07,70.98,8],
  ['Созақ',44.14,68.46,7],['Кеген',43.02,79.22,7],['Нарынқол',42.72,80.18,7],
  ['Амангелді',50.19,65.19,7],['Торғай',49.63,63.5,6],['Зеренді',52.9,69.15,7],
]
const wideNames = new Set(['Астана','Алматы','Мәскеу','Париж','Ұланбатыр','Бейжің','Берлин','Ыстанбұл','Бағдад'])

// The outlines (about 400 KB) are fetched once, separately from the code, and kept for later maps.
let shapes:Promise<GeoJSON.GeoJsonObject>|undefined
let loaded:GeoJSON.GeoJsonObject|null = null
export const loadedAtlas = ()=>loaded
export function loadAtlas() {
  shapes ??= fetch('/atlas.json').then(async response=>{
    if (!response.ok) throw new Error(String(response.status))
    return loaded = await response.json()
  })
  // A failed request is not cached, so "Қайта жүктеу" asks again.
  shapes.catch(()=>{shapes=undefined})
  return shapes
}

export function addAtlas(map:L.Map, shapes:GeoJSON.GeoJsonObject) {
  const base = L.geoJSON(shapes,{
    interactive:false, pane:'tilePane',
    style:f=>({...colors[f!.properties.kind],fillOpacity:1}),
  }).addTo(map)
  const names = L.layerGroup().addTo(map)
  function placeLabels() {
    names.clearLayers()
    const occupied:L.Bounds[] = []
    const screen = L.bounds([0,0],map.getSize())
    for (const [name,lat,lng,minZoom=0,style] of labels) {
      if (map.getZoom()<3 && !wideNames.has(name)) continue
      const pt:L.LatLngTuple = [lat,lng]
      if (map.getZoom()<minZoom || !map.getBounds().contains(pt)) continue
      const position = map.latLngToContainerPoint(pt)
      const width = name.length*(style==='neighbor'?10:8)+16
      const offsets = style ? [-width/2] : [-4,4-width]
      for (const offset of offsets) {
        const left = position.add([offset,-10])
        const box = L.bounds(left,left.add([width,20]))
        if (!screen.contains(box) || occupied.some(area=>area.intersects(box))) continue
        occupied.push(box)
        const icon = L.divIcon({
          className:'atlas-name '+(style??(offset===-4?'right-city':'left-city')),
          html:name, iconSize:[width,20],iconAnchor:[-offset,10],
        })
        L.marker(pt,{icon,interactive:false,keyboard:false,pane:'tilePane',zIndexOffset:300}).addTo(names)
        break
      }
    }
  }
  map.on('moveend resize',placeLabels)
  placeLabels()
  return ()=>{
    map.off('moveend resize',placeLabels)
    names.remove()
    base.remove()
  }
}
