import { useState, useEffect } from 'react'
import { Sun, Moon } from './AppIcon'

export default function ThemeToggle() {
  const [dark, setDark] = useState(() => {
    return document.documentElement.classList.contains('dark')
  })

  useEffect(() => {
    if (dark) {
      document.documentElement.classList.add('dark')
      localStorage.setItem('theme', 'dark')
    } else {
      document.documentElement.classList.remove('dark')
      localStorage.setItem('theme', 'light')
    }
    // 同步浏览器 chrome 的底色（index.html 里的内联脚本负责首帧，
    // 这里负责用户手动切换之后的那一次）。
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', dark ? '#120f17' : '#faf7fc')
  }, [dark])

  return (
    <button
      onClick={() => setDark(!dark)}
      // 44×44 触控区域，和页头返回键保持一致
      className="grid h-11 w-11 place-items-center rounded-lg active:bg-surface-2 transition-colors"
      aria-label={dark ? '切换到浅色主题' : '切换到深色主题'}
    >
      {dark ? (
        <Sun size={18} className="text-muted" />
      ) : (
        <Moon size={18} className="text-muted" />
      )}
    </button>
  )
}
