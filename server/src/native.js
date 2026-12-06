import { onPush } from './push.js'

// App de Android: su servicio escucha aquí los avisos (mensajes nuevos, recordatorios, correos) y los muestra
// como notificaciones del teléfono. Solo se activa con NATIVE_KEY y solo responde dentro del mismo teléfono.
const LOCAL = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])

export function setupNative({ app }) {
	const key = process.env.NATIVE_KEY
	if (!key) return
	const clients = new Set()
	app.get('/native/events', (req, res) => {
		if (req.query.key !== key || !LOCAL.has(req.socket.remoteAddress)) return res.sendStatus(403)
		res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', Connection: 'keep-alive' })
		res.write(': ok\n\n')
		clients.add(res)
		const ping = setInterval(() => res.write(': ping\n\n'), 25000)
		req.on('close', () => { clearInterval(ping); clients.delete(res) })
	})
	onPush(msg => {
		const data = `data: ${JSON.stringify(msg)}\n\n`
		for (const res of clients) res.write(data)
	})
}
