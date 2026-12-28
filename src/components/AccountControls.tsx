import { useEffect, useState } from 'react'
import { FormField } from './FormControls'
import {
  changePassword,
  fetchUnifiedProfile,
  login,
  logout,
  syncUnifiedPassword,
  syncUnifiedProfile,
  updateProfile,
  uploadUnifiedAvatar,
} from '../api/cloud'
import { retryTraining } from '../sync/trainingSync'
import { accountDatabase } from '../data/accountTraining'
import { syncResources } from '../data/accountResources'
import { useWorkspace } from '../data/useWorkspace'
import SheetFrame from './SheetFrame'
import UserAvatar from './UserAvatar'

const AVATAR_PRESETS = ['', '/assets/avatar-bubu.jpg', '/assets/avatar-yier.jpg', '🏋️', '🏃', '🔥', '⚡', '💪', '🎯', '🌊', '🏔️']

function compressAvatarToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('读取图片失败'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('无法解析该图片'))
      img.onload = () => {
        const size = 256
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d')
        if (!ctx) { reject(new Error('浏览器不支持头像裁剪')); return }
        const minSide = Math.min(img.width, img.height)
        const sx = Math.floor((img.width - minSide) / 2)
        const sy = Math.floor((img.height - minSide) / 2)
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size)
        resolve(canvas.toDataURL('image/jpeg', 0.86))
      }
      img.src = String(reader.result || '')
    }
    reader.readAsDataURL(file)
  })
}

export default function AccountControls() {
  const { user, checking, syncing, pending, failed, message, refresh } = useWorkspace()
  const [username, setUsername] = useState('cangyue')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [repairNotice, setRepairNotice] = useState('')

  const [profileOpen, setProfileOpen] = useState(false)
  const [displayNameDraft, setDisplayNameDraft] = useState('')
  const [avatarDraft, setAvatarDraft] = useState('')
  const [bioDraft, setBioDraft] = useState('')
  const [unifiedBio, setUnifiedBio] = useState('')
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const [profileError, setProfileError] = useState('')

  const isUnifiedUser = user?.username?.trim().toLowerCase() === 'cangyue'

  useEffect(() => {
    if (!isUnifiedUser) return
    let cancelled = false
    void fetchUnifiedProfile().then(p => {
      if (!cancelled && p?.bio) setUnifiedBio(p.bio)
    })
    return () => { cancelled = true }
  }, [isUnifiedUser])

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

  async function handleAvatarUpload(file: File | undefined) {
    if (!file || !user || uploadingAvatar) return
    setUploadingAvatar(true); setProfileError('')
    try {
      const dataUrl = await compressAvatarToDataUrl(file)
      const url = await uploadUnifiedAvatar(dataUrl)
      setAvatarDraft(url)
    } catch (failure) {
      setProfileError(failure instanceof Error ? failure.message : '头像上传失败')
    } finally {
      setUploadingAvatar(false)
    }
  }

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault()
    if (!user || busy) return
    setBusy(true); setProfileError('')
    try {
      await updateProfile(displayNameDraft, avatarDraft)
      if (isUnifiedUser) {
        await syncUnifiedProfile(user.username, displayNameDraft, avatarDraft, bioDraft)
        setUnifiedBio(bioDraft.trim())
      }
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
      if (isUnifiedUser) {
        await syncUnifiedPassword(user.username, curPwd, newPwd)
      }
      setCurPwd(''); setNewPwd(''); setConfirmPwd('')
      setPwdSuccess(isUnifiedUser ? '密码已更新并同步至四应用' : '密码已更新')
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
                setBioDraft(unifiedBio)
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
        <form className="space-y-4 p-1 sm:p-2" onSubmit={event => void submit(event)}>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold tracking-tight text-primary">欢迎回来</h2>
              <span className="px-2.5 py-0.5 rounded-full bg-accent-soft text-accent-light text-[11px] font-semibold">四应用统一账号</span>
            </div>
            <p className="text-xs text-muted">登录后自动云同步训练、模板与体重，同域应用免密互通。</p>
          </div>
          <div className="space-y-3.5">
            <FormField label="用户名">
              <input
                aria-label="账号"
                autoComplete="username"
                value={username}
                onChange={event => setUsername(event.target.value)}
                placeholder="输入用户名（如 cangyue）"
                required
                className="ui-input mt-1.5 h-12 text-base"
              />
            </FormField>
            <FormField label="密码">
              <div className="relative mt-1.5">
                <input
                  aria-label="密码"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={event => setPassword(event.target.value)}
                  placeholder="输入统一账号密码"
                  required
                  className="ui-input h-12 pr-14 text-base"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(v => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 px-2 py-1 rounded-lg text-xs font-medium text-muted hover:text-primary hover:bg-surface-2 transition"
                >
                  {showPassword ? '隐藏' : '显示'}
                </button>
              </div>
            </FormField>
          </div>
          <button className="ui-primary w-full h-12 text-sm font-semibold" disabled={busy}>
            {busy ? '登录中…' : '登录进入训练空间'}
          </button>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {['🌌 总控台', '🏋️ 健身', '🪙 随手记', '⚡ 念记'].map(label => (
              <span key={label} className="px-2.5 py-1 rounded-full bg-surface-0 border border-border text-[11px] text-secondary">
                {label}
              </span>
            ))}
          </div>
        </form>
      )}
      {!user && message && <p role="status" className="text-xs text-secondary">{message}</p>}
      {error && <p role="alert" className="text-xs text-red-500">{error}</p>}

      <SheetFrame open={profileOpen} title="编辑账号资料" onClose={() => { if (!busy) setProfileOpen(false) }}>
        <form className="space-y-4" onSubmit={event => void saveProfile(event)}>
          <div>
            <span className="text-xs text-secondary block mb-2">选择或上传头像</span>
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
            {isUnifiedUser && (
              <div className="mt-2.5 flex items-center gap-2.5">
                <label className="ui-secondary min-h-8 px-3 text-xs cursor-pointer">
                  {uploadingAvatar ? '上传中…' : '📷 上传本地照片'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    hidden
                    disabled={uploadingAvatar}
                    onChange={e => {
                      const f = e.target.files?.[0]
                      e.target.value = ''
                      void handleAvatarUpload(f)
                    }}
                  />
                </label>
                <span className="text-[11px] text-muted">自动裁剪并同步至四应用</span>
              </div>
            )}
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
          {isUnifiedUser && (
            <FormField label="个性签名（跨应用同步）">
              <input
                aria-label="个性签名"
                maxLength={80}
                value={bioDraft}
                onChange={e => setBioDraft(e.target.value)}
                placeholder="保持节奏，认真生活"
                className="ui-input mt-1"
              />
            </FormField>
          )}
          {profileError && <p role="alert" className="text-xs text-red-500">{profileError}</p>}
          <div className="sheet-actions">
            <button type="button" className="ui-secondary" disabled={busy} onClick={() => setProfileOpen(false)}>取消</button>
            <button type="submit" className="ui-primary" disabled={busy || uploadingAvatar}>{busy ? '保存中…' : '保存资料'}</button>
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
