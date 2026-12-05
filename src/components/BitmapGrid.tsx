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
                const tone = day.future
                  ? 'bg-surface-2/25 border-border/30 text-muted/35 opacity-45'
                  : day.strength
                    ? 'bg-teal-500/22 border-teal-500/50 text-teal-900 dark:text-teal-100 font-semibold'
                    : day.aerobic
                      ? 'bg-surface-1 border-sky-500/50 text-sky-700 dark:text-sky-300 font-semibold'
                      : day.rest
                        ? 'bg-surface-2/80 border-border/70 text-muted'
                        : 'bg-surface-1/65 border-border/45 text-muted/60'

                return (
                  <button
                    key={day.key}
                    type="button"
                    disabled={day.future}
                    onClick={() => onSelect(day.key)}
                    title={`${section.month + 1}月${day.day}日 周${WEEKDAYS[day.weekday]} · ${labels.join(' / ')}`}
                    aria-label={`${section.month + 1}月${day.day}日 ${labels.join(' ')}`}
                    className={`relative h-7 rounded-lg border text-[10px] leading-none tabular-nums flex items-center justify-center transition ${tone} ${
                      isSelected ? 'ring-1.5 ring-primary ring-offset-1 ring-offset-surface-0' : ''
                    }`}
                  >
                    <span>{day.day}</span>
                    {!day.future && day.aerobic && (
                      <span
                        aria-hidden="true"
                        className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-sky-500 text-white text-[7px] font-bold flex items-center justify-center shadow-xs"
                      >
                        氧
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </section>
        )
      })}

      <div className="flex flex-wrap items-center gap-3.5 text-[11px] text-muted pt-0.5">
        <span className="inline-flex items-center gap-1.5">
          <i className="w-3 h-3 rounded-[4px] bg-teal-500/22 border border-teal-500/50 inline-block" />
          力量日
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3.5 h-3.5 rounded-full bg-sky-500 text-white text-[8px] font-bold inline-flex items-center justify-center">氧</span>
          有氧角标（可与力量叠加）
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="w-3 h-3 rounded-[4px] bg-surface-2 border border-border inline-block" />
          休息
        </span>
      </div>
    </div>
  )
}
