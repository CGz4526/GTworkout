import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { currentUser, type CloudUser } from '../api/cloud'
import { cloudSessionTicket, isCloudSessionCurrent, subscribeCloudSession } from '../api/cloudSession'
import { AccountContext } from '../data/accountContext'
import { accountDatabase } from '../data/accountTraining'
import { refreshAccountTraining } from '../sync/trainingSync'
import { syncResources } from '../data/accountResources'
import { ensureAccountDefaults } from '../data/seedAccountDefaults'
import { WorkspaceContext, useWorkspaceSnapshot } from '../data/useWorkspace'

function isActiveWorkoutRoute(): boolean {
  if (typeof window === 'undefined') return false
  const path = window.location.pathname
  return path.includes('/session/') || path.includes('/account-session/')
}

export default function AccountProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CloudUser | null>(null)
  const [checking, setChecking] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [message, setMessage] = useState('')
  const [readyAccount, setReadyAccount] = useState('')
  const workspace = useWorkspaceSnapshot(user?.id, !!user && readyAccount === user.id)
  const generation = useRef(0)
  const refresh = useCallback(() => {
    const ticket = cloudSessionTicket(), epoch = ++generation.current
    return currentUser({ allowAnonymous: true }).then(async identity => {
      if (!isCloudSessionCurrent(ticket) || epoch !== generation.current) return
      setUser(identity); setChecking(false)
      if (!identity) { setMessage(''); return }
      localStorage.setItem('workout-account-training-id', identity.id)
      await accountDatabase(identity.id).meta.put({ key: 'enabled', value: 'true' })
      if (!isCloudSessionCurrent(ticket) || epoch !== generation.current) return
      setSyncing(true)
      await refreshAccountTraining(identity.id)
      if (isCloudSessionCurrent(ticket) && epoch === generation.current) await syncResources(identity.id)
      if (isCloudSessionCurrent(ticket) && epoch === generation.current) await ensureAccountDefaults(identity.id)
      if (isCloudSessionCurrent(ticket) && epoch === generation.current) { setMessage(''); setReadyAccount(identity.id) }
    }).catch(async () => {
      if (!isCloudSessionCurrent(ticket) || epoch !== generation.current) return
      setMessage('暂未连接，已保存的记录仍保留')
      const cached = localStorage.getItem('workout-account-training-id')
      if (cached && (await accountDatabase(cached).meta.get('enabled'))?.value === 'true') {
        if (isCloudSessionCurrent(ticket) && epoch === generation.current) { setUser(previous => previous?.id === cached ? previous : { id: cached, username: '已登录账号' }); setReadyAccount(cached) }
      }
    }).finally(() => {
      if (epoch === generation.current) { setChecking(false); setSyncing(false) }
    })
  }, [])
  useEffect(() => {
    void refresh()
    const invalidate = () => { generation.current++ }
    const unsubscribe = subscribeCloudSession(reason => {
      generation.current++
      if (reason === 'AUTHENTICATION_REQUIRED') {
        if (isActiveWorkoutRoute()) {
          setMessage('登录已过期，本地训练仍可继续；结束后请到“我的”重新登录同步')
          return
        }
        setUser(null); setReadyAccount(''); setChecking(false); setSyncing(false); setMessage('登录已过期，请到“我的”重新登录'); return
      }
      setUser(null); setChecking(true); setSyncing(false); setReadyAccount('')
      if (reason === 'SIGNED_OUT') localStorage.removeItem('workout-account-training-id')
      void refresh()
    })
    const run = () => { if (document.visibilityState !== 'hidden' && !isActiveWorkoutRoute()) void refresh() }
    const timer = window.setInterval(run, 20000)
    window.addEventListener('focus', run); window.addEventListener('online', run)
    document.addEventListener('visibilitychange', run)
    return () => { invalidate(); unsubscribe(); window.clearInterval(timer); window.removeEventListener('focus', run); window.removeEventListener('online', run); document.removeEventListener('visibilitychange', run) }
  }, [refresh])
  useEffect(() => {
    if (!user) return
    const timer = window.setInterval(() => { if (document.visibilityState !== 'hidden' && !isActiveWorkoutRoute()) void Promise.all([refreshAccountTraining(user.id, false), syncResources(user.id, false)]).catch(() => { setMessage('有记录尚未同步，请检查网络或登录状态') }) }, 5000)
    return () => window.clearInterval(timer)
  }, [user])
  return <AccountContext.Provider value={{ user, checking, syncing, ready: !!user && readyAccount === user.id, message, refresh }}><WorkspaceContext.Provider value={workspace}>{children}</WorkspaceContext.Provider></AccountContext.Provider>
}
