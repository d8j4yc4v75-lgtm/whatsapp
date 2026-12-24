import { fork } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { db } from './db.js'
import { correct } from './corrector.js'
import { pulidoDeBanco } from './banco.js'
import { parecido, revisa, sentido } from './revisa.js'
import { norm } from './entender.js'
import { oraciones } from './palabras.js'
import { suaviza } from './suaviza.js'
import { tratoEn } from './trato.js'
import { sugerencias, ultimos } from './respuestas.js'
import { clientDataFor } from './client-data.js'
import { phoneOfConv } from './sheet.js'

// La IA propia de la app: pule lo que escribes y te dice qué contestar. Todo pasa en este servidor, sin cuentas, claves ni servicios externos.
// 1) Al instante: corrige (corrector.js) y, si es una frase de siempre, ya trae la versión pulida (banco.js).
// 2) Para lo demás escribe un modelo chico (carpeta ia/) que solo se carga cuando lo usas, y revisa.js cuida que no cambie nada.
// 3) Si el modelo no está o no le salió bien, queda la mejora con reglas (suaviza.js), que nunca inventa.

const setting = key => db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key)?.value
const guarda = (key, value) => db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)').run(key, value)
const TRATOS = ['auto', 'usted', 'tu']

export function iaEstado() {
	const m = impide()
	return { review: setting('ai_review') !== '0', trato: TRATOS.includes(setting('ai_trato')) ? setting('ai_trato') : 'auto', motor: !m ? 'lista' : m === 'preparando' ? 'preparando' : 'no', assistantProvider: 'local' }
}
export function iaGuarda(b) {
	if (typeof b.review === 'boolean') guarda('ai_review', b.review ? '1' : '0')
	if (TRATOS.includes(b.trato)) guarda('ai_trato', b.trato)
	return iaEstado()
}

// ---- El motor: un proceso aparte que se abre al usarlo y se cierra solo ----
const RUTA = process.env.IA_RUTA || fileURLToPath(new URL('../ia/', import.meta.url))
const DESCARGA = path.join(tmpdir(), 'multiwa-ia', 'modelo.gguf')
const MODELO = () => [process.env.IA_MODELO, path.join(RUTA, 'modelo.gguf'), DESCARGA].find(f => f && existsSync(f))
const OCIO = 4 * 60e3, MEMORIA_MB = 800
let motor = null, fallas = [], bajando = null, sigId = 0

const lee = f => readFileSync(f, 'utf8').trim()
/** Memoria que de verdad queda libre en el servidor, en MB */
function libre() {
	try {
		const max = lee('/sys/fs/cgroup/memory.max')
		if (max !== 'max') return (Number(max) - Number(lee('/sys/fs/cgroup/memory.current')) + Number(/inactive_file (\d+)/.exec(lee('/sys/fs/cgroup/memory.stat'))?.[1] || 0)) / 1048576
	} catch {}
	try { return Number(/MemAvailable:\s+(\d+)/.exec(lee('/proc/meminfo'))[1]) / 1024 } catch { return 0 }
}
function hilos() {
	let n = availableParallelism()
	try { const [q, p] = lee('/sys/fs/cgroup/cpu.max').split(' ').map(Number); if (q > 0 && p > 0) n = Math.min(n, Math.ceil(q / p)) } catch {}
	return n >= 4 ? 4 : n >= 2 ? 2 : 1
}
/** Por qué no se puede usar el motor ahora; vacío si se puede */
function impide() {
	if (process.platform !== 'linux' || process.arch !== 'x64' || process.env.IA === '0' || !existsSync(path.join(RUTA, 'node_modules/@node-llama-cpp/linux-x64')) || !existsSync(path.join(RUTA, 'pulir.gguf'))) return 'no'
	fallas = fallas.filter(t => Date.now() - t < 30 * 60e3)
	if (fallas.length >= 3) return 'descansa'
	if (!MODELO()) { trae(); return 'preparando' }
	return motor || libre() > MEMORIA_MB ? '' : 'memoria'
}
/** Si el modelo no vino con la app, se descarga una vez en segundo plano */
function trae() {
	if (bajando && Date.now() - bajando < 20 * 60e3) return
	bajando = Date.now()
	fork(path.join(RUTA, 'prepara.mjs'), [DESCARGA], { stdio: 'ignore' }).on('exit', c => { if (c) console.error('[IA] No se pudo descargar el modelo; se intenta más tarde') }).unref()
}

function abre() {
	if (motor) return motor
	const w = fork(path.join(RUTA, 'worker.mjs'), [MODELO(), path.join(RUTA, 'pulir.gguf'), String(hilos())], { stdio: ['ignore', 'ignore', 'pipe', 'ipc'], env: { PATH: process.env.PATH, HOME: process.env.HOME || '/tmp', MALLOC_ARENA_MAX: '2' } })
	const m = motor = { w, pide: new Map(), uso: Date.now(), queja: '' }
	m.listo = new Promise((ok, mal) => { m.ok = ok; m.mal = mal })
	m.listo.catch(() => {})
	w.stderr.on('data', d => { m.queja = (m.queja + d).slice(-600) })
	w.on('message', r => {
		if (r.listo) return m.ok()
		const p = m.pide.get(r.id)
		m.pide.delete(r.id)
		m.uso = Date.now()
		if (p) r.error ? p.mal(new Error(r.error)) : p.ok(r.texto)
	})
	w.on('error', e => { m.queja = e.message; w.emit('exit', 1) })
	w.on('exit', c => {
		if (motor === m) motor = null
		if (!m.cerrado) { fallas.push(Date.now()); console.error('[IA] El motor se cerró', c ?? '', m.queja.split('\n').filter(Boolean).at(-1) || '') }
		const e = new Error('el motor se cerró')
		m.mal(e)
		for (const p of m.pide.values()) p.mal(e)
		m.pide.clear()
	})
	return m
}
function cierra() {
	if (!motor) return
	const m = motor
	motor = null
	m.cerrado = true
	if (m.w.connected) m.w.disconnect()
	setTimeout(() => m.w.kill('SIGKILL'), 3000).unref()
}
setInterval(() => { if (motor && !motor.pide.size && Date.now() - motor.uso > OCIO) cierra() }, 30e3).unref()
process.on('exit', () => motor?.w.kill('SIGKILL'))

/** Deja el motor abierto porque en un momento se va a usar (al empezar a escribir un mensaje) */
export function calienta() {
	if (impide()) return false
	abre().uso = Date.now()
	return true
}
async function escribe(pedido, ms) {
	const m = abre(), id = ++sigId
	m.uso = Date.now()
	let reloj
	try {
		return await Promise.race([
			m.listo.then(() => new Promise((ok, mal) => { m.pide.set(id, { ok, mal }); m.w.send({ id, ...pedido }) })),
			new Promise((_, mal) => { reloj = setTimeout(() => { if (m.w.connected) m.w.send({ cancela: id }); mal(new Error('tardó demasiado')) }, ms) })
		])
	} finally { clearTimeout(reloj); m.pide.delete(id) }
}

// Al arrancar se prueba una vez, para que /health diga si de verdad funciona en el servidor y cuánto tarda
let prueba = null
export const iaSalud = () => ({ motor: iaEstado().motor, ...prueba })
export async function iaArranca(veces = 6) {
	const porque = impide()
	if (porque) { prueba = { porque }; if (porque !== 'no' && veces > 1) setTimeout(iaArranca, 5 * 60e3, veces - 1).unref(); return }
	try {
		const t = Date.now()
		await abre().listo
		const abrir = Date.now() - t
		const texto = await escribe({ tarea: 'usted', texto: 'Oiga, ¿me puede decir cuándo va a pasar a firmar?' }, 60e3)
		prueba = { abrir, contesta: Date.now() - t - abrir, bien: Boolean(texto) }
	} catch (e) { prueba = { error: e.message } }
	console.log('[IA]', JSON.stringify(prueba))
}

/** De tú o de usted: lo que elegiste en Ajustes; si está en automático, como va escrito el mensaje o como ya le hablas en ese chat */
function tratoDe(texto, mensajes) {
	const cfg = setting('ai_trato')
	if (cfg === 'usted' || cfg === 'tu') return cfg
	for (const t of [texto, ...mensajes.filter(m => m.from_me && m.text).map(m => m.text).reverse()]) { const c = tratoEn(t); if (c) return c }
	return 'usted'
}

function nombresDe(accountId, jid) {
	if (!jid) return []
	const phone = phoneOfConv(`${accountId}:${jid}`)
	return [
		db.prepare('SELECT name FROM chats WHERE account_id = ? AND jid = ?').get(accountId, jid)?.name,
		...Object.values(db.prepare('SELECT name, notify FROM contacts WHERE jid = ?').get(jid) || {}),
		phone && clientDataFor(phone)?.name,
		...(phone ? db.prepare('SELECT DISTINCT name FROM sheet_promises WHERE phone = ? LIMIT 5').all(phone).map(r => r.name) : [])
	].filter(Boolean)
}

// ---- Pulir ----
const LITERAL = /https?:\/\/|www\.|@[\w-]+\.|\d[\d\s-]{6,}\d|[A-Z]{2,}\d{3,}|\{\w*\}/   // enlaces, correos, cuentas y folios: esa frase solo se corrige
const EMOJI = /\p{Extended_Pictographic}\uFE0F?/gu
const propios = t => [...t.matchAll(/(?<=[\p{L}\d,;] )\p{Lu}[\p{L}]+/gu)].map(m => m[0])
const limpia = (out, de) => {
	let t = out.replace(/\s+/g, ' ').replace(/^["«“]([^"»”]*)["»”]$/, '$1').replace(/\$\s?(\d{4,})(?![\d,])/g, (_, n) => '$' + Number(n).toLocaleString('en-US')).trim()
	t = t.replace(/(¿[^?¿]*), ¿verdad\?/g, '$1?').replace(/(me comunico con(?:tigo| usted)) de(l?) (?!parte |nuev[oa] |ayer|hoy)/giu, '$1 de parte de$2 ')
	if (!/\p{Extended_Pictographic}/u.test(de)) t = t.replace(EMOJI, '').replace(/\s{2,}/g, ' ').trim()
	return /[\p{L}\d)]$/u.test(t) ? t + '.' : t
}
const igual = (a, b) => norm(a) === norm(b)

/** Pule una o dos frases; null si nada de lo que escribió el modelo pasa la revisión */
async function frase(texto, trato, { otra = 0, previas = [], hasta }) {
	const debe = propios(texto), sabe = new Set(propios(texto).concat(texto.match(/\p{Lu}\p{L}+/gu) || []))
	const mal = out => revisa(texto, out, trato) || sentido(texto, out) || (debe.some(n => !out.includes(n)) ? 'cambia un nombre' : propios(out).some(n => !sabe.has(n) && !/^(Buró|Crédito)$/.test(n)) ? 'pone un nombre' : '')
	const intentos = otra ? [0.7, 0.8, 0.9, 1].map((temp, i) => ({ temp, semilla: otra * 10 + i })) : [{}, { temp: 0.5, semilla: 11 }, { temp: 0.7, semilla: 12 }, { temp: 0.8, semilla: 13 }]
	const buenas = [], empezo = Date.now()
	// Un nombre raro («Elektra») a veces lo escribe mal: se le da uno conocido y luego se regresa el tuyo
	const alias = debe.slice(0, 2).map((n, i) => [n, ['Coppel', 'Martínez'][i]]).filter(([, a]) => !texto.includes(a))
	const cambia = (t, de, a) => alias.reduce((s, x) => s.replaceAll(x[de], x[a]), t)
	for (const [i, x] of intentos.entries()) {
		const queda = hasta - Date.now()
		if (queda < 600 || Date.now() - empezo > 5000) break
		let out
		const con = alias.length && (x.alias || (otra && i % 2)) ? t => cambia(t, 0, 1) : null
		try { out = limpia(await escribe({ tarea: trato, texto: con ? con(texto) : texto, ...x }, queda), texto); if (con) out = cambia(out, 1, 0) } catch (e) { if (/se cerró|demasiado/.test(e.message)) break; continue }
		const porque = mal(out)
		if (process.env.IA_VER) console.log('[IA]', JSON.stringify({ texto, out, porque }))
		if (/nombre/.test(porque) && alias.length && !con) intentos.splice(i + 1, 0, { ...x, alias: true })
		if (porque || previas.some(p => igual(p, out))) continue
		if (!otra && !x.temp) return out
		buenas.push(out)
		if (otra || buenas.length > 1) break
	}
	return buenas.sort((a, b) => parecido(texto, b) - parecido(texto, a))[0] || null
}
/** Parte un renglón en pedazos de una o dos frases, como los que aprendió */
function pedazos(linea) {
	const out = []
	for (const t of oraciones(linea)) {
		const ult = out.at(-1)
		if (ult && !LITERAL.test(t) && !LITERAL.test(ult) && ult.length + t.length < 110) out[out.length - 1] += ' ' + t
		else out.push(t)
	}
	return out
}
// Enlaces, correos, cuentas y folios se apartan mientras las reglas pulen lo demás, y regresan tal cual
const PIEZA = /https?:\/\/\S+|www\.\S+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|\d[\d\s-]{6,}\d|[A-Z]{2,}\d{3,}\w*|\{\w*\}/g
function porReglas(t, trato) {
	const aparte = []
	const s = suaviza(t.replace(PIEZA, m => String.fromCharCode(0xE100 + aparte.push(m) - 1)), trato)
	return aparte.every((_, i) => s.split(String.fromCharCode(0xE100 + i)).length === 2) ? s.replace(/[\uE100-\uE1FF]/g, c => aparte[c.charCodeAt(0) - 0xE100]) : t
}
// Modismos que el modelo malinterpreta: se los damos dichos de otra forma
const MODISMOS = [
	[/(?<!\p{L})(te|le|les) laten?(?!\p{L})/giu, '$1 parece bien'], [/(?<!\p{L})(te|le|les) (vas?|van) a entrar (al?|con)(?!\p{L})/giu, (m, a, v, al) => `${v} a aceptar ${/^al$/i.test(al) ? 'el' : ''}`.trim()],
	[/(?<!\p{L})(?:te|le) entr(as?|e) al(?!\p{L})/giu, (m, f) => `${m[0] === m[0].toUpperCase() ? 'A' : 'a'}cept${f} el`], [/(?<!\p{L})(?:varos|bolas|baros)(?!\p{L})/giu, 'pesos'], [/(?<!\p{L})la (?:feria|lana|marmaja)(?!\p{L})/giu, 'el dinero'],
	[/(?<!\p{L})no se vale(?!\p{L})/giu, m => m[0] === 'N' ? 'No es justo' : 'no es justo'], [/(?<!\p{L})(me|nos) (?:traiga|traigas|trae|traes) (?:nada m[aá]s |nom[aá]s )?dando vueltas/giu, (m, a) => `${a} ${/traigas|traes/i.test(m) ? 'des' : 'dé'} largas`]
]
const claro = t => MODISMOS.reduce((s, [re, por]) => s.replace(re, por), t)
async function conModelo(corregido, trato, nombres, opt) {
	const lineas = corregido.split('\n').map(pedazos), total = lineas.flat().length
	if (total > 10) return null
	const hasta = Date.now() + 9000 + total * 1500
	let pulidas = 0
	const sale = []
	for (const l of lineas) {
		const p = []
		for (const t of l) {
			const r = LITERAL.test(t) || !/\p{L}{2}/u.test(t) ? null : (!opt.otra && pulidoDeBanco(t, trato, nombres)) || await frase(claro(t), trato, { ...opt, previas: total === 1 ? opt.previas : [], hasta })
			if (r) pulidas++
			p.push(r || (opt.otra ? t : porReglas(t, trato)))
		}
		sale.push(p.join(' '))
	}
	return pulidas ? sale.join('\n') : null
}

const vistos = new Map()
/**
 * Mejora un borrador → { original, corregido, pulido, trato, listo }.
 * `rapido` contesta al instante; si `listo` es false, falta la versión del modelo y se pide otra vez sin `rapido`.
 * `otra` (1, 2, 3…) pide una redacción distinta a las de `previas`.
 */
export async function pule({ accountId, jid, text, trato, otra, previas, rapido }) {
	const original = String(text || '').trim()
	if (!original) throw new Error('Escribe un mensaje para pulirlo')
	if (original.length > 3000) throw new Error('El mensaje es demasiado largo para pulirlo')
	const mensajes = jid ? ultimos(accountId, jid) : [], nombres = nombresDe(accountId, jid)
	const corregido = correct(original, nombres), como = trato === 'usted' || trato === 'tu' ? trato : tratoDe(corregido, mensajes)
	const r = { original, corregido, trato: como, listo: true }
	const vez = Math.max(0, Math.min(20, Number(otra) || 0))
	if (!vez) {
		const banco = pulidoDeBanco(original, como, nombres)
		if (banco) return { ...r, pulido: banco }
	}
	const id = `${como}|${vez}|${corregido}`
	if (vistos.has(id)) return { ...r, pulido: vistos.get(id) }
	const reglas = () => { const s = vez ? corregido : porReglas(corregido, como); return s === corregido ? null : s }
	if (impide()) return { ...r, pulido: reglas() }
	if (rapido) { calienta(); return { ...r, pulido: null, listo: false } }
	const pulido = await conModelo(corregido, como, nombres, { otra: vez, previas: (Array.isArray(previas) ? previas : []).slice(0, 8).map(String) }).catch(() => null)
	if (pulido) { vistos.set(id, pulido); if (vistos.size > 200) vistos.delete(vistos.keys().next().value) }
	return { ...r, pulido: pulido || reglas() }
}

/** Tres respuestas para lo último que dijo el cliente */
export function sugiere({ accountId, jid, trato }) {
	const mensajes = ultimos(accountId, jid), como = trato === 'usted' || trato === 'tu' ? trato : tratoDe('', mensajes)
	return { ...sugerencias(mensajes, como), trato: como }
}

/** Para la app que alguien tenga abierta de antes de la actualización */
export function reescribe({ text, accountId, jid }) {
	const original = String(text || '').trim()
	if (!original) throw new Error('Escribe un mensaje')
	const nombres = nombresDe(Number(accountId), jid), corregido = correct(original, nombres)
	return { original, corregido, mejorado: pulidoDeBanco(original, tratoDe(original, []), nombres) || porReglas(corregido, tratoDe(original, [])) }
}
