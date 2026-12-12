import { cloudSessionTicket, isCloudSessionCurrent } from '../api/cloudSession'
import { useEffect, useState } from 'react'
import { useAccount } from '../data/accountContext'
import { disableRestPush, enableRestPush, pushSupported, requiresHomeScreen, restPushStatus, testRestPush } from '../api/restPush'

export default function RestPushControls() {
  const { user } = useAccount()
  const [enabled, setEnabled] = useState(false)
  const [configured, setConfigured] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    let current = true
    if (user) {
      void restPushStatus(user.id)
        .then(status => { if (current) { setEnabled(status.enabled); setConfigured(status.configured) } })
        .catch(() => {})
    }
    return () => { current = false }
  }, [user])

  if (!user) return null
  const supported = pushSupported()
  const install = requiresHomeScreen()
  if (!supported || install || !configured) return null

  async function run(action: 'enable' | 'disable' | 'test') {
    if (!user) return
    const ticket = cloudSessionTicket()
    setBusy(true); setMessage('')
    try {
      if (action === 'enable') {
        await enableRestPush(user.id)
        if (!isCloudSessionCurrent(ticket)) return
        setEnabled(true); setMessage('已开启')
      } else if (action === 'disable') {
        await disableRestPush(user.id)
        if (!isCloudSessionCurrent(ticket)) return
        setEnabled(false); setMessage('已关闭')
      } else {
        await testRestPush(user.id)
        if (!isCloudSessionCurrent(ticket)) return
        setMessage('测试提醒已发送')
      }
    } catch (error) {
      if (!isCloudSessionCurrent(ticket)) return
      setMessage(error instanceof Error ? error.message : '操作失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="px-4 py-3.5 space-y-2">
      <div className="flex items-center justify-between gap-3">
        <div>
          <strong className="block text-sm font-medium text-primary">后台推送提醒</strong>
          <small className="block text-xs text-muted">{enabled ? '休息结束与动态更新时锁屏推送' : '未开启'}</small>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {enabled && (
            <button
              type="button"
              className="h-8 px-3 inline-flex items-center justify-center rounded-lg bg-surface-2 border border-border text-xs font-medium text-primary"
              disabled={busy}
              onClick={() => void run('test')}
            >
              测试
            </button>
          )}
          <button
            type="button"
            className={`h-8 px-3 inline-flex items-center justify-center rounded-lg text-xs font-medium border transition ${
              enabled ? 'bg-accent-soft border-accent/40 text-accent-light' : 'bg-surface-2 border-border text-primary'
            }`}
            disabled={busy}
            onClick={() => void run(enabled ? 'disable' : 'enable')}
          >
            {busy ? '…' : enabled ? '已开启' : '开启'}
          </button>
        </div>
      </div>
      {message && <p role="status" className="text-xs text-muted">{message}</p>}
    </div>
  )
}
