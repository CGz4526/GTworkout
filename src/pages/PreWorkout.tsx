import MotionLayer from '../components/MotionLayer'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useWorkspace } from '../data/useWorkspace'
import { addAccountExercise } from '../data/accountTraining'
import { startTraining } from '../data/startTraining'
import { ChevronLeft } from 'lucide-react'
import { Trash2 } from 'lucide-react'
import { DEFAULT_REPS, DEFAULT_SETS, type TemplateItem } from '../types'
import ExercisePicker from '../components/ExercisePicker'
import { type CountField, stepItemCount } from '../lib/template'
import { bodyPartMeta } from '../lib/bodyParts'
import { clampRestSeconds, resolveRestSeconds } from '../lib/rest'
import RestField from '../components/RestField'
import SetRepStepper from '../components/SetRepStepper'

export default function PreWorkout() {
  const navigate = useNavigate()
  const workspace = useWorkspace(), allExercises = workspace.exercises
  const [items, setItems] = useState<TemplateItem[]>([])
  const [selectingExercise, setSelectingExercise] = useState(false)
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState('')


  const addExercise = (exerciseId: string) => {
    if (items.some((i) => i.exerciseId === exerciseId)) return
    const ex = allExercises.find((e) => e.id === exerciseId)
    setItems([...items, { exerciseId, exerciseName: ex?.name ?? '未知动作', defaultSets: DEFAULT_SETS, defaultReps: DEFAULT_REPS }])
    setSelectingExercise(false)
  }

  const addCustomExercise = async (name: string, part: string) => {
    if (!workspace.account) throw new Error('请先登录')
    const existing = allExercises.find(row=>row.name===name && row.bodyPart===part)
    const id=existing?.id ?? crypto.randomUUID()
    if (!existing) await addAccountExercise(workspace.account,{id,name,bodyPart:part,createdAt:Date.now()})
    setItems(previous=>previous.some(item=>item.exerciseId===id) ? previous : [...previous,{exerciseId:id,exerciseName:name,defaultSets:DEFAULT_SETS,defaultReps:DEFAULT_REPS}])
    setSelectingExercise(false)
  }

  const updateItem = (idx: number, field: CountField, delta: number) => {
    setItems(
      items.map((item, i) =>
        i === idx
          ? { ...item, [field]: stepItemCount(field, item[field], delta) }
          : item
      )
    )
  }

  // 同 Templates.tsx：不填则回落到动作库的值，所以写入的只是「本次覆盖」。
  const setRest = (idx: number, seconds: number) => {
    setItems(
      items.map((item, i) =>
        i === idx ? { ...item, restSeconds: clampRestSeconds(seconds) } : item
      )
    )
  }

  const resetRest = (idx: number) => {
    setItems(items.map((item, i) => (i === idx ? { ...item, restSeconds: undefined } : item)))
  }

  const removeItem = (idx: number) => {
    setItems(items.filter((_, i) => i !== idx))
  }

  const startWorkout = async () => {
    if (starting || items.length === 0) return
    setStarting(true)
    setError('')

    try {
      if (!workspace.account) { navigate('/settings'); return }
      const id = await startTraining(workspace.account, '自由训练', items)
      navigate(`/session/${id}`)
    // 以前用 alert() 报错：原生弹窗在 PWA 里样式割裂，而且会丢掉页面状态
    } catch (failure) { setError(failure instanceof Error ? failure.message : '开始失败，请重试') }
    finally { setStarting(false) }
  }

  return (
    <div className="px-4 pt-5 space-y-4 pb-8">
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <button type="button" onClick={() => navigate(-1)} className="ui-icon-button" aria-label="返回"><ChevronLeft size={18} /></button>
          <div>
            <h1 className="text-xl font-semibold text-primary">自由训练</h1>
            <p className="text-xs text-muted">先选本次动作再开练</p>
          </div>
        </div>
        <button
          type="button"
          disabled={starting || items.length === 0}
          onClick={() => void startWorkout()}
          className="star-cta h-9 px-4 rounded-full text-xs"
        >
          {starting ? '启动中…' : '开始训练'}
        </button>
      </header>

      <div className="space-y-3">
        {items.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-secondary text-sm">今天想练什么？从下方添加动作开始。</p>
          </div>
        ) : (
          <div className="space-y-2 mb-4">
            {items.map((item, idx) => {
              const m = bodyPartMeta(allExercises.find((e) => e.id === item.exerciseId)?.bodyPart ?? '肩')
              const ItemIcon = m.icon
              return (
                <div
                  key={item.exerciseId}
                  className="bg-surface-1 rounded-2xl p-4 border border-border shadow-card animate-pop-in"
                  style={{ animationDelay: `${Math.min(idx, 8) * 0.04}s` }}
                >
                  <div className="flex items-center gap-3">
                    <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${m.soft}`}>
                      <ItemIcon size={14} className={m.text} />
                    </span>
                    <span className="flex-1 min-w-0 text-primary text-sm font-medium truncate">{item.exerciseName}</span>
                    <button onClick={() => removeItem(idx)} aria-label={`删除 ${item.exerciseName}`} className="p-2 rounded-lg text-muted active:text-red-400 active:bg-red-500/10 tap"><Trash2 size={15} /></button>
                  </div>
                  <div className="mt-2.5 pt-2.5 border-t border-border/60 space-y-2.5">
                    <SetRepStepper
                      sets={item.defaultSets}
                      reps={item.defaultReps}
                      onStep={(f, d) => updateItem(idx, f, d)}
                    />
                    <RestField
                      value={resolveRestSeconds(item, allExercises.find((e) => e.id === item.exerciseId))}
                      overridden={typeof item.restSeconds === 'number'}
                      onChange={(s) => setRest(idx, s)}
                      onReset={() => resetRest(idx)}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        )}

        <button
          onClick={() => setSelectingExercise(true)}
          className="ui-secondary w-full border border-dashed border-accent/30 text-accent-light"
        >
          + 添加动作
        </button>
        {error && <p role="alert" className="mt-3 text-sm text-red-500">{error}</p>}
      </div>

      <MotionLayer open={selectingExercise} kind="picker" native={false}>{selectingExercise && <ExercisePicker exercises={allExercises} selectedIds={items.map(item=>item.exerciseId)} title="选择训练动作" onSelect={item=>addExercise(item.id)} onCreate={addCustomExercise} onClose={()=>setSelectingExercise(false)}/>}</MotionLayer>

      {items.length > 0 && (
        <button type="button" disabled={starting} onClick={() => void startWorkout()} className="star-cta w-full h-12 rounded-xl text-sm">
          {starting ? '启动中…' : `开始训练 (${items.length} 个动作)`}
        </button>
      )}
    </div>
  )
}
