import type { WorkoutSession } from '../types'
import { localDateKeyOf, toLocalDateKey } from './date'

export const WEEKDAY_LABELS = ['一', '二', '三', '四', '五', '六', '日'] as const

/** 休息日判定：账号类型优先，旧记录沿用原有启发式。 */
export function isRestSession(session: Pick<WorkoutSession, 'trainingType' | 'aerobic' | 'exercises' | 'startTime'>): boolean {
  return session.trainingType
    ? session.trainingType === 'REST'
    : !session.aerobic && session.exercises.length === 0 && !session.startTime
}

export interface WeekDay {
  key: string
  label: string
  date: number
  trained: boolean
  today: boolean
  future: boolean
}

/** 本地周一到周日；future 以今天为界，未来日期即使有记录也不计入。offset 为往回翻的周数。 */
export function currentWeek(now: Date = new Date(), weekOffset = 0): WeekDay[] {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7) - Math.max(0, Math.trunc(weekOffset)) * 7)
  const today = toLocalDateKey(now)
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(start)
    day.setDate(start.getDate() + index)
    const key = toLocalDateKey(day)
    return {
      key,
      label: WEEKDAY_LABELS[index],
      date: day.getDate(),
      trained: false,
      today: key === today,
      future: key > today,
    }
  })
}

const shortKey = (key: string) => {
  const [, month, day] = key.split('-').map(Number)
  return `${month}/${day}`
}

/** 这一周（或往前 weekOffset 周）的训练天数、次数与总时长；休息日不算训练，同日多次仍按次数计。 */
export function weekTraining(sessions: WorkoutSession[], now: Date = new Date(), weekOffset = 0) {
  const step = Math.max(0, Math.trunc(weekOffset))
  const days = currentWeek(now, step)
  const from = days[0].key
  const to = days[6].key
  const today = toLocalDateKey(now)
  const inWeek = sessions.filter(session => {
    if (!session.finished || isRestSession(session)) return false
    const key = localDateKeyOf(session.date)
    return key >= from && key <= to && key <= today
  })
  for (const session of inWeek) {
    const key = localDateKeyOf(session.date)
    const day = days.find(item => item.key === key)
    if (day && !day.future) day.trained = true
  }
  return {
    days,
    trainedDays: days.filter(day => day.trained).length,
    count: inWeek.length,
    duration: inWeek.reduce((sum, session) => sum + (session.duration || 0), 0),
    label: step === 0 ? '本周' : `${shortKey(from)}–${shortKey(to)}`,
    current: step === 0,
  }
}
