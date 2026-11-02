export interface HistorySaveBase { version: number; revision: number; fingerprint: string; state: string }
export type HistorySaveState = 'pending' | 'saving' | 'saved' | 'error'
/** Serializes latest drafts. A newer version is acceptable only when its document is unchanged. */
export function createHistoryAutosaver<T>(initial: HistorySaveBase, operations: {
  read(): Promise<HistorySaveBase | undefined>
  write(base: HistorySaveBase, value: T): Promise<HistorySaveBase>
  current(): boolean
  state(state: HistorySaveState, error?: Error): void
}) {
  let base = initial, pending: { value: T } | null = null, running: Promise<boolean> | null = null
  const enqueue = (value: T) => { pending = {value}; operations.state('pending') }
  const flush = (): Promise<boolean> => {
    if (running) return running
    if (!pending) return Promise.resolve(true)
    running = (async () => {
      while (pending) {
        const next = pending; pending = null
        try {
          if (!operations.current()) throw new Error('账号已变化，编辑草稿已保留在原账号本机缓存')
          operations.state('saving')
          const latest = await operations.read()
          if (!operations.current()) throw new Error('账号已变化，编辑草稿已保留在原账号本机缓存')
          if (!latest || latest.state === 'CONFLICT' || latest.revision !== base.revision || latest.version < base.version || latest.fingerprint !== base.fingerprint) throw new Error('记录已被其他页面或设备修改，当前草稿已保留，请核对后再编辑')
          base = await operations.write(latest,next.value)
        } catch (failure) {
          pending ??= next
          operations.state('error',failure instanceof Error ? failure : new Error('自动保存失败，草稿已保留'))
          return false
        }
      }
      operations.state('saved')
      return true
    })().finally(() => { running = null })
    return running
  }
  return {enqueue,flush,base: () => ({...base})}
}
