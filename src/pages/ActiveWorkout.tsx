import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Dumbbell,
  FileText,
  Flame,
  Image as ImageIcon,
  ListChecks,
  Plus,
  Route,
  Timer,
  Trash2,
} from 'lucide-react'
import { db } from '../db'
import { type BodyPart, type ExerciseRecord, type SetRecord, type TemplateItem } from '../types'
import ExercisePicker from '../components/ExercisePicker'
import ConfirmDialog from '../components/ConfirmDialog'
import NumericKeypadSheet from '../components/NumericKeypadSheet'
import SheetFrame from '../components/SheetFrame'
import RestField from '../components/RestField'
import { useAccount } from '../data/accountContext'
import { updateRestPush } from '../api/restPush'
import { alertRestDone, primeAudio } from '../lib/feedback'
import { useWakeLock } from '../lib/useWakeLock'
import { clampWorkoutDuration, isTooShortToRecord, MAX_WORKOUT_SECONDS, MIN_SESSION_SECONDS, normalizeSession } from '../lib/session'
import { normalizeTemplate } from '../lib/template'
import { appendWorkoutSet, moveItem, removeWorkoutSet, toggleWorkoutSetType, workoutSetNumber } from '../lib/workoutEntry'
import { recordsFromTemplate } from '../lib/templateWorkout'
import { clampRestSeconds, formatRest, resolveRestSeconds } from '../lib/rest'
import { clampRpe, isCountedSet, sessionVolume } from '../lib/set'
import { downloadPoster, renderWorkoutPoster } from '../lib/workoutPoster'
import { editAccountExercise, ensureRecordIds, type WorkoutStorage } from '../data/accountTraining'

type ConfirmState =
  | { kind: 'finish' }
  | { kind: 'remove-set'; exIdx: number; setIdx: number }
  | { kind: 'remove-exercise'; index: number; name: string }
  | { kind: 'replace-exercise'; index: number; name: string }

const MAX_NOTES_LENGTH = 500

const formatTime = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return h > 0
    ? `${h}:${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`
    : `${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`
}

function daysAgoLabel(dateStr: string) {
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diff = Math.round((startOfDay(new Date()) - startOfDay(new Date(dateStr))) / 86400000)
  if (diff <= 0) return '今天'
  if (diff === 1) return '昨天'
  if (diff < 30) return `${diff}天前`
  return `${Math.floor(diff / 30)}个月前`
}

function formatPrevSets(sets: SetRecord[]) {
  const shown = sets.slice(0, 3).map(s => `${s.weight ?? '-'}×${s.reps ?? '-'}`).join(' · ')
  return sets.length > 3 ? `${shown} +${sets.length - 3}` : shown
}

function secondsToMinutesInput(seconds: number): string {
  return Number.isFinite(seconds) && seconds > 0 ? String(Math.floor(seconds / 60)) : ''
}

async function ensureCustomExercise(storage: WorkoutStorage, name: string, bodyPart: BodyPart): Promise<string> {
  const existing = (await storage.exercises.toArray()).find(e => e.name === name && e.bodyPart === bodyPart)
  if (existing) return existing.id
  const id = crypto.randomUUID()
  await storage.exercises.add({ id, name, bodyPart, createdAt: Date.now() })
  return id
}

export default function ActiveWorkout({ storage = db, homePath = '/', accountMode = false }: {
  storage?: WorkoutStorage
  homePath?: string
  accountMode?: boolean
}) {
  const { sessionId } = useParams<{ sessionId: string }>()
  const navigate = useNavigate()
  const { user } = useAccount()
  const pushAccount = user?.id

  const session = useLiveQuery(async () => {
    const raw = await storage.sessions.get(sessionId!)
    return raw ? normalizeSession(raw) : raw
  }, [sessionId, storage])

  const allExercises = useLiveQuery(() => storage.exercises.toArray(), [storage]) ?? []

  const [exercises, updateExercises] = useState<ExerciseRecord[]>([])
  const setExercises = useCallback(
    (next: ExerciseRecord[]) => updateExercises(accountMode ? ensureRecordIds(next) : next),
    [accountMode],
  )
  const [storageError, setStorageError] = useState('')
  const reportSaveError = useCallback((error?: unknown) => {
    const detail = error instanceof Error && error.message ? error.message : ''
    setStorageError(detail || '本机保存失败，请勿关闭页面。请检查可用存储空间后重试。')
  }, [])

  const [finished, setFinished] = useState(false)
  const [showSummary, setShowSummary] = useState(false)
  const [autoFinishedNotice, setAutoFinishedNotice] = useState(false)
  const [discardedSeconds, setDiscardedSeconds] = useState<number | null>(null)

  const [now, setNow] = useState(() => Date.now())
  const [finalElapsed, setFinalElapsed] = useState(0)
  const timerRef = useRef<number | null>(null)
  const restTimerRef = useRef<number | null>(null)
  const restAlertedRef = useRef<number | null>(null)

  const [restEndTime, setRestEndTime] = useState<number | null>(null)
  const [focusedExercise, setFocusedExercise] = useState(0)
  const [selectedSet, setSelectedSet] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const initializedForRef = useRef<string | null>(null)

  const [notesOpen, setNotesOpen] = useState(false)
  const [notesInput, setNotesInput] = useState('')
  const notesTimerRef = useRef<number | null>(null)

  const [distance, setDistance] = useState('')
  const [durationInput, setDurationInput] = useState('')

  const [lastPerf, setLastPerf] = useState<Record<string, { sets: SetRecord[]; date: string }>>({})
  const [templateItems, setTemplateItems] = useState<TemplateItem[]>([])

  const [keypad, setKeypad] = useState<{ exIdx: number; setIdx: number; field: 'weight' | 'reps' | 'rpe' } | null>(null)
  const [setMenu, setSetMenu] = useState<{ exIdx: number; setIdx: number } | null>(null)
  const [restEditorExIdx, setRestEditorExIdx] = useState<number | null>(null)
  const [selectingExercise, setSelectingExercise] = useState(false)
  const [replacingExercise, setReplacingExercise] = useState<number | null>(null)
  const [confirm, setConfirm] = useState<ConfirmState | null>(null)
  const [restSaveStatus, setRestSaveStatus] = useState('')
  const [posterUrl, setPosterUrl] = useState<string | null>(null)
  const [posterBusy, setPosterBusy] = useState(false)

  const elapsed = finished
    ? finalElapsed
    : session?.startTime
      ? Math.max(0, Math.floor((now - session.startTime) / 1000))
      : 0

  const restRemaining = restEndTime ? Math.max(0, Math.ceil((restEndTime - now) / 1000)) : 0

  const saveTimeoutRef = useRef<number | null>(null)
  const saveExercises = useCallback((exs: ExerciseRecord[], restEnd?: number) => {
    if (!sessionId) return
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current)
    const save = () => {
      void storage.sessions.update(sessionId, {
        exercises: exs,
        restEndTime: restEnd,
      }).catch(reportSaveError)
    }
    if (accountMode) save()
    else saveTimeoutRef.current = window.setTimeout(save, 300)
  }, [sessionId, storage, accountMode, reportSaveError])

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!session || initializedForRef.current === sessionId) return
    initializedForRef.current = sessionId ?? null

    if (session.finished) {
      setExercises(session.exercises)
      setFinalElapsed(session.duration)
      setNotesInput(session.notes ?? '')
      setDurationInput(secondsToMinutesInput(session.duration))
      setDistance(session.distance != null ? String(session.distance) : '')
      setFinished(true)
      setShowSummary(true)
      setLoaded(true)
      return
    }

    if (session.exercises.length > 0) {
      setExercises(session.exercises)
      setLoaded(true)
    } else {
      const presetKey = `preset-${sessionId}`
      const presetData = sessionStorage.getItem(presetKey)
      if (presetData) {
        let presetItems: unknown
        try { presetItems = JSON.parse(presetData) } catch { presetItems = null }
        setExercises(recordsFromTemplate(presetItems))
        sessionStorage.removeItem(presetKey)
        setLoaded(true)
      } else if (session.templateId) {
        storage.templates.get(session.templateId).then(raw => {
          const template = raw ? normalizeTemplate(raw) : null
          if (template && template.items.length > 0) setExercises(recordsFromTemplate(template.items))
          setLoaded(true)
        })
      } else {
        setLoaded(true)
      }
    }

    if (session.restEndTime && session.restEndTime > Date.now()) {
      setRestEndTime(session.restEndTime)
    }
    setNotesInput(session.notes ?? '')
  }, [session, sessionId, storage, setExercises])

  useEffect(() => {
    if (!session?.templateId) return
    let cancelled = false
    storage.templates.get(session.templateId).then(raw => {
      if (!cancelled) setTemplateItems(raw ? normalizeTemplate(raw).items : [])
    })
    return () => { cancelled = true }
  }, [session?.templateId, storage])
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    if (finished) return
    timerRef.current = window.setInterval(() => setNow(Date.now()), 1000)
    return () => { if (timerRef.current) clearInterval(timerRef.current) }
  }, [finished])

  useEffect(() => {
    if (!restEndTime || Date.now() >= restEndTime) return
    restTimerRef.current = window.setInterval(() => {
      const t = Date.now()
      setNow(t)
      if (t >= restEndTime) {
        if (restAlertedRef.current !== restEndTime) {
          restAlertedRef.current = restEndTime
          alertRestDone()
        }
        setRestEndTime(null)
        if (restTimerRef.current) clearInterval(restTimerRef.current)
      }
    }, 1000)
    return () => { if (restTimerRef.current) clearInterval(restTimerRef.current) }
  }, [restEndTime])

  useEffect(() => {
    if (finished || !loaded) return
    saveExercises(exercises, restEndTime ?? undefined)
  }, [exercises, restEndTime, finished, loaded, saveExercises])

  useWakeLock(!finished && loaded)

  useEffect(() => {
    if (!sessionId) return
    let cancelled = false
    storage.sessions.toArray().then(all => {
      if (cancelled) return
      const map: Record<string, { sets: SetRecord[]; date: string }> = {}
      all
        .filter(s => s.finished && s.id !== sessionId)
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
        .forEach(s => {
          for (const ex of s.exercises) {
            const done = ex.sets.filter(isCountedSet)
            if (!done.length) continue
            if (!map[ex.exerciseId]) map[ex.exerciseId] = { sets: done, date: s.date }
            if (!map[ex.exerciseName]) map[ex.exerciseName] = { sets: done, date: s.date }
          }
        })
      setLastPerf(map)
    }).catch(() => {})
    return () => { cancelled = true }
  }, [sessionId, storage])

  const selectionReady = useRef(false)
  useEffect(() => {
    if (!loaded || selectionReady.current || !exercises.length) return
    selectionReady.current = true
    const exIndex = exercises.findIndex(ex => ex.sets.some(s => !s.completed))
    const idx = exIndex === -1 ? 0 : exIndex
    const setIdx = exercises[idx]?.sets.findIndex(s => !s.completed) ?? 0
    setFocusedExercise(idx)
    setSelectedSet(Math.max(0, setIdx))
  }, [loaded, exercises])

  useEffect(() => {
    if (!pushAccount || !sessionId) return
    if (restEndTime == null) {
      void updateRestPush(pushAccount, sessionId, undefined).catch(() => {})
      return
    }
    void updateRestPush(pushAccount, sessionId, restEndTime).catch(() => {})
  }, [pushAccount, sessionId, restEndTime])

  const restFor = (exIdx: number) => {
    const ex = exercises[exIdx]
    if (!ex) return 150
    const tpl = templateItems.find(item => item.exerciseId === ex.exerciseId)
    const lib = allExercises.find(item => item.id === ex.exerciseId)
    return resolveRestSeconds(
      ex.restSeconds !== undefined
        ? { exerciseId: ex.exerciseId, exerciseName: ex.exerciseName, defaultSets: 1, defaultReps: 12, restSeconds: ex.restSeconds }
        : tpl,
      lib,
    )
  }

  const updateSet = (exIdx: number, setIdx: number, field: 'weight' | 'reps' | 'rpe', value?: number) => {
    if (finished) return
    setExercises(
      exercises.map((ex, i) =>
        i === exIdx
          ? {
              ...ex,
              sets: ex.sets.map((s, j) => (j === setIdx ? { ...s, [field]: value } : s)),
            }
          : ex,
      ),
    )
  }

  const toggleSet = (exIdx: number, setIdx: number) => {
    if (finished) return
    const target = exercises[exIdx]?.sets[setIdx]
    if (!target) return
    const completing = !target.completed
    if (completing) {
      primeAudio()
      const seconds = restFor(exIdx)
      setRestEndTime(now + seconds * 1000)
    }
    setExercises(
      exercises.map((ex, i) =>
        i === exIdx
          ? {
              ...ex,
              sets: ex.sets.map((s, j) => (j === setIdx ? { ...s, completed: completing } : s)),
            }
          : ex,
      ),
    )
  }

  const addSet = (exIdx: number, warmup = false) => {
    if (finished) return
    setExercises(exercises.map((ex, i) => (i === exIdx ? appendWorkoutSet(ex, warmup) : ex)))
  }

  const applyLastPerf = (exIdx: number, prevSets: SetRecord[]) => {
    if (finished || !prevSets.length) return
    setExercises(
      exercises.map((ex, i) => {
        if (i !== exIdx) return ex
        let workIdx = 0
        return {
          ...ex,
          sets: ex.sets.map(s => {
            if (s.warmup) return s
            const ref = prevSets[Math.min(workIdx, prevSets.length - 1)]
            workIdx++
            if (s.completed) return s
            return {
              ...s,
              weight: s.weight ?? ref.weight,
              reps: s.reps ?? ref.reps,
            }
          }),
        }
      }),
    )
  }

  const reorderExercise = (index: number, target: number) => {
    if (index < 0 || target < 0 || index >= exercises.length || target >= exercises.length || index === target) return
    setExercises(moveItem(exercises, index, target))
    setFocusedExercise(curr =>
      curr === index ? target : curr > index && curr <= target ? curr - 1 : curr < index && curr >= target ? curr + 1 : curr,
    )
  }

  const addExerciseFromLib = (exerciseId: string, exerciseName: string) => {
    if (finished) return
    const record = recordsFromTemplate([{ exerciseId, exerciseName, defaultSets: 1, defaultReps: 12 }], allExercises)[0]
    if (replacingExercise != null) {
      setExercises(exercises.map((ex, i) => (i === replacingExercise ? record : ex)))
      setFocusedExercise(replacingExercise)
      setSelectedSet(0)
      setReplacingExercise(null)
    } else {
      setFocusedExercise(exercises.length)
      setSelectedSet(0)
      setExercises([...exercises, record])
    }
    setSelectingExercise(false)
  }

  const addCustomExercise = async (name: string, part: string) => {
    if (finished) return
    const n = name.trim()
    if (!n) return
    try {
      const id = await ensureCustomExercise(storage, n, (part || '肩') as BodyPart)
      addExerciseFromLib(id, n)
      setSelectingExercise(false)
    } catch (error) {
      setStorageError(error instanceof Error ? error.message : '动作保存失败，请重试')
    }
  }

  const saveNotes = (value: string) => {
    if (!sessionId || finished) return
    if (notesTimerRef.current) clearTimeout(notesTimerRef.current)
    notesTimerRef.current = window.setTimeout(() => {
      void storage.sessions.update(sessionId, { notes: value.trim() || undefined }).catch(reportSaveError)
    }, 400)
  }

  const finishWorkout = async (autoFinish = false) => {
    if (!sessionId) return
    try {
      if (timerRef.current) clearInterval(timerRef.current)
      if (restTimerRef.current) clearInterval(restTimerRef.current)
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current)
      if (notesTimerRef.current) clearTimeout(notesTimerRef.current)

      const rawDuration = session?.startTime ? Math.floor((now - session.startTime) / 1000) : 0
      const duration = clampWorkoutDuration(rawDuration)

      if (isTooShortToRecord(duration, { aerobic: session?.aerobic === true })) {
        if (!accountMode) await storage.sessions.delete(sessionId)
        setDiscardedSeconds(duration)
        setFinished(true)
        return
      }

      setFinalElapsed(duration)
      setDurationInput(secondsToMinutesInput(duration))
      await storage.sessions.update(sessionId, {
        exercises: exercises.map((ex, i) => ({ ...ex, restSeconds: restFor(i) })),
        duration,
        finished: true,
        restEndTime: undefined,
        distance: distance ? Number(distance) : undefined,
        notes: notesInput.trim() || undefined,
      })
      if (autoFinish) setAutoFinishedNotice(true)
      setFinished(true)
      setShowSummary(true)
    } catch (error) {
      reportSaveError(error)
    }
  }

  const finishWorkoutRef = useRef(finishWorkout)
  useEffect(() => {
    finishWorkoutRef.current = finishWorkout
  })
  const autoFinishedRef = useRef(false)
  useEffect(() => {
    if (!loaded || finished || !session?.startTime || autoFinishedRef.current) return
    if (elapsed < MAX_WORKOUT_SECONDS) return
    autoFinishedRef.current = true
    void finishWorkoutRef.current(true)
  }, [loaded, finished, session?.startTime, elapsed])

  const abandonWorkout = async () => {
    if (!sessionId) return
    const duration = session?.startTime ? Math.floor((now - session.startTime) / 1000) : 0
    if (!isTooShortToRecord(duration, { aerobic: session?.aerobic === true })) {
      setStorageError('训练已超过 1 分钟，请点「结束训练」保存。')
      return
    }
    try {
      await storage.sessions.delete(sessionId)
      if (pushAccount) void updateRestPush(pushAccount, sessionId, undefined).catch(() => {})
      navigate(homePath, { replace: true })
    } catch {
      setStorageError('放弃失败，请重试；本次记录仍保留在本机。')
    }
  }

  const saveAerobicField = async (field: 'duration' | 'distance', raw: string) => {
    if (!sessionId || (accountMode && finished)) return
    if (field === 'duration') {
      const minutes = Number(raw)
      await storage.sessions.update(sessionId, {
        duration: Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes * 60) : 0,
      }).catch(reportSaveError)
      return
    }
    const km = Number(raw)
    await storage.sessions.update(sessionId, {
      distance: Number.isFinite(km) && km > 0 ? km : undefined,
    }).catch(reportSaveError)
  }

  if (!session) {
    return (
      <div className="gt-workout items-center justify-center p-6 text-sm text-secondary">
        正在读取训练数据…
      </div>
    )
  }

  if (discardedSeconds !== null) {
    return (
      <div className="gt-workout items-center justify-center p-6 text-center">
        <div className="gt-ex-card max-w-sm space-y-4">
          <p className="text-lg font-bold text-primary">本次训练不足 1 分钟</p>
          <p className="text-sm text-secondary">用时 {discardedSeconds} 秒，未写入历史记录。</p>
          <button
            type="button"
            className="gt-dock-pri w-full"
            onClick={async () => {
              if (accountMode && sessionId) await storage.sessions.delete(sessionId).catch(() => {})
              navigate(homePath, { replace: true })
            }}
          >
            返回首页
          </button>
        </div>
      </div>
    )
  }

  const isAerobic = session.aerobic === true
  const totalSets = exercises.reduce((sum, ex) => sum + ex.sets.length, 0)
  const completedSets = exercises.reduce((sum, ex) => sum + ex.sets.filter(s => s.completed).length, 0)
  const workingSets = exercises.reduce((sum, ex) => sum + ex.sets.filter(isCountedSet).length, 0)
  const completedExercises = exercises.filter(ex => ex.sets.some(isCountedSet))
  const totalVolumeKg = isAerobic ? 0 : Math.round(sessionVolume(exercises))
  const progress = totalSets > 0 ? (completedSets / totalSets) * 100 : 0

  const generatePoster = async () => {
    if (posterBusy) return
    setPosterBusy(true)
    try {
      const url = await renderWorkoutPoster({
        title: session.templateName || '自由训练',
        dateIso: session.date,
        durationSeconds: elapsed,
        isAerobic,
        distanceKm: distance ? Number(distance) : session.distance,
        exercises,
        userName: user?.displayName || user?.username,
      })
      setPosterUrl(url)
    } catch {
      setStorageError('战报生成失败，请重试。')
    } finally {
      setPosterBusy(false)
    }
  }

  if (showSummary) {
    return (
      <div
        className="min-h-dvh bg-surface-0 text-primary px-4 pb-12"
        style={{ paddingTop: 'calc(20px + env(safe-area-inset-top))' }}
      >
        <div className="max-w-[560px] mx-auto space-y-4">
          <header className="flex items-center justify-between">
            <div>
              <h1 className="text-lg font-semibold">训练总结</h1>
              <p className="text-xs text-muted">已自动同步，可在历史中随时回顾</p>
            </div>
            <button type="button" className="ui-secondary min-h-9 px-3.5 text-xs" onClick={() => navigate(homePath)}>关闭</button>
          </header>

          {storageError && <p role="alert" className="ui-notice text-red-400">{storageError}</p>}
          {autoFinishedNotice && <p role="status" className="ui-notice">训练已达到单次最长 3 小时上限，已自动结束并保存本次记录。</p>}

          <section className="spotlight-card p-5 text-center space-y-2.5">
            <div className="w-20 h-20 rounded-3xl bg-white ring-1 ring-black/5 shadow-sm overflow-hidden flex items-center justify-center mx-auto">
              <img src="/assets/badge-volume-50t.jpg" alt="训练完成奖杯" className="w-full h-full object-contain" />
            </div>
            <p className="text-xs text-accent-light font-semibold tracking-wide pt-0.5">WORKOUT COMPLETE</p>
            <h2 className="text-2xl font-semibold">完成，收下今天的积累</h2>
            <p className="text-xs text-secondary">{session.templateName || '自由训练'} · {new Date(session.date).toLocaleDateString('zh-CN')}</p>
            {!isAerobic && totalVolumeKg > 0 && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-accent-soft text-accent-light text-xs font-semibold tabular-nums">
                <Flame size={13} />
                本次累计举起 {totalVolumeKg >= 1000 ? `${(totalVolumeKg / 1000).toFixed(2)} 吨` : `${totalVolumeKg} kg`}
              </div>
            )}
          </section>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="spotlight-card p-3.5 space-y-1">
              <div className="flex items-center gap-1.5 text-xs text-muted"><Clock size={14} /><span>时长</span></div>
              {isAerobic ? (
                <label className="flex items-baseline gap-1">
                  <input aria-label="有氧时长（分钟）" type="number" inputMode="numeric" min="0" value={durationInput} disabled={accountMode} onChange={e => setDurationInput(e.target.value)} onBlur={() => void saveAerobicField('duration', durationInput)} placeholder="0" className="w-16 bg-transparent text-xl font-semibold outline-none border-b border-border" />
                  <small className="text-xs text-muted">分</small>
                </label>
              ) : <strong className="block text-xl font-semibold tabular-nums">{formatTime(elapsed)}</strong>}
            </div>
            {isAerobic ? (
              <div className="spotlight-card p-3.5 space-y-1">
                <div className="flex items-center gap-1.5 text-xs text-muted"><Route size={14} /><span>距离</span></div>
                <label className="flex items-baseline gap-1">
                  <input aria-label="有氧距离（公里）" type="number" inputMode="decimal" value={distance} disabled={accountMode} onChange={e => setDistance(e.target.value)} onBlur={() => void saveAerobicField('distance', distance)} placeholder="0" step="0.1" className="w-16 bg-transparent text-xl font-semibold outline-none border-b border-border" />
                  <small className="text-xs text-muted">km</small>
                </label>
              </div>
            ) : (
              <>
                <div className="spotlight-card p-3.5 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs text-muted"><Flame size={14} /><span>力量总容量</span></div>
                  <strong className="block text-xl font-semibold text-accent-light tabular-nums">
                    {totalVolumeKg >= 1000 ? `${(totalVolumeKg / 1000).toFixed(2)}` : totalVolumeKg}
                    <small className="text-xs font-normal text-muted ml-1">{totalVolumeKg >= 1000 ? '吨' : 'kg'}</small>
                  </strong>
                </div>
                <div className="spotlight-card p-3.5 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs text-muted"><Dumbbell size={14} /><span>完成动作</span></div>
                  <strong className="block text-xl font-semibold tabular-nums">{completedExercises.length}<small className="text-xs font-normal text-muted ml-1">个</small></strong>
                </div>
                <div className="spotlight-card p-3.5 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs text-muted"><ListChecks size={14} /><span>有效工作组</span></div>
                  <strong className="block text-xl font-semibold tabular-nums">{workingSets}<small className="text-xs font-normal text-muted ml-1">组</small></strong>
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            disabled={posterBusy}
            onClick={() => void generatePoster()}
            className="star-cta w-full h-11 rounded-xl text-sm inline-flex items-center justify-center gap-2"
          >
            <ImageIcon size={16} />
            {posterBusy ? '正在生成战报图…' : '一键生成训练战报图'}
          </button>

          {!isAerobic && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-sm font-semibold">训练明细</h3>
                <span className="text-xs text-muted">仅展示有效工作组</span>
              </div>
              {exercises.filter(ex => ex.sets.some(isCountedSet)).map((ex, idx) => {
                const doneSets = ex.sets.filter(isCountedSet)
                return (
                  <article key={ex.id ?? idx} className="spotlight-card p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-semibold text-sm">{ex.exerciseName}</h4>
                      <span className="text-xs text-accent-light">{doneSets.length} 组</span>
                    </div>
                    <div className="grid grid-cols-4 text-xs text-muted pb-1 border-b border-border text-center">
                      <span>组</span><span>重量 kg</span><span>次数</span><span>RPE</span>
                    </div>
                    {doneSets.map((set, i) => (
                      <div key={set.id ?? i} className="grid grid-cols-4 text-xs py-1 text-center">
                        <span className="text-muted">{i + 1}</span>
                        <span className="font-medium">{set.weight ?? '—'}</span>
                        <span className="font-medium">{set.reps ?? '—'}</span>
                        <span className="text-secondary">{set.rpe ?? '—'}</span>
                      </div>
                    ))}
                  </article>
                )
              })}
            </section>
          )}

          <div className="flex gap-2.5 pt-2">
            <button type="button" className="ui-primary flex-1" onClick={() => navigate(homePath)}>返回首页</button>
            <button type="button" className="ui-secondary flex-1" onClick={() => navigate('/history')}>查看历史记录</button>
          </div>
        </div>

        <SheetFrame
          open={posterUrl !== null}
          title="训练战报图"
          onClose={() => setPosterUrl(null)}
          footer={posterUrl ? (
            <button
              type="button"
              className="ui-primary w-full inline-flex items-center justify-center gap-1.5"
              onClick={() => downloadPoster(posterUrl, `gtworkout-${new Date(session.date).toISOString().slice(0, 10)}.png`)}
            >
              <Download size={15} /> 保存图片到本地
            </button>
          ) : undefined}
        >
          {posterUrl && (
            <div className="space-y-2.5">
              <p className="text-xs text-muted text-center">手机端可直接长按下方战报图保存或转发微信</p>
              <div className="rounded-2xl overflow-hidden border border-border bg-white shadow-sm">
                <img src={posterUrl} alt="训练战报图" className="w-full h-auto block" />
              </div>
            </div>
          )}
        </SheetFrame>
      </div>
    )
  }

  const activeExIdx = Math.min(focusedExercise, Math.max(0, exercises.length - 1))
  const activeExercise = exercises[activeExIdx]
  const activeLibEx = activeExercise ? allExercises.find(e => e.id === activeExercise.exerciseId) : undefined
  const activeSetIdx = Math.min(selectedSet, Math.max(0, (activeExercise?.sets.length ?? 1) - 1))
  const currentSet = activeExercise?.sets[activeSetIdx]
  const currentPrev = activeExercise ? (lastPerf[activeExercise.exerciseId] ?? lastPerf[activeExercise.exerciseName]) : undefined
  const allSetsDone = totalSets > 0 && completedSets === totalSets
  const restActive = restRemaining > 0 && !finished

  const primaryAction = restActive
    ? { label: `跳过休息 (${formatTime(restRemaining)})`, onClick: () => setRestEndTime(null) }
    : !exercises.length || allSetsDone
      ? { label: '完成训练', onClick: () => setConfirm({ kind: 'finish' }) }
      : !currentSet
        ? { label: '加一组', onClick: () => addSet(activeExIdx) }
        : {
            label: currentSet.completed ? '取消完成当前组' : `完成第 ${workoutSetNumber(activeExercise.sets, activeSetIdx)} 组`,
            onClick: () => toggleSet(activeExIdx, activeSetIdx),
          }

  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (idx > 0) navigate(-1)
    else navigate(homePath, { replace: true })
  }

  const menuSet = setMenu ? exercises[setMenu.exIdx]?.sets[setMenu.setIdx] : undefined
  const restTargetEx = restEditorExIdx !== null ? exercises[restEditorExIdx] : undefined

  return (
    <div className="gt-workout">
      <header className="gt-top">
        <div className="gt-top-row">
          <button type="button" className="gt-icon-btn" aria-label="返回" onClick={goBack}>
            <ArrowLeft size={18} />
          </button>
          <div className="gt-top-center">
            <span className="gt-top-title">{session.templateName?.trim() || '自由训练'}</span>
            <div className="gt-top-metrics">
              <span className="gt-clock">{formatTime(elapsed)}</span>
              {!isAerobic && <span>· {completedSets}/{totalSets} 组</span>}
            </div>
          </div>
          <button type="button" className="gt-finish-pill" onClick={() => setConfirm({ kind: 'finish' })} disabled={finished}>
            结束
          </button>
        </div>
        {!isAerobic && (
          <div className="gt-progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}>
            <div className="gt-progress-fill" style={{ width: `${progress}%` }} />
          </div>
        )}
      </header>

      {storageError && <p role="alert" className="mx-3.5 mt-2 rounded-xl bg-red-500/15 px-3 py-2 text-xs text-red-400">{storageError}</p>}

      {isAerobic ? (
        <main className="flex-1 flex flex-col items-center justify-center px-6 py-12 text-center gap-3">
          <span className="text-xs uppercase tracking-widest text-accent-light font-medium">有氧计时</span>
          <b role="timer" aria-label="训练时长" className="text-5xl font-bold tracking-tight tabular-nums">{formatTime(elapsed)}</b>
          <small className="text-xs text-muted">结束后保存，可在历史中修改时长与距离</small>
        </main>
      ) : (
        <>
          <div className="gt-rail no-scrollbar" role="tablist" aria-label="训练动作列表">
            {exercises.map((ex, idx) => {
              const done = ex.sets.filter(s => s.completed).length
              const isAllDone = ex.sets.length > 0 && done === ex.sets.length
              return (
                <button
                  key={ex.id ?? idx}
                  type="button"
                  role="tab"
                  aria-selected={idx === activeExIdx}
                  className={`gt-rail-pill${idx === activeExIdx ? ' is-active' : ''}${isAllDone ? ' is-done' : ''}`}
                  onClick={() => {
                    setFocusedExercise(idx)
                    const firstOpen = ex.sets.findIndex(s => !s.completed)
                    setSelectedSet(firstOpen >= 0 ? firstOpen : 0)
                  }}
                >
                  <span>{idx + 1}. {ex.exerciseName}</span>
                  <small>{done}/{ex.sets.length}</small>
                </button>
              )
            })}
            <button
              type="button"
              className="gt-rail-add"
              onClick={() => { setReplacingExercise(null); setSelectingExercise(true) }}
            >
              <Plus size={15} /> 添加动作
            </button>
          </div>

          <main className="gt-main">
            {activeExercise ? (
              <section className="gt-ex-card" aria-label="当前动作">
                <div className="gt-ex-head">
                  <div className="gt-ex-title-wrap">
                    <div className="gt-ex-badges">
                      <span className="gt-part-tag">{activeLibEx?.bodyPart ?? '动作'}</span>
                      <button
                        type="button"
                        className="gt-rest-chip"
                        onClick={() => { setRestSaveStatus(''); setRestEditorExIdx(activeExIdx) }}
                      >
                        <Timer size={12} /> 休息 {formatRest(restFor(activeExIdx))}
                      </button>
                    </div>
                    <h1 className="gt-ex-title">{activeExercise.exerciseName}</h1>
                  </div>
                  <div className="gt-ex-actions">
                    <button
                      type="button"
                      className="gt-ex-action-btn"
                      aria-label="前移"
                      disabled={activeExIdx === 0}
                      onClick={() => reorderExercise(activeExIdx, activeExIdx - 1)}
                    >
                      <ChevronLeft size={16} />
                    </button>
                    <button
                      type="button"
                      className="gt-ex-action-btn"
                      aria-label="后移"
                      disabled={activeExIdx === exercises.length - 1}
                      onClick={() => reorderExercise(activeExIdx, activeExIdx + 1)}
                    >
                      <ChevronRight size={16} />
                    </button>
                    <button
                      type="button"
                      className="gt-ex-action-btn"
                      aria-label="替换动作"
                      onClick={() => { setReplacingExercise(activeExIdx); setSelectingExercise(true) }}
                    >
                      <ArrowLeftRight size={15} />
                    </button>
                    <button
                      type="button"
                      className="gt-ex-action-btn is-danger"
                      aria-label="移除动作"
                      onClick={() => setConfirm({ kind: 'remove-exercise', index: activeExIdx, name: activeExercise.exerciseName })}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                {currentPrev && (
                  <div className="gt-last-perf">
                    <span className="gt-last-perf-text">
                      上次 {daysAgoLabel(currentPrev.date)} · {formatPrevSets(currentPrev.sets)}
                    </span>
                    <button
                      type="button"
                      className="gt-last-apply-btn"
                      onClick={() => applyLastPerf(activeExIdx, currentPrev.sets)}
                    >
                      填入上次
                    </button>
                  </div>
                )}

                <div className="gt-set-table">
                  <div className="gt-set-head">
                    <span>组</span>
                    <span>重量 kg</span>
                    <span>次数</span>
                    <span>RPE</span>
                    <span>完成</span>
                  </div>
                  {activeExercise.sets.map((s, sIdx) => {
                    const num = workoutSetNumber(activeExercise.sets, sIdx)
                    return (
                      <div
                        key={s.id ?? sIdx}
                        className={`gt-set-row${sIdx === activeSetIdx ? ' is-selected' : ''}${s.completed ? ' is-completed' : ''}`}
                      >
                        <button
                          type="button"
                          className={`gt-set-badge${s.warmup ? ' is-warmup' : ''}`}
                          aria-label={`第 ${num} 组选项`}
                          onClick={() => { setSelectedSet(sIdx); setSetMenu({ exIdx: activeExIdx, setIdx: sIdx }) }}
                        >
                          {s.warmup ? `热${num}` : num}
                        </button>
                        <button
                          type="button"
                          className={`gt-set-cell${s.weight == null ? ' is-empty' : ''}`}
                          onClick={() => { setSelectedSet(sIdx); setKeypad({ exIdx: activeExIdx, setIdx: sIdx, field: 'weight' }) }}
                        >
                          {s.weight ?? '—'}
                        </button>
                        <button
                          type="button"
                          className={`gt-set-cell${s.reps == null ? ' is-empty' : ''}`}
                          onClick={() => { setSelectedSet(sIdx); setKeypad({ exIdx: activeExIdx, setIdx: sIdx, field: 'reps' }) }}
                        >
                          {s.reps ?? '—'}
                        </button>
                        <button
                          type="button"
                          className="gt-set-rpe"
                          onClick={() => { setSelectedSet(sIdx); setKeypad({ exIdx: activeExIdx, setIdx: sIdx, field: 'rpe' }) }}
                        >
                          {s.rpe ?? '—'}
                        </button>
                        <button
                          type="button"
                          className={`gt-set-check${s.completed ? ' is-done' : ''}`}
                          aria-label={s.completed ? '取消完成' : '完成本组'}
                          onClick={() => { setSelectedSet(sIdx); toggleSet(activeExIdx, sIdx) }}
                        >
                          <Check size={18} strokeWidth={2.8} />
                        </button>
                      </div>
                    )
                  })}
                </div>

                <div className="gt-set-footer">
                  <button
                    type="button"
                    className="gt-add-set-btn"
                    onClick={() => {
                      const nextIdx = activeExercise.sets.length
                      addSet(activeExIdx, false)
                      setSelectedSet(nextIdx)
                    }}
                  >
                    <Plus size={16} /> 加一组
                  </button>
                  <button
                    type="button"
                    className="gt-add-warmup-btn"
                    onClick={() => {
                      const nextIdx = activeExercise.sets.length
                      addSet(activeExIdx, true)
                      setSelectedSet(nextIdx)
                    }}
                  >
                    + 热身组
                  </button>
                </div>
              </section>
            ) : (
              <section className="gt-ex-card py-10 text-center space-y-3">
                <p className="text-sm text-secondary">本次训练还没有动作</p>
                <button
                  type="button"
                  className="gt-dock-pri px-6"
                  onClick={() => { setReplacingExercise(null); setSelectingExercise(true) }}
                >
                  从动作库添加动作
                </button>
              </section>
            )}
          </main>
        </>
      )}

      {restActive && !keypad && !selectingExercise && (
        <div className="gt-rest-bar" role="status" aria-label="组间休息计时">
          <div className="gt-rest-time">
            <small>组间休息</small>
            <strong>{formatTime(restRemaining)}</strong>
          </div>
          <div className="gt-rest-controls">
            <button type="button" className="gt-rest-btn" onClick={() => setRestEndTime(t => (t ? Math.max(Date.now() + 5000, t - 15000) : null))}>-15s</button>
            <button type="button" className="gt-rest-btn" onClick={() => setRestEndTime(t => (t ? t + 30000 : Date.now() + 30000))}>+30s</button>
            <button type="button" className="gt-rest-skip" onClick={() => setRestEndTime(null)}>跳过</button>
          </div>
        </div>
      )}

      <div className="gt-dock">
        <div className="gt-dock-inner">
          {!isAerobic && (
            <button type="button" className="gt-dock-sec inline-flex items-center gap-1.5" onClick={() => setNotesOpen(true)}>
              <FileText size={16} /> 备注
            </button>
          )}
          <button
            type="button"
            className="gt-dock-pri"
            onClick={isAerobic ? () => setConfirm({ kind: 'finish' }) : primaryAction.onClick}
          >
            {isAerobic ? '结束有氧训练' : primaryAction.label}
          </button>
        </div>
      </div>

      {keypad && (
        <NumericKeypadSheet
          key={`${keypad.exIdx}-${keypad.setIdx}-${keypad.field}`}
          field={keypad.field}
          value={exercises[keypad.exIdx]?.sets[keypad.setIdx]?.[keypad.field]}
          onClose={() => setKeypad(null)}
          onConfirm={val => {
            updateSet(
              keypad.exIdx,
              keypad.setIdx,
              keypad.field,
              keypad.field === 'rpe' && val !== undefined ? clampRpe(val) : val,
            )
          }}
          nextLabel={
            keypad.field === 'weight'
              ? '下一项 →'
              : keypad.field === 'reps' && !exercises[keypad.exIdx]?.sets[keypad.setIdx]?.completed
                ? '确认并完成 ✓'
                : undefined
          }
          onNext={
            keypad.field === 'weight'
              ? val => {
                  updateSet(keypad.exIdx, keypad.setIdx, 'weight', val)
                  setKeypad({ exIdx: keypad.exIdx, setIdx: keypad.setIdx, field: 'reps' })
                }
              : keypad.field === 'reps' && !exercises[keypad.exIdx]?.sets[keypad.setIdx]?.completed
                ? val => {
                    primeAudio()
                    const seconds = restFor(keypad.exIdx)
                    setRestEndTime(Date.now() + seconds * 1000)
                    setExercises(
                      exercises.map((ex, i) =>
                        i === keypad.exIdx
                          ? {
                              ...ex,
                              sets: ex.sets.map((s, j) =>
                                j === keypad.setIdx ? { ...s, reps: val, completed: true } : s,
                              ),
                            }
                          : ex,
                      ),
                    )
                    setKeypad(null)
                  }
                : undefined
          }
        />
      )}

      <SheetFrame open={!!menuSet && !!setMenu} title="单组操作" onClose={() => setSetMenu(null)}>
        {menuSet && setMenu && (
          <div className="more-links">
            <button
              type="button"
              className="more-link"
              onClick={() => {
                setExercises(exercises.map((ex, i) => (i === setMenu.exIdx ? toggleWorkoutSetType(ex, setMenu.setIdx) : ex)))
                setSetMenu(null)
              }}
            >
              <span>{menuSet.warmup ? '转为正式工作组' : '标记为热身组'}</span>
              <span>›</span>
            </button>
            <button
              type="button"
              className="more-link is-danger"
              onClick={() => {
                const target = setMenu
                setSetMenu(null)
                if (menuSet.completed || menuSet.weight != null || menuSet.reps != null || menuSet.rpe != null) {
                  setConfirm({ kind: 'remove-set', exIdx: target.exIdx, setIdx: target.setIdx })
                } else {
                  setExercises(exercises.map((ex, i) => (i === target.exIdx ? removeWorkoutSet(ex, target.setIdx) : ex)))
                  setSelectedSet(Math.max(0, target.setIdx - 1))
                }
              }}
            >
              <span>删除这一组</span>
              <span>›</span>
            </button>
          </div>
        )}
      </SheetFrame>

      <SheetFrame open={restEditorExIdx !== null} title="组间休息设置" onClose={() => setRestEditorExIdx(null)}>
        {restTargetEx && restEditorExIdx !== null && (
          <div className="space-y-4">
            <RestField
              value={restFor(restEditorExIdx)}
              overridden
              onChange={seconds => {
                const clamped = clampRestSeconds(seconds)
                setExercises(exercises.map((ex, i) => (i === restEditorExIdx ? { ...ex, restSeconds: clamped } : ex)))
              }}
            />
            {accountMode && pushAccount && activeLibEx && (
              <button
                type="button"
                className="ui-secondary w-full"
                onClick={async () => {
                  try {
                    await editAccountExercise(pushAccount, activeLibEx.id, {
                      name: activeLibEx.name,
                      bodyPart: activeLibEx.bodyPart,
                      restSeconds: restFor(restEditorExIdx),
                    })
                    setRestSaveStatus('已同步更新至动作库默认休息时间')
                  } catch {
                    setRestSaveStatus('动作库正在同步中，本次训练已生效')
                  }
                }}
              >
                同步设为「{activeLibEx.name}」动作库默认休息时间
              </button>
            )}
            {restSaveStatus && <p className="text-xs text-accent-light">{restSaveStatus}</p>}
          </div>
        )}
      </SheetFrame>

      <SheetFrame open={notesOpen} title="训练备注" onClose={() => setNotesOpen(false)}>
        <textarea
          value={notesInput}
          onChange={e => {
            const text = e.target.value.slice(0, MAX_NOTES_LENGTH)
            setNotesInput(text)
            saveNotes(text)
          }}
          placeholder="今天的状态、器械微调、不适部位…"
          rows={4}
          className="ui-input w-full"
        />
      </SheetFrame>

      {selectingExercise && (
        <ExercisePicker
          exercises={allExercises}
          title={replacingExercise == null ? '添加动作' : '替换动作'}
          initialPart={replacingExercise === null ? '' : allExercises.find(item => item.id === exercises[replacingExercise]?.exerciseId)?.bodyPart}
          onSelect={item => addExerciseFromLib(item.id, item.name)}
          onCreate={addCustomExercise}
          onClose={() => { setSelectingExercise(false); setReplacingExercise(null) }}
        />
      )}

      <ConfirmDialog
        open={confirm !== null}
        title={
          confirm?.kind === 'finish' ? '结束本次训练？'
            : confirm?.kind === 'remove-set' ? `删除第 ${confirm.setIdx + 1} 组？`
              : confirm?.kind === 'remove-exercise' ? `移除“${confirm.name}”？`
                : ''
        }
        description={
          confirm?.kind === 'finish'
            ? `已完成 ${completedSets} / ${totalSets} 组，用时 ${formatTime(elapsed)}。`
            : confirm?.kind === 'remove-set'
              ? '这一组已有录入数据，删除后不可恢复。'
              : confirm?.kind === 'remove-exercise'
                ? '本次训练中该动作已录入的组将一并移除，不影响动作库与模板。'
                : ''
        }
        choices={
          confirm?.kind === 'finish'
            ? [
                { label: '结束并保存', tone: 'primary' as const, onSelect: () => { setConfirm(null); void finishWorkout() } },
                ...(elapsed < MIN_SESSION_SECONDS && !isAerobic
                  ? [{ label: '取消本次训练', tone: 'danger' as const, hint: '不足 1 分钟，不写入历史', onSelect: () => { setConfirm(null); void abandonWorkout() } }]
                  : []),
              ]
            : confirm?.kind === 'remove-set'
              ? [{
                  label: '删除这一组',
                  tone: 'danger' as const,
                  onSelect: () => {
                    const c = confirm
                    setConfirm(null)
                    setExercises(exercises.map((ex, i) => (i === c.exIdx ? removeWorkoutSet(ex, c.setIdx) : ex)))
                    setSelectedSet(Math.max(0, c.setIdx - 1))
                  },
                }]
              : confirm?.kind === 'remove-exercise'
                ? [{
                    label: '移除动作',
                    tone: 'danger' as const,
                    onSelect: () => {
                      const c = confirm
                      setConfirm(null)
                      setFocusedExercise(Math.max(0, focusedExercise - (c.index <= focusedExercise ? 1 : 0)))
                      setSelectedSet(0)
                      setExercises(exercises.filter((_, i) => i !== c.index))
                    },
                  }]
                : []
        }
        cancelLabel={confirm?.kind === 'finish' ? '继续训练' : '取消'}
        onCancel={() => setConfirm(null)}
      />
    </div>
  )
}
