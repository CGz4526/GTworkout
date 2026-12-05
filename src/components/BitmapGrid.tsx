import type { TrendData } from '../lib/trendBitmap'
import { trendDayLabels } from '../lib/trendBitmap'

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

const CORNER_CLIP = { clipPath: 'polygon(0 0, 100% 0, 0 100%)' } as const

export default function BitmapGrid({ data, selectedKey, onSelect }: {
  data: TrendData
  selectedKey: string
  onSelect: (key: string) => void
}) {
  return (
    <div className="space-y-3">
      {data.sections.map(section => {
        const elapsedDays = section.days.filter(d => !d.future).length
        const trainedDays = section.days.filter(d => !d.future && (d.strength || d.aerobic)).length
        const pct = elapsedDays > 0 ? Math.round((trainedDays / elapsedDays) * 100) : 0
        const gridCols = section.days.length <= 7 ? 'grid-cols-7' : 'grid-cols-10'

        return (
          <section
            key={`${section.year}-${section.month}`}
            className="rounded-2xl bg-surface-0/70 border border-border/60 p-3 space-y-2.5"
            aria-label={`${section.label}训练打卡`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-baseline gap-2">
                <span className="text-xs font-semibold text-primary">{section.label}</span>
                <span className="text-[11px] text-muted tabular-nums">
                  {trainedDays}/{elapsedDays} 天 · {pct}%
                </span>
              </div>
              <div className="w-20 h-1.5 rounded-full bg-surface-2 overflow-hidden shrink-0">
                <div className="h-full rounded-full bg-teal-500/90 transition-all" style={{ width: `${pct}%` }} />
              </div>
            </div>

            <div className={`grid ${gridCols} gap-1.5`}>
              {section.days.map(day => {
                const labels = trendDayLabels(day)
                const isSelected = day.key === selectedKey
                const tone = day.future
                  ? 'bg-surface-2/25 border-transparent text-muted/30'
                  : day.strength
                    ? 'bg-teal-500/22 border-teal-500/40 text-teal-900 dark:text-teal-100 font-semibold'
                    : day.rest
                      ? 'bg-surface-2/75 border-transparent text-muted/80'
                      : 'bg-surface-1/85 border-border/50 text-secondary'

                return (
                  <button
                    key={day.key}
                    type="button"
                    disabled={day.future}
                    onClick={() => onSelect(day.key)}
                    title={`${section.month + 1}月${day.day}日 周${WEEKDAYS[day.weekday]} · ${labels.join(' / ')}`}
                    aria-label={`${section.month + 1}月${day.day}日 ${labels.join(' ')}`}
                    className={`relative overflow-hidden h-6 rounded-md border text-[10px] leading-none tabular-nums flex items-center justify-center transition ${tone} ${
                      isSelected ? 'ring-1.5 ring-primary ring-offset-1 ring-offset-surface-0' : ''
                    }`}
                  >
                    {!day.future && day.aerobic && (
                      <span
                        aria-hidden="true"
                        className="absolute top-0 left-0 w-2.5 h-2.5 bg-sky-500"
                        style={CORNER_CLIP}
                      />
                    )}
                    <span className="relative z-10">{day.day}</span>
                  </button>
                )
              })}
            </div>
          </section>
        )
      })}

      <div className="flex flex-wrap items-center gap-4 text-[11px] text-muted pt-0.5">
        <span className="inline-flex items-center gap-1.5">
          <i className="w-3 h-3 rounded-[4px] bg-teal-500/25 border border-teal-500/45 inline-block" />
          力量
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="relative overflow-hidden w-3 h-3 rounded-[4px] bg-surface-1 border border-border inline-block">
            <i className="absolute top-0 left-0 w-2 h-2 bg-sky-500 block" style={CORNER_CLIP} />
          </span>
          有氧（左上蓝角）
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="w-3 h-3 rounded-[4px] bg-surface-2 border border-border/60 inline-block" />
          休息
        </span>
      </div>
    </div>
  )
}
