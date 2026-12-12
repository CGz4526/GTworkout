import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { Sparkles } from 'lucide-react'
import { BarChart3, History, Home, UserRound } from './AppIcon'
import ActiveMiniBar from './ActiveMiniBar'
import { useAccount } from '../data/accountContext'
import { getFeedUnreadCount } from '../api/feed'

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

  const dock = (
    <div className="pill-nav-dock">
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
  )

  return typeof document !== 'undefined' ? createPortal(dock, document.body) : dock
}
