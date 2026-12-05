import { useRef, useState, useMemo } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useWorkspace } from '../data/useWorkspace'
import { templateStore, mergeArmTemplates } from '../data/accountResources'
import { ChevronLeft, Dumbbell, Edit3, Layers, Plus, Trash2 } from 'lucide-react'
import SheetFrame from '../components/SheetFrame'
import ConfirmDialog from '../components/ConfirmDialog'
import { FormField } from '../components/FormControls'
import { normalizeTemplate } from '../lib/template'
import { effectiveWarmupSets } from '../lib/templateWorkout'
import { templateBodyPart } from '../lib/templateBodyPart'
import { muscleAssetOf } from '../lib/muscleAsset'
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

  return (
    <div className="px-4 pt-5 space-y-4">
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <button type="button" onClick={() => navigate(-1)} className="ui-icon-button" aria-label="返回">
            <ChevronLeft size={18} />
          </button>
          <div>
            <h1 className="text-xl font-semibold text-primary">模板</h1>
            <p className="text-xs text-muted tabular-nums">
              {templates.length} 个 · {totalActions} 动作 · {totalSets} 组{totalWarmups > 0 ? ` · ${totalWarmups} 热身` : ''}
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => { setMessage(''); setEditor({ name: '' }) }}
          className="h-9 px-3.5 rounded-full bg-action text-on-action text-xs font-semibold inline-flex items-center gap-1"
        >
          <Plus size={14} /> 新建
        </button>
      </header>

      {message && <p role="status" className="ui-notice text-xs">{message}</p>}

      {workspace.loading && !templates.length ? (
        <p role="status" className="text-xs text-muted px-1">正在读取模板…</p>
      ) : !templates.length ? (
        <section className="spotlight-card p-8 text-center space-y-2">
          <Layers size={26} className="mx-auto text-muted" />
          <p className="text-sm font-medium text-primary">建立你的第一个模板</p>
          <span className="text-xs text-muted block">给它起个名字，再加入熟悉的动作。</span>
        </section>
      ) : (
        <div className="space-y-2">
          {templates.map(template => {
            const part = templateBodyPart(template, workspace.exercises)
            const muscleImg = muscleAssetOf(part, template.name)
            const sets = template.items.reduce((n, item) => n + item.defaultSets, 0)
            const warmups = template.items.reduce((n, item) => n + effectiveWarmupSets(item), 0)
            return (
              <article key={template.id} className="anim-row spotlight-card px-3.5 py-3 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => navigate(`/template/${template.id}`)}
                  className="flex-1 min-w-0 text-left flex items-center gap-3"
                >
                  {muscleImg ? (
                    <div className="w-11 h-11 rounded-xl bg-white ring-1 ring-black/5 overflow-hidden shrink-0 flex items-center justify-center">
                      <img src={muscleImg} alt={part ?? template.name} className="w-full h-full object-contain" loading="lazy" />
                    </div>
                  ) : (
                    <div className="w-11 h-11 rounded-xl bg-accent-soft text-accent-light shrink-0 flex items-center justify-center">
                      <Dumbbell size={18} />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <strong className="block text-sm font-semibold text-primary truncate">{template.name}</strong>
                    <small className="block text-xs text-muted tabular-nums mt-0.5">
                      {part ? `${part} · ` : ''}{template.items.length} 动作 · {sets} 组{warmups > 0 ? ` · ${warmups} 热身` : ''}
                    </small>
                  </div>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={`编辑${template.name}名称`}
                    onClick={() => { setMessage(''); setEditor({ id: template.id, name: template.name }) }}
                    className="w-8 h-8 rounded-lg bg-surface-2 text-secondary inline-flex items-center justify-center"
                  >
                    <Edit3 size={14} />
                  </button>
                  <button
                    type="button"
                    aria-label={`删除模板${template.name}`}
                    onClick={() => setConfirm({ kind: 'delete', template })}
                    className="w-8 h-8 rounded-lg bg-surface-2 text-red-400 inline-flex items-center justify-center"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}

      <details className="spotlight-card p-3.5 text-xs">
        <summary className="font-medium text-secondary cursor-pointer">模板批量工具</summary>
        <div className="mt-3 space-y-3 pt-3 border-t border-border">
          {canMergeArms && (
            <div className="flex items-center justify-between gap-3">
              <div><strong className="text-primary block">合并手臂模板</strong><p className="text-muted">二头、三头合为一份，保留全部动作与配置。</p></div>
              <button type="button" className="ui-secondary min-h-9 px-3 text-xs shrink-0" disabled={busy || workspace.loading} onClick={() => void mergeArms()}>合并</button>
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <div><strong className="text-primary block">批量调整工作组</strong><p className="text-muted">把所有模板动作设为 1 个工作组，热身配置保留。</p></div>
            <button type="button" className="ui-secondary min-h-9 px-3 text-xs shrink-0" disabled={busy || !templates.length} onClick={() => setConfirm({ kind: 'reset' })}>全部设为 1 组</button>
          </div>
        </div>
      </details>

      <SheetFrame open={!!editor} title={editor?.id ? '模板名称' : '新建模板'} onClose={() => { if (!busy) closeEditor() }}>
        <form className="space-y-4" onSubmit={event => { event.preventDefault(); void saveName() }}>
          <p className="text-xs text-secondary">下一步选择动作，设置工作组、次数和热身组。</p>
          <FormField label="名称">
            <input data-motion-autofocus required maxLength={100} className="ui-input mt-2" placeholder="例如：胸部训练日" value={editor?.name ?? ''} onChange={event => setEditor(previous => previous ? { ...previous, name: event.target.value } : previous)} />
          </FormField>
          {message && <p role="alert" className="text-xs text-red-400">{message}</p>}
          <div className="sheet-actions">
            <button type="button" className="ui-secondary" disabled={busy} onClick={closeEditor}>取消</button>
            <button type="submit" className="ui-primary" disabled={busy || !editor?.name.trim()}>{busy ? '正在保存…' : '保存并编辑动作'}</button>
          </div>
        </form>
      </SheetFrame>

      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.kind === 'delete' ? `删除模板“${confirm.template.name}”？` : confirm?.kind === 'reset' ? '把所有模板都设为 1 个工作组？' : ''}
        description={confirm?.kind === 'delete' ? '删除后仅移除模板配置，历史训练记录不受影响。' : '将所有模板动作的工作组数量统一改为 1 组，热身组保留。'}
        choices={
          confirm?.kind === 'delete'
            ? [{ label: '删除模板', tone: 'danger', onSelect: () => void remove(confirm.template) }]
            : confirm?.kind === 'reset'
              ? [{ label: '确认设为 1 组', tone: 'primary', onSelect: () => void resetCounts() }]
              : []
        }
        onCancel={() => setConfirm(null)}
      />
    </div>
  )
}
