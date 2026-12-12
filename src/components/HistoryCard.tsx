import { MoreHorizontal } from 'lucide-react'
import type { WorkoutSession } from '../types'
import { countedSets, sessionVolume } from '../lib/set'

const clock = (ms: number) => new Date(ms).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
const dietLabel: Record<string, string> = { low: '低碳', mid: '中碳', high: '高碳', cheat: '放纵餐' }

function kindOf(session: WorkoutSession): 'strength' | 'aerobic' | 'rest' {
  if (session.trainingType === 'REST') return 'rest'
  if (session.trainingType === 'AEROBIC' || session.aerobic === true) return 'aerobic'
  return 'strength'
}

export default function HistoryCard({ session, weight, duration, onOpen, onMenu }: {
  session: WorkoutSession
  weight?: number
  duration: string
  onOpen: () => void
  onMenu: () => void
}) {
  const kind = kindOf(session)
  const start = session.startTime ?? new Date(session.date).getTime()
  const range = kind === 'rest' ? '' : `${clock(start)}–${clock(start + (session.duration ?? 0) * 1000)}`
  const title = session.templateName?.trim() || (kind === 'rest' ? '休息日' : kind === 'aerobic' ? '有氧训练' : '自由训练')
  const diet = session.diet && dietLabel[session.diet]

  if (kind === 'rest') {
    return (
      <article
        onClick={onOpen}
        className="anim-row rounded-2xl border border-dashed border-border/80 bg-surface-1/50 px-3.5 py-2 flex items-center justify-between gap-2 text-xs text-muted cursor-pointer active:scale-[0.99] transition"
      >
        <div className="flex-1 text-left flex items-center gap-2 min-w-0">
          <span className="font-medium text-secondary">休息日</span>
          {weight !== undefined && <span>· {weight} kg</span>}
          {diet && <span>· {diet}</span>}
        </div>
        <button
          type="button"
          className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-muted hover:text-primary shrink-0 focus:outline-none"
          aria-label="休息日更多操作"
          aria-haspopup="dialog"
          onClick={event => { event.stopPropagation(); onMenu() }}
        >
          <MoreHorizontal size={15} />
        </button>
      </article>
    )
  }

  const completedSets = countedSets(session.exercises)
  const volume = sessionVolume(session.exercises)
  const summary = kind === 'aerobic'
    ? (session.distance != null ? `${session.distance.toFixed(1)} km` : '有氧训练')
    : `${session.exercises.length} 动作 · ${completedSets} 组${volume > 0 ? ` · ${Math.round(volume).toLocaleString()} kg` : ''}`

  const accentCard = kind === 'strength'
    ? 'border-[1.5px] border-teal-600/65 dark:border-teal-400/55 bg-gradient-to-br from-teal-500/[0.08] via-surface-1 to-surface-1'
    : 'border-[1.5px] border-sky-600/55 dark:border-sky-400/50 bg-gradient-to-br from-sky-500/[0.07] via-surface-1 to-surface-1'

  return (
    <article
      onClick={onOpen}
      className={`anim-row spotlight-card px-3.5 py-3 space-y-1.5 cursor-pointer active:scale-[0.99] transition ${accentCard}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span
            className={`px-2 py-0.5 rounded-md text-xs font-semibold shrink-0 ${
              kind === 'strength'
                ? 'bg-teal-500/15 text-teal-700 dark:text-teal-300'
                : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
            }`}
          >
            {kind === 'strength' ? '力量' : '有氧'}
          </span>
          <span className="font-semibold text-sm text-primary truncate text-left">
            {title}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-xs text-muted tabular-nums">{duration} · {range}</span>
          <button
            type="button"
            className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-muted hover:text-primary focus:outline-none"
            aria-label={`${title}更多操作`}
            aria-haspopup="dialog"
            onClick={event => { event.stopPropagation(); onMenu() }}
          >
            <MoreHorizontal size={15} />
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 text-xs text-secondary tabular-nums">
        <span className="truncate">{summary}</span>
        <span className="text-muted shrink-0">
          {weight !== undefined ? `${weight} kg` : ''}
          {weight !== undefined && diet ? ' · ' : ''}
          {diet ?? ''}
        </span>
      </div>
    </article>
  )
}
