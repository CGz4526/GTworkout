export type StatusState = 'idle' | 'saved' | 'pending' | 'synced' | 'failed'

/**
 * 真实同步/保存状态。只呈现调用方给出的业务状态，不按动画结束推断成功。
 * 图标过渡 160ms；pending 用虚线环，不旋转（避免把“等待”画成“正在上传”）。
 */
export default function StatusMark({ state, label }: { state: StatusState; label: string }) {
  return <span className="status-mark" data-state={state}>
    <svg key={state} className="status-mark-icon" viewBox="0 0 20 20" width="15" height="15" aria-hidden="true">
      <circle className="status-mark-track" cx="10" cy="10" r="7.25" />
      {state === 'failed' && <path className="status-mark-cross" d="M6.6 6.6l6.8 6.8M13.4 6.6l-6.8 6.8" />}
      {state === 'synced' && <path className="status-mark-check" d="M5.6 10.4l3 3 5.8-6.6" />}
      {state === 'saved' && <circle className="status-mark-dot" cx="10" cy="10" r="3" />}
      {(state === 'pending' || state === 'idle') && <circle className="status-mark-ring" cx="10" cy="10" r="7.25" />}
    </svg>
    <span className="status-mark-label">{label}</span>
  </span>
}
