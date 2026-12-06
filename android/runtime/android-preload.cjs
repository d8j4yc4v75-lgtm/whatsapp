'use strict'
// Se carga antes del servidor dentro de la app de Android (node --require): ajusta lo que en un teléfono
// funciona distinto que en un servidor Linux.
const fs = require('node:fs')
const os = require('node:os')
const net = require('node:net')
const dns = require('node:dns')
const dnsPromises = require('node:dns/promises')
const { syncBuiltinESMExports } = require('node:module')

// La app cierra el servidor anterior con este número de proceso si quedó abierto
if (process.env.PID_FILE) try { fs.writeFileSync(process.env.PID_FILE, String(process.pid)) } catch {}

// Android 11+ no deja leer las interfaces de red a las apps: en vez de tronar, devolver vacío
const networkInterfaces = os.networkInterfaces
os.networkInterfaces = function () {
	try { return networkInterfaces.call(os) } catch { return {} }
}

// dns.resolve*/Resolver no encuentran servidores DNS en Android: usar los del teléfono (los pasa la app)
// y, de respaldo, unos públicos. dns.lookup (lo que usan WhatsApp, IMAP, etc.) ya funciona solo.
const phone = String(process.env.ANDROID_DNS || '').split(',').map(s => s.trim().replace(/%.*$/, '')).filter(s => net.isIP(s))
const servers = [...new Set([...phone, '8.8.8.8', '1.1.1.1'])]
try { dns.setServers(servers) } catch {}
try { dnsPromises.setServers(servers) } catch {}
for (const mod of [dns, dnsPromises]) {
	const Base = mod.Resolver
	if (typeof Base !== 'function') continue
	mod.Resolver = class Resolver extends Base {
		constructor(options) {
			super(options)
			try { this.setServers(servers) } catch {}
		}
	}
}
// Si el DNS del sistema falla (algunas marcas o redes), se pregunta directo a los servidores DNS
const systemLookup = dns.lookup
const backup = new dns.Resolver()
const FALLBACK = new Set(['ENOTFOUND', 'EAI_AGAIN', 'EAI_FAIL', 'EAI_NODATA', 'ESERVFAIL'])
dns.lookup = function lookup(hostname, options, callback) {
	if (typeof options === 'function') { callback = options; options = {} }
	if (typeof options === 'number') options = { family: options }
	options = options || {}
	systemLookup.call(dns, hostname, options, (err, address, family) => {
		if (!err || !FALLBACK.has(err.code) || net.isIP(hostname)) return callback(err, address, family)
		const want = options.family === 6 || options.family === 'IPv6' ? [6] : options.family === 4 || options.family === 'IPv4' ? [4] : [4, 6]
		const next = i => {
			if (i >= want.length) return callback(err)
			backup[`resolve${want[i]}`](hostname, (e, list) => {
				if (e || !list?.length) return next(i + 1)
				const all = list.map(a => ({ address: a, family: want[i] }))
				options.all ? callback(null, all) : callback(null, all[0].address, all[0].family)
			})
		}
		next(0)
	})
}
syncBuiltinESMExports()
