import { useLayoutEffect, useRef, useState, type DialogHTMLAttributes, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { lockPageScroll, playMotion, type MotionKind } from '../lib/motion'

type DialogProps = Omit<DialogHTMLAttributes<HTMLDialogElement>, 'open'> & {
  open: boolean
  kind?: MotionKind
  onExited?: () => void
}

/** Controlled native top-layer dialog with retained exit content and no delayed business callbacks. */
export function MotionDialog({ open, kind = 'dialog', children, className = '', onCancel, onExited, ...props }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const unlock = useRef<(() => void) | null>(null)
  const [retained, setRetained] = useState(children)
  if (open && retained !== children) setRetained(children)
  const callbacks = useRef({ onExited })
  useLayoutEffect(() => { callbacks.current = { onExited } }, [onExited])
  useLayoutEffect(() => {
    const element = dialog.current
    if (!element || (!open && !element.open)) return
    let active = true
    if (open) {
      element.inert = false
      unlock.current ??= lockPageScroll()
      if (!element.open) element.showModal()
      element.querySelector<HTMLElement>('[data-motion-autofocus]')?.focus({ preventScroll: true })
    } else element.inert = true
    element.dataset.motionPhase = open ? 'enter' : 'exit'
    const animation = playMotion(element, kind, open ? 'enter' : 'exit')
    void animation.finished.then(() => {
      if (!active || open) return
      element.close()
      unlock.current?.()
      unlock.current = null
      callbacks.current.onExited?.()
    })
    return () => { active = false; animation.cancel() }
  }, [open, kind])
  // Keep the scroll lock through the exit, not just the entering effect.
  useLayoutEffect(() => {
    const element = dialog.current
    return () => { element?.close(); unlock.current?.(); unlock.current = null }
  }, [])
  return createPortal(<div className="motion-portal-context compact-editor"><dialog {...props} ref={dialog} className={`motion-dialog ${className}`} onCancel={event => { onCancel?.(event); event.preventDefault() }}>{open ? children : retained}</dialog></div>, document.body)
}

type LayerProps = {
  open: boolean
  children: ReactNode
  kind?: MotionKind
  label?: string
  native?: boolean
  onRequestClose?: () => void
  onExited?: () => void
}

/** Presence belongs above the conditional child so closing does not discard the panel before its exit. */
export default function MotionLayer({ open, children, kind = 'dialog', label = '弹出面板', native = true, onRequestClose, onExited }: LayerProps) {
  const [snapshot, setSnapshot] = useState({ present: open, content: children })
  if (open && (!snapshot.present || snapshot.content !== children)) setSnapshot({ present: true, content: children })
  const root = useRef<HTMLDivElement | null>(null)
  const nativeRoot = useRef<HTMLDialogElement | null>(null)
  const callbacks = useRef({ onExited })
  useLayoutEffect(() => { callbacks.current = { onExited } }, [onExited])
  useLayoutEffect(() => {
    const element = (native ? nativeRoot.current : root.current)
    if (!snapshot.present || !element) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const release = lockPageScroll()
    if (element instanceof HTMLDialogElement && !element.open) element.showModal()
    return () => {
      if (element instanceof HTMLDialogElement) element.close()
      release()
      if (opener?.isConnected) opener.focus({ preventScroll: true })
    }
  }, [snapshot.present, native])
  useLayoutEffect(() => {
    const element = native ? nativeRoot.current : root.current
    if (!snapshot.present || !element) return
    element.inert = !open
    element.querySelectorAll('dialog').forEach(dialog => { dialog.inert = !open })
    element.dataset.motionPhase = open ? 'enter' : 'exit'
    const panel = element.querySelector<HTMLElement>('[data-motion-panel], .numeric-editor, .library-picker, [role="dialog"], .picker-content') ?? element.firstElementChild
    if (!(panel instanceof HTMLElement)) return
    let active = true
    const animation = playMotion(panel, kind, open ? 'enter' : 'exit')
    void animation.finished.then(() => {
      if (!active || open) return
      setSnapshot(previous => ({ ...previous, present: false }))
      callbacks.current.onExited?.()
    })
    return () => { active = false; animation.cancel() }
  }, [open, snapshot.present, native, kind])
  if (!snapshot.present) return null
  const content = open ? children : snapshot.content
  return createPortal(native
    ? <dialog ref={nativeRoot} className="motion-portal-layer" aria-label={label} onCancel={event => { event.preventDefault(); if (open) onRequestClose?.() }}>{content}</dialog>
    : <div ref={root} className="motion-portal-context">{content}</div>, document.body)
}

/** Inline editors stay in normal document flow; sensitive account panels can opt for immediate removal. */
export function MotionInline({ open, children, immediateExit = false, className = '' }: { open: boolean; children: ReactNode; immediateExit?: boolean; className?: string }) {
  const [snapshot, setSnapshot] = useState({ present: open, content: children })
  if (open && (!snapshot.present || snapshot.content !== children)) setSnapshot({ present: true, content: children })
  const root = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = root.current
    if (!element || !snapshot.present) return
    element.inert = !open
    let active = true
    const animation = playMotion(element, 'inline', open ? 'enter' : 'exit')
    void animation.finished.then(() => { if (active && !open) setSnapshot(previous => ({ ...previous, present: false })) })
    return () => { active = false; animation.cancel() }
  }, [open, snapshot.present])
  if (!snapshot.present || (!open && immediateExit)) return null
  return <div ref={root} className={`motion-inline ${className}`}>{open ? children : snapshot.content}</div>
}
