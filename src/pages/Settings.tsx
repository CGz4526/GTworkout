import { useState } from 'react'
import { Link } from 'react-router-dom'
import PageHead from '../components/PageHead'
import AccountControls from '../components/AccountControls'
import RestPushControls from '../components/RestPushControls'
import TrainingImportPanel from '../components/TrainingImportPanel'
import { useWorkspace } from '../data/useWorkspace'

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
      setMessage('已导出，请妥善保存')
    } catch { setMessage('导出失败，请重试') }
  }
  return <div className="cockpit-page settings-page">
    <PageHead title="我的" subtitle="账号与数据" />
    <AccountControls />

    <section className="settings-links" aria-label="训练资料">
      <Link to="/templates"><span>我的模板</span><small>动作、组数与热身</small></Link>
      <Link to="/exercises"><span>动作库</span><small>部位、搜索与休息</small></Link>
    </section>

    <RestPushControls />

    {workspace.account && <section className="settings-card settings-data">
      <div className="section-head"><h2>数据</h2><span>有网时自动同步</span></div>
      <button type="button" className="settings-export" disabled={workspace.loading || workspace.syncing} onClick={() => void exportData()}>
        <span>导出数据<small>JSON 备份，可自行保存</small></span><span aria-hidden="true">↓</span>
      </button>
      <TrainingImportPanel account={workspace.account} onImported={workspace.refresh} />
      <p className="settings-note">账号数据会在有网时自动上传到服务器；不需要手动云备份。</p>
      {message && <p role="status" className="settings-note">{message}</p>}
    </section>}

    <footer className="settings-filing"><a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer">京ICP备2026044533号-2</a></footer>
  </div>
}
