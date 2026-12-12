/* Generic encrypted Web Push payload only. No credentials or training data are bundled. */
let restPushDelivery = Promise.resolve()
self.addEventListener('push', event => {
  restPushDelivery = restPushDelivery.catch(() => {}).then(async () => {
    let value
    try { if (!event.data || event.data.text().length > 2048) return; value = event.data.json() } catch { return }
    const icon = new URL('icons/icon-192.png', self.registration.scope).href

    /* Couple Feed real-time notifications (workout / post / comment / reaction) */
    if (value.kind === 'feed') {
      const title = typeof value.title === 'string' && value.title.trim() ? value.title.trim() : '健身记录动态'
      const body = typeof value.body === 'string' ? value.body.trim() : '有一条新动态，点击查看'
      const relUrl = typeof value.url === 'string' && value.url.trim() ? value.url.trim().replace(/^\/+/, '') : 'feed'
      const tag = typeof value.tag === 'string' && value.tag.trim() ? value.tag.trim() : `feed-${Date.now()}`
      const target = new URL(relUrl, self.registration.scope).href
      await self.registration.showNotification(title, {
        body,
        tag,
        icon,
        data: { url: target },
        renotify: true,
      })
      return
    }

    /* Rest-timer & test push notifications */
    const now = Date.now()
    if (!Number.isFinite(value.expiresAt) || value.expiresAt < now - 120000 || value.expiresAt > now + 180000) return
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    if (!value.test) {
      if (!uuid.test(value.id) || !uuid.test(value.sessionId) || !Number.isSafeInteger(value.version)) return
      /* Best-effort cancellation check: ONLY suppress if server explicitly confirms valid===false.
         On lockscreen/background network timeout or error, fall through and show the notification so iOS never
         penalizes us for a silent push and the user never misses a rest alert. */
      const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 2500)
      try {
        const response = await fetch(
          new URL(`api/v1/rest-push/delivery/${value.id}?version=${value.version}`, self.registration.scope),
          { credentials: 'include', cache: 'no-store', signal: controller.signal }
        )
        if (response.ok) {
          const check = await response.json()
          if (check && check.valid === false) return
        }
      } catch {
        /* Network unavailable while screen locked — proceed to showNotification */
      } finally {
        clearTimeout(timer)
      }
    }
    let deliveredCache, deliveryKey
    if (!value.test) {
      deliveredCache = await caches.open('workout-rest-push-delivered-v1')
      deliveryKey = new URL(`__rest_push_delivered__/${value.id}/${value.version}`, self.registration.scope).href
      if (await deliveredCache.match(deliveryKey)) return
      const active = typeof self.registration.getNotifications === 'function' ? await self.registration.getNotifications({ tag: 'rest-done' }) : []
      if (active.some(notification => notification.data?.id === value.id && notification.data?.version === value.version)) return
    }
    const target = value.test ? new URL('settings', self.registration.scope).href : new URL(`session/${value.sessionId}`, self.registration.scope).href
    await self.registration.showNotification(value.test ? '后台提醒已连接' : '休息结束', {
      body: value.test ? '这台设备可以接收组间休息与动态提醒' : '可以开始下一组了',
      tag: 'rest-done',
      icon,
      data: { url: target, id: value.id, version: value.version },
      renotify: true,
    })
    if (deliveredCache && deliveryKey) {
      await deliveredCache.put(deliveryKey, new Response(String(value.expiresAt)))
      const keys = await deliveredCache.keys()
      for (const key of keys) {
        const entry = await deliveredCache.match(key)
        if (entry && Number(await entry.text()) < Date.now() - 120000) await deliveredCache.delete(key)
      }
      for (const key of (await deliveredCache.keys()).slice(0, -128)) await deliveredCache.delete(key)
    }
  })
  event.waitUntil(restPushDelivery)
})
self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil((async () => {
    let target
    try { target = new URL(event.notification.data?.url || 'settings', self.registration.scope) } catch { return }
    const scope = new URL(self.registration.scope)
    if (target.origin !== scope.origin || !target.pathname.startsWith(scope.pathname)) return
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of windows) {
      if (new URL(client.url).origin === target.origin) {
        await client.navigate(target.href)
        await client.focus()
        return
      }
    }
    await self.clients.openWindow(target.href)
  })())
})
