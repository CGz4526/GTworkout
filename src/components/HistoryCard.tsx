import type { WorkoutSession } from '../types'

const clock = (ms: number) => new Date(ms).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
const dietLabel: Record<string, string> = { low: '低碳', mid: '中碳', high: '高碳', cheat: '放纵餐' }

function kindOf(session: WorkoutSession): 'strength' | 'aerobic' | 'rest' {
  if (session.trainingType === 'REST') return 'rest'
  if (session.trainingType === 'AEROBIC' || session.aerobic === true) return 'aerobic'
  if (session.trainingType === 'STRENGTH') return 'strength'
  return 'strength'
}

/** 历史紧凑三行：标题+菜单 / 时长+起止 / 体重+饮食。部位、照片、容量留在详情。 */
export default function HistoryCard({ session, weight, duration, onOpen, onMenu }: {
  session: WorkoutSession
  weight?: number
  duration: string
  onOpen: () => void
  onMenu: () => void
}) {
  const kind = kindOf(session)
  const start = session.startTime ?? new Date(session.date).getTime()
  const range = kind === 'rest' ? '全天' : `${clock(start)}–${clock(start + (session.duration ?? 0) * 1000)}`
  const title = session.templateName?.trim() || (kind === 'rest' ? '休息日' : kind === 'aerobic' ? '有氧训练' : '自由训练')
  const diet = session.diet && dietLabel[session.diet]
  return <article className={`history-card history-card-${kind}`}>
    <div className="history-card-line history-card-title-row">
      <button type="button" className="history-card-title" onClick={onOpen}>{title}</button>
      <button type="button" className="history-card-menu" aria-label={`${title}更多操作`} aria-haspopup="dialog" onClick={event => { event.stopPropagation(); onMenu() }}>⋯</button>
    </div>
    <div className="history-card-line history-card-meta">
      <span className="history-card-duration">{kind === 'rest' ? '休息日' : duration}</span>
      <span className="history-card-range">{range}</span>
    </div>
    <div className="history-card-line history-card-extra">
      <span>{weight === undefined ? '体重未记录' : `${weight} kg`}</span>
      <span className="history-card-diet">{diet ? `饮食：${diet}` : '饮食未记录'}</span>
    </div>
  </article>
}
