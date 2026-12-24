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
