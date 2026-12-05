import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useWorkspace } from '../data/useWorkspace'
import { addAccountExercise, editAccountExercise } from '../data/accountTraining'
import { archiveAccountExercise } from '../data/accountArchive'
import { ChevronLeft, Plus, Search, X } from 'lucide-react'
import { ChevronRight } from '../components/AppIcon'
import { BODY_PARTS, DEFAULT_REST_SECONDS, type Exercise } from '../types'
import { clampRestSeconds, formatRest } from '../lib/rest'
import SheetFrame from '../components/SheetFrame'
import ConfirmDialog from '../components/ConfirmDialog'
import { FormField } from '../components/FormControls'
import RestField from '../components/RestField'
import { compareByUsage, exerciseParts, exerciseUsage } from '../lib/exerciseSelection'
import { partLabel } from '../lib/bodyParts'

export default function Exercises() {
  const navigate = useNavigate()
  const workspace = useWorkspace(), all = workspace.exercises
  const [part, setPart] = useState('全部')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [formPart, setFormPart] = useState<string>('肩')
  const [rest, setRest] = useState(DEFAULT_REST_SECONDS)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState(false)
  const [notice, setNotice] = useState('')

  const parts = exerciseParts(all)
  const usage = useMemo(() => exerciseUsage(workspace.sessions), [workspace.sessions])
  const hasUsage = usage.byId.size > 0
  const rows = useMemo(() => (all ?? [])
    .filter(exercise => (part === '全部' || exercise.bodyPart === part) && typeof exercise.name === 'string' && exercise.name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort(compareByUsage(usage)), [all, part, search, usage])

  const edit = (exercise?: Exercise) => {
    setEditingId(exercise?.id ?? null)
    setName(exercise?.name ?? '')
    setFormPart(exercise?.bodyPart ?? (part === '全部' ? '肩' : part))
    setRest(clampRestSeconds(exercise?.restSeconds))
    setError(''); setNotice(''); setOpen(true)
  }

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true); setError('')
    try {
      const fields = { name: name.trim(), bodyPart: formPart, restSeconds: clampRestSeconds(rest) }
      if (!workspace.account) throw new Error('请先登录')
      if (editingId) await editAccountExercise(workspace.account, editingId, fields)
      else await addAccountExercise(workspace.account, { id: crypto.randomUUID(), ...fields, createdAt: Date.now() })
      setOpen(false)
    } catch (failure) { setError(failure instanceof Error ? failure.message : '保存失败，请重试') }
    finally { setBusy(false) }
  }

  const archive = async () => {
    if (!workspace.account || !editingId || busy) return
    setBusy(true); setError('')
    const removedName = name.trim()
    try {
      await archiveAccountExercise(workspace.account, editingId)
      setRemoving(false); setOpen(false)
      setNotice(`已删除“${removedName}”，历史训练记录不受影响。`)
    } catch (failure) {
      setRemoving(false)
      setError(failure instanceof Error ? failure.message : '删除未完成，请重试')
    } finally { setBusy(false) }
  }

  return (
    <div className="px-4 pt-5 space-y-3.5">
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <button type="button" onClick={() => navigate(-1)} className="ui-icon-button" aria-label="返回">
            <ChevronLeft size={18} />
          </button>
          <div>
            <h1 className="text-xl font-semibold text-primary">动作库</h1>
            <p className="text-xs text-muted tabular-nums">{all?.length ?? 0} 个动作 · {parts.length} 个部位</p>
          </div>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => { if (!workspace.account) navigate('/settings'); else edit() }}
          className="h-9 px-3.5 rounded-full bg-action text-on-action text-xs font-semibold inline-flex items-center gap-1"
        >
          <Plus size={14} /> 新增
        </button>
      </header>

      {notice && <p role="status" className="ui-notice text-xs">{notice}</p>}

      <label className="library-search">
        <Search size={16} aria-hidden="true" />
        <input aria-label="搜索动作" value={search} onChange={event => setSearch(event.target.value)} placeholder="搜索动作名称" />
        {search && <button type="button" aria-label="清除搜索" onClick={() => setSearch('')}><X size={15} /></button>}
      </label>

      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5" role="tablist" aria-label="动作部位分类">
        {['全部', ...parts].map(item => {
          const active = part === item
          const count = item === '全部' ? all?.length ?? 0 : all?.filter(ex => ex.bodyPart === item).length ?? 0
          return (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setPart(item)}
              className={`shrink-0 px-3 py-1.5 rounded-full border text-xs transition ${
                active
                  ? 'bg-action text-on-action border-transparent font-semibold'
                  : 'bg-surface-1 border-border text-secondary'
              }`}
            >
              {item === '全部' ? '全部' : partLabel(item)} <span className="opacity-70">{count}</span>
            </button>
          )
        })}
      </div>

      <div className="flex items-center justify-between text-xs text-muted px-0.5">
        <span>{part === '全部' ? '全部动作' : `${partLabel(part)}动作`}</span>
        <span>{rows.length} 个{hasUsage ? ' · 常用优先' : ''}</span>
      </div>

      {!all ? (
        <p role="status" className="text-xs text-muted">正在读取动作库…</p>
      ) : rows.length ? (
        <div className="space-y-2 pb-6">
          {rows.map(exercise => (
            <button
              key={exercise.id}
              type="button"
              onClick={() => edit(exercise)}
              aria-label={`查看编辑${exercise.name}`}
              className="anim-row spotlight-card w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left"
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <strong className="block text-sm font-semibold text-primary truncate">{exercise.name}</strong>
                <small className="block text-xs text-muted">
                  {exercise.bodyPart} · 休息 {formatRest(exercise.restSeconds)}
                </small>
                {exercise.description && <em className="block text-xs text-secondary not-italic truncate">{exercise.description}</em>}
              </div>
              <ChevronRight size={15} className="text-muted shrink-0" />
            </button>
          ))}
        </div>
      ) : (
        <section className="spotlight-card p-8 text-center space-y-3">
          <p className="text-sm text-secondary">{search ? '没有匹配的动作' : '这个部位还没有动作'}</p>
          <button type="button" className="ui-secondary text-xs" onClick={() => edit()}>新增动作</button>
        </section>
      )}

      <SheetFrame open={open} title={editingId ? '动作详情与编辑' : '新增动作'} onClose={() => { if (!busy) setOpen(false) }}>
        <form className="space-y-4" onSubmit={save}>
          <FormField label="动作名称"><input data-motion-autofocus aria-label="动作名称" required maxLength={100} value={name} onChange={event => setName(event.target.value)} disabled={busy} className="ui-input mt-2" /></FormField>
          <FormField label="身体部位"><select aria-label="动作身体部位" value={formPart} onChange={event => setFormPart(event.target.value)} disabled={busy} className="ui-input mt-2">{[...new Set([...BODY_PARTS, formPart])].map(item => <option key={item} value={item}>{item}</option>)}</select></FormField>
          <RestField value={rest} overridden onChange={setRest} />
          {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
          <div className="sheet-actions">
            <button type="button" className="ui-secondary" disabled={busy} onClick={() => setOpen(false)}>取消</button>
            <button type="submit" className="ui-primary" disabled={busy || !name.trim()}>{busy ? '处理中…' : '保存动作'}</button>
          </div>
          {editingId && <button type="button" className="w-full py-2 text-xs text-red-400" disabled={busy} onClick={() => setRemoving(true)}>从动作库删除这个动作</button>}
        </form>
      </SheetFrame>

      <ConfirmDialog
        open={removing}
        title={`删除“${name.trim()}”？`}
        description="删除后不会再出现在动作库和选择器里，历史训练记录中的该动作仍会保留。"
        choices={[{ label: '确认删除', tone: 'danger', onSelect: () => void archive() }]}
        onCancel={() => setRemoving(false)}
      />
    </div>
  )
}
