import { useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from './AppIcon'
import type { WeekDay } from '../lib/week'

export interface WeekStripProps {
  days: WeekDay[]
  /** 带翻页时的周期标签，例如「本周」「10/19–10/25」。 */
  label?: string
  current?: boolean
  onPrev?: () => void
  onNext?: () => void
  onCurrent?: () => void
}

/** 七日训练条；点某一天进历史当日。训练日圆点，今天实心底，未来禁用。 */
export default function WeekStrip({ days, label, current = true, onPrev, onNext, onCurrent }: WeekStripProps) {
  const navigate = useNavigate()
  const paging = Boolean(onPrev || onNext)
  return <div className="week-strip-wrap">
    {paging && <div className="week-strip-head">
      <button type="button" aria-label="上一周" onClick={onPrev}><ChevronLeft size={16} /></button>
      <button type="button" className="week-strip-label" title={current ? '当前周' : '回到本周'} aria-label={`当前显示${label ?? '本周'}`} onClick={onCurrent}>{label ?? '本周'}</button>
      <button type="button" aria-label="下一周" disabled={current} onClick={onNext}><ChevronRight size={16} /></button>
    </div>}
    <div className="week-strip" aria-label={label ? `${label}训练` : '本周训练'}>
      {days.map(day => <button
        key={day.key}
        type="button"
        disabled={day.future}
        className={`week-day${day.trained ? ' is-trained' : ''}${day.today ? ' is-today' : ''}${day.future ? ' is-future' : ''}`}
        aria-label={`周${day.label} ${day.date} 日${day.trained ? '，已训练' : day.future ? '，未来' : '，未训练'}`}
        onClick={() => navigate(`/history?from=${day.key}&to=${day.key}`)}
      >
        <span>{day.label}</span>
        <b>{day.date}</b>
        <i aria-hidden="true" />
      </button>)}
    </div>
  </div>
}
