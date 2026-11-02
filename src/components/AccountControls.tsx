import { useState } from 'react'
import { FormField } from './FormControls'
import { login, logout } from '../api/cloud'
import { useWorkspace } from '../data/useWorkspace'

export default function AccountControls() {
  const { user, checking, syncing, message } = useWorkspace()
  const [username, setUsername] = useState(''), [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false), [error, setError] = useState('')
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try { await login(username, password); setPassword('') }
    catch (failure) { setError(failure instanceof Error ? failure.message : '登录失败') }
    finally { setBusy(false) }
  }
  return <section className="settings-account" aria-label="账号">
    {checking ? <p className="state-line">正在读取账号…</p> : user ? <>
      <div className="settings-account-id">
        <span className="settings-avatar" aria-hidden="true">{user.username.slice(0, 1).toUpperCase()}</span>
        <div><strong>{user.username}</strong><small>{message || (syncing ? '正在同步…' : '训练记录自动同步')}</small></div>
      </div>
      <button type="button" className="settings-text-action" disabled={busy} onClick={async () => { setBusy(true); try { await logout() } catch { setError('退出失败，请重试') } finally { setBusy(false) } }}>退出</button>
    </> : <form className="settings-login" onSubmit={event => void submit(event)}>
      <div className="section-head"><h2>登录账号</h2><span>登录后云同步</span></div>
      <FormField label="账号"><input aria-label="账号" autoComplete="username" value={username} onChange={event => setUsername(event.target.value)} placeholder="账号" required className="ui-input mt-2" /></FormField>
      <FormField label="密码"><input aria-label="密码" type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} placeholder="密码" required className="ui-input mt-2" /></FormField>
      <button className="ui-primary w-full" disabled={busy}>{busy ? '登录中…' : '登录'}</button>
    </form>}
    {!user && message && <p role="status" className="state-line">{message}</p>}
    {error && <p role="alert" className="state-line is-error">{error}</p>}
  </section>
}
