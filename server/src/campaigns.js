import { db } from './db.js'
import { note } from './sessions.js'
import { CloudSession, normalizePhone } from './cloud.js'
import { accountHealth, replyStats } from './health.js'
import { vary } from './text.js'
import { goodLocalTime, zoneFor } from './smart.js'
import { persona } from './warmup-scripts.js'

// Envíos masivos: con plantillas de la API oficial, o en «modo seguro» con cuentas de WhatsApp normal.
// Se mandan escalonados, en horario y respetando límites diarios.
const TZ = process.env.TZ_CAMPAIGNS || 'America/Mexico_City'

const weekdayNow = () => ({ Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 })[new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' }).format(new Date())]
const restDays = () => {
	try { return JSON.parse(db.prepare("SELECT value FROM app_settings WHERE key = 'rest_days'").get()?.value || '[0]') } catch { return [0] }
}

const hourNow = () => Number(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' }).format(new Date()))
const todayKey = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date())
const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }
const hourFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' })
const dayFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' })

/** Primer momento (desde t) en que el envío puede mandar según su horario y los días de descanso */
function windowOpenAt(c, t) {
	const rest = c.forced ? [] : restDays()
	let x = t
	for (let i = 0; i < 24 * 9; i++) {
		const d = new Date(x)
		const h = Number(hourFmt.format(d))
		const inHours = c.start_hour <= c.end_hour ? h >= c.start_hour && h < c.end_hour : h >= c.start_hour || h < c.end_hour
		if (inHours && !rest.includes(WEEKDAYS[dayFmt.format(d)])) return x
		x = Math.floor(x / 3600000) * 3600000 + 3600000 // siguiente hora en punto (en México no hay medias horas)
	}
	return null
}

/** Horas en que se le puede escribir a un cliente: las del envío, o en urgente solo el horario legal (7 a 22 h, lo pone goodLocalTime) */
const hoursOf = c => (c.forced ? [0, 24] : [c.start_hour, c.end_hour])

/** Urgente: primer momento (desde t) en que algún pendiente está en horario legal en su zona (un teléfono por zona) */
function legalOpenAt(phones, t) {
	let x = t
	for (let i = 0; i < 48; i++) {
		if (phones.some(p => goodLocalTime(p, 0, 24, x))) return x
		x = Math.floor(x / 3600000) * 3600000 + 3600000
	}
	return null
}

// Errores que significan que hay que detener la campaña completa (no solo ese número)
const FATAL = new Set([190, 10, 200, 132001, 132015, 132016, 133010, 131048])

for (const sql of [
	"ALTER TABLE campaigns ADD COLUMN kind TEXT NOT NULL DEFAULT 'cloud'",
	'ALTER TABLE campaigns ADD COLUMN message TEXT',
	'ALTER TABLE campaigns ADD COLUMN accounts TEXT',
	'ALTER TABLE campaigns ADD COLUMN daily_per_number INTEGER NOT NULL DEFAULT 30',
	'ALTER TABLE campaigns ADD COLUMN min_delay INTEGER NOT NULL DEFAULT 120',
	'ALTER TABLE campaigns ADD COLUMN max_delay INTEGER NOT NULL DEFAULT 300',
	'ALTER TABLE campaigns ADD COLUMN disabled TEXT',
	'ALTER TABLE campaign_items ADD COLUMN sent_by INTEGER',
	'ALTER TABLE campaign_items ADD COLUMN jid TEXT',
	'ALTER TABLE campaigns ADD COLUMN auto_ramp INTEGER NOT NULL DEFAULT 1',
	'ALTER TABLE campaigns ADD COLUMN hourly_per_number INTEGER NOT NULL DEFAULT 8',
	'ALTER TABLE campaigns ADD COLUMN target_numbers INTEGER',
	'ALTER TABLE accounts ADD COLUMN reserve INTEGER NOT NULL DEFAULT 0',
	// Urgente: ignora los topes diarios/por hora sugeridos (recordatorios obligatorios)
	'ALTER TABLE campaigns ADD COLUMN forced INTEGER NOT NULL DEFAULT 0',
	// Brincar a quien ya tiene chat con alguno de tus números
	'ALTER TABLE campaigns ADD COLUMN skip_chats INTEGER NOT NULL DEFAULT 0',
	// Intentos de un contacto que falló por un problema temporal (conexión)
	'ALTER TABLE campaign_items ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0',
	// Envío programado: no empieza antes de esta fecha
	'ALTER TABLE campaigns ADD COLUMN start_at INTEGER',
	// «Más hoy»: mensajes extra por número solo por hoy, respetando pausas, tope por hora y horario
	'ALTER TABLE campaigns ADD COLUMN extra_today INTEGER NOT NULL DEFAULT 0',
	'ALTER TABLE campaigns ADD COLUMN extra_day TEXT',
	// «Que le escriban todos los números»: cada número elegido manda su propio mensaje a cada contacto
	'ALTER TABLE campaigns ADD COLUMN all_senders INTEGER NOT NULL DEFAULT 0',
	'ALTER TABLE campaign_items ADD COLUMN for_account INTEGER',
	// «Cada línea trae su propio mensaje» con un mismo número en varias líneas: sale cada línea, de números distintos
	'ALTER TABLE campaigns ADD COLUMN dup_phones INTEGER NOT NULL DEFAULT 0'
]) {
	try { db.exec(sql) } catch {}
}

try { db.exec('CREATE INDEX IF NOT EXISTS idx_items_phone ON campaign_items (phone, sent_at)') } catch {}
try { db.exec('CREATE INDEX IF NOT EXISTS idx_chats_jid ON chats (jid)') } catch {}

try { db.exec('CREATE INDEX IF NOT EXISTS idx_items_message ON campaign_items (message_id)') } catch {}

/**
 * ¿Con cuáles de tus números ya hay chat con este cliente? (cualquier mensaje, de ida o de vuelta,
 * incluso de envíos anteriores, o un chat que ya existía en el teléfono)
 */
const chatAccStmt = db.prepare(`
	SELECT account_id FROM messages WHERE jid IN (?, ?, ?)
	UNION SELECT account_id FROM chats WHERE jid IN (?, ?, ?) AND last_ts > 0`)
export function chatAccounts(phone) {
	const digits = String(phone || '').replace(/\D/g, '')
	const d = digits.slice(-10)
	const v = [`${digits}@s.whatsapp.net`, `521${d}@s.whatsapp.net`, `52${d}@s.whatsapp.net`]
	return new Set(chatAccStmt.all(...v, ...v).map(r => r.account_id))
}
const CHAT_SKIP = 'Ya tiene chat con todos los números del envío'
const OPTOUT_SKIP = 'Pidió no recibir mensajes (BAJA)'
// Los que se brincaron con la regla anterior (cuando un solo número tenía chat) vuelven a la cola
// para que ahora se los mande otro número que no haya platicado con ellos
{
	const old = db.prepare("SELECT DISTINCT campaign_id FROM campaign_items WHERE status = 'skipped' AND error = 'Ya tiene chat con uno de tus números'").all().map(r => r.campaign_id)
	if (old.length) {
		db.prepare("UPDATE campaign_items SET status = 'pending', error = NULL WHERE status = 'skipped' AND error = 'Ya tiene chat con uno de tus números'").run()
		for (const id of old) db.prepare("UPDATE campaigns SET status = 'running', note = NULL WHERE id = ? AND status = 'done'").run(id)
	}
}

const fill = (text, params) => String(text || '').replace(/\{\{(\d+)\}\}/g, (m, n) => params[Number(n) - 1] ?? '')
const clamp = (v, min, max, def) => Math.min(max, Math.max(min, Number.isFinite(Number(v)) && v !== '' && v !== null ? Number(v) : def))
const sleep = ms => new Promise(r => setTimeout(r, ms))
const rnd = (a, b) => a + Math.random() * (b - a)

/**
 * Cómo escribiría una persona este mensaje en el celular, palabra por palabra: tramos escribiendo y pausas
 * (cambia de renglón, piensa, busca un emoji o los números). Cada número tiene su velocidad, la misma del calentamiento.
 * Devuelve los pasos y el tiempo total (un mensaje muy largo no pasa de 4 min).
 */
export function typingPlan(text, acc) {
	const perChar = (150 + (persona(Number(acc) || 0).speed - 120) * 0.8) * rnd(0.9, 1.1) // de 3.5 a 7 letras por segundo
	const steps = []
	let run = 0, since = 0
	const pause = ms => { if (run) steps.push({ type: 'type', ms: run }); run = 0; steps.push({ type: 'pause', ms }) }
	for (const part of String(text || '').split(/(\n+)/)) {
		if (!part) continue
		if (part[0] === '\n') { pause(rnd(900, 2400) * Math.min(2, part.length)); since = 0; continue }
		for (const word of part.split(/(?<=\s)/)) {
			// Un link, un correo o un número largo (CLABE, tarjeta) se pega, no se teclea
			if (/^(https?:\/\/|www\.)\S+|^\S+@\S+\.\S+|\d{12,}/i.test(word.trim()) && (!/^\d/.test(word.trim()) || Math.random() < 0.6)) { run += rnd(1500, 3500); continue }
			run += [...word].length * perChar
			run += (word.match(/\d/g) || []).length * 90 // números y signos: cambia de teclado
			run += (word.match(/\p{Extended_Pictographic}/gu) || []).length * rnd(1200, 2500) // busca el emoji
			since += word.length
			if (/[.?!:;]\s*$/.test(word) && Math.random() < 0.3) { pause(rnd(1500, 4000)); since = 0 }
			else if (since > rnd(70, 160) && Math.random() < 0.35) { pause(rnd(2500, 8000)); since = 0 }
		}
	}
	if (run) steps.push({ type: 'type', ms: run })
	const raw = steps.reduce((a, x) => a + x.ms, 0)
	const k = raw > 240000 ? 240000 / raw : 1
	for (const x of steps) x.ms = Math.round(x.ms * k)
	return { steps, total: Math.round(raw * k) }
}

// Sigue el plan: «escribiendo…» renovado cada ~10 s (como el teléfono) y «en pausa» cuando se detiene un rato.
// Avisa si hay que dejarlo (el envío se pausó o se canceló mientras escribía).
async function typeOut(session, jid, plan, stop) {
	for (const x of plan.steps) {
		if (stop()) return false
		if (x.type === 'pause') {
			if (x.ms >= 3500) await session.setPresence(jid, 'paused').catch(() => {})
			await sleep(x.ms)
			continue
		}
		let left = x.ms
		while (left > 0) {
			await session.setPresence(jid, 'composing').catch(() => {})
			const step = Math.min(left, rnd(8000, 11000))
			await sleep(step)
			left -= step
			if (left > 0 && stop()) return false
		}
	}
	return !stop()
}

// Variantes {a|b|c}: solo se procesan si el mensaje las usa (así no se toca un texto normal)
const variar = t => /\{[^{}]*\|/.test(t) ? vary(t) : t
// Variación estable del tope diario por número y día (±15%), para que no todos manden el mismo número
const dailyJitter = acc => { const h = ((acc * 2654435761) ^ Math.floor(Date.now() / 864e5)) >>> 0; return 0.85 + (h % 1000) / 1000 * 0.30 }

export class CampaignRunner {
	constructor(manager) {
		this.manager = manager
		this.busy = false
		// Próximo momento en que cada número del modo seguro puede volver a enviar
		this.nextAt = new Map()
		// Respiro global: no deja que dos números envíen al mismo instante (se ve menos a "robot")
		this.globalNextAt = 0
		// Números que están escribiendo un mensaje del envío (cada uno escribe uno a la vez, pero varios a la par)
		this.typing = new Set()
		// Dos números nunca mandan en el mismo segundo aunque hayan escrito a la par
		this.sendGate = 0
		this.cursors = new Map()
		this.lastBatch = new Map()
		this.why = new Map()
		this.etas = new Map()
		// Los envíos terminados o cancelados hace más de un día se borran solos (con su lista)
		this.purgeOld()
		setInterval(() => this.purgeOld(), 3600000).unref?.()
		this.recover()
		// Una sola vez: los envíos que se pausaron solos porque un número dejó de enviar se reanudan, y los números
		// apartados para siempre vuelven (ahora se apartan solo mientras están restringidos o en descanso)
		if (!db.prepare("SELECT 1 FROM app_settings WHERE key = 'campaign_no_pause_v1'").get()) {
			db.prepare("UPDATE campaigns SET status = 'running', note = NULL WHERE status = 'paused' AND (note LIKE 'Se pausó solo: WhatsApp quitó%' OR note LIKE 'Ningún número disponible:%')").run()
			db.prepare("UPDATE campaigns SET disabled = NULL WHERE status IN ('running', 'paused')").run()
			db.prepare("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('campaign_no_pause_v1', '1')").run()
		}
		this.timer = setInterval(() => this.tick().catch(e => note(null, 'campaign-error', e.message)), 5000)
		// WhatsApp quitó un número segundos después de que mandó un mensaje de un envío: se pausa ese envío
		// para no perder más números con el mismo mensaje
		manager.on('device-removed', info => { try { this.onRemoved(info) } catch (e) { note(null, 'campaign-error', e.message) } })
	}

	// El envío NO se pausa: solo se avisa en la tarjeta. El número queda en descanso (ver sessions.js) y el
	// envío sigue con los demás.
	onRemoved({ accountId, campaignId, secondsAfterSend }) {
		if (!campaignId) return
		const c = db.prepare('SELECT * FROM campaigns WHERE id = ?').get(campaignId)
		if (!c || c.status !== 'running') return
		const name = db.prepare('SELECT name FROM accounts WHERE id = ?').get(accountId)?.name || accountId
		this.setNote(c, `WhatsApp quitó «${name}» ${secondsAfterSend} s después de enviar un mensaje de este envío. El envío sigue con los demás números.`)
	}

	create({ kind, accountId, accountIds, name, template, language, message, perHour, startHour, endHour, dailyPerNumber, hourlyPerNumber, minDelay, maxDelay, autoRamp, forced, skipChats, includeOptouts, startAt, rows, allSenders, perLine }) {
		const safe = kind === 'safe'
		// Todos los números le escriben a cada contacto (un mensaje de cada uno); «sin chat» no aplica
		const every = safe && Boolean(allSenders)
		if (every) skipChats = false
		if (!Array.isArray(rows) || !rows.length) throw new Error('La lista está vacía')
		if (rows.length > 20000) throw new Error('Máximo 20,000 contactos por envío')
		if (safe) {
			if (!String(message || '').trim()) throw new Error('Escribe el mensaje')
			if (!Array.isArray(accountIds) || !accountIds.length) throw new Error('Elige al menos un número para enviar')
		}
		// Con «Enviar también a BAJA» no se brinca a nadie por tener BAJA
		const optouts = new Set(includeOptouts ? [] : db.prepare('SELECT phone FROM optouts').all().map(r => r.phone))
		const seen = new Set()
		const items = []
		const invalid = []
		// Con «cada línea trae su propio mensaje» un número puede venir en varias líneas con mensajes distintos:
		// sale cada línea (solo se quita una línea repetida idéntica). En una lista normal, un mensaje por número.
		const list = []
		for (const r of rows) {
			let phone
			try { phone = normalizePhone(r.phone) } catch { invalid.push(r.phone); continue }
			const params = (r.params || []).map(p => String(p ?? '').trim())
			const key = perLine ? `${phone}\u0000${params.join('\u0001')}` : phone
			if (seen.has(key)) continue
			seen.add(key)
			list.push({ phone, params })
		}
		const times = new Map()
		for (const x of list) times.set(x.phone, (times.get(x.phone) || 0) + 1)
		const senders = safe ? accountIds.map(Number) : [Number(accountId)]
		for (const { phone, params } of list) {
			const bare = phone.replace(/^521/, '52')
			const optout = optouts.has(phone) || optouts.has(bare) || optouts.has('521' + bare.slice(2))
			if (every && !optout) {
				for (const a of senders) items.push({ phone, params, skipped: false, chat: false, for: a })
				continue
			}
			// Un número con varias líneas recibe todas aunque ya tenga chat con tus números
			const withChat = !optout && skipChats && times.get(phone) === 1 ? chatAccounts(phone) : null
			items.push({ phone, params, skipped: optout, chat: Boolean(withChat) && senders.every(a => withChat.has(a)) })
		}
		const dupPhones = [...times.values()].some(n => n > 1)
		if (!items.length) throw new Error('Ningún número de la lista es válido')
		if (items.length > 20000) throw new Error('Máximo 20,000 mensajes por envío (contactos × números)')
		const minD = clamp(minDelay, 30, 3600, 120)
		const maxD = Math.max(minD, clamp(maxDelay, 30, 7200, 300))
		const id = db.transaction(() => {
			const { lastInsertRowid } = db.prepare(`
				INSERT INTO campaigns (account_id, name, template, language, per_hour, start_hour, end_hour, status, created_at,
					kind, message, accounts, daily_per_number, min_delay, max_delay, auto_ramp, hourly_per_number, target_numbers)
				VALUES (?, ?, ?, ?, ?, ?, ?, 'running', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
				safe ? accountIds[0] : accountId,
				String(name || template || 'Envío').slice(0, 80),
				safe ? '' : template,
				safe ? '' : language,
				clamp(perHour, 1, 600, 50),
				clamp(startHour, 0, 23, 9),
				clamp(endHour, 1, 24, 19),
				Date.now(),
				safe ? 'safe' : 'cloud',
				safe ? String(message).trim() : null,
				safe ? JSON.stringify(accountIds.map(Number)) : null,
				clamp(dailyPerNumber, 1, 200, 30),
				minD,
				maxD,
				autoRamp === false ? 0 : 1,
				clamp(hourlyPerNumber, 1, 60, 8),
				safe ? accountIds.length : null
			)
			const ins = db.prepare('INSERT INTO campaign_items (campaign_id, phone, params, status, error, for_account) VALUES (?, ?, ?, ?, ?, ?)')
			for (const it of items) {
				ins.run(lastInsertRowid, it.phone, JSON.stringify(it.params), it.skipped || it.chat ? 'skipped' : 'pending', it.skipped ? OPTOUT_SKIP : it.chat ? CHAT_SKIP : null, it.for ?? null)
			}
			if (every) db.prepare('UPDATE campaigns SET all_senders = 1 WHERE id = ?').run(lastInsertRowid)
			if (dupPhones) db.prepare('UPDATE campaigns SET dup_phones = 1 WHERE id = ?').run(lastInsertRowid)
			return Number(lastInsertRowid)
		})()
		if (forced) db.prepare('UPDATE campaigns SET forced = 1 WHERE id = ?').run(id)
		if (skipChats) db.prepare('UPDATE campaigns SET skip_chats = 1 WHERE id = ?').run(id)
		if (Number(startAt) > Date.now()) db.prepare('UPDATE campaigns SET start_at = ? WHERE id = ?').run(Number(startAt), id)
		this.emit(id)
		return { campaign: this.get(id), invalid }
	}

	get(id) {
		const c = db.prepare('SELECT * FROM campaigns WHERE id = ?').get(id)
		if (!c) return null
		const counts = Object.fromEntries(db.prepare('SELECT status, COUNT(*) AS n FROM campaign_items WHERE campaign_id = ? GROUP BY status').all(id).map(r => [r.status, r.n]))
		// Lo que lleva cada número en este envío (y de ahí sale el total)
		const by = {}
		const add = (rows, k) => rows.reduce((n, r) => { if (r.id) (by[r.id] ||= { sent: 0, failed: 0, read: 0, replied: 0 })[k] += r.n; return n + r.n }, 0)
		for (const s of ['sent', 'failed']) add(db.prepare('SELECT sent_by AS id, COUNT(*) AS n FROM campaign_items WHERE campaign_id = ? AND status = ? GROUP BY sent_by').all(id, s), s)
		const read = add(db.prepare(`
			SELECT i.sent_by AS id, COUNT(*) AS n FROM campaign_items i JOIN messages m ON m.account_id = i.sent_by AND m.id = i.message_id
			WHERE i.campaign_id = ? AND m.status >= 4 GROUP BY i.sent_by`).all(id), 'read')
		const withChat = db.prepare("SELECT COUNT(*) AS n FROM campaign_items WHERE campaign_id = ? AND status = 'skipped' AND error LIKE 'Ya tiene chat%'").get(id).n
		const optout = db.prepare("SELECT COUNT(*) AS n FROM campaign_items WHERE campaign_id = ? AND status = 'skipped' AND error = ?").get(id, OPTOUT_SKIP).n
		const replied = add(db.prepare(`
			SELECT i.sent_by AS id, COUNT(*) AS n FROM campaign_items i
			WHERE i.campaign_id = ? AND i.status = 'sent' AND EXISTS (
				SELECT 1 FROM messages m WHERE m.account_id = i.sent_by AND m.jid = i.jid AND m.from_me = 0 AND m.ts > i.sent_at) GROUP BY i.sent_by`).all(id), 'replied')
		return {
			id: c.id,
			kind: c.kind || 'cloud',
			accountId: c.account_id,
			accountIds: c.accounts ? JSON.parse(c.accounts) : [c.account_id],
			disabledIds: c.disabled ? JSON.parse(c.disabled) : [],
			name: c.name,
			template: c.template,
			language: c.language,
			message: c.message,
			perHour: c.per_hour,
			dailyPerNumber: c.daily_per_number,
			autoRamp: c.auto_ramp !== 0,
			forced: Boolean(c.forced),
			skipChats: Boolean(c.skip_chats),
			allSenders: Boolean(c.all_senders),
			contacts: c.all_senders ? db.prepare('SELECT COUNT(DISTINCT phone) AS n FROM campaign_items WHERE campaign_id = ?').get(id).n : null,
			startAt: c.start_at && c.start_at > Date.now() ? c.start_at : null,
			extraToday: this.extraToday(c),
			hourlyPerNumber: c.hourly_per_number,
			minDelay: c.min_delay,
			maxDelay: c.max_delay,
			startHour: c.start_hour,
			endHour: c.end_hour,
			status: c.status,
			note: c.note,
			createdAt: c.created_at,
			byAccount: by,
			counts: { pending: counts.pending || 0, sent: counts.sent || 0, failed: counts.failed || 0, skipped: counts.skipped || 0, withChat, optout, read, replied },
			// Cuándo sale el siguiente mensaje y desde qué número (modo seguro)
			next: c.kind === 'safe' && c.status === 'running' ? this.nextSend(c) : null,
			// Más o menos cuándo termina, al ritmo que llevan sus números
			eta: c.status === 'running' && counts.pending ? this.eta(c, counts.pending) : null
		}
	}

	list() {
		return db.prepare('SELECT id FROM campaigns ORDER BY id DESC LIMIT 50').all().map(r => this.get(r.id))
	}

	items(id, status) {
		return db.prepare(`SELECT phone, params, status, error, sent_at FROM campaign_items WHERE campaign_id = ? ${status ? 'AND status = ?' : ''} ORDER BY id LIMIT 2000`)
			.all(...(status ? [id, status] : [id])).map(r => ({ ...r, params: JSON.parse(r.params) }))
	}

	skipForChat(item) {
		db.prepare("UPDATE campaign_items SET status = 'skipped', error = ? WHERE id = ? AND status = 'pending'").run(CHAT_SKIP, item.id)
	}

	/** Vuelve a poner en cola los fallidos (menos los que no tienen WhatsApp) y reactiva el envío */
	retryFailed(id) {
		const n = db.prepare("UPDATE campaign_items SET status = 'pending', error = NULL, sent_by = NULL, sent_at = NULL, message_id = NULL WHERE campaign_id = ? AND status = 'failed' AND (error IS NULL OR error NOT LIKE '%no tiene WhatsApp%')").run(id).changes
		if (n) db.prepare("UPDATE campaigns SET status = 'running', note = NULL, disabled = NULL WHERE id = ?").run(id)
		this.emit(id)
		return n
	}

	/** Manda también a los que se brincaron por tener BAJA; si el envío ya había terminado, sigue */
	includeOptouts(id) {
		const n = db.prepare("UPDATE campaign_items SET status = 'pending', error = NULL WHERE campaign_id = ? AND status = 'skipped' AND error = ?").run(id, OPTOUT_SKIP).changes
		if (n) db.prepare("UPDATE campaigns SET status = 'running', note = NULL WHERE id = ? AND status = 'done'").run(id)
		this.emit(id)
		return n
	}

	/** Borra un envío con toda su lista */
	remove(id) {
		db.prepare('DELETE FROM campaigns WHERE id = ?').run(id)
		this.cursors.delete(id)
		this.etas.delete(id)
		this.manager.emit('event', { type: 'campaign.removed', data: { id } })
	}
	purgeOld() {
		try {
			const cut = Date.now() - 864e5
			const old = db.prepare(`SELECT c.id FROM campaigns c WHERE c.status IN ('done', 'cancelled')
				AND COALESCE((SELECT MAX(sent_at) FROM campaign_items WHERE campaign_id = c.id), c.created_at) < ? AND c.created_at < ?`).all(cut, cut)
			for (const { id } of old) this.remove(id)
			if (old.length) note(null, 'campaigns-purged', String(old.length))
		} catch (e) { note(null, 'campaign-error', e.message) }
	}

	/** Activa o quita el modo urgente de un envío ya creado */
	setForced(id, on) {
		db.prepare('UPDATE campaigns SET forced = ?, note = NULL WHERE id = ?').run(on ? 1 : 0, id)
		this.emit(id)
		return this.get(id)
	}

	setStatus(id, status, noteText = null) {
		db.prepare('UPDATE campaigns SET status = ?, note = ? WHERE id = ?').run(status, noteText, id)
		this.emit(id)
	}

	setNote(c, text) {
		if (c.note === text) return
		db.prepare('UPDATE campaigns SET note = ? WHERE id = ?').run(text, c.id)
		c.note = text
		this.emit(c.id)
	}

	emit(id) {
		this.manager.emit('event', { type: 'campaign.update', data: this.get(id) })
	}

	/** Personas distintas a las que esta cuenta de la API escribió primero en las últimas 24 h */
	sentLast24h(accountId) {
		return db.prepare(`
			SELECT COUNT(DISTINCT i.phone) AS n FROM campaign_items i JOIN campaigns c ON c.id = i.campaign_id
			WHERE c.kind = 'cloud' AND c.account_id = ? AND i.status IN ('sent', 'failed') AND i.sent_at > ?`).get(accountId, Date.now() - 864e5).n
	}

	/** Mensajes enviados por un número en modo seguro en las últimas 24 h (de todas las campañas) */
	safeSentLast24h(accountId) {
		return db.prepare(`
			SELECT COUNT(*) AS n FROM campaign_items WHERE sent_by = ? AND status IN ('sent', 'failed') AND sent_at > ?`).get(accountId, Date.now() - 864e5).n
	}

	async tick() {
		if (this.busy) return
		this.busy = true
		try {
			const hour = hourNow()
			// Días de descanso: ese día no sale ningún envío masivo
			const restToday = restDays().includes(weekdayNow())
			for (const c of db.prepare("SELECT * FROM campaigns WHERE status = 'running'").all()) {
				if (c.start_at && Date.now() < c.start_at) continue // programado: todavía no le toca
				// Un envío urgente sale ya: sin esperar su horario ni los días de descanso. Solo respeta el horario
				// legal de cobranza (7 a 22 h en la zona de cada cliente), que se revisa al elegir a quién escribir.
				const inWindow = c.forced || (!restToday && (c.start_hour <= c.end_hour ? hour >= c.start_hour && hour < c.end_hour : hour >= c.start_hour || hour < c.end_hour))
				if (c.kind === 'safe') await this.tickSafe(c, inWindow)
				else if (inWindow) await this.tickCloud(c)
			}
			// Cada minuto se manda la tarjeta de los envíos en marcha, para que «siguiente mensaje» esté al día
			if (Date.now() - (this.nextEmitAt || 0) > 60000) {
				this.nextEmitAt = Date.now()
				for (const { id } of db.prepare("SELECT id FROM campaigns WHERE status = 'running' AND kind = 'safe'").all()) this.emit(id)
			}
		} finally {
			this.busy = false
		}
	}

	async tickCloud(c) {
		if (Date.now() - c.last_sent_at < 3600000 / c.per_hour) return
		const session = this.manager.sessions.get(c.account_id)
		if (!(session instanceof CloudSession) || session.status !== 'connected') return
		const limit = session.config.dailyLimit || 250
		if (this.sentLast24h(c.account_id) >= limit) return this.setNote(c, 'limit')
		if (!db.prepare("SELECT 1 FROM campaign_items WHERE campaign_id = ? AND status = 'pending' LIMIT 1").get(c.id)) return this.setStatus(c.id, 'done')
		const pendingItems = this.pendingBatch(c.id)
		const item = pendingItems.find(it => goodLocalTime(it.phone, ...hoursOf(c)))
		if (!item) return this.advance(c.id, pendingItems)
		this.cursors.delete(c.id)
		if (c.skip_chats && chatAccounts(item.phone).has(c.account_id)) { this.skipForChat(item); return this.emit(c.id) }
		db.prepare('UPDATE campaigns SET last_sent_at = ?, note = NULL WHERE id = ?').run(Date.now(), c.id)
		try {
			const { id, jid } = await session.sendTemplate(item.phone, { name: c.template, language: c.language, params: JSON.parse(item.params) })
			db.prepare("UPDATE campaign_items SET status = 'sent', message_id = ?, sent_at = ?, sent_by = ?, jid = ? WHERE id = ?").run(id, Date.now(), c.account_id, jid, item.id)
		} catch (e) {
			db.prepare("UPDATE campaign_items SET status = 'failed', error = ?, sent_at = ? WHERE id = ?").run(e.message, Date.now(), item.id)
			if (FATAL.has(e.code)) this.setStatus(c.id, 'paused', e.message)
		}
		this.emit(c.id)
	}

	/** Tope diario de un número en este envío (el mismo cálculo para enviar y para la estimación) */
	dailyLimitFor(c, acc, health) {
		// Si fijaste a mano cuántos manda este número al día, se usa ese número exacto (también en envíos en curso)
		if (health?.manual) return health.manual + this.extraToday(c)
		let base = c.auto_ramp !== 0 && health ? Math.min(c.daily_per_number, health.suggestedDaily) : c.daily_per_number
		// Freno: si casi nadie le contesta, baja a la mitad (con «subir poco a poco» ya lo hace la salud)
		if (c.auto_ramp === 0) { const rr = replyStats(acc); if (rr.sent >= 30 && rr.rate < 0.05) base = Math.ceil(base / 2) }
		return Math.max(1, Math.round(base * dailyJitter(acc))) + this.extraToday(c)
	}

	/** Extra por número que diste para hoy (se borra solo al cambiar el día) */
	extraToday(c) { return c.extra_day === todayKey() ? (c.extra_today || 0) : 0 }

	/** Agrega números a un envío en curso (por ejemplo, uno recién vinculado) */
	addAccounts(id, ids) {
		const c = db.prepare('SELECT * FROM campaigns WHERE id = ?').get(id)
		const accounts = JSON.parse(c.accounts || '[]')
		const valid = (ids || []).map(Number).filter(a => !accounts.includes(a) && db.prepare("SELECT 1 FROM accounts WHERE id = ? AND kind != 'cloud'").get(a))
		if (!valid.length) throw new Error('Elige al menos un número que no esté ya en el envío')
		const all = [...accounts, ...valid]
		const disabled = JSON.parse(c.disabled || '[]').filter(a => !valid.includes(a))
		db.transaction(() => {
			db.prepare('UPDATE campaigns SET accounts = ?, disabled = ?, target_numbers = ?, note = NULL WHERE id = ?')
				.run(JSON.stringify(all), JSON.stringify(disabled), c.target_numbers ? c.target_numbers + valid.length : null, id)
			if (c.all_senders) {
				const phones = db.prepare('SELECT phone, params FROM campaign_items WHERE campaign_id = ? AND for_account IS NOT NULL GROUP BY phone ORDER BY MIN(id)').all(id)
				const ins = db.prepare("INSERT INTO campaign_items (campaign_id, phone, params, status, for_account) VALUES (?, ?, ?, 'pending', ?)")
				for (const p of phones) for (const a of valid) ins.run(id, p.phone, p.params, a)
			}
		})()
		this.emit(id)
		return this.get(id)
	}

	/** «Más hoy»: suma mensajes por número solo por hoy. No quita pausas, tope por hora, horario ni salud. */
	addExtraToday(id, add) {
		const c = db.prepare('SELECT * FROM campaigns WHERE id = ?').get(id)
		const now = Math.min(30, this.extraToday(c) + Math.max(1, Math.min(20, Number(add) || 5)))
		db.prepare('UPDATE campaigns SET extra_today = ?, extra_day = ?, note = NULL WHERE id = ?').run(now, todayKey(), id)
		this.emit(id)
		return this.get(id)
	}

	/** Cuándo vuelve a tener lugar un número: cuando su envío número k (del más viejo) sale de la ventana */
	freeAt(acc, k, windowMs, withSending) {
		const st = withSending ? "'sent', 'failed', 'sending'" : "'sent', 'failed'"
		const rows = db.prepare(`SELECT sent_at FROM campaign_items WHERE sent_by = ? AND status IN (${st}) AND sent_at > ? ORDER BY sent_at ASC LIMIT ?`).all(acc, Date.now() - windowMs, k + 1)
		return rows[k] ? rows[k].sent_at + windowMs : Date.now()
	}

	/**
	 * Estimación de cuándo sale el siguiente mensaje de un envío en modo seguro y desde qué número.
	 * Usa las mismas reglas del envío: pausa de cada número, respiro entre números, topes por día y por hora,
	 * descanso, restricción y horario. Es aproximada: al momento de enviar también cuenta la hora local de cada cliente.
	 */
	nextSend(c) {
		if (c.kind !== 'safe' || c.status !== 'running') return null
		const now = Date.now()
		// Números escribiendo ahora un mensaje de este envío
		const sending = db.prepare("SELECT sent_by FROM campaign_items WHERE campaign_id = ? AND status = 'sending' ORDER BY sent_at").all(c.id)
		const name = id => db.prepare('SELECT name FROM accounts WHERE id = ?').get(id)?.name || ''
		if (sending.length) return { at: now, accountId: sending[0].sent_by, name: name(sending[0].sent_by), sending: true, typing: sending.length }
		if (!db.prepare("SELECT 1 FROM campaign_items WHERE campaign_id = ? AND status = 'pending' LIMIT 1").get(c.id)) return null
		const start = Math.max(now, c.start_at || 0, this.globalNextAt || 0)
		const disabled = new Set(JSON.parse(c.disabled || '[]'))
		// Urgente: espera solo a que algún pendiente esté en horario legal en su zona
		let zones = null
		if (c.forced) {
			zones = new Map()
			for (const { phone } of db.prepare("SELECT phone FROM campaign_items WHERE campaign_id = ? AND status = 'pending'").all(c.id)) {
				const z = zoneFor(phone) || ''
				if (!zones.has(z)) zones.set(z, phone)
			}
			zones = [...zones.values()]
		}
		let best = null
		// Con «todos los números», solo cuentan los números a los que todavía les falta mandar
		const owed = c.all_senders ? new Set(db.prepare("SELECT DISTINCT for_account AS a FROM campaign_items WHERE campaign_id = ? AND status = 'pending'").all(c.id).map(r => r.a)) : null
		for (const acc of JSON.parse(c.accounts || '[]')) {
			if (disabled.has(acc) || (owed && !owed.has(acc))) continue
			const session = this.manager.sessions.get(acc)
			if (!session || session instanceof CloudSession || session.status !== 'connected') continue
			const health = accountHealth(acc, session.status)
			let at = Math.max(start, this.nextAt.get(acc) || 0)
			if (health?.restrictedUntil) {
				at = Math.max(at, health.restrictedUntil)
			} else if (health?.restUntil) {
				const allow = db.prepare('SELECT rest_allow FROM accounts WHERE id = ?').get(acc)?.rest_allow || 0
				const sent24 = this.safeSentLast24h(acc)
				if (allow <= 0) at = Math.max(at, health.restUntil)
				else if (sent24 >= allow) at = Math.max(at, Math.min(health.restUntil, this.freeAt(acc, sent24 - allow, 864e5)))
			} else if (health?.level === 'red') {
				continue // rechazos o mensajes sin entregar: no se sabe cuándo vuelve
			} else if (!c.forced) {
				const limit = this.dailyLimitFor(c, acc, health)
				const sent24 = this.safeSentLast24h(acc)
				if (sent24 >= limit) at = Math.max(at, this.freeAt(acc, sent24 - limit, 864e5))
				const hourly = c.hourly_per_number || 8
				const lastHour = db.prepare("SELECT COUNT(*) AS n FROM campaign_items WHERE sent_by = ? AND status IN ('sent', 'failed', 'sending') AND sent_at > ?").get(acc, now - 3600000).n
				if (lastHour >= hourly) at = Math.max(at, this.freeAt(acc, lastHour - hourly, 3600000, true))
			}
			const open = zones ? legalOpenAt(zones, at) : windowOpenAt(c, at)
			if (open != null && (!best || open < best.at)) best = { at: open, accountId: acc, night: Boolean(zones) && open > at }
		}
		return best ? { ...best, name: name(best.accountId) } : null
	}

	/** Cuándo termina un envío (aproximado). Se guarda un minuto para no calcularlo en cada mensaje que sale */
	eta(c, pending) {
		const key = `${pending}|${c.forced}|${c.accounts}|${c.disabled}|${c.extra_today}|${c.start_at}`
		const have = this.etas.get(c.id)
		if (have && have.key === key && Date.now() - have.at < 60000) return have.eta
		let eta = null
		try { eta = this.finishAt(c, pending) } catch (e) { note(null, 'campaign-error', e.message) }
		this.etas.set(c.id, { key, at: Date.now(), eta })
		return eta
	}

	/**
	 * Avanza hora por hora (hasta 45 días) con las mismas reglas del envío: pausas, topes por hora y por día, horario,
	 * días sin envíos, números en descanso o restringidos y otros envíos que usan los mismos números.
	 * No cuenta lo que no se puede saber antes (rechazos, clientes con otra hora local).
	 */
	finishAt(c, pending) {
		const HOUR = 3600000, now = Date.now()
		const sentAts = acc => db.prepare("SELECT sent_at FROM campaign_items WHERE sent_by = ? AND status IN ('sent', 'failed', 'sending') AND sent_at > ? ORDER BY sent_at").all(acc, now - 864e5).map(r => r.sent_at)
		const start = Math.max(now, c.start_at || 0)
		const owed = c.all_senders ? new Map(db.prepare("SELECT for_account AS a, COUNT(*) AS n FROM campaign_items WHERE campaign_id = ? AND status = 'pending' GROUP BY for_account").all(c.id).map(r => [r.a, r.n])) : null
		const nums = []
		let pause = 3600000 / Math.max(1, c.per_hour)
		if (c.kind === 'safe') {
			pause = (c.min_delay + c.max_delay) / 2 * 1000
			const disabled = new Set(JSON.parse(c.disabled || '[]'))
			const others = db.prepare("SELECT accounts FROM campaigns WHERE kind = 'safe' AND status = 'running' AND id != ? AND (start_at IS NULL OR start_at < ?) AND EXISTS (SELECT 1 FROM campaign_items i WHERE i.campaign_id = campaigns.id AND i.status = 'pending')").all(c.id, now).map(r => JSON.parse(r.accounts || '[]'))
			for (const acc of JSON.parse(c.accounts || '[]')) {
				if (disabled.has(acc) || (owed && !owed.has(acc))) continue
				const session = this.manager.sessions.get(acc)
				if (!session || session instanceof CloudSession || session.status !== 'connected') continue
				const health = accountHealth(acc, session.status)
				const allow = health?.restUntil ? db.prepare('SELECT rest_allow FROM accounts WHERE id = ?').get(acc)?.rest_allow || 0 : 0
				const back = health?.restrictedUntil || (health?.restUntil && allow <= 0 ? health.restUntil : 0)
				if (!back && !health?.restUntil && health?.level === 'red') continue // no se sabe cuándo vuelve
				nums.push({
					from: Math.max(start, back || 0, this.nextAt.get(acc) || 0),
					// Al volver de un descanso empieza con 10 al día
					daily: allow > 0 ? allow : c.forced ? Infinity : back ? Math.min(10, c.daily_per_number) : this.dailyLimitFor(c, acc, health),
					hourly: c.forced ? Infinity : c.hourly_per_number || 8,
					share: 1 + others.filter(a => a.includes(acc)).length,
					left: owed ? owed.get(acc) : Infinity,
					sent: sentAts(acc)
				})
			}
		} else {
			const session = this.manager.sessions.get(c.account_id)
			if (session?.status !== 'connected') return null
			nums.push({ from: start, daily: session.config?.dailyLimit || 250, hourly: c.per_hour, share: 1, left: Infinity, sent: sentAts(c.account_id) })
		}
		if (!nums.length) return null
		let zones = null
		if (c.forced) {
			const one = new Map()
			for (const { phone } of db.prepare("SELECT phone FROM campaign_items WHERE campaign_id = ? AND status = 'pending'").all(c.id)) { const z = zoneFor(phone) || ''; if (!one.has(z)) one.set(z, phone) }
			zones = [...one.values()]
		}
		let t = start, left = pending
		for (let i = 0; i < 24 * 45; i++) {
			const open = zones ? legalOpenAt(zones, t) : windowOpenAt(c, t)
			if (open == null) return null
			if (open > t) { t = open; continue }
			const end = Math.floor(t / HOUR) * HOUR + HOUR
			// Entre un número y otro siempre pasan de 8 a 25 segundos
			let room = Math.max(1, Math.floor((end - t) / 16500)), out = 0
			for (const n of nums) {
				if (n.from >= end || !n.left) continue
				const a = Math.max(t, n.from)
				while (n.sent.length && n.sent[0] <= a - 864e5) n.sent.shift()
				let hour = 0
				for (let k = n.sent.length - 1; k >= 0 && n.sent[k] > a - HOUR; k--) hour++
				const can = Math.min(n.daily - n.sent.length, n.hourly - hour, Math.max(1, Math.round((end - a) / pause)))
				const k = Math.min(Math.ceil(can / n.share), n.left, room)
				if (k <= 0) continue
				for (let j = 0; j < k; j++) n.sent.push(a + (end - a) * (j + 0.5) / k)
				n.left -= k; room -= k; out += k
			}
			if (out >= left) return Math.round(t + (end - t) * Math.max(0.05, left / out))
			left -= out
			t = end
		}
		return null
	}

	/**
	 * Datos de un envío para volver a mandarlo: todos sus contactos («all»), los que no han contestado («noreply»)
	 * o los que se quedaron sin mensaje («left»: pendientes, fallidos y brincados)
	 */
	repeat(id, who = 'all') {
		const c = db.prepare('SELECT * FROM campaigns WHERE id = ?').get(id)
		if (!c) return null
		const noReply = `i.status = 'sent' AND NOT EXISTS (SELECT 1 FROM campaign_items x JOIN messages m ON m.account_id = x.sent_by AND m.jid = x.jid AND m.from_me = 0 AND m.ts > x.sent_at
			WHERE x.campaign_id = i.campaign_id AND x.phone = i.phone AND x.status = 'sent')`
		const cond = { noreply: noReply, left: "i.status IN ('pending', 'failed', 'skipped') AND NOT EXISTS (SELECT 1 FROM campaign_items x WHERE x.campaign_id = i.campaign_id AND x.phone = i.phone AND x.status = 'sent')" }[who] || '1'
		// Con «todos los números» cada contacto viene una vez por número: aquí va una sola
		const rows = db.prepare(`SELECT i.phone, i.params FROM campaign_items i WHERE i.campaign_id = ? AND ${cond} ${c.all_senders ? 'GROUP BY i.phone' : ''} ORDER BY i.id`).all(id)
		return {
			name: c.name, message: c.message, accountIds: c.accounts ? JSON.parse(c.accounts) : [c.account_id], kind: c.kind || 'cloud',
			dailyPerNumber: c.daily_per_number, hourlyPerNumber: c.hourly_per_number, minDelay: c.min_delay, maxDelay: c.max_delay,
			startHour: c.start_hour, endHour: c.end_hour, autoRamp: c.auto_ramp !== 0,
			rows: rows.map(r => ({ phone: r.phone, params: JSON.parse(r.params) }))
		}
	}

	async tickSafe(c, inWindow) {
		// Mensajes que WhatsApp rechazó después de enviarse. Si fue porque ese número está restringido (463)
		// o por un problema pasajero con el contacto (479), el contacto vuelve a la cola para que se lo mande
		// otro número (hasta 2 veces). Un número con rechazos se deja de usar solo mientras está en
		// descanso o restringido (lo decide su salud); el envío nunca se pausa por un número.
		const rejectedRows = db.prepare(`
			SELECT i.id, i.sent_by, i.attempts, m.error FROM campaign_items i
			JOIN messages m ON m.account_id = i.sent_by AND m.id = i.message_id
			WHERE i.campaign_id = ? AND i.status = 'sent' AND m.status = 0`).all(c.id)
		for (const r of rejectedRows) {
			const retry = /\((463|479)\)/.test(r.error || '') && (r.attempts || 0) < 2
			if (retry) {
				db.prepare("UPDATE campaign_items SET status = 'pending', sent_by = NULL, sent_at = NULL, message_id = NULL, error = NULL, attempts = attempts + 1 WHERE id = ?").run(r.id)
			} else {
				db.prepare("UPDATE campaign_items SET status = 'failed', error = ? WHERE id = ?").run(r.error || 'WhatsApp rechazó el mensaje', r.id)
			}
			const name = db.prepare('SELECT name FROM accounts WHERE id = ?').get(r.sent_by)?.name || r.sent_by
			if (/\(463\)/.test(r.error || '')) this.setNote(c, c.all_senders
				? `WhatsApp restringió «${name}». Lo que le falta mandar espera a que pueda enviar otra vez; los demás números siguen.`
				: `WhatsApp restringió «${name}». El envío sigue con los demás números${retry ? ' y ese contacto se lo manda otro' : ''}.`)
		}
		const accounts = JSON.parse(c.accounts || '[]')
		const disabled = new Set(JSON.parse(c.disabled || '[]'))
		if (rejectedRows.length) this.emit(c.id)
		// Números de reserva: si alguno de los elegidos ya no puede enviar, entra uno de reserva en su lugar
		const usable = acc => {
			const session = this.manager.sessions.get(acc)
			const h = accountHealth(acc, session?.status)
			return !disabled.has(acc) && session && !(session instanceof CloudSession) && session.status === 'connected' && !h?.restUntil && !h?.restrictedUntil
		}
		const target = c.target_numbers || accounts.length
		// Con «todos los números» cada mensaje es de un número en particular: no entra uno de reserva
		if (!c.all_senders && accounts.filter(usable).length < target) {
			const reserve = db.prepare("SELECT id, name FROM accounts WHERE reserve = 1 AND kind != 'cloud' ORDER BY id").all()
				.find(r => !accounts.includes(r.id) && usable(r.id))
			if (reserve) {
				accounts.push(reserve.id)
				db.prepare('UPDATE campaigns SET accounts = ? WHERE id = ?').run(JSON.stringify(accounts), c.id)
				// Empieza con pocos mensajes, como un número recién activado
				db.prepare('UPDATE accounts SET rest_ended_at = ? WHERE id = ?').run(Date.now(), reserve.id)
				note(reserve.id, 'reserve-in', String(c.id))
				this.setNote(c, `Entró el número de reserva «${reserve.name}» porque otro dejó de estar disponible.`)
				this.emit(c.id)
			}
		}
		// Mensajes que le tocaban a un número que ya borraste: ya no hay quién los mande
		if (c.all_senders && db.prepare("UPDATE campaign_items SET status = 'skipped', error = 'Ese número ya no existe' WHERE campaign_id = ? AND status = 'pending' AND for_account IS NOT NULL AND for_account NOT IN (SELECT id FROM accounts)").run(c.id).changes) this.emit(c.id)
		const active = accounts.filter(a => !disabled.has(a))
		// Sin números disponibles el envío no se pausa: espera y sigue solo cuando alguno pueda enviar
		if (!active.length) return this.setNote(c, 'Esperando: ningún número del envío puede enviar ahora (restringidos, en descanso o desconectados). Sigue solo cuando alguno pueda.')
		if (!inWindow) return

		const pending = db.prepare("SELECT COUNT(*) AS n FROM campaign_items WHERE campaign_id = ? AND status = 'pending'").get(c.id).n
		if (!pending) {
			// Termina cuando ya no queda nadie pendiente ni algún mensaje a medio escribir (si falla, vuelve a la cola)
			if (!db.prepare("SELECT 1 FROM campaign_items WHERE campaign_id = ? AND status = 'sending' LIMIT 1").get(c.id)) this.setStatus(c.id, 'done')
			return
		}

		// Qué números pueden enviar ahora (conectados, sin descanso y debajo de sus topes)
		const ready = new Map()
		const notReady = new Map()
		for (const acc of active) {
			const session = this.manager.sessions.get(acc)
			if (!session || session instanceof CloudSession || session.status !== 'connected') { notReady.set(acc, 'desconectado'); continue }
			// Con «subir poco a poco», el límite depende de la salud del número
			const health = accountHealth(acc, session.status)
			// Restringido por WhatsApp: no puede iniciar chats nuevos, no se usa hasta que termine
			if (health?.restrictedUntil) { notReady.set(acc, 'restringido por WhatsApp'); continue }
			// Descansando: solo envía si tú le permitiste unos cuantos al día (máximo esos, sin importar el modo)
			if (health?.restUntil) {
				const allow = db.prepare('SELECT rest_allow FROM accounts WHERE id = ?').get(acc)?.rest_allow || 0
				if (allow > 0 && this.safeSentLast24h(acc) < allow) ready.set(acc, session)
				else notReady.set(acc, 'descansando')
				continue
			}
			// En rojo (rechazos o mensajes que no se entregan) no se usa en ningún modo: fallaría y lo terminaría de bloquear
			if (health?.level === 'red') { notReady.set(acc, 'con rechazos de WhatsApp'); continue }
			// Urgente: sin topes diarios ni por hora (solo las pausas entre mensajes). Nunca usa un número
			// al que WhatsApp le está rechazando mensajes: fallarían y lo terminarían de bloquear.
			if (c.forced) {
				ready.set(acc, session)
				continue
			}
			const limit = this.dailyLimitFor(c, acc, health)
			if (this.safeSentLast24h(acc) >= limit) { notReady.set(acc, 'ya mandó su máximo de hoy'); continue }
			// Límite por hora para que no se junten muchos mensajes seguidos
			const lastHour = db.prepare("SELECT COUNT(*) AS n FROM campaign_items WHERE sent_by = ? AND status IN ('sent', 'failed', 'sending') AND sent_at > ?").get(acc, Date.now() - 3600000).n
			if (lastHour >= (c.hourly_per_number || 8)) { notReady.set(acc, 'ya mandó su máximo de esta hora'); continue }
			ready.set(acc, session)
		}
		// Con «todos los números», si los que pueden mandar ya mandaron lo suyo, se avisa a qué números se espera
		if (c.all_senders) {
			const owed = new Map(db.prepare("SELECT for_account AS a, COUNT(*) AS n FROM campaign_items WHERE campaign_id = ? AND status = 'pending' GROUP BY for_account").all(c.id).map(r => [r.a, r.n]))
			for (const acc of [...ready.keys()]) if (!owed.has(acc)) ready.delete(acc)
			if (!ready.size) {
				const nameOf = a => db.prepare('SELECT name FROM accounts WHERE id = ?').get(a)?.name || `#${a}`
				const waiting = [...owed.keys()].map(a => `«${nameOf(a)}» (${notReady.get(a) || (disabled.has(a) ? 'apartado de este envío' : 'no disponible')})`)
				return this.setNote(c, `Esperando: falta que ${waiting.length === 1 ? 'mande' : 'manden'} ${waiting.join(', ')}. ${waiting.length === 1 ? 'Sale solo cuando pueda' : 'Salen solos cuando puedan'} enviar.`)
			}
			if (/^Esperando: falta que/.test(c.note || '')) this.setNote(c, null)
		}
		const anyAvailable = ready.size > 0
		let noItem = 0
		// Orden al azar: así no siempre envía primero el mismo número
		for (const acc of [...ready.keys()].sort(() => Math.random() - 0.5)) {
			const session = ready.get(acc)
			const now = Date.now()
			if (!this.nextAt.has(acc)) this.nextAt.set(acc, now + Math.random() * 30000)
			if (now < this.nextAt.get(acc)) continue
			// Todavía escribe el anterior, o está escribiendo en otro chat del calentamiento (nadie escribe dos chats a la vez)
			if (this.typing.has(acc) || (session.warmTypingUntil || 0) > now) continue
			// Respiro global: si otro número empezó hace un momento, este espera su turno (no todos a la vez)
			if (now < this.globalNextAt) break
			const item = this.pickItem(c, acc, ready)
			if (!item) { noItem++; continue }
			if (/^Esperando: \d/.test(c.note || '')) this.setNote(c, null)
			// Se reserva el contacto antes de escribir para no repetirlo
			db.prepare("UPDATE campaign_items SET status = 'sending', sent_by = ?, sent_at = ? WHERE id = ?").run(acc, now, item.id)
			this.nextAt.set(acc, now + (c.min_delay + Math.random() * (c.max_delay - c.min_delay)) * 1000)
			// Escribe en segundo plano: mientras tanto los demás números siguen con lo suyo
			this.typing.add(acc)
			this.deliver(c, acc, session, item)
				.catch(e => note(acc, 'campaign-error', e.message))
				.finally(() => { this.typing.delete(acc); this.emit(c.id) })
			this.emit(c.id)
			this.globalNextAt = Date.now() + 8000 + Math.random() * 17000
			break
		}
		// Ningún número listo encontró a quién escribirle en este bloque: la próxima vuelta revisa el siguiente
		if (noItem && noItem === ready.size) {
			if (!c.all_senders) this.advance(c.id, this.lastBatch.get(c.id) || [])
			// Se explica en la tarjeta por qué no está saliendo nada
			const w = this.why.get(c.id) || {}
			const parts = []
			if (w.hour) parts.push(`${w.hour} fuera de horario en su zona`)
			if (w.recent) parts.push(`${w.recent} ya recibieron un mensaje en las últimas 24 h`)
			if (w.chat) parts.push(`${w.chat} ya tienen chat con el número disponible`)
			if (parts.length) this.setNote(c, `Esperando: ${parts.join(' · ')} (de los pendientes revisados)`)
		}
		if (!anyAvailable) {
			const conn = active.filter(a => this.manager.sessions.get(a)?.status === 'connected')
			const blocked = conn.filter(a => { const h = accountHealth(a, 'connected'); return h?.restrictedUntil || h?.restUntil || h?.level === 'red' })
			this.setNote(c, !conn.length ? 'Esperando a que los números elegidos estén conectados'
				: blocked.length === conn.length ? 'Esperando: los números conectados están restringidos o en descanso. Sigue solo cuando alguno pueda enviar.'
					: 'limit-safe')
		} else if (c.note === 'limit-safe' || /^Esperando (a que|: los números conectados|: ningún número)/.test(c.note || '')) {
			this.setNote(c, null)
		}
	}

	/**
	 * Escribe y manda un mensaje del envío como lo haría una persona: abre WhatsApp y el chat, lo escribe palabra por
	 * palabra a su velocidad (con pausas), lo manda y se queda un momento en línea.
	 */
	async deliver(c, acc, session, item) {
		const stopped = () => db.prepare('SELECT status FROM campaigns WHERE id = ?').get(c.id)?.status !== 'running'
		const requeue = () => db.prepare("UPDATE campaign_items SET status = 'pending', sent_by = NULL, sent_at = NULL WHERE id = ? AND status = 'sending'").run(item.id)
		try {
			const text = variar(fill(c.message, JSON.parse(item.params)))
			const jid = await this.manager.resolvePhone(acc, item.phone)
			const plan = typingPlan(text, acc)
			// «En línea» todo lo que tarda en escribir y un poco más
			await session.online?.(plan.total + rnd(35, 75) * 1000)
			session.campaignTypingUntil = Date.now() + plan.total + 60000
			// Abre el chat (como el teléfono, empieza a ver si el otro está en línea) y se pone a escribir
			await session.watchPresence?.(jid)
			await sleep(rnd(2000, 6000))
			if (!await typeOut(session, jid, plan, stopped)) {
				await session.setPresence(jid, 'paused').catch(() => {})
				return requeue()
			}
			// Turno para mandar: si otro número acaba de mandar, sigue «escribiendo» unos segundos más
			const at = Math.max(Date.now(), this.sendGate)
			this.sendGate = at + rnd(3000, 9000)
			if (at > Date.now()) { await session.setPresence(jid, 'composing').catch(() => {}); await sleep(at - Date.now()) }
			if (stopped()) { await session.setPresence(jid, 'paused').catch(() => {}); return requeue() }
			const sent = await session.send(jid, { text })
			session.lastCampaignSend = { at: Date.now(), campaignId: c.id }
			await session.setPresence(jid, 'paused').catch(() => {})
			db.prepare("UPDATE campaign_items SET status = 'sent', message_id = ?, sent_at = ?, jid = ? WHERE id = ?").run(sent.id, Date.now(), jid, item.id)
			// Si escribir tardó más que la pausa elegida, el siguiente empieza después de un respiro
			this.nextAt.set(acc, Math.max(this.nextAt.get(acc) || 0, Date.now() + rnd(20, 60) * 1000))
			// Micro-descanso: de vez en cuando el número "se despega" un rato, como alguien real
			if (Math.random() < 0.08) this.nextAt.set(acc, Date.now() + (10 + Math.random() * 20) * 60000)
		} catch (e) {
			const noWa = /no tiene WhatsApp|inválido/i.test(e.message)
			// Fallas temporales (conexión caída, tiempo agotado, número reconectando): no es «No enviado»,
			// el contacto vuelve a la cola y se intenta más tarde (hasta 3 veces)
			const transient = e.transient || /timed? ?out|time-?out|connection (closed|lost|failure)|not connected|no está conectad|socket|econn|stream errored|428|408|503|429|rate-overlimit/i.test(String(e.message || e))
			if (!noWa && transient && (item.attempts || 0) < 2) {
				db.prepare("UPDATE campaign_items SET status = 'pending', sent_by = NULL, sent_at = NULL, error = NULL, attempts = attempts + 1 WHERE id = ?").run(item.id)
				this.nextAt.set(acc, Date.now() + (2 + Math.random() * 3) * 60000)
				return
			}
			db.prepare("UPDATE campaign_items SET status = 'failed', error = ?, sent_at = ?, sent_by = ? WHERE id = ?")
				.run(noWa ? 'Ese número no tiene WhatsApp' : e.message, Date.now(), noWa ? null : acc, item.id)
			// Un número sin WhatsApp no gasta el turno de envío
			if (noWa) this.nextAt.set(acc, Date.now() + 5000)
		} finally {
			session.campaignTypingUntil = 0
		}
	}

	/**
	 * Elige el siguiente contacto para este número:
	 * - Si este número ya platicó antes con la persona, se lo manda él (se ve como seguir una charla).
	 * - Si otro número que puede enviar ya platicó con ella, se lo deja a ese.
	 * - Con «enviar desde un número sin chat» es al revés: el número que ya platicó con la persona
	 *   no le escribe; se lo manda el siguiente número del envío que nunca le ha escrito.
	 * - No se le escribe a alguien que ya recibió un mensaje masivo en las últimas 24 h (de cualquier envío).
	 */
	pickItem(c, acc, ready) {
		// Con «todos los números», cada número revisa solo los mensajes que le tocan a él
		const key = c.all_senders ? `${c.id}:${acc}` : c.id
		const rows = this.pendingBatch(c.id, c.all_senders ? acc : null)
		const it = this.pickFrom(c, acc, ready, rows)
		if (it) this.cursors.delete(key)
		else if (c.all_senders) this.advance(key, rows)
		return it
	}

	// Los pendientes se revisan de 200 en 200. Si ninguno de un bloque puede salir ahora (por su horario
	// local, porque ya recibió algo hoy o por tener chat), la siguiente vuelta revisa el bloque que sigue,
	// para que una lista grande no se quede atorada en los primeros 200.
	pendingBatch(id, acc = null) {
		const key = acc == null ? id : `${id}:${acc}`
		const from = this.cursors.get(key) || 0
		const q = db.prepare(`SELECT * FROM campaign_items WHERE campaign_id = ? AND status = 'pending'${acc == null ? '' : ' AND for_account = ?'} AND id > ? ORDER BY id LIMIT 200`)
		const args = acc == null ? [id] : [id, acc]
		let rows = q.all(...args, from)
		if (!rows.length && from) { this.cursors.delete(key); rows = q.all(...args, 0) }
		this.lastBatch.set(key, rows)
		return rows
	}
	advance(id, rows) {
		if (rows.length === 200) this.cursors.set(id, rows[rows.length - 1].id)
		else this.cursors.delete(id)
	}

	pickFrom(c, acc, ready, cands) {
		const why = this.why.get(c.id) || { hour: 0, recent: 0, chat: 0 }
		this.why.set(c.id, why)
		why.hour = why.recent = why.chat = 0
		const recent = db.prepare("SELECT 1 FROM campaign_items WHERE phone = ? AND status IN ('sent', 'sending') AND sent_at > ? LIMIT 1")
		const owners = db.prepare('SELECT account_id FROM chats WHERE jid IN (?, ?, ?) AND last_ts > 0')
		const since = Date.now() - 864e5
		const disabled = new Set(c.disabled ? JSON.parse(c.disabled) : [])
		const senders = JSON.parse(c.accounts || '[]').filter(a => !disabled.has(a))
		let neutral = null
		// Con «todos los números» la persona sí recibe varios mensajes de este envío (uno de cada número);
		// lo de «máximo uno en 24 h» solo cuenta los de otros envíos
		const recentOther = db.prepare("SELECT 1 FROM campaign_items WHERE phone = ? AND campaign_id != ? AND status IN ('sent', 'sending') AND sent_at > ? LIMIT 1")
		const linesStmt = db.prepare('SELECT COUNT(*) AS n FROM campaign_items WHERE campaign_id = ? AND phone = ?')
		const linesOf = new Map()
		const lines = phone => { if (!linesOf.has(phone)) linesOf.set(phone, linesStmt.get(c.id, phone).n); return linesOf.get(phone) }
		const wroteTo = db.prepare("SELECT sent_by AS a, COUNT(*) AS n FROM campaign_items WHERE campaign_id = ? AND phone = ? AND sent_by IS NOT NULL AND status IN ('sent', 'sending') GROUP BY sent_by")
		for (const it of cands) {
			if (c.all_senders) {
				if (it.for_account !== acc) continue
				if (!goodLocalTime(it.phone, ...hoursOf(c))) { why.hour++; continue }
				if (!c.forced && recentOther.get(it.phone, c.id, since)) { why.recent++; continue }
				return it
			}
			// Varias líneas para el mismo número: cada una sale de un número distinto, en ronda (este número espera
			// si otro de los disponibles le ha escrito menos veces a esa persona en este envío)
			if (c.dup_phones && lines(it.phone) > 1) {
				if (!goodLocalTime(it.phone, ...hoursOf(c))) { why.hour++; continue }
				if (!c.forced && recentOther.get(it.phone, c.id, since)) { why.recent++; continue }
				const cnt = new Map(wroteTo.all(c.id, it.phone).map(r => [r.a, r.n]))
				const least = Math.min(...[...ready.keys()].map(a => cnt.get(a) || 0))
				if ((cnt.get(acc) || 0) > least) continue
				return it
			}
			if (c.skip_chats) {
				const withChat = chatAccounts(it.phone)
				// Todos los números del envío ya platicaron con este cliente → se brinca
				if (senders.length && senders.every(a => withChat.has(a))) { this.skipForChat(it); continue }
				// Este número ya platicó con él → se lo manda otro número del envío que no tenga chat
				if (withChat.has(acc)) { why.chat++; continue }
				if (!goodLocalTime(it.phone, ...hoursOf(c))) { why.hour++; continue }
				if (!c.forced && recent.get(it.phone, since)) { why.recent++; continue }
				return it
			}
			// Solo a buena hora para el cliente: su hora local (según su lada) dentro del horario del envío (urgente no) y de 7 a 22 h
			if (!goodLocalTime(it.phone, ...hoursOf(c))) { why.hour++; continue }
			if (!c.forced && recent.get(it.phone, since)) { why.recent++; continue }
			const digits = String(it.phone).replace(/\D/g, '')
			const d = digits.slice(-10)
			const own = owners.all(`${digits}@s.whatsapp.net`, `521${d}@s.whatsapp.net`, `52${d}@s.whatsapp.net`).map(r => r.account_id).filter(a => ready.has(a))
			if (own.includes(acc)) return it
			if (own.length) continue
			if (!neutral) neutral = it
		}
		return neutral
	}

	/** Tras un reinicio, los contactos que quedaron «enviando» vuelven a la cola */
	recover() {
		db.prepare("UPDATE campaign_items SET status = 'pending', sent_by = NULL, sent_at = NULL WHERE status = 'sending'").run()
	}
}
