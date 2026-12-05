import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronRight } from './AppIcon'
import { useWorkspace } from '../data/useWorkspace'

const formatClock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return h > 0
    ? `${h}:${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`
    : `${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`
}

export default function ActiveMiniBar() {
  const navigate = useNavigate()
  const { sessions } = useWorkspace()
  const active = sessions.find(s => !s.finished)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!active?.id) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [active?.id])

  if (!active) return null

  const done = active.exercises.reduce((sum, ex) => sum + ex.sets.filter(s => s.completed).length, 0)
  const total = active.exercises.reduce((sum, ex) => sum + ex.sets.length, 0)
  const elapsed = active.startTime ? Math.max(0, Math.floor((now - active.startTime) / 1000)) : 0

  return (
    <button
      type="button"
      onClick={() => navigate(`/session/${active.id}`)}
      className="glass-dock w-full px-3.5 py-2.5 rounded-2xl flex items-center justify-between text-xs transition active:scale-[0.99]"
    >
      <span className="flex items-center gap-2 min-w-0">
        <span className="w-2 h-2 rounded-full bg-accent animate-pulse shrink-0" />
        <span className="font-semibold text-primary truncate">{active.templateName?.trim() || '自由训练'}</span>
        <span className="text-secondary tabular-nums shrink-0">{formatClock(elapsed)} · {done}/{total} 组</span>
      </span>
      <span className="inline-flex items-center gap-0.5 text-accent-light font-semibold shrink-0 ml-2">
        继续 <ChevronRight size={14} />
      </span>
    </button>
  )
}
