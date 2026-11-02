const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

/** 训练中的休息条；固定在主操作上方，不遮挡重量/次数输入。 */
export default function RestPanel({ remaining, onAdjust, note }: {
  remaining: number
  onAdjust: (seconds: number) => void
  note?: string
}) {
  return <aside className="lift-rest" aria-label="组间休息">
    <div className="lift-rest-main">
      <span>休息</span>
      <b role="timer" aria-label="剩余休息时间">{clock(remaining)}</b>
    </div>
    <div className="lift-rest-actions">
      <button type="button" aria-label="减少休息30秒" onClick={() => onAdjust(-30)}>−30</button>
      <button type="button" aria-label="增加休息30秒" onClick={() => onAdjust(30)}>+30</button>
      <button type="button" aria-label="增加休息60秒" onClick={() => onAdjust(60)}>+60</button>
    </div>
    {note && <p className="lift-rest-note">{note}</p>}
  </aside>
}
