import type { TrendData, TrendDay } from '../lib/trendBitmap'
import { trendDayLabels } from '../lib/trendBitmap'

const ROWS = [
  { key: 'strength', label: '力训' },
  { key: 'aerobic', label: '有氧' },
] as const

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

const dateLabel = (section: { days: TrendDay[] }, day: TrendDay) => {
  if (section.days.length === 7) return String(day.day)
  const last = section.days[section.days.length - 1]?.day
  return [1, 5, 10, 15, 20, 25, last].includes(day.day) ? String(day.day) : ''
}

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
        return (
        <section key={`${section.year}-${section.month}`} className="space-y-1.5" aria-label={`${section.label}训练类型点阵`}>
          <div className="flex items-center justify-between text-xs text-muted">
            <span className="font-medium text-secondary">{section.label}</span>
            <span className="tabular-nums text-[11px] text-muted">{trainedDays}/{elapsedDays} 天</span>
          </div>

          <div className="overflow-x-auto no-scrollbar pb-1">
            <div className="inline-flex flex-col gap-1.5 min-w-full">
              <div className="flex items-center gap-1">
                <span className="w-7 shrink-0 text-[10px] text-muted">日</span>
                <div className="flex gap-1 flex-1">
                  {section.days.map(day => {
                    const text = dateLabel(section, day)
                    return (
                      <button
                        key={day.key}
                        type="button"
                        onClick={() => !day.future && onSelect(day.key)}
                        className={`w-3.5 h-3.5 shrink-0 text-[9px] leading-none flex items-center justify-center rounded ${
                          day.key === selectedKey ? 'text-accent font-bold' : 'text-muted'
                        } ${day.future ? 'opacity-30' : ''}`}
                      >
                        {text}
                      </button>
                    )
                  })}
                </div>
              </div>

              {ROWS.map(row => (
                <div key={row.key} className="flex items-center gap-1">
                  <span className="w-7 shrink-0 text-[10px] text-muted">{row.label}</span>
                  <div className="flex gap-1 flex-1">
                    {section.days.map(day => {
                      const on = day[row.key]
                      const labels = trendDayLabels(day)
                      const isSelected = day.key === selectedKey
                      const colorClass = day.future
                        ? 'bg-surface-2/30 border border-border/40 opacity-30'
                        : on
                          ? row.key === 'aerobic'
                            ? 'bg-sky-500/25 border border-sky-500/50 shadow-[0_0_8px_rgba(14,165,233,0.18)] backdrop-blur-sm'
                            : 'bg-teal-500/25 border border-teal-500/50 shadow-[0_0_8px_rgba(20,184,166,0.18)] backdrop-blur-sm'
                          : 'bg-surface-2/60 border border-border/60'

                      return (
                        <button
                          key={day.key}
                          type="button"
                          disabled={day.future}
                          onClick={() => onSelect(day.key)}
                          title={`${section.month + 1}月${day.day}日 周${WEEKDAYS[day.weekday]} · ${labels.join(' / ')}`}
                          aria-label={`${section.month + 1}月${day.day}日 ${labels.join(' ')}`}
                          className={`w-3.5 h-3.5 shrink-0 rounded-[4px] transition ${colorClass} ${
                            isSelected ? 'ring-1.5 ring-primary ring-offset-1 ring-offset-surface-1' : ''
                          }`}
                        />
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
        )
      })}

      <div className="flex items-center gap-3 text-[11px] text-muted pt-1">
        <span className="inline-flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-[3px] bg-teal-500/25 border border-teal-500/50 inline-block" /> 力训</span>
        <span className="inline-flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-[3px] bg-sky-500/25 border border-sky-500/50 inline-block" /> 有氧</span>
        <span className="inline-flex items-center gap-1.5"><i className="w-2.5 h-2.5 rounded-[3px] bg-surface-2/60 border border-border/60 inline-block" /> 无记录</span>
      </div>
    </div>
  )
}
