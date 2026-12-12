import { useLocation, useNavigate } from 'react-router-dom'
import { BarChart3, History, Home, UserRound } from './AppIcon'
import ActiveMiniBar from './ActiveMiniBar'

const navItems = [
  { path: '/', icon: Home, label: '今日' },
  { path: '/history', icon: History, label: '历史' },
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
  const group = groupOf(location.pathname)

  return (
    <div className="pill-nav-dock">
      <ActiveMiniBar />
      <nav aria-label="主导航" className="glass-dock rounded-full p-1 grid grid-cols-4 h-13 items-center">
        {navItems.map(({ path, icon: Icon, label }) => {
          const active = group === path
          return (
            <button
              key={path}
              type="button"
              onClick={() => {
                navigate(path, { replace: true })
                window.scrollTo(0, 0)
              }}
              aria-current={active ? 'page' : undefined}
              className={`h-10.5 rounded-full flex items-center justify-center gap-1.5 text-xs transition ${
                active
                  ? 'bg-action text-on-action font-semibold shadow-sm'
                  : 'text-muted hover:text-primary'
              }`}
            >
              <Icon size={16} />
              <span>{label}</span>
            </button>
          )
        })}
      </nav>
    </div>
  )
}
