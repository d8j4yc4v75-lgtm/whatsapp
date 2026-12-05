import readXlsxFile from 'read-excel-file/node'
import { db } from './db.js'

// Datos de clientes desde un Excel (nombre completo, saldos, folio, etc.). Se guardan por teléfono y se
// muestran en «Info. del contacto». Todas las columnas del Excel se conservan tal cual.

db.exec(`CREATE TABLE IF NOT EXISTS client_data (
	phone TEXT PRIMARY KEY,
	name TEXT,
	data TEXT NOT NULL,
	source TEXT,
	updated_at INTEGER NOT NULL
)`)

const norm = s => String(s ?? '').trim().normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
const PHONE_HEAD = /(tel|cel|movil|whats|numero|phone|contacto|lada)/
const NAME_HEAD = /(nombre|cliente|titular|deudor|acreditado)/

/** Teléfono → «52» + 10 dígitos (México) o los dígitos tal cual */
export function phoneKey(value) {
	const d = String(value ?? '').replace(/\D/g, '')
	if (d.length === 10) return '52' + d
	if (/^521\d{10}$/.test(d)) return '52' + d.slice(3)
	if (/^52\d{10}$/.test(d)) return d
	return d.length >= 11 && d.length <= 15 ? d : null
}

const cellText = v => {
	if (v instanceof Date) return Number.isFinite(v.getTime()) ? v.toLocaleDateString('es-MX', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' }) : ''
	if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100)
	return String(v ?? '').trim()
}

function parseCsv(text) {
	const lines = text.split(/\r?\n/).filter(l => l.trim())
	const sep = lines[0]?.includes('\t') ? '\t' : lines[0]?.includes(';') ? ';' : ','
	return lines.map(line => {
		const out = []; let cur = ''; let q = false
		for (let i = 0; i < line.length; i++) {
			const ch = line[i]
			if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++ } else if (ch === '"') q = false; else cur += ch }
			else if (ch === '"') q = true
			else if (ch === sep) { out.push(cur); cur = '' }
			else cur += ch
		}
		out.push(cur)
		return out
	})
}

/** Lee el archivo (xlsx o csv) y guarda los datos. mode: 'merge' (actualiza) o 'replace' (borra lo anterior) */
export async function importClientData(buffer, fileName = '', mode = 'merge') {
	if (!buffer?.length) throw new Error('Selecciona un archivo de Excel (.xlsx) o .csv')
	let rows
	if (/\.csv$|\.txt$/i.test(fileName)) rows = parseCsv(buffer.toString('utf8'))
	else {
		try { rows = await readXlsxFile(buffer) } catch { throw new Error('No se pudo leer el archivo. Guárdalo como Excel (.xlsx) o .csv') }
	}
	const start = rows.findIndex(r => r.some(v => cellText(v)))
	if (start < 0) throw new Error('El archivo está vacío')
	const heads = rows[start].map((v, i) => cellText(v) || `Columna ${i + 1}`)
	const body = rows.slice(start + 1).filter(r => r.some(v => cellText(v)))
	// Columna del teléfono: por su título o, si no, la que más parece teléfono
	let phoneCol = heads.findIndex(h => PHONE_HEAD.test(norm(h)))
	if (phoneCol < 0) {
		const score = heads.map((_, i) => body.slice(0, 50).filter(r => phoneKey(r[i])).length)
		const best = Math.max(...score)
		phoneCol = best > 0 ? score.indexOf(best) : -1
	}
	if (phoneCol < 0) throw new Error('No encontré la columna del teléfono. Ponle de título «Teléfono» o «Celular».')
	const nameCol = heads.findIndex((h, i) => i !== phoneCol && NAME_HEAD.test(norm(h)))
	const now = Date.now()
	let saved = 0, invalid = 0
	const ins = db.prepare('INSERT OR REPLACE INTO client_data (phone, name, data, source, updated_at) VALUES (?, ?, ?, ?, ?)')
	db.transaction(() => {
		if (mode === 'replace') db.prepare('DELETE FROM client_data').run()
		for (const r of body) {
			const phone = phoneKey(r[phoneCol])
			if (!phone) { invalid++; continue }
			const data = heads.map((h, i) => ({ k: h, v: cellText(r[i]) })).filter((x, i) => i !== phoneCol && x.v)
			ins.run(phone, nameCol >= 0 ? cellText(r[nameCol]) || null : null, JSON.stringify(data), String(fileName).slice(0, 120), now)
			saved++
		}
	})()
	return { total: body.length, saved, invalid, phoneColumn: heads[phoneCol], nameColumn: nameCol >= 0 ? heads[nameCol] : null, columns: heads, ...clientDataStatus() }
}

export function clientDataFor(phone) {
	const key = phoneKey(phone)
	if (!key) return null
	const r = db.prepare('SELECT * FROM client_data WHERE phone = ?').get(key)
	if (!r) return null
	try { return { name: r.name, data: JSON.parse(r.data), source: r.source, updatedAt: r.updated_at } } catch { return null }
}

export function clientDataStatus() {
	const r = db.prepare('SELECT COUNT(*) AS n, MAX(updated_at) AS at FROM client_data').get()
	const src = r.at ? db.prepare('SELECT source FROM client_data WHERE updated_at = ? LIMIT 1').get(r.at)?.source : null
	return { count: r.n, updatedAt: r.at || null, source: src || null }
}

export function clearClientData() { db.prepare('DELETE FROM client_data').run(); return clientDataStatus() }
