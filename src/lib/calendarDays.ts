import type { WorkoutSession } from '../types'

export interface DayMarker { strength?: boolean; aerobic?: boolean; rest?: boolean }
export type SessionMarkerKind = 'strength' | 'aerobic' | 'rest'

/** 月历分类：显式 type 优先，旧记录保留 aerobic 标志/无开始时间的休息启发式。 */
export function sessionMarkerKind(session: Pick<WorkoutSession, 'trainingType' | 'aerobic' | 'exercises' | 'startTime'>): SessionMarkerKind {
  if (session.trainingType === 'AEROBIC') return 'aerobic'
  if (session.trainingType === 'STRENGTH') return 'strength'
  if (session.trainingType === 'REST') return 'rest'
  if (session.aerobic === true) return 'aerobic'
  return session.exercises.length === 0 && !session.startTime ? 'rest' : 'strength'
}
export type CalendarDayStatus = 'future' | 'mixed' | 'strength' | 'aerobic' | 'rest' | 'unrecorded'
export type CalendarMark = 'aerobic' | 'mixed-strength' | 'rest' | 'empty'
export const CALENDAR_MARK_CLASS: Record<CalendarMark, string> = {
  aerobic: 'calendar-aerobic-mark',
  'mixed-strength': 'calendar-mixed-strength-mark',
  rest: 'calendar-rest-icon',
  empty: 'calendar-empty-mark',
}
/**
 * 角标：有氧日必须始终看得见。同一天既有力量又有有氧时，仍然先画有氧角标，
 * 再补一个力量角标区分“同日”，而不是把有氧标记让给力量边框（那样有氧就消失了）。
 */
export function calendarMarks(status: CalendarDayStatus): CalendarMark[] {
  if (status === 'mixed') return ['aerobic', 'mixed-strength']
  if (status === 'aerobic') return ['aerobic']
  if (status === 'rest') return ['rest']
  if (status === 'unrecorded') return ['empty']
  return []
}
export function calendarDayStatus(key: string, marker: DayMarker, today: string): CalendarDayStatus {
  if (key > today) return 'future'
  if (marker.strength && marker.aerobic) return 'mixed'
  if (marker.strength) return 'strength'
  if (marker.aerobic) return 'aerobic'
  if (marker.rest) return 'rest'
  return 'unrecorded'
}
export const calendarStatusLabel: Record<CalendarDayStatus, string> = { future: '未来日期', mixed: '力量和有氧', strength: '力量训练', aerobic: '有氧训练', rest: '休息日', unrecorded: '未记录' }
