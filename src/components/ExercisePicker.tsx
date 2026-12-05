import { useEffect, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { X, Plus, ChevronRight } from './AppIcon'
import { bodyPartMeta, partLabel } from '../lib/bodyParts'
import { exerciseParts, exerciseUsage, selectExercises } from '../lib/exerciseSelection'
import { useWorkspace } from '../data/useWorkspace'
import type { Exercise } from '../types'

export default function ExercisePicker({ exercises, title = '添加动作', initialPart, onSelect, onClose, onCreate, selectedIds = [] }: {
  exercises: Exercise[]; title?: string; initialPart?: string; selectedIds?: string[]
  onSelect(exercise: Exercise): void | Promise<void>
  onClose(): void
  onCreate?(name: string, part: string): Promise<void>
}) {
  const parts = exerciseParts(exercises)
  const [part,setPart] = useState(() => initialPart === '' ? '' : initialPart && parts.includes(initialPart) ? initialPart : parts.find(value => exercises.some(item=>item.bodyPart===value)) ?? parts[0] ?? '')
  const [query,setQuery] = useState(''), [busy,setBusy] = useState(false), [error,setError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null), running = useRef(false)
  // 与动作库同一套排序：历史用得多先出现，训练中选动作不用再翻。
  const workspace = useWorkspace()
  const usage = useMemo(() => exerciseUsage(workspace.sessions), [workspace.sessions])
  const matches = useMemo(() => selectExercises(exercises, part, query, usage), [exercises, part, query, usage])
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  },[])
  const run = async (operation: () => void | Promise<void>) => {
    if (running.current) return
    running.current = true; setBusy(true); setError('')
    try { await operation() }
    catch (failure) { setError(failure instanceof Error ? failure.message : '动作选择未完成，请重试') }
    finally { running.current = false; setBusy(false) }
  }
  return <dialog ref={dialog} className="library-picker" aria-label={title} onCancel={event=>{event.preventDefault();if(!busy)onClose()}} onClick={event=>{if(event.target===event.currentTarget && !busy)onClose()}}>
    <div className="library-picker-shell">
      <header className="library-picker-header"><div><p>动作库</p><h2>{title}</h2></div><button autoFocus type="button" className="ui-icon-button" aria-label="关闭动作选择" disabled={busy} onClick={onClose}><X size={20}/></button></header>
      <div className="library-picker-controls">
        <div className="library-parts" role="group" aria-label="按身体部位筛选">
          {parts.map(value=><button type="button" key={value} aria-pressed={part===value} disabled={busy} onClick={()=>setPart(value)}>{partLabel(value)}</button>)}
          <button type="button" aria-pressed={!part} disabled={busy} onClick={()=>setPart('')}>全部</button>
        </div>
        <label className="library-search"><Search size={18} aria-hidden="true"/><input aria-label="搜索动作" placeholder={part?`搜索${partLabel(part)}动作`:'搜索全部动作'} value={query} onChange={event=>setQuery(event.target.value)}/>{query && <button type="button" aria-label="清空搜索" onClick={()=>setQuery('')}><X size={16}/></button>}</label>
        <p className="library-result-count" role="status">{part ? partLabel(part) : '全部部位'} · {matches.length} 个动作{usage.byId.size ? ' · 常用优先' : ''}</p>
      </div>
      <div className="library-picker-list">
        {matches.map(exercise=>{const Icon=bodyPartMeta(exercise.bodyPart).icon;return <button type="button" className="library-exercise" key={exercise.id} aria-label={`选择${exercise.name}`} disabled={busy || selectedIds.includes(exercise.id)} onClick={()=>void run(()=>onSelect(exercise))}><span className="library-exercise-icon"><Icon size={22}/></span><span><strong>{exercise.name}</strong><small>{exercise.bodyPart}{selectedIds.includes(exercise.id) ? ' · 已添加' : ''}</small></span><ChevronRight size={17}/></button>})}
        {!matches.length && <p className="library-empty">{exercises.length?'没有找到动作，试试切换部位或更换关键词。':'动作库为空，请先添加动作。'}</p>}
        {error && <p role="alert" className="ui-notice">{error}</p>}
      </div>
      {onCreate && part && query.trim() && !matches.some(item=>item.name===query.trim()) && <footer className="library-picker-footer"><button className="ui-secondary w-full" type="button" disabled={busy} onClick={()=>void run(()=>onCreate(query.trim(),part))}><Plus size={17}/> 在{part}中新建“{query.trim()}”</button></footer>}
    </div>
  </dialog>
}
