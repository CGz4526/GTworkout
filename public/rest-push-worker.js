/* Generic encrypted Web Push payload only. No credentials or training data are bundled. */
let restPushDelivery = Promise.resolve()
self.addEventListener('push', event => {
  restPushDelivery = restPushDelivery.catch(() => {}).then(async () => {
    let value
    try { if (!event.data || event.data.text().length > 2048) return; value = event.data.json() } catch { return }
    const now = Date.now()
    if (!Number.isFinite(value.expiresAt) || value.expiresAt < now || value.expiresAt > now + 60000) return
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    if (!value.test) {
      if (!uuid.test(value.id) || !uuid.test(value.sessionId) || !Number.isSafeInteger(value.version)) return
      const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 4000)
      try {
        const response = await fetch(new URL(`api/v1/rest-push/delivery/${value.id}?version=${value.version}`,self.registration.scope), { credentials:'include', cache:'no-store', signal:controller.signal })
        if (!response.ok || !(await response.json()).valid) return
      } catch { return } finally { clearTimeout(timer) }
    }
    let deliveredCache, deliveryKey
    if (!value.test) {
      deliveredCache = await caches.open('workout-rest-push-delivered-v1')
      deliveryKey = new URL(`__rest_push_delivered__/${value.id}/${value.version}`,self.registration.scope).href
      if (await deliveredCache.match(deliveryKey)) return
      const active = typeof self.registration.getNotifications === 'function' ? await self.registration.getNotifications({tag:'rest-done'}) : []
      if (active.some(notification=>notification.data?.id===value.id && notification.data?.version===value.version)) return
    }
    const target = value.test ? new URL('settings',self.registration.scope).href : new URL(`session/${value.sessionId}`,self.registration.scope).href
    await self.registration.showNotification(value.test ? '后台提醒已连接' : '休息结束', {
      body: value.test ? '这台设备可以接收后台休息提醒' : '可以开始下一组了',
      tag:'rest-done', icon:new URL('icons/icon-192.png',self.registration.scope).href,
      data:{url:target,id:value.id,version:value.version}, renotify:false,
    })
    if (deliveredCache && deliveryKey) {
      await deliveredCache.put(deliveryKey,new Response(String(value.expiresAt)))
      const keys = await deliveredCache.keys()
      for (const key of keys) { const entry=await deliveredCache.match(key); if(entry && Number(await entry.text())<Date.now()) await deliveredCache.delete(key) }
      for (const key of (await deliveredCache.keys()).slice(0,-128)) await deliveredCache.delete(key)
    }
  })
  event.waitUntil(restPushDelivery)
})
self.addEventListener('notificationclick',event => {
  event.notification.close()
  event.waitUntil((async()=>{
    let target
    try{target=new URL(event.notification.data?.url||'settings',self.registration.scope)}catch{return}
    const scope=new URL(self.registration.scope)
    if(target.origin!==scope.origin||!target.pathname.startsWith(scope.pathname))return
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true})
    for(const client of windows){if(new URL(client.url).origin===target.origin){await client.navigate(target.href);await client.focus();return}}
    await self.clients.openWindow(target.href)
  })())
})
