import type { ReactNode } from 'react'

/** 拇指区唯一主操作。次级操作放左侧，不抢主按钮的宽度与颜色。 */
export default function ThumbDock({ label, onClick, disabled = false, loading = false, secondary, ariaLabel }: {
  label: string
  onClick: () => void
  disabled?: boolean
  loading?: boolean
  secondary?: ReactNode
  ariaLabel?: string
}) {
  return <div className="thumb-dock">
    <div className="thumb-dock-inner">
      {secondary}
      <button
        type="button"
        className="thumb-primary"
        onClick={onClick}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        aria-label={ariaLabel ?? label}
      >
        {loading && <span className="thumb-spinner" aria-hidden="true" />}
        {label}
      </button>
    </div>
  </div>
}
