import { useState } from 'react'
import { ArrowLeft, Plus, Minus } from 'lucide-react'

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

/** 休息倒计时：默认全屏覆盖，可退回训练页，也可再回到全屏。 */
export default function RestPanel({ remaining, onAdjust, onSkip, note }: {
  remaining: number
  onAdjust: (seconds: number) => void
  onSkip: () => void
  note?: string
}) {
  const [minimized, setMinimized] = useState(false)

  if (minimized) {
    return <aside className="lift-rest-mini" aria-label="组间休息（最小化）">
      <button type="button" className="lift-rest-mini-timer" onClick={() => setMinimized(false)} aria-label="展开休息倒计时">
        <span>休息</span>
        <b role="timer">{clock(remaining)}</b>
      </button>
      <button type="button" className="lift-rest-mini-skip" onClick={onSkip}>结束休息</button>
    </aside>
  }

  return <div className="rest-fullscreen" role="dialog" aria-label="组间休息倒计时">
    <header className="rest-fs-header">
      <button type="button" className="rest-fs-back" onClick={() => setMinimized(true)} aria-label="返回训练页"><ArrowLeft size={20} /></button>
      <span>组间休息</span>
      <button type="button" className="rest-fs-skip" onClick={onSkip}>跳过</button>
    </header>

    <div className="rest-fs-body">
      <b className="rest-fs-timer" role="timer" aria-label="剩余休息时间">{clock(remaining)}</b>
      <p className="rest-fs-label">休息一下，准备下一组</p>
    </div>

    <div className="rest-fs-controls">
      <button type="button" className="rest-fs-adjust" aria-label="减少30秒" onClick={() => onAdjust(-30)}><Minus size={18} /><span>30s</span></button>
      <button type="button" className="rest-fs-adjust is-primary" aria-label="增加30秒" onClick={() => onAdjust(30)}><Plus size={18} /><span>30s</span></button>
      <button type="button" className="rest-fs-adjust" aria-label="增加60秒" onClick={() => onAdjust(60)}><Plus size={18} /><span>60s</span></button>
    </div>

    {note && <p className="rest-fs-note">{note}</p>}

    <button type="button" className="rest-fs-end" onClick={onSkip}>结束休息，继续训练</button>
  </div>
}