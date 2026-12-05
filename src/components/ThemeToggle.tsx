import { useState, useEffect } from 'react'
import { Sun, Moon } from './AppIcon'

export default function ThemeToggle() {
  const [dark, setDark] = useState(() => {
    return document.documentElement.classList.contains('dark')
  })

  useEffect(() => {
    if (dark) {
      document.documentElement.classList.add('dark')
      localStorage.setItem('theme-v2', 'dark')
    } else {
      document.documentElement.classList.remove('dark')
      localStorage.setItem('theme-v2', 'light')
    }
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', dark ? '#131822' : '#f4f6f9')
  }, [dark])

  return (
    <button
      onClick={() => setDark(!dark)}
      className="grid h-10 w-10 place-items-center rounded-xl bg-surface-1 border border-border active:bg-surface-2 transition-colors"
      aria-label={dark ? '切换到浅色主题' : '切换到深色主题'}
    >
      {dark ? (
        <Sun size={17} className="text-secondary" />
      ) : (
        <Moon size={17} className="text-secondary" />
      )}
    </button>
  )
}
