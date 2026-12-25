import crypto from 'node:crypto'
import { db } from './db.js'
import { note } from './sessions.js'
import { zoneFor, goodLocalTime, promiseOutcome, dropChatReminders } from './smart.js'
import { chatTitle, sendPush } from './push.js'
import { dudaDe, mismaPersona, confirmaCelular, palabras } from './quien.js'

// ---- Hoja de pagos (Google Sheets) ----
// Un script dentro de la hoja de Google manda sus filas aquí cada vez que cambia (y cada 5 minutos).
// Cada promesa sin pagar programa el mensaje al cliente desde el número donde se llegó al acuerdo
// (el chat donde el cliente escribió más recientemente); al marcarla PAGADO, o borrar la fila,
// se cancela lo que todavía no haya salido. Los envíos usan los mensajes programados de siempre:
// horario legal, número bloqueado o desvinculado = no se manda y avisa.
// Si hay duda de que el celular sea de esa persona (quien.js), tampoco se manda hasta que lo corrijas o lo confirmes.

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
// paid/broken = cómo está la promesa en la app; sheet_state = cómo la vimos la última vez en la hoja.
// Si la hoja cambia, manda la hoja; si se marcó en la app, se queda así hasta que la hoja cambie.
try { db.exec('ALTER TABLE sheet_promises ADD COLUMN broken INTEGER NOT NULL DEFAULT 0') } catch {}
try { db.exec('ALTER TABLE sheet_promises ADD COLUMN sheet_state TEXT') } catch {}
try { db.exec('ALTER TABLE sheet_promises ADD COLUMN rows TEXT') } catch {}
// Cuánto pagó (lo que marcaste en la app o lo que dice PAGADO) y lo último que se vio en la hoja
try { db.exec('ALTER TABLE sheet_promises ADD COLUMN paid_amount REAL') } catch {}
try { db.exec('ALTER TABLE sheet_promises ADD COLUMN sheet_paid REAL') } catch {}
// Por qué ese celular parece de otra persona, desde cuándo y cuándo se avisó
try { db.exec('ALTER TABLE sheet_promises ADD COLUMN duda TEXT') } catch {}
try { db.exec('ALTER TABLE sheet_promises ADD COLUMN duda_at INTEGER') } catch {}
try { db.exec('ALTER TABLE sheet_promises ADD COLUMN duda_told INTEGER') } catch {}
// 1 = ese recordatorio no salió por la duda del celular (sale el mismo día si lo confirmas o lo corriges)
try { db.exec('ALTER TABLE reminders ADD COLUMN hold INTEGER') } catch {}
// Lo que marcaste en la app y el código de la hoja todavía no anota
db.exec(`CREATE TABLE IF NOT EXISTS sheet_edits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL,
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  applied_at INTEGER,
  result TEXT
)`)
try { db.exec('ALTER TABLE sheet_edits ADD COLUMN amount REAL') } catch {}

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
// BROKEN / INCUMPLIDA: cualquier cosa escrita cuenta (un monto, «A», «X»…), menos 0 o «no»
export function isBroken(v) {
	if (v === true) return true
	if (v == null || v === '' || v === false) return false
	const n = parseMoney(v)
	if (n != null) return n > 0
	return !/^(no|falso|false|-|n\/a|na)$/.test(norm(v))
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
		broken: find(/^broken/, /incumpli/, /^no pago/, /^rot[ao]/),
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
	const active = p.in_sheet && !p.paid && !p.broken && !p.skip && p.pay_date >= localDate(zone, now)
	let convKey = p.conv_key
	// El chat tiene que ser de ese mismo celular
	if (convKey && (!accountExists(accountOfKey(convKey)) || phoneOfConv(convKey) !== p.phone)) convKey = null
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
		if (slot in slots) continue // ya existe, ya salió o lo quitaste
		// Esa hora ya pasó: no sale tarde, salvo que hoy se haya detenido por el celular equivocado y ya lo corregiste
		const late = want.at <= now + 60e3
		if (late && !(aTiempo(p, want.at, now) && seDetuvo(p, slot))) continue
		slots[slot] = Number(insRem.run(convKey, late ? now : want.at, want.text, now).lastInsertRowid)
		touched.add(convKey)
	}
	const s = JSON.stringify(slots)
	if (s !== p.slots || convKey !== p.conv_key) savePromise.run(convKey, s, p.key)
}

// ¿Todavía vale mandarlo hoy? (mismo día que le tocaba y en horario legal, en la hora del cliente)
const aTiempo = (p, at, now) => localDate(zoneOf(p.phone), at) === localDate(zoneOf(p.phone), now) && goodLocalTime('52' + p.phone, 7, 22, now)
// ¿Ese recordatorio se detuvo porque en la hoja tenía otro celular, que no era suyo?
const seDetuvo = (p, slot) => db.prepare('SELECT name, slots FROM sheet_promises WHERE pay_date = ? AND key != ? AND in_sheet = 0').all(p.pay_date, p.key)
	.some(o => palabras(o.name).length && mismaPersona(o.name, p.name) && db.prepare('SELECT 1 FROM reminders WHERE id = ? AND hold = 1').get(JSON.parse(o.slots || '{}')[slot] || 0))

function refreshConvs(manager, touched) {
	for (const key of touched) {
		if (!key) continue
		const i = key.indexOf(':')
		const conv = manager.conversation(Number(key.slice(0, i)), key.slice(i + 1))
		if (conv) manager.emit('event', { type: 'conversation.update', data: conv })
	}
	manager.emit('event', { type: 'sheet.update', data: {} })
}

export function replanAll(manager, only = null, touched = new Set()) {
	const cfg = sheetConfig(), now = Date.now()
	const rows = only ? db.prepare('SELECT * FROM sheet_promises WHERE key = ?').all(only) : db.prepare('SELECT * FROM sheet_promises').all()
	db.transaction(() => { for (const p of rows) reconcile(p, cfg, now, touched) })()
	refreshConvs(manager, touched)
}

// ---- ¿El celular de la hoja sí es de esa persona? ----
const nombreDe = n => titleCase(n).trim()
/** Por qué no parece suyo, en palabras */
const porQue = d => d.code === 'lista' ? `ese celular está en tus listas a nombre de ${nombreDe(d.who)}`
	: d.code === 'excel' ? `en tu Excel de clientes ese celular es de ${nombreDe(d.who)}`
	: d.code === 'contacto' ? `guardaste ese contacto como ${nombreDe(d.who)}`
	: d.code === 'saludo' ? `en ese chat saludas a ${nombreDe(d.who)}`
	: d.code === 'hoja' ? `en tu hoja ese celular también es de ${nombreDe(d.who)}${d.row ? ` (fila ${d.row})` : ''}`
	: d.label ? `ese chat tiene la etiqueta «${d.label}»` : `desde ese celular contestaron «${d.text}»`
function dudaDePromesa(p) {
	const otros = db.prepare('SELECT name, rows FROM sheet_promises WHERE phone = ? AND in_sheet = 1 AND key != ? ORDER BY pay_date DESC').all(p.phone, p.key)
	return dudaDe(p.phone, p.name, otros.filter(o => palabras(o.name).length).map(o => ({ name: o.name, row: JSON.parse(o.rows || '[]')[0]?.f })))
}
/** El recordatorio de hoy que se detuvo por el celular vuelve a la fila y sale en un momento */
function retoma(p, now) {
	let sale = false
	if (p.in_sheet && !p.paid && !p.broken && !p.skip) for (const id of Object.values(JSON.parse(p.slots || '{}'))) {
		const r = id && db.prepare('SELECT at FROM reminders WHERE id = ? AND done = 1 AND hold = 1').get(id)
		if (!r || !aTiempo(p, r.at, now)) continue
		db.prepare('UPDATE reminders SET done = 0, hold = NULL, result = NULL, done_at = NULL, at = ? WHERE id = ?').run(now, id)
		sale = true
	}
	return sale
}
function guardaDuda(p, d, now, touched) {
	const json = d ? JSON.stringify(d) : null
	if (json === p.duda) return
	db.prepare('UPDATE sheet_promises SET duda = ?, duda_at = ?, duda_told = ? WHERE key = ?').run(json, d ? p.duda_at || now : null, d ? p.duda_told : null, p.key)
	// En el chat se ve si su recordatorio está detenido
	if (!d !== !p.duda) touched?.add(p.conv_key)
}
/** Revisa los celulares de las promesas pendientes y de las de los últimos días (para que veas cuál le llegó a otra persona) */
function revisaCelulares(now, touched, phone = null) {
	const desde = addDays(localDate(DEFAULT_ZONE, now), -3)
	for (const p of phone ? db.prepare('SELECT * FROM sheet_promises WHERE pay_date >= ? AND phone = ?').all(desde, phone) : db.prepare('SELECT * FROM sheet_promises WHERE pay_date >= ?').all(desde)) {
		try {
			const d = dudaDePromesa(p)
			guardaDuda(p, d, now, touched)
			// Corregiste la otra fila que tenía este mismo celular
			if (!d && p.duda && JSON.parse(p.duda).code === 'hoja') retoma(p, now)
		} catch (e) { note(null, 'sheet-error', 'revisar celular: ' + e.message) }
	}
}
/** Cuántos celulares de promesas pendientes parecen de otra persona */
const porRevisar = (now = Date.now()) => db.prepare('SELECT COUNT(*) AS n FROM sheet_promises WHERE duda IS NOT NULL AND in_sheet = 1 AND paid = 0 AND broken = 0 AND skip = 0 AND pay_date >= ?').get(localDate(DEFAULT_ZONE, now)).n
/** Avisa una vez de los celulares que no parecen de esa persona. Espera unos minutos, por si todavía estás escribiendo en la hoja */
export function avisaDudas(manager, now = Date.now()) {
	if (!goodLocalTime('', 7, 22, now)) return
	const list = db.prepare(`SELECT key, name, duda FROM sheet_promises p WHERE duda IS NOT NULL AND duda_told IS NULL AND duda_at <= ?
		AND EXISTS (SELECT 1 FROM json_each(p.slots) j JOIN reminders r ON r.id = j.value WHERE r.done = 0) ORDER BY pay_date, name`).all(now - 8 * 60e3)
	if (!list.length) return
	for (const p of list) db.prepare('UPDATE sheet_promises SET duda_told = ? WHERE key = ?').run(now, p.key)
	const nombres = list.map(p => nombreDe(p.name) || 'Sin nombre')
	sendPush({
		title: list.length > 1 ? `⚠️ ${list.length} celulares por revisar` : `⚠️ ${nombres[0]}`,
		body: list.length > 1 ? `Parecen de otra persona: ${nombres.slice(0, 4).join(', ')}${list.length > 4 ? '…' : ''}. No se les manda recordatorio hasta que los revises.`
			: `Revisa su celular en tu hoja: ${porQue(JSON.parse(list[0].duda))}. No se le manda recordatorio hasta que lo revises.`,
		url: '/#/sheet', badge: manager.totalUnread()
	})
	manager.emit('event', { type: 'sheet.update', data: {} })
}
/**
 * Lo último antes de mandar un recordatorio de la hoja: que siga pendiente, que el chat sea de ese celular y que el celular
 * sea de esa persona. { quitar } = ya no toca · { no } = por qué no sale · si no, el chat y el texto con los datos de ahora
 */
export function revisaEnvio(r, now = Date.now()) {
	const p = db.prepare('SELECT * FROM sheet_promises WHERE EXISTS (SELECT 1 FROM json_each(slots) j WHERE j.value = ?)').get(r.id)
	if (!p || !p.in_sheet || p.paid || p.broken || p.skip) return { quitar: true }
	const name = nombreDe(p.name), d = dudaDePromesa(p)
	guardaDuda(p, d, now)
	if (d) {
		db.prepare('UPDATE reminders SET hold = 1 WHERE id = ?').run(r.id)
		db.prepare('UPDATE sheet_promises SET duda_told = COALESCE(duda_told, ?) WHERE key = ?').run(now, p.key)
		return { no: porQue(d), duda: true, name }
	}
	const convKey = phoneOfConv(r.conv_key) === p.phone ? r.conv_key : findChat(p.phone, p.gestion)
	if (!convKey) return { no: 'ya no hay un chat con ese celular', name }
	const slot = Object.entries(JSON.parse(p.slots)).find(([, id]) => id === r.id)[0]
	const s = sheetConfig().sends.find(x => 'd' + x.days === slot)
	const text = s ? renderTemplate(s.text, p, s.days) : r.text
	if (convKey !== r.conv_key || text !== r.text) updRem.run(r.at, text, convKey, r.id)
	return { conv_key: convKey, text, name }
}

// ---- Las promesas que la app detectó en el chat siguen a la hoja ----
// Si en la hoja (o desde la app) quedó pagada o como no pagada, la promesa del chat de esa fecha (±1 día)
// queda cumplida o incumplida, con la nota 🤖 al día.
const daysApart = (a, b) => Math.abs(Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / DAY
export function phoneOfConv(convKey) {
	const jid = String(convKey || '').slice(String(convKey || '').indexOf(':') + 1)
	if (!jid || jid.endsWith('@g.us')) return null
	const pn = jid.endsWith('@lid') ? db.prepare('SELECT pn FROM lid_map WHERE lid = ?').get(jid)?.pn || '' : jid
	return parsePhone(pn.split('@')[0])
}
const stateOf = p => p.paid ? 'paid' : p.broken ? 'broken' : 'pending'
const shortDate = ymd => new Date(ymd + 'T12:00:00Z').toLocaleDateString('es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' }).replace('.', '')
function outcomeNote(p, outcome) {
	const today = localDate(zoneOf(p.phone))
	const next = db.prepare('SELECT * FROM sheet_promises WHERE phone = ? AND in_sheet = 1 AND paid = 0 AND broken = 0 AND pay_date >= ? AND key != ? ORDER BY pay_date LIMIT 1').get(p.phone, today, p.key)
	const amt = x => x.amount ? ' ' + money(x.amount) : ''
	const paidAmt = p.paid_amount ? ` ${money(p.paid_amount)}${p.amount && p.amount !== p.paid_amount ? ' de ' + money(p.amount) : ''}` : amt(p)
	const head = outcome === 'paid' ? `🤖 Pagó${paidAmt} (${shortDate(p.pay_date)}, según tu hoja)`
		: outcome === 'broken' ? `🤖 No pagó su promesa${p.amount ? ' de ' + money(p.amount) : ''} (${shortDate(p.pay_date)})`
		: `🤖 Promesa: pagar${amt(p)} el ${longDate(p.pay_date)}`
	return head + (next && outcome !== 'pending' ? ` · próximo pago:${amt(next)} el ${longDate(next.pay_date)}` : '')
}
function syncChatPromises(onlyKey = null, touched = new Set()) {
	const list = onlyKey ? db.prepare('SELECT * FROM sheet_promises WHERE key = ?').all(onlyKey) : db.prepare('SELECT * FROM sheet_promises WHERE in_sheet = 1').all()
	const byPhone = new Map()
	for (const p of list) { if (!byPhone.has(p.phone)) byPhone.set(p.phone, []); byPhone.get(p.phone).push(p) }
	if (!byPhone.size) return touched
	let open = []
	try { open = db.prepare("SELECT id, conv_key, at, status FROM promises WHERE status IN ('pending', 'broken', 'kept')").all() } catch { return touched }
	const set = db.prepare('UPDATE promises SET status = ?, closed_at = ? WHERE id = ?')
	const now = Date.now(), changed = new Map()
	for (const r of open) {
		const phone = phoneOfConv(r.conv_key)
		const mine = phone && byPhone.get(phone)
		if (!mine) continue
		const day = localDate(zoneOf(phone), r.at)
		const p = mine.filter(x => daysApart(x.pay_date, day) <= 1).sort((a, b) => daysApart(a.pay_date, day) - daysApart(b.pay_date, day) || a.paid + a.broken - b.paid - b.broken)[0]
		if (!p) {
			// En tu hoja quedó para más adelante (la reagendaste): la del chat queda reprogramada, no incumplida
			const later = !onlyKey && r.status === 'pending' && mine.filter(x => !x.paid && !x.broken && x.pay_date > day).sort((a, b) => a.pay_date.localeCompare(b.pay_date))[0]
			if (later) { set.run('replaced', now, r.id); changed.set(r.conv_key, [later, 'pending']) }
			continue
		}
		const st = stateOf(p)
		// Sin marca en la hoja no se toca (la app la da por incumplida al día siguiente), salvo que la desmarques en la app
		const want = st === 'paid' ? 'kept' : st === 'broken' ? 'broken' : onlyKey ? 'pending' : r.status
		if (want === r.status && !onlyKey) continue
		if (want !== r.status) set.run(want, want === 'pending' ? null : now, r.id)
		changed.set(r.conv_key, [p, st])
	}
	for (const [convKey, [p, st]] of changed) {
		promiseOutcome(convKey, st, outcomeNote(p, st))
		touched.add(convKey)
	}
	return touched
}

// ---- Lo que marcas en la app y el código de la hoja anota ----
const pendingEdits = () => db.prepare(`SELECT e.id, e.key, e.status, e.amount, p.phone, p.pay_date, p.rows FROM sheet_edits e JOIN sheet_promises p ON p.key = e.key
	WHERE e.applied_at IS NULL AND e.created_at > ? AND p.in_sheet = 1 ORDER BY e.id LIMIT 200`).all(Date.now() - 7 * DAY)
const ESTADO = { paid: 'pagado', broken: 'no_pago', pending: 'pendiente' }
function changesForSheet(version = sheetVersion()) {
	const last = JSON.parse(setting.get('sheet_last') || 'null')
	if (!last?.layout) return { cambios: [], columnas: null }
	return {
		// Un monto distinto al prometido solo lo sabe escribir el código versión 3
		cambios: pendingEdits().filter(e => e.amount == null || version >= 3)
			.map(e => ({ id: e.id, estado: ESTADO[e.status], tel: e.phone, fecha: e.pay_date, filas: JSON.parse(e.rows || '[]'), monto: e.amount ?? null })),
		columnas: last.layout
	}
}

// ---- Lo que manda el script de la hoja ----
export function syncSheet(manager, body) {
	const now = Date.now()
	// El código de la hoja avisa qué ya anotó de lo que marcaste en la app
	const done = db.prepare('UPDATE sheet_edits SET applied_at = ?, result = ? WHERE id = ? AND applied_at IS NULL')
	for (const a of Array.isArray(body?.aplicados) ? body.aplicados.slice(0, 500) : []) done.run(now, a?.filas ? 'ok' : 'no encontrada', Number(a?.id) || 0)
	const sheets = Array.isArray(body?.hojas) ? body.hojas.slice(0, 60) : []
	const rows = [], problems = [], names = []
	let found = false, noPhone = false, layout = null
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
		// Dónde anotar lo que marques en la app (filas y columnas contadas desde 1, 0 = no existe)
		layout ||= { hoja: String(sh.nombre || ''), encabezado: hi + 1, tel: cols.phone + 1, fecha: cols.date + 1, pagado: cols.paid + 1, broken: cols.broken + 1, monto: cols.amount + 1 }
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
			const broken = !paid && isBroken(cell(cols.broken))
			const paidAmt = paid ? parseMoney(cell(cols.paid)) : null
			rows.push({ phone, date, name, paid, paidAmt, broken, amount: parseMoney(cell(cols.amount)), gestion: parseDate(cell(cols.gestion)), at: { f: i + 1, d: typeof rawDate === 'string' ? rawDate.slice(0, 40) : rawDate } })
		}
	}
	const error = !found ? 'No encontré la columna FECHA DE PAGO en la primera hoja' : noPhone && !names.length ? 'Falta la columna CELULAR (o TELÉFONO) en tu hoja' : null

	// Una promesa por cliente y fecha (si hay dos filas iguales se suman los montos pendientes).
	// Si ese día el mismo celular tiene dos personas distintas son dos promesas: no se revuelven nombres ni montos
	const groups = new Map()
	for (const r of rows) {
		const base = `${r.phone}|${r.date}`
		if (!groups.has(base)) groups.set(base, [])
		const list = groups.get(base)
		let p = list.find(x => mismaPersona(x.fullName, r.name))
		if (!p) list.push(p = { key: null, phone: r.phone, pay_date: r.date, name: '', anyName: '', fullName: '', pending: 0, unpaid: 0, brokenRows: 0, total: 0, paidSum: 0, gestion: null, rows: [] })
		// El saludo va para quien tiene el pago pendiente
		if (!p.name && r.name && !r.paid) p.name = r.name
		if (!p.anyName && r.name) p.anyName = r.name
		if (r.name.length > p.fullName.length) p.fullName = r.name
		if (r.amount) p.total += r.amount
		if (r.paidAmt > 0) p.paidSum += r.paidAmt
		if (!r.paid) { p.unpaid++; if (r.broken) p.brokenRows++; if (r.amount) p.pending += r.amount }
		if (p.rows.length < 20) p.rows.push(r.at)
		if (r.gestion && (!p.gestion || r.gestion > p.gestion)) p.gestion = r.gestion
	}
	const byKey = new Map()
	const conNombre = new Set(db.prepare("SELECT phone, pay_date FROM sheet_promises WHERE key LIKE '%|%|%'").all().map(p => `${p.phone}|${p.pay_date}`))
	for (const [base, list] of groups) {
		// Cada quien sigue con su promesa (y con lo que ya se le mandó), aunque cambien de fila
		if (list.length > 1 || conNombre.has(base)) {
			const antes = db.prepare('SELECT key, name FROM sheet_promises WHERE phone = ? AND pay_date = ? ORDER BY in_sheet DESC, length(key)').all(list[0].phone, list[0].pay_date)
			for (const p of list) { const i = antes.findIndex(x => mismaPersona(x.name, p.fullName)); if (i >= 0) p.key = antes.splice(i, 1)[0].key }
		}
		const usada = k => list.some(p => p.key === k)
		for (const p of list) {
			if (!p.key) {
				const suya = `${base}|${palabras(p.fullName).slice(0, 4).join('-') || 'otro'}`
				p.key = !usada(base) ? base : !usada(suya) ? suya : `${suya}-${p.rows[0].f}`
			}
			byKey.set(p.key, p)
		}
	}
	const cfg = sheetConfig(), touched = new Set(), paidChanged = []
	if (!error) {
		db.transaction(() => {
			const get = db.prepare('SELECT * FROM sheet_promises WHERE key = ?')
			const ins = db.prepare('INSERT INTO sheet_promises (key, phone, pay_date, name, amount, gestion, paid, broken, paid_amount, sheet_paid, sheet_state, rows, in_sheet, first_seen, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)')
			const upd = db.prepare('UPDATE sheet_promises SET name = ?, amount = ?, gestion = ?, paid = ?, broken = ?, paid_amount = ?, sheet_paid = ?, sheet_state = ?, rows = ?, in_sheet = 1, updated_at = ? WHERE key = ?')
			for (const p of byKey.values()) {
				const state = p.unpaid === 0 ? 'paid' : p.brokenRows === p.unpaid ? 'broken' : 'pending'
				const amount = (p.unpaid === 0 ? p.total : p.pending) || null
				const rowsJson = JSON.stringify(p.rows)
				p.name ||= p.anyName
				const cur = get.get(p.key)
				// Si en la hoja cambió, manda la hoja; si no, se queda lo que marcaste en la app
				const changed = !cur || cur.sheet_state !== state
				const s = changed ? state : stateOf(cur)
				// Lo pagado: si cambió en la hoja, lo de la hoja; si no, lo que escribiste en la app
				const sheetPaid = p.paidSum > 0 ? p.paidSum : null
				const paidAmount = s !== 'paid' ? null : changed || (cur.sheet_paid ?? null) !== sheetPaid ? sheetPaid : cur.paid_amount
				if (cur && s === 'paid' && stateOf(cur) === 'paid' && (cur.paid_amount ?? null) !== paidAmount) paidChanged.push(p.key)
				if (cur) upd.run(p.name, amount, p.gestion, s === 'paid' ? 1 : 0, s === 'broken' ? 1 : 0, paidAmount, sheetPaid, state, rowsJson, now, p.key)
				else ins.run(p.key, p.phone, p.pay_date, p.name, amount, p.gestion, s === 'paid' ? 1 : 0, s === 'broken' ? 1 : 0, paidAmount, sheetPaid, state, rowsJson, now, now)
			}
			// Las que borraste de la hoja (o les cambiaste el teléfono o la fecha) se cancelan
			const gone = db.prepare('UPDATE sheet_promises SET in_sheet = 0, updated_at = ? WHERE key = ?')
			for (const { key } of db.prepare('SELECT key FROM sheet_promises WHERE in_sheet = 1').all()) if (!byKey.has(key)) gone.run(now, key)
			revisaCelulares(now, touched)
			for (const p of db.prepare('SELECT * FROM sheet_promises').all()) reconcile(p, cfg, now, touched)
			// Lo viejo ya no sirve: promesas de hace más de 60 días
			db.prepare('DELETE FROM sheet_promises WHERE pay_date < ?').run(addDays(localDate(DEFAULT_ZONE, now), -60))
			db.prepare('DELETE FROM sheet_edits WHERE created_at < ?').run(now - 30 * DAY)
		})()
		try {
			syncChatPromises(null, touched)
			// Cambiaste en la hoja cuánto pagó: la nota del chat lo dice
			for (const k of paidChanged) syncChatPromises(k, touched)
		} catch (e) { note(null, 'sheet-error', 'promesas del chat: ' + e.message) }
	}
	const last = { at: now, sheets: names, rows: rows.length, promises: byKey.size, problems, error, layout, version: Number(body?.version) || 1 }
	setting.set('sheet_last', JSON.stringify(last))
	// Con la hoja conectada, los recordatorios de promesas salen solo de la hoja
	try { for (const k of dropChatReminders()) touched.add(k) } catch (e) { note(null, 'sheet-error', 'recordatorios del chat: ' + e.message) }
	refreshConvs(manager, touched)
	return { ok: !error, error, promesas: byKey.size, problemas: problems.length, ...(error ? {} : changesForSheet(last.version)) }
}

// ---- Lo que ve la app ----
function promiseView(p, manager, now) {
	const zone = zoneOf(p.phone)
	const today = localDate(zone, now)
	const slots = JSON.parse(p.slots || '{}')
	const sends = []
	for (const [slot, id] of Object.entries(slots)) {
		if (!id) { sends.push({ slot, removed: true }); continue }
		const r = db.prepare('SELECT at, done, result, hold FROM reminders WHERE id = ?').get(id)
		if (r) sends.push({ slot, at: r.at, done: r.done, result: r.result || null, ...(r.hold ? { hold: 1 } : {}) })
	}
	sends.sort((a, b) => (a.at || 0) - (b.at || 0))
	const accountId = accountOfKey(p.conv_key)
	const duda = p.duda ? JSON.parse(p.duda) : null
	const status = !p.in_sheet ? 'gone' : p.paid ? 'paid' : p.broken ? 'broken' : p.skip ? 'skip' : p.pay_date < today ? 'past' : !p.conv_key ? 'nochat' : sends.some(s => s.at && !s.done) ? 'scheduled' : 'idle'
	return {
		key: p.key, name: p.name || '', phone: p.phone, date: p.pay_date, amount: p.amount, status, zone,
		convKey: p.conv_key, accountId, accountStatus: accountId ? manager.sessions.get(accountId)?.status || null : null,
		// El celular parece de otra persona: por qué y cuál es el suyo según tus listas
		duda: duda && { text: porQue(duda), right: duda.right || null },
		manual: Boolean(p.manual), sends, state: stateOf(p), paidAmount: p.paid ? p.paid_amount ?? null : null,
		// Lo marcaste en la app y la hoja todavía no lo anota
		pendingEdit: Boolean(db.prepare('SELECT 1 FROM sheet_edits WHERE key = ? AND applied_at IS NULL AND created_at > ?').get(p.key, now - 7 * DAY))
	}
}

// ---- Cómo va el día: los pagos de esa fecha y los recordatorios que salen ese día ----
// El día es el de México (el tuyo). Con la hoja conectada, los pagos son los de tu hoja; sin hoja,
// las promesas que la app detectó en los chats.
const YMD_RE = /^\d{4}-\d{2}-\d{2}$/
const parseConvKey = key => { const i = String(key || '').indexOf(':'); return i > 0 ? { accountId: Number(key.slice(0, i)), jid: key.slice(i + 1) } : {} }
function reminderState(r) {
	if (r.kind !== 'send') return r.done ? 'done' : 'pending'
	if (!r.done) return 'pending'
	return r.result === 'Enviado' ? 'sent' : r.result === 'Enviando…' ? 'sending' : 'failed'
}
export function daySummary(manager, day, now = Date.now()) {
	const today = localDate(DEFAULT_ZONE, now)
	if (!YMD_RE.test(String(day || '')) || Math.abs(Date.parse(day + 'T12:00:00Z') - Date.parse(today + 'T12:00:00Z')) > 60 * DAY) day = today
	const start = zonedTime(day, '00:00', DEFAULT_ZONE), end = zonedTime(addDays(day, 1), '00:00', DEFAULT_ZONE)
	const connected = Boolean(setting.get('sheet_key'))
	const titleOf = key => { const { accountId, jid } = parseConvKey(key); const c = accountId ? manager.conversation(accountId, jid) : null; return c ? chatTitle(c) : null }
	let pays = []
	if (connected) {
		pays = db.prepare('SELECT * FROM sheet_promises WHERE pay_date = ? AND in_sheet = 1 ORDER BY name').all(day)
			.map(p => ({ ...promiseView(p, manager, now), source: 'sheet', chatName: p.conv_key ? titleOf(p.conv_key) : null }))
	} else {
		let rows = []
		try { rows = db.prepare("SELECT * FROM promises WHERE at >= ? AND at < ? AND status IN ('pending', 'kept', 'broken') ORDER BY at").all(start, end) } catch {}
		pays = rows.map(p => {
			const { accountId, jid } = parseConvKey(p.conv_key)
			return {
				key: 'chat-' + p.id, source: 'chat', name: '', chatName: titleOf(p.conv_key), phone: phoneOfConv(p.conv_key) || String(jid || '').split('@')[0],
				date: day, at: p.at, amount: p.amount || null, convKey: p.conv_key, accountId, accountStatus: manager.sessions.get(accountId)?.status || null,
				state: p.status === 'kept' ? 'paid' : p.status === 'broken' ? 'broken' : 'pending', paidAmount: null, sends: [], text: (p.text || '').slice(0, 140)
			}
		})
	}
	// Qué recordatorio de la hoja es cada uno (un día antes o el día del pago) y de quién
	const slotOf = new Map()
	for (const p of db.prepare('SELECT key, name, pay_date, slots, duda FROM sheet_promises WHERE pay_date BETWEEN ? AND ?').all(day, addDays(day, 1))) {
		let slots = {}
		try { slots = JSON.parse(p.slots || '{}') } catch {}
		for (const [slot, id] of Object.entries(slots)) if (id) slotOf.set(id, { slot, key: p.key, name: p.name, payDate: p.pay_date, duda: p.duda })
	}
	const reminders = db.prepare('SELECT id, conv_key, at, text, kind, source, done, result, hold FROM reminders WHERE done IN (0, 1) AND at >= ? AND at < ? ORDER BY at').all(start, end).map(r => {
		const s = slotOf.get(r.id)
		const state = reminderState(r)
		return {
			id: r.id, key: r.conv_key, at: r.at, kind: r.kind === 'send' ? 'send' : 'me', source: r.source || null, state,
			result: state === 'failed' ? r.result || 'no se pudo enviar' : null, text: String(r.text || '').slice(0, 160),
			name: s?.name || '', chatName: titleOf(r.conv_key), accountId: parseConvKey(r.conv_key).accountId || null,
			slot: s?.slot || null, payDate: s?.payDate || null, promiseKey: s?.key || null,
			// A qué celular va (o fue) y si parece de otra persona
			phone: phoneOfConv(r.conv_key), duda: s?.duda ? porQue(JSON.parse(s.duda)) : null, hold: Boolean(r.hold)
		}
	})
	return { day, today, connected, pays, reminders, revisar: porRevisar(now) }
}

const sha = s => crypto.createHash('sha256').update(String(s)).digest()
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/
const sheetVersion = () => JSON.parse(setting.get('sheet_last') || 'null')?.version || 1

export function setupSheet({ app, route, manager }) {
	// El script de la hoja entra con su llave (no con la contraseña de la app)
	const keyOk = req => {
		const key = setting.get('sheet_key')
		const got = req.get('x-hoja-llave') || ''
		return Boolean(key && got && crypto.timingSafeEqual(sha(key), sha(got)))
	}
	const BAD_KEY = { error: 'Llave incorrecta: copia otra vez el código desde la app (Ajustes › Hoja de pagos)' }
	app.post('/hoja/sync', (req, res) => {
		if (!keyOk(req)) return res.status(401).json(BAD_KEY)
		try { res.json(syncSheet(manager, req.body)) } catch (e) {
			note(null, 'sheet-error', e.message)
			res.status(500).json({ error: 'No se pudo leer la hoja' })
		}
	})
	// Cada minuto el código de la hoja pregunta si marcaste algo en la app para anotarlo
	app.get('/hoja/cambios', (req, res) => {
		if (!keyOk(req)) return res.status(401).json(BAD_KEY)
		try { res.json(changesForSheet(Number(req.query.v) || sheetVersion())) } catch (e) { res.status(500).json({ error: e.message }) }
	})

	app.get('/api/sheet', route(req => {
		const key = setting.get('sheet_key') || null
		const last = JSON.parse(setting.get('sheet_last') || 'null')
		if (req.query.summary) {
			const n = db.prepare("SELECT COUNT(*) AS n FROM sheet_promises WHERE in_sheet = 1 AND paid = 0 AND broken = 0 AND skip = 0 AND pay_date >= ?").get(localDate(DEFAULT_ZONE)).n
			return { connected: Boolean(key), lastAt: last?.at || null, error: last?.error || null, upcoming: n, revisar: porRevisar() }
		}
		const now = Date.now()
		const list = db.prepare('SELECT * FROM sheet_promises WHERE pay_date >= ? ORDER BY pay_date, name LIMIT 800').all(addDays(localDate(DEFAULT_ZONE, now), -3))
		return { key, last, cfg: sheetConfig(), defaults: DEFAULT_TEXTS, promises: list.map(p => promiseView(p, manager, now)) }
	}))

	app.get('/api/today', route(req => daySummary(manager, String(req.query.day || ''))))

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
	// Ya pagó / no pagó / quitar la marca: cambia en la app al momento y el código de la hoja lo anota en ella
	app.post('/api/sheet/promises/:key/status', route(req => {
		const p = promiseParam(req)
		const status = String(req.body.status || '')
		if (!ESTADO[status]) throw new Error('Elige si pagó o no')
		if (!p.in_sheet) throw new Error('Esa promesa ya no está en tu hoja')
		// Cuánto pagó (a veces prometen $2,000 y pagan $1,500)
		let amount = null
		if (status === 'paid' && req.body.amount != null && req.body.amount !== '') {
			amount = parseMoney(req.body.amount)
			if (!(amount > 0) || amount > 1e8) throw new Error('Escribe cuánto pagó')
			amount = Math.round(amount * 100) / 100
		}
		const now = Date.now()
		db.transaction(() => {
			db.prepare('UPDATE sheet_promises SET paid = ?, broken = ?, paid_amount = ?, updated_at = ? WHERE key = ?').run(status === 'paid' ? 1 : 0, status === 'broken' ? 1 : 0, amount, now, p.key)
			db.prepare('DELETE FROM sheet_edits WHERE key = ? AND applied_at IS NULL').run(p.key)
			// Si la hoja ya dice eso (con el mismo monto), no hay nada que anotar
			const same = p.sheet_state === status && (status !== 'paid' || amount == null || amount === (p.sheet_paid ?? p.amount))
			// Igual a lo prometido: se anota el monto de cada fila, como siempre
			if (!same) db.prepare('INSERT INTO sheet_edits (key, status, amount, created_at) VALUES (?, ?, ?, ?)').run(p.key, status, amount != null && amount !== p.amount ? amount : null, now)
		})()
		const touched = syncChatPromises(p.key)
		replanAll(manager, p.key)
		refreshConvs(manager, touched)
		const fresh = db.prepare('SELECT * FROM sheet_promises WHERE key = ?').get(p.key)
		return { promise: promiseView(fresh, manager, now), version: sheetVersion() }
	}))
	// Las promesas de la hoja de un cliente, para su «Info. del contacto»
	app.get('/api/sheet/for/:conv', route(req => {
		const connected = Boolean(setting.get('sheet_key'))
		const phone = phoneOfConv(String(req.params.conv))
		const now = Date.now()
		const list = connected && phone ? db.prepare('SELECT * FROM sheet_promises WHERE phone = ? AND in_sheet = 1 ORDER BY pay_date DESC LIMIT 20').all(phone) : []
		// Y las que la app detectó en el chat, para mostrarlas juntas sin repetir
		let chat = []
		try { chat = db.prepare('SELECT at, amount, status, text FROM promises WHERE conv_key = ? ORDER BY created_at DESC LIMIT 20').all(String(req.params.conv)) } catch {}
		return { connected, version: sheetVersion(), promises: list.map(p => promiseView(p, manager, now)), chat }
	}))
	// «Sí es su celular»: ya no se duda de él y, si el recordatorio de hoy se detuvo por eso, sale en un momento
	app.post('/api/sheet/promises/:key/ok', route(req => {
		const p = promiseParam(req), now = Date.now(), touched = new Set()
		confirmaCelular(p.phone, p.name)
		const sale = retoma(p, now)
		if (sale) touched.add(p.conv_key)
		revisaCelulares(now, touched, p.phone)
		replanAll(manager, p.key, touched)
		return { ok: true, sale }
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
