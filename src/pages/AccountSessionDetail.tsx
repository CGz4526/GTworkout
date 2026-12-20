import MotionLayer from '../components/MotionLayer'
import ConfirmDialog from '../components/ConfirmDialog'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, Download, Image as ImageIcon, Pencil, Trash2 } from 'lucide-react'
import { Plus, Clock, Dumbbell, Activity } from '../components/AppIcon'
import Header from '../components/Header'
import ExercisePicker from '../components/ExercisePicker'
import SheetFrame from '../components/SheetFrame'
import { toggleWorkoutSetType } from '../lib/workoutEntry'
import { downloadPoster, renderWorkoutPoster } from '../lib/workoutPoster'
import { FormField } from '../components/FormControls'
import { useWorkspace } from '../data/useWorkspace'
import { accountDatabase, reviseAccountSession, toLive, type AccountSession } from '../data/accountTraining'
import { retryTraining, syncTraining } from '../sync/trainingSync'
import { countedSets, sessionVolume } from '../lib/set'
import type { WorkoutSession } from '../types'
import { createHistoryAutosaver, type HistorySaveBase } from '../lib/historyAutosave'
import { cloudSessionTicket, isCloudSessionCurrent } from '../api/cloudSession'

type Workspace = ReturnType<typeof useWorkspace>

function localInput(value: string) {
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0,16)
}

/** 自动保存的防抖窗口。太短会在连续输入数字时打断，太长会让人觉得没保存。 */
const AUTOSAVE_DELAY = 700

/** 取数据与「记录不存在」的分支放在外层：内层要无条件调用 hooks，
 *  不能把 early return 夹在 useEffect 前面。 */
export default function AccountSessionDetail() {
  const { sessionId } = useParams(), workspace = useWorkspace()
  const row = useLiveQuery(() => workspace.account && sessionId ? accountDatabase(workspace.account).sessions.get(sessionId) : undefined, [workspace.account,sessionId])
  const session = workspace.sessions.find(item => item.id === sessionId)
  if (!session || !sessionId) return <div className="ui-page"><Header title="训练详情" showBack /><p className="p-6 text-sm text-secondary">{workspace.loading || workspace.syncing ? '正在读取记录…' : workspace.user ? '未找到此记录，请检查网络后重试' : '请先登录账号'}</p><Link className="m-6 inline-flex ui-secondary" to={workspace.user ? '/history' : '/settings'}>返回</Link></div>
  return <SessionEditor key={`${workspace.account}:${sessionId}`} sessionId={sessionId} session={session} row={row} workspace={workspace} />
}

function SessionEditor({ sessionId, session, row, workspace }: { sessionId: string; session: WorkoutSession; row: AccountSession | undefined; workspace: Workspace }) {
  const [picking,setPicking] = useState<{index?: number} | null>(null)
  const [draft,setDraft] = useState<WorkoutSession | null>(null)
  const [date,setDate] = useState(''), [message,setMessage] = useState(''), [saving,setSaving] = useState(false)
  const [saveState,setSaveState] = useState<'idle'|'pending'|'saving'|'saved'|'error'>('idle')
  // 历史编辑是自动保存的，删动作 / 删组一按就落库，所以要先确认一次
  const [removing,setRemoving] = useState<{kind:'exercise';index:number;name:string}|{kind:'set';index:number;number:number}|null>(null)
  const [posterUrl, setPosterUrl] = useState<string | null>(null)
  const [posterBusy, setPosterBusy] = useState(false)

  type Draft = { session: WorkoutSession; date: string; base: HistorySaveBase }
  const timerRef = useRef<number | undefined>(undefined)
  const saverRef = useRef<ReturnType<typeof createHistoryAutosaver<Draft>> | null>(null)
  const draftRef = useRef<WorkoutSession | null>(null), dateRef = useRef('')
  const alive = useRef(true)
  const draftKey = `history-edit-draft:${sessionId}`
  const recovery = useLiveQuery(async () => {
    if (!workspace.account) return null
    const value = (await accountDatabase(workspace.account).meta.get(draftKey))?.value
    if (!value) return null
    try { const result = JSON.parse(value) as Draft; return result.session?.id === sessionId && result.base && typeof result.date === 'string' ? result : null } catch { return null }
  },[workspace.account,draftKey,sessionId])
  const snapshot = (value: AccountSession): HistorySaveBase => ({version:value.version,revision:value.revision,fingerprint:JSON.stringify(toLive(value)),state:value.state})

  const current = draft ?? session, rest = current.trainingType ? current.trainingType === 'REST' : row?.type ? row.type === 'REST' : (!current.aerobic && !current.startTime && !current.exercises.length)
  function beginEdit(restore?: Draft) {
    if (!workspace.account || !row) return
    const account = workspace.account, ticket = cloudSessionTicket()
    const initial = restore?.base ?? snapshot(row)
    saverRef.current = createHistoryAutosaver<Draft>(initial,{
      current: () => isCloudSessionCurrent(ticket),
      read: async () => { const value = await accountDatabase(account).sessions.get(sessionId); return value ? snapshot(value) : undefined },
      write: async (base,value) => {
        if (!value.date) throw new Error('日期无效，修改尚未保存')
        const baseDate = localInput(value.session.startTime ? new Date(value.session.startTime).toISOString() : value.session.date)
        const dateChanged = value.date !== baseDate
        const nextDateIso = dateChanged ? new Date(value.date).toISOString() : value.session.date
        const nextStartTime = dateChanged ? Date.parse(nextDateIso) : value.session.startTime
        const patch = {
          ...value.session,
          date: nextDateIso,
          ...(nextStartTime !== undefined ? { startTime: nextStartTime } : {}),
        }
        const saved = await reviseAccountSession(account,sessionId,base.version,base.revision,patch)
        void syncTraining(account).catch(() => { if (alive.current) setMessage('已保存到本机，联网后自动同步') })
        return snapshot(saved)
      },
      state: (state,error) => {
        if (state === 'saved') void accountDatabase(account).meta.delete(draftKey).catch(() => {})
        if (!alive.current) return
        setSaving(state === 'saving'); setSaveState(state)
        if (error) setMessage(error.message)
      },
    })
    const next = structuredClone(restore?.session ?? session), nextDate = restore?.date ?? localInput(session.startTime ? new Date(session.startTime).toISOString() : session.date)
    draftRef.current = next; dateRef.current = nextDate
    setDraft(next); setDate(nextDate); setMessage(''); setSaveState('idle')
    if (restore) queueChange(next,nextDate)
  }
  function queueChange(next: WorkoutSession, nextDate: string) {
    const saver = saverRef.current
    if (!saver || !workspace.account) return
    const value = {session:next,date:nextDate,base:saver.base()}
    draftRef.current = next; dateRef.current = nextDate
    saver.enqueue(value)
    void accountDatabase(workspace.account).meta.put({key:draftKey,value:JSON.stringify(value)}).catch(() => setMessage('本机草稿保存失败，请保持页面打开'))
    window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => void saver.flush(),AUTOSAVE_DELAY)
  }
  const change = (patch: Partial<WorkoutSession>) => {
    const next = {...(draftRef.current ?? current),...patch}
    setDraft(next); queueChange(next,dateRef.current)
  }
  const editExercise = (index: number, edit: (item: WorkoutSession['exercises'][number]) => WorkoutSession['exercises'][number]) => change({exercises:(draftRef.current ?? current).exercises.map((item,i) => i===index ? edit(item) : item)})
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      window.clearTimeout(timerRef.current)
      void saverRef.current?.flush()
    }
  },[])

  const saveLabel = saving || saveState === 'saving' ? '正在保存…' : saveState === 'pending' ? '待保存' : saveState === 'saved' ? '已自动保存' : saveState === 'error' ? '保存失败' : ''

  const applyRemoval = () => {
    if (!removing) return
    if (removing.kind === 'exercise') change({ exercises: (draftRef.current ?? current).exercises.filter((_, i) => i !== removing.index) })
    else editExercise(removing.index, item => ({ ...item, sets: item.sets.filter((_, n) => n !== removing.number) }))
    setRemoving(null)
  }

  const generatePoster = async () => {
    if (posterBusy) return
    setPosterBusy(true)
    setMessage('')
    try {
      const url = await renderWorkoutPoster({
        title: current.templateName || (current.aerobic ? '有氧训练' : '自由训练'),
        dateIso: current.date,
        durationSeconds: current.duration,
        isAerobic: current.aerobic === true,
        distanceKm: current.distance,
        exercises: current.exercises,
        userName: workspace.user?.displayName || workspace.user?.username,
      })
      setPosterUrl(url)
    } catch {
      setMessage('战报生成失败，请重试')
    } finally {
      setPosterBusy(false)
    }
  }

  return <div className="min-h-dvh bg-surface-0 text-primary pb-10"><Header title="训练详情" showBack />
    <div className="max-w-[640px] mx-auto space-y-4 px-4 py-5">
      {!draft && recovery && <div className="ui-notice space-y-2"><p>本机保留了未完成的编辑草稿。</p><button className="ui-secondary min-h-9 px-3 text-xs" onClick={()=>beginEdit(recovery)}>恢复编辑草稿</button></div>}
      <section className="spotlight-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <span className="px-2.5 py-0.5 rounded-md bg-accent-soft text-accent-light text-xs font-medium">{rest?'休息':current.aerobic?'有氧':'力量'}</span>
          {draft && saveLabel && <span role="status" aria-live="polite" className={`text-xs ${saveState === 'error' ? 'text-red-400' : 'text-secondary'}`}>{saveLabel}</span>}
        </div>
        {draft ? <div className="space-y-3"><FormField label="训练名称"><input aria-label="训练名称" maxLength={100} className="ui-input mt-1" value={current.templateName ?? ''} onChange={e=>change({templateName:e.target.value})} /></FormField><FormField label="日期与时间"><input type="datetime-local" required className="ui-input mt-1" value={date} onChange={e=>{setDate(e.target.value); queueChange(draftRef.current ?? current,e.target.value)}} /></FormField></div> : <><div><h1 className="text-xl font-semibold">{current.templateName || '训练记录'}</h1><p className="mt-1 text-xs text-muted">{(() => { const ms = !rest && current.startTime ? current.startTime : Date.parse(current.date); if (!Number.isFinite(ms)) return new Date(current.date).toLocaleString('zh-CN'); const d = new Date(ms); if (rest) return d.toLocaleDateString('zh-CN'); const end = new Date(ms + (current.duration ?? 0) * 1000); const fmt = (t: Date) => t.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }); return `${d.toLocaleDateString('zh-CN')} · ${fmt(d)}–${fmt(end)}` })()}</p></div></>}
        {!draft && current.finished && (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="ui-secondary min-h-9 px-3.5 text-xs" disabled={!row || row.version<1 || row.state!=='SYNCED'} onClick={()=>beginEdit()}><Pencil size={14}/> 编辑记录</button>
            {!rest && (
              <button type="button" className="ui-primary min-h-9 px-3.5 text-xs" disabled={posterBusy} onClick={() => void generatePoster()}>
                <ImageIcon size={14} /> {posterBusy ? '生成中…' : '生成战报图'}
              </button>
            )}
          </div>
        )}
      </section>
      <section className="grid grid-cols-3 gap-2.5">
        <div className="spotlight-card p-3 space-y-1"><div className="flex items-center gap-1 text-xs text-muted"><Clock size={13}/><span>时长</span></div>{draft && !rest ? <div className="flex items-center gap-1 text-xs"><input aria-label="时长分钟" type="number" inputMode="numeric" min={0} max={10080} className="w-11 bg-surface-0 border border-border rounded px-1 py-0.5 text-center" value={Math.floor(current.duration/60)} onChange={e=>change({duration:Number(e.target.value)*60+current.duration%60})}/><small>分</small><input aria-label="时长秒" type="number" inputMode="numeric" min={0} max={59} className="w-10 bg-surface-0 border border-border rounded px-1 py-0.5 text-center" value={current.duration%60} onChange={e=>change({duration:Math.floor(current.duration/60)*60+Number(e.target.value)})}/><small>秒</small></div> : <strong className="block text-base font-semibold">{Math.floor(current.duration/60)}<small className="text-xs font-normal text-muted ml-0.5">分{current.duration%60}秒</small></strong>}</div>
        <div className="spotlight-card p-3 space-y-1"><div className="flex items-center gap-1 text-xs text-muted"><Dumbbell size={13}/><span>{current.aerobic?'距离':'有效组'}</span></div>{draft && current.aerobic ? <input aria-label="距离公里" type="number" inputMode="decimal" min={0} step="0.001" className="w-full bg-surface-0 border border-border rounded px-2 py-0.5 text-sm" value={current.distance??''} onChange={e=>change({distance:e.target.value===''?undefined:Number(e.target.value)})}/> : <strong className="block text-base font-semibold">{current.aerobic ? current.distance??'—' : countedSets(current.exercises)}<small className="text-xs font-normal text-muted ml-0.5">{current.aerobic?'km':'组'}</small></strong>}</div>
        <div className="spotlight-card p-3 space-y-1"><div className="flex items-center gap-1 text-xs text-muted"><Activity size={13}/><span>容量</span></div><strong className="block text-base font-semibold">{sessionVolume(current.exercises).toLocaleString()}<small className="text-xs font-normal text-muted ml-0.5">kg</small></strong></div>
      </section>
      {current.exercises.map((exercise,index)=><section key={exercise.id??index} className="spotlight-card p-4 space-y-3"><div className="flex items-center justify-between gap-3"><span className="text-xs font-mono text-muted">{String(index+1).padStart(2,'0')}</span>{draft ? <button type="button" className="flex-1 text-left flex items-center justify-between px-3 py-1.5 rounded-lg bg-surface-2 text-sm" aria-label={`替换动作${index+1}：${exercise.exerciseName}`} onClick={()=>setPicking({index})}><strong>{exercise.exerciseName}</strong><span className="text-xs text-accent-light">替换</span></button> : <h2 className="flex-1 font-semibold text-sm">{exercise.exerciseName}</h2>}{draft && <button type="button" aria-label={`删除动作${index+1}`} className="ui-icon-button w-8 h-8 text-red-400" onClick={()=>setRemoving({kind:'exercise',index,name:exercise.exerciseName})}><Trash2 size={14}/></button>}</div>
        <div className="space-y-1.5">{draft && <div className="grid grid-cols-[34px_1fr_1fr_46px_32px_32px] gap-1 text-center text-xs text-muted" aria-hidden="true"><span>组别</span><span>重量</span><span>次数</span><span>RPE</span><span>完成</span><span/></div>}{exercise.sets.map((set,number)=><div key={set.id??number} className={draft ? 'grid grid-cols-[34px_1fr_1fr_46px_32px_32px] gap-1 items-center' : 'grid grid-cols-[64px_1fr_64px] items-center py-1.5 border-t border-border text-xs'}>
          {draft ? <button type="button" className={`h-9 rounded-lg text-xs font-semibold ${set.warmup?'bg-amber-500/15 text-amber-300':'bg-surface-2 text-primary'}`} aria-pressed={set.warmup===true} aria-label={`动作${index+1}第${number+1}组，切换为${set.warmup?'正式组':'热身组'}`} title="点击切换热身 / 正式" onClick={()=>editExercise(index,item=>toggleWorkoutSetType(item,number))}>{set.warmup?'热':exercise.sets.slice(0,number+1).filter(item=>!item.warmup).length}</button> : <span className="text-xs text-secondary text-left whitespace-nowrap">{set.warmup?'热身':`正式 ${exercise.sets.slice(0,number+1).filter(item=>!item.warmup).length}`}</span>}
          {draft ? <>
            <label><span className="sr-only">重量 kg</span><input aria-label={`动作${index+1}组${number+1}重量`} type="number" inputMode="decimal" min={0} max={1000} step="0.001" className="w-full h-9 rounded-lg bg-surface-0 border border-border text-center text-xs" value={set.weight??''} onChange={e=>editExercise(index,item=>({...item,sets:item.sets.map((s,n)=>n===number?{...s,weight:e.target.value===''?undefined:Number(e.target.value)}:s)}))}/></label>
            <label><span className="sr-only">次数</span><input aria-label={`动作${index+1}组${number+1}次数`} type="number" inputMode="numeric" min={0} max={10000} step={1} className="w-full h-9 rounded-lg bg-surface-0 border border-border text-center text-xs" value={set.reps??''} onChange={e=>editExercise(index,item=>({...item,sets:item.sets.map((s,n)=>n===number?{...s,reps:e.target.value===''?undefined:Number(e.target.value)}:s)}))}/></label>
            <label><span className="sr-only">RPE</span><input aria-label={`动作${index+1}组${number+1}RPE`} type="number" inputMode="decimal" min={6} max={10} step="0.5" className="w-full h-9 rounded-lg bg-surface-0 border border-border text-center text-xs" value={set.rpe??''} onChange={e=>editExercise(index,item=>({...item,sets:item.sets.map((s,n)=>n===number?{...s,rpe:e.target.value===''?undefined:Number(e.target.value)}:s)}))}/></label>
            <button type="button" className={`h-9 w-8 rounded-lg inline-flex items-center justify-center transition ${set.completed?'bg-accent text-white shadow-xs':'bg-surface-0 border border-border text-muted'}`} aria-pressed={set.completed===true} aria-label={`动作${index+1}组${number+1}，切换为${set.completed?'未完成':'已完成'}`} title="点击切换完成 / 未完成" onClick={()=>editExercise(index,item=>({...item,sets:item.sets.map((s,n)=>n===number?{...s,completed:!s.completed}:s)}))}><Check size={14}/></button>
            <button type="button" className="h-9 w-8 rounded-lg bg-surface-2 text-red-400 inline-flex items-center justify-center" aria-label={`删除动作${index+1}组${number+1}`} onClick={()=>setRemoving({kind:'set',index,number})}><Trash2 size={14}/></button>
          </> : <><strong className="text-sm font-semibold text-center tabular-nums">{set.weight??'—'} kg × {set.reps??'—'}</strong><span className="text-xs text-muted text-right whitespace-nowrap">{set.rpe?`RPE ${set.rpe}`:set.completed?'✓':'未完成'}</span></>}
        </div>)}</div>
        {draft && <div className="pt-1"><button type="button" className="ui-secondary w-full min-h-9 text-xs" onClick={()=>editExercise(index,item=>{ const prev = item.sets.at(-1); return {...item,sets:[...item.sets,{id:crypto.randomUUID(),weight:prev?.weight,reps:prev?.reps,completed:true}]} })}><Plus size={14}/> 添加一组</button><p className="mt-1 text-xs text-muted">点击组号切换热身 / 正式 · 点击对勾切换完成状态</p></div>}
      </section>)}
      {draft && !rest && !current.aerobic && <button type="button" className="ui-secondary w-full" disabled={!workspace.exercises.length} onClick={()=>setPicking({})}><Plus size={16}/> 添加动作</button>}
      {(draft || current.notes) && <section className="ui-panel"><label className="history-field block text-sm text-secondary">备注{draft ? <textarea maxLength={2000} className="mt-2 w-full" value={current.notes??''} onChange={e=>change({notes:e.target.value})}/> : <p className="mt-2 whitespace-pre-wrap text-primary">{current.notes}</p>}</label></section>}
      {message && <p role="status" className="text-sm">{message}</p>}
      {!draft && row?.state === 'SYNCED' && <p className="text-xs text-secondary">已同步到账号</p>}
      {row?.error && <div role="alert" className="text-sm"><p>{row.state === 'CONFLICT' ? '其他设备已修改此记录，本次草稿已保留，请先导出备份核对。' : '暂未同步，本机修改已保留。请检查网络与登录状态。'}</p>{row.state !== 'CONFLICT' && <button type="button" className="ui-secondary mt-2" onClick={()=>{if(workspace.account)void retryTraining(workspace.account).catch(()=>setMessage('暂未连接，本机修改已保留'))}}>重试同步</button>}</div>}
      {/* 改动会自己落库，这里只剩「结束编辑」。 */}
      {draft && <button type="button" className="ui-primary w-full history-edit-done" disabled={saving} onClick={async ()=>{window.clearTimeout(timerRef.current); if (await saverRef.current?.flush()) { draftRef.current=null; setDraft(null); setSaveState('idle') }}}>完成</button>}
      <MotionLayer open={!!(draft && picking)} kind="picker" native={false}>{draft && picking && <ExercisePicker exercises={workspace.exercises} title={picking.index == null ? '添加动作' : '替换动作'} initialPart={workspace.exercises.find(item=>item.id===current.exercises[picking.index ?? current.exercises.length-1]?.exerciseId)?.bodyPart} onClose={()=>setPicking(null)} onSelect={item=>{
        if (picking.index == null) change({exercises:[...(draftRef.current ?? current).exercises,{id:crypto.randomUUID(),exerciseId:item.id,exerciseName:item.name,restSeconds:item.restSeconds,sets:[{id:crypto.randomUUID(),completed:true}]}]})
        else editExercise(picking.index,exercise=>({...exercise,exerciseId:item.id,exerciseName:item.name,restSeconds:item.restSeconds}))
        setPicking(null)
      }} />}</MotionLayer>
      {!current.finished && <Link className="ui-primary" to={`/session/${current.id}`}>继续训练</Link>}
    </div>
    <ConfirmDialog
      open={removing !== null}
      title={removing?.kind === 'exercise' ? `删除动作“${removing.name}”？` : removing?.kind === 'set' ? `删除动作 ${removing.index + 1} 的第 ${removing.number + 1} 组？` : ''}
      description="历史编辑是自动保存的，删除后这一项会立刻写入账号记录，无法撤销。"
      choices={removing ? [{ label: '删除', tone: 'danger' as const, onSelect: applyRemoval }] : []}
      onCancel={() => setRemoving(null)}
    />
    <SheetFrame
      open={posterUrl !== null}
      title="训练战报图"
      onClose={() => setPosterUrl(null)}
      footer={posterUrl ? (
        <button
          type="button"
          className="ui-primary w-full inline-flex items-center justify-center gap-1.5"
          onClick={() => downloadPoster(posterUrl, `gtworkout-${new Date(current.date).toISOString().slice(0, 10)}.png`)}
        >
          <Download size={15} /> 保存图片到本地
        </button>
      ) : undefined}
    >
      {posterUrl && (
        <div className="space-y-2.5">
          <p className="text-xs text-muted text-center">手机端可直接长按下方战报图保存或转发微信</p>
          <div className="rounded-2xl overflow-hidden border border-border bg-white shadow-sm">
            <img src={posterUrl} alt="训练战报图" className="w-full h-auto block" />
          </div>
        </div>
      )}
    </SheetFrame>
  </div>
}
