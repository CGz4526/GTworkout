import { useLayoutEffect, type RefObject } from 'react'

export type MotionKind = 'page' | 'sheet' | 'dialog' | 'picker' | 'inline'
export type MotionPhase = 'enter' | 'exit'

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)')

/** Entry never retains a transform: fixed descendants and sticky content regain their normal containing block. */
export function playMotion(element: HTMLElement, kind: MotionKind, phase: MotionPhase) {
  const preference = reduced()
  const entering = phase === 'enter'
  const offset = kind === 'sheet' || kind === 'picker' ? 32 : kind === 'page' ? 8 : 5
  const hidden: Keyframe = kind === 'dialog'
    ? { opacity: 0, transform: 'scale(.97)' }
    : { opacity: 0, transform: `translateY(${offset}px)` }
  const shown: Keyframe = { opacity: 1, transform: 'none' }
  if (preference.matches || !element.animate) return { finished: Promise.resolve(), cancel: () => {} }
  const animation = element.animate(entering ? [hidden, shown] : [shown, hidden], {
    duration: entering ? (kind === 'sheet' || kind === 'picker' ? 280 : kind === 'inline' ? 190 : 210) : 160,
    easing: entering ? 'cubic-bezier(.22,1,.36,1)' : 'cubic-bezier(.4,0,1,1)',
    fill: entering ? 'none' : 'forwards',
  })
  const finishOnReduce = () => { if (preference.matches) animation.finish() }
  preference.addEventListener('change', finishOnReduce)
  const finished = animation.finished.catch(() => {}).finally(() => preference.removeEventListener('change', finishOnReduce))
  return { finished, cancel: () => animation.cancel() }
}

let locks = 0
let restoreScroll: (() => void) | undefined

/** Nested dialogs share one viewport snapshot; closing a child must not unlock its parent. */
export function lockPageScroll() {
  if (locks++ === 0) {
    const body = document.body, x = window.scrollX, y = window.scrollY
    const previous = { position: body.style.position, top: body.style.top, left: body.style.left, width: body.style.width, overflow: body.style.overflow, paddingRight: body.style.paddingRight }
    const gap = window.innerWidth - document.documentElement.clientWidth
    body.style.paddingRight = `${parseFloat(getComputedStyle(body).paddingRight) + gap}px`
    Object.assign(body.style, { position: 'fixed', top: `-${y}px`, left: `-${x}px`, width: '100%', overflow: 'hidden' })
    restoreScroll = () => {
      Object.assign(body.style, previous)
      window.scrollTo({ left: x, top: y, behavior: 'instant' })
    }
  }
  let released = false
  return () => {
    if (released) return
    released = true
    if (--locks === 0) { restoreScroll?.(); restoreScroll = undefined }
  }
}

/**
 * 让底层浮层跟着软键盘缩高。
 *
 * iOS 弹软键盘时只缩 *可见* 的视口，`position: fixed` 元素仍按布局视口定位：底部面板会被
 * 键盘整块盖住，用户看不到「数字下面的那条横线」和完成按钮。这里把可见视口高度写成
 * `--app-viewport-height`，浮层据此改高度，底部就贴着键盘上沿了。
 *
 * 只在「真的有键盘」时生效：宽视口高度比布局视口矮 120px 以上才算键盘。
 */
export function useKeyboardViewport() {
  useLayoutEffect(() => {
    const root = document.documentElement
    const viewport = window.visualViewport
    if (!viewport) return
    root.style.setProperty('--app-viewport-height', `${Math.round(viewport.height)}px`)
    let frame = 0
    const sync = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const shrunk = window.innerHeight - viewport.height > 120
        root.style.setProperty('--app-viewport-height', `${Math.round(viewport.height)}px`)
        root.classList.toggle('has-soft-keyboard', shrunk)
      })
    }
    sync()
    viewport.addEventListener('resize', sync)
    viewport.addEventListener('scroll', sync)
    return () => {
      cancelAnimationFrame(frame)
      viewport.removeEventListener('resize', sync)
      viewport.removeEventListener('scroll', sync)
      root.classList.remove('has-soft-keyboard')
    }
  }, [])
}

/** Bound animated surfaces to the viewport instead of compositing an entire long history page. */
export function pageMotionTargets(root: HTMLElement, viewport: { width: number; height: number }) {
  const targets: HTMLElement[] = []
  const visit = (node: Element, depth: number) => {
    if (!(node instanceof HTMLElement) || targets.length >= 6 || depth > 5 || node.matches('.app-header, nav, script, style')) return
    const rect = node.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0 || rect.bottom <= 0 || rect.top >= viewport.height) return
    if (!node.matches('.ui-page') && rect.height <= viewport.height && rect.width <= viewport.width + 1) {
      targets.push(node)
      return
    }
    for (const child of node.children) visit(child, depth + 1)
  }
  for (const child of root.children) visit(child, 0)
  return targets
}

/** No route remounts; animate ready content rather than an empty IndexedDB loading frame. */
export function usePageMotion(ref: RefObject<HTMLDivElement | null>, pathname: string, accountKey: string, ready = true) {
  useLayoutEffect(() => {
    if (!ref.current || !ready || reduced().matches) return
    const animations = pageMotionTargets(ref.current, { width: window.innerWidth, height: window.innerHeight }).map(target => playMotion(target, 'page', 'enter'))
    return () => animations.forEach(animation => animation.cancel())
  }, [ref, pathname, accountKey, ready])
}

/** Native details retain their semantics and contents; only the height between states is animated. */
export function useDisclosureMotion(ref: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => {
    const root = ref.current
    if (!root) return
    const pending = new Map<HTMLDetailsElement, { animation: Animation; opening: boolean; overflow: string }>()
    const finish = (details: HTMLDetailsElement) => {
      const current = pending.get(details)
      if (!current) return
      pending.delete(details)
      details.open = current.opening
      details.style.overflow = current.overflow
      current.animation.cancel()
    }
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || !(event.target instanceof Element)) return
      const summary = event.target.closest('summary')
      const details = summary?.parentElement
      if (!(details instanceof HTMLDetailsElement) || !root.contains(details)) return
      if (event.target.closest('a,button,input,select,textarea')) return
      if (reduced().matches || !details.animate) return
      event.preventDefault()
      const previous = pending.get(details)
      const opening = !(previous?.opening ?? details.open)
      const from = details.getBoundingClientRect().height
      const overflow = previous?.overflow ?? details.style.overflow
      previous?.animation.cancel()
      details.open = true
      const to = opening ? details.getBoundingClientRect().height : summary!.getBoundingClientRect().height + parseFloat(getComputedStyle(details).paddingTop) + parseFloat(getComputedStyle(details).paddingBottom) + parseFloat(getComputedStyle(details).borderTopWidth) + parseFloat(getComputedStyle(details).borderBottomWidth)
      details.style.overflow = 'hidden'
      const animation = details.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 190, easing: 'cubic-bezier(.22,1,.36,1)' })
      pending.set(details, { animation, opening, overflow })
      void animation.finished.then(() => { if (pending.get(details)?.animation === animation) finish(details) }).catch(() => {})
    }
    const preference = reduced()
    const onReduce = () => { if (preference.matches) for (const details of pending.keys()) finish(details) }
    root.addEventListener('click', onClick)
    preference.addEventListener('change', onReduce)
    return () => {
      root.removeEventListener('click', onClick)
      preference.removeEventListener('change', onReduce)
      for (const details of pending.keys()) finish(details)
    }
  }, [ref])
}
