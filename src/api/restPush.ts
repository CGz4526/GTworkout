import { CloudError } from './cloud'
import { liveRead, liveWrite } from './workouts'
import { cloudSessionTicket, isCloudSessionCurrent } from './cloudSession'
import { accountDatabase, deviceId } from '../data/accountTraining'

const queues = new Map<string, Promise<void>>()
const versions = new Map<string, number>()
export function pushSupported(): boolean { return typeof window !== 'undefined' && window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window }
export function requiresHomeScreen(): boolean { return (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) && !window.matchMedia('(display-mode: standalone)').matches && !(navigator as Navigator & { standalone?: boolean }).standalone }
export async function restPushStatus(account: string): Promise<{ enabled: boolean; configured: boolean }> {
  const database = accountDatabase(account), device = await deviceId(database)
  const config = await liveRead<{ enabled: boolean }>('/rest-push/config', account)
  const server = await liveRead<{ enabled: boolean }>(`/rest-push/subscriptions/${device}`,account)
  const local = (await database.meta.get('rest-push-enabled'))?.value === 'true'
  return { configured: config.enabled, enabled: server.enabled && local }
}
export async function enableRestPush(account: string): Promise<void> {
  if (!pushSupported() || requiresHomeScreen()) throw new Error('请用Safari添加到主屏幕后开启通知（iOS16.4及以上）')
  // Permission request must happen before any await that loses the user gesture.
  const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('请在iPhone设置中允许此App的通知')
  const ticket = cloudSessionTicket()
  const config = await liveRead<{ enabled: boolean; publicKey: string }>('/rest-push/config', account)
  if (!config.enabled || !config.publicKey) throw new Error('服务器尚未启用后台提醒')
  const registration = await navigator.serviceWorker.ready
  const raw = atob(config.publicKey.replace(/-/g,'+').replace(/_/g,'/'))
  const key = Uint8Array.from(raw, c => c.charCodeAt(0))
  const subscription = await registration.pushManager.getSubscription() ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  const value = subscription.toJSON(), database = accountDatabase(account), device = await deviceId(database)
  if (!isCloudSessionCurrent(ticket)) throw new Error('账号已变化，请重新开启')
  await liveWrite('/rest-push/subscriptions','POST',JSON.stringify({ deviceId: device, endpoint: value.endpoint, p256dh: value.keys?.p256dh, auth: value.keys?.auth }),account)
  if (!isCloudSessionCurrent(ticket)) return
  for (const key of [...versions.keys()]) if (key.startsWith(`${account}:`)) versions.delete(key)
  for (const item of await database.meta.toArray()) if (item.key.startsWith('rest-push-pending:')) await database.meta.put({key:item.key,value:''})
  await database.meta.put({ key: 'rest-push-enabled', value: 'true' })
  await database.meta.put({ key: 'rest-push-issue', value: '' })
}
export async function disableRestPush(account: string): Promise<void> {
  const database = accountDatabase(account), device = await deviceId(database)
  await liveWrite(`/rest-push/subscriptions/${device}/disable`,'POST','{}',account)
  await database.meta.put({ key:'rest-push-enabled', value:'false' })
  await database.meta.put({key:'rest-push-issue',value:''})
  if (pushSupported()) await (await (await navigator.serviceWorker.ready).pushManager.getSubscription())?.unsubscribe()
}
export async function testRestPush(account: string): Promise<void> {
  await liveWrite(`/rest-push/subscriptions/${await deviceId(accountDatabase(account))}/test`,'POST','{}',account)
}
/** One serialized stream per local training; lost responses retry the frozen mutation before any newer edit. */
export function updateRestPush(account: string, session: string, endsAt?: number): Promise<void> {
  const queueKey = `${account}:${session}`, ticket = cloudSessionTicket(), database = accountDatabase(account)
  const job = (queues.get(queueKey) ?? Promise.resolve()).catch(()=>{}).then(async () => {
    if ((await database.meta.get('rest-push-enabled'))?.value !== 'true' || !isCloudSessionCurrent(ticket)) return
    await database.meta.put({key:`rest-push-confirmed:${session}`,value:'PENDING'})
    const device = await deviceId(database), path = `/rest-push/reminders/${session}/${device}`, pendingKey = `rest-push-pending:${session}`
    const send = async (body: string) => {
      const result = await liveWrite<{version:number}>(path,'PUT',body,account)
      if (!isCloudSessionCurrent(ticket)) return
      versions.set(queueKey,result.version)
      await database.meta.put({key:pendingKey,value:''})
    }
    try {
      const pending = (await database.meta.get(pendingKey))?.value
      if (pending) {
        try { await send(pending) } catch (error) {
          const frozen = JSON.parse(pending)
          if (!(error instanceof CloudError) || error.status !== 422 || !frozen.endsAt || frozen.endsAt > Date.now()-5000) throw error
          await send(JSON.stringify({...frozen,mutationId:crypto.randomUUID(),endsAt:null}))
        }
      }
      if (!isCloudSessionCurrent(ticket)) return
      const row = await database.sessions.get(session)
      if (row?.version === 0) await (await import('../sync/trainingSync')).syncTraining(account)
      if (!isCloudSessionCurrent(ticket)) return
      if (!versions.has(queueKey)) {
        const current = await liveRead<{version:number}>(path,account)
        if (!isCloudSessionCurrent(ticket)) return
        versions.set(queueKey,current.version)
      }
      const body = JSON.stringify({ mutationId:crypto.randomUUID(), expectedVersion:versions.get(queueKey), endsAt:endsAt ?? null })
      await database.meta.put({key:pendingKey,value:body})
      await send(body)
      if (isCloudSessionCurrent(ticket)) {
        await database.meta.put({key:'rest-push-issue',value:''})
        await database.meta.put({key:`rest-push-confirmed:${session}`,value:String(endsAt ?? 0)})
      }
    } catch (error) {
      const conflict = error instanceof CloudError && error.status === 409
      const message = conflict ? '后台提醒有变化，请在“我的”关闭后重新开启；本机计时仍有效' : '后台提醒未同步，请检查网络后重试；本机计时仍有效'
      if (isCloudSessionCurrent(ticket)) await database.meta.put({key:'rest-push-issue',value:message})
      throw new Error(message, { cause: error })
    }
  }).finally(()=>{if(queues.get(queueKey)===job) queues.delete(queueKey)})
  queues.set(queueKey,job);return job
}

/** Confirmed remote scheduling owns the system notification; local sound may still play. */
export async function restPushOwnsAlert(account: string | undefined, session: string | undefined, end: number): Promise<boolean> {
  if (!account || !session) return false
  const database = accountDatabase(account)
  const [enabled, confirmed, issue] = await Promise.all([database.meta.get('rest-push-enabled'), database.meta.get(`rest-push-confirmed:${session}`), database.meta.get('rest-push-issue')])
  return enabled?.value === 'true' && confirmed?.value === String(end) && !issue?.value
}
