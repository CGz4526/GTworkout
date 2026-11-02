import type { ReactNode } from 'react'
import BottomNav from './BottomNav'
import OngoingRest from './OngoingRest'

/**
 * 应用外壳：页面内容 + 全局休息浮层 + 备案信息 + 底部四入口。
 * 训练页用 focus 隐藏底部 tab，把拇指区留给当前组；数据仍由各页面自己读取。
 */
export default function AppFrame({ children, focus = false, className = '' }: {
  children: ReactNode
  focus?: boolean
  className?: string
}) {
  return <div className={`app-frame${focus ? ' is-focus' : ''} ${className}`.trim()}>
    {children}
    {!focus && <BottomNav />}
    <OngoingRest />
  </div>
}
