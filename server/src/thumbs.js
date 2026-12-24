import { execFile } from 'node:child_process'
import fs from 'node:fs'
import { hasFfmpeg } from './ffmpeg.js'

// Copias ligeras para el chat: las fotos en chico y la portada de los videos. Así cargan al instante y no gastan datos;
// el archivo completo solo se pide al abrirlo. Se guardan en memoria las más usadas (no ocupan disco).
const MAX_BYTES = 40 * 1024 * 1024
const cache = new Map()
let bytes = 0

let sharpLib
// En algunos teléfonos no hay sharp: entonces se manda la foto original
const loadSharp = () => (sharpLib ||= import('sharp').then(m => m.default, () => null))

async function smallPhoto(file) {
	const { size } = await fs.promises.stat(file)
	if (size < 140 * 1024) return null
	const sharp = await loadSharp()
	if (!sharp) return null
	const data = await sharp(file, { failOn: 'none' }).rotate().resize({ width: 900, height: 1200, fit: 'inside', withoutEnlargement: true }).webp({ quality: 76 }).toBuffer()
	return data.length < size ? { data, type: 'image/webp' } : null
}

async function videoCover(file) {
	if (!await hasFfmpeg()) return null
	const frame = at => new Promise(resolve => execFile('ffmpeg', ['-loglevel', 'error', '-ss', at, '-i', file, '-frames:v', '1', '-vf', "scale='min(720,iw)':-2", '-f', 'image2pipe', '-c:v', 'mjpeg', '-q:v', '5', 'pipe:1'],
		{ encoding: 'buffer', maxBuffer: 8 * 1024 * 1024, timeout: 15000 }, (err, out) => resolve(!err && out?.length ? out : null)))
	const data = await frame('0.1') || await frame('0')
	return data ? { data, type: 'image/jpeg' } : null
}

// Al abrir un chat con muchas fotos se hacen de pocas en pocas, para no ahogar al servidor
let running = 0
const waiting = []
async function turn(fn) {
	if (running >= 3) await new Promise(r => waiting.push(r))
	running++
	try { return await fn() } finally { running--; waiting.shift()?.() }
}

// Medidas de una foto leyendo solo el principio de su archivo (JPEG, PNG, WebP o GIF)
function readSize(file) {
	const fd = fs.openSync(file, 'r')
	try {
		const at = (pos, len) => { const b = Buffer.alloc(len); return fs.readSync(fd, b, 0, len, pos) === len ? b : null }
		const h = at(0, 30)
		if (!h) return null
		if (h.readUInt32BE(0) === 0x89504e47) return { w: h.readUInt32BE(16), h: h.readUInt32BE(20) }
		if (h.toString('latin1', 0, 3) === 'GIF') return { w: h.readUInt16LE(6), h: h.readUInt16LE(8) }
		if (h.toString('latin1', 0, 4) === 'RIFF' && h.toString('latin1', 8, 12) === 'WEBP') {
			const kind = h.toString('latin1', 12, 16)
			if (kind === 'VP8X') return { w: h.readUIntLE(24, 3) + 1, h: h.readUIntLE(27, 3) + 1 }
			if (kind === 'VP8L') { const b = h.readUInt32LE(21); return { w: (b & 0x3fff) + 1, h: ((b >>> 14) & 0x3fff) + 1 } }
			if (kind === 'VP8 ') return { w: h.readUInt16LE(26) & 0x3fff, h: h.readUInt16LE(28) & 0x3fff }
			return null
		}
		if (h.readUInt16BE(0) !== 0xffd8) return null
		// JPEG: se salta de bloque en bloque hasta el que trae las medidas; si la cámara la guardó de lado, van volteadas
		let side = false
		for (let pos = 2, i = 0; i < 60; i++) {
			const m = at(pos, 10)
			if (!m || m[0] !== 0xff) return null
			const mark = m[1], len = m.readUInt16BE(2)
			if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) {
				const a = m.readUInt16BE(5), b = m.readUInt16BE(7)
				return side ? { w: a, h: b } : { w: b, h: a }
			}
			if (mark === 0xe1 && m.toString('latin1', 4, 8) === 'Exif') {
				const x = at(pos + 10, Math.min(len - 8, 4096)), le = x?.toString('latin1', 0, 2) === 'II'
				if (x) {
					const u16 = o => le ? x.readUInt16LE(o) : x.readUInt16BE(o), dir = le ? x.readUInt32LE(4) : x.readUInt32BE(4)
					for (let k = 0, n = dir + 2 < x.length ? u16(dir) : 0; k < n && dir + 12 + k * 12 < x.length; k++) if (u16(dir + 2 + k * 12) === 0x0112) side = u16(dir + 10 + k * 12) >= 5
				}
			}
			pos += 2 + len
		}
		return null
	} finally { fs.closeSync(fd) }
}
const sizes = new Map()
/** Medidas de un archivo que no las trae anotadas: con ellas el chat le aparta su lugar y nada brinca al cargar */
export function photoSize(file) {
	if (sizes.has(file)) return sizes.get(file)
	let out = null
	try { out = readSize(file) } catch {}
	if (out && !(out.w > 0 && out.h > 0)) out = null
	if (sizes.size > 5000) sizes.clear()
	sizes.set(file, out)
	return out
}

/** Copia ligera de una foto o portada de un video: { data, type }, o null si conviene mandar el original */
export function smallCopy(file, kind) {
	const have = cache.get(file)
	if (have) {
		cache.delete(file); cache.set(file, have)
		return have.job
	}
	const it = { size: 0, job: null }
	it.job = turn(() => kind === 'video' ? videoCover(file) : smallPhoto(file)).then(out => {
		it.size = out?.data.length || 0
		bytes += it.size
		for (const [k, x] of cache) {
			if (bytes <= MAX_BYTES && cache.size <= 3000) break
			if (x === it) continue
			cache.delete(k); bytes -= x.size
		}
		return out
	}, () => { cache.delete(file); return null })
	cache.set(file, it)
	return it.job
}
