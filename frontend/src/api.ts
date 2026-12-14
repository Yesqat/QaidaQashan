export type Point = {lat: number; lng: number}
export type Guess = {year: number | null; point: Point | null}
export type Draft = Guess & {revision: number}
/**
 * A panorama. During a timed round the id is opaque and the URLs are scoped to the game and round,
 * so the state cannot be matched to the catalog. Scored rounds and practice use the catalog asset.
 * An unscored timed round has no preview: that small image is the catalog's own file.
 */
export type Asset = {
  asset_id: string
  panorama_desktop: string
  panorama_mobile: string
  preview?: string
  initial_yaw: number
  initial_pitch: number
}
export type Mode = 'classic' | 'blitz' | 'practice' | 'daily' | 'duel' | 'class'
export type Facets = {era:string; topic:string; region:string}
export type Filters = Partial<Facets> & {canonical_event_id?:string}
export type Start = (options: Filters & {mode:Mode; room?:string})=>void
export type Role = 'player' | 'teacher'
// has_password comes from /api/me. A Google-only account confirms its deletion with Google.
// avatar is the player's chosen profile avatar id, see avatars.tsx; null when none is set.
export type User = {id:number; name:string; role:Role; has_password?:boolean; avatar?:string|null; admin?:boolean}
export type Player = {
  name: string
  me: boolean
  host: boolean
  status: 'joined' | Game['status']
  round: number
  scores: number[]
  total: number
  finished: boolean
}
export type Room = {
  code: string
  status: 'waiting' | 'playing' | 'finished'
  round_count: number
  /** The host's chosen game type. 'blitz' gives short rounds; 'classic' uses the usual timer. */
  mode: 'classic' | 'blitz'
  /** Seconds per round once the room is set; null while a classic room is still waiting. */
  round_seconds: number | null
  players: Player[]
  expires: number | null
  server_time: number
}
export type Student = {
  id: number
  name: string
  /** The lesson avatar id, see avatars.tsx. Students who joined before avatars have none. */
  avatar?: string | null
  me: boolean
  rank: number
  status: 'joined' | Game['status']
  round: number
  scores: number[]
  total: number
  finished: boolean
}
/** A lesson room. Students and the teacher see the rating; others see only the summary. */
export type Lesson = {
  code: string
  title: string
  teacher_name: string
  status: 'waiting' | 'playing' | 'finished'
  round_count: number
  round_seconds: number
  filters: Partial<Facets>
  limit: number
  count: number
  teacher: boolean
  me: number | null
  players: Student[]
  // Rounds of the rating students may see, and how many students answered each round.
  revealed?: number
  answered?: number[]
  active?: number
  share_origin?: string | null
  /** The teacher removed this browser from the lesson. */
  removed?: boolean
  /** Avatars other students in the lesson already chose. */
  taken?: string[]
  /** How students answer: the year slider and the map, or four options for each. */
  answers?: 'map' | 'choices'
  /** The teacher picked the events in the catalog instead of using filters. */
  picked?: boolean
}
export type LessonItem = {code:string; title:string; status:Lesson['status']; created:number; count:number}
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
  duel?: string
  class?: string
  round_count: number
  hints?: Clue[]
  // Lesson rounds with four-choice answers: the options for this round.
  choices?: {years:number[]; places:{label:string; lat:number; lng:number}[]}
  round: number
  status: 'loading' | 'playing' | 'round_result' | 'game_summary'
  server_time: number
  deadline: number | null
  round_seconds: number
  asset: Asset
  draft: Draft
  results: Result[]
  total_score: number
  // Two-player and lesson games advance in step. Present on a room game's result screen.
  sync?: {waiting: boolean; answered: number; total: number; round: number}
}
export type Info = {
  ready_count: number
  round_seconds: number
  filters: (Facets & {count:number})[]
  daily_key: string
  daily_available: boolean
  google_client_id: string | null
  // True when the server can e-mail password reset links.
  password_reset?: boolean
}
export const modeName = {classic:'Классикалық ойын', blitz:'Blitz режимі', daily:'Күндік тапсырма', practice:'Жаттығу', duel:'Екеуара ойын', class:'Сабақ'}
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
    if (!response.ok) {
      const body = await response.json().catch(()=>null)
      throw new ApiError(response.status, typeof body?.detail==='string' ? body.detail : '')
    }
    return await response.json()
  } finally {
    clearTimeout(timeout)
  }
}
// The message stays the HTTP status, as before. The server's explanation is in detail.
export class ApiError extends Error {
  status: number
  detail: string
  constructor(status:number, detail:string) {
    super(String(status))
    this.status = status
    this.detail = detail
  }
}
export const problem = (error:unknown, fallback:string) =>
  error instanceof ApiError && error.detail ? error.detail : fallback
export function action(game: Game, kind: 'ready' | 'draft' | 'submit' | 'next', payload: object = {}) {
  return request<Game>(['game', game.game_id, game.round, kind].join('/'), payload)
}
// Report a wrong 360° scene for the current round. The server names the event by the round number.
export function reportScene(game: Game, message: string) {
  return request<null>(['game', game.game_id, game.round, 'report'].join('/'), {message})
}
// Round scores run 0–5000. Colour the result by band so players see at a glance how they did.
export const scoreBand = (score: number, max = 5000) =>
  score >= max * 0.7 ? 'high' : score >= max * 0.35 ? 'mid' : 'low'
export const formatScore = (n: number) => n.toLocaleString('ru-RU')
// Guess years use astronomical numbering: 1 б.з.д. is 0. The year ruler starts at 500 CE,
// since every event is dated 552 CE or later, so a shorter range is easier to scroll.
export const MIN_YEAR = 500
export const maxYear = () => new Date().getFullYear()
export const yearLabel = (year:number) => year <= 0 ? `${1-year} б.з.д.` : String(year)

/** Admin dashboard: usage counts, recent activity and the scene reports players sent. */
export type AdminStats = {
  accounts:number; teachers:number; players:number; games:number; rounds:number
  rounds_today:number; rounds_week:number; classes:number; reports:number; flagged_scenes:number
}
export type AdminMessage = {message:string; mode:Mode|null; created:number}
export type AdminReport = {
  canonical_event_id:string; asset_id:string|null; title:string; location:string; date:string
  count:number; last:number; messages:AdminMessage[]
}
export type AdminOverview = {
  stats:AdminStats
  reports:AdminReport[]
  activity_by_day:{day:string; count:number}[]
}

/** One answer of a student in the lesson report. */
export type ReportAnswer = {
  round:number; event:string; date:string; location:string; year:number|null; year_text:string|null
  year_error:number|null; distance_km:number|null; place:string|null; exact_year:boolean; exact_place:boolean
  time_score:number; location_score:number; score:number; timed_out:boolean; answered:boolean
}
type ReportPick = {round:number; event:string; score:number}
export type ReportStudent = {
  id:number; name:string; avatar?:string|null; rank:number; total:number; percent:number
  answered:number; finished:boolean; average:number|null; time_score:number; location_score:number
  year_error:number|null; distance_km:number|null; exact_years:number; exact_places:number; timeouts:number
  best:ReportPick|null; worst:ReportPick|false|null; rounds:ReportAnswer[]
}
export type ReportRound = {
  round:number; event:string; date:string; location:string; answered:number; average:number|null
  time_score:number|null; location_score:number|null; exact_years:number; exact_places:number
  best:string[]; best_score:number|null
}
/** Lesson results for its teacher: statistics by student and by round. */
export type LessonReport = {
  code:string; title:string; teacher_name:string; status:Lesson['status']
  created_text:string; started_text:string|null; finished_text:string|null; generated_text:string
  round_count:number; round_seconds:number; answers:'map'|'choices'; max_total:number
  summary:{
    students:number; played:number; finished:number; average:number|null; median:number|null; percent:number|null
    best:string[]; hardest:{round:number; event:string; average:number}|null; easiest:{round:number; event:string; average:number}|null
  }
  students:ReportStudent[]; rounds:ReportRound[]
}
