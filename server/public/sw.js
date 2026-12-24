// Service worker: notificaciones y arranque al instante.
// La app (página, estilos, código e íconos) se guarda en el dispositivo y abre desde ahí sin esperar la red. En segundo
// plano se pregunta al servidor si hay versión nueva; si la hay se baja completa y se avisa a la app para cambiarla.
// La app de Android (el servidor corre en el mismo teléfono) la registra con «?solo-avisos» y no guarda nada.
const KEEP = !self.location.search.includes('solo-avisos')
const FILES = ['/', '/app.js', '/styles.css', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/apple-touch-icon.png', '/wall-phone-light.png', '/wall-phone-dark.png']
const STATIC = /^\/(app\.js|styles\.css|manifest\.webmanifest|wall-[\w-]+\.(png|svg)|icons\/[\w-]+\.(png|svg))$/
const PREFIX = 'app-'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', event => event.waitUntil((async () => {
	await self.clients.claim()
	if (KEEP) await update().catch(() => {})
	else for (const k of await caches.keys()) if (k.startsWith(PREFIX)) await caches.delete(k)
})()))

// Solo existe una copia completa a la vez; mientras se baja una nueva se sigue usando la anterior
let current
const currentName = async () => current || (current = (await caches.keys()).filter(k => k.startsWith(PREFIX) && !k.endsWith('*'))[0])
async function saved(path) {
	let name = await currentName()
	if (name && !await caches.has(name)) { current = null; name = await currentName() }
	return name ? (await caches.open(name)).match(path) : undefined
}

let updating = null
const update = () => updating || (updating = doUpdate().finally(() => { updating = null }))
async function version() {
	const r = await fetch('/version', { cache: 'no-store' })
	const v = r.ok ? (await r.text()).trim() : ''
	if (!/^[0-9a-f]{12}$/.test(v)) throw new Error('sin versión')
	return v
}
async function doUpdate() {
	const v = await version(), name = PREFIX + v, old = await currentName()
	if (old === name) return
	// Se baja aparte y completa; si a la mitad cambia la versión del servidor o falla la red, no se usa
	const tmp = name + '*'
	await caches.delete(tmp)
	const files = new Set(FILES)
	if (old) for (const r of await (await caches.open(old)).keys()) files.add(new URL(r.url).pathname)
	const got = await Promise.all([...files].map(async f => {
		const r = await fetch(f, { cache: 'no-cache' })
		if (r.ok) return [f, r]
		if (FILES.includes(f)) throw new Error('No se pudo bajar ' + f)
	}))
	if (await version() !== v) return
	const c = await caches.open(name)
	for (const x of got) if (x) await c.put(x[0], x[1])
	current = name
	for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== name) await caches.delete(k)
	if (old) for (const w of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) w.postMessage({ type: 'update' })
}

self.addEventListener('fetch', event => {
	if (!KEEP || event.request.method !== 'GET') return
	const url = new URL(event.request.url)
	if (url.origin !== self.location.origin) return
	const page = event.request.mode === 'navigate' && url.pathname === '/'
	if (!page && !STATIC.test(url.pathname)) return
	event.respondWith((async () => {
		const path = page ? '/' : url.pathname
		const hit = await saved(path).catch(() => null)
		if (hit) return hit
		const res = await fetch(event.request)
		const name = await currentName()
		if (!page && res.ok && name) (await caches.open(name)).put(path, res.clone()).catch(() => {})
		return res
	})())
	if (page) event.waitUntil(update().catch(() => {}))
})

self.addEventListener('message', event => {
	if (KEEP && event.data?.type === 'check') event.waitUntil(update().catch(() => {}))
})

self.addEventListener('push', event => {
	const data = event.data ? event.data.json() : {}
	event.waitUntil((async () => {
		if (typeof data.badge === 'number' && self.navigator.setAppBadge) {
			await self.navigator.setAppBadge(data.badge).catch(() => {})
		}
		const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
		const viewing = windows.some(w => w.visibilityState === 'visible' && w.url.includes('#/chat/' + encodeURIComponent(data.jid)))
		if (viewing) return
		await self.registration.showNotification(data.title || 'MultiWA', {
			body: data.body || '',
			tag: data.jid || data.url || 'multiwa',
			renotify: true,
			icon: '/icons/icon-192.png',
			badge: '/icons/badge-96.png',
			data: { jid: data.jid, url: data.url }
		})
	})())
})

self.addEventListener('notificationclick', event => {
	event.notification.close()
	const data = event.notification.data || {}
	const url = data.url || '/#/chat/' + encodeURIComponent(data.jid || '')
	event.waitUntil((async () => {
		const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
		for (const w of windows) {
			await w.focus()
			w.postMessage({ type: 'open', jid: data.jid, url: data.url })
			return
		}
		await self.clients.openWindow(url)
	})())
})
