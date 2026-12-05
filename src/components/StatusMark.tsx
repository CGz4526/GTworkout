export type StatusState = 'idle' | 'saved' | 'pending' | 'synced' | 'failed'

/** 极简静默同步指示点：首页不弹窗、不展示刺眼警告文字。 */
export default function StatusMark({ state, label }: { state: StatusState; label: string }) {
  return (
    <span className="status-dot-wrap" data-state={state} title={label} aria-label={label}>
      <span className="status-dot" data-state={state} aria-hidden="true" />
    </span>
  )
}
