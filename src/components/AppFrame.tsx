import { useEffect, useRef, type ReactNode } from 'react'
import BottomNav from './BottomNav'
import OngoingRest from './OngoingRest'

/** 应用外壳：全站聚光灯微交互 + 悬浮胶囊导航 + 全局休息条。 */
export default function AppFrame({ children, focus = false, className = '' }: {
  children: ReactNode
  focus?: boolean
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = ref.current
    if (!root) return
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      const cards = root.querySelectorAll<HTMLElement>('.spotlight-card')
      cards.forEach(card => {
        const rect = card.getBoundingClientRect()
        card.style.setProperty('--mx', `${e.clientX - rect.left}px`)
        card.style.setProperty('--my', `${e.clientY - rect.top}px`)
      })
    }
    root.addEventListener('pointermove', onMove, { passive: true })
    return () => root.removeEventListener('pointermove', onMove)
  }, [])

  return (
    <div ref={ref} className={`app-frame${focus ? ' is-focus' : ''} ${className}`.trim()}>
      {children}
      {!focus && <BottomNav />}
      <OngoingRest />
    </div>
  )
}
