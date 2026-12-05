import { useMemo, useState } from 'react'
import { Check } from 'lucide-react'
import type { WorkoutSession } from '../types'
import { computeAchievements, type AchievementItem, type BadgeTier } from '../lib/achievements'
import SheetFrame from './SheetFrame'

const TIER_STYLES: Record<BadgeTier, { card: string; pill: string; bar: string; ring: string }> = {
  locked: {
    card: 'bg-surface-0/60 border-border/70 opacity-80',
    pill: 'bg-surface-2 text-muted',
    bar: 'bg-muted/45',
    ring: 'ring-black/5',
  },
  bronze: {
    card: 'bg-surface-0 border-amber-700/35',
    pill: 'bg-amber-700/15 text-amber-800 dark:text-amber-300',
    bar: 'bg-amber-700',
    ring: 'ring-amber-700/35',
  },
  silver: {
    card: 'bg-surface-0 border-slate-400/50',
    pill: 'bg-slate-400/20 text-slate-700 dark:text-slate-200',
    bar: 'bg-slate-500',
    ring: 'ring-slate-400/50',
  },
  gold: {
    card: 'bg-surface-0 border-amber-400/70 shadow-xs',
    pill: 'bg-amber-400/20 text-amber-700 dark:text-amber-300',
    bar: 'bg-amber-500',
    ring: 'ring-amber-400/60',
  },
  platinum: {
    card: 'bg-surface-0 border-teal-500/70 shadow-sm',
    pill: 'bg-teal-500/20 text-teal-700 dark:text-teal-300',
    bar: 'bg-teal-500',
    ring: 'ring-teal-500/60',
  },
}

export default function AchievementWall({ sessions }: { sessions: WorkoutSession[] }) {
  const summary = useMemo(() => computeAchievements(sessions), [sessions])
  const [active, setActive] = useState<AchievementItem | null>(null)

  return (
    <section className="spotlight-card p-4 space-y-3" aria-labelledby="achievements-title">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 id="achievements-title" className="text-sm font-semibold text-primary">荣誉徽章</h2>
          <p className="text-xs text-muted">
            已进化 {summary.totalTierLevels}/{summary.maxTierLevels} 阶
            {summary.currentStreakWeeks > 0 ? ` · 已连续 ${summary.currentStreakWeeks} 周开练` : ''}
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-accent-soft text-accent-light text-xs font-semibold tabular-nums">
          {summary.unlockedCount}/{summary.items.length} 点亮
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2.5">
        {summary.items.map(badge => {
          const style = TIER_STYLES[badge.tier]
          return (
            <button
              key={badge.id}
              type="button"
              onClick={() => setActive(badge)}
              className={`rounded-2xl border p-2.5 flex flex-col items-center text-center gap-1.5 transition active:scale-[0.97] ${style.card}`}
            >
              <div className="relative">
                <div className={`w-15 h-15 rounded-2xl bg-white flex items-center justify-center overflow-hidden shadow-xs ring-2 ${style.ring}`}>
                  <img
                    src={badge.image}
                    alt={badge.title}
                    loading="lazy"
                    className={`w-full h-full object-contain transition ${
                      badge.unlocked ? 'scale-105' : 'grayscale opacity-35'
                    }`}
                  />
                </div>
                <span className={`absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-full text-[9px] font-semibold whitespace-nowrap leading-none shadow-xs ${style.pill}`}>
                  {badge.tierLabel}
                </span>
              </div>
              <strong className="text-xs font-semibold text-primary leading-tight mt-1">{badge.title}</strong>
              <div className="w-full pt-0.5 space-y-1">
                <div className="h-1 w-full rounded-full bg-surface-2 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${style.bar}`}
                    style={{ width: `${Math.round(badge.progress * 100)}%` }}
                  />
                </div>
                <span className="block text-[10px] text-muted tabular-nums truncate">
                  {badge.progressLabel}
                </span>
              </div>
            </button>
          )
        })}
      </div>

      <SheetFrame
        open={active !== null}
        title={active ? `${active.title} · 徽章进化` : '徽章进化'}
        onClose={() => setActive(null)}
      >
        {active && (
          <div className="space-y-4">
            <div className="flex items-center gap-4 rounded-2xl bg-surface-0 border border-border p-3.5">
              <div className={`w-20 h-20 rounded-2xl bg-white flex items-center justify-center overflow-hidden shrink-0 ring-2 ${TIER_STYLES[active.tier].ring}`}>
                <img
                  src={active.image}
                  alt={active.title}
                  className={`w-full h-full object-contain ${active.unlocked ? '' : 'grayscale opacity-40'}`}
                />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2">
                  <strong className="text-base font-semibold text-primary">{active.title}</strong>
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${TIER_STYLES[active.tier].pill}`}>
                    {active.tierLabel}
                  </span>
                </div>
                <p className="text-xs text-secondary">{active.subtitle} · 当前 <b className="text-primary tabular-nums">{active.valueLabel}</b></p>
                <p className="text-xs text-accent-light font-medium">{active.remainingLabel}</p>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted">进化阶梯（青铜 → 白银 → 黄金 → 铂金）</p>
              <div className="grid grid-cols-2 gap-2">
                {active.tiers.map((step, idx) => {
                  const st = TIER_STYLES[step.tier]
                  return (
                    <div
                      key={step.tier}
                      className={`rounded-xl border p-3 flex items-center justify-between gap-2 ${
                        step.reached ? `${st.card}` : 'bg-surface-0/40 border-border/60 opacity-65'
                      }`}
                    >
                      <div>
                        <span className={`inline-block px-1.5 py-0.5 rounded-full text-[10px] font-semibold ${st.pill}`}>
                          Lv.{idx + 1} {step.label}
                        </span>
                        <strong className="block text-sm font-semibold text-primary tabular-nums mt-1">
                          {step.target} {active.unit}
                        </strong>
                      </div>
                      {step.reached ? (
                        <span className="w-6 h-6 rounded-full bg-accent text-white inline-flex items-center justify-center shrink-0">
                          <Check size={13} />
                        </span>
                      ) : (
                        <span className="text-[11px] text-muted shrink-0">未达</span>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )}
      </SheetFrame>
    </section>
  )
}
