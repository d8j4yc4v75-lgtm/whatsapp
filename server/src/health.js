import { db } from './db.js'
import { banRisk, banWave, learnedCap, protection } from './bans.js'

// «Salud» de cada número de WhatsApp normal: rechazos recientes y antigüedad de la vinculación.
// Sirve para el semáforo y para subir poco a poco el límite diario de los envíos en modo seguro.
for (const sql of [
	'ALTER TABLE accounts ADD COLUMN linked_at INTEGER',
	'ALTER TABLE accounts ADD COLUMN rest_until INTEGER',
	'ALTER TABLE accounts ADD COLUMN rest_ended_at INTEGER',
	// Mensajes al día que tú permites aunque el número esté descansando (0 = ninguno)
	'ALTER TABLE accounts ADD COLUMN rest_allow INTEGER NOT NULL DEFAULT 0',
	// Envíos al día que tú fijas a mano para este número (0 = automático)
	'ALTER TABLE accounts ADD COLUMN daily_manual INTEGER NOT NULL DEFAULT 0',
	// Restricción de WhatsApp (no puede iniciar chats nuevos) y hasta cuándo, según WhatsApp mismo
	'ALTER TABLE accounts ADD COLUMN restricted_until INTEGER',
	'ALTER TABLE accounts ADD COLUMN restriction_type TEXT',
	// Fase (0–4) y madurez (0–100) que calcula el calentamiento
	'ALTER TABLE accounts ADD COLUMN warmup_phase INTEGER',
	'ALTER TABLE accounts ADD COLUMN warmup_score INTEGER'
]) {
	try { db.exec(sql) } catch {}
}

const DAY = 864e5

// El día de los envíos va de medianoche a medianoche (hora de México): lo de ayer en la tarde ya no cuenta para hoy
const CLOCK = new Intl.DateTimeFormat('en-US', { timeZone: process.env.TZ_CAMPAIGNS || 'America/Mexico_City', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' })
/** La medianoche con la que empezó el día de «t» */
export function dayStart(t = Date.now()) {
	const p = Object.fromEntries(CLOCK.formatToParts(t).map(x => [x.type, Number(x.value)]))
	return t - t % 1000 - ((p.hour * 60 + p.minute) * 60 + p.second) * 1000
}
/** La siguiente medianoche */
export const nextDay = (t = Date.now()) => dayStart(dayStart(t) + 1.5 * DAY)

let todayStmt = null
/** Envíos masivos de un número que hoy sí salieron (los que fallaron antes de salir no cuentan) */
export function sentToday(accountId) {
	todayStmt ||= db.prepare("SELECT COUNT(*) AS n FROM campaign_items WHERE sent_by = ? AND sent_at >= ? AND (status = 'sent' OR (status = 'failed' AND message_id IS NOT NULL))")
	return todayStmt.get(accountId, dayStart()).n
}

/** De 0 a 1, distinto para cada número y cada día: así no todos mandan siempre la misma cantidad */
function dayLuck(accountId) {
	return (Math.imul(accountId * 8191 + Math.floor(dayStart() / DAY), 2654435761) >>> 0) / 2 ** 32
}

const q = {
	account: db.prepare('SELECT * FROM accounts WHERE id = ?'),
	rejections: db.prepare('SELECT COUNT(*) AS n FROM messages WHERE account_id = ? AND from_me = 1 AND status = 0 AND ts > ?')
}

const REST_DAYS = Number(process.env.REST_DAYS || 5)

// ¿El calentamiento está activo y conectado con los masivos? (se revisa cada minuto)
let wuCache = { at: 0, on: false }
function warmupLinked() {
	if (Date.now() - wuCache.at < 60000) return wuCache.on
	let on = false
	try {
		const s = JSON.parse(db.prepare("SELECT value FROM app_settings WHERE key = 'warmup'").get()?.value || '{}')
		on = Boolean(s.enabled) && s.campaignLink !== false
	} catch {}
	wuCache = { at: Date.now(), on }
	return on
}
// Cuánto puede mandar en masivos según su fase del calentamiento: los maduros más, los nuevos menos
const PHASE_FACTOR = [0.5, 0.5, 0.7, 1, 1.5]

/** Pone a descansar un número: los envíos masivos no lo usan hasta la fecha indicada */
export function setRest(accountId, days) {
	if (days > 0) {
		db.prepare('UPDATE accounts SET rest_until = ? WHERE id = ?').run(Date.now() + days * DAY, accountId)
	} else {
		db.prepare('UPDATE accounts SET rest_until = NULL, rest_ended_at = ? WHERE id = ?').run(Date.now(), accountId)
	}
}

/** Si WhatsApp le rechazó 2 o más mensajes en 24 h, el número descansa solo */
export function maybeRest(accountId) {
	const a = q.account.get(accountId)
	if (!a || (a.rest_until && a.rest_until > Date.now())) return false
	if (q.rejections.get(accountId, Date.now() - DAY).n < 2) return false
	setRest(accountId, REST_DAYS)
	return true
}

export function markLinked(accountId) {
	db.prepare('UPDATE accounts SET linked_at = COALESCE(linked_at, ?) WHERE id = ?').run(Date.now(), accountId)
}

export function markUnlinked(accountId) {
	db.prepare('UPDATE accounts SET linked_at = NULL WHERE id = ?').run(accountId)
}

/** Límite diario sugerido según los días desde que se vinculó el número */
function rampLimit(ageDays) {
	if (ageDays < 3) return 10
	if (ageDays < 5) return 15
	if (ageDays < 7) return 20
	return 30
}
// Número nuevo que ya terminó su arranque exprés: puede empezar masivos el mismo día, pocos, y sube a diario.
// (la madurez se puede apurar platicando; la antigüedad no, y WhatsApp también se fija en ella)
const READY_RAMP = [15, 20, 25, 30, 35, 40, 45]

const rrCache = new Map()
/** De las personas a las que este número les escribió en envíos masivos (3 días), cuántas contestaron */
export function replyStats(accountId) {
	const hit = rrCache.get(accountId)
	if (hit && Date.now() - hit.at < 120000) return hit.v
	let v = { sent: 0, rate: 1 }
	try {
		const r = db.prepare(`
			SELECT COUNT(*) AS sent, SUM(CASE WHEN EXISTS (
				SELECT 1 FROM messages m WHERE m.account_id = ci.sent_by AND m.jid = ci.jid AND m.from_me = 0 AND m.ts > ci.sent_at
			) THEN 1 ELSE 0 END) AS replied
			FROM campaign_items ci WHERE ci.sent_by = ? AND ci.status = 'sent' AND ci.sent_at > ?`).get(accountId, Date.now() - 3 * DAY)
		v = { sent: r.sent || 0, rate: r.sent ? (r.replied || 0) / r.sent : 1 }
	} catch {}
	rrCache.set(accountId, { at: Date.now(), v })
	return v
}

// Entregas de sus mensajes masivos (últimas 3 h, enviados hace más de 20 min para darles tiempo de llegar)
const dlvCache = new Map()
export function deliveryStats(accountId) {
	const hit = dlvCache.get(accountId)
	if (hit && Date.now() - hit.at < 120000) return hit.v
	let v = { total: 0, delivered: 0 }
	try {
		const now = Date.now()
		v = db.prepare(`
			SELECT COUNT(*) AS total, SUM(CASE WHEN m.status >= 3 THEN 1 ELSE 0 END) AS delivered
			FROM campaign_items ci JOIN messages m ON m.account_id = ci.sent_by AND m.id = ci.message_id
			WHERE ci.sent_by = ? AND ci.status = 'sent' AND ci.sent_at BETWEEN ? AND ?`).get(accountId, now - 3 * 3600e3, now - 20 * 60e3)
		v = { total: v.total || 0, delivered: v.delivered || 0 }
	} catch {}
	dlvCache.set(accountId, { at: Date.now(), v })
	return v
}
// Entregas de los demás números en la misma ventana (para comparar)
function othersDelivery(accountId) {
	const ids = db.prepare("SELECT id FROM accounts WHERE id != ? AND (kind IS NULL OR kind != 'cloud')").all(accountId).map(r => r.id)
	return ids.map(deliveryStats).reduce((s, x) => ({ total: s.total + x.total, delivered: s.delivered + x.delivered }), { total: 0, delivered: 0 })
}

export function accountHealth(accountId, status) {
	const a = q.account.get(accountId)
	if (!a || a.kind === 'cloud') return null
	const now = Date.now()
	const r24 = q.rejections.get(accountId, now - DAY).n
	const r72 = q.rejections.get(accountId, now - 3 * DAY).n
	// Al terminar un descanso, el límite vuelve a subir desde abajo
	if (a.rest_until && a.rest_until <= now) {
		db.prepare('UPDATE accounts SET rest_until = NULL, rest_ended_at = ? WHERE id = ?').run(a.rest_until, accountId)
		a.rest_ended_at = a.rest_until
		a.rest_until = null
	}
	// Al terminar una restricción de WhatsApp, el número vuelve a subir desde abajo (como si tuviera 3 días):
	// límite de masivos más bajo y el calentamiento lo vuelve a madurar, para que no lo restrinjan otra vez
	if (a.restricted_until && a.restricted_until <= now && Math.max(a.linked_at || 0, a.rest_ended_at || 0) < a.restricted_until - 3 * DAY) {
		const restart = a.restricted_until - 3 * DAY
		db.prepare('UPDATE accounts SET rest_ended_at = ? WHERE id = ?').run(restart, accountId)
		a.rest_ended_at = restart
	}
	const since = Math.max(a.linked_at || 0, a.rest_ended_at || 0)
	// Días de calendario: así el tope sube a medianoche y no a media tarde, a la hora en que se vinculó
	const ageDays = since ? Math.max(0, Math.round((dayStart(now) - dayStart(since)) / DAY)) : 0
	const st = status || a.status
	const resting = a.rest_until && a.rest_until > now
	const restricted = a.restricted_until && a.restricted_until > now
	let level
	let reason
	// (si sus días cuentan desde un descanso, sube con la escalera de siempre)
	const ready = a.warmup_phase === 4 && ageDays < READY_RAMP.length && !(a.rest_ended_at > (a.linked_at || 0)) && warmupLinked()
	const ramp = ready ? READY_RAMP[ageDays] : rampLimit(ageDays)
	const luck = dayLuck(accountId)
	let suggestedDaily = Math.round(ramp * (0.85 + luck * 0.3))
	if (st !== 'connected') {
		level = 'red'
		reason = 'Desconectado'
		suggestedDaily = 0
	} else if (restricted) {
		level = 'red'
		const until = new Date(a.restricted_until).toLocaleString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/Mexico_City' })
		reason = `WhatsApp lo restringió hasta ${until}: no puede iniciar chats nuevos${a.restriction_type === 'WEB_COMPANION_ONLY' ? ' desde dispositivos vinculados' : ''}. Los masivos no lo usan hasta entonces.`
		suggestedDaily = 0
	} else if (resting) {
		level = 'red'
		const until = new Date(a.rest_until).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'America/Mexico_City' })
		// Si tú le permitiste unos cuantos al día mientras descansa, ese es su tope
		reason = a.rest_allow > 0 ? `Descansando hasta el ${until}. Le permitiste ${a.rest_allow} envíos masivos al día.` : `Descansando hasta el ${until}. Los envíos masivos no lo usan.`
		suggestedDaily = a.rest_allow > 0 ? a.rest_allow : 0
	} else if (r24 >= 2) {
		level = 'red'
		reason = `WhatsApp rechazó ${r24} mensajes en las últimas 24 h. Déjalo descansar unos días.`
		suggestedDaily = 0
	} else if (r72 >= 1) {
		level = 'yellow'
		reason = 'Tuvo rechazos en los últimos 3 días. Envía poco.'
		suggestedDaily = Math.max(5, Math.floor(suggestedDaily / 2))
	} else if (ready) {
		level = 'green'
		reason = `Terminó de calentar. Por ser nuevo empieza con ${suggestedDaily} envíos al día y sube diario.`
	} else if (ageDays < 3) {
		level = 'yellow'
		reason = `Vinculado ${ageDays === 0 ? 'hoy' : ageDays === 1 ? 'ayer' : `hace ${ageDays} días`}: se está calentando.`
	} else {
		level = 'green'
		reason = 'Sin rechazos recientes.'
	}
	// Alerta temprana: sus mensajes se quedan en una palomita (no se entregan) mientras los de los demás
	// números sí llegan → WhatsApp probablemente lo está frenando. Se pausa en masivos hasta que se normalice.
	const dv = deliveryStats(accountId)
	if (level !== 'red' && dv.total >= 8 && dv.delivered / dv.total < 0.3) {
		const o = othersDelivery(accountId)
		const othersOk = o.total >= 8 ? o.delivered / o.total >= 0.6 : dv.delivered / dv.total < 0.15
		if (othersOk) {
			level = 'red'
			reason = `Sus mensajes no se están entregando (${dv.total - dv.delivered} de ${dv.total} con una palomita) y los de tus otros números sí. WhatsApp podría estar frenándolo: no se usa en masivos por unas horas.`
			suggestedDaily = 0
		}
	}
	// Si casi nadie le contesta, WhatsApp lo ve como spam (y la gente lo reporta): bajar el ritmo
	const rs = replyStats(accountId)
	if (level !== 'red' && rs.sent >= 30 && rs.rate < 0.05) {
		level = 'yellow'
		reason = `Casi nadie le contesta (${Math.round(rs.rate * 100)}% de ${rs.sent}). Baja el ritmo para que no lo reporten.`
		suggestedDaily = Math.max(5, Math.floor(suggestedDaily / 2))
	}
	let warmup = null
	if (a.warmup_phase != null && warmupLinked()) {
		const factor = ready ? 1 : PHASE_FACTOR[a.warmup_phase] ?? 1
		if (suggestedDaily > 0 && level !== 'red') suggestedDaily = Math.max(Math.min(suggestedDaily, 3), Math.round(suggestedDaily * factor))
		warmup = { phase: a.warmup_phase, score: a.warmup_score ?? null, factor }
	}
	// Riesgo de bloqueo (0–100) con sus motivos
	let risk = null
	if (st === 'connected') {
		try { risk = banRisk(a, { ageDays, r24, r72, rs, dv, restricted, ramp, warmup: warmupLinked() }) } catch {}
	}
	// Frenos automáticos de masivos: lo aprendido de tus bloqueos, riesgo alto y ola de bloqueos
	const brakes = []
	if (!(a.daily_manual > 0) && suggestedDaily > 0 && level !== 'red') {
		try {
			const p = protection()
			const cap = learnedCap(ageDays)
			if (cap != null && cap < suggestedDaily) { suggestedDaily = cap; brakes.push(`Tope aprendido de tus bloqueos: ${cap}`) }
			if (p.riskBrake && risk?.score >= 75) { suggestedDaily = Math.max(2, Math.round(suggestedDaily * 0.35)); brakes.push('Riesgo muy alto: ×0.35') }
			else if (p.riskBrake && risk?.score >= 55) { suggestedDaily = Math.max(3, Math.round(suggestedDaily * 0.6)); brakes.push('Riesgo alto: ×0.6') }
			if (banWave()?.brake) { suggestedDaily = Math.max(2, Math.round(suggestedDaily * 0.5)); brakes.push('Ola de bloqueos: ×0.5') }
		} catch {}
	}
	// Tope a mano: manda sobre el automático (antigüedad, calentamiento, frenos y tope del envío). No aplica si está
	// desconectado, restringido, descansando o con rechazos: ahí manda la salud.
	const manual = a.daily_manual > 0 && level !== 'red' ? a.daily_manual : 0
	if (manual) suggestedDaily = manual
	return { level, reason, readyNew: ready && level === 'green', rejections24h: r24, rejections72h: r72, ageDays, suggestedDaily, dayFactor: 0.85 + luck * 0.15, manual, warmup, risk, brakes, restUntil: resting ? a.rest_until : null, restrictedUntil: restricted ? a.restricted_until : null, replyRate: rs.sent ? Math.round(rs.rate * 100) : null, sent3d: rs.sent }
}
