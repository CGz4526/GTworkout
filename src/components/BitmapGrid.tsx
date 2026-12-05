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
            className="rounded-2xl bg-surface-0/75 border border-border/70 p-3 space-y-2.5"
            aria-label={`${section.label}训练打卡`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-primary">{section.label}</span>
                <span className="px-2 py-0.5 rounded-full bg-surface-2 text-[10px] font-medium text-secondary tabular-nums">
                  {trainedDays}/{elapsedDays} 天 · {pct}%
                </span>
              </div>
              <div className="w-20 h-1.5 rounded-full bg-surface-2 overflow-hidden shrink-0">
                <div className="h-full rounded-full bg-teal-500 transition-all" style={{ width: `${pct}%` }} />
              </div>
            </div>

            <div className={`grid ${gridCols} gap-1.5`}>
              {section.days.map(day => {
                const labels = trendDayLabels(day)
                const isSelected = day.key === selectedKey
                const both = day.strength && day.aerobic
                const tone = day.future
                  ? 'bg-surface-2/25 border-border/30 text-muted/35 opacity-45'
                  : both
                    ? 'bg-amber-500/20 border-amber-500/50 text-amber-800 dark:text-amber-200 font-semibold'
                    : day.strength
                      ? 'bg-teal-500/20 border-teal-500/45 text-teal-800 dark:text-teal-200 font-semibold'
                      : day.aerobic
                        ? 'bg-sky-500/20 border-sky-500/45 text-sky-800 dark:text-sky-200 font-semibold'
                        : day.rest
                          ? 'bg-surface-2/85 border-border text-muted'
                          : 'bg-surface-1/75 border-border/50 text-muted/65'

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

      <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted pt-0.5">
        <span className="inline-flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-[4px] bg-teal-500/25 border border-teal-500/50 inline-block" /> 仅力量</span>
        <span className="inline-flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-[4px] bg-sky-500/25 border border-sky-500/50 inline-block" /> 仅有氧</span>
        <span className="inline-flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-[4px] bg-amber-500/25 border border-amber-500/50 inline-block" /> 力+氧</span>
        <span className="inline-flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-[4px] bg-surface-2 border border-border inline-block" /> 休息</span>
      </div>
    </div>
  )
}
