import { useRef, useState, useMemo } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useWorkspace } from '../data/useWorkspace'
import { templateStore, mergeArmTemplates } from '../data/accountResources'
import { Edit3, Layers, Trash2 } from 'lucide-react'
import PageHead from '../components/PageHead'
import MetricLead from '../components/MetricLead'
import ThumbDock from '../components/ThumbDock'
import SheetFrame from '../components/SheetFrame'
import ConfirmDialog from '../components/ConfirmDialog'
import { FormField } from '../components/FormControls'
import { normalizeTemplate } from '../lib/template'
import { effectiveWarmupSets } from '../lib/templateWorkout'
import type { WorkoutTemplate } from '../types'

export default function Templates() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const workspace = useWorkspace()
  const templates = workspace.templates.map(normalizeTemplate)
  const store = useMemo(() => templateStore(workspace.account), [workspace.account])
  const [editor, setEditor] = useState<{ id?: string; name: string } | null>(() => params.get('new') === '1' ? { name: '' } : null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [confirm, setConfirm] = useState<{ kind: 'delete'; template: WorkoutTemplate } | { kind: 'reset' } | null>(null)
  const operation = useRef(false)
  const totalActions = templates.reduce((sum, template) => sum + template.items.length, 0)
  const totalSets = templates.reduce((sum, template) => sum + template.items.reduce((n, item) => n + item.defaultSets, 0), 0)
  const totalWarmups = templates.reduce((sum, template) => sum + template.items.reduce((n, item) => n + effectiveWarmupSets(item), 0), 0)

  const closeEditor = () => {
    setEditor(null)
    if (!params.has('new')) return
    params.delete('new')
    setParams(params, { replace: true })
  }
  const saveName = async () => {
    if (!editor?.name.trim() || operation.current) return
    operation.current = true
    setBusy(true); setMessage('')
    try {
      const id = editor.id ?? crypto.randomUUID()
      if (editor.id) {
        if (!await store.update(id, { name: editor.name.trim() })) throw new Error('missing template')
      } else await store.add({ id, name: editor.name.trim(), items: [] })
      setEditor(null)
      navigate(`/template/${id}`)
    } catch { setMessage('保存未完成，请重试。') }
    finally { operation.current = false; setBusy(false) }
  }
  const remove = async (template: WorkoutTemplate) => {
    setConfirm(null)
    try { await store.delete(template.id) } catch { setMessage('删除未完成，请重试。') }
  }
  const mergeArms = async () => {
    if (operation.current || !workspace.account) return
    operation.current = true; setBusy(true); setMessage('')
    try { const id = await mergeArmTemplates(workspace.account); navigate(`/template/${id}`) }
    catch (error) { setMessage(error instanceof Error ? error.message : '合并未完成，请重试') }
    finally { operation.current = false; setBusy(false) }
  }
  const resetCounts = async () => {
    if (operation.current) return
    setConfirm(null)
    operation.current = true; setBusy(true)
    try {
      const count = templates.length
      for (const template of templates) await store.update(template.id, { items: template.items.map(item => ({ ...item, defaultSets: 1 })) })
      setMessage(`已将 ${count} 个模板中的工作组设为 1，训练记录不变。`)
    } catch { setMessage('设置未完成，请重试。') }
    finally { operation.current = false; setBusy(false) }
  }
  const canMergeArms = templates.some(template => template.name === '二头训练') && templates.some(template => template.name === '三头训练') && !templates.some(template => template.name === '手臂训练')

  return <div className="cockpit-page templates-page">
    <PageHead title="模板" subtitle="训练计划" />
    <MetricLead value={templates.length} unit="个" label="我的模板" sub={`${totalActions} 个动作 · ${totalSets} 工作组 · ${totalWarmups} 热身`} loading={workspace.loading} />
    {message && <p role="status" className="state-line">{message}</p>}
    {workspace.loading && !templates.length ? <p role="status" className="state-line">正在读取模板…</p> : !templates.length ? <section className="history-empty">
      <Layers size={26} aria-hidden="true" />
      <p>建立你的第一个模板</p>
      <span className="state-line">给它起个名字，再加入熟悉的动作。</span>
    </section> : <div className="template-list">
      {templates.map((template, index) => <article key={template.id} className="template-card">
        <div className="template-card-head">
          <span className="template-index">{String(index + 1).padStart(2, '0')}</span>
          <div className="template-card-actions">
            <button type="button" aria-label={`编辑${template.name}名称`} onClick={() => { setMessage(''); setEditor({ id: template.id, name: template.name }) }}><Edit3 size={15} /></button>
            <button type="button" className="is-danger" aria-label={`删除模板${template.name}`} onClick={() => setConfirm({ kind: 'delete', template })}><Trash2 size={15} /></button>
          </div>
        </div>
        <button type="button" className="template-card-main" onClick={() => navigate(`/template/${template.id}`)} aria-label={`预览${template.name}`}>
          <strong>{template.name}</strong>
          <span>{template.items.map(item => item.exerciseName).join(' · ') || '还没有动作，进入后添加'}</span>
          <small>{template.items.length} 动作 · {template.items.reduce((n, item) => n + item.defaultSets, 0)} 工作组 · {template.items.reduce((n, item) => n + effectiveWarmupSets(item), 0)} 热身</small>
        </button>
      </article>)}
    </div>}

    <details className="template-tools">
      <summary>模板工具</summary>
      {canMergeArms && <div className="template-tool-row"><div><strong>合并手臂模板</strong><p>二头、三头合为一份，保留全部动作与配置。</p></div><button type="button" className="ui-secondary" disabled={busy || workspace.loading} onClick={() => void mergeArms()}>合并</button></div>}
      <div className="template-tool-row"><div><strong>批量调整工作组</strong><p>把所有模板动作设为 1 个工作组，热身配置保留。</p></div><button type="button" className="ui-secondary" disabled={busy || !templates.length} onClick={() => setConfirm({ kind: 'reset' })}>全部设为 1 组</button></div>
    </details>

    <ThumbDock label="新建模板" onClick={() => { setMessage(''); setEditor({ name: '' }) }} disabled={busy} />

    <SheetFrame open={!!editor} title={editor?.id ? '模板名称' : '新建模板'} onClose={() => { if (!busy) closeEditor() }}>
      <form className="space-y-4" onSubmit={event => { event.preventDefault(); void saveName() }}>
        <p className="state-line">下一步选择动作，设置工作组、次数和热身组。</p>
        <FormField label="名称"><input data-motion-autofocus required maxLength={100} className="ui-input mt-2" placeholder="例如：胸部训练日" value={editor?.name ?? ''} onChange={event => setEditor(previous => previous ? { ...previous, name: event.target.value } : previous)} /></FormField>
        {message && <p role="alert" className="text-sm text-red-500">{message}</p>}
        <div className="sheet-actions"><button type="button" className="ui-secondary" disabled={busy} onClick={closeEditor}>取消</button><button type="submit" className="ui-primary" disabled={busy || !editor?.name.trim()}>{busy ? '正在保存…' : '保存并编辑动作'}</button></div>
      </form>
    </SheetFrame>

    <ConfirmDialog
      open={confirm !== null}
      title={confirm?.kind === 'delete' ? `删除模板“${confirm.template.name}”？` : confirm?.kind === 'reset' ? '把所有模板都设为 1 个工作组？' : ''}
      description={confirm?.kind === 'delete'
        ? '模板本身会被删除，已经练过的训练记录会完整保留。'
        : confirm?.kind === 'reset'
          ? `会影响全部 ${templates.length} 个模板的每一个动作，当前设置的工作组数会被覆盖为 1，训练记录不受影响。`
          : ''}
      choices={confirm?.kind === 'delete'
        ? [{ label: '删除模板', tone: 'danger' as const, onSelect: () => void remove(confirm.template) }]
        : confirm?.kind === 'reset'
          ? [{ label: '全部设为 1 组', tone: 'danger' as const, onSelect: () => void resetCounts() }]
          : []}
      onCancel={() => setConfirm(null)}
    />
  </div>
}
