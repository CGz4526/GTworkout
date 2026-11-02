import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'

let reduce = false
const listeners = new Set(), effects = [], animations = [], scrolls = []
const preference = { get matches() { return reduce }, addEventListener: (_, fn) => listeners.add(fn), removeEventListener: (_, fn) => listeners.delete(fn) }
class Animation {
  constructor() { this.finished = new Promise((resolve, reject) => { this.resolve = resolve; this.reject = reject }); animations.push(this) }
  finish() { this.resolve() }
  cancel() { this.cancelled = true; this.reject(new Error('cancelled')) }
}
const original = { position: 'relative', top: '', left: '', width: '', overflow: '', paddingRight: '3px' }
const body = { style: { ...original } }
const browser = { matchMedia: () => preference, scrollX: 0, scrollY: 420, innerWidth: 390, scrollTo: value => scrolls.push(value) }
class Node {
  constructor(classes, top, height, children = []) { Object.assign(this, { classes, top, height, children }) }
  matches(selector) { return selector.split(',').some(value => value.trim() === this.classes) }
  getBoundingClientRect() { return { width: 390, height: this.height, top: this.top, bottom: this.top + this.height } }
  animate() { return new Animation() }
}
const module = { exports: {} }
const source = ts.transpileModule(readFileSync('src/lib/motion.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
vm.runInNewContext(source, {
  module, exports: module.exports, require: () => ({ useLayoutEffect: fn => effects.push(fn()) }),
  window: browser, document: { body, documentElement: { clientWidth: 375 } },
  getComputedStyle: element => element === body ? { paddingRight: '3px' } : { paddingTop: '0px', paddingBottom: '0px', borderTopWidth: '0px', borderBottomWidth: '0px' },
  Element: class {}, HTMLDetailsElement: class {}, HTMLElement: Node,
})
const { playMotion, lockPageScroll } = module.exports
const target = { animate: (frames, options) => { const result = new Animation(); result.options = options; return result } }

reduce = true
await playMotion(target, 'sheet', 'enter').finished
assert.equal(animations.length, 0, 'reduced motion must not create a displacement animation')
reduce = false
const entry = playMotion(target, 'page', 'enter')
assert.equal(animations.at(-1).options.fill, 'none', 'a completed route must not retain a transform/stacking context')
entry.cancel()
await entry.finished
assert.equal(listeners.size, 0, 'cancelled route animations must remove their preference listener')
const exit = playMotion(target, 'dialog', 'exit')
reduce = true
for (const listener of listeners) listener()
await exit.finished
assert.equal(listeners.size, 0, 'changing the system preference during exit must finish and clean up')

const releaseParent = lockPageScroll(), releaseChild = lockPageScroll()
assert.equal(body.style.top, '-420px')
assert.equal(body.style.paddingRight, '18px')
releaseChild(); releaseChild()
assert.equal(body.style.position, 'fixed', 'closing a nested panel must keep its parent locked')
assert.equal(scrolls.length, 0)
releaseParent()
assert.deepEqual(body.style, original)
assert.equal(scrolls.length, 1)
assert.equal(scrolls[0].top, 420, 'the final close restores the original viewport, not the fixed-body scrollY')
releaseParent()
assert.equal(scrolls.length, 1, 'cleanup is idempotent')
const visible = new Node('.card', 64, 260)
const page = new Node('.ui-page', 0, 5000, [new Node('.app-header', 0, 64), new Node('.list', 64, 4936, [visible, new Node('.card', 1100, 260)])])
const root = { children: [page] }
const selected = module.exports.pageMotionTargets(root, { width: 390, height: 844 })
assert.equal(selected.length, 1)
assert.equal(selected[0], visible, 'animate visible bounded content, never a full long page, offscreen rows or sticky header')
reduce = false
browser.innerHeight = 844
const before = animations.length
module.exports.usePageMotion({ current: root }, '/history', 'A', false)
assert.equal(animations.length, before, 'loading frames must not consume the page animation')
module.exports.usePageMotion({ current: root }, '/history', 'A', true)
assert.equal(animations.length, before + 1)
effects.at(-1)()
assert.equal(animations.at(-1).cancelled, true, 'navigation cleanup cancels outstanding visible-block animations')
console.log('Motion: reduced motion, cancellation/listener cleanup, transient route transforms, nested/idempotent scroll locks and viewport restoration passed')
console.log('Page motion: ready gating, viewport-bounded surfaces, sticky/offscreen exclusion and navigation cancellation passed')
