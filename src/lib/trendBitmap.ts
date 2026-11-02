import type { WorkoutSession } from '../types'
import { localDateKeyOf, toLocalDateKey } from './date'

export type TrendRange = '1w' | '1m' | '3m'
export type TrendKind = 'strength' | 'aerobic' | 'rest'

export interface TrendDay {
  key: string
  day: number
  weekday: number
  strength: boolean
  aerobic: boolean
  rest: boolean
  future: boolean
}

export interface TrendSection {
  label: string
  year: number
  month: number
  days: TrendDay[]
}

export interface TrendData {
  sections: TrendSection[]
  trainingDays: number
  strengthDays: number
  aerobicDays: number
  restDays: number
  period: TrendPeriod
}

/** 当前展示的周期；offset 0 是本周/本月/近3月，往回调用 offset 1、2… */
export interface TrendPeriod {
  label: string
  current: boolean
}

export const TREND_RANGE_LABEL: Record<TrendRange, string> = { '1w': '本周', '1m': '本月', '3m': '近3月' }

/** 训练类型判定：显式类型优先，旧记录沿用原启发式；休息不等于“没训练”。 */
export function sessionKind(session: Pick<WorkoutSession, 'trainingType' | 'aerobic' | 'exercises' | 'startTime'>): TrendKind {
  if (session.trainingType === 'REST') return 'rest'
  if (session.trainingType === 'AEROBIC') return 'aerobic'
  if (session.trainingType === 'STRENGTH') return 'strength'
  if (session.aerobic === true) return 'aerobic'
  // 主图只把显式 REST 当作休息；没有开始时间也不自动推断成休息。
  return 'strength'
}

const pad = (value: number) => String(value).padStart(2, '0')
const dateKey = (year: number, month: number, day: number) => `${year}-${pad(month + 1)}-${pad(day)}`

function monthDays(year: number, month: number, today: string): TrendDay[] {
  const total = new Date(year, month + 1, 0).getDate()
  return Array.from({ length: total }, (_, index) => {
    const day = index + 1
    const key = dateKey(year, month, day)
    return { key, day, weekday: new Date(year, month, day).getDay(), strength: false, aerobic: false, rest: false, future: key > today }
  })
}

function weekDays(now: Date, today: string, offset = 0): TrendDay[] {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7) - offset * 7)
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start)
    date.setDate(start.getDate() + index)
    const key = toLocalDateKey(date)
    return { key, day: date.getDate(), weekday: date.getDay(), strength: false, aerobic: false, rest: false, future: key > today }
  })
}

function monthLabel(date: Date, now: Date): string {
  return date.getFullYear() === now.getFullYear() ? `${date.getMonth() + 1}月` : `${date.getFullYear()}年${date.getMonth() + 1}月`
}

const shortDate = (key: string): string => {
  const [, month, day] = key.split('-').map(Number)
  return `${month}/${day}`
}

function trendPeriod(range: TrendRange, sections: TrendSection[], now: Date, offset: number): TrendPeriod {
  if (offset === 0) return { label: TREND_RANGE_LABEL[range], current: true }
  if (range === '1w') {
    const days = sections[0].days
    return { label: `${shortDate(days[0].key)}–${shortDate(days[6].key)}`, current: false }
  }
  if (range === '1m') {
    const month = sections[0]
    return { label: month.year === now.getFullYear() ? `${month.month + 1}月` : `${month.year}年${month.month + 1}月`, current: false }
  }
  const first = sections[0], last = sections[sections.length - 1]
  const label = first.year === last.year
    ? (first.year === now.getFullYear() ? `${first.month + 1}月–${last.month + 1}月` : `${first.year}年${first.month + 1}月–${last.month + 1}月`)
    : `${first.year}年${first.month + 1}月–${last.year}年${last.month + 1}月`
  return { label, current: false }
}

/**
 * 主图数据：自然周 / 自然月 / 连续三个月，可用 offset 往回翻页。
 * 只标记“当天有这类记录”，不表达容量、强度或新增评分；训练天数按本地日期去重。
 */
export function buildTrend(sessions: WorkoutSession[], range: TrendRange, now: Date = new Date(), offset = 0): TrendData {
  const today = toLocalDateKey(now)
  const step = Math.max(0, Math.trunc(offset))
  const months = range === '3m'
    ? [2, 1, 0].map(index => new Date(now.getFullYear(), now.getMonth() - step * 3 - index, 1))
    : [new Date(now.getFullYear(), now.getMonth() - step, 1)]
  const sections: TrendSection[] = range === '1w'
    ? [{ label: '本周', year: now.getFullYear(), month: now.getMonth(), days: weekDays(now, today, step) }]
    : months.map(date => ({ label: monthLabel(date, now), year: date.getFullYear(), month: date.getMonth(), days: monthDays(date.getFullYear(), date.getMonth(), today) }))
  if (range === '1w' && step > 0) sections[0].label = `${shortDate(sections[0].days[0].key)}–${shortDate(sections[0].days[6].key)}`

  const dayIndex = new Map<string, TrendDay>()
  for (const section of sections) for (const day of section.days) dayIndex.set(day.key, day)
  const inRange = (key: string) => dayIndex.has(key)

  for (const session of sessions) {
    if (!session.finished) continue
    const key = localDateKeyOf(session.date)
    if (!key || !inRange(key)) continue
    const day = dayIndex.get(key)
    if (!day || day.future) continue
    const kind = sessionKind(session)
    if (kind === 'strength') day.strength = true
    else if (kind === 'aerobic') day.aerobic = true
    else day.rest = true
  }

  let trainingDays = 0, strengthDays = 0, aerobicDays = 0, restDays = 0
  for (const section of sections) for (const day of section.days) {
    if (day.future) continue
    if (day.strength || day.aerobic) trainingDays++
    if (day.strength) strengthDays++
    if (day.aerobic) aerobicDays++
    if (day.rest) restDays++
  }
  return { sections, trainingDays, strengthDays, aerobicDays, restDays, period: trendPeriod(range, sections, now, step) }
}

export function trendDayLabels(day: TrendDay | undefined): string[] {
  if (!day) return ['未记录']
  if (day.future) return ['未来']
  const labels: string[] = []
  if (day.strength) labels.push('力训')
  if (day.aerobic) labels.push('有氧')
  if (day.rest) labels.push('休息')
  return labels.length ? labels : ['未记录']
}
