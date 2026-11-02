import { MotionInline } from './MotionLayer'
import ConfirmDialog from './ConfirmDialog'
import { FormField } from './FormControls'
import { useState } from 'react'
import { useWorkspace } from '../data/useWorkspace'
import { Link } from 'react-router-dom'
import { Scale } from './AppIcon'
import { localNoonOf, toLocalDateKey } from '../lib/date'
import { saveResource, archiveAccountWeight } from '../data/accountResources'

export default function DailyWeight() {
  const today = toLocalDateKey(new Date())
  const workspace = useWorkspace(), weights = workspace.weights
  const todayWeight = weights?.find(w => w.date === today)
  const [editing, setEditing] = useState(false)
  const [date, setDate] = useState(today)
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  // 放弃未保存的修改 / 删除已有记录，两种确认共用同一个弹层
  const [confirm, setConfirm] = useState<'discard' | 'delete' | null>(null)
  const existing = weights?.find(w => w.date === date)

  const open = () => {
    setDate(today)
    setValue(todayWeight ? String(todayWeight.weight) : '')
    setError('')
    setEditing(true)
  }
  const changeDate = (key: string) => {
    setDate(key)
    const saved = weights?.find(w => w.date === key)
    setValue(saved ? String(saved.weight) : '')
  }
  const close = () => {
    const original = weights?.find(w => w.date === date)
    // 改过内容就先用应用内确认框问一句，不再弹原生 confirm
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
  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    const kg = Number(value)
    if (!date || date > today || toLocalDateKey(localNoonOf(date)) !== date || !value.trim() || !Number.isFinite(kg) || kg <= 0 || kg > 500) {
      setError('请选择有效日期，并填写大于0、不超过500的体重。')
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

  return (
    <section className="ui-panel" aria-label="每日体重">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm text-secondary"><Scale size={17} />今日体重</h2>
          <p className="daily-weight-value mt-2 font-semibold tabular-nums">
            {todayWeight ? <>{todayWeight.weight}<span className="ml-1 text-sm font-normal text-secondary">kg</span></> : <span className="text-base font-normal text-secondary">今天还没记录</span>}
          </p>
          {!todayWeight && weights?.[0] && <p className="mt-1 text-xs text-secondary">上次 {weights[0].date} · {weights[0].weight} kg</p>}
        </div>
        {!editing && <button className="ui-secondary" onClick={open} disabled={!workspace.account || workspace.loading} title={!workspace.account ? '登录账号后才能记录体重' : undefined}>{todayWeight ? '修改体重' : '记体重'}</button>}
      </div>
      <MotionInline open={editing}>      {editing && <form onSubmit={save} className="compact-editor daily-weight-editor mt-4 space-y-2">
        <FormField label="记录日期">
          <input aria-label="体重日期" type="date" value={date} max={today} onInput={e => changeDate(e.currentTarget.value)} onChange={e => changeDate(e.target.value)} disabled={busy} className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-surface-2 px-3 text-primary" />
        </FormField>
        <FormField label="体重 / kg">
          <input autoFocus aria-label="体重公斤" type="number" inputMode="decimal" min="0.1" max="500" step="any" value={value} onChange={e => setValue(e.target.value)} disabled={busy} className="min-h-12 w-full min-w-0 rounded-lg border border-border bg-surface-2 px-3 tabular-nums" placeholder="输入体重" />
        </FormField>
        {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
        <div className="flex gap-2"><button type="submit" className="ui-primary" disabled={busy}>{busy ? '保存中…' : '保存体重'}</button><button type="button" className="ui-secondary" onClick={close} disabled={busy}>取消</button></div>
        {existing && <div className="text-center"><button type="button" className="min-h-11 px-3 text-xs text-red-500 disabled:opacity-40" disabled={busy} onClick={() => setConfirm('delete')}>删除 {existing.date} 的记录</button></div>}
      </form>}</MotionInline>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-secondary">
        {/* 按钮为什么点不动，要在页面上说清楚，而不是只给一个灰掉的按钮 */}
        <span role="status">{message || (!workspace.account ? '登录账号后才能记录体重' : '不训练的日子也可以记录')}</span>
        <Link to="/stats#weight" className="inline-flex min-h-11 items-center text-accent-light">查看体重趋势 →</Link>
      </div>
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
  )
}
