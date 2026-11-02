import type { ReactNode } from 'react'
import { ChevronLeft } from './AppIcon'

/** 页面头部：日期/标题在左，同步状态与局部操作在右；不承载主操作。 */
export default function PageHead({ title, subtitle, status, action, onBack }: {
  title: string
  subtitle?: string
  status?: ReactNode
  action?: ReactNode
  onBack?: () => void
}) {
  return <header className="page-head">
    {onBack && <button type="button" className="page-head-back" aria-label="返回" onClick={onBack}><ChevronLeft size={20} /></button>}
    <div className="page-head-copy">
      <h1>{title}</h1>
      {subtitle && <p>{subtitle}</p>}
    </div>
    {(status || action) && <div className="page-head-side">{status}{action}</div>}
  </header>
}
