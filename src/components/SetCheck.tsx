/** 组完成勾选：Spring Check 效果，140ms 填充 + 勾线；不缩放整行、不加删除线。 */
export default function SetCheck({ checked, onClick, disabled = false, label }: {
  checked: boolean
  onClick: () => void
  disabled?: boolean
  label: string
}) {
  return <button
    type="button"
    className={`set-check${checked ? ' is-checked' : ''}`}
    aria-pressed={checked}
    aria-label={label}
    disabled={disabled}
    onClick={onClick}
  >
    <span className="set-check-box" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="16" height="16">
        <path d="M5 12.5l4.2 4.2L19 7" pathLength="1" />
      </svg>
    </span>
  </button>
}
