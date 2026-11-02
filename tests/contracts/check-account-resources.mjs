import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'

function load(path, dependencies) {
  const module = { exports: {} }
  const code = ts.transpileModule(readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  vm.runInNewContext(code, { module, exports: module.exports, crypto, Date, TextEncoder, navigator: { onLine: true }, require: name => {
    if (!(name in dependencies)) throw new Error(`Unexpected import ${name}`)
    return dependencies[name]
  } })
  return module.exports
}
const rest = load('src/lib/rest.ts', { '../types': load('src/types/index.ts', {}) })
const data = load('src/data/accountTraining.ts', { dexie: { __esModule: true, default: Dexie }, '../lib/date': load('src/lib/date.ts', {}), '../lib/rest': rest })
const a = crypto.randomUUID(), b = crypto.randomUUID()
let generation = 0, pause, release, pauseRead
class CloudError extends Error { constructor(status) { super('fixture'); this.status = status } }
const server = new Map()
const api = {
  liveWrite: async (path, method, text, account) => {
    assert.equal(method, 'PUT')
    const body = JSON.parse(text), key = `${account}:${path}`, old = server.get(key)
    if ((old?.version ?? 0) !== body.expectedVersion) throw new CloudError(409)
    const view = { key: path.split('/').at(-1), document: body.document, version: (old?.version ?? 0) + 1 }
    server.set(key, view)
    if (pause) { pause = false; await new Promise(resolve => { release = resolve }) }
    return view
  },
  liveRead: async (path, account) => {
    if (pauseRead) await pauseRead
    return [...server].filter(([key]) => key.startsWith(`${account}:${path}/`)).map(([,view]) => view)
  },
}
const resources = load('src/data/accountResources.ts', { './accountTraining': data, '../api/workouts': api, '../api/cloud': { CloudError }, '../api/cloudSession': { cloudSessionTicket: () => generation, isCloudSessionCurrent: ticket => ticket === generation } })
try {
  const legacyId = crypto.randomUUID(), legacy = new Dexie(`WorkoutAccount-${legacyId}`)
  legacy.version(1).stores({ sessions: 'id,localDate,state', exercises: 'id', outbox: 'id,resourceId,nextAttemptAt', meta: 'key' })
  await legacy.table('meta').put({ key: 'legacy-marker', value: 'retained' })
  await legacy.table('outbox').put({ id: 'pending-legacy', resourceId: 'legacy', nextAttemptAt: 0 })
  legacy.close()
  const upgraded = data.accountDatabase(legacyId)
  assert.equal((await upgraded.meta.get('legacy-marker')).value, 'retained')
  assert.equal(await upgraded.outbox.count(), 1)
  await resources.saveResource(legacyId, 'WEIGHT', '2026-10-29', { date: '2026-10-29', weight: 70, updatedAt: 1 })
  assert.equal(await upgraded.resourceOutbox.count(), 1)
  await upgraded.delete()
  console.log('PASS: version 1 account cache upgrades without dropping its metadata or pending training queue')
  const first = { date: '2026-10-29', weight: 70, updatedAt: 1 }
  await resources.saveResource(a, 'WEIGHT', first.date, first)
  assert.equal((await resources.accountWeights(b)).length, 0)
  pause = true
  const pending = resources.syncResources(a, false)
  while (!release) await new Promise(resolve => setTimeout(resolve, 1))
  await resources.saveResource(a, 'WEIGHT', first.date, { ...first, weight: 71, updatedAt: 2 })
  release(); await pending
  const row = await data.accountDatabase(a).resources.get('WEIGHT:2026-10-29')
  assert.equal(row.document.weight, 71)
  assert.equal(row.state, 'PENDING')
  assert.equal((await data.accountDatabase(a).resourceOutbox.get(row.id)).expectedVersion, 1)
  await resources.syncResources(a)
  assert.equal((await resources.accountWeights(a))[0].weight, 71)
  assert.equal(await data.accountDatabase(a).resourceOutbox.count(), 0)
  console.log('PASS: account isolation; pending edits survive late acknowledgement; next version syncs')
  await resources.saveAccountTemplate(a, { id: 'template', name: '合成模板', items: [] })
  await resources.syncResources(a)
  assert.equal((await resources.accountTemplates(a)).length, 1)
  await resources.archiveAccountTemplate(a, 'template')
  await resources.syncResources(a)
  assert.equal((await resources.accountTemplates(a)).length, 0)
  assert.equal(await data.accountDatabase(a).resources.where('kind').equals('TEMPLATE').count(), 1)
  console.log('PASS: template archive is synchronized without deleting cached or server rows')
  await resources.saveResource(a, 'WEIGHT', first.date, { ...first, weight: 72 })
  server.get(`${a}:/account-resources/WEIGHT/${first.date}`).version++
  await assert.rejects(resources.syncResources(a), CloudError)
  assert.equal((await data.accountDatabase(a).resources.get(row.id)).state, 'CONFLICT')
  assert.equal((await resources.accountWeights(a))[0].weight, 72)
  console.log('PASS: conflicting remote versions retain local input and block automatic overwrite')
  const c = crypto.randomUUID()
  pauseRead = new Promise(resolve => { release = resolve })
  const read = resources.syncResources(c)
  generation++; release(); await read
  assert.equal(await data.accountDatabase(c).resources.count(), 0)
  await data.accountDatabase(c).delete()
  console.log('PASS: session change fences delayed resource responses')
  const armAccount = crypto.randomUUID(), armDb = data.accountDatabase(armAccount)
  try {
    const first = {exerciseId:'curl',exerciseName:'合成弯举',defaultSets:2,defaultReps:10,warmupSets:0,restSeconds:90}
    const second = {exerciseId:'press',exerciseName:'合成下压',defaultSets:1,defaultReps:12,warmupSets:1}
    await resources.saveAccountTemplate(armAccount,{id:'biceps',name:'二头训练',items:[first]})
    await assert.rejects(resources.mergeArmTemplates(armAccount),/各有一个/)
    assert.equal((await resources.accountTemplates(armAccount)).length,1)
    await resources.saveAccountTemplate(armAccount,{id:'triceps',name:'三头训练',items:[second]})
    await armDb.resources.update('TEMPLATE:triceps',{state:'CONFLICT'})
    await assert.rejects(resources.mergeArmTemplates(armAccount),/冲突/)
    assert.equal((await resources.accountTemplates(armAccount)).length,2)
    await armDb.resources.update('TEMPLATE:triceps',{state:'PENDING'})
    const id = await resources.mergeArmTemplates(armAccount)
    const merged = await resources.accountTemplates(armAccount)
    assert.equal(merged.length,1);assert.equal(merged[0].id,id);assert.equal(merged[0].name,'手臂训练')
    assert.equal(JSON.stringify(merged[0].items),JSON.stringify([first,second]))
    assert.equal(JSON.stringify((await armDb.resources.get('TEMPLATE:biceps')).document.items),JSON.stringify([first]))
    assert.equal((await armDb.resources.get('TEMPLATE:triceps')).document.archived,true)
    await resources.syncResources(armAccount)
    assert.equal(await armDb.resourceOutbox.count(),0)
    assert.equal((await resources.accountTemplates(armAccount)).length,1)
    assert.equal(await armDb.resources.count(),3)
    await assert.rejects(resources.mergeArmTemplates(armAccount),/已有手臂/)
    console.log('PASS: explicit arm merge retains every configuration, archives sources, syncs all resources and rejects missing/conflicting/repeated merges')
  } finally { await armDb.delete() }

} finally {
  await data.accountDatabase(a).delete(); await data.accountDatabase(b).delete()
}
