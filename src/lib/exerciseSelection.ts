import type { Exercise, WorkoutSession } from '../types'

const orderedParts = ['胸', '背', '肩', '腿', '二头', '三头', '核心']
export function exerciseParts(exercises: Exercise[]) {
  const present = new Set(exercises.map(item => item.bodyPart).filter(Boolean))
  return [...orderedParts, ...[...present].filter(part => !orderedParts.includes(part)).sort((a,b) => a.localeCompare(b,'zh-CN'))]
}

/** 动作使用频次：按“出现在一场已完成的训练里”计 1 次，同一场重复出现不重复计数。 */
export interface ExerciseUsage { byId: Map<string, number>; byName: Map<string, number> }

const nameKey = (name: string) => name.trim().toLocaleLowerCase()

export function exerciseUsage(sessions: WorkoutSession[]): ExerciseUsage {
  const byId = new Map<string, number>(), byName = new Map<string, number>()
  for (const session of sessions) {
    if (!session.finished) continue
    if (session.trainingType === 'REST' || session.aerobic === true) continue
    const countedIds = new Set<string>(), countedNames = new Set<string>()
    for (const record of session.exercises ?? []) {
      if (record.exerciseId && !countedIds.has(record.exerciseId)) {
        countedIds.add(record.exerciseId)
        byId.set(record.exerciseId, (byId.get(record.exerciseId) ?? 0) + 1)
      }
      const key = nameKey(record.exerciseName ?? '')
      if (key && !countedNames.has(key)) {
        countedNames.add(key)
        byName.set(key, (byName.get(key) ?? 0) + 1)
      }
    }
  }
  return { byId, byName }
}

export const EMPTY_USAGE: ExerciseUsage = { byId: new Map(), byName: new Map() }

export function usageOf(exercise: Exercise, usage: ExerciseUsage): number {
  // 旧记录可能只存了动作名；两个键取较大值，避免同一条训练被算了两次。
  return Math.max(usage.byId.get(exercise.id) ?? 0, usage.byName.get(nameKey(exercise.name)) ?? 0)
}

/** 排序：用过的次数多在前；没用过的按名称（再按 id）稳定排序。 */
export function compareByUsage(usage: ExerciseUsage) {
  return (a: Exercise, b: Exercise) =>
    usageOf(b, usage) - usageOf(a, usage) || a.name.localeCompare(b.name, 'zh-CN') || a.id.localeCompare(b.id)
}

export function sortExercisesByUsage(exercises: Exercise[], usage: ExerciseUsage = EMPTY_USAGE): Exercise[] {
  return [...exercises].sort(compareByUsage(usage))
}

export function selectExercises(exercises: Exercise[], part: string, query: string, usage: ExerciseUsage = EMPTY_USAGE) {
  const text = query.trim().toLocaleLowerCase()
  return exercises.filter(item => (!part || item.bodyPart === part) && item.name.toLocaleLowerCase().includes(text))
    .sort(compareByUsage(usage))
}
