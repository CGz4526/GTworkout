import { useMemo } from 'react'
import type { Exercise, WorkoutSession } from '../types'
import { computeMuscleRecovery, type MuscleRecoveryItem } from '../lib/muscleRecovery'

const STATUS_STYLE: Record<MuscleRecoveryItem['status'], { bar: string; text: string }> = {
  ready: { bar: 'bg-teal-500', text: 'text-teal-700 dark:text-teal-300' },
  recovering: { bar: 'bg-amber-500', text: 'text-amber-700 dark:text-amber-300' },
  fatigued: { bar: 'bg-rose-500', text: 'text-rose-600 dark:text-rose-400' },
}

export default function MuscleRecoveryCard({
  sessions,
  exercises,
}: {
  sessions: WorkoutSession[]
  exercises: Exercise[]
}) {
  const recovery = useMemo(() => computeMuscleRecovery(sessions, exercises), [sessions, exercises])

  return (
    <section className="spotlight-card p-4 space-y-3" aria-labelledby="recovery-title">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 id="recovery-title" className="text-sm font-semibold text-primary">肌群恢复度</h2>
          <p className="text-xs text-muted">
            {recovery.recommended.length > 0
              ? `今日推荐：${recovery.recommended.join(' · ')}`
              : '近期训练强度较高，建议适当休息'}
          </p>
        </div>
        <span className="text-[11px] text-muted">基于近 72 小时</span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {recovery.items.map(item => {
          const style = STATUS_STYLE[item.status]
          return (
            <div key={item.group} className="rounded-2xl bg-surface-0 border border-border/80 p-2.5 space-y-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-white ring-1 ring-black/5 overflow-hidden shrink-0 flex items-center justify-center">
                  <img src={item.image} alt={item.group} className="w-full h-full object-contain" loading="lazy" />
                </div>
                <div className="min-w-0">
                  <strong className="block text-xs font-semibold text-primary leading-tight">{item.group}</strong>
                  <span className={`block text-[11px] font-semibold tabular-nums ${style.text}`}>
                    {item.freshness}%
                  </span>
                </div>
              </div>
              <div className="space-y-1">
                <div className="h-1.5 w-full rounded-full bg-surface-2 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${style.bar}`}
                    style={{ width: `${item.freshness}%` }}
                  />
                </div>
                <span className="block text-[10px] text-muted leading-none">{item.statusLabel}</span>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
