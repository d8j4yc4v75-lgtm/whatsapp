import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import pino from 'pino'
import QRCode from 'qrcode'
import makeWASocket, {
	areJidsSameUser,
	Browsers,
	BufferJSON,
	DisconnectReason,
	downloadMediaMessage,
	fetchLatestBaileysVersion,
	fetchLatestWaWebVersion,
	generateWAMessageFromContent,
	generateMessageIDV2,
	getContentType,
	isJidBroadcast,
	isJidGroup,
	isJidNewsletter,
	isLidUser,
	isPnUser,
	jidNormalizedUser,
	makeCacheableSignalKeyStore,
	normalizeMessageContent
} from 'baileys'
import NodeCache from '@cacheable/node-cache'
import { db } from './db.js'
import { smartIncoming, INTENTS, localHour } from './smart.js'
import { photoSize } from './thumbs.js'
import { DATA_DIR } from './config.js'
import { chatTitle, sendPush } from './push.js'
import { CloudSession, normalizePhone } from './cloud.js'
import { archivedAuth, clearAuth, hasAuth, restoreAuth, useSqliteAuthState } from './auth-store.js'
import { onLidMerged, repairLids, saveLidMapping } from './lidfix.js'
import { accountHealth, markLinked, markUnlinked, maybeRest, sentToday, setRest } from './health.js'
import { ensureAssigned, onProxyFailure, onProxyOk, quarantineProxyOf, rebalance } from './proxies.js'
import { banSummary, nextBlockedCheck, priorBlock, recordBan } from './bans.js'
import { adoptPhotos, clearPhoto, photoDue, refreshPhoto, savePhoto, savePhotoUrl } from './photos.js'
import { detenidos } from './quien.js'

// Los avisos de Baileys también se guardan en el diagnóstico
const logger = pino({ level: process.env.LOG_LEVEL || 'warn' }, {
	write(line) {
		process.stdout.write(line)
		try {
			const o = JSON.parse(line)
			note(null, 'baileys-' + (o.level >= 50 ? 'error' : 'warn'), `${o.msg || ''} ${JSON.stringify(o.attrs || o.err?.message || o.error || '')}`)
		} catch {}
	}
})
const AUTH_DIR = path.join(DATA_DIR, 'auth')

// ---- Identidad de cada número ante WhatsApp ----
// Cada número se vincula como un dispositivo distinto (no todos «Chrome en Mac») y puede salir por su propio proxy,
// para que tus números no se vean como una granja conectada desde el mismo lugar.
for (const sql of ['ALTER TABLE accounts ADD COLUMN device TEXT', 'ALTER TABLE accounts ADD COLUMN proxy TEXT']) { try { db.exec(sql) } catch {} }
const DEVICES = ['windows|Chrome', 'windows|Edge', 'macOS|Chrome', 'macOS|Safari', 'ubuntu|Chrome', 'windows|Firefox', 'macOS|Firefox', 'ubuntu|Firefox']
const OS_LABEL = { windows: 'Windows', macOS: 'Mac', ubuntu: 'Linux' }
export const deviceLabel = dev => { const [os, br] = String(dev || 'macOS|Chrome').split('|'); return `${br} en ${OS_LABEL[os] || os}` }
const browserFor = dev => { const [os, br] = String(dev || 'macOS|Chrome').split('|'); return (Browsers[os] || Browsers.macOS)(br || 'Chrome') }
// El dispositivo menos usado entre tus números (con un poco de azar)
function pickDevice() {
	const used = new Map(DEVICES.map(d => [d, 0]))
	try { for (const { device } of db.prepare("SELECT device FROM accounts WHERE device IS NOT NULL AND (kind IS NULL OR kind != 'cloud')").all()) used.set(device, (used.get(device) || 0) + 1) } catch {}
	const min = Math.min(...used.values())
	const best = DEVICES.filter(d => used.get(d) === min)
	return best[Math.floor(Math.random() * best.length)]
}
/** Valida un proxy: http://usuario:clave@host:puerto, https://… o socks5://… (vacío = sin proxy) */
export function normalizeProxy(value) {
	const v = String(value || '').trim()
	if (!v) return null
	let u
	try { u = new URL(v) } catch { throw new Error('El proxy debe ser como http://usuario:contraseña@host:puerto o socks5://host:puerto') }
	if (!/^(https?|socks[45]h?):$/.test(u.protocol)) throw new Error('El proxy debe empezar con http://, https://, socks4:// o socks5://')
	if (!u.hostname || !u.port) throw new Error('Falta el host o el puerto del proxy')
	return v
}
export const proxyLabel = v => { try { const u = new URL(v); return `${u.protocol.replace(':', '')}://${u.hostname}:${u.port}` } catch { return null } }
async function proxyAgent(url) {
	if (url.startsWith('socks')) { const { SocksProxyAgent } = await import('socks-proxy-agent'); return new SocksProxyAgent(url) }
	const { HttpsProxyAgent } = await import('https-proxy-agent')
	return new HttpsProxyAgent(url)
}
export const MEDIA_DIR = path.join(DATA_DIR, 'media')

const MEDIA_TYPES = {
	imageMessage: 'image',
	videoMessage: 'video',
	audioMessage: 'audio',
	documentMessage: 'document',
	stickerMessage: 'sticker'
}

const EXT = {
	'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
	'video/mp4': 'mp4', 'video/quicktime': 'mov', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a',
	'audio/mpeg': 'mp3', 'audio/aac': 'aac', 'application/pdf': 'pdf'
}

// Registro de diagnóstico en memoria (sin números ni contenido de mensajes)
export const inStats = {}
export const diag = []
export function note(accountId, event, detail) {
	const clean = detail === undefined ? undefined : String(detail).replace(/\d{5,}/g, '###').slice(0, 300)
	diag.push({ at: new Date().toISOString(), accountId, event, detail: clean })
	if (diag.length > 200) diag.shift()
	// Los eventos importantes de cada número se guardan (60 días) para ver después qué le pasó
	if (accountId && HISTORY_EVENTS.has(event) && !(event === 'status' && !String(clean || '').startsWith('0'))) {
		try { histInsert().run(accountId, Date.now(), event, clean ?? null) } catch {}
	}
}
const HISTORY_EVENTS = new Set(['open', 'close', 'alert', 'status', 'optout', 'reserve-in', 'safe-disabled', 'rest', 'validate', 'removed', 'campaign-paused', 'restricted', 'unrestricted', 'recheck', 'unblocked'])

/** Texto del rechazo según el código que manda WhatsApp */
function rejectionText(params) {
	const code = String(params?.[0] ?? '')
	if (code === '463') return 'WhatsApp rechazó: cuenta restringida, no puede iniciar chats nuevos (463)'
	if (code === '479') return 'WhatsApp rechazó el mensaje por un problema de conexión con el contacto (479)'
	return code ? `Rechazado por WhatsApp (${code})` : null
}
let histStmt
function histInsert() {
	if (!histStmt) {
		db.exec('CREATE TABLE IF NOT EXISTS account_events (id INTEGER PRIMARY KEY AUTOINCREMENT, account_id INTEGER NOT NULL, at INTEGER NOT NULL, event TEXT NOT NULL, detail TEXT)')
		db.exec('CREATE INDEX IF NOT EXISTS idx_account_events ON account_events (account_id, at)')
		db.prepare('DELETE FROM account_events WHERE at < ?').run(Date.now() - 60 * 864e5)
		histStmt = db.prepare('INSERT INTO account_events (account_id, at, event, detail) VALUES (?, ?, ?, ?)')
	}
	return histStmt
}
export function accountHistory(accountId, limit = 60) {
	histInsert()
	return db.prepare('SELECT at, event, detail FROM account_events WHERE account_id = ? ORDER BY id DESC LIMIT ?').all(accountId, limit)
}

/** Texto sin acentos ni mayúsculas, para buscar */
export const fold = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
const toMs = ts => (ts ? Number(ts) * 1000 : Date.now())
const safe = s => String(s).replace(/[^A-Za-z0-9_-]/g, '_')

export const stmt = {
	upsertChat: db.prepare(`
		INSERT INTO chats (account_id, jid, name, unread, last_ts) VALUES (@account_id, @jid, @name, @unread, @last_ts)
		ON CONFLICT (account_id, jid) DO UPDATE SET
			name = COALESCE(excluded.name, chats.name),
			unread = chats.unread + excluded.unread,
			last_ts = MAX(chats.last_ts, excluded.last_ts)`),
	setChatUnread: db.prepare('UPDATE chats SET unread = ? WHERE account_id = ? AND jid = ?'),
	insertMessage: db.prepare(`
		INSERT INTO messages (account_id, id, jid, remote_jid, participant, from_me, sender, sender_name, ts, type, text, media_mime, file_name, status, raw)
		VALUES (@account_id, @id, @jid, @remote_jid, @participant, @from_me, @sender, @sender_name, @ts, @type, @text, @media_mime, @file_name, @status, @raw)
		ON CONFLICT (account_id, id) DO NOTHING`),
	setMedia: db.prepare('UPDATE messages SET media_path = ? WHERE account_id = ? AND id = ?'),
	setStatus: db.prepare('UPDATE messages SET status = MAX(status, ?) WHERE account_id = ? AND id = ?'),
	forceStatus: db.prepare("UPDATE messages SET status = ?, error = COALESCE(?, error, 'Rechazado por WhatsApp') WHERE account_id = ? AND id = ?"),
	setRestriction: db.prepare('UPDATE accounts SET restricted_until = ?, restriction_type = ? WHERE id = ?'),
	setText: db.prepare('UPDATE messages SET text = ?, edited = 1 WHERE account_id = ? AND id = ?'),
	setDeleted: db.prepare('UPDATE messages SET deleted = 1, text = NULL WHERE account_id = ? AND id = ?'),
	getMessage: db.prepare('SELECT * FROM messages WHERE account_id = ? AND id = ?'),
	setQuoted: db.prepare('UPDATE messages SET quoted = ? WHERE account_id = ? AND id = ?'),
	setReactions: db.prepare('UPDATE messages SET reactions = ? WHERE account_id = ? AND id = ?'),
	setChatReaction: db.prepare('UPDATE chats SET reaction = ?, last_ts = MAX(last_ts, ?) WHERE account_id = ? AND jid = ?'),
	upsertContact: db.prepare(`
		INSERT INTO contacts (jid, name, notify, saved) VALUES (@jid, @name, @notify, @saved)
		ON CONFLICT (jid) DO UPDATE SET
			saved = CASE WHEN excluded.name IS NULL THEN contacts.saved ELSE excluded.saved END,
			name = COALESCE(excluded.name, contacts.name),
			notify = COALESCE(excluded.notify, contacts.notify)`),
	setLid: db.prepare('INSERT OR REPLACE INTO lid_map (lid, pn) VALUES (?, ?)'),
	getLid: db.prepare('SELECT pn FROM lid_map WHERE lid = ?'),
	setAccount: db.prepare('UPDATE accounts SET status = ?, phone = COALESCE(?, phone) WHERE id = ?'),
	getAccount: db.prepare('SELECT * FROM accounts WHERE id = ?'),
	archiveChat: db.prepare('UPDATE chats SET archived = 1, unread = 0 WHERE account_id = ? AND jid = ? AND archived = 0')
}

// JIDs de tus propios números (con su @lid si se conoce), en caché un minuto
let own = { at: 0, set: new Set() }
export function resetOwnCache() { own.at = 0 }
export function isOwnJid(jid) {
	if (Date.now() - own.at > 60000) {
		const set = new Set()
		try {
			for (const { phone } of db.prepare("SELECT phone FROM accounts WHERE phone IS NOT NULL AND phone != ''").all()) {
				const pn = `${String(phone).replace(/\D/g, '')}@s.whatsapp.net`
				set.add(pn)
				for (const { lid } of db.prepare('SELECT lid FROM lid_map WHERE pn = ?').all(pn)) set.add(lid)
			}
			// Grupos que creó el calentamiento entre tus números
			const g = db.prepare("SELECT value FROM app_settings WHERE key = 'warmup_groups'").get()
			for (const x of JSON.parse(g?.value || '[]')) if (x?.jid) set.add(x.jid)
		} catch {}
		own = { at: Date.now(), set }
	}
	return own.set.has(jid)
}

// Versión de WhatsApp Web con la que se conecta. Se pregunta a web.whatsapp.com (la fuente de Baileys dejó de
// existir y se quedaba con una versión vieja: WhatsApp la rechaza con «405» al reconectar). Se guarda 6 horas.
let waVer = { at: 0, v: null }
async function waVersion() {
	if (waVer.v && Date.now() - waVer.at < 6 * 3600000) return waVer.v
	for (const f of [fetchLatestWaWebVersion, fetchLatestBaileysVersion]) {
		try {
			const r = await f()
			if (r?.version && !r.error) { waVer = { at: Date.now(), v: r.version }; note(null, 'wa-version', r.version.join('.')); return r.version }
		} catch {}
	}
	return waVer.v || undefined
}

function rememberLid(lid, pn) {
	// Además junta el chat que hubiera quedado con el LID (un código en lugar del número) con el del número real
	if (lid && pn && isLidUser(lid) && isPnUser(pn)) saveLidMapping(jidNormalizedUser(lid), jidNormalizedUser(pn))
}

/** Convierte un JID (posiblemente @lid) al formato de número para unificar conversaciones */
export function canonicalJid(jid, alt) {
	if (!jid) return jid
	jid = jidNormalizedUser(jid)
	if (isLidUser(jid)) {
		if (alt && isPnUser(alt)) {
			rememberLid(jid, alt)
			return jidNormalizedUser(alt)
		}
		const row = stmt.getLid.get(jid)
		if (row) return row.pn
	}
	return jid
}

// Stickers animados nuevos (Lottie) vienen envueltos en lottieStickerMessage
function unwrapMsg(content) {
	let c = normalizeMessageContent(content)
	for (let i = 0; i < 3 && c?.lottieStickerMessage?.message; i++) c = normalizeMessageContent(c.lottieStickerMessage.message)
	return c
}

function describe(content) {
	const type = getContentType(content)
	if (!type) return null
	const m = content[type]
	switch (type) {
		case 'conversation':
			return { type: 'text', text: m }
		case 'extendedTextMessage':
			return { type: 'text', text: m.text }
		case 'imageMessage':
		case 'videoMessage':
		case 'audioMessage':
		case 'documentMessage':
		case 'stickerMessage':
			return {
				type: MEDIA_TYPES[type],
				text: m.caption || null,
				media_mime: m.mimetype || null,
				file_name: m.fileName || null
			}
		case 'locationMessage':
			return { type: 'location', text: `📍 ${m.isLive ? 'En tiempo real ' : ''}https://maps.google.com/?q=${m.degreesLatitude},${m.degreesLongitude}${m.name ? '\n' + m.name : ''}${m.address ? '\n' + m.address : ''}` }
		case 'liveLocationMessage':
			// Ubicación en tiempo real del cliente: aquí se ve la posición con la que empezó a compartir
			return { type: 'location', text: `📍 En tiempo real https://maps.google.com/?q=${m.degreesLatitude},${m.degreesLongitude}${m.caption ? '\n' + m.caption : ''}` }
		case 'contactMessage':
			return { type: 'contact', text: `👤 ${m.displayName || 'Contacto'}` }
		case 'contactsArrayMessage':
			return { type: 'contact', text: `👤 ${m.contacts?.length || 0} contactos` }
		case 'pollCreationMessage':
		case 'pollCreationMessageV3':
			return { type: 'poll', text: `📊 ${m.name}` }
		case 'buttonsResponseMessage':
			return { type: 'text', text: m.selectedDisplayText }
		case 'listResponseMessage':
			return { type: 'text', text: m.title }
		case 'templateButtonReplyMessage':
			return { type: 'text', text: m.selectedDisplayText }
		default:
			return null
	}
}

/** Mensaje al que responde este otro (lo que se ve arriba del texto): su id, quién lo escribió y qué decía */
function quotedOf(content) {
	const type = getContentType(content)
	const ctx = type && typeof content[type] === 'object' ? content[type]?.contextInfo : null
	if (!ctx?.stanzaId || !ctx.quotedMessage) return null
	const q = unwrapMsg(ctx.quotedMessage)
	const d = q ? describe(q) : null
	return { id: ctx.stanzaId, participant: ctx.participant || null, type: d?.type || 'text', text: d?.text ? String(d.text).slice(0, 300) : null, file: d?.file_name || undefined }
}

const parse = (t, or = null) => { try { return t ? JSON.parse(t) : or } catch { return or } }
/** Medidas, duración y forma de la onda de un archivo (sin leer todo el mensaje original) */
function mediaFacts(r) {
	if (!['image', 'video', 'sticker', 'audio'].includes(r.type) || r.deleted) return null
	const num = k => { const m = r.raw && new RegExp(`"${k}":(\\d+)`).exec(r.raw); return m ? Number(m[1]) || undefined : undefined }
	if (r.type === 'audio') return r.raw ? { secs: num('seconds'), wave: /"waveform":\{"type":"Buffer","data":"([A-Za-z0-9+/=]{4,200})"/.exec(r.raw)?.[1] } : null
	const f = { w: num('width'), h: num('height'), secs: r.type === 'video' ? num('seconds') : undefined }
	return f.w && f.h || r.type === 'video' || !r.media_path ? f : { ...f, ...photoSize(r.media_path) }
}

export function preview(row) {
	if (!row) return ''
	if (row.deleted) return '🚫 Mensaje eliminado'
	const icons = { image: '📷 Foto', video: '🎥 Video', audio: '🎤 Audio', document: '📄 Documento', sticker: '🏷️ Sticker' }
	if (row.type === 'location') return /En tiempo real/.test(row.text || '') ? '📍 Ubicación en tiempo real' : '📍 Ubicación'
	if (row.text) return row.text
	return icons[row.type] || row.file_name || ''
}

export class Session {
	constructor(manager, accountId) {
		this.manager = manager
		this.accountId = accountId
		this.sock = null
		this.qr = null
		this.status = 'disconnected'
		this.stopped = false
		this.retries = 0
		this.groupNames = new Map()
	}

	get authDir() {
		return path.join(AUTH_DIR, String(this.accountId))
	}

	setStatus(status, phone = null) {
		const prev = this.status
		this.status = status
		stmt.setAccount.run(status, phone, this.accountId)
		this.manager.emit('event', { type: 'account.update', data: this.manager.accountInfo(this.accountId) })
		// Avisos al teléfono cuando un número deja de funcionar
		const name = stmt.getAccount.get(this.accountId)?.name || 'Un número'
		if (status === 'connected') {
			clearTimeout(this.alertTimer)
		} else if (status === 'logged_out' && prev !== 'logged_out' && !this.userLogout) {
			clearTimeout(this.alertTimer)
			const [title, body] = this.unlinkAlert || [`⚠️ ${name} se desvinculó`, 'WhatsApp cerró la sesión. Vuelve a vincularlo en Cuentas.']
			this.unlinkAlert = null
			this.alert(title, body)
		} else if (status === 'reconnecting' && prev === 'connected') {
			clearTimeout(this.alertTimer)
			this.alertTimer = setTimeout(() => {
				if (this.status !== 'connected' && !this.stopped) this.alert(`⚠️ ${name} está desconectado`, 'Lleva más de 10 minutos sin poder conectarse a WhatsApp.')
			}, 10 * 60000)
		}
	}

	/** WhatsApp rechazó un mensaje: con 463 (cuenta restringida) se pregunta hasta cuándo dura la restricción */
	onRejected(params) {
		this.rejectionAlert()
		if (String(params?.[0]) === '463') this.checkRestriction()
	}

	/** Pregunta a WhatsApp si la cuenta está restringida (como hace WhatsApp Web); máximo una vez por minuto */
	checkRestriction() {
		if (!this.sock?.fetchAccountReachoutTimelock || this.status !== 'connected') return
		if (Date.now() - (this.restrictionAskedAt || 0) < 60000) return
		this.restrictionAskedAt = Date.now()
		// La respuesta llega también como «connection.update» (reachoutTimeLock) y la guarda setRestriction
		this.sock.fetchAccountReachoutTimelock().then(r => this.setRestriction(r)).catch(() => {})
	}

	setRestriction(r) {
		if (!r) return
		const prev = stmt.getAccount.get(this.accountId)
		const was = prev?.restricted_until && prev.restricted_until > Date.now()
		if (r.isActive) {
			const until = r.timeEnforcementEnds ? new Date(r.timeEnforcementEnds).getTime() : Date.now() + 3600000
			if (was && Math.abs(prev.restricted_until - until) < 60000) return
			stmt.setRestriction.run(until, r.enforcementType || null, this.accountId)
			const when = new Date(until).toLocaleString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/Mexico_City' })
			note(this.accountId, 'restricted', when)
			if (!was) try { recordBan(this.accountId, 'restricted', { device: deviceLabel(prev?.device), until }) } catch {}
			if (!was) this.alert(`🚫 WhatsApp restringió «${prev?.name || 'un número'}» hasta ${when}`, 'No puede iniciar chats nuevos. Los masivos siguen con tus otros números y lo vuelven a usar cuando termine.')
		} else {
			if (!prev?.restricted_until) return
			stmt.setRestriction.run(null, null, this.accountId)
			if (was) note(this.accountId, 'unrestricted')
		}
		this.manager.emit('event', { type: 'account.update', data: this.manager.accountInfo(this.accountId) })
	}

	alert(title, body) {
		note(this.accountId, 'alert', title)
		sendPush({ title, body, url: '/#/accounts', badge: this.manager.totalUnread() })
	}

	/** Aviso (como máximo cada 6 h) cuando WhatsApp rechaza mensajes de este número */
	rejectionAlert() {
		const name0 = stmt.getAccount.get(this.accountId)?.name || 'Un número'
		if (maybeRest(this.accountId)) {
			note(this.accountId, 'rest', 'auto')
			this.alert(`😴 ${name0} entró en descanso`, 'WhatsApp le rechazó varios mensajes. No se usará en envíos masivos por unos días.')
			this.manager.emit('event', { type: 'account.update', data: this.manager.accountInfo(this.accountId) })
		}
		if (this.lastRejectionAlert && Date.now() - this.lastRejectionAlert < 6 * 3600000) return
		this.lastRejectionAlert = Date.now()
		const name = stmt.getAccount.get(this.accountId)?.name || 'Un número'
		this.alert(`⚠️ WhatsApp rechazó mensajes de ${name}`, 'Puede estar restringido. Deja de enviar desde ese número unos días.')
	}

	async start() {
		this.stopped = false
		this.userLogout = false
		const { state, saveCreds } = useSqliteAuthState(this.accountId, this.authDir)
		const version = await waVersion()
		// Proxies automáticos: si el número no tiene proxy aún, se le asigna uno antes de conectar (también antes de vincular)
		try { ensureAssigned(this.accountId) } catch {}
		// Dispositivo: los ya vinculados conservan el suyo; los que se van a vincular reciben uno distinto
		const acc = stmt.getAccount.get(this.accountId) || {}
		let device = acc.device
		if (!device && !hasAuth(this.accountId, this.authDir)) {
			device = pickDevice()
			try { db.prepare('UPDATE accounts SET device = ? WHERE id = ?').run(device, this.accountId) } catch {}
		}
		// Proxy propio (si tiene)
		let agent
		if (acc.proxy) {
			try { agent = await proxyAgent(acc.proxy) }
			catch (e) {
				note(this.accountId, 'proxy-error', e.message)
				// En automático se cambia solo a otro proxy; uno puesto a mano espera a que lo corrijas
				const did = acc.proxy_auto !== 0 ? onProxyFailure(this.accountId, e.message) : null
				if (did) {
					note(this.accountId, 'proxy-switch', did)
					this.setStatus('reconnecting')
					setTimeout(() => !this.stopped && this.start().catch(err => note(this.accountId, 'start-error', err.message)), 3000)
					return
				}
				this.proxyError = `No se pudo usar el proxy: ${e.message}`
				this.setStatus('error')
				return
			}
		}
		this.proxyError = null
		// Para saber si una falla es del proxy (no llegó a WhatsApp) o de WhatsApp
		this.usingProxy = Boolean(agent)
		this.reachedWa = false
		const sock = makeWASocket({
			version,
			logger,
			// Un solo caché de llaves por número, reutilizado en cada reconexión (antes se creaba uno nuevo
			// cada vez y el anterior nunca se cerraba: su temporizador lo dejaba en memoria para siempre)
			auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, logger, this.keyCache()) },
			browser: browserFor(device),
			...(agent ? { agent, fetchAgent: agent } : {}),
			syncFullHistory: false,
			markOnlineOnConnect: false,
			// Solo se devuelve el mensaje si coincide quién lo mandó (tú o el contacto): así lo pide la librería
			getMessage: async key => {
				if (key.fromMe !== false) {
					const sent = this.sentContent?.get(key.id)
					if (sent) return sent
				}
				const row = stmt.getMessage.get(this.accountId, key.id)
				if (!row || (typeof key.fromMe === 'boolean' && Boolean(row.from_me) !== key.fromMe)) return undefined
				if (row.raw) return JSON.parse(row.raw, BufferJSON.reviver).message
				return row.text ? { conversation: row.text } : undefined
			}
		})
		this.sock = sock
		this.setStatus('connecting')
		// WhatsApp confirma («ack») cada mensaje que le llega, pero la librería solo avisa cuando lo rechaza: sin esto el
		// mensaje se quedaba con el reloj hasta que el cliente lo recibía (si tenía el teléfono apagado, para siempre)
		sock.ws.on('CB:ack,class:message', node => { try { this.onServerAck(node.attrs || {}) } catch (e) { note(this.accountId, 'ack-error', e.message) } })

		sock.ev.on('creds.update', saveCreds)
		sock.ev.on('connection.update', u => this.onConnection(u))
		sock.ev.on('messaging-history.set', ({ chats, contacts, messages, lidPnMappings }) => {
			for (const m of lidPnMappings || []) rememberLid(m.lid, m.pn)
			this.saveContacts(contacts || [])
			db.transaction(() => {
				for (const c of chats || []) this.saveChat(c, true)
				for (const m of messages || []) this.saveMessage(m, false, true)
			})()
			this.manager.emit('event', { type: 'conversations.changed', data: { accountId: this.accountId } })
		})
		sock.ev.on('lid-mapping.update', m => rememberLid(m.lid, m.pn))
		sock.ev.on('contacts.upsert', c => this.saveContacts(c, true))
		sock.ev.on('contacts.update', c => {
			this.saveContacts(c)
			// Cambiaste la foto de este número desde el teléfono
			if (c.some(x => x.imgUrl && this.isMe(x.id))) this.photoSoon(2000 + Math.random() * 3000, true)
		})
		sock.ev.on('chats.upsert', chats => chats.forEach(c => this.saveChat(c, false)))
		sock.ev.on('chats.update', chats => {
			for (const c of chats) {
				if (typeof c.unreadCount === 'number' && c.unreadCount === 0) {
					const jid = canonicalJid(c.id)
					stmt.setChatUnread.run(0, this.accountId, jid)
					this.manager.emit('event', { type: 'conversation.update', data: this.manager.conversation(this.accountId, jid) })
				}
			}
		})
		sock.ev.on('messages.upsert', ({ messages, type }) => {
			for (const m of messages) {
				// Diagnóstico: contar mensajes entrantes en vivo por número (y los que llegan sin poder descifrarse)
				if (type === 'notify' && m?.key && !m.key.fromMe) {
					const s = (inStats[this.accountId] = inStats[this.accountId] || { rx: 0, empty: 0, lastAt: null })
					s.rx++
					s.lastAt = new Date().toISOString()
					if (!m.message) { s.empty++; note(this.accountId, 'rx-vacio', getContentType(m.message || {}) || 'sin-contenido') }
				}
				this.saveMessage(m, type === 'notify')
			}
		})
		sock.ev.on('messages.update', updates => {
			for (const { key, update } of updates) {
				// Leído desde el teléfono: WhatsApp avisa con el estado «leído» de un mensaje recibido
				if (!key.fromMe && typeof update.status === 'number' && update.status >= 4 && key.remoteJid) {
					this.clearUnread(canonicalJid(key.remoteJid, this.altOf(key)))
					continue
				}
				if (typeof update.status === 'number') {
					note(this.accountId, 'status', `${update.status} ${JSON.stringify(update.messageStubParameters || '')}`)
					if (update.status === 0) { stmt.forceStatus.run(0, rejectionText(update.messageStubParameters), this.accountId, key.id); this.onRejected(update.messageStubParameters) }
					else stmt.setStatus.run(update.status, this.accountId, key.id)
					this.manager.emit('event', {
						type: 'message.status',
						data: { accountId: this.accountId, id: key.id, status: update.status }
					})
				}
				const edited = update.message && normalizeMessageContent(update.message)?.editedMessage?.message
				if (edited) this.applyEdit(key.id, edited)
			}
		})
	}

	async onConnection({ connection, lastDisconnect, qr, reachoutTimeLock }) {
		// WhatsApp avisa cuando pone o quita una restricción a la cuenta
		if (reachoutTimeLock) this.setRestriction(reachoutTimeLock)
		if (qr) this.reachedWa = true // llegó a WhatsApp: el proxy funciona
		if (qr) {
			this.qr = await QRCode.toDataURL(qr, { margin: 1, width: 512 })
			this.setStatus('qr')
			this.manager.emit('event', { type: 'qr', data: { accountId: this.accountId, qr: this.qr } })
		}
		if (connection === 'open') {
			this.qr = null
			this.retries = 0
			this.reachedWa = true
			this.proxyFails = 0
			if (this.usingProxy) { try { onProxyOk(this.accountId) } catch {} }
			this.loggedOutRetries = 0
			this.restoredAuth = false
			const phone = this.sock.user?.id ? jidNormalizedUser(this.sock.user.id).split('@')[0] : null
			note(this.accountId, 'open')
			this.connectedAt = Date.now()
			markLinked(this.accountId)
			// Se vinculó con otro teléfono: la foto guardada era del anterior
			const before = stmt.getAccount.get(this.accountId)?.phone, other = Boolean(phone) && before !== phone
			if (other && before) clearPhoto(this.accountId)
			this.setStatus('connected', phone)
			this.probing = false
			this.probeFails = 0
			this.onUnblocked()
			// ¿Está restringida? (se pregunta unos segundos después de conectar)
			clearTimeout(this.restrictionTimer)
			this.restrictionTimer = setTimeout(() => this.checkRestriction(), 10000 + Math.random() * 20000)
			this.photoSoon(other ? 3000 + Math.random() * 3000 : 8000 + Math.random() * 40000, other)
		}
		if (connection === 'close') {
			const code = lastDisconnect?.error?.output?.statusCode
			note(this.accountId, 'close', `${code} ${lastDisconnect?.error?.message || ''} ${JSON.stringify(lastDisconnect?.error?.data || '')}`)
			this.sock = null
			if (this.stopped) return
			// «device_removed»: WhatsApp quitó este dispositivo vinculado (o lo quitaron desde el teléfono).
			// Se guarda qué pasó justo antes (un mensaje de un envío, o recién vinculado) para avisar y protegerlo.
			const removed = code === DisconnectReason.loggedOut && /device_removed/.test(JSON.stringify(lastDisconnect?.error?.data || ''))
			if (removed && !this.removedInfo) {
				const last = this.lastCampaignSend
				const linkedAt = stmt.getAccount.get(this.accountId)?.linked_at
				this.removedInfo = {
					at: Date.now(),
					campaignId: last && Date.now() - last.at < 120000 ? last.campaignId : null,
					secondsAfterSend: last ? Math.round((Date.now() - last.at) / 1000) : null,
					minutesAfterLink: linkedAt ? Math.round((Date.now() - linkedAt) / 60000) : null
				}
			}
			if (code === DisconnectReason.loggedOut) {
				// Estaba bloqueado y ahora WhatsApp cierra la sesión (pasa cuando lo desbloquean o se vuelve a registrar el número)
				const wasBlocked = stmt.getAccount.get(this.accountId)?.blocked_at
				if (wasBlocked) {
					this.probing = false
					db.prepare('UPDATE accounts SET blocked_at = NULL, blocked_next = NULL, blocked_checks = 0 WHERE id = ?').run(this.accountId)
					note(this.accountId, 'unblocked', 'WhatsApp cerró la sesión vinculada')
					const nm = stmt.getAccount.get(this.accountId)?.name || 'Un número'
					this.unlinkAlert = [`🔓 ${nm}: WhatsApp ya no rechaza su conexión`, 'Cerró la sesión vinculada (pasa cuando lo desbloquean o se vuelve a registrar el número). Vincúlalo otra vez en Cuentas; el calentamiento lo vuelve a madurar desde cero.']
				}
				// A veces WhatsApp responde 401 de forma pasajera: se reintenta una vez antes de dar la sesión por cerrada
				// (si WhatsApp dijo explícitamente que quitó el dispositivo, no se insiste)
				const registered = hasAuth(this.accountId, this.authDir)
				if (registered && !removed && (this.loggedOutRetries || 0) < 1) {
					this.loggedOutRetries = (this.loggedOutRetries || 0) + 1
					this.setStatus('reconnecting')
					setTimeout(() => !this.stopped && this.start().catch(e => note(this.accountId, 'start-error', e.message)), 5000)
					return
				}
				if (this.removedInfo) this.onRemoved(this.removedInfo)
				this.removedInfo = null
				// Las llaves se guardan unos días por si fue un error (salvo que WhatsApp dijera que quitó el dispositivo,
				// o que ya se hubiera intentado recuperar esta misma sesión)
				clearAuth(this.accountId, this.authDir, { keep: !removed && !this.restoredAuth })
				this.restoredAuth = false
				this.forgetKeys()
				markUnlinked(this.accountId)
				// La próxima vez que se vincule, recibe otro dispositivo
				try { db.prepare('UPDATE accounts SET device = NULL WHERE id = ?').run(this.accountId) } catch {}
				this.setStatus('logged_out')
				return
			}
			// Si ni siquiera llegó a WhatsApp por el proxy varias veces seguidas, el problema es el proxy: se cambia solo
			if (this.usingProxy && !this.reachedWa && ![401, 403, 411, 440, 515].includes(code)) {
				this.proxyFails = (this.proxyFails || 0) + 1
				if (this.proxyFails >= 3) {
					this.proxyFails = 0
					let did = null
					try { did = onProxyFailure(this.accountId, lastDisconnect?.error?.message) } catch {}
					if (did) { note(this.accountId, 'proxy-switch', did); this.retries = 0 }
				}
			}
			// WhatsApp rechaza la conexión (403): la cuenta está bloqueada o restringida. Tras varios intentos
			// seguidos se deja de insistir, para no seguir tocando a WhatsApp desde el mismo servidor.
			// En una revisión de un número bloqueado basta un intento (no se insiste)
			if (code === 403) {
				this.forbidden = (this.forbidden || 0) + 1
				if (this.forbidden >= (this.probing ? 1 : 5)) {
					this.forbidden = 0
					this.onBlocked()
					return
				}
			} else this.forbidden = 0
			// Revisión de un bloqueado que no llegó a WhatsApp (red, proxy): se deja para la siguiente revisión
			if (this.probing && code !== DisconnectReason.restartRequired) {
				this.probeFails = (this.probeFails || 0) + 1
				if (this.probeFails >= 3) {
					this.probing = false
					this.probeFails = 0
					const since = stmt.getAccount.get(this.accountId)?.blocked_at
					if (since) db.prepare('UPDATE accounts SET blocked_next = ? WHERE id = ?').run(nextBlockedCheck(since) ? Date.now() + 2 * 3600000 : null, this.accountId)
					this.setStatus('blocked')
					note(this.accountId, 'recheck', 'No se pudo revisar (no llegó a WhatsApp); se intenta otra vez en 2 h')
					return
				}
			}
			this.setStatus('reconnecting')
			const delay = code === DisconnectReason.restartRequired ? 0 : Math.min(30000, 2000 * 2 ** this.retries++)
			setTimeout(() => !this.stopped && this.start().catch(e => note(this.accountId, 'start-error', e.message)), delay)
		}
	}

	/**
	 * WhatsApp rechaza la conexión (403): la cuenta está bloqueada. No se vuelve a intentar en cada reinicio
	 * (cada intento toca a WhatsApp desde la IP de tus otros números): se revisa sola de vez en cuando, con un intento.
	 */
	onBlocked() {
		const a = stmt.getAccount.get(this.accountId) || {}
		const name = a.name || 'Un número'
		const now = Date.now()
		const probe = this.probing
		this.probing = false
		this.probeFails = 0
		// ¿Ya estaba bloqueado antes de este arranque? (aviso de bloqueo sin conexión después)
		const prior = a.blocked_at || priorBlock(this.accountId)
		const since = prior || now
		const checks = (a.blocked_checks || 0) + (probe ? 1 : 0)
		const next = nextBlockedCheck(since, now)
		db.prepare('UPDATE accounts SET blocked_at = ?, blocked_next = ?, blocked_checks = ? WHERE id = ?').run(since, next, checks, this.accountId)
		this.setStatus('blocked')
		if (prior) {
			note(this.accountId, 'recheck', next ? `Sigue bloqueado; se revisa otra vez ${new Date(next).toLocaleString('es-MX', { weekday: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/Mexico_City' })}` : 'Sigue bloqueado; ya no se revisa solo')
			return
		}
		let d = null
		try { d = recordBan(this.accountId, 'blocked', { device: deviceLabel(a.device) }) } catch {}
		// Su proxy queda en cuarentena: no se le da a otro número (esa IP ya está ligada a una cuenta bloqueada)
		try { if (quarantineProxyOf(this.accountId)) rebalance(this.manager) } catch {}
		this.alert(`⛔ ${name}: WhatsApp rechaza la conexión`, `La cuenta parece bloqueada. ${banSummary(d)} No se reintenta en cada reinicio: se revisa sola de vez en cuando (un intento) durante 2 semanas y te aviso si vuelve.`.replace(/\s+/g, ' '))
		this.manager.emit('account-blocked', { accountId: this.accountId })
	}

	/** Se conectó: si estaba bloqueado, volvió (descansa de masivos unos días y se avisa) */
	onUnblocked() {
		const a = stmt.getAccount.get(this.accountId)
		if (!a?.blocked_at) return
		db.prepare('UPDATE accounts SET blocked_at = NULL, blocked_next = NULL, blocked_checks = 0 WHERE id = ?').run(this.accountId)
		const days = Math.max(1, Math.round((Date.now() - a.blocked_at) / 864e5))
		note(this.accountId, 'unblocked', `Volvió después de ${days} día(s)`)
		try { setRest(this.accountId, 3) } catch {}
		this.alert(`🔓 ${a.name || 'Un número'} volvió`, 'WhatsApp ya lo deja conectarse. Descansa 3 días de masivos y el calentamiento lo vuelve a madurar poco a poco.')
		this.manager.emit('account-unblocked', { accountId: this.accountId })
	}

	/** WhatsApp quitó el dispositivo: se explica por qué parece haber pasado, descansa y se avisa al envío */
	onRemoved(info) {
		const name = stmt.getAccount.get(this.accountId)?.name || 'Un número'
		const camp = info.campaignId ? db.prepare('SELECT name FROM campaigns WHERE id = ?').get(info.campaignId)?.name : null
		let detail
		let body
		if (camp) {
			detail = `WhatsApp lo quitó ${info.secondsAfterSend} s después de enviar un mensaje del envío «${camp}»`
			body = `WhatsApp lo quitó ${info.secondsAfterSend} s después de enviar un mensaje de «${camp}». El envío sigue con los demás números. Déjalo descansar unos días antes de volver a vincularlo.`
			setRest(this.accountId, 3)
		} else if (info.minutesAfterLink != null && info.minutesAfterLink < 30) {
			detail = `WhatsApp lo quitó ${info.minutesAfterLink} min después de vincularlo`
			body = `WhatsApp lo volvió a quitar ${info.minutesAfterLink} min después de vincularlo: el número está marcado. Espera al menos 3 días antes de vincularlo otra vez.`
			setRest(this.accountId, 3)
		} else {
			detail = 'WhatsApp quitó el dispositivo vinculado'
			body = 'WhatsApp quitó este dispositivo vinculado. Si no lo quitaste tú desde el teléfono, espera un rato antes de volver a vincularlo.'
		}
		note(this.accountId, 'removed', detail)
		try {
			const d = recordBan(this.accountId, 'removed', { device: deviceLabel(stmt.getAccount.get(this.accountId)?.device), secondsAfterSend: info.secondsAfterSend, minutesAfterLink: info.minutesAfterLink })
			const sum = banSummary(d)
			if (sum) body = `${body} ${sum}`
		} catch {}
		this.unlinkAlert = [`⚠️ WhatsApp quitó «${name}»`, body]
		this.lastCampaignSend = null
		this.manager.emit('device-removed', { accountId: this.accountId, ...info })
	}

	/** agenda = vienen de los contactos guardados en el teléfono (no del historial) */
	saveContacts(contacts, agenda = false) {
		for (const c of contacts) {
			if (c.lid && c.phoneNumber) rememberLid(c.lid, c.phoneNumber)
			const jid = canonicalJid(c.phoneNumber || c.id, c.phoneNumber)
			if (!jid || isJidGroup(jid)) continue
			stmt.upsertContact.run({ jid, name: c.name || null, notify: c.notify || c.verifiedName || null, saved: agenda && c.name ? 1 : null })
		}
	}

	saveChat(c, fromHistory) {
		const jid = canonicalJid(c.id, c.pnJid)
		if (!jid || isJidBroadcast(jid) || isJidNewsletter(jid)) return
		if (isJidGroup(jid) && c.name) this.groupNames.set(jid, c.name)
		stmt.upsertChat.run({
			account_id: this.accountId,
			jid,
			name: c.name || null,
			unread: 0,
			last_ts: c.conversationTimestamp ? toMs(c.conversationTimestamp) : 0
		})
		if (fromHistory && c.unreadCount > 0) stmt.setChatUnread.run(c.unreadCount, this.accountId, jid)
	}

	clearUnread(jid) {
		if (!jid) return
		const row = db.prepare('SELECT unread FROM chats WHERE account_id = ? AND jid = ?').get(this.accountId, jid)
		if (!row?.unread) return
		stmt.setChatUnread.run(0, this.accountId, jid)
		this.manager.emit('event', { type: 'conversation.update', data: this.manager.conversation(this.accountId, jid) })
	}

	async groupName(jid) {
		if (this.groupNames.has(jid)) return this.groupNames.get(jid)
		try {
			const meta = await this.sock?.groupMetadata(jid)
			if (meta?.subject) {
				this.groupNames.set(jid, meta.subject)
				stmt.upsertChat.run({ account_id: this.accountId, jid, name: meta.subject, unread: 0, last_ts: 0 })
				this.manager.emit('event', { type: 'conversation.update', data: this.manager.conversation(this.accountId, jid) })
			}
		} catch {}
	}

	applyRevoke(id) {
		stmt.setDeleted.run(this.accountId, id)
		const row = stmt.getMessage.get(this.accountId, id)
		if (row) this.manager.emit('event', { type: 'message', data: this.manager.formatMessage(row) })
	}

	// ---- Editar / eliminar para todos (solo mensajes propios) ----
	ownMessage(id) {
		const row = stmt.getMessage.get(this.accountId, id)
		if (!row || !row.from_me) throw new Error('Solo puedes cambiar tus propios mensajes')
		if (row.deleted) throw new Error('Ese mensaje ya se eliminó')
		return row
	}
	msgKey(row) { return { remoteJid: row.remote_jid, id: row.id, fromMe: true, participant: row.participant || undefined } }

	/** WhatsApp permite editar un mensaje de texto durante 15 minutos después de enviarlo */
	async editMessage(id, text) {
		const sock = this.requireSocket()
		const row = this.ownMessage(id)
		if (row.type !== 'text') throw new Error('Solo se pueden editar mensajes de texto')
		if (Date.now() - row.ts > 15 * 60000) throw new Error('WhatsApp solo deja editar durante los primeros 15 minutos')
		const t = String(text || '').trim()
		if (!t) throw new Error('Escribe el mensaje')
		await sock.sendMessage(row.remote_jid, { text: t, edit: this.msgKey(row) })
		stmt.setText.run(t, this.accountId, id)
		const out = this.manager.formatMessage(stmt.getMessage.get(this.accountId, id))
		this.manager.emit('event', { type: 'message', data: out })
		return out
	}

	/** "Eliminar para todos": WhatsApp lo permite durante unos 2 días */
	async deleteForEveryone(id) {
		const sock = this.requireSocket()
		const row = this.ownMessage(id)
		if (Date.now() - row.ts > 2 * 864e5) throw new Error('WhatsApp solo deja eliminar para todos durante unos 2 días')
		await sock.sendMessage(row.remote_jid, { delete: this.msgKey(row) })
		stmt.setDeleted.run(this.accountId, id)
		const out = this.manager.formatMessage(stmt.getMessage.get(this.accountId, id))
		this.manager.emit('event', { type: 'message', data: out })
		return out
	}

	// ---- Perfil de WhatsApp de este número ----
	async getProfile() {
		const sock = this.requireSocket()
		const me = jidNormalizedUser(sock.user.id)
		const [picture, status] = await Promise.all([
			sock.profilePictureUrl(me, 'image').catch(() => null),
			sock.fetchStatus(me).then(list => { const st = list?.[0]?.status; return typeof st === 'string' ? st : st?.status ?? null }).catch(() => null)
		])
		if (picture) savePhotoUrl(this.accountId, picture).then(changed => changed && this.tellApp()).catch(() => {})
		return { phone: me.split('@')[0], name: sock.user?.name || sock.authState?.creds?.me?.name || '', status: status || '', picture }
	}
	isMe(jid) { const u = this.sock?.user; return Boolean(jid && u && (areJidsSameUser(jid, u.id) || (u.lid && areJidsSameUser(jid, u.lid)))) }
	/** El número del chat de un mensaje. En lo que escribes desde tu celular a veces viene el tuyo: ese no es el del cliente */
	altOf(key) { return key.fromMe && this.isMe(key.remoteJidAlt) && !this.isMe(key.remoteJid) ? undefined : key.remoteJidAlt }
	tellApp() { this.manager.emit('event', { type: 'account.update', data: this.manager.accountInfo(this.accountId) }) }
	/** Foto de este número para Cuentas y Envíos: se pide una vez al día, o cuando la cambias */
	photoSoon(ms, force) {
		if (!force && !photoDue(this.accountId)) return
		clearTimeout(this.photoTimer)
		this.photoTimer = setTimeout(async () => {
			if (this.stopped || this.status !== 'connected' || !this.sock) return
			if (await refreshPhoto(this.accountId, this.sock).catch(() => false)) this.tellApp()
		}, ms)
		this.photoTimer.unref?.()
	}
	async setProfileName(name) {
		const n = String(name || '').trim()
		if (!n) throw new Error('Escribe un nombre')
		if (n.length > 25) throw new Error('El nombre puede tener máximo 25 caracteres')
		const sock = this.requireSocket()
		await sock.updateProfileName(n)
		if (sock.user) sock.user.name = n
	}
	async setProfileStatus(text) {
		const t = String(text ?? '').trim()
		if (t.length > 139) throw new Error('La info puede tener máximo 139 caracteres')
		await this.requireSocket().updateProfileStatus(t)
	}
	/** La foto ya llega recortada en cuadro y en JPEG desde la app */
	async setProfilePhoto(jpeg) {
		if (!Buffer.isBuffer(jpeg) || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error('La foto debe ser JPG')
		const sock = this.requireSocket()
		await sock.query({ tag: 'iq', attrs: { to: 's.whatsapp.net', type: 'set', xmlns: 'w:profile:picture' }, content: [{ tag: 'picture', attrs: { type: 'image' }, content: jpeg }] })
		if (await savePhoto(this.accountId, jpeg).catch(() => false)) this.tellApp()
	}
	async removeProfilePhoto() {
		const sock = this.requireSocket()
		await sock.removeProfilePicture(jidNormalizedUser(sock.user.id))
		if (clearPhoto(this.accountId)) this.tellApp()
	}

	applyEdit(id, content) {
		const d = describe(normalizeMessageContent(content))
		if (!d?.text) return
		stmt.setText.run(d.text, this.accountId, id)
		const row = stmt.getMessage.get(this.accountId, id)
		if (row) this.manager.emit('event', { type: 'message', data: this.manager.formatMessage(row) })
	}

	saveMessage(m, live, fromHistory = false) {
		// Los mensajes decodificados de WhatsApp traen status = 0 («error») como valor por defecto aunque no venga en el mensaje;
		// solo se toma en cuenta si de verdad viene, y nunca el «error» de la sincronización del historial
		const ownStatus = m && Object.prototype.hasOwnProperty.call(m, 'status') && typeof m.status === 'number' ? m.status : null
		const status = ownStatus === null || (ownStatus === 0 && fromHistory) ? null : ownStatus
		const key = m.key
		if (!key?.remoteJid || !m.message) return
		const remote = jidNormalizedUser(key.remoteJid)
		if (isJidBroadcast(remote) || isJidNewsletter(remote)) return
		const content = unwrapMsg(m.message)
		if (!content) return

		const proto = content.protocolMessage
		if (proto?.editedMessage && proto.key?.id) return this.applyEdit(proto.key.id, proto.editedMessage)
		// "Eliminar para todos" (de tu celular o del cliente)
		if (proto && (proto.type === 0 || proto.type === 'REVOKE') && proto.key?.id) return this.applyRevoke(proto.key.id)
		if (proto) return

		if (content.reactionMessage) return this.applyReaction(content.reactionMessage, key, toMs(m.messageTimestamp), live, m.pushName)

		const d = describe(content)
		if (!d) return

		const jid = canonicalJid(key.remoteJid, this.altOf(key))
		const isGroup = isJidGroup(jid)
		const fromMe = Boolean(key.fromMe)
		const sender = fromMe ? null : isGroup ? canonicalJid(key.participant, key.participantAlt) : jid
		const ts = toMs(m.messageTimestamp)
		// Chat entre tus propios números (calentamiento): sin notificación, sin asistente y archivado
		const internal = isOwnJid(jid)

		if (!fromMe && !isGroup && m.pushName) stmt.upsertContact.run({ jid, name: null, notify: m.pushName, saved: null })
		if (isGroup && live) this.groupName(jid)

		const row = {
			account_id: this.accountId,
			id: key.id,
			jid,
			remote_jid: key.remoteJid,
			participant: key.participant || null,
			from_me: fromMe ? 1 : 0,
			sender,
			sender_name: fromMe ? null : m.pushName || null,
			ts,
			type: d.type,
			text: d.text ?? null,
			media_mime: d.media_mime ?? null,
			file_name: d.file_name ?? null,
			status: fromMe ? (status ?? (fromHistory ? 2 : 1)) : 0,
			raw: MEDIA_TYPES[getContentType(content)] ? JSON.stringify(m, (k, v) => (k === 'jpegThumbnail' || k === 'thumbnailDirectPath' ? undefined : BufferJSON.replacer(k, v))) : null
		}
		const inserted = stmt.insertMessage.run(row).changes > 0
		// El estado de error puede llegar fusionado en el mismo evento del mensaje ya guardado
		if (!inserted && fromMe && status !== null) {
			if (status === 0) {
				note(this.accountId, 'status', `0 ${JSON.stringify(m.messageStubParameters || '')}`)
				stmt.forceStatus.run(0, rejectionText(m.messageStubParameters), this.accountId, key.id)
				this.onRejected(m.messageStubParameters)
			} else {
				stmt.setStatus.run(status, this.accountId, key.id)
			}
			const saved = stmt.getMessage.get(this.accountId, key.id)
			if (saved) this.manager.emit('event', { type: 'message.status', data: { accountId: this.accountId, id: key.id, status: saved.status } })
		}
		stmt.upsertChat.run({
			account_id: this.accountId,
			jid,
			name: null,
			unread: inserted && live && !fromMe && !internal ? 1 : 0,
			last_ts: ts
		})
		if (!inserted) return
		const quoted = quotedOf(content)
		if (quoted) this.saveQuoted(key.id, quoted)
		// Las reacciones del historial vienen dentro del mismo mensaje
		for (const r of m.reactions || []) this.applyReaction({ key, text: r.text }, r.key || {}, toMs(m.messageTimestamp), false)
		if (internal) stmt.archiveChat.run(this.accountId, jid)
		// Si contestaste (desde la app o el teléfono), el chat ya está leído
		if (fromMe) stmt.setChatUnread.run(0, this.accountId, jid)

		const formatted = this.manager.formatMessage(stmt.getMessage.get(this.accountId, key.id))
		// Chat archivado o silenciado: la app no suena (como WhatsApp)
		const chatRow = db.prepare('SELECT archived, muted FROM chats WHERE account_id = ? AND jid = ?').get(this.accountId, jid)
		formatted.silent = Boolean(chatRow?.archived || chatRow?.muted || internal)
		this.manager.emit('event', { type: 'message', data: formatted })
		this.manager.emit('event', { type: 'conversation.update', data: this.manager.conversation(this.accountId, jid) })

		if (live && !fromMe && !internal) {
			// Fotos, audios y stickers se descargan al llegar; videos y documentos solo cuando se abren, para no llenar el disco
			if (row.raw && ['image', 'audio', 'sticker'].includes(row.type)) this.downloadMedia(key.id).catch(() => {})
			// La BAJA ya no se pone sola: solo a mano, en la info del chat
			// Asistente: entiende la respuesta (pagó, promesa, queja, número equivocado…) y actúa solo
			let intent = null
			if (!isGroup && row.text) {
				try { intent = smartIncoming({ accountId: this.accountId, jid, msgId: key.id, text: row.text, messageAt: row.ts }) } catch (e) { note(this.accountId, 'smart-error', e.message) }
				if (intent) {
					this.manager.emit('event', { type: 'message', data: this.manager.formatMessage(stmt.getMessage.get(this.accountId, key.id)) })
					this.manager.emit('event', { type: 'conversation.update', data: this.manager.conversation(this.accountId, jid) })
				}
			}
			const conv = this.manager.conversation(this.accountId, jid)
			if (!conv?.muted && !conv?.archived) sendPush({
				// Solo quién escribe; si el asistente entendió algo (pagó, promesa, queja…) va su emoji al inicio
				title: `${intent ? INTENTS[intent].tag.split(' ')[0] + ' ' : ''}${chatTitle(conv, jid)}`,
				body: (isGroup && row.sender_name ? `${row.sender_name}: ` : '') + preview(row),
				jid: `${this.accountId}:${jid}`,
				badge: this.manager.totalUnread()
			})
		}
	}

	saveQuoted(id, q) {
		const orig = stmt.getMessage.get(this.accountId, q.id)
		const phone = String(stmt.getAccount.get(this.accountId)?.phone || '')
		const who = q.participant ? canonicalJid(q.participant) : null
		const me = orig ? Boolean(orig.from_me) : Boolean(phone && who?.split('@')[0] === phone)
		const name = orig?.sender_name || (who && isPnUser(who) ? null : undefined)
		stmt.setQuoted.run(JSON.stringify({ id: q.id, me, who: me ? undefined : who || undefined, name: name || undefined, type: q.type, text: q.text, file: q.file }), this.accountId, id)
	}

	/** Reacción a un mensaje (👍, ❤️…): se guarda junto al mensaje; vacía = la quitaron */
	applyReaction(r, key, ts, live, pushName) {
		const row = r?.key?.id ? stmt.getMessage.get(this.accountId, r.key.id) : null
		if (!row || row.deleted) return
		const isGroup = isJidGroup(row.jid)
		const who = key.fromMe ? 'me' : isGroup ? canonicalJid(key.participant, key.participantAlt) || 'x' : row.jid
		const map = parse(row.reactions, {}), emoji = String(r.text || '').slice(0, 16)
		if ((map[who] || '') === emoji) return
		if (emoji) map[who] = emoji
		else delete map[who]
		stmt.setReactions.run(Object.keys(map).length ? JSON.stringify(map) : null, this.accountId, row.id)
		const out = this.manager.formatMessage(stmt.getMessage.get(this.accountId, row.id))
		out.silent = true
		out.reaction = true
		this.manager.emit('event', { type: 'message', data: out })
		if (!live || isOwnJid(row.jid)) return
		// En la lista de chats sale como en WhatsApp: «Reaccionó con 👍 a: …»
		const old = parse(db.prepare('SELECT reaction FROM chats WHERE account_id = ? AND jid = ?').get(this.accountId, row.jid)?.reaction)
		if (emoji) stmt.setChatReaction.run(JSON.stringify({ ts, emoji, id: row.id, me: who === 'me', text: preview(row).slice(0, 120) }), ts, this.accountId, row.jid)
		else if (old?.id === row.id) stmt.setChatReaction.run(null, 0, this.accountId, row.jid)
		const conv = this.manager.conversation(this.accountId, row.jid)
		this.manager.emit('event', { type: 'conversation.update', data: conv })
		if (emoji && who !== 'me' && row.from_me && !conv?.muted && !conv?.archived) sendPush({
			title: chatTitle(conv, row.jid),
			body: `${isGroup && pushName ? pushName + ' reaccionó' : 'Reaccionó'} con ${emoji} a: ${preview(row).slice(0, 120)}`,
			jid: `${this.accountId}:${row.jid}`,
			badge: this.manager.totalUnread()
		})
	}

	async react(id, emoji) {
		const sock = this.requireSocket()
		const row = stmt.getMessage.get(this.accountId, id)
		if (!row || row.deleted) throw new Error('No se encontró el mensaje')
		const text = String(emoji || '').slice(0, 16)
		await sock.sendMessage(row.remote_jid, { react: { text, key: { remoteJid: row.remote_jid, id, fromMe: Boolean(row.from_me), participant: row.participant || undefined } } })
		this.applyReaction({ key: { id }, text }, { fromMe: true }, Date.now(), true)
		return this.manager.formatMessage(stmt.getMessage.get(this.accountId, id))
	}

	/** Prepara el mensaje citado como lo pide WhatsApp (con el mismo chat al que se responde) */
	quotedFor(jid, id) {
		const row = stmt.getMessage.get(this.accountId, id)
		if (!row || row.deleted || row.jid !== canonicalJid(jid)) return null
		let message = null
		try { if (row.raw) message = unwrapMsg(JSON.parse(row.raw, BufferJSON.reviver).message) } catch {}
		if (!message) message = { conversation: row.text || preview(row) }
		return { key: { remoteJid: jid, id, fromMe: Boolean(row.from_me), participant: isJidGroup(jid) ? row.participant || undefined : undefined }, message }
	}

	/** Descarga (o reutiliza) el archivo de un mensaje multimedia y devuelve la ruta local */
	async downloadMedia(id) {
		const row = stmt.getMessage.get(this.accountId, id)
		if (!row) throw new Error('Mensaje no encontrado')
		if (row.media_path && fs.existsSync(row.media_path)) return row
		if (!row.raw) throw new Error('El mensaje no tiene multimedia')
		const msg = JSON.parse(row.raw, BufferJSON.reviver)
		msg.message = unwrapMsg(msg.message)
		// Sticker animado Lottie: el navegador no lo puede mostrar; se usa su imagen PNG
		const st = msg.message?.stickerMessage
		if (st && (st.isLottie || /application\/was/.test(st.mimetype || '')) && st.pngThumbnail?.length) {
			const file = this.writeMedia(id, Buffer.from(st.pngThumbnail), 'image/png', null)
			db.prepare('UPDATE messages SET media_path = ?, media_mime = ? WHERE account_id = ? AND id = ?').run(file, 'image/png', this.accountId, id)
			this.manager.emit('event', { type: 'message', data: this.manager.formatMessage(stmt.getMessage.get(this.accountId, id)) })
			return stmt.getMessage.get(this.accountId, id)
		}
		const buffer = await downloadMediaMessage(msg, 'buffer', {}, {
			logger,
			reuploadRequest: this.sock?.updateMediaMessage
		})
		const file = this.writeMedia(id, buffer, row.media_mime, row.file_name)
		stmt.setMedia.run(file, this.accountId, id)
		this.manager.emit('event', { type: 'message', data: this.manager.formatMessage(stmt.getMessage.get(this.accountId, id)) })
		return stmt.getMessage.get(this.accountId, id)
	}

	writeMedia(id, buffer, mime, fileName) {
		const dir = path.join(MEDIA_DIR, String(this.accountId))
		fs.mkdirSync(dir, { recursive: true })
		const base = (mime || '').split(';')[0]
		const ext = EXT[base] || path.extname(fileName || '').slice(1) || base.split('/')[1] || 'bin'
		const file = path.join(dir, `${safe(id)}.${safe(ext)}`)
		fs.writeFileSync(file, buffer)
		return file
	}

	/** Código de 8 caracteres para vincular desde WhatsApp › Dispositivos vinculados › Vincular con número */
	async pairingCode(phone) {
		const digits = String(phone).replace(/\D/g, '')
		if (!digits) throw new Error('Número inválido')
		if (!this.sock || this.status !== 'qr') throw new Error('La cuenta debe estar esperando vinculación')
		if (this.sock.authState.creds.registered) throw new Error('La cuenta ya está vinculada')
		try {
			return await this.sock.requestPairingCode(digits)
		} catch (e) {
			const why = `${e?.message || ''} ${JSON.stringify(e?.data || '')}`
			note(this.accountId, 'pairing-error', why.slice(0, 300))
			if (/rate|overlimit|429/i.test(why)) throw new Error('WhatsApp pidió esperar antes de dar otro código. Intenta en unos minutos o vincula con el QR.')
			if (e?.output?.statusCode === 408 || /timed? ?out/i.test(why)) throw new Error('WhatsApp no respondió a tiempo. Intenta otra vez.')
			throw new Error('WhatsApp no aceptó la solicitud del código. Revisa el número (con lada del país) o vincula con el QR.')
		}
	}

	requireSocket() {
		if (!this.sock || this.status !== 'connected') throw new Error('Esta cuenta no está conectada')
		return this.sock
	}

	/** Si la cuenta se está reconectando, espera a que vuelva (hasta `ms`) en vez de fallar de inmediato */
	async waitSocket(ms = 15000) {
		const end = Date.now() + ms
		while ((!this.sock || this.status !== 'connected') && !this.stopped && ['connecting', 'reconnecting'].includes(this.status) && Date.now() < end) {
			await new Promise(r => setTimeout(r, 500))
		}
		return this.requireSocket()
	}

	/**
	 * Manda con reintentos: si se cae la conexión a medio envío, espera a que vuelva y lo manda otra vez con el
	 * mismo ID de mensaje, así WhatsApp nunca lo entrega dos veces.
	 */
	async relayReliable(jid, message, messageId, kind) {
		let last
		for (let attempt = 0; attempt < 3; attempt++) {
			const sock = await this.waitSocket(attempt ? 25000 : 15000)
			try {
				await sock.relayMessage(jid, message, { messageId })
				note(this.accountId, 'sent', kind)
				return
			} catch (e) {
				last = e
				note(this.accountId, 'send-error', `${kind}: ${e.message}`)
				const transient = /closed|timed? ?out|timeout|connection|socket|stream|ECONN|ETIMEDOUT|EPIPE|lost|not open/i.test(String(e?.message || e))
				if (!transient) break
				await new Promise(r => setTimeout(r, 1500 * (attempt + 1)))
			}
		}
		throw last
	}

	/** Ubicación normal o burbuja de tiempo real, con reintentos y sin duplicados */
	async sendLocationMessage(jid, content, kind) {
		const sock = await this.waitSocket()
		const full = generateWAMessageFromContent(jid, content, { userJid: sock.user?.id, messageId: generateMessageIDV2(sock.user?.id) })
		// Si el teléfono del cliente pide que se reenvíe (no pudo descifrarlo), se reenvía igual y no como texto
		this.sentContent = this.sentContent || new Map()
		this.sentContent.set(full.key.id, full.message)
		if (this.sentContent.size > 200) this.sentContent.delete(this.sentContent.keys().next().value)
		await this.relayReliable(jid, full.message, full.key.id, kind)
		this.saveMessage(full, false)
		this.track(full.key.id, jid, full.message)
		const row = stmt.getMessage.get(this.accountId, full.key.id)
		if (!row) throw new Error('Se mandó, pero no se pudo guardar en el chat. Actualiza la página.')
		return this.manager.formatMessage(row)
	}

	async send(jid, content, localMedia, { quoteId, ...opts } = {}) {
		const sock = this.requireSocket()
		const quoted = quoteId ? this.quotedFor(jid, quoteId) : null
		if (quoted) opts.quoted = quoted
		let sent
		try {
			sent = await sock.sendMessage(jid, content, opts)
		} catch (e) {
			note(this.accountId, 'send-error', e.message)
			throw e
		}
		note(this.accountId, 'sent', Object.keys(content)[0])
		this.saveMessage(sent, false)
		if (localMedia) {
			const file = this.writeMedia(sent.key.id, localMedia.buffer, localMedia.mime, localMedia.fileName)
			stmt.setMedia.run(file, this.accountId, sent.key.id)
		}
		this.track(sent.key.id, jid, sent.message)
		return this.manager.formatMessage(stmt.getMessage.get(this.accountId, sent.key.id))
	}

	/** WhatsApp ya tiene el mensaje: pasa del reloj a una palomita (y deja de vigilarse) */
	onServerAck({ id, error }) {
		if (!id) return
		this.outbox?.delete(id)
		if (error) return // los rechazos llegan aparte como estado 0
		if (!stmt.setStatus.run(2, this.accountId, id).changes) {
			// Llegó antes de que el mensaje se guardara: se aplica al guardarlo
			this.earlyAcks ||= new Map()
			this.earlyAcks.set(id, Date.now())
			if (this.earlyAcks.size > 300) this.earlyAcks.delete(this.earlyAcks.keys().next().value)
			return
		}
		this.emitStatus(id)
	}

	emitStatus(id) {
		const row = stmt.getMessage.get(this.accountId, id)
		if (row?.from_me) this.manager.emit('event', { type: 'message.status', data: { accountId: this.accountId, id, status: row.status } })
	}

	/**
	 * Vigila cada mensaje enviado hasta que WhatsApp confirme que le llegó. Si la conexión se cae justo al mandarlo
	 * (el mensaje se pierde sin error), se vuelve a mandar solo con el mismo identificador (el cliente nunca lo ve
	 * dos veces). Si no se puede en 20 minutos, queda como «No enviado».
	 */
	track(id, jid, message) {
		if (!id || !message) return
		this.sentContent ||= new Map()
		this.sentContent.set(id, message)
		if (this.sentContent.size > 200) this.sentContent.delete(this.sentContent.keys().next().value)
		if (this.earlyAcks?.delete(id)) { stmt.setStatus.run(2, this.accountId, id); this.emitStatus(id); return }
		this.outbox ||= new Map()
		this.outbox.set(id, { jid, message, sock: this.sock, at: Date.now(), first: Date.now(), tries: 0 })
		if (!this.outboxTimer) {
			this.outboxTimer = setInterval(() => this.checkOutbox().catch(e => note(this.accountId, 'outbox-error', e.message)), 15000)
			this.outboxTimer.unref?.()
		}
	}

	async checkOutbox() {
		if (!this.outbox?.size || this.outboxBusy) return
		this.outboxBusy = true
		try {
			for (const [id, e] of [...this.outbox]) {
				const row = stmt.getMessage.get(this.accountId, id)
				// Ya tiene palomita (o se entregó, lo rechazó WhatsApp o se borró)
				if (!row || row.status !== 1 || row.deleted) { this.outbox.delete(id); continue }
				const now = Date.now()
				if (e.tries >= 3 || now - e.first > 20 * 60e3) {
					this.outbox.delete(id)
					this.notSent(row, 'No llegó a WhatsApp: se cayó la conexión del número. Vuelve a enviarlo.')
					continue
				}
				const sock = this.sock
				if (!sock || this.status !== 'connected') continue
				// Con la misma conexión se espera más (a veces la confirmación tarda); si se reconectó, se manda ya
				if (now - Math.max(e.at, this.connectedAt || 0) < (e.sock === sock ? 90e3 : 15e3)) continue
				// Nunca fuera del horario legal (7 a 22 h en la hora del cliente)
				const h = localHour(String(row.jid).split('@')[0], now)
				if (h < 7 || h >= 22) {
					this.outbox.delete(id)
					this.notSent(row, 'No llegó a WhatsApp y ya es fuera de horario (7 a 22 h del cliente). Vuelve a enviarlo mañana.')
					continue
				}
				e.tries++
				e.at = now
				e.sock = sock
				note(this.accountId, 'reenvio', `${id} intento ${e.tries}`)
				try { await sock.relayMessage(e.jid, e.message, { messageId: id }) } catch (err) { note(this.accountId, 'send-error', `reenvío: ${err.message}`) }
				await new Promise(r => setTimeout(r, 2000 + Math.random() * 4000))
			}
		} finally {
			this.outboxBusy = false
		}
	}

	notSent(row, why) {
		stmt.forceStatus.run(0, why, this.accountId, row.id)
		this.emitStatus(row.id)
		// Si era de un envío masivo, queda como fallido para poder usar «Reintentar fallidos»
		try { db.prepare("UPDATE campaign_items SET status = 'failed', error = ? WHERE message_id = ? AND status = 'sent'").run(why, row.id) } catch {}
	}

	/** «Volver a enviar» un mensaje que se quedó con el reloj: mismo identificador, así nunca llega repetido */
	async resendSame(id) {
		const row = stmt.getMessage.get(this.accountId, id)
		if (!row || !row.from_me) throw new Error('No se encontró el mensaje')
		if (row.status !== 1) return this.manager.formatMessage(row)
		const message = this.sentContent?.get(id) || (row.raw ? JSON.parse(row.raw, BufferJSON.reviver).message : row.text ? { extendedTextMessage: { text: row.text } } : null)
		if (!message) throw new Error('Este mensaje no se puede volver a enviar')
		const sock = this.requireSocket()
		await sock.relayMessage(row.remote_jid, message, { messageId: id })
		note(this.accountId, 'reenvio', `${id} a mano`)
		this.track(id, row.remote_jid, message)
		return this.manager.formatMessage(stmt.getMessage.get(this.accountId, id))
	}

	/** Ubicación normal de WhatsApp (pin con nombre y dirección) */
	async sendLocation(jid, { lat, lng, name, address, jpegThumbnail, isLive }) {
		const loc = { degreesLatitude: lat, degreesLongitude: lng }
		if (isLive) { loc.isLive = true; loc.accuracyInMeters = 10 }
		if (name) loc.name = name
		if (address) loc.address = address
		if (jpegThumbnail) loc.jpegThumbnail = jpegThumbnail
		return this.sendLocationMessage(jid, { locationMessage: loc }, 'locationMessage')
	}

	/**
	 * Burbuja de «ubicación en tiempo real» de WhatsApp en el punto dado (el que eligió el usuario en el mapa).
	 * Desde un dispositivo vinculado WhatsApp no deja mandar las actualizaciones (eso solo lo hace la app del
	 * teléfono): el cliente ve ese punto fijo.
	 */
	async sendLiveLocation(jid, { lat, lng, accuracy, speed, heading, caption, jpegThumbnail }) {
		// Mismos campos que manda la app del teléfono (siempre trae la precisión)
		const live = { degreesLatitude: lat, degreesLongitude: lng, accuracyInMeters: Number.isFinite(accuracy) && accuracy > 0 ? Math.round(accuracy) : 10 }
		if (Number.isFinite(speed)) live.speedInMps = speed
		if (Number.isFinite(heading)) live.degreesClockwiseFromMagneticNorth = Math.round(heading) % 360
		if (caption) live.caption = caption
		let m
		if (!jpegThumbnail) m = await this.sendLocationMessage(jid, { liveLocationMessage: live }, 'liveLocationMessage')
		else {
			try {
				m = await this.sendLocationMessage(jid, { liveLocationMessage: { ...live, jpegThumbnail } }, 'liveLocationMessage')
			} catch (e) {
				// Si WhatsApp no la acepta con la miniatura del mapa, se manda sin ella
				if (/no está conectada/.test(e.message)) throw e
				note(this.accountId, 'send-error', `liveLocationMessage sin miniatura tras: ${e.message}`)
				m = await this.sendLocationMessage(jid, { liveLocationMessage: live }, 'liveLocationMessage')
			}
		}
		this.watchLiveDelivery(jid, m.id, { lat, lng, caption, jpegThumbnail })
		return m
	}

	/**
	 * WhatsApp a veces no entrega la burbuja de tiempo real cuando sale de un dispositivo vinculado (se queda con el
	 * reloj). Si en 15 s no llega la confirmación de entrega, se manda el mismo punto como ubicación marcada «en tiempo
	 * real», que sí se entrega siempre, y la burbuja original queda marcada como no entregada.
	 */
	watchLiveDelivery(jid, id, p, waitMs = 15000) {
		const timer = setTimeout(async () => {
			try {
				const row = stmt.getMessage.get(this.accountId, id)
				if (!row || row.status >= 3) return
				note(this.accountId, 'send-error', `liveLocationMessage sin entregar (${row.status}); se manda como ubicación`)
				await this.sendLocation(jid, { lat: p.lat, lng: p.lng, name: p.caption, jpegThumbnail: p.jpegThumbnail, isLive: true })
				const now = stmt.getMessage.get(this.accountId, id)
				if (now && now.status < 3) {
					stmt.forceStatus.run(0, 'WhatsApp no entregó la burbuja de tiempo real; se mandó otra vez como ubicación', this.accountId, id)
					this.manager.emit('event', { type: 'message', data: this.manager.formatMessage(stmt.getMessage.get(this.accountId, id)) })
				}
			} catch (e) {
				note(this.accountId, 'send-error', `respaldo de ubicación: ${e.message}`)
			}
		}, waitMs)
		timer.unref?.()
	}

	async markRead(jid) {
		stmt.setChatUnread.run(0, this.accountId, jid)
		if (!this.sock || this.status !== 'connected') return
		// Solo los que aún no se habían marcado (WhatsApp no vuelve a mandar «leído» de mensajes ya leídos)
		this.readIds ||= new Set()
		const rows = db.prepare(`
			SELECT id, remote_jid, participant FROM messages
			WHERE account_id = ? AND jid = ? AND from_me = 0 AND ts > ? ORDER BY ts DESC LIMIT 20`).all(this.accountId, jid, Date.now() - 30 * 864e5)
			.filter(r => !this.readIds.has(r.id))
		if (!rows.length) return
		for (const r of rows) this.readIds.add(r.id)
		if (this.readIds.size > 3000) this.readIds = new Set([...this.readIds].slice(-1500))
		await this.sock.readMessages(rows.map(r => ({
			remoteJid: r.remote_jid, id: r.id, participant: r.participant || undefined, fromMe: false
		}))).catch(() => {})
	}

	// Foto de perfil del contacto (URL del CDN de WhatsApp)
	// «Info.» (estado) y perfil de empresa de un contacto
	async contactAbout(jid) {
		if (!this.sock || this.status !== 'connected') return {}
		const [about, biz] = await Promise.all([
			this.sock.fetchStatus(jid).then(list => { const st = list?.[0]?.status; return typeof st === 'string' ? st : st?.status ?? null }).catch(() => null),
			this.sock.getBusinessProfile ? this.sock.getBusinessProfile(jid).catch(() => null) : null
		])
		return { about: about || null, business: biz ? { description: biz.description || null, email: biz.email || null, website: [].concat(biz.website || []).filter(Boolean), address: biz.address || null, category: biz.category || null } : null }
	}

	async profilePictureUrl(jid) {
		if (!this.sock || this.status !== 'connected') return null
		try { return await this.sock.profilePictureUrl(jid, 'image') } catch { return null }
	}

	// Presencia ("en línea", "escribiendo…") para que el calentamiento se vea natural
	async setPresence(jid, state) {
		if (!this.sock || this.status !== 'connected') return
		try { await this.sock.sendPresenceUpdate(state, jid) } catch {}
	}

	// "En línea" un rato (como quien abre WhatsApp) y luego vuelve a desconectado.
	// Si ya estaba en línea, solo alarga el tiempo.
	async online(ms = 45000) {
		if (!this.sock || this.status !== 'connected') return
		const until = Date.now() + ms
		// Ya estaba en línea por más tiempo (por ejemplo, escribiendo un mensaje largo): no lo acorta
		if (this.offlineTimer && until <= (this.onlineUntil || 0)) return
		if (!this.offlineTimer) { try { await this.sock.sendPresenceUpdate('available') } catch {} }
		clearTimeout(this.offlineTimer)
		this.onlineUntil = until
		this.offlineTimer = setTimeout(() => {
			this.offlineTimer = null
			if (this.sock && this.status === 'connected') this.sock.sendPresenceUpdate('unavailable').catch(() => {})
		}, ms)
	}

	// Al abrir un chat el teléfono empieza a ver si el otro está «en línea» o «escribiendo»
	async watchPresence(jid) {
		if (!this.sock || this.status !== 'connected') return
		try { await this.sock.presenceSubscribe(jid) } catch {}
	}

	// ---- Para el calentamiento: estados y grupo entre tus números ----
	// Estado visible SOLO para tus números vinculados: la lista de quién lo recibe se arma aquí y solo admite
	// números que son cuentas de esta app. Ningún contacto o cliente recibe el estado (ni puede verlo).
	async postStatus(content, jids, opts = {}) {
		const sock = this.requireSocket()
		const me = jidNormalizedUser(sock.user.id)
		const list = [...new Set((jids || []).map(j => jidNormalizedUser(j)))].filter(j => j && j !== me && isPnUser(j) && isOwnJid(j))
		if (!list.length || list.length !== new Set(jids).size) throw new Error('Estado cancelado: solo se publica para tus números vinculados')
		const sent = await sock.sendMessage('status@broadcast', content, { ...opts, statusJidList: list, broadcast: true })
		return { id: sent?.key?.id, from: jidNormalizedUser(sock.user.id) }
	}
	async viewStatus(posterJid, id) {
		if (!this.sock || this.status !== 'connected') return
		await this.sock.readMessages([{ remoteJid: 'status@broadcast', id, participant: posterJid, fromMe: false }]).catch(() => {})
	}
	async createGroup(subject, jids) {
		const g = await this.requireSocket().groupCreate(subject, jids)
		return g?.id
	}
	async addToGroup(gid, jids) {
		await this.requireSocket().groupParticipantsUpdate(gid, jids, 'add')
	}
	/** Teléfonos (solo dígitos) de quienes de verdad quedaron en un grupo */
	async groupParticipantPhones(gid) {
		const meta = await this.requireSocket().groupMetadata(gid)
		const out = new Set()
		for (const p of meta?.participants || []) {
			let pn = p.phoneNumber || (isPnUser(p.id) ? p.id : null)
			if (!pn && isLidUser(p.id)) pn = db.prepare('SELECT pn FROM lid_map WHERE lid = ?').get(jidNormalizedUser(p.id))?.pn
			if (pn) out.add(String(pn).split('@')[0].replace(/\D/g, ''))
		}
		return [...out]
	}
	async recording(jid, ms) {
		if (!this.sock || this.status !== 'connected') return
		try { await this.sock.sendPresenceUpdate('recording', jid) } catch {}
		await new Promise(r => setTimeout(r, ms))
		try { await this.sock.sendPresenceUpdate('paused', jid) } catch {}
	}
	myJid() { return this.sock?.user?.id ? jidNormalizedUser(this.sock.user.id) : null }

	// Reacciona (emoji) al último mensaje recibido en una conversación (para el calentamiento)
	async reactLast(jid, emoji) {
		if (!this.sock || this.status !== 'connected') return false
		const row = db.prepare('SELECT id, remote_jid, participant FROM messages WHERE account_id = ? AND jid = ? AND from_me = 0 ORDER BY ts DESC LIMIT 1').get(this.accountId, jid)
		if (!row) return false
		try {
			await this.sock.sendMessage(row.remote_jid, { react: { text: emoji, key: { remoteJid: row.remote_jid, id: row.id, fromMe: false, participant: row.participant || undefined } } })
			return true
		} catch { return false }
	}

	// ---- Para el calentamiento: acciones de app (no son mensajes) ----
	// Guarda a otro de tus números como contacto (también en la agenda del teléfono)
	async saveContact(jid, fullName) {
		const sock = this.requireSocket()
		if (!isOwnJid(jid)) throw new Error('Solo se guardan tus propios números')
		const name = String(fullName || '').trim().slice(0, 60)
		if (!name) throw new Error('Falta el nombre')
		await sock.addOrEditContact(jid, { fullName: name, firstName: name.split(' ')[0], saveOnPrimaryAddressbook: true })
	}
	// Destaca (⭐) un mensaje recibido
	async starMessage(jid, id, fromMe = false) {
		const sock = this.requireSocket()
		await sock.chatModify({ star: { messages: [{ id, fromMe }], star: true } }, jid)
	}
	// Fija un chat arriba
	async pinChat(jid, pin = true) {
		const sock = this.requireSocket()
		await sock.chatModify({ pin }, jid)
	}
	// Silencia un chat (ms) o lo vuelve a activar (0)
	async muteChat(jid, ms) {
		const sock = this.requireSocket()
		await sock.chatModify({ mute: ms ? Date.now() + ms : null }, jid)
	}

	keyCache() {
		if (!this._keyCache) this._keyCache = new NodeCache({ stdTTL: 300, useClones: false, deleteOnExpire: true })
		return this._keyCache
	}
	/** Al desvincular se vacía el caché: las llaves viejas no deben usarse con una vinculación nueva */
	forgetKeys() { try { this._keyCache?.flushAll() } catch {} }

	async stop() {
		this.stopped = true
		clearInterval(this.outboxTimer); this.outboxTimer = null
		try { this.sock?.end(undefined) } catch {}
		this.sock = null
	}

	async logout() {
		this.stopped = true
		clearInterval(this.outboxTimer); this.outboxTimer = null
		try { await this.sock?.logout() } catch {}
		this.sock = null
		clearAuth(this.accountId, this.authDir)
		this.forgetKeys()
		this.qr = null
		this.userLogout = true
		markUnlinked(this.accountId)
		this.setStatus('logged_out')
	}
}

const STAGGER_MS = () => process.env.NO_STAGGER ? 0 : 8000 + Math.random() * 12000

export class SessionManager extends EventEmitter {
	constructor() {
		super()
		this.sessions = new Map()
		// Los números restringidos se revisan cada 20 minutos para saber si ya se levantó la restricción
		setInterval(() => {
			for (const s of this.sessions.values()) {
				if (s instanceof CloudSession || s.status !== 'connected') continue
				const a = stmt.getAccount.get(s.accountId)
				if (a?.restricted_until) s.checkRestriction()
			}
		}, 20 * 60000).unref?.()
		// Números bloqueados por WhatsApp: se revisan solos de vez en cuando (uno a la vez, con un solo intento)
		setInterval(() => { try { this.recheckBlocked() } catch (e) { note(null, 'recheck-error', e.message) } }, 5 * 60000).unref?.()
		// Cuando un chat con LID se junta con el del número real, la lista se vuelve a cargar
		onLidMerged(accs => { for (const accountId of accs) this.emit('event', { type: 'conversations.changed', data: { accountId } }) })
		setTimeout(() => {
			try { const r = repairLids(); if (r.learned || r.merged) note(null, 'lid-repair', `${r.learned} equivalencias, ${r.merged} chats juntados`) } catch (e) { note(null, 'lid-repair-error', e.message) }
		}, 15000).unref?.()
	}

	/** Revisa el siguiente número bloqueado al que ya le toca (uno por vuelta) */
	recheckBlocked() {
		const now = Date.now()
		const due = db.prepare("SELECT id FROM accounts WHERE blocked_at IS NOT NULL AND blocked_next IS NOT NULL AND blocked_next <= ? AND (kind IS NULL OR kind != 'cloud') ORDER BY blocked_next LIMIT 1").get(now)
		if (!due) return
		const s = this.sessions.get(due.id)
		if (s?.sock || s?.probing) return
		if (!hasAuth(due.id, path.join(AUTH_DIR, String(due.id)))) {
			// Ya no tiene la sesión guardada: no hay nada que revisar (hay que vincularlo de nuevo)
			db.prepare('UPDATE accounts SET blocked_next = NULL WHERE id = ?').run(due.id)
			return
		}
		// Mientras se revisa no se vuelve a elegir (si la revisión no termina, se reintenta en 30 min)
		db.prepare('UPDATE accounts SET blocked_next = ? WHERE id = ?').run(now + 30 * 60000, due.id)
		this.probe(due.id).catch(e => note(due.id, 'start-error', e.message))
	}

	/** Un solo intento de conexión de un número bloqueado: si WhatsApp lo rechaza otra vez, se queda bloqueado */
	async probe(accountId) {
		let s = this.sessions.get(accountId)
		if (!s) {
			s = new Session(this, accountId)
			this.sessions.set(accountId, s)
		}
		if (s.sock) return s
		s.probing = true
		s.probeFails = 0
		s.forbidden = 0
		note(accountId, 'recheck', 'Revisando si WhatsApp ya lo deja conectarse')
		s.setStatus('reconnecting')
		await s.start()
		return s
	}

	async startAll() {
		let started = 0
		try { adoptPhotos() } catch (e) { note(null, 'photo-error', e.message) }
		for (const { id } of db.prepare('SELECT id FROM accounts').all()) {
			// Solo se reconectan automáticamente las cuentas ya vinculadas
			if (stmt.getAccount.get(id)?.kind === 'cloud') {
				await this.start(id).catch(e => note(id, 'start-error', e.message))
				continue
			}
			const linked = hasAuth(id, path.join(AUTH_DIR, String(id)))
			// Bloqueado por WhatsApp: no se reconecta en cada arranque; se revisa solo de vez en cuando
			if (linked && stmt.getAccount.get(id)?.blocked_at) {
				note(id, 'boot', 'blocked')
				stmt.setAccount.run('blocked', null, id)
				continue
			}
			note(id, 'boot', linked ? 'linked' : 'not-linked')
			if (linked) {
				// Los números se conectan uno por uno, con 8–20 s entre cada uno (no todos en el mismo segundo)
				if (started++ > 0) {
					stmt.setAccount.run('reconnecting', null, id)
					await new Promise(r => setTimeout(r, STAGGER_MS()))
				}
				await this.start(id).catch(e => logger.error(e))
			} else {
				stmt.setAccount.run('logged_out', null, id)
			}
		}
	}

	async start(accountId) {
		let s = this.sessions.get(accountId)
		const isCloud = stmt.getAccount.get(accountId)?.kind === 'cloud'
		if (!s) {
			s = isCloud ? new CloudSession(this, accountId) : new Session(this, accountId)
			this.sessions.set(accountId, s)
		}
		if (isCloud) await s.start()
		else if (!s.sock) await s.start()
		return s
	}

	get(accountId) {
		const s = this.sessions.get(accountId)
		if (!s) throw new Error('Esta cuenta no está conectada')
		return s
	}

	/** Vuelve a usar la sesión que WhatsApp cerró sola (sin escanear el QR). Si de verdad se desvinculó, no conecta */
	async restoreSession(accountId) {
		const s = this.sessions.get(accountId)
		if (s?.sock || (s && s.status !== 'logged_out')) throw new Error('Solo se puede con un número desvinculado (sin QR abierto)')
		const a = restoreAuth(accountId)
		db.prepare('UPDATE accounts SET device = ?, linked_at = ? WHERE id = ?').run(a.device, a.linked_at, accountId)
		note(accountId, 'auth-restored', new Date(a.archived_at).toISOString())
		if (s) { s.restoredAuth = true; s.loggedOutRetries = 0 }
		const started = await this.start(accountId)
		started.restoredAuth = true
		return started
	}

	/** Borra los chats, mensajes y archivos de un número (la cuenta se conserva) */
	clearChats(accountId) {
		db.transaction(() => {
			db.prepare('DELETE FROM messages WHERE account_id = ?').run(accountId)
			db.prepare('DELETE FROM chats WHERE account_id = ?').run(accountId)
			for (const t of ['conversation_notes', 'reminders']) db.prepare(`DELETE FROM ${t} WHERE conv_key LIKE ?`).run(`${accountId}:%`)
			db.prepare('DELETE FROM conversation_labels WHERE jid LIKE ?').run(`${accountId}:%`)
		})()
		fs.rmSync(path.join(MEDIA_DIR, String(accountId)), { recursive: true, force: true })
		this.emit('event', { type: 'conversations.changed', data: {} })
	}

	async remove(accountId) {
		const s = this.sessions.get(accountId)
		if (s) { await s.logout(); try { s._keyCache?.close() } catch {} }
		this.sessions.delete(accountId)
		fs.rmSync(path.join(MEDIA_DIR, String(accountId)), { recursive: true, force: true })
	}

	accountInfo(id) {
		const a = stmt.getAccount.get(id)
		if (!a) return null
		const s = this.sessions.get(id)
		const info = { id: a.id, name: a.name, color: a.color, phone: a.phone, photo: a.photo_at || null, status: s?.status || a.status, qr: s?.qr || null, kind: a.kind || 'baileys' }
		if (a.kind !== 'cloud') {
			info.health = accountHealth(id, info.status)
			info.device = deviceLabel(a.device)
			info.proxy = a.proxy ? proxyLabel(a.proxy) : null
			info.proxyMode = a.proxy_auto === 0 ? (a.proxy ? 'manual' : 'none') : 'auto'
			info.proxyError = s?.proxyError || null
			info.reserve = Boolean(a.reserve)
			info.restAllow = a.rest_allow || 0
			info.dailyManual = a.daily_manual || 0
			// Envíos masivos que ya mandó hoy (lo que cuenta para su tope del día)
			try { info.sentToday = sentToday(id) } catch {}
			if (a.blocked_at) info.blocked = { since: a.blocked_at, next: a.blocked_next || null, checks: a.blocked_checks || 0, checking: Boolean(s?.probing) }
			if (info.status === 'logged_out') { try { const ar = archivedAuth(id); if (ar) info.canRestore = ar.archived_at } catch {} }
		}
		if (a.kind === 'cloud') {
			const cfg = JSON.parse(a.cloud || '{}')
			info.error = s?.error || null
			info.cloud = {
				phoneNumberId: cfg.phoneNumberId,
				wabaId: cfg.wabaId,
				hasSecret: Boolean(cfg.appSecret),
				dailyLimit: cfg.dailyLimit || 250,
				displayName: s?.info?.verified_name || null,
				nameStatus: s?.info?.name_status || null,
				quality: s?.info?.quality_rating || null,
				tier: s?.info?.messaging_limit_tier || null
			}
		}
		return info
	}

	accounts() {
		return db.prepare('SELECT id FROM accounts ORDER BY id').all().map(r => this.accountInfo(r.id))
	}

	formatMessage(r) {
		return {
			id: r.id,
			accountId: r.account_id,
			jid: r.jid,
			fromMe: Boolean(r.from_me),
			sender: r.sender,
			senderName: r.sender_name,
			ts: r.ts,
			type: r.type,
			text: r.text,
			mime: r.media_mime,
			fileName: r.file_name,
			hasMedia: Boolean(r.raw || r.media_path),
			error: r.error || null,
			status: r.status,
			edited: Boolean(r.edited),
			intent: r.intent || null,
			suggestion: r.suggestion || null,
			deleted: Boolean(r.deleted),
			quoted: r.deleted ? undefined : parse(r.quoted, undefined),
			reactions: r.reactions && !r.deleted ? Object.entries(parse(r.reactions, {})).map(([who, e]) => ({ e, me: who === 'me' })) : undefined,
			...mediaFacts(r)
		}
	}

	/** Cada conversación es la combinación cuenta + contacto; la clave es "cuenta:jid" */
	conversations({ accountId, labelId, unread, q, archived, limit = 500, offset = 0 } = {}) {
		const where = ['(c.last_ts > 0 OR c.unread > 0)', archived ? 'c.archived = 1' : 'c.archived = 0']
		const params = {}
		if (accountId) { where.push('c.account_id = @accountId'); params.accountId = accountId }
		if (labelId) { where.push(`(c.account_id || ':' || c.jid) IN (SELECT jid FROM conversation_labels WHERE label_id = @labelId)`); params.labelId = labelId }
		if (unread) where.push('c.unread > 0')
		if (q) {
			where.push('(c.jid LIKE @q OR c.name LIKE @q OR ct.name LIKE @q OR ct.notify LIKE @q)')
			params.q = `%${q}%`
		}
		const rows = db.prepare(`
			SELECT c.account_id, c.jid, c.last_ts, c.unread, c.archived, c.muted, c.pinned, c.reaction, c.avatar_url, COALESCE(ct.name, c.name, ct.notify) AS name, ct.name AS saved_name
			FROM chats c LEFT JOIN contacts ct ON ct.jid = c.jid
			WHERE ${where.join(' AND ')}
			ORDER BY c.pinned IS NULL, c.last_ts DESC, c.account_id, c.jid
			LIMIT ${Number(limit) || 500} OFFSET ${Number(offset) || 0}`).all(params)
		// Etiquetas, notas y recordatorios se leen una sola vez para toda la lista (antes: 5 consultas por chat)
		const ctx = { labels: new Map(), notes: new Map(), reminders: new Map(), hold: detenidos() }
		for (const l of db.prepare('SELECT jid, label_id FROM conversation_labels').all()) { const a = ctx.labels.get(l.jid); if (a) a.push(l.label_id); else ctx.labels.set(l.jid, [l.label_id]) }
		for (const n of db.prepare('SELECT conv_key, text FROM conversation_notes').all()) ctx.notes.set(n.conv_key, n)
		for (const r of db.prepare('SELECT id, conv_key, at, text, kind FROM reminders WHERE done = 0 ORDER BY at DESC').all()) ctx.reminders.set(r.conv_key, r)
		return rows.map(r => this.formatConversation(r, ctx))
	}

	conversation(accountId, jid) {
		const r = db.prepare(`
			SELECT c.account_id, c.jid, c.last_ts, c.unread, c.archived, c.muted, c.pinned, c.reaction, c.avatar_url, COALESCE(ct.name, c.name, ct.notify) AS name, ct.name AS saved_name
			FROM chats c LEFT JOIN contacts ct ON ct.jid = c.jid
			WHERE c.account_id = ? AND c.jid = ?`).get(accountId, jid)
		return r ? this.formatConversation(r) : null
	}

	// Fija un chat hasta arriba de la lista (solo en la app)
	setPinned(accountId, jid, pinned) {
		db.prepare('UPDATE chats SET pinned = ? WHERE account_id = ? AND jid = ?').run(pinned ? Date.now() : null, accountId, jid)
		const conv = this.conversation(accountId, jid)
		this.emit('event', { type: 'conversation.update', data: conv })
		return conv
	}

	// Archiva / desarchiva una conversación
	setArchived(accountId, jid, archived) {
		db.prepare('UPDATE chats SET archived = ? WHERE account_id = ? AND jid = ?').run(archived ? 1 : 0, accountId, jid)
		const conv = this.conversation(accountId, jid)
		this.emit('event', { type: 'conversation.update', data: conv })
		return conv
	}

	// Borra una conversación (mensajes, chat, notas, recordatorios y etiquetas)
	deleteConversation(accountId, jid) {
		const key = `${accountId}:${jid}`
		db.transaction(() => {
			db.prepare('DELETE FROM messages WHERE account_id = ? AND jid = ?').run(accountId, jid)
			db.prepare('DELETE FROM chats WHERE account_id = ? AND jid = ?').run(accountId, jid)
			db.prepare('DELETE FROM conversation_notes WHERE conv_key = ?').run(key)
			db.prepare('DELETE FROM reminders WHERE conv_key = ?').run(key)
			db.prepare('DELETE FROM conversation_labels WHERE jid = ?').run(key)
		})()
		this.emit('event', { type: 'conversation.removed', data: { key } })
		return { ok: true }
	}

	// La «Info.» y los datos de empresa de un contacto se le preguntan a WhatsApp una vez al día (y no cada vez que abres
	// su ficha): sale al instante y son menos consultas
	async aboutOf(accountId, jid, quick) {
		const cache = this.abouts ||= new Map(), have = cache.get(jid)
		if (quick || (have && Date.now() - have.at < 864e5)) return have || {}
		const got = await this.sessions.get(accountId)?.contactAbout?.(jid).catch(() => null)
		if (!got || !('about' in got)) return have || {}
		cache.delete(jid)
		cache.set(jid, { ...got, at: Date.now() })
		if (cache.size > 2000) cache.delete(cache.keys().next().value)
		return got
	}

	/** Todo lo que se sabe de un cliente, para la pantalla «Info. del contacto» */
	async contactInfo(accountId, jid, quick) {
		const key = `${accountId}:${jid}`
		const phone = jid.split('@')[0]
		const contact = db.prepare('SELECT name, notify FROM contacts WHERE jid = ?').get(jid) || {}
		const [picture, extra] = await Promise.all([
			this.avatarUrl(accountId, jid).catch(() => null),
			this.aboutOf(accountId, jid, quick)
		])
		const counts = db.prepare(`SELECT SUM(from_me = 1) sent, SUM(from_me = 0) received, MIN(ts) first, MAX(CASE WHEN from_me = 0 THEN ts END) lastIn
			FROM messages WHERE account_id = ? AND jid = ?`).get(accountId, jid)
		const media = db.prepare(`SELECT id, type, file_name, media_mime, ts, text FROM messages WHERE account_id = ? AND jid = ? AND deleted IS NOT 1
			AND type IN ('image', 'video', 'document', 'audio') ORDER BY ts DESC LIMIT 60`).all(accountId, jid)
		const links = db.prepare(`SELECT COUNT(*) n FROM messages WHERE account_id = ? AND jid = ? AND text LIKE '%http%'`).get(accountId, jid).n
		let promises = []
		try { promises = db.prepare('SELECT at, amount, status, text FROM promises WHERE conv_key = ? ORDER BY created_at DESC LIMIT 20').all(key) } catch {}
		const hold = detenidos(), reminders = db.prepare('SELECT id, at, text, kind FROM reminders WHERE conv_key = ? AND done = 0 ORDER BY at').all(key).map(r => ({ ...r, hold: hold.has(r.id) }))
		const optedOut = Boolean(db.prepare('SELECT 1 FROM optouts WHERE phone = ?').get(phone))
		let campaigns = []
		try {
			campaigns = db.prepare(`SELECT c.name, i.status, i.sent_at FROM campaign_items i JOIN campaigns c ON c.id = i.campaign_id
				WHERE i.phone = ? OR i.phone = ? ORDER BY i.id DESC LIMIT 10`).all(phone, phone.replace(/^521/, '52'))
		} catch {}
		const others = db.prepare('SELECT account_id FROM chats WHERE jid = ? AND account_id != ?').all(jid, accountId).map(r => r.account_id)
		return {
			key, accountId, jid, phone, picture,
			name: this.conversation(accountId, jid)?.name || contact.name || null,
			pushName: contact.notify || null,
			about: extra.about || null,
			business: extra.business || null,
			stats: { sent: counts.sent || 0, received: counts.received || 0, first: counts.first || null, lastIn: counts.lastIn || null, links },
			media: media.map(m => ({ id: m.id, type: m.type, fileName: m.file_name, mime: m.media_mime, ts: m.ts, caption: m.text })),
			promises, reminders, optedOut, campaigns, otherAccounts: others
		}
	}

	// Devuelve la URL de la foto de perfil, guardándola en caché un día
	async avatarUrl(accountId, jid, fresh, force) {
		const row = db.prepare('SELECT avatar_url, avatar_ts FROM chats WHERE account_id = ? AND jid = ?').get(accountId, jid)
		// La lista de chats solo usa la foto ya guardada. A WhatsApp se le pregunta únicamente al abrir
		// el chat, una vez al día por contacto y con al menos 4 s entre consultas de un mismo número
		// (pedir cientos de fotos de desconocidos de golpe es una señal que WhatsApp vigila).
		if (!fresh || (!force && row && row.avatar_ts && Date.now() - row.avatar_ts < 864e5)) return row?.avatar_url || null
		this.avatarAt = this.avatarAt || new Map()
		if (Date.now() - (this.avatarAt.get(accountId) || 0) < 4000) return row?.avatar_url || null
		this.avatarAt.set(accountId, Date.now())
		const s = this.sessions.get(accountId)
		const url = s ? await s.profilePictureUrl(jid).catch(() => null) : null
		try { db.prepare('UPDATE chats SET avatar_url = ?, avatar_ts = ? WHERE account_id = ? AND jid = ?').run(url, Date.now(), accountId, jid) } catch {}
		return url
	}

	formatConversation(r, ctx) {
		const key = `${r.account_id}:${r.jid}`
		this.lastStmt = this.lastStmt || db.prepare('SELECT id, ts, type, text, file_name, from_me, status, deleted FROM messages WHERE account_id = ? AND jid = ? ORDER BY ts DESC LIMIT 1')
		const last = this.lastStmt.get(r.account_id, r.jid)
		const labels = ctx ? (ctx.labels.get(key) || []) : db.prepare('SELECT label_id FROM conversation_labels WHERE jid = ?').all(key).map(l => l.label_id)
		const note = ctx ? ctx.notes.get(key) : db.prepare('SELECT text FROM conversation_notes WHERE conv_key = ?').get(key)
		const react = parse(r.reaction), reacted = react && react.ts >= (last?.ts || 0) ? react : null
		const reminder = ctx ? ctx.reminders.get(key) : db.prepare('SELECT id, at, text, kind FROM reminders WHERE conv_key = ? AND done = 0 ORDER BY at LIMIT 1').get(key)
		return {
			key,
			accountId: r.account_id,
			jid: r.jid,
			name: r.name || null,
			// Nombre con el que lo tienes guardado en tu teléfono (si lo tienes)
			savedName: r.saved_name || null,
			phone: isJidGroup(r.jid) || isLidUser(r.jid) ? null : r.jid.split('@')[0],
			lid: Boolean(isLidUser(r.jid)),
			isGroup: Boolean(isJidGroup(r.jid)),
			lastTs: Math.max(r.last_ts, last?.ts || 0),
			lastText: reacted ? `${reacted.me ? 'Reaccionaste' : 'Reaccionó'} con ${reacted.emoji} a: ${reacted.text}` : preview(last),
			reacted: Boolean(reacted),
			lastFromMe: Boolean(last?.from_me),
			lastId: last?.id || null,
			lastStatus: last?.from_me ? (last.status ?? null) : null,
			unread: r.unread || 0,
			archived: Boolean(r.archived),
			muted: Boolean(r.muted),
			pinned: r.pinned || null,
			hasAvatar: Boolean(r.avatar_url),
			labelIds: labels,
			note: note?.text || null,
			// hold = detenido: ese celular parece de otra persona
			reminder: reminder ? { at: reminder.at, text: reminder.text, kind: reminder.kind || null, hold: (ctx?.hold || detenidos()).has(reminder.id) } : null
		}
	}

	messages(accountId, jid, { before, since, limit = 50 } = {}) {
		const rows = db.prepare(`
			SELECT * FROM messages WHERE account_id = @accountId AND jid = @jid ${before ? 'AND ts < @before' : ''} ${since ? 'AND ts >= @since' : ''}
			ORDER BY ts DESC LIMIT @limit`).all({ accountId, jid, before: Number(before) || 0, since: Number(since) || 0, limit: Number(limit) })
		return rows.reverse().map(r => this.formatMessage(r))
	}

	messagesFrom(accountId, jid, id, before) {
		const row = stmt.getMessage.get(accountId, id)
		if (!row || row.jid !== jid) return []
		const since = db.prepare('SELECT MIN(ts) AS ts FROM (SELECT ts FROM messages WHERE account_id = ? AND jid = ? AND ts <= ? ORDER BY ts DESC LIMIT 25)').get(accountId, jid, row.ts).ts
		return this.messages(accountId, jid, { before, since, limit: 5000 })
	}

	/** Busca dentro de un chat (sin importar mayúsculas ni acentos), del más nuevo al más viejo */
	searchChat(accountId, jid, q) {
		const want = fold(q)
		if (!want) return []
		const out = []
		for (const r of db.prepare('SELECT id, ts, text, file_name FROM messages WHERE account_id = ? AND jid = ? AND deleted = 0 ORDER BY ts DESC').iterate(accountId, jid)) {
			if (fold(`${r.text || ''} ${r.file_name || ''}`).includes(want)) out.push({ id: r.id, ts: r.ts })
			if (out.length >= 500) break
		}
		return out
	}

	totalUnread() {
		return db.prepare('SELECT COUNT(*) AS n FROM chats WHERE unread > 0 AND archived = 0').get().n // chats sin leer, como el globo de WhatsApp
	}

	async markRead(accountId, jid) {
		const s = this.sessions.get(accountId)
		if (s) await s.markRead(jid)
		else stmt.setChatUnread.run(0, accountId, jid)
		this.emit('event', { type: 'conversation.update', data: this.conversation(accountId, jid) })
	}

	/** Resuelve un número de teléfono a JID verificando que tenga WhatsApp */
	async resolvePhone(accountId, phone) {
		const session = this.get(accountId)
		if (session instanceof CloudSession) return `${normalizePhone(phone)}@s.whatsapp.net`
		const digits = String(phone).replace(/\D/g, '')
		if (!digits) throw new Error('Número inválido')
		const sock = session.requireSocket()
		// En México el mismo número puede estar registrado como 52… o 521…: se prueban las dos formas
		const tries = [digits]
		if (/^521\d{10}$/.test(digits)) tries.push('52' + digits.slice(3))
		else if (/^52\d{10}$/.test(digits)) tries.push('521' + digits.slice(2))
		for (const d of tries) {
			let res
			try { [res] = (await sock.onWhatsApp(d)) || [] } catch (e) {
				// Si la consulta falla (conexión lenta o caída) no significa que no tenga WhatsApp
				throw Object.assign(new Error('No se pudo verificar el número (conexión): se vuelve a intentar'), { transient: true })
			}
			if (res?.exists) return canonicalJid(res.jid)
		}
		throw new Error('Ese número no tiene WhatsApp')
	}
}
