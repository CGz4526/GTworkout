import { useRef, useState } from 'react'
import { Calendar, Plus } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { db } from '../db'
import { archiveAccountSession } from '../data/accountArchive'
import { resumeAccountSession } from '../data/accountTraining'
import { useWorkspace } from '../data/useWorkspace'
import { localDateKeyOf, localNoonOf, toLocalDateKey } from '../lib/date'
import { isRestSession, weekTraining } from '../lib/week'
import { sessionKind } from '../lib/trendBitmap'
import SwipeRecord from '../components/SwipeRecord'
import HistoryCard from '../components/HistoryCard'
import SheetFrame from '../components/SheetFrame'
import { FormField } from '../components/FormControls'

const formatDuration = (seconds: number) => {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  if (hours > 0) return `${hours}小时${minutes > 0 ? ` ${minutes}分` : ''}`
  return `${minutes || Math.round(seconds / 60)}分`
}

const dayHeading = (key: string) => {
  if (!key || key === 'unknown') return '日期未知'
  const date = localNoonOf(key)
  return `${date.getMonth() + 1}月${date.getDate()}日 · ${date.toLocaleDateString('zh-CN', { weekday: 'short' })}`
}

async function resumeLocalSession(id: string): Promise<'busy' | 'missing' | 'ok'> {
  const existing = await db.sessions.filter(session => !session.finished).first()
  if (existing) return 'busy'
  const session = await db.sessions.get(id)
  if (!session) return 'missing'
  await db.sessions.update(id, { finished: false, startTime: Date.now() - session.duration * 1000 })
  return 'ok'
}

export default function History() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const workspace = useWorkspace()
  const [menuId, setMenuId] = useState<string | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [actionError, setActionError] = useState('')
  const [filterOpen, setFilterOpen] = useState(false)
  const [fromDraft, setFromDraft] = useState('')
  const [toDraft, setToDraft] = useState('')
  const [filterError, setFilterError] = useState('')
  const [weekOffset, setWeekOffset] = useState(0)
  const actionLock = useRef(false)

  const from = params.get('from') ?? ''
  const to = params.get('to') ?? ''
  const kind = params.get('kind') ?? ''
  const hasFilters = Boolean(from || to || kind)
  const sessions = workspace.sessions.filter(session => session.finished)
  const week = weekTraining(sessions, new Date(), weekOffset)
  const today = toLocalDateKey(new Date())

  const setParam = (key: string, value: string) => {
    setParams(current => {
      const next = new URLSearchParams(current)
      if (value) next.set(key, value); else next.delete(key)
      return next
    }, { replace: true })
  }

  const openFilter = () => {
    setFromDraft(from); setToDraft(to); setFilterError(''); setFilterOpen(true)
  }

  const applyFilter = () => {
    if (fromDraft && toDraft && fromDraft > toDraft) { setFilterError('开始日期不能晚于结束日期'); return }
    setParams(current => {
      const next = new URLSearchParams(current)
      for (const [key, value] of [['from', fromDraft], ['to', toDraft]] as const) {
        if (value) next.set(key, value); else next.delete(key)
      }
      return next
    }, { replace: true })
    setFilterOpen(false)
  }

  const weightOf = (session: (typeof sessions)[number]): number | undefined => {
    const key = localDateKeyOf(session.date)
    return workspace.weights.find(item => item.date === key)?.weight ?? session.weight
  }

  const grouped = new Map<string, typeof sessions>()
  for (const session of sessions) {
    const key = localDateKeyOf(session.date) || 'unknown'
    if (from && (key === 'unknown' || key < from)) continue
    if (to && (key === 'unknown' || key > to)) continue
    if (kind === 'strength' && sessionKind(session) !== 'strength') continue
    if (kind === 'aerobic' && sessionKind(session) !== 'aerobic') continue
    if (kind === 'rest' && sessionKind(session) !== 'rest') continue
    if (!grouped.has(key)) grouped.set(key, [])
    grouped.get(key)!.push(session)
  }
  const order = { strength: 0, aerobic: 1, rest: 2 }
  for (const items of grouped.values()) items.sort((a, b) => order[sessionKind(a)] - order[sessionKind(b)])
  const groups = [...grouped.entries()].sort((a, b) => a[0] === 'unknown' ? 1 : b[0] === 'unknown' ? -1 : b[0].localeCompare(a[0]))
  const resultCount = [...grouped.values()].reduce((sum, items) => sum + items.length, 0)
  const menuSession = menuId ? sessions.find(session => session.id === menuId) : undefined

  const requestDelete = (id: string) => { setMenuId(null); setDeleteError(''); setDeleteId(id) }
  const confirmDelete = async () => {
    if (!deleteId || deleting) return
    setDeleting(true); setDeleteError('')
    try {
      if (workspace.account) await archiveAccountSession(workspace.account, deleteId)
      else await db.sessions.delete(deleteId)
      setDeleteId(null)
    } catch (error) { setDeleteError(error instanceof Error ? error.message : '删除失败，请稍后重试') }
    finally { setDeleting(false) }
  }

  const continueSession = async (id: string) => {
    if (actionLock.current) return
    actionLock.current = true
    setActionError(''); setMenuId(null)
    try {
      if (workspace.account) {
        const nextId = await resumeAccountSession(workspace.account, id)
        navigate(`/session/${nextId}`)
        return
      }
      const result = await resumeLocalSession(id)
      if (result === 'busy') setActionError('已有进行中的训练，请先在首页结束当前训练')
      else if (result === 'ok') navigate(`/session/${id}`)
      else setActionError('未找到这条训练')
    } catch (error) { setActionError(error instanceof Error ? error.message : '无法继续这条训练') }
    finally { actionLock.current = false }
  }

  return (
    <div className="px-4 pt-5 space-y-3.5">
      {/* Header */}
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-primary">历史</h1>
          <p className="text-xs text-muted tabular-nums mt-0.5">
            {week.label} {week.trainedDays} 天 · {week.count} 次 · {formatDuration(week.duration)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {workspace.user && (
            <button type="button" onClick={openFilter} className="h-8 px-3 rounded-full bg-surface-1 border border-border text-xs text-primary">
              筛选{hasFilters ? ' ·' : ''}
            </button>
          )}
          <button
            type="button"
            onClick={() => { if (!workspace.user) navigate('/settings'); else navigate('/add-session') }}
            disabled={workspace.loading}
            className="h-8 px-3 rounded-full bg-action text-on-action text-xs font-semibold inline-flex items-center gap-1"
          >
            <Plus size={13} /> 补录
          </button>
        </div>
      </header>

      {/* Week Switcher Strip */}
      <div className="flex items-center justify-between text-xs px-1">
        <button type="button" className="text-muted hover:text-primary" onClick={() => setWeekOffset(v => v + 1)}>← 上周</button>
        <button type="button" className="text-secondary font-medium" onClick={() => setWeekOffset(0)}>
          {week.current ? '本周' : week.label}
        </button>
        <button type="button" className="text-muted hover:text-primary disabled:opacity-30" disabled={week.current} onClick={() => setWeekOffset(v => Math.max(0, v - 1))}>下周 →</button>
      </div>

      {/* Type Filter Pills */}
      {workspace.user && (
        <div className="flex gap-1.5 text-xs overflow-x-auto no-scrollbar">
          {[
            { value: 'all', label: '全部' },
            { value: 'strength', label: '力量' },
            { value: 'aerobic', label: '有氧' },
            { value: 'rest', label: '休息' },
          ].map(item => {
            const active = (kind || 'all') === item.value
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => setParam('kind', item.value === 'all' ? '' : item.value)}
                className={`px-3.5 py-1.5 rounded-full border transition shrink-0 ${
                  active
                    ? 'bg-action text-on-action border-transparent font-semibold'
                    : 'bg-surface-1 border-border text-secondary'
                }`}
              >
                {item.label}
              </button>
            )
          })}
        </div>
      )}

      {(from || to) && (
        <div className="flex items-center justify-between text-xs px-3 py-2 rounded-xl bg-surface-1 border border-border">
          <span className="text-secondary">{from ? dayHeading(from) : '不限'} 至 {to ? dayHeading(to) : '不限'} · {resultCount} 条</span>
          <button type="button" className="text-accent-light" onClick={() => setParams(current => { const next = new URLSearchParams(current); next.delete('from'); next.delete('to'); return next }, { replace: true })}>清除</button>
        </div>
      )}

      {actionError && <p role="alert" className="ui-notice text-red-400 text-xs">{actionError}</p>}

      {!workspace.user ? (
        <section className="spotlight-card p-8 text-center space-y-3">
          <Calendar size={26} className="mx-auto text-muted" />
          <p className="text-sm text-secondary">登录后查看历史记录</p>
          <button type="button" className="ui-secondary text-xs" onClick={() => navigate('/settings')}>登录账号</button>
        </section>
      ) : groups.length === 0 ? (
        <section className="spotlight-card p-8 text-center space-y-3">
          <Calendar size={26} className="mx-auto text-muted" />
          <p className="text-sm text-secondary">{workspace.loading || workspace.syncing ? '正在读取记录…' : hasFilters ? '没有符合条件的训练' : '暂无训练记录'}</p>
          {hasFilters && <button type="button" className="ui-secondary text-xs" onClick={() => setParams({})}>清除筛选</button>}
        </section>
      ) : (
        <div className="space-y-2.5 pb-6">
          {groups.map(([key, items]) => (
            <section key={key} className="space-y-1.5" aria-label={dayHeading(key)}>
              <h2 className="text-xs text-muted px-0.5 pt-1">{dayHeading(key)}</h2>
              <div className="space-y-1.5 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
              {items.map(session => (
                <SwipeRecord
                  key={session.id}
                  label={`${session.templateName?.trim() || '训练记录'}，打开详情`}
                  onContinue={isRestSession(session) ? undefined : () => void continueSession(session.id)}
                  onDelete={() => requestDelete(session.id)}
                >
                  <HistoryCard
                    session={session}
                    weight={weightOf(session)}
                    duration={formatDuration(session.duration)}
                    onOpen={() => navigate(`/session-detail/${session.id}`)}
                    onMenu={() => setMenuId(session.id)}
                  />
                </SwipeRecord>
              ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <SheetFrame open={filterOpen} title="按日期筛选" onClose={() => setFilterOpen(false)} footer={
        <div className="sheet-actions">
          <button type="button" className="ui-secondary" onClick={() => { setFromDraft(''); setToDraft(''); setFilterError('') }}>清空</button>
          <button type="button" className="ui-primary" onClick={applyFilter}>应用筛选</button>
        </div>
      }>
        <div className="space-y-3">
          <FormField label="开始日期"><input aria-label="历史开始日期" type="date" value={fromDraft} max={today} onChange={event => setFromDraft(event.target.value)} className="ui-input mt-1" /></FormField>
          <FormField label="结束日期"><input aria-label="历史结束日期" type="date" value={toDraft} max={today} onChange={event => setToDraft(event.target.value)} className="ui-input mt-1" /></FormField>
          {filterError && <p role="alert" className="text-xs text-red-400">{filterError}</p>}
        </div>
      </SheetFrame>

      <SheetFrame open={!!menuId} title={menuSession?.templateName?.trim() || '记录操作'} onClose={() => setMenuId(null)}>
        <div className="more-links">
          <button type="button" className="more-link" onClick={() => { setMenuId(null); if (menuId) navigate(`/session-detail/${menuId}`) }}><span>查看详情</span><span>›</span></button>
          {menuSession && !isRestSession(menuSession) && <button type="button" className="more-link" onClick={() => menuId && void continueSession(menuId)}><span>继续本次训练</span><span>›</span></button>}
          <button type="button" className="more-link is-danger" onClick={() => menuId && requestDelete(menuId)}><span>删除记录</span><span>›</span></button>
        </div>
      </SheetFrame>

      <SheetFrame open={!!deleteId} title="删除这条记录？" onClose={() => { if (!deleting) { setDeleteId(null); setDeleteError('') } }} footer={
        <div className="sheet-actions">
          <button type="button" className="ui-secondary" disabled={deleting} onClick={() => setDeleteId(null)}>取消</button>
          <button type="button" className="ui-secondary danger" disabled={deleting} onClick={() => void confirmDelete()}>{deleting ? '正在删除…' : '确认删除'}</button>
        </div>
      }>
        <p className="text-sm text-secondary">确认后会从历史与趋势中移除；动作库和模板不受影响。</p>
        {deleteError && <p role="alert" className="text-xs text-red-400 mt-2">{deleteError}</p>}
      </SheetFrame>
    </div>
  )
}
