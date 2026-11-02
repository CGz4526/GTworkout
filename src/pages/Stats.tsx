import { useMemo, useState } from 'react'
import { LineChart, Line, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LabelList } from 'recharts'
import { ChevronLeft, ChevronRight, Coffee } from '../components/AppIcon'
import { Link, useNavigate } from 'react-router-dom'
import { BODY_PARTS, type WorkoutSession } from '../types'
import { useWorkspace } from '../data/useWorkspace'
import { localDateKeyOf, localNoonOf, toLocalDateKey } from '../lib/date'
import { sessionVolume } from '../lib/set'
import { calendarDayStatus, calendarMarks, calendarStatusLabel, CALENDAR_MARK_CLASS, sessionMarkerKind } from '../lib/calendarDays'
import { trainingFrequency, type FrequencyWeek } from '../lib/trainingFrequency'
import { buildTrend, trendDayLabels, type TrendRange } from '../lib/trendBitmap'
import PageHead from '../components/PageHead'
import MetricLead from '../components/MetricLead'
import Segmented from '../components/Segmented'
import BitmapGrid from '../components/BitmapGrid'
import ThumbDock from '../components/ThumbDock'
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

  // 体重按真实日期落点：横轴用时间戳，间隔按天算，不是每个点等距。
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

  // 只有一天时 domain 会塌成一个点，给半天留白；刻度沿用这条时间轴等距。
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
      .map(([name, count]) => ({ name, count, fill: 'var(--color-accent-light)' }))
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
  // 翻到历史周期时默认落在该周期最近一个有记录的日子，而不是空白的 1 号。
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

  const frequencyChartData = frequency.weeks.map(week => ({ ...week,
    restLabel: week.restDays && week.total === 0 ? week.restDays : undefined,
    strengthLabel: !week.aerobicOnly && !week.both ? week.total : undefined,
    aerobicLabel: !week.both ? week.total : undefined,
    bothLabel: week.total,
  }))
  const firstWeight = weightData[0], lastWeight = weightData[weightData.length - 1]
  const tooltipStyle = { backgroundColor: 'var(--color-surface-1)', border: '1px solid var(--color-border)', borderRadius: 12, color: 'var(--color-primary)', fontSize: 12 }
  const tickStyle = { fontSize: 11, fill: 'var(--color-secondary)' }
  const monthCells = calendarData.weeks.flat()
  const monthStrength = monthCells.filter(cell => cell.strength).length
  const monthAerobic = monthCells.filter(cell => cell.aerobic).length
  const monthDays = monthCells.filter(cell => cell.strength || cell.aerobic).length

  const moveDay = (delta: number) => {
    const next = allDays[selectedIndex + delta]
    if (next && !next.future) setSelectedDay(next.key)
  }
  const setCal = (delta: number) => setCalMonth(prev => {
    const date = new Date(prev.year, prev.month + delta, 1)
    return { year: date.getFullYear(), month: date.getMonth() }
  })

  return <div className="cockpit-page trends-page">
    <PageHead title="趋势" subtitle="训练规律" />
    {workspace.loading && <p role="status" className="state-line">正在读取记录…</p>}
    {workspace.message && <p role="status" className="state-line">{workspace.message}</p>}
    {!workspace.user ? <section className="trend-empty">
      <p>登录后查看训练规律</p>
      <Link className="ui-primary" to="/settings">登录账号</Link>
    </section> : <>
      <Segmented
        label="趋势范围"
        value={timeRange}
        onChange={value => { setTimeRange(value as TrendRange); setPeriodOffset(0) }}
        items={[{ value: '1w', label: '1周' }, { value: '1m', label: '1月' }, { value: '3m', label: '3月' }]}
      />

      <MetricLead value={trend.trainingDays} unit="天" label={`${trend.period.label}训练天数`} sub={`力训 ${trend.strengthDays} 天 · 有氧 ${trend.aerobicDays} 天`} />

      <section className="trend-map-card" aria-labelledby="trend-map-title">
        <div className="section-head"><h2 id="trend-map-title">每天练了什么</h2><span>按训练日期去重</span></div>
        <div className="trend-period-head">
          <button type="button" aria-label="上一个周期" onClick={() => setPeriodOffset(value => value + 1)}><ChevronLeft size={16} /></button>
          <button type="button" className="trend-period-label" aria-label={`当前显示${trend.period.label}`} title={trend.period.current ? '当前周期' : '回到当前周期'} onClick={() => setPeriodOffset(0)}>{trend.period.label}</button>
          <button type="button" aria-label="下一个周期" disabled={periodOffset === 0} onClick={() => setPeriodOffset(value => Math.max(0, value - 1))}><ChevronRight size={16} /></button>
        </div>
        <p className="trend-caption">横向是日期，纵向是力训 / 有氧。亮格只表示当天有这类记录；同一天可以同时亮力训和有氧，两行都不亮就是休息（或没有记录）。</p>
        <BitmapGrid data={trend} selectedKey={selected.key} onSelect={setSelectedDay} />
        <div className="trend-legend" aria-label="图例">
          <span><i className="is-strength" />力训</span>
          <span><i className="is-aerobic" />有氧</span>
          <span><i className="is-empty" />未记录</span>
          <span><i className="is-future" />未来</span>
        </div>
        <div className="trend-daybar">
          <button type="button" aria-label="前一天" disabled={selectedIndex <= 0 || allDays[selectedIndex - 1]?.future} onClick={() => moveDay(-1)}><ChevronLeft size={18} /></button>
          <input aria-label="选择日期" type="date" value={selected.key} min={allDays[0].key} max={maxSelectable} onChange={event => { if (event.target.value) setSelectedDay(event.target.value) }} />
          <button type="button" aria-label="后一天" disabled={selectedIndex >= allDays.length - 1 || allDays[selectedIndex + 1]?.future} onClick={() => moveDay(1)}><ChevronRight size={18} /></button>
        </div>
        <p className="trend-day-summary">{selectedDayLabel} · {selectedLabels.join(' / ')}{selectedSessions.length ? ` · ${selectedSessions.length} 条记录` : ''}</p>
        <button type="button" className="trend-day-link" onClick={() => navigate(`/history?from=${selected.key}&to=${selected.key}`)}>查看当天记录 →</button>
      </section>

      <details className="trend-card trend-calendar" open>
        <summary>训练日历 · 四态</summary>
        <div className="trend-calendar-head">
          <button type="button" aria-label="上个月" onClick={() => setCal(-1)}><ChevronLeft size={16} /></button>
          <button type="button" title="回到本月" onClick={() => { const now = new Date(); setCalMonth({ year: now.getFullYear(), month: now.getMonth() }) }}>{calLabel}</button>
          <button type="button" aria-label="下个月" onClick={() => setCal(1)}><ChevronRight size={16} /></button>
        </div>
        <div className="trend-calendar-grid">
          {WEEKDAYS.map(day => <span key={day} className="trend-calendar-weekday">{day}</span>)}
          {monthCells.map((cell, index) => {
            if (!cell.day) return <span key={index} />
            const key = toLocalDateKey(new Date(calMonth.year, calMonth.month, cell.day))
            const status = calendarDayStatus(key, cell, today)
            return <button key={index} type="button" disabled={status === 'future'} className={`calendar-cell calendar-${status}${key === today ? ' calendar-today' : ''}`} aria-label={`${calLabel}${cell.day}日 ${calendarStatusLabel[status]}${key === today ? '，今天' : ''}`} onClick={() => navigate(`/history?from=${key}&to=${key}`)}>
              <span>{cell.day}</span>
              {calendarMarks(status).map(mark => mark === 'rest'
                ? <Coffee key={mark} size={12} className={CALENDAR_MARK_CLASS.rest} aria-hidden="true" />
                : <span key={mark} className={CALENDAR_MARK_CLASS[mark]} aria-hidden="true">{mark === 'empty' ? '—' : null}</span>)}
            </button>
          })}
        </div>
        <p className="trend-calendar-note">力量 {monthStrength} 天 · 有氧 {monthAerobic} 天 · 共 {monthDays} 天</p>
        <div className="calendar-legend"><span><i className="calendar-legend-aerobic" aria-hidden="true" /> 左上角：有氧</span><span><i className="calendar-legend-strength" aria-hidden="true" /> 右下角：同日力训</span><span><Coffee size={14} aria-hidden="true" /> 灰底：休息</span><span>圆点：今天</span><span>—：未记录</span><span>空心：未来</span></div>
      </details>

      <section className="trend-card" aria-labelledby="frequency-title">
        <div className="section-head"><div><h2 id="frequency-title">最近六个自然周</h2><p>训练节奏</p></div><span className="trend-tag">本周</span></div>
        <div className="frequency-summary"><div><span>本周已练</span><p><strong>{frequency.current.total}</strong><small>天</small></p><span>力训 {frequency.current.strengthDays} 天 · 有氧 {frequency.current.aerobicDays} 天</span></div><div><span>周均</span><p><strong>{frequency.average?.toFixed(1) ?? '—'}</strong><small>天 / 周</small></p></div></div>
        <div className="frequency-legend"><span><i className="bg-[var(--color-frequency-rest)]" />休息</span><span><i className="bg-[var(--color-frequency-aerobic)]" />仅有氧</span><span><i className="bg-[var(--color-frequency-strength)]" />仅力训</span><span><i className="bg-[var(--color-frequency-mixed)]" />力训 + 有氧</span></div>
        {frequency.weeks.some(week => week.total) ? <div className="trend-chart-box" aria-label="最近六周训练天数堆叠柱状图">
          <ResponsiveContainer width="100%" height={220}><BarChart data={frequencyChartData} margin={{ top: 20, right: 4, left: -30, bottom: 0 }} barCategoryGap="35%">
            <CartesianGrid vertical={false} stroke="var(--color-border)" />
            <XAxis dataKey="label" tick={tickStyle} tickLine={false} axisLine={false} interval={0} />
            <YAxis interval={0} domain={[0, 7]} ticks={[0, 1, 2, 3, 4, 5, 6, 7]} tick={tickStyle} axisLine={false} tickLine={false} unit="天" />
            <Tooltip contentStyle={tooltipStyle} cursor={{ fill: 'var(--color-surface-2)' }} formatter={(value, name) => [`${value} 天`, name]} labelFormatter={(_, payload) => { const week = payload?.[0]?.payload as FrequencyWeek | undefined; return week ? `${week.from} 至 ${week.to}${week.current ? '（截至今天）' : ''}` : '' }} />
            <Bar dataKey="restDays" name="休息" stackId="days" fill="var(--color-frequency-rest)" stroke="var(--color-surface-1)" strokeWidth={2} maxBarSize={32} isAnimationActive={false}><LabelList dataKey="restLabel" position="top" fill="var(--color-secondary)" fontSize={11} /></Bar>
            <Bar dataKey="aerobicOnly" name="仅有氧" stackId="days" fill="var(--color-frequency-aerobic)" stroke="var(--color-surface-1)" strokeWidth={2} maxBarSize={32} isAnimationActive={false}><LabelList dataKey="aerobicLabel" position="top" fill="var(--color-secondary)" fontSize={11} /></Bar>
            <Bar dataKey="strengthOnly" name="仅力量" stackId="days" fill="var(--color-frequency-strength)" stroke="var(--color-surface-1)" strokeWidth={2} maxBarSize={32} isAnimationActive={false}><LabelList dataKey="strengthLabel" position="top" fill="var(--color-secondary)" fontSize={11} /></Bar>
            <Bar dataKey="both" name="力量 + 有氧" stackId="days" fill="var(--color-frequency-mixed)" stroke="var(--color-surface-1)" strokeWidth={2} maxBarSize={32} isAnimationActive={false}><LabelList dataKey="bothLabel" position="top" fill="var(--color-secondary)" fontSize={11} /></Bar>
          </BarChart></ResponsiveContainer>
        </div> : <p className="trend-empty-line">暂无训练记录。先从今日开始一次训练。</p>}
        <details className="trend-subdetails"><summary>每周明细</summary><table><caption className="sr-only">最近六周训练明细</caption><thead><tr><th>周</th><th>力量</th><th>有氧</th><th>休息</th><th>训练</th></tr></thead><tbody>{frequency.weeks.map(week => <tr key={week.from}><td>{week.label}{week.current ? '（本周）' : ''}</td><td>{week.strengthDays} 天</td><td>{week.aerobicDays} 天</td><td>{week.restDays} 天</td><td>{week.total} 天</td></tr>)}</tbody></table></details>
      </section>

      <section className="trend-card" id="weight" aria-labelledby="weight-title">
        <div className="section-head"><div><h2 id="weight-title">体重</h2><p>每日记录，不是训练评分</p></div><span className="trend-tag">{weightData.length} 条</span></div>
        {weightData.length ? <>
          <div className="trend-chart-box"><ResponsiveContainer width="100%" height={210}><LineChart data={weightData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--color-border)" />
            <XAxis dataKey="ts" type="number" domain={weightDomain} ticks={weightTicks} tickFormatter={weightDateLabel} tick={tickStyle} tickLine={false} axisLine={false} />
            <YAxis domain={['dataMin - 1', 'dataMax + 1']} tick={tickStyle} width={40} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={tooltipStyle} labelFormatter={(ts) => weightDateLabel(Number(ts))} formatter={(value) => [`${value} kg`, '体重']} />
            <Line type="monotone" dataKey="weight" stroke="var(--color-accent-light)" strokeWidth={2} dot={{ r: 2 }} activeDot={{ r: 4 }} isAnimationActive={false} />
          </LineChart></ResponsiveContainer></div>
          <div className="weight-summary"><span>首次 {firstWeight?.weight} kg</span><span>最近 {lastWeight?.weight} kg</span>{firstWeight && lastWeight && <span className={lastWeight.weight - firstWeight.weight >= 0 ? 'is-up' : 'is-down'}>变化 {lastWeight.weight - firstWeight.weight >= 0 ? '+' : ''}{(lastWeight.weight - firstWeight.weight).toFixed(1)} kg</span>}</div>
        </> : <p className="trend-empty-line">这个范围还没有体重记录。</p>}
        <p className="trend-caption">体重曲线沿用既有滚动范围口径；主图按自然周/自然月计数。</p>
        <WeightSheet showRow={false} requestOpen={weightOpen} />
      </section>

      <details className="trend-card trend-more" open>
        <summary>更多分析</summary>
        <section><h3>训练容量</h3><p className="trend-caption">总容量 {Math.round(volumeData.total).toLocaleString()} kg · 仅已完成正式组</p>{volumeData.total > 0 ? <div className="trend-chart-box"><ResponsiveContainer width="100%" height={190}><BarChart data={volumeData.data}><CartesianGrid vertical={false} stroke="var(--color-border)" /><XAxis dataKey="day" tick={tickStyle} tickLine={false} axisLine={false} /><YAxis tick={tickStyle} width={42} axisLine={false} tickLine={false} /><Tooltip contentStyle={tooltipStyle} formatter={(value) => [`${Math.round(Number(value)).toLocaleString()} kg`, '容量']} /><Bar dataKey="volume" name="容量" fill="var(--color-accent-light)" isAnimationActive={false} radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div> : <p className="trend-empty-line">该范围没有力量容量。</p>}</section>
        <section><h3>部位分布</h3>{bodyPartData.length ? <div className="trend-chart-box"><ResponsiveContainer width="100%" height={200}><BarChart data={bodyPartData}><XAxis dataKey="name" tick={tickStyle} tickLine={false} axisLine={false} /><YAxis allowDecimals={false} tick={tickStyle} width={30} axisLine={false} tickLine={false} /><Tooltip contentStyle={tooltipStyle} /><Bar dataKey="count" name="次数" isAnimationActive={false} radius={[4, 4, 0, 0]}>{bodyPartData.map(item => <Cell key={item.name} fill={item.fill} />)}</Bar></BarChart></ResponsiveContainer></div> : <p className="trend-empty-line">该范围没有力量动作记录。</p>}</section>
        <section><h3>有氧汇总</h3><p className="trend-caption">{aerobicStats.total} 次 · {Math.round(aerobicStats.totalDuration / 60)} 分钟 · {aerobicStats.totalDistance.toFixed(1)} km</p><div className="trend-pills">{Object.entries(aerobicStats.byType).map(([name, count]) => <span key={name}>{name} {count} 次</span>)}</div></section>
      </details>
    </>}

    <ThumbDock
      label={workspace.user ? '记录体重' : '登录后记录'}
      onClick={() => { if (!workspace.user) navigate('/settings'); else setWeightOpen(value => value + 1) }}
      disabled={workspace.loading}
    />
  </div>
}
