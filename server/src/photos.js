import fs from 'node:fs'
import path from 'node:path'
import { jidNormalizedUser } from 'baileys'
import { db } from './db.js'
import { DATA_DIR } from './config.js'

// Foto de perfil de tus propios números. Se guarda una copia chica en disco: así se ve al instante
// y se sigue viendo (en gris) cuando el número se bloquea o se desvincula y WhatsApp ya no la entrega.
const DIR = path.join(DATA_DIR, 'avatars')
fs.mkdirSync(DIR, { recursive: true })
for (const sql of [
	'ALTER TABLE accounts ADD COLUMN photo_at INTEGER', // cuándo cambió la foto guardada (vacío = sin foto)
	'ALTER TABLE accounts ADD COLUMN photo_checked INTEGER' // la última vez que se le preguntó a WhatsApp
]) { try { db.exec(sql) } catch {} }

const DAY = 864e5
const SIZE = 256
const file = id => path.join(DIR, `propia_${id}.jpg`)
const row = id => db.prepare('SELECT phone, photo_at, photo_checked FROM accounts WHERE id = ?').get(id)
const isImage = b => b?.length > 100 && ((b[0] === 0xff && b[1] === 0xd8) || (b[0] === 0x89 && b[1] === 0x50) || b.toString('latin1', 8, 12) === 'WEBP')

let sharpLib
const loadSharp = () => (sharpLib ||= import('sharp').then(m => m.default, () => null))
async function small(buf) {
	const sharp = await loadSharp()
	if (!sharp) return buf
	return sharp(buf, { failOn: 'none' }).rotate().resize(SIZE, SIZE, { fit: 'cover' }).jpeg({ quality: 82 }).toBuffer().catch(() => buf)
}

/** Ruta de la foto guardada, o null si ese número no tiene */
export function photoFile(id) {
	const f = file(id)
	return row(id)?.photo_at && fs.existsSync(f) ? f : null
}

/** Guarda la foto. Devuelve true si es distinta de la que ya estaba. */
export async function savePhoto(id, raw) {
	if (!isImage(raw)) return false
	const buf = await small(raw)
	const f = file(id)
	const now = Date.now()
	const same = fs.existsSync(f) && fs.readFileSync(f).equals(buf)
	if (same && row(id)?.photo_at) { db.prepare('UPDATE accounts SET photo_checked = ? WHERE id = ?').run(now, id); return false }
	fs.writeFileSync(f + '.tmp', buf)
	fs.renameSync(f + '.tmp', f)
	db.prepare('UPDATE accounts SET photo_at = ?, photo_checked = ? WHERE id = ?').run(now, now, id)
	return true
}

/** El número ya no tiene foto. Devuelve true si antes sí tenía. */
export function clearPhoto(id) {
	const had = Boolean(row(id)?.photo_at)
	db.prepare('UPDATE accounts SET photo_at = NULL, photo_checked = ? WHERE id = ?').run(Date.now(), id)
	fs.rmSync(file(id), { force: true })
	return had
}

async function download(url) {
	const r = await fetch(url, { signal: AbortSignal.timeout(12000) })
	if (!r.ok) return null
	return Buffer.from(await r.arrayBuffer())
}
/** Baja y guarda la foto de un enlace. Devuelve true si cambió. */
export async function savePhotoUrl(id, url) {
	const buf = await download(url).catch(() => null)
	return buf ? savePhoto(id, buf) : false
}

/** ¿Toca preguntarle a WhatsApp? Una vez al día, como lo hace WhatsApp Web al abrir */
export const photoDue = id => { const r = row(id); return Boolean(r) && Date.now() - (r.photo_checked || 0) > DAY }

/** Le pregunta a WhatsApp por la foto de ese número. Devuelve true si cambió (o si la quitaron). */
export async function refreshPhoto(id, sock) {
	const me = sock?.user?.id && jidNormalizedUser(sock.user.id)
	if (!me) return false
	let url
	try { url = await sock.profilePictureUrl(me, 'image') } catch (e) {
		// 404: el número no tiene foto. Cualquier otra falla no dice nada: se queda la que había
		const code = e?.data ?? e?.output?.statusCode
		return Number(code) === 404 ? clearPhoto(id) : false
	}
	if (url) return savePhotoUrl(id, url)
	// Contestó sin enlace: no es un «no tiene foto», se vuelve a preguntar mañana
	db.prepare('UPDATE accounts SET photo_checked = ? WHERE id = ?').run(Date.now(), id)
	return false
}

// Números que ya no están conectados y nunca guardaron su foto: si otro de tus números la tenía de un chat con él, se usa esa
export function adoptPhotos() {
	let files = null
	for (const a of db.prepare("SELECT id, phone FROM accounts WHERE photo_at IS NULL AND photo_checked IS NULL AND phone IS NOT NULL AND status != 'connected'").all()) {
		const tail = `_${String(a.phone).replace(/\D/g, '')}_s.whatsapp.net.jpg`
		files ||= fs.readdirSync(DIR).filter(f => /^\d+_/.test(f))
		const found = files.find(f => f.endsWith(tail))
		if (found) savePhoto(a.id, fs.readFileSync(path.join(DIR, found))).catch(() => {})
	}
}
