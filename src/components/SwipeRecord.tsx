import { useRef, useState, type ReactNode } from 'react'
import { Play } from './AppIcon'
import { Trash2 } from 'lucide-react'
import { historySwipeOffset, snapHistorySwipe } from '../lib/historySwipe'

/**
 * 历史卡片左右滑：右滑露出左侧「继续训练」，左滑露出右侧「删除」；
 * 拖拽时禁用 CSS transition 实现跟手 60/120fps 滑动，松手启用平滑回弹吸附。
 */
export default function SwipeRecord({ label, onContinue, onDelete, children }: {
  label: string
  onContinue?: () => void
  onDelete?: () => void
  children: ReactNode
}) {
  const [offsetLeft, setOffsetLeft] = useState(0)
  const [isDragging, setIsDragging] = useState(false)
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
    if (Math.abs(dx) < 6 && !dragging.current) return
    if (!dragging.current) {
      dragging.current = true
      setIsDragging(true)
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    let next = historySwipeOffset(dx, 0, origin.offset)
    if ((next < 0 && !onDelete) || (next > 0 && !onContinue)) next = 0
    setOffset(next)
  }

  const up = () => {
    if (dragging.current) {
      suppressClick.current = true
      setIsDragging(false)
      setOffset(snapHistorySwipe(offset.current))
    }
    start.current = null
    dragging.current = false
  }

  const cancel = () => {
    start.current = null
    dragging.current = false
    setIsDragging(false)
    setOffset(0)
  }

  const click = () => {
    if (offset.current !== 0) setOffset(0)
  }

  const leftProgress = Math.min(1, Math.max(0, offsetLeft / 80))
  const rightProgress = Math.min(1, Math.max(0, -offsetLeft / 80))

  return (
    <div className="relative rounded-2xl overflow-hidden">
      {onContinue && (
        <div
          className="absolute left-0 inset-y-0 w-20 pr-1.5 flex items-stretch"
          style={{
            opacity: leftProgress,
            pointerEvents: leftProgress > 0.5 ? 'auto' : 'none',
            transition: isDragging ? 'none' : 'opacity 200ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          <button
            type="button"
            tabIndex={leftProgress > 0.5 ? 0 : -1}
            onClick={event => { event.stopPropagation(); setOffset(0); onContinue() }}
            aria-label="继续训练"
            className="w-full rounded-2xl bg-teal-600 text-white flex flex-col items-center justify-center gap-1 text-[11px] font-semibold shadow-xs active:scale-95 transition"
          >
            <Play size={15} fill="currentColor" />
            <span>继续训练</span>
          </button>
        </div>
      )}

      {onDelete && (
        <div
          className="absolute right-0 inset-y-0 w-20 pl-1.5 flex items-stretch"
          style={{
            opacity: rightProgress,
            pointerEvents: rightProgress > 0.5 ? 'auto' : 'none',
            transition: isDragging ? 'none' : 'opacity 200ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          <button
            type="button"
            tabIndex={rightProgress > 0.5 ? 0 : -1}
            onClick={event => { event.stopPropagation(); setOffset(0); onDelete() }}
            aria-label="删除记录"
            className="w-full rounded-2xl bg-red-500 text-white flex flex-col items-center justify-center gap-1 text-[11px] font-semibold shadow-xs active:scale-95 transition"
          >
            <Trash2 size={15} />
            <span>删除</span>
          </button>
        </div>
      )}

      <div
        className="relative z-10 outline-none focus:outline-none"
        role="group"
        aria-label={label}
        tabIndex={0}
        style={{
          transform: `translate3d(${offsetLeft}px, 0, 0)`,
          transition: isDragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
          willChange: isDragging ? 'transform' : 'auto',
          touchAction: 'pan-y',
        }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={cancel}
        onClick={click}
        onClickCapture={event => {
          if (suppressClick.current) {
            event.preventDefault()
            event.stopPropagation()
            suppressClick.current = false
            return
          }
          if (offset.current !== 0) {
            event.preventDefault()
            event.stopPropagation()
            setOffset(0)
          }
        }}
        onKeyDown={event => {
          if (event.key === 'ArrowLeft' && onDelete) { event.preventDefault(); setOffset(-80) }
          else if (event.key === 'ArrowRight' && onContinue) { event.preventDefault(); setOffset(80) }
          else if (event.key === 'Escape') setOffset(0)
        }}
      >
        {children}
      </div>
    </div>
  )
}
