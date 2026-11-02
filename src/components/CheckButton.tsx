import { Check } from './AppIcon'

interface CheckButtonProps {
  checked: boolean
  onClick: () => void
  label?: string
  disabled?: boolean
}

// 训练页组表格里的完成勾选：视觉是一枚 26px 圆点，触控区仍是 44px。
export default function CheckButton({ checked, onClick, label, disabled }: CheckButtonProps) {
  return (
    <button
      onClick={onClick}
      type="button"
      aria-label={label ?? (checked ? '标为未完成' : '标为已完成')}
      aria-pressed={checked}
      disabled={disabled}
      className={`check-button${checked ? ' is-checked' : ''}`}
    >
      <span aria-hidden="true" className={checked ? 'animate-check-pop' : undefined}>
        {checked && <Check size={15} strokeWidth={3} />}
      </span>
    </button>
  )
}
