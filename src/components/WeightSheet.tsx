import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useWorkspace } from '../data/useWorkspace'
import { archiveAccountWeight, saveResource } from '../data/accountResources'
import { localNoonOf, toLocalDateKey } from '../lib/date'
import { Scale } from './AppIcon'
import ConfirmDialog from './ConfirmDialog'
import SheetFrame from './SheetFrame'
import { FormField } from './FormControls'

/**
 * 每日体重：一天一条，日期键必须是本地日期。今天/历史都从 weights 读取，
 * 保存仍走 saveResource，删除走归档；不新增字段或本地表。
 */
export default function WeightSheet({ showRow = true, requestOpen = 0 }: { showRow?: boolean; requestOpen?: number } = {}) {
  const today = toLocalDateKey(new Date())
  const workspace = useWorkspace()
  const weights = workspace.weights ?? []
  const todayWeight = weights.find(item => item.date === today)
  const latest = [...weights].sort((a, b) => b.date.localeCompare(a.date))[0]
  const [editing, setEditing] = useState(false)
  const [date, setDate] = useState(today)
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState<'discard' | 'delete' | null>(null)
  const existing = weights.find(item => item.date === date)

  const open = () => {
    if (!workspace.account || workspace.loading) return
    setDate(today)
    setValue(todayWeight ? String(todayWeight.weight) : '')
    setError('')
    setMessage('')
    setEditing(true)
  }
  const openRef = useRef(open)
  useEffect(() => { openRef.current = open })
  useEffect(() => { if (requestOpen > 0) openRef.current() }, [requestOpen])
  const changeDate = (key: string) => {
    setDate(key)
    const saved = weights.find(item => item.date === key)
    setValue(saved ? String(saved.weight) : '')
    setError('')
  }
  const close = () => {
    const original = weights.find(item => item.date === date)
    if (value !== (original ? String(original.weight) : '')) {
      setConfirm('discard')
      return
    }
    setEditing(false)
  }
  const remove = async () => {
    if (!workspace.account || !existing || busy) return
    setConfirm(null)
    setBusy(true)
    setError('')
    try {
      await archiveAccountWeight(workspace.account, existing.date)
      setEditing(false)
      setMessage(`已删除 ${existing.date} 的体重记录`)
    } catch {
      setError('删除失败，请重试。')
    } finally {
      setBusy(false)
    }
  }
  const save = async () => {
    if (busy) return
    const kg = Number(value)
    if (!date || date > today || toLocalDateKey(localNoonOf(date)) !== date || !value.trim() || !Number.isFinite(kg) || kg <= 0 || kg > 500) {
      setError('请选择有效日期，并填写大于 0、不超过 500 的体重。')
      return
    }
    setBusy(true)
    setError('')
    try {
      if (!workspace.account) throw new Error('请先登录')
      await saveResource(workspace.account, 'WEIGHT', date, { date, weight: kg, updatedAt: Date.now() })
      setEditing(false)
      setMessage('已保存，自动同步')
    } catch {
      setError('保存失败，输入已保留，请重试。')
    } finally {
      setBusy(false)
    }
  }

  return <section className="weight-entry" aria-label="每日体重">
    {showRow && <>
      <button
        type="button"
        className="weight-entry-row"
        onClick={open}
        disabled={!workspace.account || workspace.loading}
        title={!workspace.account ? '登录账号后才能记录体重' : undefined}
      >
        <span className="weight-entry-label"><Scale size={15} />今日体重</span>
        <span className={`weight-entry-value${todayWeight ? '' : ' is-empty'}`}>
          {todayWeight ? <>{todayWeight.weight}<small>kg</small></> : workspace.loading ? '读取中…' : workspace.account ? '今天还没记录' : '登录后可记录'}
        </span>
        {workspace.account && <span className="weight-entry-action">{todayWeight ? '修改' : '记录'}</span>}
      </button>
      {!todayWeight && latest && <p className="weight-entry-note">上次 {latest.date} · {latest.weight} kg</p>}
      {message && <p role="status" className="weight-entry-note">{message}</p>}
    </>}

    <SheetFrame
      open={editing}
      title={existing ? '修改体重' : '记录体重'}
      onClose={() => { if (!busy) close() }}
      footer={<div className="sheet-actions">
        <button type="button" className="ui-primary" disabled={busy} onClick={() => void save()}>{busy ? '保存中…' : '保存体重'}</button>
        <button type="button" className="ui-secondary" disabled={busy} onClick={close}>取消</button>
      </div>}
    >
      <FormField label="记录日期">
        <input
          aria-label="体重日期"
          type="date"
          value={date}
          max={today}
          disabled={busy}
          onChange={event => changeDate(event.target.value)}
          className="ui-input mt-1"
        />
      </FormField>
      <FormField label="体重 / kg">
        <input
          data-motion-autofocus
          aria-label="体重公斤"
          type="number"
          inputMode="decimal"
          min="0.1"
          max="500"
          step="any"
          value={value}
          disabled={busy}
          onChange={event => setValue(event.target.value)}
          className="ui-input mt-1 text-2xl tabular-nums"
          placeholder="输入体重"
        />
      </FormField>
      {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
      <div className="flex items-center justify-between gap-3 text-xs text-secondary">
        <Link to="/stats#weight" className="inline-flex min-h-11 items-center text-accent-light">查看体重趋势 →</Link>
        {existing && <button type="button" className="min-h-11 text-red-500 disabled:opacity-40" disabled={busy} onClick={() => setConfirm('delete')}>删除 {existing.date}</button>}
      </div>
    </SheetFrame>

    <ConfirmDialog
      open={confirm !== null}
      title={confirm === 'delete' ? `删除 ${existing?.date ?? ''} 的体重？` : '放弃这次修改？'}
      description={confirm === 'delete'
        ? '这条体重记录会从今日体重和趋势图里移除，其他日期的记录不受影响。'
        : '输入的体重还没有保存，离开后会恢复成原来的数值。'}
      choices={confirm === 'delete'
        ? [{ label: '删除这条记录', tone: 'danger' as const, onSelect: () => void remove() }]
        : [{ label: '放弃修改', tone: 'danger' as const, onSelect: () => { setConfirm(null); setEditing(false) } }]}
      cancelLabel={confirm === 'delete' ? '取消' : '继续编辑'}
      onCancel={() => setConfirm(null)}
    />
  </section>
}
