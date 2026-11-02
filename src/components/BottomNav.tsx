import { useLocation, useNavigate } from 'react-router-dom'
import { BarChart3, History, Home, UserRound } from './AppIcon'

const navItems = [
  { path: '/', icon: Home, label: '今日' },
  { path: '/history', icon: History, label: '历史' },
  { path: '/stats', icon: BarChart3, label: '趋势' },
  { path: '/settings', icon: UserRound, label: '我的' },
]

// 次级页归属：模板/自由训练从今日进入，补录/详情从历史进入，动作库与云端在“我的”。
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
  return <nav aria-label="主导航" className="app-nav">
    {navItems.map(({ path, icon: Icon, label }) => {
      const active = group === path
      return <button
        key={path}
        type="button"
        onClick={() => navigate(path, { replace: true })}
        aria-current={active ? 'page' : undefined}
        className={`nav-item${active ? ' is-active' : ''}`}
      >
        <span className="nav-icon"><Icon size={22} /></span>
        <span className="nav-label">{label}</span>
      </button>
    })}
  </nav>
}
