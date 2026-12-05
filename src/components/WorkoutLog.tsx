import { useState } from 'react'
import { Minus, Plus, SlidersHorizontal } from 'lucide-react'
import type { SetRecord } from '../types'
import { hasProtectedTrailingSets, workoutSetNumber } from '../lib/workoutEntry'
import SheetFrame from './SheetFrame'
import SetCheck from './SetCheck'

type Field = 'weight' | 'reps'
type Props = {
  sets: SetRecord[]; selected: number; disabled: boolean; maxCount: number; plannedReps: number
  select: (i: number) => void; toggle: (i: number) => void
  edit: (i: number, field: Field, value?: number) => void
  wheel: (i: number, field: Field | 'rpe') => void; warmup: (i: number) => void
  remove: (i: number) => void; add: () => void; resize: (n: number) => void
}

function Entry({ value, field, label, disabled, select, change }: {
  value?: number; field: Field; label: string; disabled: boolean; select: () => void; change: (v?: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const [error, setError] = useState(false)
  const decimal = field === 'weight'
  return <label className="log-cell"><input aria-label={label} aria-invalid={error || undefined} disabled={disabled}
    inputMode={decimal ? 'decimal' : 'numeric'} enterKeyHint="done" placeholder="—" value={draft ?? value ?? ''}
    onFocus={e => { select(); setError(false); e.currentTarget.select() }}
    onChange={e => { const raw = e.target.value.replace(/[,，]/g, '.'); setDraft(raw)
      const valid = raw === '' || ((decimal ? /^\d*(?:\.\d{0,3})?$/ : /^\d+$/).test(raw) && Number.isFinite(Number(raw)) && Number(raw) >= (decimal ? 0 : 1) && Number(raw) <= (decimal ? 600 : 100))
      setError(!valid)
    }} onBlur={() => { if (draft === null || error) return; const n = draft === '' ? undefined : Number(draft); if (n !== value) change(n); setDraft(null) }}
    onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />{error && <small role="alert">{decimal ? '请输入 0–600 公斤，最多三位小数' : '请输入 1–100 的整数'}</small>}</label>
}

export default function WorkoutLog(p: Props) {
  const [details, detail] = useState<number | null>(null)
  const [target, count] = useState<number | null>(null)
  const group = details === null ? undefined : p.sets[details]
  const labelFor = (index: number) => {
    const set = p.sets[index]
    const number = workoutSetNumber(p.sets, index)
    return set?.warmup ? `热身第 ${number} 组` : `第 ${number} 组`
  }
  const blocked = target !== null && hasProtectedTrailingSets(p.sets, target, p.plannedReps)
  const [freshFrom, markFresh] = useState<number | null>(null)
  return <div className="workout-log"><div className="log-grid log-labels" aria-hidden="true"><span>组</span><span>重量 kg</span><span>次数</span><span>完成</span></div>
    {p.sets.map((s,i) => {
      const label = labelFor(i)
      const number = workoutSetNumber(p.sets, i)
      return <div key={s.id ?? `${i}:${s.weight ?? ''}:${s.reps ?? ''}:${s.warmup ? 1 : 0}`} className={`log-grid log-row${i === p.selected ? ' current' : ''}${freshFrom !== null && i >= freshFrom ? ' log-new' : ''}`}>
        <button type="button" className="log-number" disabled={p.disabled} aria-label={`${label}设置`} onClick={() => {p.select(i); detail(i)}}>{s.warmup ? `热${number}` : number}</button>
        {(['weight','reps'] as const).map(f => <Entry key={f} field={f} value={s[f]} label={`${label}${f === 'weight' ? '重量' : '次数'}`} disabled={p.disabled} select={() => p.select(i)} change={v => p.edit(i,f,v)} />)}
        <SetCheck checked={s.completed} disabled={p.disabled} label={`${label}${s.completed?'取消完成':'完成'}`} onClick={() => {p.select(i);p.toggle(i)}} />
      </div>
    })}
    <div className="log-actions"><button type="button" disabled={p.disabled || p.sets.length >= p.maxCount} onClick={() => {markFresh(p.sets.length);p.add()}}><Plus size={16}/>加一组</button><button type="button" disabled={p.disabled} onClick={() => count(p.sets.length)}><SlidersHorizontal size={16}/>调整组数</button></div>
    <SheetFrame open={target !== null} title="调整组数" onClose={() => count(null)}><div className="log-count"><button aria-label="减少一组" disabled={(target ?? 1)<=1 || p.sets.length === 0} onClick={() => count((target ?? 1)-1)}><Minus/></button><strong>{target} 组</strong><button aria-label="增加一组" disabled={(target ?? 0)>=p.maxCount} onClick={() => count((target ?? 0)+1)}><Plus/></button></div>
      <p role="status" className="lift-hint">{blocked ? '末尾有热身组或已录入的训练数据，请按组号逐组移除。' : `当前 ${p.sets.length} 组 → ${target ?? p.sets.length} 组`}</p><button className="lift-primary" disabled={blocked || target === null || target === p.sets.length} onClick={() => {if(target!==null && !blocked){markFresh(p.sets.length);p.resize(target);count(null)}}}>应用</button></SheetFrame>
    <SheetFrame open={!!group} title={details === null ? '组设置' : `${labelFor(details)}设置`} onClose={() => detail(null)}>{details!==null && group && <div className="more-links">{(['weight','reps','rpe'] as const).map((f,i)=><button key={f} className="more-link" onClick={()=>{detail(null);p.wheel(details,f)}}>{['重量选择器','次数选择器','RPE'][i]}<span>{group[f] ?? '—'}</span></button>)}<button className="more-link" onClick={()=>{p.warmup(details);detail(null)}}>{group.warmup?'改为工作组':'改为热身组'}</button><button className="more-link is-danger" onClick={()=>{detail(null);p.remove(details)}}>移除这一组</button></div>}</SheetFrame>
  </div>
}