import { useState } from 'react'
import { Delete, X } from 'lucide-react'
import { MAX_RPE, MIN_RPE } from '../types'

type Field = 'weight' | 'reps' | 'rpe'

const FIELD_META: Record<Field, { title: string; unit: string; min: number; max: number; decimal: boolean; steps: number[] }> = {
  weight: { title: '重量', unit: 'kg', min: 0, max: 600, decimal: true, steps: [-5, -2.5, 2.5, 5] },
  reps: { title: '次数', unit: '次', min: 1, max: 100, decimal: false, steps: [-2, -1, 1, 2] },
  rpe: { title: '主观用力 RPE', unit: '', min: MIN_RPE, max: MAX_RPE, decimal: true, steps: [] },
}

const RPE_VALUES = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10]

export default function NumericKeypadSheet({ field, value, onConfirm, onNext, nextLabel, onClose }: {
  field: Field
  value?: number
  onConfirm: (next?: number) => void
  onNext?: (next?: number) => void
  nextLabel?: string
  onClose: () => void
}) {
  const meta = FIELD_META[field]
  const [draft, setDraft] = useState<string>(() => (value !== undefined && Number.isFinite(value) ? String(value) : ''))
  const [fresh, setFresh] = useState<boolean>(() => value !== undefined && Number.isFinite(value))

  const parsed = draft === '' ? undefined : Number(draft)
  const valid =
    parsed === undefined ||
    (Number.isFinite(parsed) &&
      parsed >= meta.min &&
      parsed <= meta.max &&
      (meta.decimal || Number.isInteger(parsed)))

  const applyStep = (delta: number) => {
    setFresh(false)
    const base = parsed !== undefined && Number.isFinite(parsed) ? parsed : 0
    const next = Math.min(meta.max, Math.max(meta.min, Math.round((base + delta) * 1000) / 1000))
    setDraft(String(next))
  }

  const pressKey = (key: string) => {
    if (key === 'clear') {
      setFresh(false)
      setDraft('')
      return
    }
    if (key === 'back') {
      setFresh(false)
      setDraft(prev => prev.slice(0, -1))
      return
    }
    if (key === '.') {
      if (!meta.decimal) return
      if (fresh) {
        setFresh(false)
        setDraft('0.')
        return
      }
      if (draft.includes('.')) return
      setDraft(prev => (prev === '' ? '0.' : `${prev}.`))
      return
    }
    if (fresh) {
      setFresh(false)
      setDraft(key)
      return
    }
    setDraft(prev => {
      if (prev === '0') return key
      const candidate = `${prev}${key}`
      const num = Number(candidate)
      if (!Number.isFinite(num) || num > meta.max) return prev
      if (meta.decimal && /\.\d{4,}$/.test(candidate)) return prev
      return candidate
    })
  }

  const commit = (override?: number) => {
    if (override !== undefined) {
      onConfirm(override)
      onClose()
      return
    }
    if (!valid) return
    onConfirm(parsed)
    onClose()
  }

  return (
    <div className="gt-keypad-backdrop" onClick={event => { if (event.target === event.currentTarget) onClose() }}>
      <div className="gt-keypad-panel" role="dialog" aria-modal="true" aria-label={meta.title}>
        <div className="gt-keypad-head">
          <strong className="text-base font-bold text-primary">{meta.title}</strong>
          <button type="button" className="gt-icon-btn" aria-label="关闭键盘" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {field === 'rpe' ? (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              {RPE_VALUES.map(item => (
                <button
                  key={item}
                  type="button"
                  className={`gt-keypad-key ${value === item ? 'ring-2 ring-accent text-accent-light' : ''}`}
                  onClick={() => commit(item)}
                >
                  {item}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="gt-dock-sec w-full"
              onClick={() => { onConfirm(undefined); onClose() }}
            >
              清除 RPE
            </button>
          </div>
        ) : (
          <>
            <div className="gt-keypad-display">
              <strong>{draft || '—'}</strong>
              <span>{meta.unit}{!valid ? '（超出范围）' : ''}</span>
            </div>

            <div className="gt-keypad-steps">
              {meta.steps.map(step => (
                <button key={step} type="button" className="gt-keypad-step" onClick={() => applyStep(step)}>
                  {step > 0 ? `+${step}` : step}
                </button>
              ))}
            </div>

            <div className="gt-keypad-grid">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', meta.decimal ? '.' : 'clear', '0', 'back'].map(key => (
                <button
                  key={key}
                  type="button"
                  className="gt-keypad-key"
                  aria-label={key === 'back' ? '退格' : key === 'clear' ? '清空' : key}
                  onClick={() => pressKey(key)}
                >
                  {key === 'back' ? <Delete size={20} className="mx-auto" /> : key === 'clear' ? '清空' : key}
                </button>
              ))}
            </div>

            <div className="mt-2.5 flex gap-2">
              <button type="button" className="gt-dock-sec px-3.5" onClick={() => pressKey('clear')}>清空</button>
              {onNext && nextLabel ? (
                <>
                  <button type="button" className="gt-dock-sec flex-1" disabled={!valid} onClick={() => commit()}>
                    确认
                  </button>
                  <button
                    type="button"
                    className="gt-keypad-confirm"
                    disabled={!valid}
                    onClick={() => {
                      if (!valid) return
                      onNext(parsed)
                    }}
                  >
                    {nextLabel}
                  </button>
                </>
              ) : (
                <button type="button" className="gt-keypad-confirm" disabled={!valid} onClick={() => commit()}>
                  确认
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
