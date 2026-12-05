import MotionLayer from '../components/MotionLayer'
import ConfirmDialog from '../components/ConfirmDialog'
import { templateBodyPart } from '../lib/templateBodyPart'
import { muscleAssetOf } from '../lib/muscleAsset'
import { useState, useEffect, useRef, useMemo } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useWorkspace } from '../data/useWorkspace'
import { templateStore } from '../data/accountResources'
import { addAccountExercise } from '../data/accountTraining'
import { startTraining } from '../data/startTraining'
import { Trash2, ChevronUp, ChevronDown, ChevronLeft, Minus, Plus, Timer } from 'lucide-react'
import { Play, Check } from '../components/AppIcon'
import { DEFAULT_REPS, DEFAULT_SETS, type WorkoutTemplate, type TemplateItem } from '../types'
import ExercisePicker from '../components/ExercisePicker'
import SheetFrame from '../components/SheetFrame'
import { normalizeTemplate, stepItemCount, type CountField } from '../lib/template'
import { clampRestSeconds, formatRest, MAX_REST_SECONDS, MIN_REST_SECONDS, resolveRestSeconds } from '../lib/rest'
import { effectiveWarmupSets } from '../lib/templateWorkout'

const REST_PRESETS = [60, 90, 120, 150, 180, 240]

export default function TemplateDetail() {
  const { templateId } = useParams<{ templateId: string }>()
  const navigate = useNavigate()
  const [template, setTemplate] = useState<WorkoutTemplate | null>(null)
  const [items, setItems] = useState<TemplateItem[]>([])
  const [starting, setStarting] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const pendingWrites = useRef(0)
  const itemsRef = useRef<TemplateItem[]>([])
  const saveQueue = useRef<Promise<void>>(Promise.resolve())
  const revision = useRef(0)
  const workspace = useWorkspace(), allExercises = workspace.exercises
  const store = useMemo(() => templateStore(workspace.account), [workspace.account])

  const [selectingExercise, setSelectingExercise] = useState(false)
  const [restEditIdx, setRestEditIdx] = useState<number | null>(null)
  const [removing, setRemoving] = useState<{ index: number; name: string } | null>(null)

  useEffect(() => {
    if (templateId && !workspace.loading) {
      store.get(templateId).then(raw => {
        if (!raw) {
          navigate('/')
          return
        }
        const t = normalizeTemplate(raw)
        setTemplate(t)
        itemsRef.current = [...t.items]
        setItems(itemsRef.current)
      }).catch(() => setError('模板读取失败，请返回重试。'))
    }
  }, [templateId, navigate, store, workspace.loading])

  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (pendingWrites.current > 0) { event.preventDefault(); event.returnValue = '' }
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [])

  const editItems = (next: TemplateItem[]) => {
    itemsRef.current = next
    setItems(next)
    if (!templateId) return
    const rev = ++revision.current
    pendingWrites.current++
    setSaving(true)
    setSaved(false)
    setError('')
    saveQueue.current = saveQueue.current
      .then(() => store.update(templateId, { items: next }))
      .then(() => {
        if (rev === revision.current) setSaved(true)
      })
      .catch(() => {
        if (rev === revision.current) setError('保存失败，改动已保留在本页，请重试。')
      })
      .finally(() => {
        pendingWrites.current--
        if (pendingWrites.current === 0) setSaving(false)
      })
  }

  const addExercise = (exerciseId: string, exerciseName: string) => {
    if (itemsRef.current.some(item => item.exerciseId === exerciseId)) return
    editItems([
      ...itemsRef.current,
      { exerciseId, exerciseName, defaultSets: DEFAULT_SETS, defaultReps: DEFAULT_REPS },
    ])
    setSelectingExercise(false)
  }

  const addCustomExercise = async (name: string, part: string) => {
    if (!workspace.account) throw new Error('请先登录')
    const existing = allExercises.find(row => row.name === name && row.bodyPart === part)
    const id = existing?.id ?? crypto.randomUUID()
    if (!existing) await addAccountExercise(workspace.account, { id, name, bodyPart: part, createdAt: 0 })
    addExercise(id, name)
  }

  const stepCount = (idx: number, field: CountField, delta: number) => {
    editItems(itemsRef.current.map((item, i) => (
      i === idx ? { ...item, [field]: stepItemCount(field, item[field], delta) } : item
    )))
  }

  const setRest = (idx: number, seconds: number) => {
    editItems(itemsRef.current.map((item, i) => (
      i === idx ? { ...item, restSeconds: clampRestSeconds(seconds) } : item
    )))
  }

  const resetRest = (idx: number) => {
    editItems(itemsRef.current.map((item, i) => (
      i === idx ? { ...item, restSeconds: undefined } : item
    )))
  }

  const moveItem = (from: number, to: number) => {
    if (to < 0 || to >= itemsRef.current.length || from === to) return
    const next = [...itemsRef.current]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    editItems(next)
  }

  const applyRemoveItem = (idx: number) => {
    setRemoving(null)
    editItems(itemsRef.current.filter((_, i) => i !== idx))
  }

  const startWorkout = async () => {
    if (starting || !template || itemsRef.current.length === 0) return
    setStarting(true)
    setError('')
    try {
      await saveQueue.current
      if (!workspace.account) throw new Error('请先登录')
      const id = await startTraining(workspace.account, template.name, itemsRef.current)
      navigate(`/session/${id}`)
    } catch {
      setError('未能开始训练，模板编辑已保留，请重试。')
      setStarting(false)
    }
  }

  if (!template) {
    if (error) return <div className="p-6"><p role="alert">{error}</p><button className="ui-secondary mt-4" onClick={() => navigate('/')}>返回首页</button></div>
    return (
      <div className="min-h-screen bg-surface-0 flex items-center justify-center">
        <div className="w-7 h-7 border-2 border-accent/30 border-t-accent rounded-full animate-spin" />
      </div>
    )
  }

  const exerciseById = new Map(allExercises.map(e => [e.id, e]))
  const bp = templateBodyPart({ ...template, items }, allExercises)
  const muscleImg = muscleAssetOf(bp, template.name)
  const totalSets = items.reduce((n, item) => n + item.defaultSets, 0)
  const totalWarmups = items.reduce((n, item) => n + effectiveWarmupSets(item), 0)
  const restItem = restEditIdx !== null ? items[restEditIdx] : undefined
  const restValue = restItem ? resolveRestSeconds(restItem, exerciseById.get(restItem.exerciseId)) : 150

  return (
    <div className="px-4 pt-5 space-y-4 pb-8">
      {/* Header */}
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button type="button" onClick={() => navigate(-1)} className="ui-icon-button" aria-label="返回">
            <ChevronLeft size={18} />
          </button>
          {muscleImg && (
            <div className="w-10 h-10 rounded-xl bg-white ring-1 ring-black/5 overflow-hidden shrink-0 flex items-center justify-center">
              <img src={muscleImg} alt={bp ?? template.name} className="w-full h-full object-contain" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-xl font-semibold text-primary truncate">{template.name}</h1>
            <p className="text-xs text-muted tabular-nums">
              {bp ?? '综合'} · {items.length} 动作 · {totalSets} 组{totalWarmups > 0 ? ` · ${totalWarmups} 热身` : ''}
              {saving ? ' · 保存中…' : saved ? <span className="text-accent-light"> · 已保存</span> : ''}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void startWorkout()}
          disabled={starting || items.length === 0}
          className="star-cta h-9 px-4 rounded-full text-xs inline-flex items-center gap-1.5 shrink-0"
        >
          <Play size={13} fill="currentColor" />
          {starting ? '启动中' : '开练'}
        </button>
      </header>

      {error && (
        <div role="alert" className="ui-notice text-xs text-red-400 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" className="ui-secondary min-h-8 px-2.5 text-xs" onClick={() => editItems(itemsRef.current)}>重试</button>
        </div>
      )}

      {/* Compact Exercise Cards */}
      <div className="space-y-2">
        {items.map((item, idx) => {
          const ex = exerciseById.get(item.exerciseId)
          const restSec = resolveRestSeconds(item, ex)
          const hasCustomRest = typeof item.restSeconds === 'number'
          return (
            <article key={item.exerciseId} className="anim-row spotlight-card px-3.5 py-3 space-y-2.5">
              {/* Row 1: Index + Name + Part + Quick Reorder/Delete */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span className="text-xs font-mono text-muted w-4 shrink-0">{String(idx + 1).padStart(2, '0')}</span>
                  <strong className="text-sm font-semibold text-primary truncate">{item.exerciseName}</strong>
                  {ex?.bodyPart && (
                    <span className="px-1.5 py-0.5 rounded bg-surface-2 text-[11px] text-muted shrink-0">{ex.bodyPart}</span>
                  )}
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={`上移${item.exerciseName}`}
                    disabled={starting || idx === 0}
                    onClick={() => moveItem(idx, idx - 1)}
                    className="w-7 h-7 rounded-lg bg-surface-2 text-secondary inline-flex items-center justify-center disabled:opacity-25"
                  >
                    <ChevronUp size={14} />
                  </button>
                  <button
                    type="button"
                    aria-label={`下移${item.exerciseName}`}
                    disabled={starting || idx === items.length - 1}
                    onClick={() => moveItem(idx, idx + 1)}
                    className="w-7 h-7 rounded-lg bg-surface-2 text-secondary inline-flex items-center justify-center disabled:opacity-25"
                  >
                    <ChevronDown size={14} />
                  </button>
                  <button
                    type="button"
                    aria-label={`删除 ${item.exerciseName}`}
                    onClick={() => setRemoving({ index: idx, name: item.exerciseName })}
                    className="w-7 h-7 rounded-lg bg-surface-2 text-red-400 inline-flex items-center justify-center"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              {/* Row 2: Compact Inline Steppers + Rest Chip */}
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  {/* Sets stepper */}
                  <div className="inline-flex items-center gap-1 rounded-lg bg-surface-0 border border-border px-1.5 py-1">
                    <button type="button" aria-label="减少工作组" onClick={() => stepCount(idx, 'defaultSets', -1)} className="w-5 h-5 rounded bg-surface-2 inline-flex items-center justify-center text-secondary"><Minus size={11} /></button>
                    <span className="px-1 font-semibold tabular-nums text-primary">{item.defaultSets}<small className="font-normal text-muted ml-0.5">组</small></span>
                    <button type="button" aria-label="增加工作组" onClick={() => stepCount(idx, 'defaultSets', 1)} className="w-5 h-5 rounded bg-surface-2 inline-flex items-center justify-center text-secondary"><Plus size={11} /></button>
                  </div>

                  {/* Reps stepper */}
                  <div className="inline-flex items-center gap-1 rounded-lg bg-surface-0 border border-border px-1.5 py-1">
                    <button type="button" aria-label="减少次数" onClick={() => stepCount(idx, 'defaultReps', -1)} className="w-5 h-5 rounded bg-surface-2 inline-flex items-center justify-center text-secondary"><Minus size={11} /></button>
                    <span className="px-1 font-semibold tabular-nums text-primary">{item.defaultReps}<small className="font-normal text-muted ml-0.5">次</small></span>
                    <button type="button" aria-label="增加次数" onClick={() => stepCount(idx, 'defaultReps', 1)} className="w-5 h-5 rounded bg-surface-2 inline-flex items-center justify-center text-secondary"><Plus size={11} /></button>
                  </div>
                </div>

                {/* Rest chip */}
                <button
                  type="button"
                  onClick={() => setRestEditIdx(idx)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs tabular-nums transition ${
                    hasCustomRest
                      ? 'bg-accent-soft border-accent/40 text-accent-light font-medium'
                      : 'bg-surface-0 border-border text-muted'
                  }`}
                >
                  <Timer size={12} />
                  <span>{formatRest(restSec)}</span>
                </button>
              </div>
            </article>
          )
        })}

        {items.length === 0 && (
          <div className="spotlight-card py-10 text-center space-y-1">
            <p className="text-sm text-secondary">还没有动作</p>
            <p className="text-xs text-muted">点击下方按钮从动作库添加</p>
          </div>
        )}

        <button
          type="button"
          onClick={() => setSelectingExercise(true)}
          className="w-full h-11 rounded-xl border border-dashed border-border text-xs font-semibold text-accent-light inline-flex items-center justify-center gap-1.5 hover:border-accent/50 transition"
        >
          <Plus size={15} /> 添加动作
        </button>
      </div>

      {/* Bottom Start CTA */}
      <button
        type="button"
        onClick={() => void startWorkout()}
        disabled={starting || items.length === 0}
        className="star-cta w-full h-12 rounded-xl text-sm inline-flex items-center justify-center gap-2"
      >
        <Play size={15} fill="currentColor" />
        {starting ? '启动中…' : '开始本次训练'}
      </button>

      {/* Rest Editor Sheet */}
      <SheetFrame
        open={restEditIdx !== null && !!restItem}
        title={restItem ? `${restItem.exerciseName} · 组间休息` : '组间休息'}
        onClose={() => setRestEditIdx(null)}
      >
        {restItem && restEditIdx !== null && (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-2xl bg-surface-0 border border-border p-4">
              <button
                type="button"
                className="ui-icon-button"
                disabled={restValue <= MIN_REST_SECONDS}
                onClick={() => setRest(restEditIdx, restValue - 15)}
                aria-label="减少 15 秒"
              >
                <Minus size={16} />
              </button>
              <strong className="text-2xl font-semibold tabular-nums">{formatRest(restValue)}</strong>
              <button
                type="button"
                className="ui-icon-button"
                disabled={restValue >= MAX_REST_SECONDS}
                onClick={() => setRest(restEditIdx, restValue + 15)}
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
                  onClick={() => { setRest(restEditIdx, sec); setRestEditIdx(null) }}
                  className={`h-10 rounded-xl text-xs font-medium border transition ${
                    restValue === sec ? 'bg-action text-on-action border-transparent font-semibold' : 'bg-surface-2 text-primary border-border'
                  }`}
                >
                  {formatRest(sec)}
                </button>
              ))}
            </div>
            {typeof restItem.restSeconds === 'number' && (
              <button
                type="button"
                className="ui-secondary w-full text-xs"
                onClick={() => { resetRest(restEditIdx); setRestEditIdx(null) }}
              >
                <Check size={14} /> 恢复跟随动作库默认
              </button>
            )}
          </div>
        )}
      </SheetFrame>

      <MotionLayer open={selectingExercise} kind="picker" native={false}>
        {selectingExercise && (
          <ExercisePicker
            exercises={allExercises}
            selectedIds={items.map(item => item.exerciseId)}
            title="选择模板动作"
            onSelect={item => addExercise(item.id, item.name)}
            onCreate={addCustomExercise}
            onClose={() => setSelectingExercise(false)}
          />
        )}
      </MotionLayer>

      <ConfirmDialog
        open={removing !== null}
        title={removing ? `从模板中删除“${removing.name}”？` : ''}
        description="删除后会立即保存，模板里这个动作的设置会一起移除，不影响历史训练记录。"
        choices={removing ? [{ label: '删除这个动作', tone: 'danger' as const, onSelect: () => applyRemoveItem(removing.index) }] : []}
        onCancel={() => setRemoving(null)}
      />
    </div>
  )
}
