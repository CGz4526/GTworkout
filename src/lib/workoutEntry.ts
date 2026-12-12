import type { ExerciseRecord, SetRecord } from '../types'

export function keyboardWeightPreferred(name: string): boolean {
  if (/器械|史密斯|绳索|滑轮|龙门架|smith|machine|cable/i.test(name)) return false
  return /杠铃|哑铃|深蹲|硬拉|卧推|壶铃|自由重量|barbell|dumbbell|squat|deadlift|bench\s*press/i.test(name)
}

export type WeightOrigins = Record<string, 'auto' | 'manual' | 'blank'>
export function workoutSetNumber(sets: readonly SetRecord[], index: number): number {
  const current = sets[index]
  if (!current) return index + 1
  return sets.slice(0, index + 1).filter(set => Boolean(set.warmup) === Boolean(current.warmup)).length
}

export function hasProtectedTrailingSets(sets: readonly SetRecord[], target: number, plannedReps: number): boolean {
  return sets.slice(Math.max(0, target)).some(set => set.completed || set.warmup || set.weight != null || set.rpe != null || (set.reps != null && set.reps !== plannedReps))
}
export function moveItem<T>(items: T[], index: number, target: number): T[] {
  if (index < 0 || index >= items.length || target < 0 || target >= items.length || target === index) return items
  const next = [...items]
  const [item] = next.splice(index, 1)
  next.splice(target, 0, item)
  return next
}
export function changeWorkoutWeight(exercise: ExerciseRecord, index: number, value: number | undefined, origins: WeightOrigins = {}): { exercise: ExerciseRecord; origins: WeightOrigins } {
  if (!exercise.sets[index]) return { exercise, origins }
  const next = { ...origins }
  let previous = value
  const sets = exercise.sets.map((set, i) => {
    if (i < index) return set
    if (i === index) {
      if (set.id) next[set.id] = value === undefined ? 'blank' : 'manual'
      return { ...set, weight: value }
    }
    if (value === undefined) return set // 清空只影响当前组。
    const origin = set.id ? origins[set.id] : undefined
    if (set.completed || origin === 'manual' || origin === 'blank' || (set.weight != null && origin !== 'auto')) {
      previous = set.weight
      return set
    }
    if (previous === undefined) return set
    if (set.id) next[set.id] = 'auto'
    return { ...set, weight: previous }
  })
  return { exercise: { ...exercise, sets }, origins: next }
}
export function editSetWeight(exercise: ExerciseRecord, index: number, value: number | undefined): ExerciseRecord {
  return changeWorkoutWeight(exercise, index, value).exercise
}
export function previousWorkoutSet(exercise: ExerciseRecord, warmup: boolean): SetRecord | undefined {
  return (warmup ? exercise.sets.filter(set => set.warmup) : exercise.sets).at(-1)
}

export function appendWorkoutSet(exercise: ExerciseRecord, warmup: boolean, choice?: 'inherit' | 'blank'): ExerciseRecord {
  const warmups = exercise.sets.filter(set => set.warmup)
  const working = exercise.sets.filter(set => !set.warmup)
  const preceding = warmup ? warmups : [...warmups, ...working]
  const weight = choice === 'blank' ? undefined : choice === 'inherit' ? preceding.at(-1)?.weight : preceding.slice().reverse().find(set => set.weight != null)?.weight
  const reps = choice === 'blank' ? undefined : preceding.slice().reverse().find(set => set.reps != null)?.reps ?? 12
  const set: SetRecord = { weight, reps, completed: false, ...(warmup ? { warmup: true } : {}) }
  return { ...exercise, sets: warmup ? [...warmups, set, ...working] : [...exercise.sets, set] }
}

export function removeWorkoutSet(exercise: ExerciseRecord, index: number): ExerciseRecord {
  if (!exercise.sets[index]) return exercise
  return { ...exercise, sets: exercise.sets.filter((_, i) => i !== index) }
}

/** Switch group type in place; logged values and completion are independent of warmup. */
export function toggleWorkoutSetType(exercise: ExerciseRecord, index: number): ExerciseRecord {
  if (!exercise.sets[index]) return exercise
  return {...exercise,sets:exercise.sets.map((set,i)=>i===index ? {...set,warmup:!set.warmup} : set)}
}
