import type { ExerciseRecord } from '../types'

/** 动作切换条：当前动作固定在视野，其余动作横向可达；完成度直接可见。 */
export default function ExerciseRail({ exercises, focused, onSelect }: {
  exercises: ExerciseRecord[]
  focused: number
  onSelect: (index: number) => void
}) {
  if (!exercises.length) return <div className="exercise-rail is-empty">还没有动作，先从“更多”添加</div>
  return <div className="exercise-rail" aria-label="训练动作">
    {exercises.map((exercise, index) => {
      const done = exercise.sets.filter(set => set.completed).length
      const total = exercise.sets.length
      return <button
        key={exercise.id ?? index}
        type="button"
        className={`exercise-rail-item${index === focused ? ' is-active' : ''}`}
        aria-pressed={index === focused}
        onClick={() => onSelect(index)}
      >
        <span className="exercise-rail-index">{String(index + 1).padStart(2, '0')}</span>
        <span className="exercise-rail-name">{exercise.exerciseName}</span>
        <span className="exercise-rail-progress">{done}/{total}</span>
      </button>
    })}
  </div>
}
