import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'

// Execute real repository and synchronizer over isolated in-memory IndexedDB.
// No browser, project database, network or model requests.
function load(path, dependencies) {
  const code = ts.transpileModule(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const module = { exports: {} }
  vm.runInNewContext(code, { module, exports: module.exports, crypto, TextEncoder, Date, console,
    navigator: { onLine: true }, require: name => {
      if (!(name in dependencies)) throw new Error(`Unexpected import ${name}`)
      return dependencies[name]
    } }, { filename: path })
  return module.exports
}
const types = load('src/types/index.ts', {})
const rest = load('src/lib/rest.ts', { '../types': types })
const dates = load('src/lib/date.ts', {})
const setMod = load('src/lib/set.ts', { '../types': types })
const sessions = load('src/lib/session.ts', { '../types': types, './set': setMod })
const mockWorkouts = {
  liveWrite: async (path, _method, body) => {
    const match = /^\/workout-sessions\/([^/]+)\/reopen$/.exec(path)
    if (!match) throw new Error(`Unexpected liveWrite ${path}`)
    const id = decodeURIComponent(match[1])
    const payload = JSON.parse(body)
    const row = await mockWorkouts.lookup(id)
    return {
      session: { ...row.session, status: 'ACTIVE', startedAt: payload.startedAt, finishedAt: null },
      version: payload.expectedVersion + 1,
      editorDeviceId: payload.deviceId,
      updatedAt: new Date().toISOString(),
      archived: false,
    }
  },
  lookup: async () => { throw new Error('mockWorkouts.lookup not configured') },
}
const data = load('src/data/accountTraining.ts', { dexie: { __esModule: true, default: Dexie }, '../lib/date': dates, '../lib/rest': rest, '../lib/session': sessions, '../api/workouts': mockWorkouts })
const a = crypto.randomUUID(), b = crypto.randomUUID()
const dbA = data.accountDatabase(a), dbB = data.accountDatabase(b)
let peerDatabase, timerDatabase, peerTimerDatabase
const makeSession = (id = crypto.randomUUID()) => ({ id, date: '2026-10-16T02:00:00.000Z', duration: 0, startTime: Date.now(),
  finished: false, templateName: '合成训练', exercises: [] })
const ack = (intent, version) => ({ session: JSON.parse(intent.body).session, version, editorDeviceId: JSON.parse(intent.body).deviceId, updatedAt: new Date().toISOString() })
let checks = 0
function pass(label) { checks++; console.log(`PASS ${checks}: ${label}`) }
try {
  const archivedId = crypto.randomUUID()
  const archivedView = { session: { id: archivedId, type: 'REST', status: 'COMPLETED', occurredAt: '2026-10-16T02:00:00Z', localDate: '2026-10-16', utcOffsetMinutes: 480, durationSeconds: 0, exercises: [] }, version: 1, editorDeviceId: crypto.randomUUID(), updatedAt: new Date().toISOString() }
  await data.cacheLive(a, archivedView)
  await data.cacheLive(a, { ...archivedView, archived: true, version: 2 })
  assert.equal((await data.accountStorage(a).sessions.toArray()).some(row => row.id === archivedId), false)
  await data.cacheLive(a, archivedView)
  assert.equal((await dbA.sessions.get(archivedId)).archived, true)
  const pendingId = crypto.randomUUID()
  await data.createAccountSession(b, { ...makeSession(pendingId), finished: true })
  await data.cacheLive(b, { ...archivedView, session: { ...archivedView.session, id: pendingId }, archived: true, version: 2 })
  assert.equal((await dbB.sessions.get(pendingId)).state, 'CONFLICT')
  assert.equal((await dbB.outbox.where('resourceId').equals(pendingId).first()).attempts, 6)
  // These isolated fixtures are not shared with the following scenarios.
  await dbB.outbox.where('resourceId').equals(pendingId).delete()
  await dbB.sessions.delete(pendingId)
  await dbA.sessions.delete(archivedId)
  pass('archive tombstones hide across devices, resist stale refresh, and fence pending drafts')
  const s = makeSession()
  await data.createAccountSession(a, s)
  const frozen = await dbA.outbox.toCollection().first()
  assert.equal(JSON.parse(frozen.body).expectedVersion, 0)
  await data.patchAccountSession(a, s.id, { notes: '发送中追加的备注' })
  assert.equal((await dbA.outbox.get(frozen.id)).body, frozen.body)
  pass('local document and frozen intent persist; editing never changes an in-flight body')
  await data.acknowledge(a, frozen, ack(frozen, 1))
  const next = await dbA.outbox.toCollection().first()
  assert.equal(JSON.parse(next.body).expectedVersion, 1)
  assert.equal(JSON.parse(next.body).session.notes, '发送中追加的备注')
  assert.equal((await dbA.sessions.get(s.id)).state, 'PENDING')
  pass('late acknowledgement preserves newer local input and queues the next version')
  await data.cacheLive(a, ack(frozen, 1))
  assert.equal((await dbA.sessions.get(s.id)).session.notes, '发送中追加的备注')
  pass('cloud refresh cannot overwrite pending input')
  await data.acknowledge(a, next, ack(next, 2))
  assert.equal((await dbA.sessions.get(s.id)).state, 'SYNCED')
  assert.equal(await dbA.outbox.count(), 0)
  await data.patchAccountSession(a, s.id, { finished: true, duration: 120 })
  const finished = await dbA.outbox.toCollection().first()
  assert.equal(JSON.parse(finished.body).session.status, 'COMPLETED')
  await data.acknowledge(a, finished, ack(finished, 3))
  await assert.rejects(data.patchAccountSession(a, s.id, { notes: '不能改已完成训练' }), /只读/)
  pass('completion is durable; first version forbids editing a terminal session')
  assert.equal(await dbB.sessions.count(), 0)
  assert.notEqual(await data.deviceId(dbA), await data.deviceId(dbB))
  pass('accounts have independent caches and device identities')
  const ex = { exerciseId: crypto.randomUUID(), exerciseName: '深蹲', sets: [{ completed: false }] }
  const identified = data.ensureRecordIds([ex])
  const repeated = data.ensureRecordIds(identified)
  assert.equal(identified[0].id, repeated[0].id)
  assert.equal(identified[0].sets[0].id, repeated[0].sets[0].id)
  pass('exercise record and set IDs remain stable through edits')
  const cancelled = makeSession()
  await data.createAccountSession(b, cancelled)
  const creation = await dbB.outbox.toCollection().first()
  await data.patchAccountSession(b, cancelled.id, {}, true)
  assert.equal(JSON.parse(creation.body).session.status, 'ACTIVE')
  await data.acknowledge(b, creation, ack(creation, 1))
  const cancellation = await dbB.outbox.toCollection().first()
  assert.equal(JSON.parse(cancellation.body).session.status, 'CANCELLED')
  assert.equal(JSON.parse(cancellation.body).expectedVersion, 1)
  await data.acknowledge(b, cancellation, ack(cancellation, 2))
  pass('cancellation resolves creation before sending a versioned cancellation')

  class CloudError extends Error { constructor(status, code) { super(code); this.status = status; this.code = code } }
  let generation = 0, loggedIn = a, failOnce = true, calls = 0
  const seen = new Map()
  const api = {
    liveWrite: async (path, method, body, account) => {
      assert.equal(account, a)
      const parsed = JSON.parse(body)
      if (path === '/exercises') return { id: parsed.id }
      calls++
      let result = seen.get(parsed.mutationId)
      if (!result) { result = { session: parsed.session, version: parsed.expectedVersion + 1, editorDeviceId: parsed.deviceId, updatedAt: new Date().toISOString() }; seen.set(parsed.mutationId, result) }
      if (failOnce) { failOnce = false; throw new Error('synthetic lost response after server commit') }
      return result
    }, liveRead: async () => ({ items: [], nextCursor: null }),
  }
  const sync = load('src/sync/trainingSync.ts', {
    '../api/cloud': { CloudError, currentUser: async () => loggedIn ? { id: loggedIn } : null },
    '../api/cloudSession': { cloudSessionTicket: () => generation, isCloudSessionCurrent: ticket => generation === ticket, invalidateCloudSession: () => { generation++ } },
    '../api/workouts': api, '../data/accountTraining': data,
  })
  const lost = makeSession()
  await data.createAccountSession(a, lost)
  await sync.syncTraining(a)
  assert.equal((await dbA.sessions.get(lost.id)).state, 'PENDING')
  await sync.retryTraining(a)
  assert.equal((await dbA.sessions.get(lost.id)).state, 'SYNCED')
  assert.equal(seen.size, 1); assert.equal(calls, 2)
  pass('actual synchronizer retries the same mutation after a lost response')
  const blocked = makeSession()
  await data.patchAccountSession(a, lost.id, { finished: true, duration: 60 })
  await sync.syncTraining(a)
  await data.createAccountSession(a, blocked)
  loggedIn = b; generation++
  const before = calls
  await sync.syncTraining(a)
  assert.equal(calls, before)
  assert.equal((await dbA.sessions.get(blocked.id)).state, 'PENDING')
  pass('switching server identity never uploads account A records under account B')
  const otherDevice = { ...ack((await dbA.outbox.toCollection().first()), 1), editorDeviceId: crypto.randomUUID() }
  await data.cacheLive(b, otherDevice)
  await assert.rejects(data.patchAccountSession(b, blocked.id, { notes: 'other device' }), /原设备/)
  pass('remote active sessions are viewable but cannot be edited on another device')
  await data.cacheLive(b, { ...otherDevice, version: 2, session: { ...otherDevice.session, status: 'CANCELLED' } })
  assert.equal((await dbB.sessions.get(blocked.id)).cancelled, true)
  assert.equal((await data.accountStorage(b).sessions.toArray()).some(s => s.id === blocked.id), false)
  pass('remote cancellation hides cached active history instead of leaving a ghost workout')
  const beforeInvalid = await dbB.sessions.count()
  await assert.rejects(data.createAccountSession(b, { ...makeSession(), finished: true, exercises: [{ exerciseId: crypto.randomUUID(), exerciseName: '合成动作', sets: [{ weight: -1, reps: 10, completed: true }] }] }), /重量/)
  assert.equal(await dbB.sessions.count(), beforeInvalid)
  pass('invalid completed entry rolls back local data and intent atomically, leaving the form editable')
  const peerData = load('src/data/accountTraining.ts', { dexie: { __esModule: true, default: Dexie }, '../lib/date': dates, '../lib/rest': rest, '../lib/session': sessions, '../api/workouts': mockWorkouts })
  peerDatabase = peerData.accountDatabase(a)
  assert.equal(await data.claimLocalEditor(a, blocked.id), true)
  assert.equal(await peerData.claimLocalEditor(a, blocked.id), false)
  await data.releaseLocalEditor(a, blocked.id)
  assert.equal(await peerData.claimLocalEditor(a, blocked.id), true)
  await peerData.patchAccountSession(a, blocked.id, { notes: '新标签页修改' })
  await peerData.releaseLocalEditor(a, blocked.id)
  await assert.rejects(data.patchAccountSession(a, blocked.id, { notes: '旧标签页过期内容' }), /其他标签页/)
  assert.equal((await dbA.sessions.get(blocked.id)).session.notes, '新标签页修改')
  pass('local editor lease fences suspended tabs even after the new editor releases its lease')
  const terminal = await dbA.sessions.get(s.id)
  await data.reviseAccountSession(a,s.id,terminal.version,terminal.revision,{duration:245,notes:'修订历史'})
  const revision = await dbA.outbox.where('resourceId').equals(s.id).first()
  assert.equal(revision.kind,'REVISION')
  assert.equal(JSON.parse(revision.body).session.durationSeconds,245)
  await assert.rejects(data.reviseAccountSession(a,s.id,terminal.version,terminal.revision,{duration:1}),/发生变化/)
  await data.acknowledge(a,revision,ack(revision,4))
  assert.equal((await dbA.sessions.get(s.id)).session.duration,245)
  assert.equal((await dbA.sessions.get(s.id)).state,'SYNCED')
  pass('completed history revisions persist independently and reject stale local editors')
  const restId=crypto.randomUUID()
  await data.cacheLive(b,{version:1,editorDeviceId:crypto.randomUUID(),updatedAt:new Date().toISOString(),session:{id:restId,type:'REST',status:'COMPLETED',occurredAt:'2026-10-16T02:00:00Z',localDate:'2026-10-16',utcOffsetMinutes:480,durationSeconds:0,templateName:'休息日',exercises:[]}})
  const restRow=await dbB.sessions.get(restId)
  await data.reviseAccountSession(b,restId,1,restRow.revision,{templateName:'恢复日'})
  assert.equal(JSON.parse((await dbB.outbox.where('resourceId').equals(restId).first()).body).session.type,'REST')
  pass('cross-device rest history keeps its original type after renaming')
  const timerAccount=crypto.randomUUID()
  timerDatabase=data.accountDatabase(timerAccount); peerTimerDatabase=peerData.accountDatabase(timerAccount)
  const resting=makeSession()
  await data.createAccountSession(timerAccount,resting)
  const restIntent=await timerDatabase.outbox.where('resourceId').equals(resting.id).first()
  await data.acknowledge(timerAccount,restIntent,ack(restIntent,1))
  const end=Date.now()+150000
  await data.updateAccountRest(timerAccount,resting.id,end)
  assert.equal(await timerDatabase.outbox.where('resourceId').equals(resting.id).count(),0,'rest does not queue timerAccount training write')
  await data.cacheLive(timerAccount,ack(restIntent,1))
  assert.equal((await timerDatabase.sessions.get(resting.id)).session.restEndTime,end)
  await data.accountStorage(timerAccount).weightOrigins.put(resting.id,{one:'manual',two:'auto',three:'blank'})
  assert.equal(JSON.stringify(await peerData.accountStorage(timerAccount).weightOrigins.get(resting.id)),JSON.stringify({one:'manual',two:'auto',three:'blank'}))
  pass('cloud refresh preserves active rest and weight origins survive repository reload without training DTO changes')
  await data.updateAccountRest(timerAccount,resting.id,undefined)
  await data.cacheLive(timerAccount,ack(restIntent,1))
  assert.equal((await timerDatabase.sessions.get(resting.id)).session.restEndTime,undefined)
  await data.updateAccountRest(timerAccount,resting.id,end)
  await data.cacheLive(timerAccount,{...ack(restIntent,2),session:{...JSON.parse(restIntent.body).session,status:'COMPLETED'}})
  assert.equal((await timerDatabase.sessions.get(resting.id)).session.restEndTime,undefined)
  await assert.rejects(data.updateAccountRest(timerAccount,resting.id,end),/不可调整/)
  const remoteRest=makeSession()
  await data.cacheLive(timerAccount,{...ack(restIntent,1),session:{...JSON.parse(restIntent.body).session,id:remoteRest.id},editorDeviceId:crypto.randomUUID()})
  await assert.rejects(data.updateAccountRest(timerAccount,remoteRest.id,end),/不可调整/)
  pass('skip and completion clear rest; another device cannot modify the rest state')
  const original=await dbA.sessions.get(s.id)
  // A separate account avoids the existing active workout in the lease tests.
  const copyAccount=crypto.randomUUID(), copyDb=data.accountDatabase(copyAccount)
  try {
    await data.cacheLive(copyAccount,{...ack(revision,4),session:data.toLive(original)})
    mockWorkouts.lookup = async id => {
      const row = await copyDb.sessions.get(id)
      return { session: data.toLive(row) }
    }
    const originalStart = original.session.startTime
    const reopenedId=await data.resumeAccountSession(copyAccount,s.id)
    assert.equal(reopenedId,s.id)
    const reopened=await copyDb.sessions.get(s.id)
    assert.equal(reopened.session.finished,false)
    assert.equal(reopened.session.duration,245)
    assert.ok(reopened.session.startTime > 0)
    assert.equal(reopened.version,5)
    assert.equal(reopened.state,'SYNCED')
    // Calling resume again while already active is idempotent on the same session ID
    assert.equal(await data.resumeAccountSession(copyAccount,s.id),s.id)
    pass('resume reopens the exact session in place with preserved duration, version, and active state')
    // Starting/reopening a second session while another is active is blocked
    const otherId=crypto.randomUUID()
    await data.cacheLive(copyAccount,{version:1,editorDeviceId:reopened.editorDeviceId,updatedAt:new Date().toISOString(),session:{id:otherId,type:'STRENGTH',status:'COMPLETED',occurredAt:'2026-10-17T02:00:00Z',localDate:'2026-10-17',utcOffsetMinutes:480,durationSeconds:300,exercises:[]}})
    await assert.rejects(data.resumeAccountSession(copyAccount,otherId),/已有进行中的训练/)
    pass('reopening another session while one is active is blocked')
    // Finishing the resumed workout restores the very first recorded start time
    await data.patchAccountSession(copyAccount,s.id,{finished:true,duration:420})
    const refinished=await copyDb.sessions.get(s.id)
    assert.equal(refinished.session.startTime,originalStart)
    assert.equal(refinished.session.duration,420)
    assert.equal(await copyDb.meta.get(`original-start:${s.id}`),undefined)
    pass('finishing a resumed session restores the original first start time')
  } finally { await copyDb.delete() }
  const historyAccount=crypto.randomUUID(), historyDb=data.accountDatabase(historyAccount)
  try {
    const historyId=crypto.randomUUID(), existingDone=crypto.randomUUID(), existingOpen=crypto.randomUUID()
    const document={id:historyId,type:'STRENGTH',status:'COMPLETED',occurredAt:'2026-10-16T02:00:00Z',localDate:'2026-10-16',utcOffsetMinutes:480,durationSeconds:600,templateName:'合成历史新增组',exercises:[{id:crypto.randomUUID(),exerciseId:crypto.randomUUID(),exerciseName:'合成动作',restSeconds:90,sets:[{id:existingDone,completed:true,warmup:false,weightKg:20,reps:12},{id:existingOpen,completed:false,warmup:false,weightKg:30,reps:10}]}]}
    await data.cacheLive(historyAccount,{version:1,editorDeviceId:crypto.randomUUID(),updatedAt:new Date().toISOString(),session:document})
    const before=await historyDb.sessions.get(historyId)
    const exercise=before.session.exercises[0]
    const explicitOpen=crypto.randomUUID(), implicitDone=crypto.randomUUID()
    const result=await data.reviseAccountSession(historyAccount,historyId,before.version,before.revision,{exercises:[{...exercise,sets:[...exercise.sets,{id:explicitOpen,completed:false,weight:35,reps:10},{id:implicitDone,warmup:true,weight:10,reps:12}]}]})
    assert.deepEqual(Array.from(result.session.exercises[0].sets,set=>set.completed),[true,false,false,true])
    const queued=await historyDb.outbox.where('resourceId').equals(historyId).first()
    assert.deepEqual(Array.from(JSON.parse(queued.body).session.exercises[0].sets,set=>set.completed),[true,false,false,true])
    await data.acknowledge(historyAccount,queued,ack(queued,2))
    await data.cacheLive(historyAccount,ack(queued,2))
    assert.equal((await historyDb.sessions.get(historyId)).state,'SYNCED')
    assert.deepEqual(Array.from((await historyDb.sessions.get(historyId)).session.exercises[0].sets,set=>set.completed),[true,false,false,true])
    const ongoing=makeSession()
    ongoing.exercises=[{exerciseId:crypto.randomUUID(),exerciseName:'合成进行中动作',sets:[{completed:false,reps:12}]}]
    await data.createAccountSession(historyAccount,ongoing)
    assert.equal((await historyDb.sessions.get(ongoing.id)).session.exercises[0].sets[0].completed,false)
    pass('new history sets respect explicit completed state while defaulting omitted state to completed')
  } finally { await historyDb.delete() }
  console.log(`Training sync: ${checks} checks passed`)
} finally {
  peerDatabase?.close()
  peerTimerDatabase?.close()
  if (timerDatabase) await timerDatabase.delete()
  await dbA.delete(); await dbB.delete()
}
