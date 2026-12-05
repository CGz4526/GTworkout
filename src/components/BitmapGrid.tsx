import type { TrendData } from '../lib/trendBitmap'
import { trendDayLabels } from '../lib/trendBitmap'

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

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
                const both = day.strength && day.aerobic
                const tone = day.future
                  ? 'bg-surface-2/25 border-transparent text-muted/30'
                  : both
                    ? 'bg-gradient-to-br from-teal-500/28 via-teal-500/18 to-sky-500/32 border-teal-500/35 text-primary font-semibold'
                    : day.strength
                      ? 'bg-teal-500/20 border-teal-500/35 text-teal-900 dark:text-teal-100 font-semibold'
                      : day.aerobic
                        ? 'bg-sky-500/20 border-sky-500/35 text-sky-900 dark:text-sky-100 font-semibold'
                        : day.rest
                          ? 'bg-surface-2/70 border-transparent text-muted/80'
                          : 'bg-surface-1/75 border-border/40 text-muted/55'

                return (
                  <button
                    key={day.key}
                    type="button"
                    disabled={day.future}
                    onClick={() => onSelect(day.key)}
                    title={`${section.month + 1}月${day.day}日 周${WEEKDAYS[day.weekday]} · ${labels.join(' / ')}`}
                    aria-label={`${section.month + 1}月${day.day}日 ${labels.join(' ')}`}
                    className={`h-6 rounded-lg border text-[10px] leading-none tabular-nums flex items-center justify-center transition ${tone} ${
                      isSelected ? 'ring-1.5 ring-primary ring-offset-1 ring-offset-surface-0' : ''
                    }`}
                  >
                    {day.day}
                  </button>
                )
              })}
            </div>
          </section>
        )
      })}

      <div className="flex flex-wrap items-center gap-4 text-[11px] text-muted pt-0.5">
        <span className="inline-flex items-center gap-1.5">
          <i className="w-2.5 h-2.5 rounded-full bg-teal-500 inline-block" />
          力量
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="w-2.5 h-2.5 rounded-full bg-sky-500 inline-block" />
          有氧
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="w-2.5 h-2.5 rounded-full bg-gradient-to-br from-teal-500 to-sky-500 inline-block" />
          力+氧
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="w-2.5 h-0.5 rounded-full bg-muted/60 inline-block" />
          休息
        </span>
      </div>
    </div>
  )
}
