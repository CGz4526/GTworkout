import type { Exercise, WorkoutSession } from '../types'
import { sessionMarkerKind } from './calendarDays'
import { muscleAssetOf } from './muscleAsset'

export type MuscleGroupKey = '胸' | '背' | '肩' | '腿' | '手臂' | '核心'

export interface MuscleRecoveryItem {
  group: MuscleGroupKey
  image: string
  freshness: number // 0..100
  status: 'ready' | 'recovering' | 'fatigued'
  statusLabel: string
  lastTrainedHoursAgo: number | null
}

export interface MuscleRecoverySummary {
  items: MuscleRecoveryItem[]
  byGroup: Record<MuscleGroupKey, MuscleRecoveryItem>
  recommended: MuscleGroupKey[]
}

const GROUPS: { key: MuscleGroupKey; recoveryHours: number }[] = [
  { key: '胸', recoveryHours: 72 },
  { key: '背', recoveryHours: 72 },
  { key: '肩', recoveryHours: 48 },
  { key: '腿', recoveryHours: 72 },
  { key: '手臂', recoveryHours: 48 },
  { key: '核心', recoveryHours: 48 },
]

export function normalizeMuscleGroup(part: string | null | undefined, hint?: string): MuscleGroupKey | null {
  const text = `${part ?? ''} ${hint ?? ''}`
  if (/胸/.test(text)) return '胸'
  if (/背/.test(text)) return '背'
  if (/肩/.test(text)) return '肩'
  if (/腿|臀/.test(text)) return '腿'
  if (/手臂|二头|三头|臂/.test(text)) return '手臂'
  if (/核心|腹/.test(text)) return '核心'
  return null
}

function sessionGroups(session: WorkoutSession, exerciseById: Map<string, Exercise>): Set<MuscleGroupKey> {
  const found = new Set<MuscleGroupKey>()
  for (const ex of session.exercises) {
    const def = exerciseById.get(ex.exerciseId)
    const g = normalizeMuscleGroup(def?.bodyPart, ex.exerciseName)
    if (g) found.add(g)
  }
  if (found.size === 0 && session.templateName) {
    const g = normalizeMuscleGroup(null, session.templateName)
    if (g) found.add(g)
  }
  return found
}

export function computeMuscleRecovery(
  sessions: WorkoutSession[],
  exercises: Exercise[],
  nowMs = Date.now(),
): MuscleRecoverySummary {
  const exerciseById = new Map(exercises.map(e => [e.id, e]))
  const fatigueMap: Record<MuscleGroupKey, number> = { 胸: 0, 背: 0, 肩: 0, 腿: 0, 手臂: 0, 核心: 0 }
  const lastHoursMap: Record<MuscleGroupKey, number | null> = { 胸: null, 背: null, 肩: null, 腿: null, 手臂: null, 核心: null }
  const recoveryHoursMap = Object.fromEntries(GROUPS.map(g => [g.key, g.recoveryHours])) as Record<MuscleGroupKey, number>

  for (const session of sessions) {
    if (!session.finished || sessionMarkerKind(session) !== 'strength') continue
    const ts = new Date(session.date).getTime()
    if (!Number.isFinite(ts)) continue
    const hoursAgo = (nowMs - ts) / 3600000
    if (hoursAgo < 0) continue

    const groups = sessionGroups(session, exerciseById)
    for (const g of groups) {
      if (lastHoursMap[g] === null || hoursAgo < lastHoursMap[g]!) {
        lastHoursMap[g] = hoursAgo
      }
      const span = recoveryHoursMap[g]
      if (hoursAgo < span) {
        const contribution = Math.max(0, 1 - hoursAgo / span)
        fatigueMap[g] = Math.min(1, fatigueMap[g] + contribution)
      }
    }
  }

  const items: MuscleRecoveryItem[] = GROUPS.map(({ key }) => {
    const freshness = Math.max(0, Math.min(100, Math.round((1 - fatigueMap[key]) * 100)))
    const status: MuscleRecoveryItem['status'] =
      freshness >= 85 ? 'ready' : freshness >= 50 ? 'recovering' : 'fatigued'
    const statusLabel =
      status === 'ready' ? '状态极佳' : status === 'recovering' ? '恢复中' : '建议休息'
    return {
      group: key,
      image: muscleAssetOf(key) ?? '/assets/muscle-chest.jpg',
      freshness,
      status,
      statusLabel,
      lastTrainedHoursAgo: lastHoursMap[key],
    }
  })

  const byGroup = Object.fromEntries(items.map(i => [i.group, i])) as Record<MuscleGroupKey, MuscleRecoveryItem>

  const recommended = [...items]
    .filter(i => i.freshness >= 85)
    .sort((a, b) => {
      if (b.freshness !== a.freshness) return b.freshness - a.freshness
      const aH = a.lastTrainedHoursAgo ?? Number.POSITIVE_INFINITY
      const bH = b.lastTrainedHoursAgo ?? Number.POSITIVE_INFINITY
      return bH - aH
    })
    .slice(0, 2)
    .map(i => i.group)

  return { items, byGroup, recommended }
}
