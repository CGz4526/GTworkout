import { useRef, useState, type ReactNode } from 'react'
import { Play } from './AppIcon'
import { Trash2 } from 'lucide-react'
import { historySwipeOffset, snapHistorySwipe } from '../lib/historySwipe'

/**
 * History Swipe Row 效果（B 类自实现）：右滑再次训练、左滑删除；只露出操作，
 * 不因滑到底直接执行；纵向滚动优先；菜单提供同等入口。
 */
export default function SwipeRecord({ label, onContinue, onDelete, children }: {
  label: string
  onContinue?: () => void
  onDelete?: () => void
  children: ReactNode
}) {
  const [offsetLeft, setOffsetLeft] = useState(0)
  const start = useRef<{ x: number; y: number; offset: number } | null>(null)
  const dragging = useRef(false)
  const suppressClick = useRef(false)
  const offset = useRef(0)
  const setOffset = (value: number) => { offset.current = value; setOffsetLeft(value) }

  const down = (event: React.PointerEvent) => {
    if (!event.isPrimary || event.button !== 0) return
    suppressClick.current = false
    start.current = { x: event.clientX, y: event.clientY, offset: offset.current }
    dragging.current = false
  }
  const move = (event: React.PointerEvent) => {
    const origin = start.current
    if (!origin) return
    const dx = event.clientX - origin.x
    const dy = event.clientY - origin.y
    if (!dragging.current && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 8) { start.current = null; return }
    if (Math.abs(dx) < 8 && !dragging.current) return
    dragging.current = true
    event.currentTarget.setPointerCapture(event.pointerId)
    let next = historySwipeOffset(dx, 0, origin.offset)
    if ((next < 0 && !onDelete) || (next > 0 && !onContinue)) next = 0
    setOffset(next)
  }
  const up = () => {
    if (dragging.current) {
      suppressClick.current = true
      setOffset(snapHistorySwipe(offset.current))
    }
    start.current = null
    dragging.current = false
  }
  const click = () => {
    if (offset.current !== 0) setOffset(0)
  }

  return <div className="swipe-record">
    {onContinue && <div className="swipe-action swipe-action-continue" hidden={offsetLeft <= 0} aria-hidden={offsetLeft <= 0}>
      <button type="button" tabIndex={offsetLeft > 0 ? 0 : -1} onClick={event => { event.stopPropagation(); onContinue() }} aria-label="再次训练">
        <Play size={20} /><span>再次训练</span>
      </button>
    </div>}
    {onDelete && <div className="swipe-action swipe-action-delete" hidden={offsetLeft >= 0} aria-hidden={offsetLeft >= 0}>
      <button type="button" tabIndex={offsetLeft < 0 ? 0 : -1} onClick={event => { event.stopPropagation(); onDelete() }} aria-label="删除记录">
        <Trash2 size={20} /><span>删除</span>
      </button>
    </div>}
    <div
      className="swipe-record-surface"
      role="group"
      aria-label={label}
      tabIndex={0}
      style={{ transform: `translateX(${offsetLeft}px)`, touchAction: 'pan-y' }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => { start.current = null; dragging.current = false; setOffset(0) }}
      onClick={click}
      onClickCapture={event => {
        if (!suppressClick.current) return
        event.preventDefault()
        event.stopPropagation()
        suppressClick.current = false
      }}
      onKeyDown={event => {
        if (event.key === 'ArrowLeft' && onDelete) { event.preventDefault(); setOffset(-80) }
        else if (event.key === 'ArrowRight' && onContinue) { event.preventDefault(); setOffset(80) }
        else if (event.key === 'Escape') setOffset(0)
      }}
    >{children}</div>
  </div>
}
