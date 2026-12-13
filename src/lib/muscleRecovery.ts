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
  { key: '胸', recoveryHours: 96 },
  { key: '背', recoveryHours: 96 },
  { key: '肩', recoveryHours: 72 },
  { key: '腿', recoveryHours: 96 },
  { key: '手臂', recoveryHours: 72 },
  { key: '核心', recoveryHours: 72 },
]

function matchGroup(text: string): MuscleGroupKey | null {
  if (/核心|腹|举腿|卷腹|平板支撑|转体|前锯肌/.test(text)) return '核心'
  if (/手臂|二头|三头|臂|弯举|下压/.test(text)) return '手臂'
  if (/胸|卧推|夹胸|俯卧撑/.test(text)) return '胸'
  if (/背|划船|下拉|引体|山羊挺身/.test(text)) return '背'
  if (/肩|推举|推肩|侧平举|前平举|面拉|后束|飞鸟/.test(text)) return '肩'
  if (/腿|臀|深蹲|硬拉|倒蹬|箭步/.test(text)) return '腿'
  return null
}

export function normalizeMuscleGroup(part: string | null | undefined, hint?: string): MuscleGroupKey | null {
  const cleanPart = (part ?? '').trim()
  if (cleanPart && cleanPart !== '未知') {
    if (cleanPart === '二头' || cleanPart === '三头' || cleanPart === '手臂') return '手臂'
    if (cleanPart === '胸' || cleanPart === '背' || cleanPart === '肩' || cleanPart === '腿' || cleanPart === '核心') {
      return cleanPart
    }
    const fromPart = matchGroup(cleanPart)
    if (fromPart) return fromPart
  }
  return hint ? matchGroup(hint) : null
}

/** 低主肌群疲劳的辅助动作（如练腿日顺带做的山羊挺身）：仍归属原部位，但恢复周期按 12h 计，不拖垮背部主恢复度。 */
const LIGHT_RECOVERY_EXERCISE_RE = /山羊挺身|罗马椅挺身|背屈伸/
const LIGHT_RECOVERY_HOURS = 12

function sessionGroupSpans(
  session: WorkoutSession,
  exerciseById: Map<string, Exercise>,
  recoveryHoursMap: Record<MuscleGroupKey, number>,
): Map<MuscleGroupKey, number> {
  const spans = new Map<MuscleGroupKey, number>()
  for (const ex of session.exercises) {
    const def = exerciseById.get(ex.exerciseId)
    const g = normalizeMuscleGroup(def?.bodyPart, ex.exerciseName)
    if (!g) continue
    const name = `${def?.name ?? ''} ${ex.exerciseName ?? ''}`
    const exSpan = LIGHT_RECOVERY_EXERCISE_RE.test(name) ? LIGHT_RECOVERY_HOURS : recoveryHoursMap[g]
    spans.set(g, Math.max(spans.get(g) ?? 0, exSpan))
  }
  if (spans.size === 0 && session.templateName) {
    const g = normalizeMuscleGroup(null, session.templateName)
    if (g) spans.set(g, recoveryHoursMap[g])
  }
  return spans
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

    const groupSpans = sessionGroupSpans(session, exerciseById, recoveryHoursMap)
    for (const [g, span] of groupSpans.entries()) {
      if (span >= recoveryHoursMap[g] && (lastHoursMap[g] === null || hoursAgo < lastHoursMap[g]!)) {
        lastHoursMap[g] = hoursAgo
      }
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
