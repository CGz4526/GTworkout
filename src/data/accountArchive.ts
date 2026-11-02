import { currentUser } from '../api/cloud'
import { cloudSessionTicket, isCloudSessionCurrent } from '../api/cloudSession'
import { liveWrite, type LiveView } from '../api/workouts'
import { accountDatabase, cacheLive } from './accountTraining'

/** Online archive: never hide a record before server confirmation. */
export async function archiveAccountSession(account: string, id: string): Promise<void> {
  const ticket = cloudSessionTicket(), database = accountDatabase(account)
  const row = await database.sessions.get(id)
  if (!row || row.state !== 'SYNCED' || row.version < 1 || !row.session.finished || await database.outbox.where('resourceId').equals(id).count()) throw new Error('请等待记录同步完成后再删除')
  if ((await currentUser())?.id !== account || !isCloudSessionCurrent(ticket)) throw new Error('登录状态已变化，请重新登录')
  const result = await liveWrite<LiveView>(`/workout-sessions/${id}/archive`, 'POST', JSON.stringify({ expectedVersion: row.version }), account)
  if (!isCloudSessionCurrent(ticket)) return
  if (result.session.id !== id || !result.archived) throw new Error('删除响应异常，请刷新核对')
  await cacheLive(account, result)
}

/**
 * 动作的归档同样是「服务端确认后才从本地列表消失」。
 * 服务端会拒绝仍然被进行中训练或未归档模板引用的动作（EXERCISE_STILL_REFERENCED），
 * 所以这里不做本地乐观删除——否则列表和云端会不一致。
 */
export async function archiveAccountExercise(account: string, id: string): Promise<void> {
  const ticket = cloudSessionTicket(), database = accountDatabase(account)
  const row = await database.exercises.get(id)
  if (!row) throw new Error('未找到这个动作')
  if (!row.synced || !row.version) throw new Error('这个动作还没有同步完成，请稍后再试')
  if ((await currentUser())?.id !== account || !isCloudSessionCurrent(ticket)) throw new Error('登录状态已变化，请重新登录')
  const result = await liveWrite<{ id: string; version: number; archived: boolean }>(`/exercises/${id}/archive`, 'POST', JSON.stringify({ expectedVersion: row.version }), account)
  if (!isCloudSessionCurrent(ticket)) return
  if (result.id !== id || !result.archived) throw new Error('删除响应异常，请刷新核对')
  await database.exercises.put({ ...row, archived: true, version: result.version, synced: true })
}
