import { useMemo, useState } from 'react'
import { LineChart, Line, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LabelList } from 'recharts'
import { ChevronLeft, ChevronRight } from '../components/AppIcon'
import { Link, useNavigate } from 'react-router-dom'
import { BODY_PARTS, type WorkoutSession } from '../types'
import { useWorkspace } from '../data/useWorkspace'
import { localDateKeyOf, localNoonOf, toLocalDateKey } from '../lib/date'
import { sessionVolume } from '../lib/set'
import { calendarDayStatus, calendarStatusLabel, sessionMarkerKind } from '../lib/calendarDays'
import { trainingFrequency, type FrequencyWeek } from '../lib/trainingFrequency'
import { buildTrend, trendDayLabels, type TrendRange } from '../lib/trendBitmap'
import BitmapGrid from '../components/BitmapGrid'
import AchievementWall from '../components/AchievementWall'
import MuscleRecoveryCard from '../components/MuscleRecoveryCard'
import WeightSheet from '../components/WeightSheet'

type Bucket = { label: string; start: number; end: number }

const buildBuckets = (range: TrendRange, now: Date): Bucket[] => {
  if (range === '1w') {
    return Array.from({ length: 7 }, (_, i) => {
      const start = new Date(now)
      start.setDate(now.getDate() - (6 - i))
      start.setHours(0, 0, 0, 0)
      const end = new Date(start)
      end.setDate(start.getDate() + 1)
      return { label: start.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' }), start: start.getTime(), end: end.getTime() }
    })
  }
  if (range === '1m') {
    return Array.from({ length: 4 }, (_, i) => {
      const end = new Date(now)
      end.setDate(now.getDate() - (3 - i) * 7)
      end.setHours(23, 59, 59, 999)
      const start = new Date(end)
      start.setDate(end.getDate() - 6)
      start.setHours(0, 0, 0, 0)
      return { label: `${start.getMonth() + 1}/${start.getDate()}周`, start: start.getTime(), end: end.getTime() }
    })
  }
  return Array.from({ length: 3 }, (_, i) => {
    const start = new Date(now.getFullYear(), now.getMonth() - (2 - i), 1)
    const end = new Date(now.getFullYear(), now.getMonth() - (1 - i), 1)
    return { label: `${start.getMonth() + 1}月`, start: start.getTime(), end: end.getTime() }
  })
}

const sessionVolumeOf = (session: WorkoutSession) => sessionVolume(session.exercises)
const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']

export default function Stats() {
  const navigate = useNavigate()
  const workspace = useWorkspace()
  const sessions = useMemo(() => workspace.sessions.filter(session => session.finished), [workspace.sessions])
  const allExercises = workspace.exercises, dayWeights = workspace.weights
  const today = toLocalDateKey(new Date())

  const [timeRange, setTimeRange] = useState<TrendRange>('3m')
  const [periodOffset, setPeriodOffset] = useState(0)
  const [selectedDay, setSelectedDay] = useState(today)
  const [calSelectedDay, setCalSelectedDay] = useState(today)
  const [weightOpen, setWeightOpen] = useState(0)
  const [calMonth, setCalMonth] = useState(() => {
    const now = new Date()
    return { year: now.getFullYear(), month: now.getMonth() }
  })

  const cutoffDate = useMemo(() => {
    const now = new Date()
    if (timeRange === '1w') now.setDate(now.getDate() - 7)
    else if (timeRange === '1m') now.setMonth(now.getMonth() - 1)
    else now.setMonth(now.getMonth() - 3)
    return now
  }, [timeRange])

  const filteredSessions = useMemo(() => sessions.filter(session => new Date(session.date) >= cutoffDate), [sessions, cutoffDate])
  const strengthSessions = useMemo(() => filteredSessions.filter(session => sessionMarkerKind(session) === 'strength' && session.exercises.length > 0), [filteredSessions])
  const aerobicSessions = useMemo(() => filteredSessions.filter(session => sessionMarkerKind(session) === 'aerobic'), [filteredSessions])
  const periodDurationSeconds = useMemo(
    () => filteredSessions.reduce((sum, s) => (sessionMarkerKind(s) === 'rest' ? sum : sum + Math.max(0, s.duration || 0)), 0),
    [filteredSessions],
  )
  const periodStrengthCount = useMemo(
    () => filteredSessions.filter(s => sessionMarkerKind(s) === 'strength').length,
    [filteredSessions],
  )

  const calendarData = useMemo(() => {
    const { year, month } = calMonth
    const firstDay = new Date(year, month, 1)
    const daysInMonth = new Date(year, month + 1, 0).getDate()
    const startOffset = (firstDay.getDay() + 6) % 7
    const dateMap: Record<string, { strength: boolean; aerobic: boolean; rest: boolean }> = {}
    for (const session of sessions) {
      const key = localDateKeyOf(session.date)
      if (!key) continue
      const kind = sessionMarkerKind(session)
      if (!dateMap[key]) dateMap[key] = { strength: false, aerobic: false, rest: false }
      if (kind === 'rest') { dateMap[key].rest = true; continue }
      if (kind === 'aerobic') dateMap[key].aerobic = true
      else dateMap[key].strength = true
    }
    const cells: { day: number; strength?: boolean; aerobic?: boolean; rest?: boolean }[] = []
    for (let i = 0; i < startOffset; i++) cells.push({ day: 0 })
    for (let day = 1; day <= daysInMonth; day++) {
      const key = toLocalDateKey(new Date(year, month, day))
      cells.push({ day, strength: dateMap[key]?.strength, aerobic: dateMap[key]?.aerobic, rest: dateMap[key]?.rest })
    }
    while (cells.length % 7 !== 0) cells.push({ day: 0 })
    const weeks: typeof cells[] = []
    for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
    return { weeks, daysInMonth }
  }, [calMonth, sessions])

  const calLabel = `${calMonth.year}年${calMonth.month + 1}月`

  const weightData = useMemo(() => {
    const byDay = new Map<string, { ts: number; weight: number }>()
    for (const session of filteredSessions) {
      if (typeof session.weight !== 'number') continue
      const date = new Date(session.date)
      if (Number.isNaN(date.getTime())) continue
      const key = toLocalDateKey(date)
      byDay.set(key, { ts: localNoonOf(key).getTime(), weight: session.weight })
    }
    for (const item of dayWeights) {
      const date = localNoonOf(item.date)
      if (date < cutoffDate) continue
      byDay.set(item.date, { ts: date.getTime(), weight: item.weight })
    }
    return [...byDay.values()].sort((a, b) => a.ts - b.ts)
  }, [filteredSessions, dayWeights, cutoffDate])

  const weightDomain = useMemo<[number, number] | undefined>(() => {
    if (!weightData.length) return undefined
    const first = weightData[0].ts, last = weightData[weightData.length - 1].ts
    const pad = Math.max(6 * 3600 * 1000, (last - first) * 0.03)
    return [first - pad, last + pad]
  }, [weightData])

  const weightTicks = useMemo(() => {
    if (weightData.length < 2) return weightData.map(point => point.ts)
    const first = weightData[0].ts, last = weightData[weightData.length - 1].ts
    return Array.from({ length: 5 }, (_, index) => first + (last - first) * index / 4)
  }, [weightData])
  const weightDateLabel = (ts: number) => new Date(ts).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })

  const bodyPartData = useMemo(() => {
    const counts: Record<string, number> = {}
    BODY_PARTS.forEach(part => { counts[part] = 0 })
    for (const session of strengthSessions) {
      const parts = new Set<string>()
      for (const exercise of session.exercises) {
        const definition = allExercises.find(item => item.id === exercise.exerciseId)
        if (definition) parts.add(definition.bodyPart)
      }
      for (const part of parts) {
        if (counts[part] === undefined) counts[part] = 0
        counts[part] += 1
      }
    }
    return Object.entries(counts)
      .filter(([, count]) => count > 0)
      .map(([name, count]) => ({ name, count, fill: 'var(--color-accent)' }))
      .sort((a, b) => b.count - a.count)
  }, [strengthSessions, allExercises])

  const aerobicStats = useMemo(() => {
    const total = aerobicSessions.length
    const totalDistance = aerobicSessions.reduce((sum, session) => sum + (session.distance ?? 0), 0)
    const totalDuration = aerobicSessions.reduce((sum, session) => sum + session.duration, 0)
    const byType: Record<string, number> = {}
    for (const session of aerobicSessions) byType[session.templateName ?? '有氧'] = (byType[session.templateName ?? '有氧'] ?? 0) + 1
    return { total, totalDistance, totalDuration, byType }
  }, [aerobicSessions])

  const frequency = useMemo(() => trainingFrequency(sessions, new Date()), [sessions])
  const volumeData = useMemo(() => {
    const now = new Date(); now.setHours(23, 59, 59, 999)
    const buckets = buildBuckets(timeRange, now)
    const data = buckets.map(bucket => ({ day: bucket.label, volume: 0 }))
    for (const session of strengthSessions) {
      const volume = sessionVolumeOf(session)
      if (volume <= 0) continue
      const at = new Date(session.date).getTime()
      const index = buckets.findIndex(bucket => at >= bucket.start && at < bucket.end)
      if (index >= 0) data[index].volume += volume
    }
    return { data, total: data.reduce((sum, item) => sum + item.volume, 0) }
  }, [strengthSessions, timeRange])

  const trend = useMemo(() => buildTrend(sessions, timeRange, new Date(), periodOffset), [sessions, timeRange, periodOffset])
  const allDays = trend.sections.flatMap(section => section.days)
  const latestRecorded = [...allDays].reverse().find(day => day.strength || day.aerobic || day.rest)
  const selected = allDays.find(day => day.key === selectedDay) ?? allDays.find(day => day.key === today) ?? latestRecorded ?? allDays[allDays.length - 1]
  if (!selected) return null
  const selectedIndex = allDays.findIndex(day => day.key === selected.key)
  const selectedDate = localNoonOf(selected.key)
  const selectedDayLabel = `${selectedDate.getMonth() + 1}月${selectedDate.getDate()}日 ${selectedDate.toLocaleDateString('zh-CN', { weekday: 'short' })}`
  const selectedLabels = trendDayLabels(selected)
  const selectedSessions = sessions.filter(session => session.finished && session.date && toLocalDateKey(new Date(session.date)) === selected.key)
  const lastDayKey = allDays[allDays.length - 1].key
  const maxSelectable = lastDayKey < today ? lastDayKey : today

  const frequencyChartData = frequency.weeks.map(week => {
    const label = week.total > 0 ? `${week.total}天` : undefined
    return {
      ...week,
      restLabel: week.restDays > 0 ? label : undefined,
      bothLabel: week.restDays === 0 && week.both > 0 ? label : undefined,
      aerobicLabel: week.restDays === 0 && week.both === 0 && week.aerobicOnly > 0 ? label : undefined,
      strengthLabel: week.restDays === 0 && week.both === 0 && week.aerobicOnly === 0 && week.strengthOnly > 0 ? label : undefined,
    }
  })
  const freqTotals = frequency.weeks.reduce(
    (acc, w) => ({
      strengthOnly: acc.strengthOnly + w.strengthOnly,
      aerobicOnly: acc.aerobicOnly + w.aerobicOnly,
      both: acc.both + w.both,
      restDays: acc.restDays + w.restDays,
    }),
    { strengthOnly: 0, aerobicOnly: 0, both: 0, restDays: 0 },
  )
  const firstWeight = weightData[0], lastWeight = weightData[weightData.length - 1]
  const tooltipStyle = { backgroundColor: 'var(--color-surface-1)', border: '1px solid var(--color-border)', borderRadius: 12, color: 'var(--color-primary)', fontSize: 12 }
  const tickStyle = { fontSize: 11, fill: 'var(--color-secondary)' }
  const monthCells = calendarData.weeks.flat()
  const monthStrength = monthCells.filter(cell => cell.strength).length
  const monthAerobic = monthCells.filter(cell => cell.aerobic).length
  const monthRest = monthCells.filter(cell => cell.rest && !cell.strength && !cell.aerobic).length
  const calSelectedSessions = sessions.filter(session => session.finished && localDateKeyOf(session.date) === calSelectedDay)
  const calSelectedDate = localNoonOf(calSelectedDay)
  const calSelectedLabel = `${calSelectedDate.getMonth() + 1}月${calSelectedDate.getDate()}日 ${calSelectedDate.toLocaleDateString('zh-CN', { weekday: 'short' })}`

  const moveDay = (delta: number) => {
    const next = allDays[selectedIndex + delta]
    if (next && !next.future) setSelectedDay(next.key)
  }
  const setCal = (delta: number) => setCalMonth(prev => {
    const date = new Date(prev.year, prev.month + delta, 1)
    return { year: date.getFullYear(), month: date.getMonth() }
  })

  return (
    <div className="px-4 pt-5 space-y-4 pb-6">
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-primary">趋势</h1>
          <p className="text-xs text-muted">训练规律与数据统计</p>
        </div>
        <div className="flex rounded-full bg-surface-1 border border-border p-0.5 text-xs">
          {([
            { value: '1w', label: '1周' },
            { value: '1m', label: '1月' },
            { value: '3m', label: '3月' },
          ] as const).map(item => (
            <button
              key={item.value}
              type="button"
              onClick={() => { setTimeRange(item.value); setPeriodOffset(0) }}
              className={`px-3 py-1 rounded-full transition ${
                timeRange === item.value ? 'bg-action text-on-action font-semibold' : 'text-muted'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {workspace.loading && <p role="status" className="text-xs text-muted">正在读取记录…</p>}

      {!workspace.user ? (
        <section className="spotlight-card p-8 text-center space-y-3">
          <p className="text-sm text-secondary">登录后查看训练规律</p>
          <Link className="ui-primary text-xs" to="/settings">登录账号</Link>
        </section>
      ) : (
        <>
          {/* 2x2 Bento KPIs */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="spotlight-card p-3.5">
              <div className="text-xs text-muted">{trend.period.label}训练天数</div>
              <div className="text-2xl font-semibold tabular-nums mt-1 text-primary">
                {trend.trainingDays} <span className="text-xs font-normal text-muted">天</span>
              </div>
              <div className="text-xs text-secondary mt-0.5">力训 {trend.strengthDays} · 有氧 {trend.aerobicDays}</div>
            </div>
            <div className="spotlight-card p-3.5">
              <div className="text-xs text-muted">区间训练时长</div>
              <div className="text-2xl font-semibold tabular-nums mt-1 text-accent-light">
                {periodDurationSeconds >= 3600 ? (
                  <>
                    {(periodDurationSeconds / 3600).toFixed(1)} <span className="text-xs font-normal text-muted">小时</span>
                  </>
                ) : (
                  <>
                    {Math.round(periodDurationSeconds / 60)} <span className="text-xs font-normal text-muted">分钟</span>
                  </>
                )}
              </div>
              <div className="text-xs text-secondary mt-0.5">{periodStrengthCount} 次力量 · {aerobicStats.total} 次有氧</div>
            </div>
          </div>

          {/* 3D Achievement Badges & 72h Muscle Recovery (2-col on PC) */}
          <div className="space-y-4 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0 lg:items-start">
            <AchievementWall sessions={sessions} />
            <MuscleRecoveryCard sessions={sessions} exercises={allExercises} />
          </div>

          {/* Heatmap Bitmap */}
          <section className="spotlight-card p-4 space-y-3" aria-labelledby="trend-map-title">
            <div className="flex items-center justify-between">
              <h2 id="trend-map-title" className="text-sm font-semibold text-primary">力量与有氧打卡</h2>
              <div className="flex items-center gap-2 text-xs">
                <button type="button" aria-label="上一个周期" className="p-1 text-muted hover:text-primary" onClick={() => setPeriodOffset(v => v + 1)}><ChevronLeft size={15} /></button>
                <button type="button" className="text-secondary font-medium" onClick={() => setPeriodOffset(0)}>{trend.period.label}</button>
                <button type="button" aria-label="下一个周期" className="p-1 text-muted hover:text-primary disabled:opacity-30" disabled={periodOffset === 0} onClick={() => setPeriodOffset(v => Math.max(0, v - 1))}><ChevronRight size={15} /></button>
              </div>
            </div>
            <BitmapGrid data={trend} selectedKey={selected.key} onSelect={setSelectedDay} />
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-border text-xs">
              <div className="flex items-center gap-1.5">
                <button type="button" aria-label="前一天" disabled={selectedIndex <= 0 || allDays[selectedIndex - 1]?.future} onClick={() => moveDay(-1)} className="p-1 text-muted"><ChevronLeft size={14} /></button>
                <input aria-label="选择日期" type="date" value={selected.key} min={allDays[0].key} max={maxSelectable} onChange={e => { if (e.target.value) setSelectedDay(e.target.value) }} className="bg-transparent text-xs text-primary outline-none" />
                <button type="button" aria-label="后一天" disabled={selectedIndex >= allDays.length - 1 || allDays[selectedIndex + 1]?.future} onClick={() => moveDay(1)} className="p-1 text-muted"><ChevronRight size={14} /></button>
              </div>
              <button type="button" className="text-accent-light font-medium shrink-0" onClick={() => navigate(`/history?from=${selected.key}&to=${selected.key}`)}>
                {selectedDayLabel} · {selectedLabels.join('/')} ›
              </button>
            </div>
            {selectedSessions.length > 0 && (
              <p className="text-xs text-muted">当日共 {selectedSessions.length} 条记录</p>
            )}
          </section>

          {/* Calendar & Weight Trend (2-col on PC) */}
          <div className="space-y-4 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0 lg:items-start">
          {/* Interactive Calendar */}
          <section className="spotlight-card p-4 space-y-3" aria-labelledby="calendar-title">
            <div className="flex items-center justify-between gap-2">
              <h2 id="calendar-title" className="text-sm font-semibold text-primary">训练月历</h2>
              <div className="flex items-center gap-1.5">
                <button type="button" aria-label="上个月" className="w-7 h-7 rounded-lg bg-surface-2 text-secondary inline-flex items-center justify-center" onClick={() => setCal(-1)}><ChevronLeft size={14} /></button>
                <button type="button" className="text-xs font-semibold text-primary px-1.5 tabular-nums" onClick={() => { const now = new Date(); setCalMonth({ year: now.getFullYear(), month: now.getMonth() }); setCalSelectedDay(today) }}>{calLabel}</button>
                <button type="button" aria-label="下个月" className="w-7 h-7 rounded-lg bg-surface-2 text-secondary inline-flex items-center justify-center" onClick={() => setCal(1)}><ChevronRight size={14} /></button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs px-1 py-1.5 rounded-xl bg-surface-0/70 border border-border/60">
              <div className="flex items-center gap-3.5 px-2 tabular-nums">
                <span className="inline-flex items-center gap-1.5 text-secondary">
                  <i className="w-2.5 h-2.5 rounded-[3px] bg-teal-500/25 border border-teal-500/45 inline-block" />
                  力量 <b className="text-primary font-semibold">{monthStrength}</b>
                </span>
                <span className="inline-flex items-center gap-1.5 text-secondary">
                  <span className="relative overflow-hidden w-2.5 h-2.5 rounded-[3px] bg-surface-1 border border-border inline-block">
                    <i className="absolute top-0 left-0 w-2 h-2 bg-sky-500 block" style={{ clipPath: 'polygon(0 0, 100% 0, 0 100%)' }} />
                  </span>
                  有氧 <b className="text-primary font-semibold">{monthAerobic}</b>
                </span>
                <span className="inline-flex items-center gap-1.5 text-muted">
                  <i className="w-2.5 h-2.5 rounded-[3px] bg-surface-2 border border-border/60 inline-block" />
                  休息 <b className="text-secondary font-medium">{monthRest}</b>
                </span>
              </div>
              <span className="text-[11px] text-muted pr-2">左上蓝角 = 有氧</span>
            </div>

            <div className="grid grid-cols-7 gap-1.5 text-center text-xs">
              {WEEKDAYS.map(day => <span key={day} className="text-[11px] text-muted py-1 font-medium">{day}</span>)}
              {monthCells.map((cell, index) => {
                if (!cell.day) return <span key={index} />
                const key = toLocalDateKey(new Date(calMonth.year, calMonth.month, cell.day))
                const status = calendarDayStatus(key, cell, today)
                const isToday = key === today
                const isPicked = key === calSelectedDay
                const hasStrength = Boolean(cell.strength)
                const hasAerobic = Boolean(cell.aerobic)
                const cellStyle =
                  status === 'future'
                    ? 'bg-transparent border-transparent text-muted/30'
                    : hasStrength
                      ? 'bg-teal-500/18 border-teal-500/35 text-teal-900 dark:text-teal-100 font-semibold'
                      : status === 'rest'
                        ? 'bg-surface-2/70 border-transparent text-muted'
                        : 'bg-surface-0/55 border-border/50 text-secondary hover:bg-surface-2/50'
                return (
                  <button
                    key={index}
                    type="button"
                    disabled={status === 'future'}
                    aria-label={`${calLabel}${cell.day}日 ${calendarStatusLabel[status]}${isToday ? '，今天' : ''}`}
                    onClick={() => setCalSelectedDay(key)}
                    className={`relative overflow-hidden h-10 rounded-xl flex items-center justify-center text-xs border transition ${cellStyle} ${
                      isPicked ? 'ring-1.5 ring-primary' : isToday ? 'ring-1 ring-accent' : ''
                    }`}
                  >
                    {status !== 'future' && hasAerobic && (
                      <span
                        aria-hidden="true"
                        className="absolute top-0 left-0 w-3 h-3 bg-sky-500"
                        style={{ clipPath: 'polygon(0 0, 100% 0, 0 100%)' }}
                      />
                    )}
                    <span className="relative z-10 leading-none tabular-nums">{cell.day}</span>
                  </button>
                )
              })}
            </div>

            <div className="rounded-xl bg-surface-0 border border-border px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <strong className="text-primary font-semibold">{calSelectedLabel}</strong>
                <p className="text-muted truncate mt-0.5">
                  {calSelectedSessions.length > 0
                    ? calSelectedSessions.map(s => `${s.templateName?.trim() || (s.aerobic ? '有氧' : '训练')}${s.duration > 0 ? `(${Math.max(1, Math.round(s.duration / 60))}分)` : ''}`).join(' · ')
                    : '当日暂无记录'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate(`/history?from=${calSelectedDay}&to=${calSelectedDay}`)}
                className="text-accent-light font-semibold shrink-0"
              >
                查看 ›
              </button>
            </div>
          </section>

          {/* Weight Trend */}
          <section className="spotlight-card p-4 space-y-3" id="weight" aria-labelledby="weight-title">
            <div className="flex items-center justify-between">
              <div>
                <h2 id="weight-title" className="text-sm font-semibold text-primary">体重变化</h2>
                <p className="text-xs text-muted">{weightData.length} 条记录</p>
              </div>
              <button type="button" className="ui-secondary min-h-8 px-3 text-xs" onClick={() => setWeightOpen(v => v + 1)}>
                记录体重
              </button>
            </div>
            {weightData.length ? (
              <>
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={weightData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid vertical={false} stroke="var(--color-border)" />
                      <XAxis dataKey="ts" type="number" domain={weightDomain} ticks={weightTicks} tickFormatter={weightDateLabel} tick={tickStyle} tickLine={false} axisLine={false} />
                      <YAxis domain={['dataMin - 1', 'dataMax + 1']} tick={tickStyle} width={38} axisLine={false} tickLine={false} />
                      <Tooltip contentStyle={tooltipStyle} labelFormatter={ts => weightDateLabel(Number(ts))} formatter={value => [`${value} kg`, '体重']} />
                      <Line type="monotone" dataKey="weight" stroke="var(--color-accent)" strokeWidth={2} dot={{ r: 2 }} activeDot={{ r: 4 }} isAnimationActive={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div className="flex items-center justify-between text-xs text-secondary pt-1 border-t border-border">
                  <span>首次 {firstWeight?.weight} kg</span>
                  <span>最近 {lastWeight?.weight} kg</span>
                  {firstWeight && lastWeight && (
                    <span className="font-semibold text-accent-light">
                      {lastWeight.weight - firstWeight.weight >= 0 ? '+' : ''}{(lastWeight.weight - firstWeight.weight).toFixed(1)} kg
                    </span>
                  )}
                </div>
              </>
            ) : <p className="text-xs text-muted">这个范围还没有体重记录。</p>}
            <WeightSheet showRow={false} requestOpen={weightOpen} />
          </section>
          </div>

          {/* 6-Week Frequency */}
          <section className="spotlight-card p-4 space-y-3" aria-labelledby="frequency-title">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 id="frequency-title" className="text-sm font-semibold text-primary">最近六周频率</h2>
                <p className="text-xs text-muted">本周 {frequency.current.total} 天开练 · 周均 {frequency.average?.toFixed(1) ?? '—'} 天</p>
              </div>
              <span className="text-[11px] text-muted">满格 = 7 天</span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-secondary tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <i className="w-2.5 h-2.5 rounded-[3px] inline-block" style={{ backgroundColor: 'var(--color-frequency-strength)' }} />
                仅力量 {freqTotals.strengthOnly}天
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="w-2.5 h-2.5 rounded-[3px] inline-block" style={{ backgroundColor: 'var(--color-frequency-aerobic)' }} />
                仅有氧 {freqTotals.aerobicOnly}天
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="w-2.5 h-2.5 rounded-[3px] inline-block" style={{ backgroundColor: 'var(--color-frequency-mixed)' }} />
                力+氧 {freqTotals.both}天
              </span>
              <span className="inline-flex items-center gap-1.5">
                <i className="w-2.5 h-2.5 rounded-[3px] inline-block" style={{ backgroundColor: 'var(--color-frequency-rest)' }} />
                休息 {freqTotals.restDays}天
              </span>
            </div>

            {frequency.weeks.some(week => week.total || week.restDays) ? (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={frequencyChartData} margin={{ top: 18, right: 4, left: -26, bottom: 0 }} barCategoryGap="30%">
                    <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="var(--color-border)" />
                    <XAxis dataKey="label" tick={tickStyle} tickLine={false} axisLine={false} interval={0} />
                    <YAxis interval={0} domain={[0, 7]} ticks={[0, 2, 4, 6, 7]} tick={tickStyle} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      cursor={{ fill: 'var(--color-surface-2)', opacity: 0.5 }}
                      formatter={(value, name) => [`${value} 天`, name]}
                      labelFormatter={(_, payload) => {
                        const week = payload?.[0]?.payload as FrequencyWeek | undefined
                        return week ? `${week.from} 至 ${week.to}（共练 ${week.total} 天）` : ''
                      }}
                    />
                    <Bar dataKey="strengthOnly" name="仅力量" stackId="days" fill="var(--color-frequency-strength)" maxBarSize={30} isAnimationActive={false}>
                      <LabelList dataKey="strengthLabel" position="top" fill="var(--color-primary)" fontSize={11} fontWeight={600} />
                    </Bar>
                    <Bar dataKey="aerobicOnly" name="仅有氧" stackId="days" fill="var(--color-frequency-aerobic)" maxBarSize={30} isAnimationActive={false}>
                      <LabelList dataKey="aerobicLabel" position="top" fill="var(--color-primary)" fontSize={11} fontWeight={600} />
                    </Bar>
                    <Bar dataKey="both" name="力量+有氧" stackId="days" fill="var(--color-frequency-mixed)" maxBarSize={30} isAnimationActive={false}>
                      <LabelList dataKey="bothLabel" position="top" fill="var(--color-primary)" fontSize={11} fontWeight={600} />
                    </Bar>
                    <Bar dataKey="restDays" name="休息" stackId="days" fill="var(--color-frequency-rest)" maxBarSize={30} radius={[6, 6, 0, 0]} isAnimationActive={false}>
                      <LabelList dataKey="restLabel" position="top" fill="var(--color-primary)" fontSize={11} fontWeight={600} />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : <p className="text-xs text-muted">暂无训练记录。</p>}
          </section>

          {/* More Analytics: Volume + Body Parts + Aerobic */}
          <details className="spotlight-card p-4 space-y-4">
            <summary className="text-sm font-semibold text-primary cursor-pointer">更多分析（容量 · 部位 · 有氧）</summary>
            <div className="space-y-4 pt-3 border-t border-border">
              <div>
                <h3 className="text-xs font-semibold text-secondary mb-2">训练容量 · 总计 {Math.round(volumeData.total).toLocaleString()} kg</h3>
                {volumeData.total > 0 ? (
                  <div className="h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={volumeData.data}><CartesianGrid vertical={false} stroke="var(--color-border)" /><XAxis dataKey="day" tick={tickStyle} tickLine={false} axisLine={false} /><YAxis tick={tickStyle} width={40} axisLine={false} tickLine={false} /><Tooltip contentStyle={tooltipStyle} formatter={v => [`${Math.round(Number(v)).toLocaleString()} kg`, '容量']} /><Bar dataKey="volume" name="容量" fill="var(--color-accent)" isAnimationActive={false} radius={[4, 4, 0, 0]} /></BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : <p className="text-xs text-muted">该范围没有力量容量。</p>}
              </div>

              <div>
                <h3 className="text-xs font-semibold text-secondary mb-2">部位分布</h3>
                {bodyPartData.length ? (
                  <div className="h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={bodyPartData}><XAxis dataKey="name" tick={tickStyle} tickLine={false} axisLine={false} /><YAxis allowDecimals={false} tick={tickStyle} width={28} axisLine={false} tickLine={false} /><Tooltip contentStyle={tooltipStyle} /><Bar dataKey="count" name="次数" isAnimationActive={false} radius={[4, 4, 0, 0]}>{bodyPartData.map(item => <Cell key={item.name} fill={item.fill} />)}</Bar></BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : <p className="text-xs text-muted">该范围没有力量动作记录。</p>}
              </div>

              <div>
                <h3 className="text-xs font-semibold text-secondary mb-1">有氧汇总</h3>
                <p className="text-xs text-muted mb-2">{aerobicStats.total} 次 · {Math.round(aerobicStats.totalDuration / 60)} 分钟 · {aerobicStats.totalDistance.toFixed(1)} km</p>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(aerobicStats.byType).map(([name, count]) => (
                    <span key={name} className="px-2.5 py-1 rounded-full bg-surface-2 text-xs text-secondary">{name} {count} 次</span>
                  ))}
                </div>
              </div>
            </div>
          </details>
        </>
      )}
    </div>
  )
}
