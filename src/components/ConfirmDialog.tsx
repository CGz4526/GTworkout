import { useId, type ReactNode } from 'react'
import { MotionDialog } from './MotionLayer'

export type ConfirmChoice = {
  label: string
  /** primary = 主操作；danger = 不可撤销；neutral = 普通次选 */
  tone?: 'primary' | 'danger' | 'neutral'
  /** 说明这一项会发生什么，避免用户只能靠按钮文案猜 */
  hint?: string
  onSelect(): void
}

type Props = {
  open: boolean
  title: string
  description?: ReactNode
  /** 除「取消」之外的可选动作，按从上到下的顺序渲染 */
  choices: ConfirmChoice[]
  /** 取消按钮文案。训练页这类「取消即继续」的场景要改写成更明确的说法 */
  cancelLabel?: string
  onCancel(): void
  /** 退场动画结束后触发，用来在确认框之后接着开下一个弹层 */
  onExited?(): void
}

/**
 * 应用内统一的确认框。
 *
 * 之前各处混用 `window.confirm`：原生弹窗在 PWA 里样式不可控、和应用的深色主题
 * 割裂，而且在 iOS 独立模式下会把页面滚回顶部。这里基于 MotionDialog（原生
 * top layer + 保留退场内容）实现，默认焦点落在「取消」上——确认框多半是为了
 * 拦住一次不可撤销的操作，让误触落在安全的一侧。
 */
export default function ConfirmDialog({ open, title, description, choices, cancelLabel = '取消', onCancel, onExited }: Props) {
  const titleId = useId()
  const textId = useId()
  return (
    <MotionDialog
      open={open}
      className="confirm-dialog"
      aria-labelledby={titleId}
      aria-describedby={description ? textId : undefined}
      onCancel={onCancel}
      onExited={onExited}
    >
      <div className="confirm-dialog-body">
        <h2 id={titleId} className="confirm-dialog-title">{title}</h2>
        {description && <p id={textId} className="confirm-dialog-text">{description}</p>}
      </div>
      <div className="confirm-dialog-actions">
        {choices.map(choice => (
          <button
            key={choice.label}
            type="button"
            className={`confirm-dialog-choice is-${choice.tone ?? 'neutral'}`}
            onClick={choice.onSelect}
          >
            <span>{choice.label}</span>
            {choice.hint && <small>{choice.hint}</small>}
          </button>
        ))}
        <button type="button" data-motion-autofocus className="confirm-dialog-choice is-cancel" onClick={onCancel}>
          <span>{cancelLabel}</span>
        </button>
      </div>
    </MotionDialog>
  )
}
