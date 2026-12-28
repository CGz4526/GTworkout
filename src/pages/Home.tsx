import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Flame } from 'lucide-react'
import type { WorkoutSession } from '../types'
import { useWorkspace } from '../data/useWorkspace'
import { startTraining } from '../data/startTraining'
import { accountStorage } from '../data/accountTraining'
import { AEROBIC_TYPES } from '../lib/aerobic'
import { MAX_WORKOUT_SECONDS } from '../lib/session'
import { toLocalDateKey, localDateKeyOf } from '../lib/date'
import { appVersion } from '../lib/appVersion'
import { weekTraining, isRestSession } from '../lib/week'
import { sessionMarkerKind } from '../lib/calendarDays'
import { effectiveWarmupSets } from '../lib/templateWorkout'
import { templateBodyPart } from '../lib/templateBodyPart'
import { muscleAssetOf } from '../lib/muscleAsset'
import { computeAchievements } from '../lib/achievements'
import { computeMuscleRecovery, normalizeMuscleGroup } from '../lib/muscleRecovery'
import { Activity, Coffee, Dumbbell, Plus } from '../components/AppIcon'
import StatusMark, { type StatusState } from '../components/StatusMark'
import WeightSheet from '../components/WeightSheet'
import SheetFrame from '../components/SheetFrame'

const SHORT_GROUP_LABEL: Record<string, string> = {
  胸: '胸',
  背: '背',
  肩: '肩',
  腿: '腿',
  手臂: '臂',
  核心: '核',
}

const formatDuration = (seconds: number) => {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  if (hours > 0) return `${hours}小时${minutes > 0 ? ` ${minutes}分` : ''}`
  return `${minutes}分钟`
}

const formatClock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  return h > 0
    ? `${h}:${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`
    : `${m}:${sec.toString().padStart(2, '0')}`
}

export default function Home() {
  const navigate = useNavigate()
  const workspace = useWorkspace()
  const personal = workspace.templates.filter(template => !template.id.startsWith('quick-preset-'))
  const active = workspace.sessions.find(session => !session.finished)
  const activeId = active?.id
  const week = weekTraining(workspace.sessions)
  const weekDayDetails = useMemo(() => {
    const exerciseById = new Map(workspace.exercises.map(ex => [ex.id, ex]))
    const from = week.days[0]?.key ?? ''
    const to = week.days[6]?.key ?? ''
    const map = new Map<string, {
      partLabel: string | null
      hasStrength: boolean
      hasAerobic: boolean
      primarySessionId: string
      tooltip: string
    }>()
    const bucket = new Map<string, WorkoutSession[]>()
    for (const s of workspace.sessions) {
      if (!s.finished || isRestSession(s)) continue
      const key = localDateKeyOf(s.date)
      if (key < from || key > to) continue
      const arr = bucket.get(key) ?? []
      arr.push(s)
      bucket.set(key, arr)
    }
    for (const [key, daySessions] of bucket.entries()) {
      const counts = new Map<string, number>()
      let hasStrength = false
      let hasAerobic = false
      const names: string[] = []
      for (const s of daySessions) {
        const kind = sessionMarkerKind(s)
        if (kind === 'aerobic') {
          hasAerobic = true
          names.push(s.templateName?.trim() || '有氧')
          continue
        }
        if (kind === 'strength') {
          hasStrength = true
          names.push(s.templateName?.trim() || '力量')
          let matchedAny = false
          for (const ex of s.exercises) {
            const def = exerciseById.get(ex.exerciseId)
            const g = normalizeMuscleGroup(def?.bodyPart, ex.exerciseName)
            if (g) {
              const weight = Math.max(1, ex.sets.filter(st => st.completed && !st.warmup).length)
              counts.set(g, (counts.get(g) ?? 0) + weight)
              matchedAny = true
            }
          }
          if (!matchedAny) {
            const fromTpl = normalizeMuscleGroup(null, s.templateName)
            if (fromTpl) counts.set(fromTpl, (counts.get(fromTpl) ?? 0) + 1)
          }
        }
      }
      const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1])
      let partLabel: string | null = null
      if (hasStrength) {
        partLabel = sorted.length > 0 ? (SHORT_GROUP_LABEL[sorted[0][0]] ?? sorted[0][0]) : '力'
      } else if (hasAerobic) {
        partLabel = '氧'
      }
      map.set(key, {
        partLabel,
        hasStrength,
        hasAerobic,
        primarySessionId: daySessions[0].id,
        tooltip: names.join(' + '),
      })
    }
    return map
  }, [workspace.sessions, workspace.exercises, week.days])
  const achievements = useMemo(() => computeAchievements(workspace.sessions), [workspace.sessions])
  const recovery = useMemo(() => computeMuscleRecovery(workspace.sessions, workspace.exercises), [workspace.sessions, workspace.exercises])
  const weeklyGoal = 4
  const ringRatio = Math.min(1, week.trainedDays / weeklyGoal)
  const ringCircumference = 2 * Math.PI * 22
  const ringOffset = ringCircumference * (1 - ringRatio)

  const todayKey = toLocalDateKey(new Date())
  const todayWeight = workspace.weights.find(w => w.date === todayKey)

  const [choosing, setChoosing] = useState(false)
  const [aerobicPick, setAerobicPick] = useState<string | null>(null)
  const [weightOpen, setWeightOpen] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const starting = useRef(false)
  const autoFinishingIdRef = useRef<string | null>(null)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!activeId) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [activeId])

  useEffect(() => {
    if (!workspace.account || !active?.id || !active.startTime) return
    if (Date.now() - active.startTime < MAX_WORKOUT_SECONDS * 1000) return
    if (autoFinishingIdRef.current === active.id) return
    autoFinishingIdRef.current = active.id
    void accountStorage(workspace.account).sessions.update(active.id, {
      duration: MAX_WORKOUT_SECONDS,
      finished: true,
      restEndTime: undefined,
    }).catch(() => {})
  }, [workspace.account, active?.id, active?.startTime, now])

  const activeDone = active?.exercises.reduce((sum, exercise) => sum + exercise.sets.filter(set => set.completed).length, 0) ?? 0
  const activeTotal = active?.exercises.reduce((sum, exercise) => sum + exercise.sets.length, 0) ?? 0
  const elapsed = active?.startTime ? Math.max(0, Math.floor((now - active.startTime) / 1000)) : 0

  const offline = /暂未连接|离线/.test(workspace.message)
  const syncState: StatusState = workspace.loading
    ? 'pending'
    : !workspace.account
      ? 'idle'
      : workspace.failed
        ? 'failed'
        : offline || workspace.syncing || workspace.pending > 0
          ? 'pending'
          : 'synced'
  const syncLabel = workspace.loading
    ? '读取中'
    : !workspace.account
      ? '未登录'
      : workspace.failed
        ? '同步异常'
        : workspace.syncing
          ? '同步中'
          : workspace.pending > 0
            ? `待同步 ${workspace.pending}`
            : offline
              ? '离线'
              : '已同步'

  const run = async (operation: () => Promise<void>) => {
    if (starting.current) return
    starting.current = true
    setBusy(true)
    setError('')
    try {
      await operation()
    } catch {
      setError('操作未完成，请重试；已有记录保持不变。')
    } finally {
      starting.current = false
      setBusy(false)
    }
  }

  const resume = async () => {
    const existing = workspace.sessions.find(session => !session.finished)
    if (!existing) return false
    navigate(`/session/${existing.id}`)
    return true
  }

  const openStart = () => {
    if (workspace.loading || busy) return
    if (!workspace.account) {
      navigate('/settings')
      return
    }
    setError('')
    setChoosing(true)
  }

  const startOther = (name: string, rest = false) => run(async () => {
    setAerobicPick(null)
    if (await resume()) {
      setChoosing(false)
      return
    }
    if (rest) {
      const existingToday = workspace.sessions.find(s => localDateKeyOf(s.date) === todayKey)
      if (existingToday) {
        setChoosing(false)
        navigate(`/session-detail/${existingToday.id}`)
        return
      }
    }
    const account = workspace.account
    if (!account) {
      navigate('/settings')
      return
    }
    const id = await startTraining(account, name, [], rest ? 'REST' : 'AEROBIC')
    setChoosing(false)
    navigate(rest ? `/session-detail/${id}` : `/session/${id}`)
  })

  const recordAerobic = (name: string) => {
    setAerobicPick(null)
    navigate(`/add-session?aerobic=1&name=${encodeURIComponent(name)}`)
  }

  const startFree = () => run(async () => {
    if (await resume()) {
      setChoosing(false)
      return
    }
    setChoosing(false)
    navigate('/pre-workout')
  })

  const today = new Date()
  const dateLabel = `${today.getMonth() + 1}月${today.getDate()}日 · 周${'日一二三四五六'[today.getDay()]}`

  return (
    <div className="px-4 pt-5 space-y-5">
      {/* Top Header */}
      <header className="flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-primary">今日</h1>
            <Link to="/settings" aria-label={syncLabel}>
              <StatusMark state={syncState} label={syncLabel} />
            </Link>
          </div>
          <div className="flex items-center gap-2 mt-0.5">
            <p className="text-xs text-muted">{dateLabel}</p>
            <span className="text-[10px] text-muted/70 font-mono">{appVersion}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!workspace.account) navigate('/settings')
            else setWeightOpen(n => n + 1)
          }}
          className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-surface-1 border border-border text-xs transition hover:border-accent/40"
        >
          <span className="text-muted">体重</span>
          <span className="font-semibold text-primary tabular-nums">
            {todayWeight ? `${todayWeight.weight} kg` : '未记'}
          </span>
        </button>
      </header>

      {workspace.message && /冲突/.test(workspace.message) && (
        <p className="ui-notice text-xs" role="status">{workspace.message}</p>
      )}

      <div className="space-y-5 lg:grid lg:grid-cols-12 lg:gap-6 lg:space-y-0 lg:items-start">
      <div className="space-y-5 lg:col-span-5">
      {/* Hero Command Card */}
      <section className="spotlight-card p-4 space-y-3.5" aria-label="快速开练">
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] text-accent font-semibold tracking-wider">
                {active ? 'TRAINING IN PROGRESS' : 'READY TO TRAIN'}
              </span>
              {achievements.currentStreakWeeks > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/12 text-amber-600 dark:text-amber-400 text-[11px] font-semibold tabular-nums">
                  <Flame size={11} className="fill-current" />
                  连续 {achievements.currentStreakWeeks} 周
                </span>
              )}
            </div>
            <p className="text-xs text-secondary tabular-nums">
              {workspace.loading
                ? '读取中…'
                : week.trainedDays > 0
                  ? `本周已练 ${week.trainedDays}/${weeklyGoal} 天 · 共 ${formatDuration(week.duration)}`
                  : `本周目标 ${weeklyGoal} 天 · 今天开始第一练`}
            </p>
          </div>
          <Link to="/stats" aria-label="查看本周进度与徽章" className="relative w-13 h-13 shrink-0 flex items-center justify-center">
            <svg className="w-13 h-13 -rotate-90" viewBox="0 0 52 52">
              <circle cx="26" cy="26" r="22" fill="none" stroke="var(--color-surface-2)" strokeWidth="5" />
              <circle
                cx="26"
                cy="26"
                r="22"
                fill="none"
                stroke="var(--color-accent)"
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="transition-all duration-500"
              />
            </svg>
            <span className="absolute text-xs font-bold text-primary tabular-nums">
              {week.trainedDays}<small className="text-[10px] font-normal text-muted">/{weeklyGoal}</small>
            </span>
          </Link>
        </div>

        {active ? (
          <div className="space-y-3">
            <div className="flex items-baseline justify-between">
              <strong className="text-lg font-semibold text-primary">{active.templateName?.trim() || '自由训练'}</strong>
              <span className="text-sm font-semibold text-accent-light tabular-nums">{formatClock(elapsed)} · {activeDone}/{activeTotal} 组</span>
            </div>
            <button
              type="button"
              onClick={() => navigate(`/session/${active.id}`)}
              className="star-cta w-full h-11 rounded-xl text-sm"
            >
              继续训练
            </button>
          </div>
        ) : (
          <div className="flex gap-2.5">
            <button
              type="button"
              disabled={workspace.loading || busy}
              onClick={openStart}
              className="star-cta flex-1 h-11 rounded-xl text-sm"
            >
              {workspace.account ? '开始力量训练' : '登录后开始'}
            </button>
            <button
              type="button"
              disabled={workspace.loading || busy}
              onClick={() => {
                if (!workspace.account) navigate('/settings')
                else void startFree()
              }}
              className="ui-secondary h-11 px-4 text-xs"
            >
              自由组合
            </button>
          </div>
        )}
      </section>

      {/* Weekly Rhythm */}
      <section className="spotlight-card p-3.5 space-y-2.5" aria-label="本周节奏">
        <div className="flex items-center justify-between text-xs">
          <span className="text-secondary font-medium">本周节奏</span>
          <span className="text-primary font-medium tabular-nums">
            {week.count > 0 ? `${week.count} 次 · ${formatDuration(week.duration)}` : '本周尚未开练'}
          </span>
        </div>
        <div className="grid grid-cols-7 gap-1.5 text-center">
          {week.days.map(day => {
            const detail = weekDayDetails.get(day.key)
            const isTrained = day.trained && Boolean(detail?.partLabel)
            const isAerobicOnly = Boolean(detail && !detail.hasStrength && detail.hasAerobic)
            const hasAerobicMark = Boolean(detail && detail.hasStrength && detail.hasAerobic)

            const cellTone = isTrained
              ? isAerobicOnly
                ? 'bg-sky-500/12 border-sky-500/40 text-sky-600 dark:text-sky-300 font-semibold'
                : 'bg-accent-soft border-accent/45 text-accent-light font-semibold'
              : day.today
                ? 'bg-action text-on-action border-transparent font-semibold'
                : 'bg-surface-0 border-border/50 text-muted'

            const content = (
              <>
                <span className={`block text-[10px] leading-none mb-1 ${day.today ? 'text-accent-light font-semibold' : 'text-muted'}`}>
                  {day.label}
                </span>
                <div
                  className={`relative h-8 rounded-lg border flex items-center justify-center text-xs overflow-hidden transition ${cellTone}`}
                  title={detail?.tooltip}
                >
                  {hasAerobicMark && (
                    <span
                      aria-label="含一次有氧"
                      className="absolute top-0 left-0 w-0 h-0 border-t-[9px] border-t-sky-500 border-r-[9px] border-r-transparent"
                    />
                  )}
                  <span>{isTrained ? detail!.partLabel : day.today ? '今' : '·'}</span>
                </div>
              </>
            )

            return isTrained && detail?.primarySessionId ? (
              <Link
                key={day.key}
                to={`/session-detail/${detail.primarySessionId}`}
                className="block active:scale-95 transition"
                aria-label={`周${day.label} ${detail.tooltip}`}
              >
                {content}
              </Link>
            ) : (
              <div key={day.key}>{content}</div>
            )
          })}
        </div>
      </section>

      {/* Templates 2-col Bento */}
      </div>
      <section className="space-y-2.5 lg:col-span-7" aria-label="我的模板">
        <div className="flex items-center justify-between text-xs px-0.5">
          <h2 className="text-sm font-semibold text-primary">我的模板</h2>
          <Link to="/templates" className="text-secondary hover:text-primary">全部模板 ›</Link>
        </div>

        {workspace.loading ? (
          <div className="spotlight-card p-4 text-xs text-muted">读取模板…</div>
        ) : personal.length > 0 ? (
          <div className="grid grid-cols-2 xl:grid-cols-3 gap-2.5 lg:gap-3">
            {personal.map(template => {
              const sets = template.items.reduce((sum, item) => sum + (item.defaultSets || 0), 0)
              const warmups = template.items.reduce((sum, item) => sum + effectiveWarmupSets(item), 0)
              const part = templateBodyPart(template, workspace.exercises)
              const muscleImg = muscleAssetOf(part, template.name)
              const groupKey = normalizeMuscleGroup(part, template.name)
              const rec = groupKey ? recovery.byGroup[groupKey] : null
              const recTone = !rec
                ? ''
                : rec.status === 'ready'
                  ? 'bg-teal-500/12 text-teal-700 dark:text-teal-300'
                  : rec.status === 'recovering'
                    ? 'bg-amber-500/14 text-amber-700 dark:text-amber-300'
                    : 'bg-rose-500/14 text-rose-600 dark:text-rose-400'
              return (
                <button
                  key={template.id}
                  type="button"
                  onClick={() => navigate(`/template/${template.id}`)}
                  className="spotlight-card text-left p-3.5 space-y-2.5 active:scale-[0.98]"
                >
                  <div className="flex items-start justify-between gap-2">
                    {muscleImg ? (
                      <div className="w-11 h-11 rounded-xl bg-white ring-1 ring-black/5 overflow-hidden shrink-0 flex items-center justify-center">
                        <img src={muscleImg} alt={part ?? template.name} className="w-full h-full object-contain" loading="lazy" />
                      </div>
                    ) : (
                      <div className="w-11 h-11 rounded-xl bg-accent-soft text-accent-light shrink-0 flex items-center justify-center">
                        <Dumbbell size={18} />
                      </div>
                    )}
                    {rec ? (
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold tabular-nums shrink-0 ${recTone}`}>
                        恢复 {rec.freshness}%
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-surface-2 text-[11px] text-secondary tabular-nums shrink-0">
                        {template.items.length} 动作
                      </span>
                    )}
                  </div>
                  <div className="space-y-0.5">
                    <div className="font-semibold text-sm text-primary truncate">{template.name}</div>
                    <div className="text-xs text-secondary tabular-nums">
                      {template.items.length} 动作 · {sets} 组{warmups > 0 ? ` · ${warmups} 热身` : ''}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        ) : (
          <Link to="/templates" className="spotlight-card block p-4 text-center space-y-1">
            <span className="text-xs text-muted block">还没有训练模板</span>
            <strong className="text-sm text-accent-light">建立第一份计划 →</strong>
          </Link>
        )}
      </section>

      {/* Aerobic & Quick Actions */}
      <section className="space-y-2 lg:col-span-12" aria-label="有氧与快捷记录">
        <div className="flex items-center justify-between text-xs px-0.5">
          <h2 className="text-sm font-semibold text-primary">有氧与快捷</h2>
          <Link to="/add-session" className="text-secondary hover:text-primary inline-flex items-center gap-0.5">
            <Plus size={13} /> 补录训练
          </Link>
        </div>
        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          {AEROBIC_TYPES.map(name => (
            <button
              key={name}
              type="button"
              onClick={() => setAerobicPick(name)}
              className="shrink-0 px-3.5 py-2 rounded-full bg-surface-1 border border-border text-xs font-medium text-primary hover:border-accent/40 transition"
            >
              {name}
            </button>
          ))}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (!workspace.account) navigate('/settings')
              else void startOther('休息日', true)
            }}
            className="shrink-0 px-3.5 py-2 rounded-full bg-surface-1 border border-border text-xs text-muted hover:text-primary transition"
          >
            记今日休息
          </button>
        </div>
      </section>

      {error && !choosing && !aerobicPick && <p role="alert" className="ui-notice text-red-400 text-xs">{error}</p>}
      </div>

      <footer className="pt-2 pb-1 text-center space-y-1 text-xs text-muted" aria-label="备案信息">
        <div>
          <a
            href="https://beian.miit.gov.cn/"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-secondary transition"
          >
            京ICP备2026044533号-2
          </a>
        </div>
        <div>
          <a
            href="https://beian.miit.gov.cn/"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-secondary transition"
          >
            https://beian.miit.gov.cn
          </a>
        </div>
      </footer>

      <WeightSheet showRow={false} requestOpen={weightOpen} />

      <SheetFrame
        open={choosing}
        title="开始训练"
        onClose={() => { if (!busy) setChoosing(false) }}
        footer={
          <button type="button" className="ui-primary w-full" data-motion-autofocus disabled={busy} onClick={() => void startFree()}>
            <Dumbbell size={16} />{busy ? '处理中…' : '自由力量训练'}
          </button>
        }
      >
        <div className="space-y-4">
          <p className="text-xs text-secondary">可从上方「我的模板」直接预览开练，或选择自由组合 / 有氧：</p>
          <div>
            <p className="mb-2 text-xs font-semibold text-muted">有氧计时</p>
            <div className="grid grid-cols-2 gap-2">
              {AEROBIC_TYPES.map(name => (
                <button key={name} type="button" className="ui-secondary text-xs" disabled={busy} onClick={() => void startOther(name)}>
                  <Activity size={15} />{name}
                </button>
              ))}
            </div>
          </div>
          <button type="button" className="ui-secondary w-full text-xs" disabled={busy} onClick={() => void startOther('休息日', true)}>
            <Coffee size={15} /> 记录今日休息
          </button>
          {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
        </div>
      </SheetFrame>

      <SheetFrame
        open={!!aerobicPick}
        title={aerobicPick ? `${aerobicPick} · 有氧` : '有氧'}
        onClose={() => { if (!busy) setAerobicPick(null) }}
        footer={aerobicPick ? (
          <div className="sheet-actions">
            <button type="button" className="ui-secondary text-xs" disabled={busy} onClick={() => void startOther(aerobicPick)}>现在开始计时</button>
            <button type="button" className="ui-primary text-xs" data-motion-autofocus disabled={busy} onClick={() => recordAerobic(aerobicPick)}>直接补录时长</button>
          </div>
        ) : undefined}
      >
        <p className="text-xs text-secondary leading-relaxed">做完再记也行：填时长和距离即可，不足 1 分钟也会保存，之后还能在历史记录里修改。</p>
      </SheetFrame>
    </div>
  )
}
