import { useRef, useState, useCallback } from 'react'
import type { PointerEvent as RPointerEvent } from 'react'
import type { ExerciseRecord } from '../types'
import { Plus } from 'lucide-react'

/** 动作切换条：当前动作固定在视野，其余动作横向可达；完成度直接可见。
 *  最右侧是「添加动作」快捷入口，右滑到底即可触达。
 *  长按任意动作卡片可拖拽改变顺序（横向）。 */
export default function ExerciseRail({ exercises, focused, onSelect, onAdd, onReorder }: {
  exercises: ExerciseRecord[]
  focused: number
  onSelect: (index: number) => void
  onAdd?: () => void
  onReorder?: (from: number, to: number) => void
}) {
  const railRef = useRef<HTMLDivElement>(null)
  const [dragIdx, setDragIdx] = useState<number | null>(null)
  const [dragX, setDragX] = useState(0)
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const startX = useRef(0)
  const moved = useRef(false)

  const findTarget = useCallback((clientX: number) => {
    if (!railRef.current) return 0
    const items = Array.from(railRef.current.children) as HTMLElement[]
    for (let i = 0; i < items.length; i++) {
      const rect = items[i].getBoundingClientRect()
      if (clientX < rect.left + rect.width / 2) return Math.max(0, i - (dragIdx !== null && i > dragIdx ? 1 : 0))
    }
    return Math.max(0, items.length - 1 - (dragIdx !== null ? 1 : 0))
  }, [dragIdx])

  const onPointerDown = (e: RPointerEvent<HTMLElement>, index: number) => {
    if (exercises.length < 2) return
    moved.current = false
    startX.current = e.clientX
    longPressTimer.current = setTimeout(() => {
      setDragIdx(index)
      setDragX(0)
      e.currentTarget.setPointerCapture(e.pointerId)
    }, 400)
  }

  const onPointerMove = (e: RPointerEvent<HTMLElement>) => {
    if (longPressTimer.current && Math.abs(e.clientX - startX.current) > 8) {
      clearTimeout(longPressTimer.current)
      longPressTimer.current = null
    }
    if (dragIdx === null) return
    e.preventDefault()
    setDragX(e.clientX - startX.current)
  }

  const onPointerUp = (e: RPointerEvent<HTMLElement>) => {
    if (longPressTimer.current) { clearTimeout(longPressTimer.current); longPressTimer.current = null }
    if (dragIdx === null) return // 普通点击由 onClick 处理
    // 长按已触发但如果几乎没有移动，视为点击而非拖拽
    if (Math.abs(dragX) < 10) {
      const idx = Number(e.currentTarget.dataset.idx)
      if (!Number.isNaN(idx)) onSelect(idx)
      setDragIdx(null)
      setDragX(0)
      return
    }
    const target = findTarget(e.clientX)
    if (target !== dragIdx && onReorder) onReorder(dragIdx, target)
    setDragIdx(null)
    setDragX(0)
  }

  const onPointerCancel = () => {
    if (longPressTimer.current) { clearTimeout(longPressTimer.current); longPressTimer.current = null }
    setDragIdx(null)
    setDragX(0)
  }

  if (!exercises.length) return <div className="exercise-rail is-empty">还没有动作，右滑到最右侧添加</div>

  return <div ref={railRef} className={`exercise-rail${dragIdx !== null ? ' is-dragging' : ''}`} aria-label="训练动作">
    {exercises.map((exercise, index) => {
      const done = exercise.sets.filter(set => set.completed).length
      const total = exercise.sets.length
      const isDragging = dragIdx === index
      // 计算让位偏移
      let shift = 0
      if (dragIdx !== null && !isDragging) {
        const itemWidth = 140 // approximate
        if (dragIdx < index && dragX > 0) {
          const threshold = itemWidth / 2
          if (dragX > threshold * (index - dragIdx)) shift = -itemWidth - 8
        } else if (dragIdx > index && dragX < 0) {
          const threshold = itemWidth / 2
          if (-dragX > threshold * (dragIdx - index)) shift = itemWidth + 8
        }
      }
      return <button
        key={exercise.id ?? index}
        data-idx={index}
        type="button"
        className={`exercise-rail-item${index === focused ? ' is-active' : ''}${isDragging ? ' is-dragging' : ''}`}
        aria-pressed={index === focused}
        style={{
          transform: isDragging ? `translateX(${dragX}px)` : shift ? `translateX(${shift}px)` : undefined,
          transition: isDragging ? 'none' : 'transform 160ms ease',
          zIndex: isDragging ? 10 : undefined,
          touchAction: dragIdx !== null ? 'none' : 'pan-x',
        }}
        onPointerDown={(e) => onPointerDown(e, index)}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onClick={() => { if (dragIdx === null) onSelect(index) }}
      >
        <span className="exercise-rail-index">{String(index + 1).padStart(2, '0')}</span>
        <span className="exercise-rail-name">{exercise.exerciseName}</span>
        <span className="exercise-rail-progress">{done}/{total}</span>
      </button>
    })}
    {onAdd && <button
      type="button"
      className="exercise-rail-item exercise-rail-add"
      onClick={onAdd}
      aria-label="添加动作"
    >
      <Plus size={15} />
      <span>添加</span>
    </button>}
  </div>
}