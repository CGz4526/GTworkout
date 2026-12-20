import Dexie, { type EntityTable } from 'dexie'
import type { Exercise, ExerciseRecord, WorkoutSession, WorkoutTemplate } from '../types'
import { liveWrite, type LiveSession, type LiveView } from '../api/workouts'
import { localDateKeyOf, toLocalDateKey, localNoonOf } from '../lib/date'
import { clampRestSeconds } from '../lib/rest'
import { MAX_WORKOUT_SECONDS } from '../lib/session'
import type { WeightOrigins } from '../lib/workoutEntry'

export type SyncState = 'PENDING' | 'SYNCING' | 'SYNCED' | 'AUTH_REQUIRED' | 'CONFLICT' | 'FAILED'
export interface AccountSession {
  id: string; session: WorkoutSession; version: number; revision: number; state: SyncState
  archived?: boolean; cancelled?: boolean; editorDeviceId: string; localDate: string; offset: number; error?: string; updatedAt?: string
  type?: LiveSession['type']; historyRevision?: boolean
}
export interface Intent { id: string; resourceId: string; kind: 'SESSION' | 'REVISION' | 'EXERCISE'; body: string; revision: number; attempts: number; nextAttemptAt: number; leaseUntil: number }
export interface AccountExercise extends Exercise { synced: boolean; intent: string; version?: number }
interface Meta { key: string; value: string }
export interface AccountResource {
  id: string; kind: 'TEMPLATE' | 'WEIGHT'; key: string; document: Record<string, unknown>
  version: number; revision: number; state: 'PENDING' | 'SYNCED' | 'CONFLICT'; error?: string
}
export interface ResourceIntent { id: string; revision: number; expectedVersion: number; document: Record<string, unknown>; blocked?: boolean }
export type AccountDatabase = Dexie & {
  sessions: EntityTable<AccountSession, 'id'>; exercises: EntityTable<AccountExercise, 'id'>
  outbox: EntityTable<Intent, 'id'>; meta: EntityTable<Meta, 'key'>
  resources: EntityTable<AccountResource, 'id'>; resourceOutbox: EntityTable<ResourceIntent, 'id'>
}
const databases = new Map<string, AccountDatabase>()
const editorTab = crypto.randomUUID()
interface EditorLease { owner: string; until: number }
function leaseValue(value: string | undefined): EditorLease | undefined {
  if (!value) return undefined
  try { return JSON.parse(value) as EditorLease } catch { throw new Error('本机编辑锁异常，请保留草稿并重新进入训练') }
}
export async function claimLocalEditor(account: string, id: string): Promise<boolean> {
  const database = accountDatabase(account)
  return database.transaction('rw', database.meta, async () => {
    const key = `editor:${id}`, lease = leaseValue((await database.meta.get(key))?.value), now = Date.now()
    if (lease && lease.owner !== editorTab && lease.until > now && lease.until < now + 60000) return false
    await database.meta.put({ key, value: JSON.stringify({ owner: editorTab, until: now + 20000 }) }); return true
  })
}
export async function renewLocalEditor(account: string, id: string): Promise<boolean> {
  const database = accountDatabase(account)
  return database.transaction('rw', database.meta, async () => {
    const key = `editor:${id}`, lease = leaseValue((await database.meta.get(key))?.value)
    if (lease?.owner !== editorTab) return false
    await database.meta.put({ key, value: JSON.stringify({ owner: editorTab, until: Date.now() + 20000 }) }); return true
  })
}
export async function releaseLocalEditor(account: string, id: string): Promise<void> {
  const database = accountDatabase(account)
  await database.transaction('rw', database.meta, async () => {
    const key = `editor:${id}`, lease = leaseValue((await database.meta.get(key))?.value)
    // Keep the last owner as a fencing marker. A suspended stale tab must not auto-reclaim writes.
    if (lease?.owner === editorTab) await database.meta.put({ key, value: JSON.stringify({ owner: editorTab, until: 0 }) })
  })
}
export function accountDatabase(account: string): AccountDatabase {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(account)) throw new Error('账号标识无效')
  let database = databases.get(account)
  if (!database) {
    database = new Dexie(`WorkoutAccount-${account}`) as AccountDatabase
    database.version(1).stores({ sessions: 'id,localDate,state', exercises: 'id', outbox: 'id,resourceId,nextAttemptAt', meta: 'key' })
    database.version(2).stores({ resources: 'id,kind,state', resourceOutbox: 'id' })
    databases.set(account, database)
  }
  return database
}
export async function deviceId(database: AccountDatabase): Promise<string> {
  return database.transaction('rw', database.meta, async () => {
    const old = await database.meta.get('deviceId')
    if (old) return old.value
    const value = crypto.randomUUID(); await database.meta.add({ key: 'deviceId', value }); return value
  })
}
export function ensureRecordIds(exercises: ExerciseRecord[]): ExerciseRecord[] {
  return exercises.map(ex => ({ ...ex, id: ex.id ?? crypto.randomUUID(), sets: ex.sets.map(set => ({ ...set, id: set.id ?? crypto.randomUUID() })) }))
}
export function toLive(row: AccountSession): LiveSession {
  const s = row.session
  return {
    id: s.id, type: row.type ?? s.trainingType ?? (s.aerobic ? 'AEROBIC' : s.templateName === '休息日' && !s.exercises.length ? 'REST' : 'STRENGTH'),
    status: row.cancelled ? 'CANCELLED' : s.finished ? 'COMPLETED' : 'ACTIVE',
    occurredAt: s.date, localDate: row.localDate, utcOffsetMinutes: row.offset, durationSeconds: Math.max(0, Math.round(s.duration)),
    startedAt: s.startTime ? new Date(s.startTime).toISOString() : undefined, templateName: s.templateName?.trim() || undefined,
    notes: s.notes?.trim() || undefined, diet: s.diet, distanceKm: s.aerobic ? s.distance : undefined,
    exercises: s.exercises.map(ex => ({ id: ex.id!, exerciseId: ex.exerciseId, exerciseName: ex.exerciseName.trim(),
      restSeconds: clampRestSeconds(ex.restSeconds), sets: ex.sets.map(set => ({ id: set.id!, weightKg: set.weight, reps: set.reps,
        completed: set.completed, warmup: set.warmup === true, rpe: set.rpe })) })),
  }
}
export function validateLive(session: LiveSession): void {
  const text = (value: string | undefined, max: number) => value === undefined || (value.trim().length > 0 && [...value].length <= max)
  const decimal = (value: number | undefined, max: number) => value === undefined || (Number.isFinite(value) && value >= 0 && value <= max && Math.round(value * 1000) / 1000 === value)
  if (!text(session.templateName, 100) || !text(session.notes, 2000)) throw new Error('训练名称最多100字，备注最多2000字')
  if (!Number.isInteger(session.durationSeconds) || session.durationSeconds < 0 || session.durationSeconds > 604800 || !decimal(session.distanceKm, 10000)) throw new Error('请检查训练时长与距离')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(session.localDate) || !Number.isFinite(Date.parse(session.occurredAt))) throw new Error('训练日期无效')
  if (session.exercises.length > 100 || session.exercises.reduce((count, ex) => count + ex.sets.length, 0) > 2000) throw new Error('训练动作或组数超过单次限制')
  for (const ex of session.exercises) {
    if (!text(ex.exerciseName, 100) || ex.sets.length > 100) throw new Error('动作名称或组数超过限制')
    for (const set of ex.sets) {
      if (!decimal(set.weightKg, 1000) || (set.reps !== undefined && (!Number.isInteger(set.reps) || set.reps < 0 || set.reps > 10000))) throw new Error('重量需为0–1000且最多3位小数，次数需为0–10000的整数')
      if (set.rpe !== undefined && (!Number.isFinite(set.rpe) || set.rpe < 6 || set.rpe > 10 || !Number.isInteger(set.rpe * 2))) throw new Error('RPE需为6–10，步长0.5')
    }
  }
}
export function fromLive(view: LiveView): WorkoutSession {
  const s = view.session
  return { id: s.id, trainingType: s.type, date: s.occurredAt, templateName: s.templateName ?? (s.type === 'REST' ? '休息日' : undefined),
    duration: s.durationSeconds, finished: s.status !== 'ACTIVE', startTime: s.startedAt ? Date.parse(s.startedAt) : undefined,
    aerobic: s.type === 'AEROBIC', distance: s.distanceKm, notes: s.notes, diet: s.diet,
    exercises: s.exercises.map(ex => ({ id: ex.id, exerciseId: ex.exerciseId, exerciseName: ex.exerciseName, restSeconds: ex.restSeconds,
      sets: ex.sets.map(set => ({ id: set.id, weight: set.weightKg, reps: set.reps, completed: set.completed, warmup: set.warmup, rpe: set.rpe })) })) }
}
export async function createAccountSession(account: string, session: WorkoutSession): Promise<void> {
  const database = accountDatabase(account), device = await deviceId(database)
  session = { ...session, exercises: ensureRecordIds(session.exercises) }
  await database.transaction('rw', database.sessions, database.outbox, database.meta, async () => {
    if (await database.sessions.count() >= 10000 || await database.outbox.count() >= 1000) throw new Error('本机账号缓存已满，请先同步并导出')
    const active = await database.sessions.filter(row => !row.cancelled && !row.session.finished).first()
    if (!session.finished && active) throw new Error('请先完成已有账号训练')
    const row: AccountSession = { id: session.id, session, version: 0, revision: 1, state: 'PENDING', editorDeviceId: device,
      localDate: localDateKeyOf(session.date), offset: -new Date(session.date).getTimezoneOffset() }
    await database.sessions.add(row); await queue(database, row)
  })
}
export async function addAccountExercise(account: string, exercise: Exercise): Promise<void> {
  if (!exercise.name.trim() || [...exercise.name.trim()].length > 100 || !exercise.bodyPart.trim() || [...exercise.bodyPart].length > 32) throw new Error('动作名称需为1–100字，部位需为1–32字')
  const database = accountDatabase(account)
  const body = JSON.stringify({ mutationId: crypto.randomUUID(), id: exercise.id, name: exercise.name.trim(), bodyPart: exercise.bodyPart, restSeconds: clampRestSeconds(exercise.restSeconds) })
  await database.transaction('rw', database.exercises, database.outbox, async () => {
    if (await database.outbox.count() >= 1000) throw new Error('待同步队列已满')
    await database.exercises.add({ ...exercise, synced: false, intent: body })
    await database.outbox.add({ id: JSON.parse(body).mutationId, resourceId: exercise.id, kind: 'EXERCISE', body, revision: 0, attempts: 0, nextAttemptAt: 0, leaseUntil: 0 })
  })
}
export async function editAccountExercise(account: string, id: string, patch: Pick<Exercise, 'name' | 'bodyPart' | 'restSeconds'>): Promise<void> {
  const database = accountDatabase(account)
  await database.transaction('rw', database.exercises, database.outbox, async () => {
    const old = await database.exercises.get(id)
    if (!old || old.archived) throw new Error('未找到可编辑动作')
    if (!old.synced || await database.outbox.where('resourceId').equals(id).count()) throw new Error('动作正在同步，请稍后编辑')
    const mutationId = crypto.randomUUID()
    const body = JSON.stringify({ mutationId, id, ...patch, restSeconds: clampRestSeconds(patch.restSeconds), expectedVersion: old.version ?? 1 })
    await database.exercises.put({ ...old, ...patch, synced: false, intent: body })
    await database.outbox.add({ id: mutationId, resourceId: id, kind: 'EXERCISE', body, revision: 0, attempts: 0, nextAttemptAt: 0, leaseUntil: 0 })
  })
}
async function queue(database: AccountDatabase, row: AccountSession): Promise<void> {
  const live = toLive(row)
  validateLive(live)
  // At most one frozen intent per session; later edits stay in row.session until acknowledgement.
  if (await database.outbox.where('resourceId').equals(row.id).count()) return
  const id = crypto.randomUUID()
  const body = JSON.stringify({ mutationId: id, deviceId: row.editorDeviceId, expectedVersion: row.version, session: live })
  if (new TextEncoder().encode(body).length > 1024 * 1024) throw new Error('训练内容过大，尚未保存')
  await database.outbox.add({ id, resourceId: row.id, kind: row.historyRevision ? 'REVISION' : 'SESSION', body, revision: row.revision, attempts: 0, nextAttemptAt: 0, leaseUntil: 0 })
}
export async function reviseAccountSession(account: string, id: string, expectedVersion: number, expectedRevision: number, patch: Partial<WorkoutSession>): Promise<AccountSession> {
  const database = accountDatabase(account), device = await deviceId(database)
  return database.transaction('rw', database.sessions, database.outbox, async () => {
    const row = await database.sessions.get(id)
    if (!row || !row.session.finished || row.cancelled || row.archived || row.version < 1) throw new Error('请等待训练同步完成后再编辑历史')
    if (row.version !== expectedVersion || row.revision !== expectedRevision || row.state === 'CONFLICT') throw new Error('此记录已发生变化，当前输入已保留，请核对最新记录')
    row.type = toLive(row).type
    // History entry records work already done; only newly introduced stable set IDs default to complete.
    // Existing unfinished sets must remain unfinished, and active-workout writes use a separate path.
    const existingSets = new Set(row.session.exercises.flatMap(exercise => exercise.sets.map(set => set.id)))
    const revised = ensureRecordIds(patch.exercises ?? row.session.exercises).map(exercise => ({...exercise,
      sets: exercise.sets.map(set => existingSets.has(set.id)
        ? set
        : {...set,completed:typeof set.completed==='boolean'?set.completed:true}),
    }))
    row.session = { ...row.session, ...patch, id: row.id, finished: true, exercises: revised }
    row.localDate = localDateKeyOf(row.session.date)
    row.offset = -new Date(row.session.date).getTimezoneOffset()
    row.editorDeviceId = device; row.historyRevision = true; row.revision++; row.state = 'PENDING'; row.error = undefined
    await queue(database,row); await database.sessions.put(row)
    return row
  })
}
export async function patchAccountSession(account: string, id: string, patch: Partial<WorkoutSession>, cancel = false): Promise<void> {
  const database = accountDatabase(account), device = await deviceId(database)
  await database.transaction('rw', database.sessions, database.outbox, database.meta, async () => {
    const row = await database.sessions.get(id)
    if (!row) throw new Error('未找到账号训练')
    if (row.editorDeviceId !== device) throw new Error('请在原设备编辑训练')
    if (row.session.finished || row.cancelled) throw new Error('首版已结束的账号训练只读')
    if (row.state === 'CONFLICT') throw new Error('训练存在云端冲突，请先保留草稿并处理')
    const key = `editor:${id}`, editor = leaseValue((await database.meta.get(key))?.value)
    if (editor && editor.owner !== editorTab) throw new Error('其他标签页已接管编辑，请重新进入训练读取最新内容')
    if (!editor) await database.meta.put({ key, value: JSON.stringify({ owner: editorTab, until: Date.now() + 20000 }) })
    let nextStartTime = patch.startTime ?? row.session.startTime
    const origKey = `original-start:${id}`
    if (patch.finished) {
      const savedOrig = (await database.meta.get(origKey))?.value
      if (savedOrig) {
        const parsed = Number(savedOrig)
        if (Number.isFinite(parsed) && parsed > 0) nextStartTime = parsed
        await database.meta.delete(origKey)
      }
    } else if (cancel) {
      await database.meta.delete(origKey)
    }
    row.session = {
      ...row.session,
      ...patch,
      ...(nextStartTime !== undefined ? { startTime: nextStartTime } : {}),
      exercises: ensureRecordIds(patch.exercises ?? row.session.exercises),
    }
    row.cancelled = cancel; row.revision++; row.state = row.state === 'AUTH_REQUIRED' ? 'AUTH_REQUIRED' : 'PENDING'; row.error = undefined
    // Never create CANCELLED: if creation is pending, first resolve it, then cancel with returned version.
    await database.sessions.put(row); await queue(database, row)
  })
}

/** Reopen a completed training session in place so time, exercises, sets, and completion states continue seamlessly. */
export async function resumeAccountSession(account: string, id: string): Promise<string> {
  const database = accountDatabase(account), device = await deviceId(database)
  const snapshot = await database.transaction('r', database.sessions, async () => {
    const active = await database.sessions.filter(r => !r.cancelled && !r.archived && !r.session.finished && r.id !== id).first()
    if (active) throw new Error('已有进行中的训练，请先在首页结束当前训练')
    const row = await database.sessions.get(id)
    if (!row || row.cancelled || row.archived) throw new Error('未找到这条训练')
    if (toLive(row).type === 'REST') throw new Error('休息日无法继续训练')
    if (!row.session.finished) return { alreadyActive: true as const, row }
    if (row.state !== 'SYNCED' || row.version < 1) throw new Error('请等待原记录同步完成后再继续训练')
    return { alreadyActive: false as const, row }
  })
  if (snapshot.alreadyActive) return id
  const { row } = snapshot
  const savedSeconds = Math.max(0, Math.floor(row.session.duration || 0))
  const resumeSeconds = Math.min(savedSeconds, Math.max(0, MAX_WORKOUT_SECONDS - 60))
  const startedAt = new Date(Date.now() - resumeSeconds * 1000).toISOString()
  // Preserve the very first start time so finishing after a resume never shifts the recorded workout time window.
  const origKey = `original-start:${id}`
  const existingOrig = (await database.meta.get(origKey))?.value
  const firstStartMs = row.session.startTime ?? Date.parse(row.session.date)
  if (!existingOrig && Number.isFinite(firstStartMs) && firstStartMs > 0) {
    await database.meta.put({ key: origKey, value: String(firstStartMs) })
  }
  let view: LiveView
  try {
    view = await liveWrite<LiveView>(
      `/workout-sessions/${encodeURIComponent(id)}/reopen`,
      'POST',
      JSON.stringify({ expectedVersion: row.version, deviceId: device, startedAt }),
      account,
    )
  } catch (err) {
    if (!existingOrig) await database.meta.delete(origKey).catch(() => {})
    throw err
  }
  await database.transaction('rw', database.sessions, database.outbox, async () => {
    for (const intent of await database.outbox.where('resourceId').equals(id).toArray()) {
      await database.outbox.delete(intent.id)
    }
    const existing = await database.sessions.get(id)
    await database.sessions.put({
      id: view.session.id,
      session: fromLive(view),
      version: view.version,
      revision: (existing?.revision ?? row.revision) + 1,
      state: 'SYNCED',
      archived: view.archived,
      cancelled: false,
      editorDeviceId: view.editorDeviceId,
      localDate: view.session.localDate,
      offset: view.session.utcOffsetMinutes,
      type: view.session.type,
      historyRevision: false,
      updatedAt: view.updatedAt,
      error: undefined,
    })
  })
  return id
}
export async function acknowledge(account: string, intent: Intent, view: LiveView): Promise<void> {
  const database = accountDatabase(account)
  await database.transaction('rw', database.sessions, database.outbox, async () => {
    const row = await database.sessions.get(intent.resourceId)
    if (!row || row.archived || row.version > view.version || !(await database.outbox.get(intent.id))) return
    if (view.session.id !== row.id || view.editorDeviceId !== row.editorDeviceId) throw new Error('训练响应身份不一致')
    await database.outbox.delete(intent.id)
    row.version = view.version; row.updatedAt = view.updatedAt
    if (row.revision === intent.revision) { row.state = 'SYNCED'; row.error = undefined }
    else { row.state = 'PENDING'; await queue(database, row) }
    await database.sessions.put(row)
  })
}
export async function cacheLive(account: string, view: LiveView): Promise<void> {
  const database = accountDatabase(account)
  await database.transaction('rw', database.sessions, database.outbox, async () => {
    const old = await database.sessions.get(view.session.id)
    if (old && old.version > view.version) return
    if (old && old.state !== 'SYNCED') {
      if (view.archived) {
        await database.sessions.update(old.id, { archived: true, state: 'CONFLICT', error: 'SESSION_ARCHIVED' })
        for (const intent of await database.outbox.where('resourceId').equals(old.id).toArray()) await database.outbox.update(intent.id, { attempts: 6, leaseUntil: 0 })
      }
      return
    }
    const session = fromLive(view)
    if (view.session.status === 'ACTIVE' && old?.editorDeviceId === view.editorDeviceId && old.session.restEndTime && old.session.restEndTime > Date.now()) session.restEndTime = old.session.restEndTime
    await database.sessions.put({ id: view.session.id, session, version: view.version, revision: old?.revision ?? 0,
      state: 'SYNCED', archived: view.archived === true, type: view.session.type, cancelled: view.session.status === 'CANCELLED', editorDeviceId: view.editorDeviceId, localDate: view.session.localDate, offset: view.session.utcOffsetMinutes, updatedAt: view.updatedAt })
  })
}
/** Rest is device-local UI state, excluded from the training DTO and mutation queue. */
export async function updateAccountRest(account: string, id: string, end: number | undefined, syncPush = true): Promise<void> {
  if (end !== undefined && (!Number.isFinite(end) || end < 0)) throw new Error('休息结束时间无效')
  const database = accountDatabase(account), device = await deviceId(database)
  await database.transaction('rw', database.sessions, database.meta, async () => {
    const row = await database.sessions.get(id)
    if (!row || row.session.finished || row.cancelled || row.state === 'CONFLICT' || row.editorDeviceId !== device) throw new Error('此训练当前不可调整休息')
    const lease = leaseValue((await database.meta.get(`editor:${id}`))?.value)
    if (lease && lease.owner !== editorTab && lease.until > Date.now()) throw new Error('请在正在编辑训练的标签页调整休息')
    await database.sessions.put({ ...row, session: { ...row.session, restEndTime: end } })
  })
  // Backend notifications are independent of durable local training writes.
  if (syncPush) void import('../api/restPush').then(module => module.updateRestPush(account,id,end)).catch(() => {})
}
async function readWeightOrigins(database: AccountDatabase, id: string): Promise<WeightOrigins> {
  const value = (await database.meta.get(`weight-origins:${id}`))?.value
  if (!value) return {}
  const parsed: unknown = JSON.parse(value)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('重量来源缓存异常，请保留训练草稿')
  return Object.fromEntries(Object.entries(parsed).filter(([,value]) => value === 'auto' || value === 'manual' || value === 'blank')) as WeightOrigins
}
export interface WorkoutStorage {
  weightOrigins?: { get(id: string): Promise<WeightOrigins>; put(id: string, value: WeightOrigins): Promise<void> }
  rest?: { set(id: string, end: number | undefined): Promise<void> }
  sessions: { get(id: string): Promise<WorkoutSession | undefined>; add(session: WorkoutSession): Promise<unknown>; update(id: string, patch: Partial<WorkoutSession>): Promise<unknown>; delete(id: string): Promise<unknown>; toArray(): Promise<WorkoutSession[]> }
  exercises: { get(id: string): Promise<Exercise | undefined>; toArray(): Promise<Exercise[]>; add(ex: Exercise): Promise<unknown> }
  templates: { get(id: string): Promise<WorkoutTemplate | undefined> }
}

/**
 * 账号模式自动补休息日：从第一条记录到昨天，所有没有记录的日期都补一条 REST。
 *
 * 与本地模式的 `ensureAutoRestDay`（只补昨天）不同，账号模式需要补全所有缺失日期，
 * 因为趋势 bitmap、历史列表、月历等视图都需要完整的日期序列才能正确渲染休息标记。
 * 但今天还没过完，不提前给今天加休息日——等明天打开 App 时再补。
 *
 * 幂等：已有记录的日期跳过；补完后下次调用发现都有记录了，不会再补。
 * 日期存本地正午（见 lib/date），不会因为时区滑到前一天。
 */
export async function ensureAccountRestDays(account: string): Promise<number> {
  const database = accountDatabase(account)
  const device = await deviceId(database)
  const rows = await database.sessions.toArray()

  // 1. 清理历史遗留的非 UUID 格式 `rest-YYYY-MM-DD` 未同步脏记录（它们会被服务端 400 拒绝并导致主页红点）
  const legacyInvalidIds = rows
    .filter(row => row.id.startsWith('rest-') && !row.version)
    .map(row => row.id)
  if (legacyInvalidIds.length > 0) {
    await database.transaction('rw', database.sessions, database.outbox, async () => {
      for (const badId of legacyInvalidIds) {
        await database.sessions.delete(badId)
        for (const intent of await database.outbox.where('resourceId').equals(badId).toArray()) {
          await database.outbox.delete(intent.id)
        }
      }
    })
  }

  const freshRows = legacyInvalidIds.length > 0 ? await database.sessions.toArray() : rows
  const activeRows = freshRows.filter(row => !row.cancelled && !row.archived)

  // 2. 自动清理「当天已有力量或有氧训练」的多余休息日记录（例如后续补录了训练）
  const trainedDates = new Set(
    activeRows
      .filter(row => row.type !== 'REST' && row.session.trainingType !== 'REST')
      .map(row => localDateKeyOf(row.session.date))
      .filter(Boolean),
  )
  const redundantRestRows = activeRows.filter(row => {
    const isRest = row.type === 'REST' || row.session.trainingType === 'REST'
    if (!isRest) return false
    const key = localDateKeyOf(row.session.date)
    return Boolean(key && trainedDates.has(key))
  })
  if (redundantRestRows.length > 0) {
    for (const restRow of redundantRestRows) {
      if (!restRow.version) {
        await database.transaction('rw', database.sessions, database.outbox, async () => {
          await database.sessions.delete(restRow.id)
          for (const intent of await database.outbox.where('resourceId').equals(restRow.id).toArray()) {
            await database.outbox.delete(intent.id)
          }
        })
      } else {
        await patchAccountSession(account, restRow.id, {}, true).catch(() => {})
      }
    }
  }

  const cleanedRows = redundantRestRows.length > 0
    ? (await database.sessions.toArray()).filter(row => !row.cancelled && !row.archived)
    : activeRows

  // 找第一条已完成记录的日期作为起点
  const firstFinished = cleanedRows
    .filter(row => row.session.finished && localDateKeyOf(row.session.date))
    .sort((a, b) => localDateKeyOf(a.session.date).localeCompare(localDateKeyOf(b.session.date)))[0]
  if (!firstFinished) return 0

  const startKey = localDateKeyOf(firstFinished.session.date)
  const today = new Date()
  // 只补到昨天：今天还没过完，不应该提前给今天加休息日。
  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)
  const endKey = toLocalDateKey(yesterday)
  if (!startKey || !endKey || startKey > endKey) return 0

  // 收集已有记录的日期集合
  const existingDates = new Set(cleanedRows.map(row => localDateKeyOf(row.session.date)).filter(Boolean))

  // 遍历从 startKey 到 endKey 的每一天，补缺失的（使用标准 UUID 以正常同步云端）
  let added = 0
  const current = new Date(localNoonOf(startKey))
  const end = new Date(localNoonOf(endKey))
  while (current <= end) {
    const key = toLocalDateKey(current)
    if (key && !existingDates.has(key)) {
      const id = crypto.randomUUID()
      const session: WorkoutSession = {
        id, templateName: '休息日', date: localNoonOf(key).toISOString(),
        duration: 0, exercises: [], finished: true, aerobic: false, trainingType: 'REST',
      }
      const row: AccountSession = {
        id, session, version: 0, revision: 1, state: 'PENDING', editorDeviceId: device,
        localDate: key, offset: -new Date(session.date).getTimezoneOffset(), type: 'REST',
      }
      await database.transaction('rw', database.sessions, database.outbox, async () => {
        await database.sessions.add(row)
        await queue(database, row)
      })
      added++
    }
    current.setDate(current.getDate() + 1)
  }
  return added
}

const storages = new Map<string, WorkoutStorage>()
export function accountStorage(account: string): WorkoutStorage {
  let storage = storages.get(account)
  if (!storage) {
    const database = accountDatabase(account)
    storage = { weightOrigins: {
      get: id => readWeightOrigins(database, id),
      put: async (id, value) => { await database.meta.put({ key: `weight-origins:${id}`, value: JSON.stringify(value) }) },
    }, rest: { set: (id, end) => updateAccountRest(account, id, end) }, sessions: {
      add: session => createAccountSession(account, session),
      // 已放弃 / 已归档的训练不能再被当成进行中的训练读出来：
      // 否则从历史里的旧链接或浏览器后退还能进入一场已经取消的训练继续编辑。
      get: async id => { const row = await database.sessions.get(id); return row && !row.cancelled && !row.archived ? row.session : undefined },
      update: (id, patch) => patchAccountSession(account, id, patch), delete: id => patchAccountSession(account, id, {}, true),
      toArray: async () => (await database.sessions.toArray()).filter(r => !r.cancelled && !r.archived).map(r => r.session),
    }, exercises: { get: id => database.exercises.get(id), toArray: async () => (await database.exercises.toArray()).filter(ex => !ex.archived), add: ex => addAccountExercise(account, ex) },
    templates: { get: async () => undefined } }
    storages.set(account, storage)
  }
  return storage
}
