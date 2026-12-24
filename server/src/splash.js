// Pantalla de inicio de la app instalada en iPhone: el fondo de la app con su ícono al centro, a la medida exacta de
// cada modelo (iOS no acepta otra) y en claro u oscuro. Sin ella, al abrir se ve un momento en blanco.
import fs from 'node:fs'
import path from 'node:path'

// Ancho y alto en puntos, y cuántos pixeles tiene cada punto
export const PHONES = [[440, 956, 3], [430, 932, 3], [428, 926, 3], [420, 912, 3], [414, 896, 3], [414, 896, 2], [414, 736, 3], [402, 874, 3], [393, 852, 3], [390, 844, 3], [375, 812, 3], [375, 667, 2]]
const BG = { claro: '#ffffff', oscuro: '#0a0a0a' }
const ICON = 104 // puntos

async function draw(icon, w, h, k, mode) {
	const sharp = (await import('sharp')).default
	const side = ICON * k, r = side * 0.2237
	const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}"><rect width="${side}" height="${side}" rx="${r}" ry="${r}"/></svg>`)
	const logo = await sharp(icon).resize(side, side).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer()
	return sharp({ create: { width: w * k, height: h * k, channels: 3, background: BG[mode] } })
		.composite([{ input: logo, gravity: 'centre' }]).png({ palette: true, colours: 128, effort: 8 }).toBuffer()
}

export function setupSplash(app, publicDir) {
	const icon = path.join(publicDir, 'icons', 'icon-512.png'), made = new Map()
	app.get('/inicio/:name', async (req, res) => {
		const m = /^(\d{3})x(\d{3})x([23])-(claro|oscuro)\.png$/.exec(req.params.name)
		const size = m && PHONES.find(p => p[0] === Number(m[1]) && p[1] === Number(m[2]) && p[2] === Number(m[3]))
		if (!size || !fs.existsSync(icon)) return res.sendStatus(404)
		try {
			if (!made.has(req.params.name)) made.set(req.params.name, draw(icon, ...size, m[4]))
			res.type('png').set('Cache-Control', 'public, max-age=604800').send(await made.get(req.params.name))
		} catch {
			// Sin sharp (algunos teléfonos Android) no hace falta: ahí la pantalla de inicio la pone la app
			made.delete(req.params.name)
			res.sendStatus(404)
		}
	})
}
