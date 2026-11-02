import type { ReactNode } from 'react'

/** Compact visual field with a full-height label/hit row. Inputs retain their own validation. */
export function FormField({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return <label className={`editor-field ${className}`}><span>{label}</span>{children}</label>
}

export function CountControl({ value, label, minimum, maximum, onStep, minus, plus }: {
  value: number; label: string; minimum: number; maximum: number; onStep(delta: number): void
  minus: ReactNode; plus: ReactNode
}) {
  return <div className="count-control">
    <button type="button" disabled={value <= minimum} onClick={() => onStep(-1)} aria-label={`减少${label}`}><span>{minus}</span></button>
    <span className="tabular-nums">{value}</span>
    <button type="button" disabled={value >= maximum} onClick={() => onStep(1)} aria-label={`增加${label}`}><span>{plus}</span></button>
  </div>
}
