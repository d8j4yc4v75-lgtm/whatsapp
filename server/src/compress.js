// Todo lo de texto sale comprimido: la lista de chats pesa 230 KB y así viaja en 22 KB, y el código de la app baja de
// 490 KB a 130 KB. Con datos del celular es la diferencia entre esperar y no notarlo.
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import zlib from 'node:zlib'

const gzip = promisify(zlib.gzip), brotli = promisify(zlib.brotliCompress)
const MIN = 1400 // lo que ya cabe en un solo paquete no gana nada
const TEXT = /\.(js|css|html|svg|webmanifest|json|txt)$/

// En la app de Android el servidor está en el mismo teléfono: ahí comprimir solo gastaría batería
const sameDevice = req => !req.headers['x-forwarded-for'] && /^(::1$|(::ffff:)?127\.)/.test(req.socket.remoteAddress || '')
function encodingFor(req) {
	if (sameDevice(req)) return ''
	const accept = String(req.headers['accept-encoding'] || '')
	return /\bbr\b/.test(accept) ? 'br' : /\bgzip\b/.test(accept) ? 'gzip' : ''
}
const squeeze = (buf, kind, quality) => kind === 'br'
	? brotli(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: quality, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length } })
	: gzip(buf, { level: Math.min(9, quality + 1) })

/** Respuestas de la API */
export function compressJson(req, res, next) {
	const kind = encodingFor(req)
	if (!kind) return next()
	const plain = res.json.bind(res)
	res.json = body => {
		const text = JSON.stringify(body)
		if (!text || text.length < MIN) return plain(body)
		squeeze(Buffer.from(text), kind, 4).then(out => {
			if (res.headersSent || res.destroyed) return
			res.type('application/json').set('Content-Encoding', kind).vary('Accept-Encoding').send(out)
		}).catch(() => { if (!res.headersSent) { res.removeHeader('Content-Encoding'); plain(body) } })
		return res
	}
	next()
}

/** Los archivos de la app: cada uno se comprime una vez y se queda en memoria hasta que cambie */
export function compressStatic(dir) {
	const made = new Map()
	return async (req, res, next) => {
		const kind = req.method === 'GET' || req.method === 'HEAD' ? encodingFor(req) : ''
		const name = req.path === '/' ? '/index.html' : req.path
		const file = path.join(dir, name)
		if (!kind || !TEXT.test(name) || !file.startsWith(dir + path.sep)) return next()
		try {
			const st = await fs.promises.stat(file)
			if (!st.isFile() || st.size < MIN) return next()
			const sig = `${st.mtimeMs}:${st.size}`
			let it = made.get(file)
			if (it?.sig !== sig) made.set(file, it = { sig })
			const out = await (it[kind] ||= fs.promises.readFile(file).then(buf => squeeze(buf, kind, 9)))
			res.type(path.extname(file)).set({ 'Cache-Control': 'public, max-age=0', 'Content-Encoding': kind }).vary('Accept-Encoding').send(out)
		} catch {
			made.delete(file)
			if (!res.headersSent) next()
		}
	}
}
