import fs from 'node:fs'
import path from 'node:path'
import webpush from 'web-push'
import { DATA_DIR } from './config.js'
import { db } from './db.js'

db.exec(`
CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
`)

// Las claves VAPID se generan una sola vez y se guardan junto a los datos
const vapidFile = path.join(DATA_DIR, 'vapid.json')
if (!fs.existsSync(vapidFile)) fs.writeFileSync(vapidFile, JSON.stringify(webpush.generateVAPIDKeys()))
const vapid = JSON.parse(fs.readFileSync(vapidFile, 'utf8'))
webpush.setVapidDetails('mailto:multiwa@example.com', vapid.publicKey, vapid.privateKey)

export const VAPID_PUBLIC_KEY = vapid.publicKey

export function saveSubscription(sub) {
	if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) throw new Error('Suscripción inválida')
	db.prepare('INSERT OR REPLACE INTO push_subscriptions (endpoint, data, created_at) VALUES (?, ?, ?)')
		.run(sub.endpoint, JSON.stringify(sub), Date.now())
}

// Avisos para la app de Android (su servicio los muestra como notificación del teléfono)
const listeners = new Set()
export function onPush(fn) {
	listeners.add(fn)
	return () => listeners.delete(fn)
}

// Número como en la app: +52 1 782 883 7537
export function fmtPhone(p) {
	const d = String(p || '').replace(/\D/g, '')
	if (!d) return ''
	if (/^521\d{10}$/.test(d)) return `+52 1 ${d.slice(3, 6)} ${d.slice(6, 9)} ${d.slice(9)}`
	if (/^52\d{10}$/.test(d)) return `+52 ${d.slice(2, 5)} ${d.slice(5, 8)} ${d.slice(8)}`
	if (/^1\d{10}$/.test(d)) return `+1 ${d.slice(1, 4)} ${d.slice(4, 7)} ${d.slice(7)}`
	return '+' + d
}

/** Título de la notificación, como en WhatsApp: solo quién escribe (sin la cuenta por la que llegó) */
export function chatTitle(conv, jid = conv?.jid) {
	if (conv?.isGroup) return conv.name || 'Grupo'
	const name = conv?.savedName || conv?.name
	if (name) return name
	const phone = conv?.phone || (/@s\.whatsapp\.net$/.test(jid || '') ? jid.split('@')[0] : '')
	return phone ? fmtPhone(phone) : 'Número oculto'
}

export function sendPush({ title, body, jid, url, badge }) {
	for (const fn of listeners) { try { fn({ title, body, jid, url, badge }) } catch {} }
	const subs = db.prepare('SELECT endpoint, data FROM push_subscriptions').all()
	const payload = JSON.stringify({ title, body, jid, url, badge })
	for (const s of subs) {
		webpush.sendNotification(JSON.parse(s.data), payload, { TTL: 3600, urgency: 'high' }).catch(err => {
			// 404/410 = la suscripción ya no existe
			if (err.statusCode === 404 || err.statusCode === 410) {
				db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(s.endpoint)
			}
		})
	}
}
