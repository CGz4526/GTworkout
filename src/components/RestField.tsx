import { useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { ChevronRight, Timer } from './AppIcon'
import SheetFrame from './SheetFrame'
import { clampRestSeconds, formatRest, MAX_REST_SECONDS, MIN_REST_SECONDS } from '../lib/rest'

const REST_PRESETS = [60, 90, 120, 150, 180, 240]

export interface RestFieldProps {
  value: number
  overridden: boolean
  onChange: (seconds: number) => void
  onReset?: () => void
  className?: string
}

export default function RestField({ value, overridden, onChange, onReset, className = '' }: RestFieldProps) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`组间歇，当前 ${formatRest(value)}`}
        className={`rest-field w-full flex items-center gap-2.5 text-left ${className}`}
      >
        <Timer size={14} className="text-muted shrink-0" />
        <span className="text-sm text-secondary shrink-0">组间歇</span>
        {!overridden && <span className="text-xs text-muted truncate">跟随动作库</span>}
        <span className="ml-auto text-primary text-sm font-medium tabular-nums shrink-0">{formatRest(value)}</span>
        <ChevronRight size={14} className="text-muted shrink-0 -mr-0.5" />
      </button>

      <SheetFrame open={open} title="设置组间休息" onClose={() => setOpen(false)}>
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-2xl bg-surface-0 border border-border p-4">
            <button
              type="button"
              className="ui-icon-button"
              disabled={value <= MIN_REST_SECONDS}
              onClick={() => onChange(clampRestSeconds(value - 15))}
              aria-label="减少 15 秒"
            >
              <Minus size={16} />
            </button>
            <strong className="text-2xl font-semibold tabular-nums">{formatRest(value)}</strong>
            <button
              type="button"
              className="ui-icon-button"
              disabled={value >= MAX_REST_SECONDS}
              onClick={() => onChange(clampRestSeconds(value + 15))}
              aria-label="增加 15 秒"
            >
              <Plus size={16} />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {REST_PRESETS.map(sec => (
              <button
                key={sec}
                type="button"
                onClick={() => { onChange(sec); setOpen(false) }}
                className={`h-10 rounded-xl text-xs font-medium border transition ${
                  value === sec
                    ? 'bg-action text-on-action border-transparent font-semibold'
                    : 'bg-surface-2 text-primary border-border'
                }`}
              >
                {formatRest(sec)}
              </button>
            ))}
          </div>

          {onReset && (
            <button
              type="button"
              className="ui-secondary w-full"
              onClick={() => { onReset(); setOpen(false) }}
            >
              恢复跟随动作库默认
            </button>
          )}
        </div>
      </SheetFrame>
    </>
  )
}
