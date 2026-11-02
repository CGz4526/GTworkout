import { accountDatabase, type AccountResource } from './accountTraining'
import { liveRead, liveWrite } from '../api/workouts'
import { CloudError } from '../api/cloud'
import { cloudSessionTicket, isCloudSessionCurrent } from '../api/cloudSession'
import type { BodyWeight, WorkoutTemplate } from '../types'

type Kind = AccountResource['kind']
interface View { key: string; document: Record<string, unknown>; version: number }
const working = new Map<string, Promise<void>>()
export async function saveResource(account: string, kind: Kind, key: string, document: Record<string, unknown>): Promise<void> {
  const database = accountDatabase(account), id = `${kind}:${key}`
  await database.transaction('rw', database.resources, database.resourceOutbox, async () => {
    const old = await database.resources.get(id)
    if (old?.state === 'CONFLICT') throw new Error('此记录在其他设备已修改，请先保留当前内容并处理冲突')
    const revision = (old?.revision ?? 0) + 1, version = old?.version ?? 0
    await database.resources.put({ id, key, kind, document, version, revision, state: 'PENDING' })
    await database.resourceOutbox.put({ id, revision, expectedVersion: version, document })
  })
}
export function syncResources(account: string, pull = true): Promise<void> {
  const active = working.get(account)
  if (active) return active
  const job = (async () => {
    if (!navigator.onLine) return
    const database = accountDatabase(account), ticket = cloudSessionTicket()
    for (const intent of await database.resourceOutbox.toArray()) {
      if (intent.blocked || !isCloudSessionCurrent(ticket)) continue
      const row = await database.resources.get(intent.id)
      if (!row) continue
      try {
        const view = await liveWrite<View>(`/account-resources/${row.kind}/${encodeURIComponent(row.key)}`, 'PUT', JSON.stringify({ expectedVersion: intent.expectedVersion, document: intent.document }), account)
        if (!isCloudSessionCurrent(ticket)) return
        await database.transaction('rw', database.resources, database.resourceOutbox, async () => {
          const latest = await database.resources.get(row.id), queued = await database.resourceOutbox.get(row.id)
          if (!latest || !queued) return
          if (latest.revision === intent.revision) {
            await database.resources.put({ ...latest, document: view.document, version: view.version, state: 'SYNCED', error: undefined })
            await database.resourceOutbox.delete(row.id)
          } else {
            await database.resources.update(row.id, { version: view.version })
            await database.resourceOutbox.update(row.id, { expectedVersion: view.version })
          }
        })
      } catch (error) {
        if (!isCloudSessionCurrent(ticket)) return
        if (error instanceof CloudError && error.status === 409) {
          await database.transaction('rw', database.resources, database.resourceOutbox, async () => {
            await database.resources.update(intent.id, { state: 'CONFLICT', error: '其他设备已修改，请保留草稿' })
            await database.resourceOutbox.update(intent.id, { blocked: true })
          })
        }
        throw error
      }
    }
    if (!pull) return
    for (const kind of ['TEMPLATE', 'WEIGHT'] as const) {
      const views = await liveRead<View[]>(`/account-resources/${kind}`, account)
      if (!isCloudSessionCurrent(ticket)) return
      await database.transaction('rw', database.resources, async () => {
        for (const view of views) {
          const id = `${kind}:${view.key}`, old = await database.resources.get(id)
          if (!old || (old.state === 'SYNCED' && view.version >= old.version)) await database.resources.put({ id, kind, key: view.key, document: view.document, version: view.version, revision: old?.revision ?? 0, state: 'SYNCED' })
        }
      })
    }
  })().finally(() => working.delete(account))
  working.set(account, job)
  return job
}
export async function accountTemplates(account: string): Promise<WorkoutTemplate[]> {
  return (await accountDatabase(account).resources.where('kind').equals('TEMPLATE').toArray()).filter(row => !row.document.archived).map(row => row.document as unknown as WorkoutTemplate)
}
export async function accountWeights(account: string): Promise<BodyWeight[]> {
  return (await accountDatabase(account).resources.where('kind').equals('WEIGHT').toArray()).filter(row => !row.document.archived).map(row => row.document as unknown as BodyWeight).sort((a,b) => b.date.localeCompare(a.date))
}
/** 体重按「日期」为键，删除同样走归档文档，历史趋势里也就不会再算这条。 */
export async function archiveAccountWeight(account: string, date: string): Promise<void> {
  const row = await accountDatabase(account).resources.get(`WEIGHT:${date}`)
  if (!row) throw new Error('未找到这天的体重记录')
  await saveResource(account, 'WEIGHT', date, { ...row.document, archived: true })
}
export const saveAccountTemplate = (account: string, template: WorkoutTemplate) => saveResource(account, 'TEMPLATE', template.id, { ...template })
export async function updateAccountTemplate(account: string, id: string, patch: Partial<WorkoutTemplate>): Promise<number> {
  const row = await accountDatabase(account).resources.get(`TEMPLATE:${id}`)
  if (!row || row.document.archived) return 0
  await saveResource(account, 'TEMPLATE', id, { ...row.document, ...patch }); return 1
}
export async function archiveAccountTemplate(account: string, id: string): Promise<void> {
  const row = await accountDatabase(account).resources.get(`TEMPLATE:${id}`)
  if (row) await saveResource(account, 'TEMPLATE', id, { ...row.document, archived: true })
}
/** Explicit configuration edit; original documents remain available as archived resources. */
export async function mergeArmTemplates(account: string): Promise<string> {
  const database = accountDatabase(account)
  return database.transaction('rw',database.resources,database.resourceOutbox,async () => {
    const rows = (await database.resources.where('kind').equals('TEMPLATE').toArray()).filter(row => !row.document.archived)
    const named = (name: string) => rows.filter(row => row.document.name === name)
    if (named('手臂训练').length) throw new Error('已有手臂训练模板，请先核对内容，未覆盖任何模板')
    const biceps = named('二头训练'), triceps = named('三头训练')
    if (biceps.length !== 1 || triceps.length !== 1) throw new Error('需各有一个二头训练和三头训练模板，未修改任何内容')
    const sources = [biceps[0],triceps[0]]
    if (sources.some(row => row.state === 'CONFLICT')) throw new Error('原模板存在同步冲突，请先处理')
    const items = sources.flatMap(row => (row.document as unknown as WorkoutTemplate).items)
    if (items.length > 100) throw new Error('合并后的动作过多，请先精简模板')
    const id = crypto.randomUUID()
    await saveAccountTemplate(account,{id,name:'手臂训练',items})
    for (const row of sources) await archiveAccountTemplate(account,row.key)
    return id
  })
}
export function templateStore(account?: string) {
  const requireAccount = () => { if (!account) throw new Error('请先到“我的”登录'); return account }
  return {
    toArray: () => account ? accountTemplates(account) : Promise.resolve([]),
    get: async (id: string) => account ? (await accountTemplates(account)).find(row => row.id === id) : undefined,
    add: (template: WorkoutTemplate) => saveAccountTemplate(requireAccount(), template),
    update: (id: string, patch: Partial<WorkoutTemplate>) => updateAccountTemplate(requireAccount(), id, patch),
    delete: (id: string) => archiveAccountTemplate(requireAccount(), id),
  }
}
