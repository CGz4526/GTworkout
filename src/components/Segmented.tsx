import type { CSSProperties, ReactNode } from 'react'

export interface SegmentItem { value: string; label: string; icon?: ReactNode }

/** Rubber Segment 效果：底片滑动 + 轻微回弹，160ms；等宽槽位，文字不位移。 */
export default function Segmented({ items, value, onChange, label }: {
  items: SegmentItem[]
  value: string
  onChange: (value: string) => void
  label: string
}) {
  const index = Math.max(0, items.findIndex(item => item.value === value))
  const move = (delta: number) => {
    const next = Math.min(items.length - 1, Math.max(0, index + delta))
    if (next !== index) onChange(items[next].value)
  }
  return <div
    className="segmented"
    role="radiogroup"
    aria-label={label}
    style={{ '--segments': items.length } as CSSProperties}
    onKeyDown={event => {
      if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') { event.preventDefault(); move(-1) }
      else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') { event.preventDefault(); move(1) }
      else if (event.key === 'Home') { event.preventDefault(); onChange(items[0].value) }
      else if (event.key === 'End') { event.preventDefault(); onChange(items[items.length - 1].value) }
    }}
  >
    <span className="segmented-thumb" aria-hidden="true" style={{ transform: `translateX(${index * 100}%)` }} />
    {items.map((item, itemIndex) => <button
      key={item.value}
      type="button"
      role="radio"
      aria-checked={itemIndex === index}
      tabIndex={itemIndex === index ? 0 : -1}
      className={`segmented-item${itemIndex === index ? ' is-active' : ''}`}
      onClick={() => onChange(item.value)}
    >{item.icon}{item.label}</button>)}
  </div>
}
