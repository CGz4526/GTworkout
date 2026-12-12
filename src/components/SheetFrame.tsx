import { useEffect, useId, useRef, type ReactNode } from 'react'
import { MotionDialog } from './MotionLayer'
import { X } from './AppIcon'

/** Bottom sheet with a stable header, scrollable body and footer that never covers the keyboard. */
export default function SheetFrame({ open, title, onClose, children, footer, className = '' }: {
  open: boolean
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  className?: string
}) {
  const titleId = useId()
  const opener = useRef<HTMLElement | null>(null)
  const restoreKeyboardFocus = useRef(false)
  useEffect(() => {
    if (open) {
      const el = document.activeElement instanceof HTMLElement ? document.activeElement : null
      opener.current = el
      restoreKeyboardFocus.current = Boolean(el?.matches(':focus-visible'))
      return
    }
    const target = opener.current
    const shouldFocus = restoreKeyboardFocus.current
    opener.current = null
    restoreKeyboardFocus.current = false
    if (shouldFocus && target?.isConnected) target.focus({ preventScroll: true })
  }, [open])
  return <MotionDialog
    open={open}
    kind="sheet"
    className={`sheet-dialog ${className}`}
    aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose() }}
  >
    <section className="sheet-frame">
      <header className="sheet-frame-head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="ui-icon-button" aria-label="关闭" onClick={onClose}><X size={20} /></button>
      </header>
      <div className="sheet-frame-body">{children}</div>
      {footer && <footer className="sheet-frame-foot">{footer}</footer>}
    </section>
  </MotionDialog>
}
