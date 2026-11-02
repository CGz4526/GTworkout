import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useWorkspace } from '../data/useWorkspace'
import { addAccountExercise, editAccountExercise } from '../data/accountTraining'
import { archiveAccountExercise } from '../data/accountArchive'
import { Search, X } from 'lucide-react'
import { ChevronRight } from '../components/AppIcon'
import { BODY_PARTS, DEFAULT_REST_SECONDS, type Exercise } from '../types'
import { clampRestSeconds, formatRest } from '../lib/rest'
import PageHead from '../components/PageHead'
import MetricLead from '../components/MetricLead'
import ThumbDock from '../components/ThumbDock'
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
  // 排序看历史使用频次：练得最多的动作排最前，没用过的按名称稳定排序。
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

  return <div className="cockpit-page exercises-page">
    <PageHead title="动作库" subtitle="动作与部位" />
    <MetricLead value={all?.length ?? 0} unit="个" label="可用动作" sub={parts.length ? `${parts.length} 个部位` : '还没有动作'} loading={!all} />
    {notice && <p role="status" className="state-line">{notice}</p>}

    <label className="exercise-search">
      <Search size={17} aria-hidden="true" />
      <span className="sr-only">搜索动作</span>
      <input aria-label="搜索动作" value={search} onChange={event => setSearch(event.target.value)} placeholder="搜索动作名称" />
      {search && <button type="button" aria-label="清除搜索" onClick={() => setSearch('')}><X size={15} /></button>}
    </label>

    <div className="exercise-part-rail" role="tablist" aria-label="动作部位分类">
      {['全部', ...parts].map(item => <button
        key={item}
        type="button"
        role="tab"
        aria-selected={part === item}
        className={part === item ? 'is-active' : ''}
        onClick={() => setPart(item)}
      ><span>{item === '全部' ? '全部' : partLabel(item)}</span><small>{item === '全部' ? all?.length ?? 0 : all?.filter(exercise => exercise.bodyPart === item).length ?? 0}</small></button>)}
    </div>

    <div className="exercise-list-head"><h2>{part === '全部' ? '全部动作' : `${partLabel(part)}动作`}</h2><span>{rows.length} 个{hasUsage ? ' · 常用优先' : ''}</span></div>
    {!all ? <p role="status" className="state-line">正在读取动作库…</p> : rows.length ? <div className="exercise-list">
      {rows.map(exercise => <button key={exercise.id} type="button" className="exercise-row" onClick={() => edit(exercise)} aria-label={`查看编辑${exercise.name}`}>
        <span className="exercise-row-main"><strong>{exercise.name}</strong><small>{exercise.bodyPart} · {formatRest(exercise.restSeconds)}</small>{exercise.description && <em>{exercise.description}</em>}</span>
        <ChevronRight size={15} aria-hidden="true" />
      </button>)}
    </div> : <section className="history-empty"><p>{search ? '没有匹配的动作' : '这个部位还没有动作'}</p><button type="button" className="ui-secondary" onClick={() => edit()}>新增动作</button></section>}

    <ThumbDock label={workspace.account ? '新增动作' : '登录后新增'} onClick={() => { if (!workspace.account) navigate('/settings'); else edit() }} disabled={busy} />

    <SheetFrame open={open} title={editingId ? '动作详情与编辑' : '新增动作'} onClose={() => { if (!busy) setOpen(false) }}>
      <form className="space-y-4" onSubmit={save}>
        <FormField label="动作名称"><input data-motion-autofocus aria-label="动作名称" required maxLength={100} value={name} onChange={event => setName(event.target.value)} disabled={busy} className="ui-input mt-2" /></FormField>
        <FormField label="身体部位"><select aria-label="动作身体部位" value={formPart} onChange={event => setFormPart(event.target.value)} disabled={busy} className="ui-input mt-2">{[...new Set([...BODY_PARTS, formPart])].map(item => <option key={item} value={item}>{item}</option>)}</select></FormField>
        <div className="editor-rest-row"><RestField value={rest} overridden onChange={setRest} /></div>
        {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
        <div className="sheet-actions"><button type="button" className="ui-secondary" disabled={busy} onClick={() => setOpen(false)}>取消</button><button type="submit" className="ui-primary" disabled={busy || !name.trim()}>{busy ? '处理中…' : '保存动作'}</button></div>
        {editingId && <button type="button" className="exercise-archive" disabled={busy} onClick={() => setRemoving(true)}>从动作库删除这个动作</button>}
      </form>
    </SheetFrame>

    <ConfirmDialog
      open={removing}
      title={name.trim() ? `删除“${name.trim()}”？` : '删除这个动作？'}
      description="删除后它不会再出现在动作库和选择器里，已有的训练记录会完整保留。如果它还在某个模板里，需要先从模板中移除。"
      choices={[{ label: '删除动作', tone: 'danger', onSelect: () => void archive() }]}
      onCancel={() => setRemoving(false)}
    />
  </div>
}
