import { useLocation, useNavigate } from 'react-router-dom'
import { UserRound } from './AppIcon'

// 顶部模式胶囊：取代底部四宫格。第 2 项不是独立路由——有进行中的训练就进训练页，
// 否则进准备页，这样「训练」始终是当前该做的事，而不是一个空入口。
const MODES = [
  { key: 'today', path: '/', label: '今日' },
  { key: 'session', path: '/pre-workout', label: '训练' },
  { key: 'history', path: '/history', label: '历史' },
  { key: 'stats', path: '/stats', label: '趋势' },
] as const

export default function ModeRail({ activeSessionId }: { activeSessionId?: string }) {
  const location = useLocation()
  const navigate = useNavigate()
  const route = location.pathname
  const current = route === '/' ? 'today'
    : route.startsWith('/session/') || route.startsWith('/account-session/') || route === '/pre-workout' ? 'session'
      : route.startsWith('/history') || route.startsWith('/session-detail/') || route === '/add-session' ? 'history'
        : route.startsWith('/stats') ? 'stats'
          : ''

  return (
    <header className="mode-rail">
      <nav className="mode-rail-track" aria-label="主导航">
        {MODES.map(mode => {
          const target = mode.key === 'session' && activeSessionId ? `/session/${activeSessionId}` : mode.path
          return (
            <button
              key={mode.key}
              type="button"
              aria-current={current === mode.key ? 'page' : undefined}
              onClick={() => navigate(target, { replace: true })}
            >
              {mode.label}
            </button>
          )
        })}
      </nav>
      <button type="button" className="mode-rail-user" aria-label="我的" onClick={() => navigate('/settings')}>
        <UserRound size={18} />
      </button>
    </header>
  )
}
