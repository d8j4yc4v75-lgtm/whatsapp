import crypto from 'node:crypto'
import { db } from './db.js'
import { note } from './sessions.js'
import { zoneFor } from './smart.js'

// ---- Hoja de pagos (Google Sheets) ----
// Un script dentro de la hoja de Google manda sus filas aquí cada vez que cambia (y cada 5 minutos).
// Cada promesa sin pagar programa el mensaje al cliente desde el número donde se llegó al acuerdo
// (el chat donde el cliente escribió más recientemente); al marcarla PAGADO, o borrar la fila,
// se cancela lo que todavía no haya salido. Los envíos usan los mensajes programados de siempre:
// horario legal, número bloqueado o desvinculado = no se manda y avisa.

const DAY = 864e5
const DEFAULT_ZONE = 'America/Mexico_City'

db.exec(`
CREATE TABLE IF NOT EXISTS sheet_promises (
  key TEXT PRIMARY KEY,
  phone TEXT NOT NULL,
  pay_date TEXT NOT NULL,
  name TEXT,
  amount REAL,
  gestion TEXT,
  paid INTEGER NOT NULL DEFAULT 0,
  in_sheet INTEGER NOT NULL DEFAULT 1,
  conv_key TEXT,
  manual INTEGER NOT NULL DEFAULT 0,
  skip INTEGER NOT NULL DEFAULT 0,
  slots TEXT NOT NULL DEFAULT '{}',
  first_seen INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
`)
try { db.exec('ALTER TABLE reminders ADD COLUMN source TEXT') } catch {}

const setting = {
	get: key => db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key)?.value,
	set: (key, value) => db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(key, value)
}

// Un mensaje para un día antes (1) y otro para el día del pago (0)
export const DEFAULT_TEXTS = {
	1: 'Hola, {nombre}. Te recuerdo que mañana vence tu pago de {monto}. ¿Me confirmas que ya lo tienes contemplado? Así lo dejo registrado y tu acuerdo sigue vigente.',
	0: 'Hola, {nombre}. Te recuerdo que el día de hoy tienes pendiente realizar tu pago. Por favor, confírmame en qué horario lo estarías efectuando para registrarlo en sistema y evitar que se genere un incumplimiento.'
}
const DEFAULT_SENDS = [{ days: 1, time: '18:00', on: true }, { days: 0, time: '09:00', on: true }]

export function sheetConfig() {
	let saved = null
	try { saved = JSON.parse(setting.get('sheet_cfg') || 'null') } catch {}
	// Antes era un solo mensaje para los dos envíos: sin texto propio, cada envío usa su mensaje nuevo
	return {
		sends: DEFAULT_SENDS.map(d => {
			const s = (Array.isArray(saved?.sends) && saved.sends.find(x => x?.days === d.days)) || {}
			return { days: d.days, time: s.time || d.time, on: s.on ?? d.on, text: s.text || DEFAULT_TEXTS[d.days] }
		})
	}
}

// ---- Fechas en la hora del cliente ----
const ymdFmts = new Map()
function localDate(zone, ms = Date.now()) {
	if (!ymdFmts.has(zone)) ymdFmts.set(zone, new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }))
	return ymdFmts.get(zone).format(new Date(ms))
}
const partsFmts = new Map()
/** Instante en que en `zone` es el día `ymd` a la hora `hhmm` */
export function zonedTime(ymd, hhmm, zone) {
	const [y, m, d] = ymd.split('-').map(Number)
	const [hh, mm] = String(hhmm).split(':').map(Number)
	const want = Date.UTC(y, m - 1, d, hh, mm)
	if (!partsFmts.has(zone)) partsFmts.set(zone, new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }))
	let t = want
	for (let i = 0; i < 3; i++) {
		const p = Object.fromEntries(partsFmts.get(zone).formatToParts(new Date(t)).map(x => [x.type, x.value]))
		const shown = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute)
		if (shown === want) break
		t += want - shown
	}
	return t
}
const addDays = (ymd, n) => new Date(Date.parse(ymd + 'T12:00:00Z') + n * DAY).toISOString().slice(0, 10)
const zoneOf = phone => zoneFor('52' + phone) || DEFAULT_ZONE

// ---- Leer las celdas ----
const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim()
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const ymdOf = (y, m, d) => {
	if (y < 100) y += 2000
	const t = new Date(Date.UTC(y, m - 1, d))
	return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d && y > 2000 && y < 2100 ? t.toISOString().slice(0, 10) : null
}
export function parseDate(v) {
	if (v == null || v === '') return null
	// Número de serie de Excel / Hojas de cálculo (días desde el 30-dic-1899)
	if (typeof v === 'number') return v > 30000 && v < 80000 ? new Date(Date.UTC(1899, 11, 30) + Math.round(v) * DAY).toISOString().slice(0, 10) : null
	const s = norm(v)
	let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
	if (m) return ymdOf(+m[1], +m[2], +m[3])
	m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/)
	if (m) return ymdOf(+m[3], +m[2], +m[1]) // día/mes/año, como en México
	m = s.match(/^(?:[a-z]+,? )?(\d{1,2})(?: de)?[ /.-]*([a-z]{3,})\.?(?: de)?[ /.-]*(\d{2,4})$/)
	if (m) { const mo = MONTHS.findIndex(x => m[2].startsWith(x)); if (mo >= 0) return ymdOf(+m[3], mo + 1, +m[1]) }
	return null
}
export function parsePhone(v) {
	for (const m of String(v ?? '').matchAll(/\+?\d[\d\s().-]{8,}\d/g)) {
		const d = m[0].replace(/\D/g, '')
		if (d.length === 10) return d
		if (d.length === 12 && d.startsWith('52')) return d.slice(2)
		if (d.length === 13 && d.startsWith('521')) return d.slice(3)
	}
	return null
}
export function parseMoney(v) {
	if (typeof v === 'number') return Number.isFinite(v) ? v : null
	const s = String(v ?? '').replace(/[^\d.,-]/g, '')
	if (!/\d/.test(s)) return null
	const n = /,\d{2}$/.test(s) && !/\.\d{2}$/.test(s) ? Number(s.replace(/\./g, '').replace(',', '.')) : Number(s.replace(/,/g, ''))
	return Number.isFinite(n) ? n : null
}
export function isPaid(v) {
	if (v === true) return true
	if (v == null || v === '' || v === false) return false
	const n = parseMoney(v)
	if (n != null) return n > 0
	return /^(si|pagad[oa]|pago|ok|x|✓|✔|✅|liquidad[oa]|verdadero|true)$/.test(norm(v))
}
// Encabezados: se reconocen aunque cambien un poco (acentos, mayúsculas, «FECHA PAGO»…)
function findColumns(row) {
	const h = row.map(norm)
	const find = (...res) => { for (const re of res) { const i = h.findIndex(x => re.test(x)); if (i >= 0) return i } return -1 }
	return {
		date: find(/fecha (de )?pago/, /fecha (de )?promesa/),
		phone: find(/\btel/, /\bcel/, /whats/, /\bmovil/, /^(numero|num|no\.?)( de)?( contacto| cliente| telefono)?$/),
		name: find(/^nombre/, /\bcliente\b/, /deudor/, /titular/),
		amount: find(/monto prom/, /^monto/, /importe/, /^cantidad/),
		paid: find(/^pagado/, /^pago real/, /^abono/, /^pago$/),
		gestion: find(/fecha (de )?gestion/)
	}
}

// ---- Nombre para el mensaje ----
const ACCENTS = Object.fromEntries(['José', 'María', 'Jesús', 'Martín', 'Ramón', 'Raúl', 'Andrés', 'Rubén', 'Germán', 'Julián', 'Adrián', 'Sebastián', 'Iván', 'Óscar', 'Héctor', 'Víctor', 'Ángel', 'Ángela', 'Ángeles', 'Mónica', 'Verónica', 'Angélica', 'Inés', 'Lucía', 'Sofía', 'Darío', 'Efraín', 'Joaquín', 'Agustín', 'Fabián', 'Damián', 'Nicolás', 'Tomás', 'Elías', 'Matías', 'Benjamín', 'Simón', 'Moisés', 'Noé', 'Saúl', 'Rocío', 'Belén', 'Bárbara', 'Fátima', 'Jazmín', 'Yazmín', 'Anahí', 'Aarón', 'Josué', 'Efrén', 'Rosalía', 'Valentín', 'Álvaro', 'Hernán', 'Cristóbal', 'Nohemí', 'Zoé', 'Concepción', 'Asunción', 'Ascensión', 'Encarnación'].map(n => [norm(n), n]))
const titleCase = s => String(s || '').trim().toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/(?<=\s)(De|Del|La|Las|Los|Y)(?=\s)/g, w => w.toLowerCase())
export function firstName(full) {
	const w = String(full || '').trim().split(/\s+/)[0] || ''
	if (/^ma\.?$/i.test(w)) return 'María'
	return ACCENTS[norm(w)] || titleCase(w)
}
const money = n => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n)
const longDate = ymd => new Date(ymd + 'T12:00:00Z').toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).replace(',', '')
export function renderTemplate(tpl, p, days) {
	const vals = {
		nombre: firstName(p.name), nombre_completo: titleCase(p.name).trim(),
		monto: p.amount ? money(p.amount) : '', fecha: longDate(p.pay_date), cuando: days === 0 ? 'hoy' : 'mañana'
	}
	let t = String(tpl)
	if (!vals.monto) t = t.replace(/\s*(de|por)\s*\{monto\}/gi, '')
	if (!vals.nombre) t = t.replace(/,?\s*\{nombre(_completo)?\}/gi, '')
	return t.replace(/\{(nombre_completo|nombre|monto|fecha|cuando)\}/gi, (m, k) => vals[k.toLowerCase()] ?? m).trim()
}

// ---- ¿Desde qué chat se llegó al acuerdo? ----
// El chat donde el cliente escribió más recientemente (hasta el día de la gestión, si viene en la hoja);
// si nunca contestó, el último chat con mensajes; si no hay mensajes, el último chat que exista.
function chatJids(phone) {
	const pns = [`521${phone}@s.whatsapp.net`, `52${phone}@s.whatsapp.net`]
	const lids = db.prepare('SELECT lid FROM lid_map WHERE pn IN (?, ?)').all(...pns).map(r => r.lid)
	return [...pns, ...lids]
}
export function findChat(phone, gestion = null, accountId = null) {
	const jids = chatJids(phone)
	const ph = jids.map(() => '?').join(', ')
	const acc = accountId ? 'AND m.account_id = ?' : ''
	const args = accountId ? [accountId] : []
	const pick = (extra, until) => db.prepare(`
		SELECT m.account_id, m.jid, MAX(m.ts) AS t FROM messages m JOIN accounts a ON a.id = m.account_id
		WHERE m.jid IN (${ph}) AND m.ts <= ? ${extra} ${acc}
		GROUP BY m.account_id, m.jid ORDER BY t DESC LIMIT 1`).get(...jids, until, ...args)
	const cutoff = gestion ? zonedTime(addDays(gestion, 1), '00:00', zoneOf(phone)) : Date.now() + DAY
	const r = pick('AND m.from_me = 0', cutoff) || pick('', cutoff)
		|| (gestion ? pick('AND m.from_me = 0', Date.now() + DAY) || pick('', Date.now() + DAY) : null)
		|| db.prepare(`SELECT c.account_id, c.jid FROM chats c JOIN accounts a ON a.id = c.account_id WHERE c.jid IN (${ph}) ${accountId ? 'AND c.account_id = ?' : ''} ORDER BY c.last_ts DESC LIMIT 1`).get(...jids, ...args)
	return r ? `${r.account_id}:${r.jid}` : null
}
const accountOfKey = key => Number(String(key || '').split(':')[0]) || null
const accountExists = id => Boolean(id && db.prepare('SELECT 1 FROM accounts WHERE id = ?').get(id))

// ---- Programar o quitar los mensajes de una promesa ----
const getRem = db.prepare('SELECT id, conv_key, at, text, done FROM reminders WHERE id = ?')
const delRem = db.prepare('DELETE FROM reminders WHERE id = ? AND done = 0')
const updRem = db.prepare('UPDATE reminders SET at = ?, text = ?, conv_key = ? WHERE id = ? AND done = 0')
const insRem = db.prepare("INSERT INTO reminders (conv_key, at, text, created_at, kind, source) VALUES (?, ?, ?, ?, 'send', 'sheet')")
const savePromise = db.prepare('UPDATE sheet_promises SET conv_key = ?, slots = ? WHERE key = ?')

function reconcile(p, cfg, now, touched) {
	const slots = JSON.parse(p.slots || '{}')
	const zone = zoneOf(p.phone)
	const active = p.in_sheet && !p.paid && !p.skip && p.pay_date >= localDate(zone, now)
	let convKey = p.conv_key
	if (convKey && !accountExists(accountOfKey(convKey))) convKey = null
	if (active && !convKey) convKey = findChat(p.phone, p.gestion)
	const desired = new Map()
	if (active && convKey) {
		for (const s of cfg.sends) {
			if (!s.on) continue
			desired.set('d' + s.days, { at: zonedTime(addDays(p.pay_date, -s.days), s.time, zone), text: renderTemplate(s.text, p, s.days) })
		}
	}
	for (const [slot, id] of Object.entries(slots)) {
		if (!id) continue // lo quitaste a mano desde el chat: no se vuelve a poner
		const r = getRem.get(id)
		if (!r) { slots[slot] = 0; continue }
		if (r.done) continue // ya salió (o no se pudo): se queda en el historial del chat
		const want = desired.get(slot)
		if (!want) { delRem.run(id); delete slots[slot]; touched.add(r.conv_key); continue }
		// Ya le toca (o cambiaste la hora a una que ya pasó): se deja como está y sale en el siguiente ciclo
		if (want.at <= now) continue
		if (r.at !== want.at || r.text !== want.text || r.conv_key !== convKey) {
			updRem.run(want.at, want.text, convKey, id)
			touched.add(r.conv_key); touched.add(convKey)
		}
	}
	for (const [slot, want] of desired) {
		if (slot in slots || want.at <= now + 60e3) continue // ya existe, ya salió, lo quitaste, o esa hora ya pasó
		slots[slot] = Number(insRem.run(convKey, want.at, want.text, now).lastInsertRowid)
		touched.add(convKey)
	}
	const s = JSON.stringify(slots)
	if (s !== p.slots || convKey !== p.conv_key) savePromise.run(convKey, s, p.key)
}

function refreshConvs(manager, touched) {
	for (const key of touched) {
		if (!key) continue
		const i = key.indexOf(':')
		const conv = manager.conversation(Number(key.slice(0, i)), key.slice(i + 1))
		if (conv) manager.emit('event', { type: 'conversation.update', data: conv })
	}
	manager.emit('event', { type: 'sheet.update', data: {} })
}

export function replanAll(manager, only = null) {
	const cfg = sheetConfig(), now = Date.now(), touched = new Set()
	const rows = only ? db.prepare('SELECT * FROM sheet_promises WHERE key = ?').all(only) : db.prepare('SELECT * FROM sheet_promises').all()
	db.transaction(() => { for (const p of rows) reconcile(p, cfg, now, touched) })()
	refreshConvs(manager, touched)
}

// ---- Lo que manda el script de la hoja ----
export function syncSheet(manager, body) {
	const now = Date.now()
	const sheets = Array.isArray(body?.hojas) ? body.hojas.slice(0, 60) : []
	const rows = [], problems = [], names = []
	let found = false, noPhone = false
	for (const sh of sheets) {
		const filas = Array.isArray(sh?.filas) ? sh.filas : []
		let hi = -1, cols = null
		// El encabezado puede estar abajo de un resumen (metas, avance…)
		for (let i = 0; i < Math.min(60, filas.length); i++) {
			const c = findColumns(Array.isArray(filas[i]) ? filas[i] : [])
			if (c.date >= 0) { hi = i; cols = c; break }
		}
		if (hi < 0) continue
		found = true
		if (cols.phone < 0) { noPhone = true; continue }
		names.push(String(sh.nombre || 'Hoja').slice(0, 60))
		for (let i = hi + 1; i < Math.min(filas.length, hi + 1 + 20000); i++) {
			const r = Array.isArray(filas[i]) ? filas[i] : []
			const cell = c => (c >= 0 ? r[c] : null)
			const name = String(cell(cols.name) ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
			const rawPhone = cell(cols.phone), rawDate = cell(cols.date)
			if (!name && (rawPhone == null || rawPhone === '') && (rawDate == null || rawDate === '')) continue
			const phone = parsePhone(rawPhone), date = parseDate(rawDate)
			const paid = isPaid(cell(cols.paid))
			if (!phone || !date) {
				// Solo importa si es una promesa que sigue pendiente
				const upcoming = date ? date >= localDate(DEFAULT_ZONE, now) : rawDate != null && rawDate !== ''
				if (!paid && upcoming && problems.length < 100) problems.push({ where: `${String(sh.nombre || 'Hoja').slice(0, 40)}, fila ${i + 1}`, name, why: !date ? 'la fecha de pago no se entiende' : rawPhone == null || rawPhone === '' ? 'no tiene teléfono' : 'el teléfono no es de 10 dígitos' })
				continue
			}
			rows.push({ phone, date, name, paid, amount: parseMoney(cell(cols.amount)), gestion: parseDate(cell(cols.gestion)) })
		}
	}
	const error = !found ? 'No encontré la columna FECHA DE PAGO en la primera hoja' : noPhone && !names.length ? 'Falta la columna CELULAR (o TELÉFONO) en tu hoja' : null

	// Una promesa por cliente y fecha (si hay dos filas iguales se suman los montos pendientes)
	const byKey = new Map()
	for (const r of rows) {
		const key = `${r.phone}|${r.date}`
		const p = byKey.get(key) || { key, phone: r.phone, pay_date: r.date, name: '', anyName: '', pending: 0, unpaid: 0, total: 0, gestion: null }
		// El saludo va para quien tiene el pago pendiente
		if (!p.name && r.name && !r.paid) p.name = r.name
		if (!p.anyName && r.name) p.anyName = r.name
		if (r.amount) p.total += r.amount
		if (!r.paid) { p.unpaid++; if (r.amount) p.pending += r.amount }
		if (r.gestion && (!p.gestion || r.gestion > p.gestion)) p.gestion = r.gestion
		byKey.set(key, p)
	}
	const cfg = sheetConfig(), touched = new Set()
	if (!error) {
		db.transaction(() => {
			const get = db.prepare('SELECT * FROM sheet_promises WHERE key = ?')
			const ins = db.prepare('INSERT INTO sheet_promises (key, phone, pay_date, name, amount, gestion, paid, in_sheet, first_seen, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)')
			const upd = db.prepare('UPDATE sheet_promises SET name = ?, amount = ?, gestion = ?, paid = ?, in_sheet = 1, updated_at = ? WHERE key = ?')
			for (const p of byKey.values()) {
				const paid = p.unpaid === 0 ? 1 : 0
				const amount = (paid ? p.total : p.pending) || null
				p.name ||= p.anyName
				if (get.get(p.key)) upd.run(p.name, amount, p.gestion, paid, now, p.key)
				else ins.run(p.key, p.phone, p.pay_date, p.name, amount, p.gestion, paid, now, now)
			}
			// Las que borraste de la hoja (o les cambiaste el teléfono o la fecha) se cancelan
			const gone = db.prepare('UPDATE sheet_promises SET in_sheet = 0, updated_at = ? WHERE key = ?')
			for (const { key } of db.prepare('SELECT key FROM sheet_promises WHERE in_sheet = 1').all()) if (!byKey.has(key)) gone.run(now, key)
			for (const p of db.prepare('SELECT * FROM sheet_promises').all()) reconcile(p, cfg, now, touched)
			// Lo viejo ya no sirve: promesas de hace más de 60 días
			db.prepare('DELETE FROM sheet_promises WHERE pay_date < ?').run(addDays(localDate(DEFAULT_ZONE, now), -60))
		})()
	}
	const last = { at: now, sheets: names, rows: rows.length, promises: byKey.size, problems, error }
	setting.set('sheet_last', JSON.stringify(last))
	refreshConvs(manager, touched)
	return { ok: !error, error, promesas: byKey.size, problemas: problems.length }
}

// ---- Lo que ve la app ----
function promiseView(p, manager, now) {
	const zone = zoneOf(p.phone)
	const today = localDate(zone, now)
	const slots = JSON.parse(p.slots || '{}')
	const sends = []
	for (const [slot, id] of Object.entries(slots)) {
		if (!id) { sends.push({ slot, removed: true }); continue }
		const r = db.prepare('SELECT at, done, result FROM reminders WHERE id = ?').get(id)
		if (r) sends.push({ slot, at: r.at, done: r.done, result: r.result || null })
	}
	sends.sort((a, b) => (a.at || 0) - (b.at || 0))
	const accountId = accountOfKey(p.conv_key)
	const status = !p.in_sheet ? 'gone' : p.paid ? 'paid' : p.skip ? 'skip' : p.pay_date < today ? 'past' : !p.conv_key ? 'nochat' : sends.some(s => s.at && !s.done) ? 'scheduled' : 'idle'
	return {
		key: p.key, name: p.name || '', phone: p.phone, date: p.pay_date, amount: p.amount, status, zone,
		convKey: p.conv_key, accountId, accountStatus: accountId ? manager.sessions.get(accountId)?.status || null : null,
		manual: Boolean(p.manual), sends
	}
}

const sha = s => crypto.createHash('sha256').update(String(s)).digest()
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

export function setupSheet({ app, route, manager }) {
	// El script de la hoja entra con su llave (no con la contraseña de la app)
	app.post('/hoja/sync', (req, res) => {
		const key = setting.get('sheet_key')
		const got = req.get('x-hoja-llave') || ''
		if (!key || !got || !crypto.timingSafeEqual(sha(key), sha(got))) return res.status(401).json({ error: 'Llave incorrecta: copia otra vez el código desde la app (Ajustes › Hoja de pagos)' })
		try { res.json(syncSheet(manager, req.body)) } catch (e) {
			note(null, 'sheet-error', e.message)
			res.status(500).json({ error: 'No se pudo leer la hoja' })
		}
	})

	app.get('/api/sheet', route(req => {
		const key = setting.get('sheet_key') || null
		const last = JSON.parse(setting.get('sheet_last') || 'null')
		if (req.query.summary) {
			const n = db.prepare("SELECT COUNT(*) AS n FROM sheet_promises WHERE in_sheet = 1 AND paid = 0 AND skip = 0 AND pay_date >= ?").get(localDate(DEFAULT_ZONE)).n
			return { connected: Boolean(key), lastAt: last?.at || null, error: last?.error || null, upcoming: n }
		}
		const now = Date.now()
		const list = db.prepare('SELECT * FROM sheet_promises WHERE pay_date >= ? ORDER BY pay_date, name LIMIT 800').all(addDays(localDate(DEFAULT_ZONE, now), -3))
		return { key, last, cfg: sheetConfig(), defaults: DEFAULT_TEXTS, promises: list.map(p => promiseView(p, manager, now)) }
	}))

	app.post('/api/sheet/key', route(() => {
		const key = crypto.randomBytes(24).toString('base64url')
		setting.set('sheet_key', key)
		return { key }
	}))

	app.put('/api/sheet/config', route(req => {
		const cur = sheetConfig()
		const sends = cur.sends.map(s => {
			const n = (req.body.sends || []).find(x => Number(x?.days) === s.days)
			if (!n) return s
			const time = String(n.time || s.time)
			if (!TIME_RE.test(time) || time < '07:00' || time > '21:45') throw new Error('La hora debe ser entre 7:00 y 21:45 (por ley solo de 7:00 a 22:00, hora del cliente)')
			const text = n.text == null ? s.text : String(n.text).trim()
			const which = s.days ? 'de un día antes' : 'del día del pago'
			if (!text) throw new Error(`Escribe el mensaje ${which}`)
			if (text.length > 1000) throw new Error(`El mensaje ${which} es muy largo`)
			return { days: s.days, time, on: n.on !== false, text }
		})
		setting.set('sheet_cfg', JSON.stringify({ sends }))
		replanAll(manager)
		return sheetConfig()
	}))

	const promiseParam = req => {
		const p = db.prepare('SELECT * FROM sheet_promises WHERE key = ?').get(String(req.params.key))
		if (!p) throw Object.assign(new Error('Esa promesa ya no está'), { status: 404 })
		return p
	}
	// Elegir a mano desde qué número se le manda
	app.post('/api/sheet/promises/:key/account', route(req => {
		const p = promiseParam(req)
		const accountId = Number(req.body.accountId)
		if (!accountExists(accountId)) throw new Error('Ese número ya no está en la app')
		const own = findChat(p.phone, p.gestion, accountId)
		const other = own ? null : findChat(p.phone, p.gestion)
		const jid = own ? own.slice(own.indexOf(':') + 1) : other ? other.slice(other.indexOf(':') + 1) : `521${p.phone}@s.whatsapp.net`
		db.prepare('UPDATE sheet_promises SET conv_key = ?, manual = 1, skip = 0 WHERE key = ?').run(`${accountId}:${jid}`, p.key)
		replanAll(manager, p.key)
		return { ok: true }
	}))
	// No mandarle a este cliente (o volver a programarle, incluso lo que quitaste desde el chat)
	app.post('/api/sheet/promises/:key/skip', route(req => {
		const p = promiseParam(req)
		const skip = req.body.skip !== false
		let slots = JSON.parse(p.slots || '{}')
		if (!skip) slots = Object.fromEntries(Object.entries(slots).filter(([, id]) => id))
		db.prepare('UPDATE sheet_promises SET skip = ?, slots = ? WHERE key = ?').run(skip ? 1 : 0, JSON.stringify(slots), p.key)
		replanAll(manager, p.key)
		return { ok: true }
	}))
}
