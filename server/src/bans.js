import crypto from 'node:crypto'
import { db } from './db.js'
import { sendPush } from './push.js'
import { proxyLabel } from './proxies.js'

// Protección contra bloqueos.
// · Autopsia: cuando WhatsApp bloquea, quita o restringe un número se guarda qué estaba pasando (antigüedad,
//   masivos, respuestas, rechazos, calentamiento, IP, dispositivo, masivo que mandaba).
// · Aprendizaje: con esas autopsias se sacan lecciones y topes por antigüedad que frenan los masivos.
// · Riesgo: cada número conectado tiene un riesgo de bloqueo 0–100 con sus motivos.
// · Ola de bloqueos: 2 o más números bloqueados en 24 h frenan los masivos a la mitad (si así lo dejas).

const DAY = 864e5
const HOUR = 36e5
const TZ = process.env.TZ_CAMPAIGNS || 'America/Mexico_City'
const LINK = /https?:\/\/|www\.|\b[a-z0-9-]+\.(com|mx|net|org|info|link|ly|me)\b/i
const SPIN = /\{[^{}]*\|[^{}]*\}/
const VARS = /\{\{\d+\}\}/

for (const sql of [
	// Bloqueado por WhatsApp desde cuándo, cuándo se revisa otra vez y cuántas veces se ha revisado
	'ALTER TABLE accounts ADD COLUMN blocked_at INTEGER',
	'ALTER TABLE accounts ADD COLUMN blocked_next INTEGER',
	'ALTER TABLE accounts ADD COLUMN blocked_checks INTEGER NOT NULL DEFAULT 0'
]) {
	try { db.exec(sql) } catch {}
}
db.exec(`CREATE TABLE IF NOT EXISTS ban_reports (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	account_id INTEGER NOT NULL,
	at INTEGER NOT NULL,
	kind TEXT NOT NULL,
	name TEXT,
	data TEXT NOT NULL DEFAULT '{}'
)`)
db.exec('CREATE INDEX IF NOT EXISTS idx_ban_reports_at ON ban_reports (at)')
db.exec('CREATE TABLE IF NOT EXISTS account_events (id INTEGER PRIMARY KEY AUTOINCREMENT, account_id INTEGER NOT NULL, at INTEGER NOT NULL, event TEXT NOT NULL, detail TEXT)')
db.exec('CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT)')

// Los masivos preguntan muchas veces «cuántos mandó este número en X horas»: con este índice no recorren toda la tabla
let indexed = false
function ensureIndex() {
	if (indexed) return
	try { db.exec('CREATE INDEX IF NOT EXISTS idx_items_sentby ON campaign_items (sent_by, sent_at)'); indexed = true } catch {}
}
ensureIndex()

// Consultas preparadas la primera vez que se usan (algunas columnas las crean otros archivos al arrancar)
const st = {}
const prep = (k, sql) => (st[k] ||= db.prepare(sql))
const parse = (s, def = {}) => { try { return JSON.parse(s) ?? def } catch { return def } }
const hash = v => crypto.createHash('sha1').update(String(v)).digest('hex').slice(0, 12)
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const HOUR_FMT = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' })
const localHour = t => Number(HOUR_FMT.format(new Date(t))) % 24
const median = v => { const s = [...v].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0 }

// ---- Ajustes ----
const DEFAULT_PROT = { learn: true, waveBrake: true, riskBrake: true, waveOffAt: 0 }
let protCache = null
export function protection() {
	if (protCache) return protCache
	let v = {}
	try { v = parse(db.prepare("SELECT value FROM app_settings WHERE key = 'protection'").get()?.value) } catch {}
	protCache = { ...DEFAULT_PROT, ...v }
	return protCache
}
export function saveProtection(patch = {}) {
	const next = { ...protection() }
	for (const k of ['learn', 'waveBrake', 'riskBrake']) if (typeof patch[k] === 'boolean') next[k] = patch[k]
	if (patch.waveOffAt) next.waveOffAt = Number(patch.waveOffAt) || 0
	db.prepare("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('protection', ?)").run(JSON.stringify(next))
	protCache = next
	bust()
	return next
}
// Se olvidan los cálculos guardados (algo cambió)
function bust() { waveCache = null; lessonsCache = null; fleet = null; accCache.clear() }

// ---- Revisión de números bloqueados ----
// Un número bloqueado no se reconecta en cada reinicio (cada intento es tocar a WhatsApp desde la IP de tus
// otros números): se revisa con un solo intento a las 6 h, 18 h, 42 h, 3, 5, 7, 10 y 14 días del bloqueo.
const RECHECK = [6, 18, 42, 72, 120, 168, 240, 336].map(h => h * HOUR)
export const RECHECK_DAYS = 14
export function nextBlockedCheck(since, now = Date.now()) {
	for (const off of RECHECK) if (since + off > now + 5 * 60000) return since + off
	return null
}
/** Si el número ya estaba bloqueado antes de este arranque (aviso de bloqueo sin conexión después), desde cuándo */
export function priorBlock(accountId) {
	try {
		const lastOpen = db.prepare("SELECT MAX(at) AS t FROM account_events WHERE account_id = ? AND event = 'open'").get(accountId)?.t || 0
		return db.prepare("SELECT MIN(at) AS t FROM account_events WHERE account_id = ? AND event = 'alert' AND detail LIKE '%rechaza la conexi%' AND at > ?").get(accountId, lastOpen)?.t || null
	} catch { return null }
}

// ---- Autopsia ----
function facts(accountId, at, extra = {}) {
	ensureIndex()
	const a = prep('acc', 'SELECT * FROM accounts WHERE id = ?').get(accountId) || {}
	const d = { ...extra }
	try {
		const times = prep('times', "SELECT sent_at FROM campaign_items WHERE sent_by = ? AND status IN ('sent', 'failed') AND sent_at > ? AND sent_at <= ? ORDER BY sent_at").all(accountId, at - DAY, at).map(r => r.sent_at)
		const cnt = from => prep('cnt', "SELECT COUNT(*) AS n FROM campaign_items WHERE sent_by = ? AND status IN ('sent', 'failed') AND sent_at > ? AND sent_at <= ?").get(accountId, from, at).n
		let peak = 0
		for (let i = 0, j = 0; i < times.length; i++) { while (times[i] - times[j] > HOUR) j++; peak = Math.max(peak, i - j + 1) }
		Object.assign(d, {
			sent1h: times.filter(t => t > at - HOUR).length, sent24: times.length, sent72: cnt(at - 3 * DAY), sent7d: cnt(at - 7 * DAY), peak,
			night: times.filter(t => { const h = localHour(t); return h >= 22 || h < 7 }).length,
			minAfterSend: times.length ? Math.round((at - times[times.length - 1]) / 60000) : null
		})
		const rr = prep('rr', `SELECT COUNT(*) AS sent, SUM(CASE WHEN EXISTS (
			SELECT 1 FROM messages m WHERE m.account_id = ci.sent_by AND m.jid = ci.jid AND m.from_me = 0 AND m.ts > ci.sent_at AND m.ts <= ?
		) THEN 1 ELSE 0 END) AS replied FROM campaign_items ci WHERE ci.sent_by = ? AND ci.status = 'sent' AND ci.sent_at > ? AND ci.sent_at <= ?`).get(at, accountId, at - 3 * DAY, at)
		d.replySent = rr.sent || 0
		d.reply = rr.sent >= 5 ? Math.round(100 * (rr.replied || 0) / rr.sent) : null
		const dv = prep('dv', `SELECT COUNT(*) AS total, SUM(CASE WHEN m.status >= 3 THEN 1 ELSE 0 END) AS ok
			FROM campaign_items ci JOIN messages m ON m.account_id = ci.sent_by AND m.id = ci.message_id
			WHERE ci.sent_by = ? AND ci.status = 'sent' AND ci.sent_at > ? AND ci.sent_at <= ?`).get(accountId, at - DAY, at)
		d.delivered = dv.total >= 3 ? Math.round(100 * (dv.ok || 0) / dv.total) : null
		const top = prep('top', `SELECT c.name, c.message, COUNT(*) AS n FROM campaign_items ci JOIN campaigns c ON c.id = ci.campaign_id
			WHERE ci.sent_by = ? AND ci.status IN ('sent', 'failed') AND ci.sent_at > ? AND ci.sent_at <= ? GROUP BY ci.campaign_id ORDER BY n DESC LIMIT 1`).get(accountId, at - DAY, at)
		if (top) Object.assign(d, { campaign: top.name, link: LINK.test(top.message || ''), spin: SPIN.test(top.message || '') || VARS.test(top.message || '') })
	} catch {}
	try {
		const rej = from => prep('rej', 'SELECT COUNT(*) AS n FROM messages WHERE account_id = ? AND from_me = 1 AND status = 0 AND ts > ? AND ts <= ?').get(accountId, from, at).n
		d.rej24 = rej(at - DAY)
		d.rej72 = rej(at - 3 * DAY)
	} catch {}
	try { d.warm24 = prep('warm', 'SELECT COUNT(*) AS n FROM warmup_log WHERE account_id = ? AND ts > ? AND ts <= ?').get(accountId, at - DAY, at).n } catch {}
	// Antigüedad: desde que se vinculó; si ya se desvinculó, desde su primera conexión después del último retiro
	let since = a.linked_at && a.linked_at <= at ? a.linked_at : null
	try {
		if (!since) {
			const prevEnd = prep('pe', "SELECT MAX(at) AS t FROM account_events WHERE account_id = ? AND event = 'removed' AND at < ?").get(accountId, at - 60000)?.t || 0
			since = prep('fo', "SELECT MIN(at) AS t FROM account_events WHERE account_id = ? AND event = 'open' AND at > ? AND at <= ?").get(accountId, prevEnd, at)?.t || null
		}
		d.restrictedBefore = Boolean(prep('restr', "SELECT 1 FROM account_events WHERE account_id = ? AND event = 'restricted' AND at > ? AND at < ? LIMIT 1").get(accountId, at - 14 * DAY, at - 60000))
	} catch {}
	d.age = since ? Math.round((at - since) / DAY * 10) / 10 : null
	// Fase y madurez del calentamiento (solo si es la misma vinculación)
	if (a.linked_at && a.linked_at <= at) { d.phase = a.warmup_phase ?? null; d.score = a.warmup_score ?? null }
	const proxy = a.proxy || null
	d.proxy = proxy ? proxyLabel(proxy) : null
	d.proxyKey = proxy ? hash(proxy) : null
	try {
		d.shared = proxy
			? prep('shp', 'SELECT COUNT(*) AS n FROM accounts WHERE id != ? AND proxy = ?').get(accountId, proxy).n
			: prep('shn', "SELECT COUNT(*) AS n FROM accounts WHERE id != ? AND proxy IS NULL AND (kind IS NULL OR kind != 'cloud') AND status IN ('connected', 'reconnecting')").get(accountId).n
	} catch {}
	d.hour = localHour(at)
	return d
}

/**
 * Guarda la autopsia de un bloqueo ('blocked'), retiro del dispositivo ('removed') o restricción ('restricted').
 * Una sola por episodio (no se repite si ya hay una del mismo tipo en ±3 días). Devuelve los datos o null.
 */
export function recordBan(accountId, kind, extra = {}, at = Date.now(), silent = false) {
	try {
		if (prep('dup', 'SELECT 1 FROM ban_reports WHERE account_id = ? AND kind = ? AND at > ? AND at < ? LIMIT 1').get(accountId, kind, at - 3 * DAY, at + 3 * DAY)) return null
		const name = prep('accName', 'SELECT name FROM accounts WHERE id = ?').get(accountId)?.name || null
		const data = facts(accountId, at, extra)
		const before = banWave()
		prep('ins', 'INSERT INTO ban_reports (account_id, at, kind, name, data) VALUES (?, ?, ?, ?, ?)').run(accountId, at, kind, name, JSON.stringify(data))
		bust()
		const w = banWave()
		if (!silent && w && !before) {
			sendPush({
				title: `🌊 Ola de bloqueos: ${w.count} números en 24 h`,
				body: w.brake
					? 'WhatsApp está bloqueando tus números. Los masivos van a la mitad 24 h y el calentamiento va con precaución. Puedes quitar el freno en Calentamiento → Protección.'
					: 'WhatsApp está bloqueando tus números. Baja el ritmo de tus masivos.',
				url: '/#/warmup'
			})
		}
		return data
	} catch (e) {
		console.error('recordBan', e.message)
		return null
	}
}

/** Frase corta con lo más importante de una autopsia (para el aviso al teléfono) */
export function banSummary(d) {
	if (!d) return ''
	const parts = []
	if (d.age != null) parts.push(d.age < 1 ? 'tenía menos de un día vinculado' : `tenía ${Math.round(d.age)} día(s) vinculado`)
	if (d.sent24) parts.push(`mandó ${d.sent24} masivos en 24 h`)
	if (d.reply != null && d.reply < 15) parts.push(`le contestaba el ${d.reply}%`)
	if (d.rej72) parts.push(`tenía ${d.rej72} rechazo(s)`)
	return parts.length ? `Al caer ${parts.join(', ')}.` : ''
}

/** Hechos de una autopsia, en frases */
export function factLines(d) {
	const out = []
	const days = d.age == null ? null : d.age < 1 ? `${Math.max(1, Math.round(d.age * 24))} h` : `${Math.round(d.age)} día${Math.round(d.age) === 1 ? '' : 's'}`
	if (days) out.push(`Tenía ${days} vinculado${d.score != null ? ` · madurez ${d.score}/100` : ''}`)
	if (d.sent24 || d.sent72) out.push(`Masivos: ${d.sent24 || 0} en 24 h${d.peak > 1 ? ` (hasta ${d.peak} en una hora)` : ''} · ${d.sent72 || 0} en 3 días`)
	else out.push('No estaba mandando masivos')
	if (d.reply != null) out.push(`Le contestaba el ${d.reply}% (de ${d.replySent} en 3 días)`)
	if (d.rej72) out.push(`WhatsApp le había rechazado ${d.rej72} mensaje(s) en los 3 días previos`)
	if (d.delivered != null && d.delivered < 70) out.push(`Solo se entregaba el ${d.delivered}% de sus masivos`)
	if (d.warm24 != null) out.push(`Calentamiento: ${d.warm24} mensaje(s) en las 24 h previas`)
	out.push(d.proxy ? `Salía por el proxy ${d.proxy}${d.shared ? ` (compartido con ${d.shared})` : ''}` : `Salía por la IP del servidor${d.shared ? ` junto con ${d.shared} número(s) más` : ''}`)
	if (d.device) out.push(`Vinculado como ${d.device}`)
	if (d.minAfterSend != null && d.minAfterSend <= 60) out.push(`Cayó ${d.minAfterSend < 1 ? 'segundos' : `${d.minAfterSend} min`} después de mandar un masivo${d.campaign ? ` de «${d.campaign}»` : ''}`)
	else if (d.campaign) out.push(`Masivo que mandaba: «${d.campaign}»`)
	if (d.link) out.push('Su masivo llevaba enlace')
	if (d.spin === false) out.push('Su masivo mandaba el mismo texto a todos')
	if (d.night >= 5) out.push(`${d.night} masivos de noche (22 a 7 h)`)
	if (d.restrictedBefore) out.push('Lo habían restringido en las 2 semanas previas')
	if (d.minutesAfterLink != null && d.minutesAfterLink < 60) out.push(`Pasó ${d.minutesAfterLink} min después de vincularlo`)
	if (d.backfill) out.push('Reconstruido del historial')
	return out
}

// ---- Ola de bloqueos ----
let waveCache = null
export function banWave(now = Date.now()) {
	if (waveCache && now - waveCache.at < 30000) return waveCache.v
	let v = null
	try {
		const rows = prep('wave', "SELECT account_id, at, name FROM ban_reports WHERE kind IN ('blocked', 'removed') AND at > ? ORDER BY at").all(now - DAY)
		const ids = new Set(rows.map(r => r.account_id))
		const last = rows.length ? rows[rows.length - 1].at : 0
		const p = protection()
		if (ids.size >= 2 && !(p.waveOffAt && p.waveOffAt >= last)) {
			v = { count: ids.size, names: [...new Set(rows.map(r => r.name).filter(Boolean))], since: rows[0].at, until: last + DAY, brake: p.waveBrake }
		}
	} catch {}
	waveCache = { at: now, v }
	return v
}
export function endWave() { return saveProtection({ waveOffAt: Date.now() }) }

// ---- Lecciones y topes aprendidos ----
const BUCKETS = [[0, 3, 'Menos de 3 días'], [3, 7, '3 a 7 días'], [7, 14, '1 a 2 semanas'], [14, 30, '2 a 4 semanas'], [30, Infinity, 'Más de un mes']]
// Ritmo diario con el que cayó: lo de sus últimas 24 h, o su promedio de 3 días si era mayor
const dailyPace = d => Math.max(d.sent24 || 0, Math.round((d.sent72 || 0) / 3))
function learnCaps(rows) {
	// 60% del ritmo diario del número de esa antigüedad que cayó con menos masivos
	// (los que cayeron mandando casi nada no cuentan: ahí la causa no fue la cantidad)
	const caps = BUCKETS.map(([lo, hi]) => {
		const v = rows.filter(r => r.d.age != null && r.d.age >= lo && r.d.age < hi && dailyPace(r.d) >= 8).map(r => dailyPace(r.d))
		return v.length ? Math.max(5, Math.floor(Math.min(...v) * 0.6)) : null
	})
	// Un número más nuevo nunca manda más de lo que tumbó a uno más viejo
	for (let i = caps.length - 2; i >= 0; i--) if (caps[i + 1] != null) caps[i] = caps[i] == null ? caps[i + 1] : Math.min(caps[i], caps[i + 1])
	return caps
}
let lessonsCache = null
export function banLessons() {
	if (lessonsCache && Date.now() - lessonsCache.at < 5 * 60000) return lessonsCache.v
	let rows = []
	try { rows = prep('recent', 'SELECT * FROM ban_reports WHERE at > ? ORDER BY at DESC').all(Date.now() - 90 * DAY).map(r => ({ ...r, d: parse(r.data) })) } catch {}
	const n = rows.length
	const kinds = { blocked: 0, removed: 0, restricted: 0 }
	for (const r of rows) kinds[r.kind] = (kinds[r.kind] || 0) + 1
	const lines = []
	// «1 de 3 tenía…» / «2 de 3 tenían…»
	const of = (k, one, many) => `${k} de ${n} ${k === 1 ? one : many}`
	if (n) {
		const young = rows.filter(r => r.d.age != null && r.d.age < 7).length
		if (young && young / n >= 0.4) lines.push(`${of(young, 'tenía', 'tenían')} menos de 7 días vinculado(s): a los nuevos hay que cuidarlos más`)
		const inCamp = rows.filter(r => r.d.sent24 > 0)
		if (inCamp.length) { const v = inCamp.map(r => r.d.sent24).sort((x, y) => x - y); lines.push(`${of(inCamp.length, 'estaba', 'estaban')} mandando masivos: ${inCamp.length === 1 || median(v) === v[0] ? v[0] : `${median(v)} (el que menos, ${v[0]})`} en las 24 h previas`) }
		const fast = rows.filter(r => r.d.peak >= 12)
		if (fast.length) lines.push(`${of(fast.length, 'llegó', 'llegaron')} a ${Math.min(...fast.map(r => r.d.peak))} o más masivos en una sola hora`)
		const low = rows.filter(r => r.d.reply != null && r.d.reply < 10)
		if (low.length) lines.push(`${of(low.length, 'tenía', 'tenían')} menos de 10% de respuesta: la gente no contesta y reporta`)
		const rej = rows.filter(r => r.d.rej72 > 0)
		if (rej.length) lines.push(`${of(rej.length, 'ya tenía', 'ya tenían')} mensajes rechazados por WhatsApp en los 3 días previos`)
		const after = rows.filter(r => r.d.minAfterSend != null && r.d.minAfterSend <= 15)
		if (after.length) lines.push(`${of(after.length, 'cayó', 'cayeron')} menos de 15 min después de un masivo`)
		const noProxy = rows.filter(r => !r.d.proxy && r.d.shared >= 2)
		if (noProxy.length) lines.push(`${of(noProxy.length, 'salía', 'salían')} por la IP del servidor junto con otros números (sin proxy)`)
		const links = rows.filter(r => r.d.link)
		if (links.length) lines.push(`${of(links.length, 'mandaba', 'mandaban')} masivos con enlace`)
		const same = rows.filter(r => r.d.spin === false)
		if (same.length) lines.push(`${of(same.length, 'mandaba', 'mandaban')} el mismo texto a todos (sin {opciones|variantes} ni datos del cliente)`)
		const cold = rows.filter(r => r.d.warm24 != null && r.d.warm24 < 3 && r.d.age != null && r.d.age < 14)
		if (cold.length) lines.push(`${of(cold.length, 'casi no platicaba', 'casi no platicaban')} en el calentamiento cuando ${cold.length === 1 ? 'cayó' : 'cayeron'}`)
		const restr = rows.filter(r => r.kind !== 'restricted' && r.d.restrictedBefore)
		if (restr.length) lines.push(`${of(restr.length, 'ya había sido restringido', 'ya habían sido restringidos')} antes: una restricción es aviso de bloqueo`)
		const night = rows.filter(r => r.d.night >= 5)
		if (night.length) lines.push(`${of(night.length, 'mandaba', 'mandaban')} masivos de noche (22 a 7 h)`)
	}
	const caps = learnCaps(rows)
	const v = { total: n, kinds, lines, caps: BUCKETS.map(([lo, hi, label], i) => ({ label, lo, hi: hi === Infinity ? null : hi, cap: caps[i] })) }
	lessonsCache = { at: Date.now(), v, raw: caps }
	return v
}
/** Tope diario de masivos aprendido de tus bloqueos para un número de esta antigüedad (null = sin tope) */
export function learnedCap(ageDays) {
	if (!protection().learn) return null
	const caps = banLessons().caps
	const b = caps.find(c => ageDays >= c.lo && (c.hi == null || ageDays < c.hi))
	return b?.cap ?? null
}

// ---- Riesgo de bloqueo (0–100) ----
const accCache = new Map()
function accountCtx(id) {
	const hit = accCache.get(id)
	if (hit && Date.now() - hit.at < 60000) return hit.v
	ensureIndex()
	const now = Date.now()
	const v = { sent24: 0, sent1h: 0, past: null, restricted: null }
	try {
		v.sent24 = prep('c24', "SELECT COUNT(*) AS n FROM campaign_items WHERE sent_by = ? AND status IN ('sent', 'failed') AND sent_at > ?").get(id, now - DAY).n
		v.sent1h = prep('c1h', "SELECT COUNT(*) AS n FROM campaign_items WHERE sent_by = ? AND status IN ('sent', 'failed') AND sent_at > ?").get(id, now - HOUR).n
		v.past = prep('past', "SELECT kind, at FROM ban_reports WHERE account_id = ? AND kind != 'restricted' AND at > ? ORDER BY at DESC LIMIT 1").get(id, now - 30 * DAY) || null
		v.restricted = prep('pastR', "SELECT at FROM ban_reports WHERE account_id = ? AND kind = 'restricted' AND at > ? ORDER BY at DESC LIMIT 1").get(id, now - 14 * DAY)?.at || null
	} catch {}
	accCache.set(id, { at: now, v })
	return v
}
let fleet = null
function fleetCtx() {
	if (fleet && Date.now() - fleet.at < 60000) return fleet.v
	const now = Date.now()
	const v = { wave: banWave(now), bannedKeys: new Set(), noProxy: 0, linkIds: new Set(), sameIds: new Set() }
	try {
		for (const r of prep('bk', "SELECT data FROM ban_reports WHERE kind IN ('blocked', 'removed') AND at > ?").all(now - 30 * DAY)) { const k = parse(r.data).proxyKey; if (k) v.bannedKeys.add(k) }
		v.noProxy = prep('np', "SELECT COUNT(*) AS n FROM accounts WHERE proxy IS NULL AND (kind IS NULL OR kind != 'cloud') AND status = 'connected'").get().n
		for (const c of prep('rc', "SELECT accounts, message FROM campaigns WHERE status = 'running' AND kind = 'safe'").all()) {
			const ids = parse(c.accounts, [])
			if (!Array.isArray(ids)) continue
			if (LINK.test(c.message || '')) for (const id of ids) v.linkIds.add(Number(id))
			if (!SPIN.test(c.message || '') && !VARS.test(c.message || '')) for (const id of ids) v.sameIds.add(Number(id))
		}
	} catch {}
	fleet = { at: now, v }
	return v
}
/**
 * Riesgo de que WhatsApp bloquee a este número, con los motivos (de más a menos peso).
 * x: lo que ya calculó la salud { ageDays, r24, r72, rs, dv, restricted, ramp, warmup }
 */
export function banRisk(a, x) {
	const c = accountCtx(a.id)
	const f = fleetCtx()
	const r = []
	const add = (pts, text) => r.push({ pts, text })
	const age = x.ageDays
	if (age < 3) add(22, `Es muy nuevo (${age} día${age === 1 ? '' : 's'})`)
	else if (age < 7) add(14, `Es nuevo (${age} días)`)
	else if (age < 14) add(6, 'Tiene menos de 2 semanas')
	else if (age >= 30) add(-6, `Tiene ${age} días: ya es veterano`)
	if (x.warmup && a.warmup_score != null) {
		if (a.warmup_score < 40) add(10, `Madurez baja en el calentamiento (${a.warmup_score}/100)`)
		else if (a.warmup_score < 70) add(4, `Madurez media en el calentamiento (${a.warmup_score}/100)`)
		else add(-5, `Madurez alta (${a.warmup_score}/100)`)
	}
	const cap = learnedCap(age)
	if (cap != null && c.sent24 >= cap) add(18, `Ya mandó ${c.sent24} masivos en 24 h: lo que tumbó a tus otros números de su antigüedad (tope aprendido ${cap})`)
	else if (c.sent24 >= x.ramp * 1.5) add(16, `Mandó ${c.sent24} masivos en 24 h: mucho para ${age} día(s)`)
	else if (c.sent24 > x.ramp) add(8, `Mandó ${c.sent24} masivos en 24 h`)
	if (c.sent1h >= 12) add(10, `Mandó ${c.sent1h} masivos en la última hora`)
	if (x.rs?.sent >= 15) {
		const pct = Math.round(x.rs.rate * 100)
		if (x.rs.rate < 0.05) add(22, `Casi nadie le contesta (${pct}% de ${x.rs.sent})`)
		else if (x.rs.rate < 0.12) add(12, `Le contestan poco (${pct}% de ${x.rs.sent})`)
		else if (x.rs.rate < 0.2) add(5, `Le contesta el ${pct}%`)
		else if (x.rs.rate >= 0.35) add(-6, `Le contestan bien (${pct}%)`)
	}
	if (x.r24 > 0) add(20, `WhatsApp le rechazó ${x.r24} mensaje(s) hoy`)
	else if (x.r72 > 0) add(10, 'WhatsApp le rechazó mensajes en los últimos 3 días')
	if (x.dv?.total >= 8 && x.dv.delivered / x.dv.total < 0.5) add(14, `Muchos masivos se quedan en una palomita (${x.dv.total - x.dv.delivered} de ${x.dv.total})`)
	if (x.restricted) add(30, 'WhatsApp lo tiene restringido')
	else if (c.restricted || (a.restricted_until && a.restricted_until > Date.now() - 14 * DAY)) add(12, 'Lo restringieron hace menos de 2 semanas')
	if (c.past) add(15, c.past.kind === 'blocked' ? 'WhatsApp ya lo había bloqueado este mes' : 'WhatsApp ya lo había quitado este mes')
	if (f.wave) add(10, `Ola de bloqueos: WhatsApp bloqueó a ${f.wave.count} de tus números en 24 h`)
	if (a.proxy && f.bannedKeys.has(hash(a.proxy))) add(15, 'Sale por la misma IP que un número que WhatsApp bloqueó')
	else if (!a.proxy && f.noProxy >= 4) add(8, `Comparte la IP del servidor con ${f.noProxy - 1} números más (sin proxy)`)
	if (f.linkIds.has(a.id)) add(6, 'Su masivo lleva enlace')
	if (f.sameIds.has(a.id)) add(5, 'Su masivo manda el mismo texto a todos (sin {opciones|variantes} ni datos del cliente)')
	const score = clamp(Math.round(r.reduce((s, y) => s + y.pts, 0)), 0, 100)
	const level = score >= 75 ? 'muy_alto' : score >= 55 ? 'alto' : score >= 30 ? 'medio' : 'bajo'
	return {
		score, level,
		label: { bajo: 'Bajo', medio: 'Medio', alto: 'Alto', muy_alto: 'Muy alto' }[level],
		reasons: r.filter(y => y.pts > 0).sort((p, q) => q.pts - p.pts).map(y => y.text),
		good: r.filter(y => y.pts < 0).map(y => y.text)
	}
}

// ---- Para la pantalla ----
export function protectionStatus(manager) {
	let reports = []
	let blocked = []
	try {
		reports = prep('last', 'SELECT * FROM ban_reports ORDER BY at DESC LIMIT 15').all()
			.map(r => ({ id: r.id, at: r.at, kind: r.kind, name: r.name, accountId: r.account_id, facts: factLines(parse(r.data)) }))
		blocked = prep('bl', 'SELECT id, name, blocked_at, blocked_next, blocked_checks FROM accounts WHERE blocked_at IS NOT NULL ORDER BY blocked_at DESC').all()
			.map(a => ({ id: a.id, name: a.name, since: a.blocked_at, next: a.blocked_next, checks: a.blocked_checks || 0, checking: Boolean(manager?.sessions?.get(a.id)?.probing) }))
	} catch {}
	return { settings: protection(), wave: banWave(), lessons: banLessons(), reports, blocked, recheckDays: RECHECK_DAYS }
}

// ---- Una sola vez: autopsias de los bloqueos que ya pasaron (del historial de 60 días) ----
function backfill() {
	try {
		if (db.prepare("SELECT 1 FROM app_settings WHERE key = 'bans_backfill_v1'").get()) return
		const evs = db.prepare("SELECT account_id, at, event, detail FROM account_events WHERE event IN ('open', 'alert', 'removed', 'restricted') ORDER BY account_id, at").all()
		const state = new Map()
		for (const e of evs) {
			const s = state.get(e.account_id) || { blocked: false, start: null }
			if (e.event === 'open') s.blocked = false
			else if (e.event === 'alert' && /rechaza la conexi/.test(e.detail || '')) {
				if (!s.blocked) { recordBan(e.account_id, 'blocked', { backfill: true }, e.at, true); s.blocked = true; s.start = e.at }
			} else if (e.event === 'removed') recordBan(e.account_id, 'removed', { backfill: true }, e.at, true)
			else if (e.event === 'restricted') recordBan(e.account_id, 'restricted', { backfill: true }, e.at, true)
			state.set(e.account_id, s)
		}
		// Los que siguen bloqueados dejan de reconectarse en cada reinicio: se revisan de vez en cuando
		for (const a of db.prepare("SELECT id FROM accounts WHERE status = 'blocked' AND blocked_at IS NULL").all()) {
			const s = state.get(a.id)
			const since = s?.blocked && s.start ? s.start : Date.now()
			db.prepare('UPDATE accounts SET blocked_at = ?, blocked_next = ? WHERE id = ?').run(since, nextBlockedCheck(since), a.id)
		}
		db.prepare("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('bans_backfill_v1', ?)").run(String(Date.now()))
		bust()
	} catch (e) { console.error('bans backfill', e.message) }
}
backfill()
