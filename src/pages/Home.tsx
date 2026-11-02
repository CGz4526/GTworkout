import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useWorkspace } from '../data/useWorkspace'
import { startTraining } from '../data/startTraining'
import { AEROBIC_TYPES } from '../lib/aerobic'
import { weekTraining } from '../lib/week'
import { Dumbbell, Activity, Coffee, ChevronRight } from '../components/AppIcon'
import PageHead from '../components/PageHead'
import MetricLead from '../components/MetricLead'
import WeekStrip from '../components/WeekStrip'
import StatusMark, { type StatusState } from '../components/StatusMark'
import ThumbDock from '../components/ThumbDock'
import WeightSheet from '../components/WeightSheet'
import SheetFrame from '../components/SheetFrame'

const formatDuration = (seconds: number) => {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  if (hours > 0) return `${hours} 小时${minutes > 0 ? ` ${minutes} 分` : ''}`
  return `${minutes} 分钟`
}

const formatClock = (seconds: number) => {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = seconds % 60
  return hours > 0
    ? `${hours}:${minutes.toString().padStart(2, '0')}:${rest.toString().padStart(2, '0')}`
    : `${minutes}:${rest.toString().padStart(2, '0')}`
}

export default function Home() {
  const navigate = useNavigate()
  const workspace = useWorkspace()
  const personal = workspace.templates.filter(template => !template.id.startsWith('quick-preset-'))
  const active = workspace.sessions.find(session => !session.finished)
  const activeId = active?.id
  const week = weekTraining(workspace.sessions)
  const [choosing, setChoosing] = useState(false)
  const [aerobicPick, setAerobicPick] = useState<string | null>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const starting = useRef(false)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!activeId) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [activeId])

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
    const account = workspace.account
    if (!account) {
      navigate('/settings')
      return
    }
    const id = await startTraining(account, name, [], rest ? 'REST' : 'AEROBIC')
    setChoosing(false)
    navigate(rest ? `/session-detail/${id}` : `/session/${id}`)
  })
  // 有氧常常是练完再记：直接带着项目名进补录页，时长/距离当场填，不足 1 分钟也能存。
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
  const dateLabel = `${today.getMonth() + 1}月${today.getDate()}日 周${'日一二三四五六'[today.getDay()]}`
  const primaryLabel = active ? '继续训练' : workspace.loading ? '读取中…' : workspace.account ? '开始训练' : '登录后开始'
  const weekSub = workspace.loading
    ? '正在读取本周记录'
    : week.count > 0
      ? `${week.count} 次 · ${formatDuration(week.duration)}`
      : '本周还没有训练'

  return <div className="cockpit-page">
    <PageHead
      title="今日"
      subtitle={dateLabel}
      status={<StatusMark state={syncState} label={syncLabel} />}
    />
    {workspace.message && <p className="state-line" role="status">{workspace.message}</p>}

    <section className="today-hero" aria-label="本周训练">
      <MetricLead value={week.trainedDays} unit="天" label="本周训练" sub={weekSub} loading={workspace.loading} />
      <WeekStrip days={week.days} />
    </section>

    <section className="today-live" aria-label="进行中训练">
      {active
        ? <button type="button" className="live-row" onClick={() => navigate(`/session/${active.id}`)}>
          <span className="live-kicker">进行中</span>
          <strong>{active.templateName?.trim() || '自由训练'}</strong>
          <span className="live-meta">
            {formatClock(elapsed)} · {activeDone}/{activeTotal} 组
            <ChevronRight size={14} aria-hidden="true" />
          </span>
        </button>
        : <div className="live-empty">
          <span>今天还没有开始训练</span>
          <Link to="/pre-workout">自由训练 →</Link>
        </div>}
    </section>

    <WeightSheet />

    <section className="today-section" aria-label="我的模板">
      <div className="section-head">
        <h2>我的模板</h2>
        <Link to="/templates">全部模板</Link>
      </div>
      <div className="template-rail">
        {personal.map(template => <button
          key={template.id}
          type="button"
          className="template-card"
          onClick={() => navigate(`/template/${template.id}`)}
        >
          <strong>{template.name}</strong>
          <span>{template.items.length} 个动作 · {template.items.reduce((sum, item) => sum + (item.defaultSets || 0), 0)} 组</span>
          <span className="template-card-open">预览 →</span>
        </button>)}
        {workspace.loading && <div className="template-card is-empty">读取模板…</div>}
        {!workspace.loading && !personal.length && <Link className="template-card is-empty" to="/templates">
          <span>还没有模板</span>
          <strong>建立第一份计划 →</strong>
        </Link>}
      </div>
    </section>

    <section className="today-section" aria-label="有氧训练">
      <div className="section-head">
        <h2>有氧</h2>
        <span className="section-hint">练完再记也可以</span>
      </div>
      <div className="aerobic-rail">
        {AEROBIC_TYPES.map(name => <button
          key={name}
          type="button"
          className="aerobic-card"
          onClick={() => setAerobicPick(name)}
        >
          <span className="aerobic-card-icon"><Activity size={18} aria-hidden="true" /></span>
          <strong>{name}</strong>
          <small>记录 / 计时</small>
        </button>)}
      </div>
    </section>

    {error && !choosing && !aerobicPick && <p role="alert" className="state-line is-error">{error}</p>}

    <ThumbDock
      label={primaryLabel}
      onClick={active ? () => navigate(`/session/${active.id}`) : openStart}
      disabled={workspace.loading && !active}
      loading={busy}
      ariaLabel={active ? `继续训练 ${active.templateName?.trim() || '自由训练'}` : primaryLabel}
      secondary={<button type="button" className="thumb-secondary" aria-haspopup="dialog" onClick={() => setMoreOpen(true)}>更多</button>}
    />

    <SheetFrame
      open={choosing}
      title="开始训练"
      onClose={() => { if (!busy) setChoosing(false) }}
      footer={<button type="button" className="ui-primary w-full" data-motion-autofocus disabled={busy} onClick={() => void startFree()}>
        <Dumbbell size={18} />{busy ? '处理中…' : '自由力量训练'}
      </button>}
    >
      <p className="text-sm text-secondary">选择一种开始方式。自由力量训练会先进入动作准备页。</p>
      <div>
        <p className="mb-2 text-xs font-semibold text-secondary">有氧训练</p>
        <div className="grid grid-cols-2 gap-2">
          {AEROBIC_TYPES.map(name => <button key={name} type="button" className="ui-secondary" disabled={busy} onClick={() => void startOther(name)}>
            <Activity size={16} />{name}
          </button>)}
        </div>
      </div>
      <button type="button" className="flex min-h-12 items-center gap-2 text-sm text-secondary" disabled={busy} onClick={() => void startOther('休息日', true)}>
        <Coffee size={16} />记录休息日
      </button>
      {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
    </SheetFrame>

    <SheetFrame
      open={!!aerobicPick}
      title={aerobicPick ? `${aerobicPick} · 有氧` : '有氧'}
      onClose={() => { if (!busy) setAerobicPick(null) }}
      footer={aerobicPick ? <div className="sheet-actions">
        <button type="button" className="ui-secondary" disabled={busy} onClick={() => void startOther(aerobicPick)}>现在开始计时</button>
        <button type="button" className="ui-primary" data-motion-autofocus disabled={busy} onClick={() => recordAerobic(aerobicPick)}>记录这次有氧</button>
      </div> : undefined}
    >
      <p className="text-sm text-secondary">做完再记也行：填时长和距离即可，不足 1 分钟也会保存，之后还能在历史记录里修改。</p>
    </SheetFrame>

    <SheetFrame open={moreOpen} title="更多入口" onClose={() => setMoreOpen(false)}>
      <div className="more-links">
        {([
          ['自由训练', '/pre-workout'],
          ['补录训练', '/add-session'],
          ['动作库', '/exercises'],
          ['管理模板', '/templates'],
        ] as const).map(([label, path]) => <button
          key={path}
          type="button"
          className="more-link"
          onClick={() => { setMoreOpen(false); navigate(path) }}
        >
          <span>{label}</span><ChevronRight size={16} aria-hidden="true" />
        </button>)}
      </div>
    </SheetFrame>
  </div>
}
