import type { CSSProperties } from 'react'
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

/**
 * 日期 × 力训/有氧/休息点阵。小格只是数据标记，不冒充触控目标；
 * 选择日期用下方的 date input / 前后一天按钮。
 */
export default function BitmapGrid({ data, selectedKey, onSelect }: {
  data: TrendData
  selectedKey: string
  onSelect: (key: string) => void
}) {
  return <div className="trend-map">
    {data.sections.map(section => <section key={`${section.year}-${section.month}`} className={`trend-map-section${section.days.length === 7 ? ' is-week' : ''}`} style={{ '--days': section.days.length } as CSSProperties} aria-label={`${section.label}训练类型点阵`}>
      <h3>{section.label}</h3>
      <div className="trend-row trend-head">
        <small>日期</small>
        {section.days.map(day => <span
          key={day.key}
          className={`${day.key === selectedKey ? 'is-selected' : ''}${day.future ? ' is-future' : ''}`}
          data-day={day.key}
          onClick={() => onSelect(day.key)}
        >{dateLabel(section, day)}</span>)}
      </div>
      {ROWS.map(row => <div key={row.key} className="trend-row">
        <small>{row.label}</small>
        {section.days.map(day => {
          const on = day[row.key]
          const labels = trendDayLabels(day)
          return <span
            key={day.key}
            className={`trend-pixel${on ? ' is-on' : ''}${row.key === 'aerobic' ? ' is-aerobic' : ''}${day.key === selectedKey ? ' is-selected' : ''}${day.future ? ' is-future' : ''}`}
            data-key={day.key}
            title={`${section.month + 1}月${day.day}日 周${WEEKDAYS[day.weekday]} · ${labels.join(' / ')}`}
            aria-hidden="true"
          />
        })}
      </div>)}
    </section>)}
  </div>
}
