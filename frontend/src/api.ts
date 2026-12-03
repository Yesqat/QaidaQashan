export type Point = {lat: number; lng: number}
export type Guess = {year: number | null; point: Point | null}
export type Draft = Guess & {revision: number}
export type Asset = {
  asset_id: string
  panorama_desktop: string
  panorama_mobile: string
  preview: string
  initial_yaw: number
  initial_pitch: number
}
export type Mode = 'classic' | 'practice' | 'daily'
export type Facets = {era:string; topic:string; region:string}
export type Filters = Partial<Facets> & {canonical_event_id?:string}
export type Start = (options: Filters & {mode:Mode})=>void
export type Card = Facets & {
  canonical_event_id: string
  difficulty: 'easy' | 'medium' | 'hard'
  preview: string
  title_kk: string
  source_date_text: string
  location_label: string
}
export type Clue = {
  id: string
  description_kk: string
  supports: 'location' | 'time' | 'event'
  yaw: number
  pitch: number
  importance: 'primary'|'supporting'
  basis: string
  reveal_text_kk?: string
}
export type Facts = Card & {
  description_kk: string
  date_kind: 'exact' | 'range' | 'alternatives' | 'approximate'
  year_start: number
  year_end: number
  accepted_years: number[]
  location_precision: 'region' | 'settlement' | 'site'
  accepted_radius_km: number
  latitude: number
  longitude: number
  art_note: string
  source_links: {title: string; url: string | null}[]
  // Optional on game snapshots saved by the first release.
  asset?: Asset
  visible_clues?: Clue[]
  importance_reason_kk?: string
  explanation_kk?: string
  event_geography?: string
  scene_location?: string
  scene_time_basis?: string
}
export type Attempt = Card & {
  best_score: number
  last_score: number
  attempts: number
  last_played: number|null
  available: boolean
}
export type Progress = {played_count:number; attempts:number; best_score:number; events:Attempt[]}
export type Result = Facts & {
  round: number
  timed_out: boolean
  guess: Guess
  year_error: number | null
  distance_km: number | null
  effective_distance_km: number | null
  location_score: number
  time_score: number
  round_score: number
}
export type Game = {
  game_id: string
  mode: Mode
  filters: Filters
  daily_key: string|null
  round_count: number
  hints?: Clue[]
  round: number
  status: 'loading' | 'playing' | 'round_result' | 'game_summary'
  server_time: number
  deadline: number | null
  round_seconds: number
  asset: Asset
  draft: Draft
  results: Result[]
  total_score: number
}
export type Info = {
  ready_count: number
  round_seconds: number
  filters: (Facets & {count:number})[]
  daily_key: string
  daily_available: boolean
}
export const modeName = {classic:'Классикалық ойын', daily:'Күндік тапсырма', practice:'Жаттығу'}
export const dateLabel = (key:string) => key.split('-').reverse().join('.')
export const lightMode = () => {
  try { return localStorage.getItem('qq-light')==='1' } catch { return false }
}
export async function request<T>(path: string, payload?: object): Promise<T> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 12000)
  try {
    const response = await fetch('/api/' + path, {
      method: payload ? 'POST' : 'GET',
      headers: payload ? {'Content-Type': 'application/json'} : undefined,
      body: payload ? JSON.stringify(payload) : undefined,
      signal: controller.signal,
      cache: 'no-store',
    })
    if (!response.ok) throw new Error(String(response.status))
    return await response.json()
  } finally {
    clearTimeout(timeout)
  }
}
export function action(game: Game, kind: 'ready' | 'draft' | 'submit' | 'next', payload: object = {}) {
  return request<Game>(['game', game.game_id, game.round, kind].join('/'), payload)
}
export const formatScore = (n: number) => n.toLocaleString('ru-RU')
