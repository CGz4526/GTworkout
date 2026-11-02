import { cloudSessionTicket, isCloudSessionCurrent } from '../api/cloudSession'
import { useEffect, useState } from 'react'
import { useAccount } from '../data/accountContext'
import { disableRestPush, enableRestPush, pushSupported, requiresHomeScreen, restPushStatus, testRestPush } from '../api/restPush'

export default function RestPushControls() {
  const { user } = useAccount()
  const [enabled, setEnabled] = useState(false), [configured, setConfigured] = useState(false), [busy, setBusy] = useState(false), [message, setMessage] = useState('')
  useEffect(() => { let current = true; if (user) void restPushStatus(user.id).then(status => { if (current) { setEnabled(status.enabled); setConfigured(status.configured) } }).catch(() => { if (current) setMessage('后台提醒状态读取失败，请检查网络') }); return () => { current = false } }, [user])
  if (!user) return null
  async function run(action: 'enable' | 'disable' | 'test') {
    if (!user) return
    const ticket = cloudSessionTicket()
    setBusy(true); setMessage('')
    try {
      if (action === 'enable') { await enableRestPush(user.id); if (!isCloudSessionCurrent(ticket)) return; setEnabled(true); setMessage('已开启本设备后台提醒') }
      else if (action === 'disable') { await disableRestPush(user.id); if (!isCloudSessionCurrent(ticket)) return; setEnabled(false); setMessage('已关闭') }
      else { await testRestPush(user.id); if (!isCloudSessionCurrent(ticket)) return; setMessage('推送服务已接收，请检查系统通知；收到通知才代表设备送达') }
    } catch (error) { if (!isCloudSessionCurrent(ticket)) return; setMessage(error instanceof Error ? error.message : '操作失败，请重试') }
    finally { setBusy(false) }
  }
  const supported = pushSupported(), install = requiresHomeScreen()
  return <section className="settings-push" aria-label="后台休息提醒">
    <div className="section-head"><h2>后台休息提醒</h2><span className={enabled ? 'settings-dot is-on' : 'settings-dot'}>{enabled ? '已开启' : '未开启'}</span></div>
    <p>锁屏或切换应用后，由服务器推送。本设备生效，需要联网。</p>
    {!supported || install ? <p className="settings-note">iPhone 请先用 Safari 添加到主屏幕，再从桌面图标打开；需要 iOS 16.4 及以上。</p> : !configured ? <p className="settings-note">服务器尚未配置后台提醒。</p> : <div className="settings-actions">
      <button type="button" className="ui-secondary" disabled={busy} onClick={() => void run(enabled ? 'disable' : 'enable')}>{busy ? '处理中…' : enabled ? '关闭后台提醒' : '开启后台提醒'}</button>
      {enabled && <button type="button" className="ui-secondary" disabled={busy} onClick={() => void run('test')}>发送测试提醒</button>}
    </div>}
    {message && <p role="status" className="settings-note">{message}</p>}
  </section>
}
