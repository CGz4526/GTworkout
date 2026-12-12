import { useState } from 'react'
import { FormField } from './FormControls'
import { changePassword, login, logout, updateProfile } from '../api/cloud'
import { retryTraining } from '../sync/trainingSync'
import { accountDatabase } from '../data/accountTraining'
import { syncResources } from '../data/accountResources'
import { useWorkspace } from '../data/useWorkspace'
import SheetFrame from './SheetFrame'
import UserAvatar from './UserAvatar'

const AVATAR_PRESETS = ['', '/assets/avatar-bubu.jpg', '/assets/avatar-yier.jpg', '🏋️', '🏃', '🔥', '⚡', '💪', '🎯', '🌊', '🏔️']

export default function AccountControls() {
  const { user, checking, syncing, pending, failed, message, refresh } = useWorkspace()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [repairNotice, setRepairNotice] = useState('')

  const [profileOpen, setProfileOpen] = useState(false)
  const [displayNameDraft, setDisplayNameDraft] = useState('')
  const [avatarDraft, setAvatarDraft] = useState('')
  const [profileError, setProfileError] = useState('')

  const [pwdOpen, setPwdOpen] = useState(false)
  const [curPwd, setCurPwd] = useState('')
  const [newPwd, setNewPwd] = useState('')
  const [confirmPwd, setConfirmPwd] = useState('')
  const [pwdError, setPwdError] = useState('')
  const [pwdSuccess, setPwdSuccess] = useState('')

  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try { await login(username, password); setPassword('') }
    catch (failure) { setError(failure instanceof Error ? failure.message : '登录失败') }
    finally { setBusy(false) }
  }

  async function clearSyncIssues() {
    if (!user || busy) return
    setBusy(true); setError(''); setRepairNotice('')
    try {
      const db = accountDatabase(user.id)
      // Step 1: reset retry counters and attempt one clean sync pass
      await db.transaction('rw', db.sessions, db.outbox, db.resources, db.resourceOutbox, async () => {
        for (const row of await db.sessions.toArray()) {
          if (row.state === 'FAILED' || row.state === 'AUTH_REQUIRED' || row.state === 'CONFLICT') {
            await db.sessions.update(row.id, { state: 'PENDING', error: undefined })
          }
        }
        for (const intent of await db.outbox.toArray()) {
          await db.outbox.update(intent.id, { attempts: 0, nextAttemptAt: 0, leaseUntil: 0 })
        }
        for (const res of await db.resources.toArray()) {
          if (res.state === 'CONFLICT') {
            await db.resources.update(res.id, { state: 'PENDING', error: undefined })
          }
        }
        for (const rIntent of await db.resourceOutbox.toArray()) {
          await db.resourceOutbox.update(rIntent.id, { blocked: false })
        }
      })
      try { await retryTraining(user.id) } catch { /* handled in step 2 */ }
      try { await syncResources(user.id) } catch { /* handled in step 2 */ }

      // Step 2: purge any permanently rejected/corrupt intents still stuck after retry, then reconcile from cloud
      let purged = 0
      await db.transaction('rw', db.sessions, db.outbox, db.resources, db.resourceOutbox, async () => {
        for (const row of await db.sessions.toArray()) {
          if (row.state === 'FAILED' || row.state === 'CONFLICT' || row.state === 'AUTH_REQUIRED') {
            for (const intent of await db.outbox.where('resourceId').equals(row.id).toArray()) {
              await db.outbox.delete(intent.id)
              purged++
            }
            if (!row.version) {
              await db.sessions.delete(row.id)
            } else {
              await db.sessions.update(row.id, { state: 'SYNCED', error: undefined })
            }
          }
        }
        for (const intent of await db.outbox.toArray()) {
          if (intent.attempts >= 6) {
            await db.outbox.delete(intent.id)
            purged++
          }
        }
        for (const res of await db.resources.toArray()) {
          if (res.state === 'CONFLICT' || res.state === 'PENDING') {
            const rIntent = await db.resourceOutbox.get(res.id)
            if (rIntent) {
              await db.resourceOutbox.delete(res.id)
              purged++
            }
            if (!res.version) {
              await db.resources.delete(res.id)
            } else {
              await db.resources.update(res.id, { state: 'SYNCED', error: undefined })
            }
          }
        }
        for (const rIntent of await db.resourceOutbox.toArray()) {
          await db.resourceOutbox.delete(rIntent.id)
          purged++
        }
      })

      await refresh()
      setRepairNotice(purged > 0 ? `已清理 ${purged} 条异常同步队列并拉取云端最新数据` : '同步状态已恢复正常')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '重置失败，请稍后重试')
    } finally {
      setBusy(false)
    }
  }

  async function syncNow() {
    if (!user || busy) return
    setBusy(true); setError('')
    try {
      await retryTraining(user.id)
      await syncResources(user.id)
      await refresh()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '同步未完成，请稍后重试')
    } finally {
      setBusy(false)
    }
  }

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault()
    if (!user || busy) return
    setBusy(true); setProfileError('')
    try {
      await updateProfile(displayNameDraft, avatarDraft)
      await refresh()
      setProfileOpen(false)
    } catch (failure) {
      setProfileError(failure instanceof Error ? failure.message : '资料保存失败，请重试')
    } finally {
      setBusy(false)
    }
  }

  async function savePassword(event: React.FormEvent) {
    event.preventDefault()
    if (!user || busy) return
    if (newPwd !== confirmPwd) {
      setPwdError('两次输入的新密码不一致')
      return
    }
    setBusy(true); setPwdError(''); setPwdSuccess('')
    try {
      await changePassword(curPwd, newPwd)
      setCurPwd(''); setNewPwd(''); setConfirmPwd('')
      setPwdSuccess('密码已更新')
      setTimeout(() => setPwdOpen(false), 700)
    } catch (failure) {
      setPwdError(failure instanceof Error ? failure.message : '密码修改失败，请检查原密码')
    } finally {
      setBusy(false)
    }
  }

  const shownName = user?.displayName?.trim() || user?.username || ''

  return (
    <section className="spotlight-card p-4 space-y-3" aria-label="账号">
      {checking ? (
        <p className="text-xs text-muted">正在读取账号…</p>
      ) : user ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <UserAvatar avatar={user.avatar} name={shownName} sizeClass="w-11 h-11" textClass="text-base" />
              <div className="min-w-0">
                <strong className="block text-sm font-semibold text-primary truncate">{shownName}</strong>
                <small className="block text-xs text-muted truncate">
                  @{user.username} · {failed ? '部分记录待处理' : syncing ? '正在同步…' : pending > 0 ? `${pending} 条待同步` : '已同步'}
                </small>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {failed && (
                <button type="button" className="ui-secondary min-h-8 px-2.5 text-xs text-red-500" disabled={busy || syncing} onClick={() => void clearSyncIssues()}>
                  修复异常
                </button>
              )}
              <button type="button" className="ui-secondary min-h-8 px-3 text-xs" disabled={busy || syncing} onClick={() => void syncNow()}>
                {syncing ? '同步中' : '立即同步'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border">
            <button
              type="button"
              className="h-9 rounded-lg bg-surface-2 text-xs font-medium text-primary hover:bg-surface-3 transition"
              onClick={() => {
                setDisplayNameDraft(user.displayName ?? '')
                setAvatarDraft(user.avatar ?? '')
                setProfileError('')
                setProfileOpen(true)
              }}
            >
              编辑资料
            </button>
            <button
              type="button"
              className="h-9 rounded-lg bg-surface-2 text-xs font-medium text-primary hover:bg-surface-3 transition"
              onClick={() => {
                setCurPwd(''); setNewPwd(''); setConfirmPwd(''); setPwdError(''); setPwdSuccess('')
                setPwdOpen(true)
              }}
            >
              修改密码
            </button>
            <button
              type="button"
              className="h-9 rounded-lg bg-surface-2 text-xs font-medium text-muted hover:text-red-500 transition"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                try { await logout() }
                catch { setError('退出失败，请重试') }
                finally { setBusy(false) }
              }}
            >
              退出登录
            </button>
          </div>
          {repairNotice && <p role="status" className="text-xs text-accent-light font-medium">{repairNotice}</p>}
          {message && <p className="text-xs text-secondary">{message}</p>}
        </div>
      ) : (
        <form className="space-y-3" onSubmit={event => void submit(event)}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-primary">登录账号</h2>
            <span className="text-xs text-muted">登录后云同步</span>
          </div>
          <FormField label="账号"><input aria-label="账号" autoComplete="username" value={username} onChange={event => setUsername(event.target.value)} placeholder="账号" required className="ui-input mt-1" /></FormField>
          <FormField label="密码"><input aria-label="密码" type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} placeholder="密码" required className="ui-input mt-1" /></FormField>
          <button className="ui-primary w-full" disabled={busy}>{busy ? '登录中…' : '登录'}</button>
        </form>
      )}
      {!user && message && <p role="status" className="text-xs text-secondary">{message}</p>}
      {error && <p role="alert" className="text-xs text-red-500">{error}</p>}

      <SheetFrame open={profileOpen} title="编辑账号资料" onClose={() => { if (!busy) setProfileOpen(false) }}>
        <form className="space-y-4" onSubmit={event => void saveProfile(event)}>
          <div>
            <span className="text-xs text-secondary block mb-2">选择头像</span>
            <div className="flex flex-wrap gap-2">
              {AVATAR_PRESETS.map(item => (
                <button
                  key={item || 'default'}
                  type="button"
                  onClick={() => setAvatarDraft(item)}
                  className={`w-10 h-10 rounded-full border text-base flex items-center justify-center overflow-hidden transition ${
                    avatarDraft === item ? 'border-accent bg-accent-soft ring-1 ring-accent' : 'border-border bg-surface-0'
                  }`}
                >
                  {item.startsWith('/') ? (
                    <img src={item} alt="" className="w-full h-full object-cover" />
                  ) : (
                    item || (user?.username.slice(0, 1).toUpperCase() ?? 'A')
                  )}
                </button>
              ))}
            </div>
          </div>
          <FormField label="显示昵称">
            <input
              aria-label="显示昵称"
              maxLength={32}
              value={displayNameDraft}
              onChange={e => setDisplayNameDraft(e.target.value)}
              placeholder={user?.username ?? '输入昵称'}
              className="ui-input mt-1"
            />
          </FormField>
          {profileError && <p role="alert" className="text-xs text-red-500">{profileError}</p>}
          <div className="sheet-actions">
            <button type="button" className="ui-secondary" disabled={busy} onClick={() => setProfileOpen(false)}>取消</button>
            <button type="submit" className="ui-primary" disabled={busy}>{busy ? '保存中…' : '保存资料'}</button>
          </div>
        </form>
      </SheetFrame>

      <SheetFrame open={pwdOpen} title="修改密码" onClose={() => { if (!busy) setPwdOpen(false) }}>
        <form className="space-y-3" onSubmit={event => void savePassword(event)}>
          <FormField label="当前密码"><input type="password" required autoComplete="current-password" value={curPwd} onChange={e => setCurPwd(e.target.value)} className="ui-input mt-1" /></FormField>
          <FormField label="新密码（至少 6 位）"><input type="password" required minLength={6} autoComplete="new-password" value={newPwd} onChange={e => setNewPwd(e.target.value)} className="ui-input mt-1" /></FormField>
          <FormField label="确认新密码"><input type="password" required minLength={6} autoComplete="new-password" value={confirmPwd} onChange={e => setConfirmPwd(e.target.value)} className="ui-input mt-1" /></FormField>
          {pwdError && <p role="alert" className="text-xs text-red-500">{pwdError}</p>}
          {pwdSuccess && <p role="status" className="text-xs text-accent-light">{pwdSuccess}</p>}
          <div className="sheet-actions pt-1">
            <button type="button" className="ui-secondary" disabled={busy} onClick={() => setPwdOpen(false)}>取消</button>
            <button type="submit" className="ui-primary" disabled={busy}>{busy ? '提交中…' : '确认修改'}</button>
          </div>
        </form>
      </SheetFrame>
    </section>
  )
}
