import { useState } from 'react'
import { Link } from 'react-router-dom'
import AccountControls from '../components/AccountControls'
import RestPushControls from '../components/RestPushControls'
import ThemeToggle from '../components/ThemeToggle'
import { ChevronRight } from '../components/AppIcon'
import { useWorkspace } from '../data/useWorkspace'
import { appVersion } from '../lib/appVersion'

export default function Settings() {
  const workspace = useWorkspace()
  const [message, setMessage] = useState('')

  async function exportData() {
    try {
      const blob = new Blob([JSON.stringify({
        version: 3,
        exportDate: new Date().toISOString(),
        exercises: workspace.exercises,
        templates: workspace.templates,
        sessions: workspace.sessions,
        weights: workspace.weights,
      }, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob), anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'workout-account-backup.json'
      document.body.appendChild(anchor); anchor.click(); anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 10000)
      setMessage('已导出备份文件')
    } catch { setMessage('导出失败，请重试') }
  }

  return (
    <div className="px-4 pt-5 space-y-4 pb-8">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-primary">我的</h1>
          <p className="text-xs text-muted">账号与偏好设置</p>
        </div>
        <ThemeToggle />
      </header>

      <div className="space-y-4 lg:grid lg:grid-cols-12 lg:gap-5 lg:space-y-0 lg:items-start">
        <div className="lg:col-span-6">
          <AccountControls />
        </div>

        <div className="space-y-4 lg:col-span-6">
          <section className="spotlight-card divide-y divide-border" aria-label="训练资料">
            {[
              { to: '/templates', title: '我的模板', desc: '动作、组数与热身' },
              { to: '/exercises', title: '动作库', desc: '部位分类与默认休息' },
            ].map(item => (
              <Link key={item.to} to={item.to} className="flex items-center justify-between px-4 py-3.5 hover:bg-surface-2/40 transition">
                <div>
                  <strong className="block text-sm font-medium text-primary">{item.title}</strong>
                  <small className="block text-xs text-muted">{item.desc}</small>
                </div>
                <ChevronRight size={16} className="text-muted" />
              </Link>
            ))}
          </section>

          {workspace.account && (
            <section className="spotlight-card divide-y divide-border" aria-label="系统与数据">
              <RestPushControls />
              <button
                type="button"
                disabled={workspace.loading || workspace.syncing}
                onClick={() => void exportData()}
                className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-surface-2/40 transition"
              >
                <div>
                  <strong className="block text-sm font-medium text-primary">导出 JSON 备份</strong>
                  <small className="block text-xs text-muted">保存全部训练、模板与体重记录</small>
                </div>
                <span className="text-xs text-secondary">↓</span>
              </button>
              {message && <p role="status" className="px-4 py-2.5 text-xs text-accent-light">{message}</p>}
            </section>
          )}
        </div>
      </div>

      <footer className="pt-2 text-center space-y-1 text-xs text-muted">
        <span className="block">版本 {appVersion}</span>
        <div>
          <a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer" className="hover:text-secondary">
            京ICP备2026044533号-2
          </a>
        </div>
        <div>
          <a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer" className="hover:text-secondary">
            https://beian.miit.gov.cn
          </a>
        </div>
      </footer>
    </div>
  )
}
