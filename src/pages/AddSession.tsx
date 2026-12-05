import MotionLayer from '../components/MotionLayer'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Trash2 } from 'lucide-react'
import { db } from '../db'
import { type ExerciseRecord } from '../types'
import { isTooShortToRecord } from '../lib/session'
import { AEROBIC_TYPES } from '../lib/aerobic'
import { recordsFromTemplate } from '../lib/templateWorkout'
import { localDateKeyOf, toLocalDateKey } from '../lib/date'
import { isRestSession } from '../lib/week'
import { archiveAccountSession } from '../data/accountArchive'
import { useWorkspace } from '../data/useWorkspace'
import ExercisePicker from '../components/ExercisePicker'
import { X } from '../components/AppIcon'
import type { WorkoutStorage } from '../data/accountTraining'

const toLocalInput = (d: Date) => {
  const pad = (n: number) => n.toString().padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

// 力量和有氧的记录形状差别很大：力量是一堆动作 × 组，有氧只有一个时长（+可选距离）。
// 所以整张表单跟着类型切，而不是在同一条路径上塞一堆条件分支。
type SessionMode = 'strength' | 'aerobic'

export default function AddSession({ storage = db, homePath = '/history', accountMode = false }: { storage?: WorkoutStorage; homePath?: string; accountMode?: boolean }) {
  const navigate = useNavigate()
  const workspace = useWorkspace()
  const templates = workspace.templates.filter(t => !t.id.startsWith('quick-preset-'))
  const allExercises = useLiveQuery(() => storage.exercises.toArray(), [storage]) ?? []
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')

  // 首页有氧卡片会带 ?aerobic=1&name=跑步 进来：直接落在有氧表单并填好项目名。
  const [params] = useSearchParams()
  const presetAerobic = params.get('aerobic') === '1'
  const presetName = params.get('name')?.trim() ?? ''
  const [mode, setMode] = useState<SessionMode>(presetAerobic ? 'aerobic' : 'strength')
  const [name, setName] = useState(() => presetAerobic ? (presetName || AEROBIC_TYPES[0]) : '自由训练')
  const [date, setDate] = useState(() => toLocalInput(new Date()))
  const [duration, setDuration] = useState(presetAerobic ? 30 : 60)
  const [distance, setDistance] = useState('')
  const [exercises, setExercises] = useState<ExerciseRecord[]>([])
  const [selectingExercise, setSelectingExercise] = useState(false)

  const isAerobic = mode === 'aerobic'

  // 切类型时顺手把默认名换掉：「自由训练」是有氧的错误名字，还会污染 Stats 的类型分组
  // （Stats 按 templateName 分组统计有氧项目）。
  const switchMode = (next: SessionMode) => {
    if (next === mode) return
    if (next === 'aerobic' && (name.trim() === '' || name === '自由训练')) setName(AEROBIC_TYPES[0])
    if (next === 'strength' && (AEROBIC_TYPES as readonly string[]).includes(name)) setName('自由训练')
    setMode(next)
  }


  const applyTemplate = (templateId: string) => {
    const tpl = templates.find(t => t.id === templateId)
    if (!tpl) return
    setName(tpl.name)
    const built = recordsFromTemplate(tpl.items, allExercises).map(ex => ({
      ...ex,
      sets: ex.sets.map(s => ({ ...s, completed: true })),
    }))
    setExercises(built)
  }

  const addExercise = (exerciseId: string, exerciseName: string) => {
    setExercises([...exercises, {
      exerciseId,
      exerciseName,
      sets: [{ weight: undefined, reps: 12, completed: true }],
    }])
    setSelectingExercise(false)
  }

  const addCustomExercise = async (name: string, part: string) => {
    const existing=(await storage.exercises.toArray()).find(item=>item.name===name && item.bodyPart===part)
    const id=existing?.id ?? crypto.randomUUID()
    if (!existing) await storage.exercises.add({id,name,bodyPart:part,createdAt:Date.now()})
    addExercise(id,name)
  }

  const addSet = (exIdx: number) => {
    setExercises(exercises.map((ex, i) => {
      if (i !== exIdx) return ex
      const prev = ex.sets[ex.sets.length - 1]
      return { ...ex, sets: [...ex.sets, { weight: prev?.weight, reps: prev?.reps ?? 12, completed: true }] }
    }))
  }

  const removeSet = (exIdx: number, setIdx: number) => {
    setExercises(exercises.map((ex, i) =>
      i === exIdx ? { ...ex, sets: ex.sets.filter((_, j) => j !== setIdx) } : ex
    ))
  }

  const updateSet = (exIdx: number, setIdx: number, field: 'weight' | 'reps', value: number | undefined) => {
    setExercises(exercises.map((ex, i) =>
      i === exIdx ? { ...ex, sets: ex.sets.map((s, j) => j === setIdx ? { ...s, [field]: value } : s) } : ex
    ))
  }

  const removeExercise = (exIdx: number) => {
    setExercises(exercises.filter((_, i) => i !== exIdx))
  }

  const handleSave = async () => {
    if (saving) return
    // 力量训练必须有动作；有氧本来就只有时长（和可选距离）
    if (!isAerobic && exercises.length === 0) return

    // A cleared datetime-local gives "" -> new Date("") is an Invalid Date and
    // toISOString() would throw, silently losing the whole record.
    const parsedDate = date ? new Date(date) : null
    if (!parsedDate || Number.isNaN(parsedDate.getTime())) {
      alert('请先选择训练时间')
      return
    }

    // 留空(0) 视为「时长未知」，允许；但明确填了不足 1 分钟的要拦住。
    // 有氧豁免：爬几趟楼梯就是几十秒，拦掉用户就没法先建记录、再回详情页改时长。
    const minutes = Number(duration)
    const seconds = Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes * 60) : 0
    if (isTooShortToRecord(seconds, { aerobic: isAerobic })) {
      alert('训练时长不足 1 分钟，不会记入训练记录')
      return
    }

    const km = Number(distance)
    setSaving(true); setSaveError('')
    try {
    await storage.sessions.add({
      id: crypto.randomUUID(),
      templateName: name.trim() || (isAerobic ? '有氧' : '自由训练'),
      date: parsedDate.toISOString(),
      duration: seconds,
      exercises: isAerobic ? [] : exercises,
      finished: true,
      // 只有有氧才写这两个字段，力量记录不背它们
      ...(isAerobic
        ? { aerobic: true, distance: distance && Number.isFinite(km) ? km : undefined }
        : {}),
    })

    // 补录成功后，自动移除同一天被系统记上的「休息日」记录
    const targetDayKey = toLocalDateKey(parsedDate)
    const sameDayRest = workspace.sessions.filter(
      s => isRestSession(s) && localDateKeyOf(s.date) === targetDayKey,
    )
    for (const restRow of sameDayRest) {
      if (accountMode && workspace.account) {
        await archiveAccountSession(workspace.account, restRow.id).catch(() => {})
      } else {
        await storage.sessions.delete(restRow.id).catch(() => {})
      }
    }

    navigate(homePath)
    } catch (error) { setSaveError(error instanceof Error ? error.message : '保存失败，请保留页面重试') }
    finally { setSaving(false) }
  }

  return (
    <div className="px-4 pt-5 space-y-4 pb-8">
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-primary">补录训练</h1>
          <p className="text-xs text-muted">{accountMode ? '保存后自动同步' : '只记录，不改历史'}</p>
        </div>
        <button type="button" className="ui-secondary min-h-9 px-3.5 text-xs" onClick={() => navigate(homePath)}>取消</button>
      </header>
      {saveError && <p role="alert" className="ui-notice text-red-400 text-xs">{saveError}</p>}

      <div className="space-y-4">
        {/* 力量 / 有氧 */}
        <div className="grid grid-cols-2 rounded-full bg-surface-1 border border-border p-1 text-xs">
          {([
            { value: 'strength', label: '力量训练' },
            { value: 'aerobic', label: '有氧训练' },
          ] as const).map(item => (
            <button
              key={item.value}
              type="button"
              onClick={() => switchMode(item.value)}
              className={`h-9 rounded-full transition ${mode === item.value ? 'bg-action text-on-action font-semibold' : 'text-muted'}`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* 力量模板快选 */}
        {!isAerobic && templates.length > 0 && (
          <div className="space-y-1.5">
            <span className="text-xs text-muted block px-0.5">从模板填充（可选）</span>
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
              {templates.map(tpl => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl.id)}
                  className={`shrink-0 px-3 py-1.5 rounded-full border text-xs transition ${
                    name === tpl.name
                      ? 'bg-accent-soft border-accent text-accent-light font-semibold'
                      : 'bg-surface-1 border-border text-secondary hover:text-primary'
                  }`}
                >
                  {tpl.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Basic info */}
        <div className="bg-surface-1 rounded-2xl p-4 border border-border shadow-card">
          <div className="space-y-3">
            <div>
              <label className="text-muted text-xs mb-1.5 block">训练名称</label>
              <input
                aria-label="训练名称"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={isAerobic ? '如：跑步' : '如：肩训日'}
                className="w-full bg-surface-0 text-primary px-4 py-3 rounded-xl text-base outline-none border border-border focus:border-accent/50 transition-colors placeholder:text-muted"
              />
              {/* 快选：名字必须和首页入口一致，否则 Stats 会把同一项目算成两项 */}
              {isAerobic && (
                <div className="flex flex-wrap gap-2 mt-2">
                  {AEROBIC_TYPES.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setName(t)}
                      className={`px-3 py-1.5 rounded-lg text-xs border transition-colors ${
                        name === t
                          ? 'bg-accent/15 border-accent/40 text-accent-light'
                          : 'bg-surface-2 border-border text-secondary active:bg-surface-3'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div>
              <label className="text-muted text-xs mb-1.5 block">训练时间</label>
              <input
                aria-label="训练时间"
                type="datetime-local"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full bg-surface-0 text-primary px-4 py-3 rounded-xl text-base outline-none border border-border focus:border-accent/50 transition-colors"
              />
            </div>
            <div className={isAerobic ? 'grid grid-cols-2 gap-3' : ''}>
              <div>
                <label className="text-muted text-xs mb-1.5 block">
                  {isAerobic ? '时长（分钟）' : '训练时长（分钟）'}
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  aria-label="训练时长分钟"
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value))}
                  // min=0 + step=0.5：有氧可以只练几十秒，写 0.5 就是 30 秒。
                  // 力量填了不足 1 分钟仍会被 isTooShortToRecord 拦下并提示。
                  min="0"
                  step="0.5"
                  className="w-full bg-surface-0 text-primary px-4 py-3 rounded-xl text-base outline-none border border-border focus:border-accent/50 transition-colors font-mono"
                />
              </div>
              {isAerobic && (
                <div>
                  <label className="text-muted text-xs mb-1.5 block">距离 km（可留空）</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    aria-label="距离公里"
                    value={distance}
                    onChange={(e) => setDistance(e.target.value)}
                    min="0"
                    step="0.1"
                    placeholder="如 5.2"
                    className="w-full bg-surface-0 text-primary px-4 py-3 rounded-xl text-base outline-none border border-border focus:border-accent/50 transition-colors font-mono placeholder:text-muted"
                  />
                </div>
              )}
            </div>
            {isAerobic && (
              <p className="text-muted text-[10px] leading-relaxed">
                {accountMode ? '有氧训练可按实际时长补录。' : '有氧不限制最短时长，几十秒也能先存下来，之后在详情页改。'}
              </p>
            )}
          </div>
        </div>

        {/* Exercises（只有力量训练才有动作） */}
        {!isAerobic && (
        <div className="bg-surface-1 rounded-2xl p-4 border border-border shadow-card">
          <h3 className="text-primary font-semibold text-sm mb-3">训练动作</h3>

          {exercises.length === 0 ? (
            <p className="text-muted text-xs text-center py-4">点击下方添加动作</p>
          ) : (
            <div className="space-y-3 mb-3">
              {exercises.map((ex, exIdx) => (
                <div key={exIdx} className="bg-surface-2 rounded-xl p-3">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-primary text-sm font-medium">{ex.exerciseName}</span>
                    <button onClick={() => removeExercise(exIdx)} className="p-1 text-muted active:text-red-400">
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {ex.sets.map((set, setIdx) => (
                      <div key={setIdx} className="flex items-center gap-2">
                        <span className="text-muted text-xs w-4">{setIdx + 1}</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          value={set.weight ?? ''}
                          onChange={(e) => updateSet(exIdx, setIdx, 'weight', e.target.value ? Number(e.target.value) : undefined)}
                          placeholder="重量"
                          className="flex-1 min-w-0 bg-surface-1 text-primary text-center py-1.5 rounded-lg text-xs outline-none border border-border font-mono placeholder:text-muted"
                        />
                        <span className="text-muted text-xs">kg</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          value={set.reps ?? ''}
                          onChange={(e) => updateSet(exIdx, setIdx, 'reps', e.target.value ? Number(e.target.value) : undefined)}
                          placeholder="次数"
                          className="flex-1 min-w-0 bg-surface-1 text-primary text-center py-1.5 rounded-lg text-xs outline-none border border-border font-mono placeholder:text-muted"
                        />
                        <span className="text-muted text-xs">次</span>
                        {ex.sets.length > 1 && (
                          <button onClick={() => removeSet(exIdx, setIdx)} className="p-1 text-muted active:text-red-400">
                            <X size={12} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                  <button
                    onClick={() => addSet(exIdx)}
                    className="w-full mt-2 py-1.5 border border-dashed border-surface-3 rounded-lg text-muted text-xs active:bg-surface-1 transition-colors"
                  >
                    + 添加一组
                  </button>
                </div>
              ))}
            </div>
          )}

          <button
            onClick={() => setSelectingExercise(true)}
            className="w-full py-3 border border-dashed border-surface-3 rounded-xl text-secondary text-sm active:bg-surface-2 transition-colors"
          >
            + 添加动作
          </button>
        </div>
        )}

      </div>

      <button
        type="button"
        onClick={() => void handleSave()}
        disabled={saving || (!isAerobic && exercises.length === 0)}
        className="star-cta w-full h-12 rounded-xl text-sm"
      >
        {saving ? '保存中…' : '保存记录'}
      </button>

      {/* Exercise selector */}
      <MotionLayer open={selectingExercise} kind="picker" native={false}>{selectingExercise && <ExercisePicker exercises={allExercises} title="选择补录动作" onSelect={item=>addExercise(item.id,item.name)} onCreate={addCustomExercise} onClose={()=>setSelectingExercise(false)}/>}</MotionLayer>

    </div>
  )
}
