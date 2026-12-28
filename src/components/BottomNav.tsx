import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { Sparkles } from 'lucide-react'
import { BarChart3, Dumbbell, History, Home, UserRound } from './AppIcon'
import ActiveMiniBar from './ActiveMiniBar'
import UserAvatar from './UserAvatar'
import ThemeToggle from './ThemeToggle'
import { useAccount } from '../data/accountContext'
import { getFeedUnreadCount } from '../api/feed'
import { appVersion } from '../lib/appVersion'

const navItems = [
  { path: '/', icon: Home, label: '今日' },
  { path: '/history', icon: History, label: '历史' },
  { path: '/feed', icon: Sparkles, label: '动态' },
  { path: '/stats', icon: BarChart3, label: '趋势' },
  { path: '/settings', icon: UserRound, label: '我的' },
]

const groupOf = (path: string) => {
  if (path.startsWith('/template/') || path === '/templates' || path === '/pre-workout') return '/'
  if (path.startsWith('/session-detail/') || path === '/add-session') return '/history'
  if (path === '/exercises' || path === '/cloud' || path === '/account-training') return '/settings'
  return path
}

export default function BottomNav() {
  const location = useLocation()
  const navigate = useNavigate()
  const { user } = useAccount()
  const group = groupOf(location.pathname)
  const [unread, setUnread] = useState(0)

  useEffect(() => {
    if (!user) return
    let active = true
    const check = () => {
      if (document.visibilityState === 'hidden' || !navigator.onLine) return
      void getFeedUnreadCount()
        .then(count => { if (active) setUnread(count) })
        .catch(() => {})
    }
    if (group !== '/feed') check()
    const timer = window.setInterval(() => { if (group !== '/feed') check() }, 25000)
    const onRead = () => { if (active) setUnread(0) }
    window.addEventListener('feed-read', onRead)
    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener('feed-read', onRead)
    }
  }, [user, group])

  const shownUnread = user && group !== '/feed' ? unread : 0

  const shownName = user?.displayName?.trim() || user?.username || '未登录'

  const dock = (
    <>
      {/* Mobile Floating Bottom Dock (< 1024px) */}
      <div className="pill-nav-dock lg:hidden">
        <ActiveMiniBar />
        <nav aria-label="主导航" className="glass-dock rounded-full p-1 grid grid-cols-5 h-13 items-center">
          {navItems.map(({ path, icon: Icon, label }) => {
            const active = group === path
            const hasDot = path === '/feed' && shownUnread > 0
            const activeClass = path === '/feed'
              ? 'bg-pink-500 dark:bg-pink-400 text-white dark:text-slate-950 font-semibold shadow-sm'
              : 'bg-action text-on-action font-semibold shadow-sm'
            return (
              <button
                key={path}
                type="button"
                onClick={() => {
                  navigate(path, { replace: true })
                  window.scrollTo(0, 0)
                }}
                aria-current={active ? 'page' : undefined}
                className={`relative h-10.5 rounded-full flex items-center justify-center gap-0.5 sm:gap-1 text-[11px] sm:text-xs transition ${
                  active
                    ? activeClass
                    : 'text-muted hover:text-primary'
                }`}
              >
                <span className="relative inline-flex items-center justify-center shrink-0">
                  <Icon size={14} />
                  {hasDot && (
                    <span
                      aria-label={`${shownUnread}条未读动态`}
                      className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-surface-1"
                    />
                  )}
                </span>
                <span>{label}</span>
              </button>
            )
          })}
        </nav>
      </div>

      {/* PC Desktop Left Sidebar (>= 1024px) */}
      <aside className="gt-pc-sidebar hidden lg:flex" aria-label="桌面端导航">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-accent-soft text-accent-light flex items-center justify-center shrink-0">
              <Dumbbell size={18} />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <strong className="text-sm font-bold tracking-tight text-primary">GTworkout</strong>
                <span className="text-[10px] font-mono text-muted px-1.5 py-0.5 rounded-full bg-surface-2">{appVersion}</span>
              </div>
              <span className="block text-[11px] text-muted truncate">个人力量与体能训练</span>
            </div>
          </div>
          <ThemeToggle />
        </div>

        <button
          type="button"
          onClick={() => { navigate('/settings'); window.scrollTo(0, 0) }}
          className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-surface-0 border border-border hover:border-accent/40 text-left transition"
        >
          <UserAvatar avatar={user?.avatar} name={shownName} sizeClass="w-9 h-9" textClass="text-sm" />
          <div className="min-w-0 flex-1">
            <strong className="block text-xs font-semibold text-primary truncate">{shownName}</strong>
            <small className="block text-[11px] text-muted truncate">{user ? `@${user.username} · 编辑资料` : '点击登录统一账号'}</small>
          </div>
          <span className="text-muted text-sm">›</span>
        </button>

        <ActiveMiniBar />

        <nav className="flex flex-col gap-1" aria-label="桌面端主导航">
          <span className="px-2.5 pt-1 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted">训练空间</span>
          {navItems.map(({ path, icon: Icon, label }) => {
            const active = group === path
            const hasDot = path === '/feed' && shownUnread > 0
            return (
              <button
                key={path}
                type="button"
                onClick={() => {
                  navigate(path, { replace: true })
                  window.scrollTo(0, 0)
                }}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                  active
                    ? path === '/feed'
                      ? 'bg-pink-500/14 text-pink-600 dark:text-pink-300 font-semibold'
                      : 'bg-accent-soft text-accent-light font-semibold'
                    : 'text-secondary hover:bg-surface-2/60 hover:text-primary'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon size={16} />
                  <span>{label}</span>
                </span>
                {hasDot && (
                  <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold leading-none">
                    {shownUnread}
                  </span>
                )}
              </button>
            )
          })}
        </nav>

        <div className="mt-auto pt-3 border-t border-border space-y-1">
          <span className="block px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted">同域服务直达</span>
          <a href="https://home.gtworkout.top" target="_blank" rel="noopener noreferrer" className="flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium text-secondary hover:bg-surface-2/60 hover:text-primary transition">
            <span>🌌 生活总控</span><span>↗</span>
          </a>
          <a href="https://money.gtworkout.top" target="_blank" rel="noopener noreferrer" className="flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium text-secondary hover:bg-surface-2/60 hover:text-primary transition">
            <span>🪙 随手记账</span><span>↗</span>
          </a>
          <a href="https://todo.gtworkout.top" target="_blank" rel="noopener noreferrer" className="flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium text-secondary hover:bg-surface-2/60 hover:text-primary transition">
            <span>⚡ 念记待办</span><span>↗</span>
          </a>
        </div>
      </aside>
    </>
  )

  return typeof document !== 'undefined' ? createPortal(dock, document.body) : dock
}
