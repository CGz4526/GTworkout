import { useNavigate } from 'react-router-dom'
import { ArrowLeft } from './AppIcon'
import ThemeToggle from './ThemeToggle'

interface HeaderProps {
  title: string
  showBack?: boolean
  rightAction?: React.ReactNode
}

export default function Header({ title, showBack, rightAction }: HeaderProps) {
  const navigate = useNavigate()

  // 栈底（idx 0）再退就滑出站点了。这里直接兜到首页，避免出现空白页
  // 或者「滑了但什么都没发生」的死手感。
  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (idx > 0) navigate(-1)
    else navigate('/', { replace: true })
  }

  return (
    <header className="app-header sticky top-0 z-30 bg-surface-0/90 backdrop-blur-xl border-b border-border">
      {/* 页头沿用当前页面壳宽度，层级低于选择面板。 */}
      <div className="mx-auto flex h-16 w-full items-center gap-2 px-4">
        <div className="flex items-center gap-1 shrink-0 min-w-9">
          {!showBack && <span className="brand-mark" aria-hidden="true">GT</span>}
          {showBack && (
            // 44×44 的可点区域：原来 p-1 只有约 30×30，单手拿手机时经常点不中
            <button onClick={goBack} aria-label="返回" className="-ml-2 grid h-11 w-11 place-items-center rounded-lg active:bg-surface-2 transition-colors tap">
              <ArrowLeft size={22} className="text-secondary" />
            </button>
          )}
        </div>
        <h1 className="flex-1 min-w-0 text-center text-base font-semibold text-primary tracking-wide truncate">{title}</h1>
        <div className="flex items-center gap-1 shrink-0 justify-end whitespace-nowrap">
          {rightAction}
          <ThemeToggle />
        </div>
      </div>
    </header>
  )
}
