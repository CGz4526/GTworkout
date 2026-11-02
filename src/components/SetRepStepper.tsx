import { Minus } from 'lucide-react'
import { Plus } from './AppIcon'
import { CountControl } from './FormControls'
import type { CountField } from '../lib/template'

export function CountStepper({ value, label, minimum, maximum, onStep }: {
  value: number; label: string; minimum: number; maximum: number; onStep: (delta: number) => void
}) {
  return <div className="count-field">
    <span className="count-label">{label}</span>
    <CountControl value={value} label={label} minimum={minimum} maximum={maximum} onStep={onStep} minus={<Minus size={14}/>} plus={<Plus size={14}/>} />
  </div>
}

export interface SetRepStepperProps {
  sets: number
  reps: number
  onStep: (field: CountField, delta: number) => void
  className?: string
}

export default function SetRepStepper({ sets, reps, onStep, className = '' }: SetRepStepperProps) {
  return <div className={`set-rep-fields ${className}`}>
    <CountStepper value={sets} label="工作组" minimum={1} maximum={20} onStep={d => onStep('defaultSets', d)} />
    <CountStepper value={reps} label="次数" minimum={1} maximum={100} onStep={d => onStep('defaultReps', d)} />
  </div>
}
