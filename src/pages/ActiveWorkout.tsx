import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Timer, Trophy, Clock, Dumbbell, ListChecks, Route, ArrowLeft, GripVertical, Plus, Trash2 } from 'lucide-react'
import type { PointerEvent as RPointerEvent, KeyboardEvent as RKeyboardEvent } from 'react'
import { db } from '../db'
import { MAX_RPE, MIN_RPE, type BodyPart, type ExerciseRecord, type SetRecord, type TemplateItem } from '../types'
import ExercisePicker from '../components/ExercisePicker'
import ConfirmDialog from '../components/ConfirmDialog'
import NumberWheel from '../components/NumberWheel'
import SetCheck from '../components/SetCheck'
import ExerciseRail from '../components/ExerciseRail'
import RestPanel from '../components/RestPanel'
import SheetFrame from '../components/SheetFrame'
import { useAccount } from '../data/accountContext'
import { updateRestPush } from '../api/restPush'
import { alertRestDone, notificationPermission, primeAudio, requestNotificationPermission } from '../lib/feedback'
import { useWakeLock } from '../lib/useWakeLock'
import { isTooShortToRecord, normalizeSession } from '../lib/session'
import { normalizeTemplate } from '../lib/template'
import { appendWorkoutSet, editSetWeight, keyboardWeightPreferred, removeWorkoutSet, toggleWorkoutSetType } from '../lib/workoutEntry'
import { recordsFromTemplate } from '../lib/templateWorkout'
import { resolveRestSeconds, clampRestSeconds } from '../lib/rest'
import { clampRpe, isCountedSet } from '../lib/set'
import { weekTraining } from '../lib/week'
import { ensureRecordIds, type WorkoutStorage } from '../data/accountTraining'

type ConfirmState =
  | { kind: 'finish' }
  | { kind: 'remove-group'; exIdx: number; setIdx: number }
  | { kind: 'remove-exercise'; index: number; name: string }
  | { kind: 'replace-exercise'; index: number; name: string }

const REST_FALLBACK = 150
const MAX_NOTES_LENGTH = 500

// 训练页三个数字字段的滚轮参数。重量用 2.5kg 一档（杠铃片的最小组合），
// 次数 1 下一档，RPE 半档——和各自的语义对齐。
const WHEEL_CFG = {
  weight: { title: '重量', min: 0, max: 600, step: 2.5, unit: 'kg' as string | undefined },
  reps: { title: '次数', min: 1, max: 100, step: 1, unit: '次' as string | undefined },
  rpe: { title: 'RPE', min: MIN_RPE, max: MAX_RPE, step: 0.5, unit: undefined as string | undefined },
}

// "上次成绩" 的日期前缀：只到「天」这一粒度就够了，精确到时分反而难读。
function daysAgoLabel(dateStr: string) {
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const diff = Math.round((startOfDay(new Date()) - startOfDay(new Date(dateStr))) / 86400000)
  if (diff <= 0) return '今天'
  if (diff === 1) return '昨天'
  if (diff < 30) return `${diff} 天前`
  return `${Math.floor(diff / 30)} 个月前`
}

// 最多列 3 组，再多会把动作名挤掉
function formatPrevSets(sets: SetRecord[]) {
  const shown = sets.slice(0, 3).map((s) => `${s.weight ?? '-'}×${s.reps ?? '-'}`).join(' · ')
  return sets.length > 3 ? `${shown} +${sets.length - 3}` : shown
}

// 秒 → 「分钟」输入框的初值。向下取整，和 SessionDetail 的编辑口径保持一致
// （那边也是 Math.floor(s.duration / 60)）。0 秒表示「时长未知」，显示成空。
function secondsToMinutesInput(seconds: number): string {
  return Number.isFinite(seconds) && seconds > 0 ? String(Math.floor(seconds / 60)) : ''
}

// 把模板动作铺成训练记录。
// defaultSets 有两个不受源码控制的来源（备份导入、sessionStorage 的 preset），
// 所以必须先用 sanitizeItem 夹住再 Array.from——一个坏掉的备份里出现
// defaultSets: 100000，这里就会当场铺出十万个组对象把页面卡死。
/**
 * 把模板条目铺成训练记录。
 *
 * 入参是**敌意数据**，不是内部结构：它来自 `sessionStorage` 的 preset JSON 和
 * 库里的模板，两者都由备份导入 / 手改产生，没有任何 schema 校验。
 * 不是数组就退回空列表——否则 `items.map` 抛错会让这个初始化 effect 中途死掉，
 * `setLoaded(true)` 永远执行不到，训练页会一直卡在加载态。
 */
const buildRecordsFromItems = recordsFromTemplate

// 事件阶段的动作创建，与渲染和纯录入规则分开；账号模式沿用其专属仓储。
async function ensureCustomExercise(storage: WorkoutStorage, name: string, bodyPart: BodyPart): Promise<string> {
  const existing = (await storage.exercises.toArray()).find(e => e.name === name && e.bodyPart === bodyPart)
  if (existing) return existing.id
  const id = crypto.randomUUID()
  await storage.exercises.add({ id, name, bodyPart, createdAt: Date.now() })
  return id
}

export default function ActiveWorkout({ storage = db, homePath = '/', accountMode = false }: { storage?: WorkoutStorage; homePath?: string; accountMode?: boolean }) {
  const { sessionId } = useParams<{ sessionId: string }>()
  const navigate = useNavigate()
  const session = useLiveQuery(
    async () => {
      const raw = await storage.sessions.get(sessionId!)
      return raw ? normalizeSession(raw) : raw
    },
    [sessionId, storage],
  )
  const [exercises, updateExercises] = useState<ExerciseRecord[]>([])
  const setExercises = useCallback((next: ExerciseRecord[]) => updateExercises(accountMode ? ensureRecordIds(next) : next), [accountMode])
  const [storageError, setStorageError] = useState('')
  const reportSaveError = useCallback(() => setStorageError('本机保存失败，请勿关闭页面。请检查可用存储空间后重试。'), [])
  const [finished, setFinished] = useState(false)
  const [showSummary, setShowSummary] = useState(false)
  // 训练不足 1 分钟被丢弃时，记下时长用来给用户一个说明页（而不是静默跳走）
  const [discardedSeconds, setDiscardedSeconds] = useState<number | null>(null)
  // 当前时间戳，每秒由下面的 interval 推进一次。
  // 用它而不是在 render 里直接 Date.now()：render 必须是纯函数
  // （react-hooks/purity），而且并发渲染下每次重渲染取到的时间会漂移。
  const [now, setNow] = useState(() => Date.now())
  const [finalElapsed, setFinalElapsed] = useState(0)
  const timerRef = useRef<number | null>(null)

  const [restEndTime, setRestEndTime] = useState<number | null>(null)
  // 当前聚焦动作与当前组；组选择/动作切换都只改这两个值。
  const [focusedExercise, setFocusedExercise] = useState(0)
  const [selectedSet, setSelectedSet] = useState(0)
  const [moreOpen, setMoreOpen] = useState(false)
  const [reorderOpen, setReorderOpen] = useState(false)
  const [notesOpen, setNotesOpen] = useState(false)
  const [weekTrainedDays, setWeekTrainedDays] = useState(0)
  const [distance, setDistance] = useState<string>('')
  // 有氧结束后允许修正时长。存的是「分钟」字符串，和 SessionDetail 的编辑口径一致；
  // 落库时再换算成秒。
  const [durationInput, setDurationInput] = useState<string>('')
  const [loaded, setLoaded] = useState(false)
  const restTimerRef = useRef<number | null>(null)
  const initializedForRef = useRef<string | null>(null)
  // 已经播报过的休息结束时间戳，保证同一次休息只提醒一次
  // （interval 可能在下一次重渲染清空 state 之前再跳一次）。
  const restAlertedRef = useRef<number | null>(null)
  const notifAskedRef = useRef(false)
  // 训练备注。和 exercises 一样用防抖落库——用户每敲一个字都写一次库没意义。
  const [notesInput, setNotesInput] = useState('')
  const [notesSaved, setNotesSaved] = useState(false)
  const notesTimerRef = useRef<number | null>(null)
  const [notifState, setNotifState] = useState<NotificationPermission | 'unsupported'>(
    () => notificationPermission()
  )
  // 动作 → 最近一次已结束训练的成绩，用于训练时显示「上次」
  const [lastPerf, setLastPerf] = useState<Record<string, { sets: SetRecord[]; date: string }>>({})
  // 本次训练所用模板的条目，用来解析每个动作的组间歇（模板值 > 动作库值 > 默认）
  const [templateItems, setTemplateItems] = useState<TemplateItem[]>([])
  // 数字滚轮选择器：点重量/次数/RPE 弹出（滑动优先，键盘次之）
  const [wheel, setWheel] = useState<{ exIdx: number; setIdx: number; field: 'weight' | 'reps' | 'rpe' } | null>(null)

  // Calculate elapsed from startTime
  const elapsed = finished
    ? finalElapsed
    : session?.startTime
      ? Math.floor((now - session.startTime) / 1000)
      : 0

  // Calculate rest remaining from end time
  const restRemaining = restEndTime ? Math.max(0, Math.ceil((restEndTime - now) / 1000)) : 0

  // Debounced save exercises to DB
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

  // Init from session (runs once per session)
  //
  // 关于 react-hooks/set-state-in-effect：这里是「把异步加载到的外部数据（Dexie）
  // 一次性播种成本地可编辑 state」，属于该规则明确允许的「与外部系统同步」场景——
  // 不能用 useLiveQuery 订阅，否则用户正在编辑时会被库里的旧值覆盖。
  // 代价只是挂载时多一次渲染，可接受。
  // 真正的修法是把组件拆成「加载器 + 内层」并用 key={sessionId} 重挂载，
  // 但那会牵动 initializedForRef / loaded / 防抖保存三者的耦合，风险不划算。
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (!session || initializedForRef.current === sessionId) return
    initializedForRef.current = sessionId ?? null

    if (session.finished) {
      setExercises(session.exercises)
      setFinalElapsed(session.duration)
      setNotesInput(session.notes ?? '')
      // 有氧的时长/距离在总结页是可编辑的，所以要把库里已有的值回填进输入框。
      // 之前只回填了 exercises，重开一条已结束的有氧记录时距离框是空的——
      // 明明存了 5km 却显示空白。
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
      // Prefer the preset prepared right before starting (it reflects any
      // last-minute edits made on the template / pre-workout screens),
      // otherwise fall back to the saved template.
      const presetKey = `preset-${sessionId}`
      const presetData = sessionStorage.getItem(presetKey)
      if (presetData) {
        // 坏 JSON 会让 JSON.parse 抛错，同样会打断初始化；解不开就当没有 preset
        let presetItems: unknown
        try {
          presetItems = JSON.parse(presetData)
        } catch {
          presetItems = null
        }
        setExercises(buildRecordsFromItems(presetItems))
        sessionStorage.removeItem(presetKey)
        setLoaded(true)
      } else if (session.templateId) {
        storage.templates.get(session.templateId).then((raw) => {
          // 缺 items 的模板（坏备份）在这里补成 []，否则 .length 会抛错、
          // 整个 .then 中断，训练页永远停在加载态
          const template = raw ? normalizeTemplate(raw) : null
          if (template && template.items.length > 0) {
            setExercises(buildRecordsFromItems(template.items))
          }
          setLoaded(true)
        })
      } else {
        setLoaded(true)
      }
    }

    // Restore an in-progress rest timer
    if (session.restEndTime && session.restEndTime > Date.now()) {
      setRestEndTime(session.restEndTime)
    }
    // 备注在两条分支里都要回填：恢复一条已结束的记录，以及从中途继续的训练
    setNotesInput(session.notes ?? '')
  }, [session, sessionId, storage, setExercises])

  // 模板条目单独取一次：组间歇的解析要用它（模板值优先于动作库值）。
  // 用不到模板也能训练——那种情况回落回动作库值，再回落回默认两分半。
  useEffect(() => {
    if (!session?.templateId) return
    let cancelled = false
    storage.templates.get(session.templateId).then((raw) => {
      if (cancelled) return
      setTemplateItems(raw ? normalizeTemplate(raw).items : [])
    })
    return () => {
      cancelled = true
    }
  }, [session?.templateId, storage])
  /* eslint-enable react-hooks/set-state-in-effect */

  // Display tick: re-render every second so elapsed updates
  useEffect(() => {
    if (finished) return
    timerRef.current = window.setInterval(() => {
      setNow(Date.now())
    }, 1000)
    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [finished])

  // Rest timer - just trigger re-renders, actual calculation is done above
  useEffect(() => {
    // 用 Date.now() 而不是 restRemaining 做这个前置判断：restRemaining 是由
    // 每秒推进的 now 派生的，把它写进依赖数组会让定时器每秒重建一次。
    if (!restEndTime || Date.now() >= restEndTime) return
    restTimerRef.current = window.setInterval(() => {
      const t = Date.now()
      setNow(t) // trigger re-render to recalculate
      if (t >= restEndTime) {
        // 后台标签页的定时器会被节流，所以这里可能在超时后才第一次命中——
        // 那也照样提醒（用户刚回到页面时正需要这个提示）。
        if (restAlertedRef.current !== restEndTime) {
          restAlertedRef.current = restEndTime
          alertRestDone()
        }
        setRestEndTime(null)
        if (restTimerRef.current) clearInterval(restTimerRef.current)
      }
    }, 1000)
    return () => {
      if (restTimerRef.current) clearInterval(restTimerRef.current)
    }
  }, [restEndTime])

  // Persist exercises + rest timer state whenever either changes.
  // Gated on `loaded` (not on a non-empty list) so that deleting every exercise
  // is persisted too — otherwise the UI shows 0 while the DB keeps the previous
  // state, and the deleted exercises come back on the next visit.
  useEffect(() => {
    if (finished || !loaded) return
    saveExercises(exercises, restEndTime ?? undefined)
  }, [exercises, restEndTime, finished, loaded, saveExercises])

  // 整个训练过程保持屏幕常亮——训练中伸手去点手机结果发现它锁屏了，
  // 正好抵消掉「实时记录」的意义。
  useWakeLock(!finished && loaded)

  // 「上次成绩」：该动作最近一次**已结束**训练里真正完成的组。
  // 只在进入本次训练时算一次——训练期间唯一会变的是当前这条记录，而它已被排除。
  useEffect(() => {
    if (!sessionId) return
    let cancelled = false
    storage.sessions
      .toArray()
      .then((all) => {
        if (cancelled) return
        const map: Record<string, { sets: SetRecord[]; date: string }> = {}
        all
          .filter((s) => s.finished && s.id !== sessionId)
          .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
          .forEach((s) => {
            for (const ex of s.exercises) {
              // 排除热身组：把空杆热身算进「上次成绩」会让参考值失真，
              // 用户看到的是 20kg×15，而正式组其实是 60kg×8。
              const done = ex.sets.filter(isCountedSet)
              if (done.length === 0) continue
              // 从新到旧遍历，第一次命中即为最近一次。
              // 同时按 id 和名称建索引：训练中新增的自定义动作可能带新 id。
              if (!map[ex.exerciseId]) map[ex.exerciseId] = { sets: done, date: s.date }
              if (!map[ex.exerciseName]) map[ex.exerciseName] = { sets: done, date: s.date }
            }
          })
        setLastPerf(map)
        setWeekTrainedDays(weekTraining(all, new Date()).trainedDays)
      })
      .catch(() => {
        // 读历史失败不应该影响正在进行的训练
      })
    return () => {
      cancelled = true
    }
  }, [sessionId, storage])

  // 初始焦点：第一个还有未完成组的动作/组；只初始化一次，之后以用户选择为准。
  const selectionReady = useRef(false)
  useEffect(() => {
    if (!loaded || selectionReady.current || !exercises.length) return
    selectionReady.current = true
    const exerciseIndex = exercises.findIndex(exercise => exercise.sets.some(set => !set.completed))
    const index = exerciseIndex === -1 ? 0 : exerciseIndex
    const setIndex = exercises[index]?.sets.findIndex(set => !set.completed) ?? 0
    setFocusedExercise(index)
    setSelectedSet(Math.max(0, setIndex))
  }, [loaded, exercises])

  const exercisesRef = useRef(exercises)
  const focusedRef = useRef(focusedExercise)
  const selectedSetRef = useRef(selectedSet)
  useEffect(() => {
    exercisesRef.current = exercises
    focusedRef.current = focusedExercise
    selectedSetRef.current = selectedSet
  }, [exercises, focusedExercise, selectedSet])

  // 休息自然结束或跳过之后，焦点移到第一个未完成组；不自动开始下一次休息。
  const advanceAfterRest = useCallback(() => {
    const list = exercisesRef.current
    if (!list.length) return
    const exerciseIndex = Math.min(focusedRef.current, list.length - 1)
    const exercise = list[exerciseIndex]
    const next = exercise?.sets.findIndex(set => !set.completed)
    if (next !== undefined && next >= 0) { setSelectedSet(next); return }
    const nextExercise = list.findIndex((item, index) => index > exerciseIndex && item.sets.some(set => !set.completed))
    if (nextExercise >= 0) {
      setFocusedExercise(nextExercise)
      setSelectedSet(Math.max(0, list[nextExercise].sets.findIndex(set => !set.completed)))
    }
  }, [])
  const restWasActive = useRef(false)
  useEffect(() => {
    if (restRemaining > 0) { restWasActive.current = true; return }
    if (!restWasActive.current) return
    restWasActive.current = false
    advanceAfterRest()
  }, [restRemaining, advanceAfterRest])

  // 不足 1 分钟的力量训练在账号模式下不立即 cancel：先让说明页可见，
  // 离开说明页（返回/后退/关闭）时再删除这条空训练。
  useEffect(() => {
    if (!accountMode || discardedSeconds === null || !sessionId) return
    return () => { void storage.sessions.delete(sessionId).catch(() => {}) }
  }, [accountMode, discardedSeconds, sessionId, storage])

  const formatTime = (seconds: number) => {
    const h = Math.floor(seconds / 3600)
    const m = Math.floor((seconds % 3600) / 60)
    const s = seconds % 60
    if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
    return `${m}:${s.toString().padStart(2, '0')}`
  }

  // 某个动作这次训练该歇多久。入参是敌意数据（模板/动作库都可能来自备份导入），
  // resolveRestSeconds 内部会夹取。
  const restFor = (exIdx: number): number => {
    const ex = exercises[exIdx]
    if (!ex) return REST_FALLBACK
    if (typeof ex.restSeconds === 'number') return clampRestSeconds(ex.restSeconds)
    const item = templateItems.find((i) => i.exerciseId === ex.exerciseId)
    const def = allExercises.find((e) => e.id === ex.exerciseId)
    return resolveRestSeconds(item, def)
  }

  // 备注防抖落库。和 saveExercises 同一套思路：flush 在 finishWorkout 里做，
  // 否则刚敲完字就结束训练，那一段还没写进去就丢了。
  const saveNotes = useCallback((text: string) => {
    if (!sessionId) return
    if (notesTimerRef.current) clearTimeout(notesTimerRef.current)
    const save = () => {
      const trimmed = text.trim()
      void storage.sessions.update(sessionId, { notes: trimmed || undefined }).then(() => {
        setNotesSaved(true)
        window.setTimeout(() => setNotesSaved(false), 1500)
      }).catch(reportSaveError)
    }
    if (accountMode) save()
    else notesTimerRef.current = window.setTimeout(save, 400)
  }, [sessionId, storage, accountMode, reportSaveError])

  const startRest = (seconds: number) => {
    // 这里是从点击事件同步调用的，而 iOS 只允许在用户手势里解锁音频，
    // 所以必须在这一刻 prime，否则休息结束的提示音会一直是哑的。
    primeAudio()
    // 通知权限只在第一次开始休息时问一次：此刻是真实用户手势（Chrome 的硬性要求），
    // 而且「组间休息」这个上下文能让权限弹窗显得不突兀。
    if (!notifAskedRef.current && notifState === 'default') {
      notifAskedRef.current = true
      requestNotificationPermission().then(setNotifState)
    }
    restAlertedRef.current = null
    // 用每秒推进的 now 而不是 Date.now()：后者会让 react-hooks/purity
    // 把这个函数判成「可能在渲染期调用」，报 impure function。
    // 最多差 1 秒，对休息倒计时无影响。
    setRestEndTime(now + seconds * 1000)
  }

  const skipRest = () => {
    setRestEndTime(null)
    if (restTimerRef.current) clearInterval(restTimerRef.current)
  }

  const addRestTime = (seconds: number) => {
    setRestEndTime(prev => {
      if (!prev || prev <= Date.now()) return null
      const end = prev + seconds * 1000
      return end > Date.now() ? end : null
    })
  }

  const toggleSet = (exIdx: number, setIdx: number) => {
    if (finished) return
    const wasCompleted = exercises[exIdx].sets[setIdx].completed
    setExercises(
      exercises.map((ex, i) =>
        i === exIdx
          ? { ...ex, sets: ex.sets.map((s, j) => j === setIdx ? { ...s, completed: !s.completed } : s) }
          : ex
      )
    )
    // 热身组不触发休息——它本来就不该按正式组的节奏走。
    if (!wasCompleted && !exercises[exIdx].sets[setIdx].warmup) startRest(restFor(exIdx))
    // 热身没有休息条，完成后直接移到该动作下一个未完成组，避免主操作停在“取消完成”。
    if (!wasCompleted && exercises[exIdx].sets[setIdx].warmup) {
      const next = exercises[exIdx].sets.findIndex((set, index) => index !== setIdx && !set.completed)
      if (next >= 0) setSelectedSet(next)
    }
  }

  const updateSet = (exIdx: number, setIdx: number, field: 'weight' | 'reps' | 'rpe', value: number | undefined) => {
    if (finished) return
    setExercises(
      exercises.map((ex, i) =>
        i === exIdx
          ? field === 'weight' ? editSetWeight(ex, setIdx, value) : { ...ex, sets: ex.sets.map((s, j) => j === setIdx ? { ...s, [field]: value } : s) }
          : ex
      )
    )
  }

  // 热身标记。热身组不计入容量与有效组数，但重量/次数照记——
  // 回看时能看出当天开了多少组空杆热身。
  const toggleWarmup = (exIdx: number, setIdx: number) => {
    if (finished) return
    setExercises(exercises.map((ex, i) => i === exIdx ? toggleWorkoutSetType(ex, setIdx) : ex))
  }

  const addSet = (exIdx: number, warmup = false) => {
    if (finished) return
    setExercises(exercises.map((ex, i) => i === exIdx ? appendWorkoutSet(ex, warmup) : ex))
  }

  const removeGroup = (exIdx: number, setIdx: number) => {
    if (finished) return
    const group = exercises[exIdx]?.sets[setIdx]
    if (!group) return
    if (group.completed || group.weight != null || group.rpe != null) { setConfirm({ kind: 'remove-group', exIdx, setIdx }); return }
    setExercises(exercises.map((ex, i) => i === exIdx ? removeWorkoutSet(ex, setIdx) : ex))
    setSelectedSet(Math.max(0, setIdx - 1))
  }

  const removeExercise = (exIdx: number) => {
    if (finished) return
    setMoreOpen(false)
    setConfirm({ kind: 'remove-exercise', index: exIdx, name: exercises[exIdx].exerciseName })
  }

  const allExercises = useLiveQuery(() => storage.exercises.toArray(), [storage]) ?? []
  const [selectingExercise, setSelectingExercise] = useState(false)
  const [replacingExercise, setReplacingExercise] = useState<number | null>(null)

  // ---- 拖拽排序、确认弹层（B2 重构）----
  const [reorderAnnounce, setReorderAnnounce] = useState('')
  const listRef = useRef<HTMLDivElement | null>(null)
  const dragStartRef = useRef<{ index: number; startY: number; heights: number[]; gap: number } | null>(null)
  const [drag, setDrag] = useState<{ index: number; target: number; dy: number; heights: number[]; gap: number } | null>(null)

  const startDrag = (event: RPointerEvent<HTMLElement>, index: number) => {
    if (finished) return
    const rows = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-row]') ?? [])
    if (rows.length < 2) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    const boxes = rows.map(row => row.getBoundingClientRect())
    const heights = boxes.map(box => box.height)
    const gap = boxes.length > 1 ? Math.max(0, boxes[1].top - boxes[0].bottom) : 0
    dragStartRef.current = { index, startY: event.clientY, heights, gap }
    setDrag({ index, target: index, dy: 0, heights, gap })
  }
  const moveDrag = (event: RPointerEvent<HTMLElement>) => {
    const start = dragStartRef.current
    if (!start) return
    const dy = event.clientY - start.startY
    // 目标槽位：被拖行的中心落到哪一行就排到那一行
    let cursor = 0
    const centers = start.heights.map(height => { const center = cursor + height / 2; cursor += height + start.gap; return center })
    const dragged = centers[start.index] + dy
    let target = 0
    for (let i = 0; i < centers.length; i += 1) if (dragged > centers[i]) target = i
    setDrag({ index: start.index, target, dy, heights: start.heights, gap: start.gap })
  }
  const endDrag = () => {
    const current = drag
    dragStartRef.current = null
    setDrag(null)
    if (!current || current.target === current.index) return
    const next = [...exercises]
    const [moved] = next.splice(current.index, 1)
    next.splice(current.target, 0, moved)
    setExercises(next)
    if (focusedExercise === current.index) setFocusedExercise(current.target)
    else if (focusedExercise > current.index && focusedExercise <= current.target) setFocusedExercise(focusedExercise - 1)
    else if (focusedExercise < current.index && focusedExercise >= current.target) setFocusedExercise(focusedExercise + 1)
    setReorderAnnounce(`已移到第 ${current.target + 1} 位`)
  }
  const cancelDrag = () => { dragStartRef.current = null; setDrag(null) }
  const keyboardMove = (event: RKeyboardEvent<HTMLElement>, index: number) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    event.preventDefault()
    const target = event.key === 'ArrowUp' ? index - 1 : index + 1
    if (target < 0 || target >= exercises.length) return
    const next = [...exercises]
    const [moved] = next.splice(index, 1)
    next.splice(target, 0, moved)
    setExercises(next)
    if (focusedExercise === index) setFocusedExercise(target)
    else if (focusedExercise > index && focusedExercise <= target) setFocusedExercise(focusedExercise - 1)
    else if (focusedExercise < index && focusedExercise >= target) setFocusedExercise(focusedExercise + 1)
    setReorderAnnounce(`已移到第 ${target + 1} 位`)
  }

  const [confirm, setConfirm] = useState<ConfirmState | null>(null)

  // 后台休息提醒：休息结束时把时间点同步给服务端（仅账号模式可用）
  const { user } = useAccount()
  const pushAccount = user?.id
  const pushEnabled = Boolean(pushAccount && sessionId)
  const [pushIssue, setPushIssue] = useState('')
  const [pushConfirmed, setPushConfirmed] = useState<string | null>(null)
  useEffect(() => {
    if (!pushAccount || !sessionId) return
    if (restEndTime == null) { void updateRestPush(pushAccount, sessionId, undefined).catch(() => {}) ; return }
    void updateRestPush(pushAccount, sessionId, restEndTime)
      .then(() => { setPushIssue(''); setPushConfirmed(String(restEndTime)) })
      .catch(() => setPushIssue('后台提醒同步失败，锁屏后可能收不到提醒'))
  }, [pushAccount, sessionId, restEndTime])

  const abandonWorkout = async () => {
    if (!sessionId) return
    try {
      await storage.sessions.delete(sessionId)
      if (pushAccount) void updateRestPush(pushAccount, sessionId, undefined).catch(() => {})
      navigate(homePath, { replace: true })
    } catch {
      setStorageError('放弃失败，请重试；本次记录仍保留在本机。')
    }
  }


  const addExerciseFromLib = (exerciseId: string, exerciseName: string) => {
    if (finished) return
    const record = recordsFromTemplate([{ exerciseId, exerciseName, defaultSets: 1, defaultReps: 12 }], allExercises)[0]
    if (replacingExercise != null) {
      setExercises(exercises.map((ex, i) => i === replacingExercise ? record : ex))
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
    } catch (error) { setStorageError(error instanceof Error ? error.message : '动作保存失败，请重试') }
  }

  const finishWorkout = async () => {
    if (!sessionId) return
    try {
    if (timerRef.current) clearInterval(timerRef.current)
    if (restTimerRef.current) clearInterval(restTimerRef.current)
    // 丢掉还没落库的防抖写入，免得它在记录被删掉之后又 update 一次
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current)
    if (notesTimerRef.current) clearTimeout(notesTimerRef.current)

    const duration = session?.startTime
      ? Math.floor((now - session.startTime) / 1000)
      : 0

    // 不足 1 分钟的力量训练直接丢弃，不留空记录。
    // 休息日不走这条路径——它在 Home 就以 finished: true 建好，直接进详情页。
    // 有氧豁免：爬几趟楼梯就是几十秒，把记录删掉反而是丢数据（用户要能事后手改时长）。
    if (isTooShortToRecord(duration, { aerobic: session?.aerobic === true })) {
      // 账号模式的删除会标记 CANCELLED，父级 gate 会先卸载本页，导致“未记录”说明页看不到。
      // 先保留到用户离开说明页时再删除；本地模式仍然立即删除。
      if (!accountMode) await storage.sessions.delete(sessionId)
      setDiscardedSeconds(duration)
      setFinished(true)
      return
    }

    setFinalElapsed(duration)
    setDurationInput(secondsToMinutesInput(duration))
    await storage.sessions.update(sessionId, {
      // 每个动作存一份训练时生效的组间歇快照：模板/动作库之后可能被改，
      // 历史详情页要还原的是「当时歇了多久」
      exercises: exercises.map((ex, i) => ({ ...ex, restSeconds: restFor(i) })),
      duration,
      finished: true,
      restEndTime: undefined,
      distance: distance ? Number(distance) : undefined,
      // 备注和 exercises 一起 flush：刚敲完字就结束训练时，防抖还没跑完
      notes: notesInput.trim() || undefined,
    })
    setFinished(true)
    setShowSummary(true)
    } catch { reportSaveError() }
  }

  // 有氧结束后修正时长 / 距离。时长输入的是分钟，落库换算成秒。
  // 空值或非正数一律当作「时长未知」存 0，和 AddSession 的口径一致。
  const saveAerobicField = async (field: 'duration' | 'distance', raw: string) => {
    if (!sessionId) return
    if (accountMode && finished) return
    if (field === 'duration') {
      const minutes = Number(raw)
      await storage.sessions.update(sessionId, {
        duration: Number.isFinite(minutes) && minutes > 0 ? Math.round(minutes * 60) : 0,
      })
      return
    }
    const km = Number(raw)
    await storage.sessions.update(sessionId, {
      distance: raw && Number.isFinite(km) ? km : undefined,
    })
  }

  // 太短被丢弃时给一个明确的说明页——静默跳回首页会让用户以为已经存上了。
  // 必须放在下面那个加载态判断之前：记录已被删除，session 会变成 undefined。
  if (discardedSeconds !== null) {
    return (
      <div className="min-h-screen bg-surface-0 flex flex-col">
        <header className="summary-top"><div><span>未记录</span><small>本次训练未保存</small></div></header>
        <div className="flex-1 px-8 flex flex-col items-center justify-center text-center">
          <div className="w-16 h-16 rounded-full bg-surface-1 border border-border flex items-center justify-center mb-5">
            <Timer size={26} className="text-muted" />
          </div>
          <h2 className="text-lg font-bold text-primary mb-2">训练不足 1 分钟</h2>
          <p className="text-secondary text-sm leading-relaxed mb-8">
            本次只练了 {formatTime(discardedSeconds)}，太短了。
            <br />
            已丢弃，没有写入训练记录。
          </p>
          <button
            onClick={() => navigate(homePath)}
            className="ui-primary w-full max-w-xs"
          >
            返回首页
          </button>
        </div>
      </div>
    )
  }

  if (!session || !loaded) {
    return (
      <div className="min-h-screen bg-surface-0 flex flex-col items-center justify-center gap-4">
        <div className="w-8 h-8 border-2 border-accent/30 border-t-accent rounded-full animate-spin" />
        <button
          onClick={() => navigate(homePath)}
          className="text-secondary text-sm active:text-primary transition-colors"
        >
          返回首页
        </button>
      </div>
    )
  }

  const isAerobic = session.aerobic === true

  const totalSets = exercises.reduce((sum, ex) => sum + ex.sets.length, 0)
  const completedSets = exercises.reduce((sum, ex) => sum + ex.sets.filter((s) => s.completed).length, 0)
  // 有效组 = 已完成且非热身。进度条仍用 completedSets（它衡量「有没有都勾完」），
  // 但总结页对外展示的数字必须排除热身，否则热身会把成绩算得偏乐观。
  const workingSets = exercises.reduce((sum, ex) => sum + ex.sets.filter(isCountedSet).length, 0)
  const completedExercises = exercises.filter((ex) => ex.sets.some(isCountedSet))
  const progress = totalSets > 0 ? (completedSets / totalSets) * 100 : 0

  const activeExIdx = Math.min(focusedExercise, Math.max(0, exercises.length - 1))
  const activeExercise = exercises[activeExIdx]
  const activeSetIdx = Math.min(selectedSet, Math.max(0, (activeExercise?.sets.length ?? 1) - 1))
  const currentSet = activeExercise?.sets[activeSetIdx]
  const currentPrev = activeExercise ? (lastPerf[activeExercise.exerciseId] ?? lastPerf[activeExercise.exerciseName]) : undefined
  const currentDone = activeExercise?.sets.filter(set => set.completed).length ?? 0
  const allSetsDone = totalSets > 0 && completedSets === totalSets
  // 已完成组常驻展示：热身在前、正式组按「第几组」编号，和上方组轨道一致。
  const doneSetRows = (activeExercise?.sets ?? []).flatMap((set, index) => set.completed
    ? [{ set, index, workingNumber: (activeExercise?.sets ?? []).slice(0, index + 1).filter(item => !item.warmup).length }]
    : [])
  const lastDoneSet = doneSetRows.at(-1)?.set
  const lastDoneSetLabel = lastDoneSet
    ? `${lastDoneSet.weight == null ? '—' : lastDoneSet.weight}kg × ${lastDoneSet.reps ?? '—'}`
    : undefined

  const selectExercise = (index: number) => {
    if (finished) return
    setFocusedExercise(index)
    const firstOpen = exercises[index]?.sets.findIndex(set => !set.completed) ?? -1
    setSelectedSet(firstOpen >= 0 ? firstOpen : 0)
  }
  const selectSet = (index: number) => {
    if (finished) return
    setSelectedSet(index)
  }
  const addSetAndSelect = () => {
    if (finished || !activeExercise) return
    const next = activeExercise.sets.length
    addSet(activeExIdx)
    setSelectedSet(next)
  }
  const requestReplace = () => {
    if (finished || !activeExercise) return
    setMoreOpen(false)
    const hasInput = activeExercise.sets.some(set => set.completed || set.weight != null || set.rpe != null)
    if (hasInput) { setConfirm({ kind: 'replace-exercise', index: activeExIdx, name: activeExercise.exerciseName }); return }
    setReplacingExercise(activeExIdx)
    setSelectingExercise(true)
  }
  const restActive = restRemaining > 0 && !finished
  const primary = restActive
    ? { label: '结束休息', action: skipRest }
    : !exercises.length
      ? { label: '结束训练', action: () => setConfirm({ kind: 'finish' }) }
      : !currentSet
        ? { label: '加一组', action: addSetAndSelect }
        : allSetsDone
          ? { label: '结束训练', action: () => setConfirm({ kind: 'finish' }) }
          : currentSet.completed
            ? { label: '取消完成', action: () => toggleSet(activeExIdx, activeSetIdx) }
            : { label: '完成本组', action: () => toggleSet(activeExIdx, activeSetIdx) }

  if (showSummary) {
    return (
      <div className="lift-page workout-summary">
        <header className="summary-top">
          <div><span>训练回顾</span><small>返回后可查看训练记录</small></div>
          <button type="button" onClick={() => navigate(homePath)}>关闭</button>
        </header>
        <div className="summary-content">
          {storageError && <p role="alert" className="ui-notice text-red-500">{storageError}</p>}
          <section className="summary-heading"><span className="plan-symbol"><Trophy size={28} /></span><p className="ui-eyebrow mt-5">本次训练已结束</p><h2 className="mt-2 text-3xl font-semibold">完成，收下今天的积累。</h2><p className="mt-3 text-sm text-secondary">{session.templateName || '自由训练'} · {new Date(session.date).toLocaleDateString('zh-CN')}</p></section>
          <div className={`summary-metrics ${isAerobic ? 'summary-aerobic' : ''}`}>
            <div><Clock size={18} /><span>训练时长</span>{isAerobic ? <label className="summary-value"><input aria-label="有氧时长（分钟）" type="number" inputMode="numeric" min="0" value={durationInput} disabled={accountMode} onChange={e => setDurationInput(e.target.value)} onBlur={() => saveAerobicField('duration', durationInput)} placeholder="0" /><small>分钟</small></label> : <strong>{formatTime(elapsed)}</strong>}</div>
            {isAerobic ? <div><Route size={18} /><span>完成距离</span><label className="summary-value"><input aria-label="有氧距离（公里）" type="number" inputMode="decimal" value={distance} disabled={accountMode} onChange={e => setDistance(e.target.value)} onBlur={() => saveAerobicField('distance', distance)} placeholder="0" step="0.1" /><small>km</small></label></div> : <><div><Dumbbell size={18} /><span>完成动作</span><strong>{completedExercises.length}<small>个</small></strong></div><div><ListChecks size={18} /><span>有效工作组</span><strong>{workingSets}<small>组</small></strong></div></>}
          </div>
          {isAerobic && accountMode && <p className="summary-note">已保存到训练记录（不足 1 分钟也会保留）。同步完成后可在「历史」打开这条记录修改时长与距离。</p>}
          {!isAerobic && <section><div className="mb-3 flex items-center justify-between"><h3 className="ui-section-title">训练明细</h3><span className="text-xs text-secondary">仅展示有效工作组</span></div><div className="space-y-3">{exercises.filter(ex => ex.sets.some(isCountedSet)).map((ex, idx) => {
            const doneSets = ex.sets.filter(isCountedSet)
            return <article key={ex.id ?? idx} className="ui-panel"><div className="mb-4 flex items-center justify-between gap-3"><h4 className="font-semibold">{ex.exerciseName}</h4><span className="text-xs text-accent-light">{ex.sets.some(set => set.warmup) && <span className="mr-2 text-secondary">热身 {ex.sets.filter(set => set.warmup).length}</span>}{doneSets.length} 工作组</span></div><div className="summary-set-row text-xs text-secondary"><span>组</span><span>重量 kg</span><span>次数</span><span>RPE</span></div>{doneSets.map((set, i) => <div key={set.id ?? i} className="summary-set-row border-t border-border text-sm tabular-nums"><span className="text-secondary">{i + 1}</span><span>{set.weight ?? '—'}</span><span>{set.reps ?? '—'}</span><span>{set.rpe ?? '—'}</span></div>)}</article>
          })}</div>{!workingSets && <p className="ui-panel text-sm text-secondary">本次没有有效工作组，可在训练记录中核对详情。</p>}</section>}
          <div className="flex flex-wrap gap-3"><button className="ui-primary flex-1" onClick={() => navigate(homePath)}>返回{accountMode ? '今日' : '训练首页'}</button><button className="ui-secondary flex-1" onClick={() => navigate('/history')}>查看历史记录</button></div>
        </div>
      </div>
    )
  }

  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (idx > 0) navigate(-1)
    else navigate(homePath, { replace: true })
  }

  const removeSelectedSet = () => {
    if (!activeExercise) return
    removeGroup(activeExIdx, activeSetIdx)
  }
  const restNote = pushEnabled
    ? pushIssue || (pushConfirmed === String(restEndTime) ? '后台提醒已安排' : '后台提醒同步中')
    : notifState !== 'granted'
      ? '锁屏或后台提醒受浏览器限制'
      : undefined

  return (
    <div className="lift-page">
      <header className="lift-bar">
        <div className="lift-bar-top">
          <button type="button" className="lift-icon" aria-label="返回" onClick={goBack}><ArrowLeft size={18} /></button>
          <div className="lift-title">
            <span>{session.templateName?.trim() || '训练中'}</span>
            <small>{isAerobic ? '有氧训练' : '力量训练'}</small>
          </div>
          {!isAerobic && <button type="button" className="lift-icon" aria-label="更多训练操作" aria-haspopup="dialog" onClick={() => setMoreOpen(true)}><span aria-hidden="true">⋯</span></button>}
        </div>
        <div className="lift-stats">
          {!isAerobic && <div><b>{weekTrainedDays}<small>天</small></b><span>本周训练</span></div>}
          {!isAerobic && <div><b>{completedSets}<small>/{totalSets}</small></b><span>已完成组</span></div>}
          <div><b>{formatTime(elapsed)}</b><span>计时</span></div>
        </div>
        {!isAerobic && <div className="lift-progress" role="progressbar" aria-label="训练进度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}><span style={{ width: `${progress}%` }} /></div>}
      </header>

      {storageError && <p role="alert" className="lift-error">{storageError}</p>}

      {isAerobic ? (
        <main className="lift-aerobic">
          <p>有氧训练</p>
          <b role="timer" aria-label="训练时长">{formatTime(elapsed)}</b>
          <small>{accountMode ? '结束后保存；不足 1 分钟也会保留' : '结束后可修正时长与距离'}</small>
        </main>
      ) : (
        <main className="lift-main">
          {exercises.length > 0 && <ExerciseRail exercises={exercises} focused={activeExIdx} onSelect={selectExercise} />}

          {activeExercise ? (
            <section className="lift-focus" aria-label="当前动作">
              <div className="lift-focus-head">
                <span className="lift-index">{String(activeExIdx + 1).padStart(2, '0')}</span>
                <div>
                  <h1>{activeExercise.exerciseName}</h1>
                  {currentPrev && <p>上次 {daysAgoLabel(currentPrev.date)} · {formatPrevSets(currentPrev.sets)}</p>}
                </div>
                <span className="lift-count">{currentDone}/{activeExercise.sets.length} 组</span>
              </div>

              <div className="lift-fields">
                <button
                  type="button"
                  className="lift-field"
                  disabled={!currentSet || finished}
                  aria-label={`第 ${activeSetIdx + 1} 组重量`}
                  onClick={() => currentSet && setWheel({ exIdx: activeExIdx, setIdx: activeSetIdx, field: 'weight' })}
                >
                  <span>重量</span>
                  <b className={currentSet?.weight == null ? 'is-empty' : undefined}>{currentSet?.weight == null ? '—' : currentSet.weight}<small>kg</small></b>
                </button>
                <button
                  type="button"
                  className="lift-field"
                  disabled={!currentSet || finished}
                  aria-label={`第 ${activeSetIdx + 1} 组次数`}
                  onClick={() => currentSet && setWheel({ exIdx: activeExIdx, setIdx: activeSetIdx, field: 'reps' })}
                >
                  <span>次数</span>
                  <b className={currentSet?.reps == null ? 'is-empty' : undefined}>{currentSet?.reps ?? '—'}</b>
                </button>
              </div>

              <div className="lift-meta">
                <button
                  type="button"
                  className={`lift-chip${currentSet?.rpe != null ? ' is-on' : ''}`}
                  disabled={!currentSet || finished}
                  onClick={() => currentSet && setWheel({ exIdx: activeExIdx, setIdx: activeSetIdx, field: 'rpe' })}
                >RPE {currentSet?.rpe ?? '—'}</button>
                <button
                  type="button"
                  className={`lift-chip${currentSet?.warmup ? ' is-on' : ''}`}
                  disabled={!currentSet || finished}
                  aria-pressed={currentSet?.warmup === true}
                  onClick={() => currentSet && toggleWarmup(activeExIdx, activeSetIdx)}
                >{currentSet?.warmup ? '热身组' : '正式组'}</button>
                <SetCheck
                  checked={currentSet?.completed === true}
                  disabled={!currentSet || finished}
                  label={`${activeExercise.exerciseName}第${activeSetIdx + 1}组${currentSet?.completed ? '取消完成' : '完成'}`}
                  onClick={() => currentSet && toggleSet(activeExIdx, activeSetIdx)}
                />
              </div>

              <div className="set-rail" aria-label="组选择">
                {activeExercise.sets.map((set, index) => {
                  const workingNumber = activeExercise.sets.slice(0, index + 1).filter(item => !item.warmup).length
                  return <button
                    key={set.id ?? index}
                    type="button"
                    className={`set-chip${index === activeSetIdx ? ' is-active' : ''}${set.completed ? ' is-done' : ''}${set.warmup ? ' is-warmup' : ''}`}
                    aria-pressed={index === activeSetIdx}
                    aria-label={`第 ${index + 1} 组${set.completed ? '，已完成' : ''}${set.warmup ? '，热身' : ''}`}
                    onClick={() => selectSet(index)}
                  >
                    <span>{set.warmup ? '热' : workingNumber}</span>
                    {set.completed && <i aria-hidden="true" />}
                  </button>
                })}
                {!finished && <button type="button" className="set-chip set-chip-add" aria-label={`给${activeExercise.exerciseName}添加一组`} onClick={addSetAndSelect}><Plus size={15} /></button>}
              </div>

              {/* 已完成的组常驻列在下方：一眼看清这场动作做了几组、每组多少，也能点进去改或直接删。 */}
              <div className="done-sets" aria-label={`${activeExercise.exerciseName}已完成的组`}>
                <div className="done-sets-head">
                  <span>已完成 {doneSetRows.length} 组</span>
                  {lastDoneSetLabel && <small>最近 {lastDoneSetLabel}</small>}
                </div>
                {doneSetRows.length > 0 ? (
                  <ul className="done-set-list">
                    {doneSetRows.map(row => <li key={row.index}>
                      <button
                        type="button"
                        className={`done-set${row.index === activeSetIdx ? ' is-active' : ''}${row.set.warmup ? ' is-warmup' : ''}`}
                        onClick={() => selectSet(row.index)}
                        disabled={finished}
                        aria-label={`第 ${row.index + 1} 组，${row.set.warmup ? '热身，' : ''}${row.set.weight ?? '未填'} 公斤 ${row.set.reps ?? '未填'} 次，点击编辑`}
                      >
                        <small>{row.set.warmup ? '热' : row.workingNumber}</small>
                        <b>{row.set.weight == null ? '—' : row.set.weight}<i>kg</i></b>
                        <span>×</span>
                        <b>{row.set.reps == null ? '—' : row.set.reps}<i>次</i></b>
                      </button>
                      {!finished && <button
                        type="button"
                        className="done-set-delete"
                        onClick={() => removeGroup(activeExIdx, row.index)}
                        aria-label={`删除第 ${row.index + 1} 组`}
                      ><Trash2 size={14} /></button>}
                    </li>)}
                  </ul>
                ) : (
                  <p className="done-sets-empty">完成一组后，这一组会留在这里</p>
                )}
              </div>

              <div className="lift-actions">
                <button type="button" onClick={removeSelectedSet} disabled={!currentSet || finished || activeExercise.sets.length <= 1}>删除本组</button>
                <button type="button" onClick={() => setMoreOpen(true)}>更多</button>
                <button type="button" onClick={() => setNotesOpen(value => !value)}>{notesOpen ? '收起备注' : '备注'}</button>
              </div>
            </section>
          ) : (
            <section className="lift-empty">
              <p>这次训练还没有动作</p>
              <button type="button" className="ui-secondary" onClick={() => { setReplacingExercise(null); setSelectingExercise(true) }}>添加第一个动作</button>
            </section>
          )}

          {notesOpen && <section className="lift-notes" aria-label="训练备注">
            <div className="lift-notes-head"><h2>训练备注</h2><button type="button" onClick={() => setNotesOpen(false)}>收起</button></div>
            <textarea
              value={notesInput}
              onChange={(event) => {
                const text = event.target.value.slice(0, MAX_NOTES_LENGTH)
                setNotesInput(text)
                if (accountMode) saveNotes(text)
              }}
              onBlur={() => saveNotes(notesInput)}
              placeholder="今天的状态、不适、器械调整…"
              rows={3}
              disabled={finished}
            />
            {notesSaved && <p className="lift-hint">已保存</p>}
          </section>}
        </main>
      )}

      {restActive && !wheel && !selectingExercise && !moreOpen && !reorderOpen && (
        <RestPanel remaining={restRemaining} onAdjust={addRestTime} note={restNote} />
      )}

      <div className="lift-dock">
        <button type="button" className="lift-primary" onClick={primary.action}>{primary.label}</button>
      </div>

      {!isAerobic && <SheetFrame open={moreOpen} title="本次训练" onClose={() => setMoreOpen(false)}>
        <div className="more-links">
          <button type="button" className="more-link" onClick={() => { setMoreOpen(false); setReplacingExercise(null); setSelectingExercise(true) }}><span>添加动作</span><Plus size={16} aria-hidden="true" /></button>
          <button type="button" className="more-link" disabled={!activeExercise} onClick={requestReplace}><span>替换当前动作</span><span aria-hidden="true">›</span></button>
          <button type="button" className="more-link is-danger" disabled={!activeExercise} onClick={() => removeExercise(activeExIdx)}><span>移除当前动作</span><span aria-hidden="true">›</span></button>
          <button type="button" className="more-link" disabled={exercises.length < 2} onClick={() => { setMoreOpen(false); setReorderOpen(true) }}><span>调整动作顺序</span><span aria-hidden="true">›</span></button>
          <button type="button" className="more-link" onClick={() => { setMoreOpen(false); setNotesOpen(true) }}><span>训练备注</span><span aria-hidden="true">›</span></button>
          <button type="button" className="more-link" onClick={() => { setMoreOpen(false); setConfirm({ kind: 'finish' }) }}><span>结束训练</span><span aria-hidden="true">›</span></button>
        </div>
      </SheetFrame>}

      {!isAerobic && <SheetFrame open={reorderOpen} title="调整动作顺序" onClose={() => setReorderOpen(false)}>
        <div ref={listRef} className={`reorder-list${drag ? ' is-dragging' : ''}`}>
          {exercises.map((exercise, index) => {
            const isDragging = drag?.index === index
            let shift = 0
            if (drag && !isDragging) {
              const offset = drag.heights[drag.index] + drag.gap
              if (drag.index < drag.target && index > drag.index && index <= drag.target) shift = -offset
              else if (drag.index > drag.target && index >= drag.target && index < drag.index) shift = offset
            }
            return <div
              key={exercise.id ?? index}
              data-row
              className="reorder-row"
              style={{
                transform: isDragging ? `translateY(${drag.dy}px)` : shift ? `translateY(${shift}px)` : undefined,
                transition: isDragging ? 'none' : 'transform 160ms ease',
                zIndex: isDragging ? 10 : undefined,
                position: isDragging ? 'relative' : undefined,
              }}
            >
              <button
                type="button"
                className="reorder-handle"
                onPointerDown={(event) => startDrag(event, index)}
                onPointerMove={moveDrag}
                onPointerUp={endDrag}
                onPointerCancel={cancelDrag}
                onKeyDown={(event) => keyboardMove(event, index)}
                aria-label={`调整 ${exercise.exerciseName} 的顺序，第 ${index + 1} 个，共 ${exercises.length} 个。方向键上下移动`}
              ><GripVertical size={16} /></button>
              <span>{exercise.exerciseName}</span>
              <small>{index + 1}</small>
            </div>
          })}
        </div>
        <p className="lift-hint">按住手柄拖动，或用方向键上下移动。</p>
        <div aria-live="polite" role="status" className="sr-only">{reorderAnnounce}</div>
      </SheetFrame>}

      {selectingExercise && (
        <ExercisePicker
          exercises={allExercises}
          title={replacingExercise == null ? '添加动作' : '替换本次动作'}
          initialPart={allExercises.find(item => item.id === exercises[replacingExercise ?? activeExIdx]?.exerciseId)?.bodyPart}
          onSelect={item => addExerciseFromLib(item.id, item.name)}
          onCreate={addCustomExercise}
          onClose={() => { setSelectingExercise(false); setReplacingExercise(null) }}
        />
      )}

      <ConfirmDialog
        open={confirm !== null}
        title={
          confirm?.kind === 'finish' ? '结束本次训练？'
            : confirm?.kind === 'remove-group' ? `移除第 ${confirm.setIdx + 1} 组？`
              : confirm?.kind === 'remove-exercise' ? `移除“${confirm.name}”？`
                : confirm?.kind === 'replace-exercise' ? `替换“${confirm.name}”？`
                  : ''
        }
        description={
          confirm?.kind === 'finish' ? `已勾选 ${completedSets} / ${totalSets} 组，用时 ${formatTime(elapsed)}。结束后写入训练历史，之后仍可修改。`
            : confirm?.kind === 'remove-group' ? '这一组已有重量、次数或完成记录，移除后无法恢复。其他组保持不变。'
              : confirm?.kind === 'remove-exercise' ? '这个动作在本次训练里已录入的组会一起删除。动作库和模板不受影响。'
                : confirm?.kind === 'replace-exercise' ? '替换会清空这个动作已录入的组记录。模板与动作库不受影响。'
                  : ''
        }
        choices={
          confirm?.kind === 'finish'
            ? [
              { label: '结束并保存', tone: 'primary' as const, onSelect: () => { setConfirm(null); void finishWorkout() } },
              { label: '放弃本次训练', tone: 'danger' as const, hint: '不写入历史，已录入的组会被丢弃', onSelect: () => { setConfirm(null); void abandonWorkout() } },
            ]
            : confirm?.kind === 'remove-group'
              ? [{ label: '移除这一组', tone: 'danger' as const, onSelect: () => { const c = confirm; setConfirm(null); setExercises(exercises.map((ex, i) => i === c.exIdx ? removeWorkoutSet(ex, c.setIdx) : ex)); setSelectedSet(Math.max(0, c.setIdx - 1)) } }]
              : confirm?.kind === 'remove-exercise'
                ? [{ label: '移除本次动作', tone: 'danger' as const, onSelect: () => { const c = confirm; setConfirm(null); setFocusedExercise(Math.max(0, focusedExercise - (c.index <= focusedExercise ? 1 : 0))); setSelectedSet(0); setExercises(exercises.filter((_, i) => i !== c.index)) } }]
                : confirm?.kind === 'replace-exercise'
                  ? [{ label: '去选择替换动作', tone: 'primary' as const, onSelect: () => { const c = confirm; setConfirm(null); setReplacingExercise(c.index); setSelectingExercise(true) } }]
                  : []
        }
        cancelLabel={confirm?.kind === 'finish' ? '继续训练' : '取消'}
        onCancel={() => setConfirm(null)}
      />

      {wheel && (
        <NumberWheel
          title={WHEEL_CFG[wheel.field].title}
          value={exercises[wheel.exIdx]?.sets[wheel.setIdx]?.[wheel.field]}
          min={WHEEL_CFG[wheel.field].min}
          max={WHEEL_CFG[wheel.field].max}
          step={WHEEL_CFG[wheel.field].step}
          unit={WHEEL_CFG[wheel.field].unit}
          clearable
          initialMode={wheel.field === 'weight' && keyboardWeightPreferred(exercises[wheel.exIdx]?.exerciseName ?? '') ? 'keyboard' : 'wheel'}
          onClose={() => setWheel(null)}
          onConfirm={(v) => {
            if (!wheel) return
            updateSet(wheel.exIdx, wheel.setIdx, wheel.field, wheel.field === 'rpe' ? clampRpe(v) : v)
          }}
        />
      )}
    </div>
  )
}
