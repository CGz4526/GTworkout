import { restPushOwnsAlert } from '../api/restPush'
import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAccount } from '../data/accountContext'
import { accountDatabase, updateAccountRest } from '../data/accountTraining'
import { alertRestDone } from '../lib/feedback'

/**
 * 离开训练页后的本机休息提示。做成紧凑条，不覆盖页面主操作；
 * 判断仍以账号缓存里的设备本地 restEndTime 为准。
 */
export default function OngoingRest() {
  const { user } = useAccount(), account = user?.id
  const location = useLocation(), navigate = useNavigate()
  const onWorkout = location.pathname.startsWith('/session/') || location.pathname.startsWith('/account-session/')
  const data = useLiveQuery(async () => {
    if (!account) return undefined
    const database = accountDatabase(account), device = (await database.meta.get('deviceId'))?.value
    if (!device) return undefined
    const rows = await database.sessions.toArray()
    return rows.find(row => !row.session.finished && !row.cancelled && row.state !== 'CONFLICT' && row.editorDeviceId === device && !!row.session.restEndTime)
  }, [account])
  const [now, setNow] = useState(() => Date.now())
  const [error, setError] = useState('')
  const alerted = useRef<number | null>(null)
  const end = data?.session.restEndTime
  const visible = !onWorkout && !!account && !!data && !!end && end > now

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => {
    document.documentElement.classList.toggle('has-rest', visible)
    return () => document.documentElement.classList.remove('has-rest')
  }, [visible])
  useEffect(() => {
    if (onWorkout || !account || !data || !end || now < end || alerted.current === end) return
    alerted.current = end
    void restPushOwnsAlert(account, data.id, end).then(remote => alertRestDone({ systemNotification: !remote })).catch(() => alertRestDone())
    void updateAccountRest(account, data.id, undefined, false).catch(() => {})
  }, [onWorkout, account, data, end, now])
  if (!visible || !account || !data || !end) return null

  const remaining = Math.max(0, Math.ceil((end - now) / 1000))
  async function skip() {
    if (!account || !data) return
    setError('')
    try { await updateAccountRest(account, data.id, undefined) }
    catch (failure) { setError(failure instanceof Error ? failure.message : '休息调整未保存，请返回训练重试') }
  }
  return <aside aria-label="组间休息" className="rest-dock">
    <div className="rest-dock-main">
      <span>休息</span>
      <b role="timer" aria-label="剩余休息时间">{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</b>
    </div>
    <div className="rest-dock-actions">
      <button type="button" onClick={() => navigate(`/session/${data.id}`)}>返回训练</button>
      <button type="button" className="is-accent" onClick={() => void skip()}>跳过</button>
    </div>
    {error && <p role="alert" className="rest-dock-error">{error}</p>}
  </aside>
}
