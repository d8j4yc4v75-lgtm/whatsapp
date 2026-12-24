// Charlas del calentamiento (v6). Cada número es una persona con vida propia (ciudad según su lada, trabajo, pareja,
// hijos, mascota, equipo, gustos) y con historias que avanzan por días y le cuenta a varios de sus contactos
// («se me descompuso el carro» → «¿ya quedó?» → «me cobraron 2,500»). Las charlas se arman con temas que tienen
// respuestas coherentes entre sí, según la relación, la hora, el día y la temporada, y no repiten el mismo tema con
// la misma persona en semanas. Sin IA: todo sale de este banco de temas.
import { TOPICS, teamAl } from './warmup-talk-topics.js'
import { TOPICS2 } from './warmup-talk-topics2.js'
import { SAGAS } from './warmup-talk-sagas.js'
import { GROUP_TALK, ONE_SHOT, FIRST_CONTACT, WELCOME } from './warmup-talk-groups.js'

const DAY = 864e5
const TZ = process.env.TZ_CAMPAIGNS || 'America/Mexico_City'
const pick = a => a[Math.floor(Math.random() * a.length)]
const rnd = (a, b) => a + Math.random() * (b - a)
const irnd = (a, b) => Math.floor(rnd(a, b + 1))
const pk = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`)
// Número estable entre 0 y 1 a partir de enteros (bien mezclado: ids seguidos dan vidas distintas)
export function hash01(...nums) {
	let h = 0x9e3779b9
	for (const n of nums) {
		h = Math.imul(h ^ (Number(n) >>> 0), 0x85ebca6b)
		h ^= h >>> 13
		h = Math.imul(h, 0xc2b2ae35)
		h ^= h >>> 16
	}
	return (h >>> 0) / 4294967296
}
const ALL_TOPICS = [...TOPICS, ...TOPICS2]
const SAGA_BY_KEY = new Map(SAGAS.map(s => [s.key, s]))

// ---- Personas ----
const FEMALE = new Set(['María', 'Ana', 'Sofía', 'Laura', 'Fernanda', 'Daniela', 'Gabriela', 'Paola', 'Karla', 'Mariana', 'Valeria', 'Claudia', 'Andrea', 'Lucía', 'Diana', 'Mónica', 'Adriana', 'Verónica', 'Patricia', 'Rocío'])
const MEN = ['Juan', 'Carlos', 'Luis', 'Jorge', 'Miguel', 'José', 'Alejandro', 'Ricardo', 'Fernando', 'Roberto', 'Eduardo', 'Arturo', 'Raúl', 'Óscar', 'Héctor', 'Iván', 'Sergio', 'Pablo', 'Manuel', 'Diego', 'Javier', 'Hugo', 'Rubén', 'Marco', 'Toño', 'Beto', 'Memo', 'Pepe', 'Chuy', 'Gerardo']
const WOMEN = ['María', 'Ana', 'Sofía', 'Laura', 'Fernanda', 'Daniela', 'Gabriela', 'Paola', 'Karla', 'Mariana', 'Claudia', 'Andrea', 'Lucía', 'Diana', 'Mónica', 'Adriana', 'Verónica', 'Patricia', 'Rocío', 'Lupita', 'Elena', 'Brenda', 'Alejandra', 'Gaby', 'Lety', 'Rosy', 'Carmen', 'Silvia', 'Norma', 'Yolanda']
const KIDS_M = ['Mateo', 'Santiago', 'Sebastián', 'Leonardo', 'Emiliano', 'Diego', 'Daniel', 'Iker', 'Matías', 'Ángel', 'Gael', 'Thiago', 'Axel', 'Leo', 'Rodrigo', 'Adrián', 'Erick', 'Bruno']
const KIDS_F = ['Valentina', 'Regina', 'Sofía', 'Camila', 'Ximena', 'Renata', 'Isabella', 'Emilia', 'Victoria', 'Natalia', 'Romina', 'Valeria', 'Fernanda', 'Mía', 'Paula', 'Danna', 'Aitana', 'Luciana']
const DOGS = [['Max', 'o'], ['Rocky', 'o'], ['Firulais', 'o'], ['Canelo', 'o'], ['Toby', 'o'], ['Chester', 'o'], ['Bruno', 'o'], ['Coco', 'o'], ['Luna', 'a'], ['Lola', 'a'], ['Kira', 'a'], ['Nala', 'a'], ['Canela', 'a'], ['Princesa', 'a'], ['Frida', 'a']]
const CATS = [['Michi', 'o'], ['Garfield', 'o'], ['Simba', 'o'], ['Félix', 'o'], ['Pelusa', 'a'], ['Misha', 'a'], ['Mía', 'a'], ['Kitty', 'a'], ['Nieve', 'a']]
const LADA_CITY = [
	[/^(55|56)/, 'CDMX'], [/^33/, 'Guadalajara'], [/^81/, 'Monterrey'], [/^22[12]/, 'Puebla'], [/^442/, 'Querétaro'], [/^477/, 'León'],
	[/^449/, 'Aguascalientes'], [/^444/, 'San Luis'], [/^614/, 'Chihuahua'], [/^656/, 'Juárez'], [/^664/, 'Tijuana'], [/^686/, 'Mexicali'],
	[/^662/, 'Hermosillo'], [/^667/, 'Culiacán'], [/^669/, 'Mazatlán'], [/^722/, 'Toluca'], [/^744/, 'Acapulco'], [/^777/, 'Cuernavaca'],
	[/^833/, 'Tampico'], [/^844/, 'Saltillo'], [/^871/, 'Torreón'], [/^899/, 'Reynosa'], [/^951/, 'Oaxaca'], [/^961/, 'Tuxtla'],
	[/^993/, 'Villahermosa'], [/^998/, 'Cancún'], [/^999/, 'Mérida'], [/^229/, 'Veracruz'], [/^228/, 'Xalapa'], [/^443/, 'Morelia'],
	[/^618/, 'Durango'], [/^492/, 'Zacatecas'], [/^771/, 'Pachuca'], [/^461/, 'Celaya'], [/^311/, 'Tepic'], [/^312/, 'Colima']
]
const CITIES = ['CDMX', 'CDMX', 'Guadalajara', 'Monterrey', 'Puebla', 'Querétaro', 'Toluca', 'León']
const METRO = new Set(['CDMX', 'Guadalajara', 'Monterrey'])
const TEAMS = ['América', 'América', 'América', 'Chivas', 'Chivas', 'Chivas', 'Cruz Azul', 'Cruz Azul', 'Pumas', 'Pumas', 'Tigres', 'Rayados', 'Toluca', 'Atlas', 'León', 'Santos', null, null]
const CITY_TEAMS = { Guadalajara: ['Chivas', 'Chivas', 'Atlas', 'América'], Monterrey: ['Tigres', 'Rayados', 'Tigres', 'Rayados', 'América'], Toluca: ['Toluca', 'Toluca', 'América'], León: ['León', 'León', 'Chivas'], Torreón: ['Santos', 'Santos', 'América'], Puebla: ['América', 'Puebla', 'Cruz Azul'], Querétaro: ['Querétaro', 'América', 'Chivas'] }
const JOBS = [
	{ m: 'enfermero', f: 'enfermera', at: 'el hospital', cat: 'salud', turno: true },
	{ m: 'maestro', f: 'maestra', at: 'la escuela', cat: 'escuela' },
	{ m: 'contador', f: 'contadora', at: 'el despacho', cat: 'oficina' },
	{ m: 'vendedor', f: 'vendedora', at: 'la tienda', cat: 'ventas' },
	{ m: 'chofer de DiDi', f: 'chofer de DiDi', at: 'la calle', cat: 'chofer' },
	{ m: 'ingeniero', f: 'ingeniera', at: 'la planta', cat: 'planta' },
	{ m: 'abogado', f: 'abogada', at: 'el despacho', cat: 'oficina' },
	{ m: 'cajero', f: 'cajera', at: 'el banco', cat: 'banco' },
	{ m: 'recepcionista', f: 'recepcionista', at: 'el consultorio', cat: 'oficina' },
	{ m: 'programador', f: 'programadora', at: 'la casa', cat: 'compu' },
	{ m: 'mecánico', f: 'mecánica', at: 'el taller', cat: 'taller' },
	{ m: 'estilista', f: 'estilista', at: 'la estética', cat: 'estetica' },
	{ m: 'cocinero', f: 'cocinera', at: 'el restaurante', cat: 'cocina' },
	{ m: 'doctor', f: 'doctora', at: 'el consultorio', cat: 'salud' },
	{ m: 'comerciante', f: 'comerciante', at: 'la tiendita', cat: 'negocio' },
	{ m: 'estudiante', f: 'estudiante', at: 'la uni', cat: 'uni' },
	{ m: 'diseñador', f: 'diseñadora', at: 'la agencia', cat: 'compu' },
	{ m: 'repartidor', f: 'repartidora', at: 'la ruta', cat: 'chofer' },
	{ m: 'auxiliar administrativo', f: 'auxiliar administrativa', at: 'la oficina', cat: 'oficina' },
	{ m: 'supervisor de almacén', f: 'supervisora de almacén', at: 'el almacén', cat: 'planta' }
]
const HOBBIES = ['correr', 'el gym', 'jugar fut', 'cocinar', 'ver series', 'los videojuegos', 'leer', 'andar en bici', 'pescar', 'bailar', 'las plantas', 'tocar la guitarra', 'el box', 'la natación']
const CARS = ['un Versa', 'un Aveo', 'un Jetta', 'un March', 'un Vento', 'una Tracker', 'un Spark', 'un Rio', 'una camioneta', 'un Tsuru']
const FOODS = ['los tacos al pastor', 'el pozole', 'las enchiladas', 'los chilaquiles', 'la birria', 'el mole', 'los tamales', 'la pizza', 'el sushi', 'las hamburguesas', 'los mariscos', 'las tortas ahogadas', 'la barbacoa', 'las flautas']
const MUSIC = ['banda', 'reguetón', 'rock en español', 'cumbias', 'corridos', 'pop', 'baladas', 'salsa']

const lifeCache = new Map()
function cityOf(phone) {
	const d = String(phone || '').replace(/\D/g, '')
	if (!d.startsWith('52')) return null
	const nat = d.replace(/^521?/, '').slice(-10)
	for (const [re, c] of LADA_CITY) if (re.test(nat)) return c
	return null
}
const schoolOf = age => (age <= 5 ? 'el kínder' : age <= 11 ? 'la primaria' : age <= 14 ? 'la secundaria' : 'la prepa')
/** La vida de cada número: estable para siempre (sale del id, su nombre y su lada) */
export function lifeOf(id, first, phone) {
	const key = `${id}:${first}:${phone}`
	const hit = lifeCache.get(key)
	if (hit) return hit
	const r = k => hash01(id, k)
	const hp = (arr, k) => arr[Math.floor(r(k) * arr.length)]
	const g = FEMALE.has(first) ? 'a' : 'o'
	const city = cityOf(phone) || hp(CITIES, 70)
	const job = hp(JOBS, 71)
	const married = r(72) < 0.55
	const pg = g === 'o' ? 'a' : 'o'
	const pname = hp(pg === 'a' ? WOMEN : MEN, 73)
	const pareja = married
		? { first: pname, g: pg, t: pg === 'a' ? 'mi esposa' : 'mi esposo', tu: pg === 'a' ? 'tu esposa' : 'tu esposo', su: pg === 'a' ? 'su esposa' : 'su esposo' }
		: r(74) < 0.4 ? { first: pname, g: pg, t: pg === 'a' ? 'mi novia' : 'mi novio', tu: pg === 'a' ? 'tu novia' : 'tu novio', su: pg === 'a' ? 'su novia' : 'su novio' } : null
	const nk = married ? (r(75) < 0.78 ? 1 + Math.floor(r(76) * 3) : 0) : r(75) < 0.12 ? 1 : 0
	const kids = []
	for (let i = 0; i < nk; i++) {
		const kg = r(80 + i) < 0.5 ? 'o' : 'a'
		const list = kg === 'o' ? KIDS_M : KIDS_F
		let k = Math.floor(r(100 + i) * list.length)
		while (kids.some(x => x.first === list[k])) k = (k + 1) % list.length
		const age = 3 + Math.floor(r(90 + i) * 14)
		kids.push({ first: list[k], g: kg, age, school: schoolOf(age), t: kg === 'o' ? 'mi hijo' : 'mi hija' })
	}
	kids.sort((a, b) => b.age - a.age)
	const sib = []
	for (let i = 0, n = Math.floor(r(110) * 3.3); i < n; i++) {
		const sg = r(111 + i) < 0.5 ? 'o' : 'a'
		const list = sg === 'o' ? MEN : WOMEN
		let k = Math.floor(r(115 + i) * list.length)
		while (list[k] === first || sib.some(x => x.first === list[k])) k = (k + 1) % list.length
		sib.push({ first: list[k], g: sg, t: sg === 'o' ? 'mi hermano' : 'mi hermana' })
	}
	const pr = r(122)
	const pet = pr < 0.42 ? (([n, pgg]) => ({ k: 'perro', name: n, g: pgg }))(hp(DOGS, 123)) : pr < 0.62 ? (([n, pgg]) => ({ k: 'gato', name: n, g: pgg }))(hp(CATS, 123)) : null
	const team = hp(CITY_TEAMS[city] || TEAMS, 124)
	const h1 = Math.floor(r(125) * HOBBIES.length)
	const h2 = (h1 + 1 + Math.floor(r(126) * (HOBBIES.length - 1))) % HOBBIES.length
	const car = r(127) < 0.55 ? hp(CARS, 128) : null
	const life = {
		id, first, g, city, metro: METRO.has(city),
		job: { t: g === 'o' ? job.m : job.f, at: job.at, cat: job.cat, turno: Boolean(job.turno) },
		pareja, kids, kid: kids[0] || null, mom: r(120) < 0.88, dad: r(121) < 0.7, sib,
		pet, team, hobby: [HOBBIES[h1], HOBBIES[h2]], car,
		transport: car ? 'el carro' : METRO.has(city) && r(129) < 0.6 ? 'el metro' : r(129) < 0.8 ? 'el camión' : 'Uber',
		food: hp(FOODS, 130), music: hp(MUSIC, 131), church: r(132) < 0.35, chatty: r(133)
	}
	lifeCache.set(key, life)
	if (lifeCache.size > 500) lifeCache.delete(lifeCache.keys().next().value)
	return life
}
/** Resumen de su vida para la ficha */
export function lifeSummary(l) {
	if (!l) return ''
	const parts = [`${l.job.t} en ${l.city}`]
	if (l.pareja) parts.push(`${l.pareja.t.replace('mi ', '')} ${l.pareja.first}`)
	if (l.kids.length) parts.push(l.kids.length === 1 ? `${l.kid.t.replace('mi ', '')} ${l.kid.first} (${l.kid.age})` : `${l.kids.length} hijos (${l.kids.map(k => k.first).join(', ')})`)
	if (l.pet) parts.push(`${l.pet.k} ${l.pet.name}`)
	if (l.team) parts.push(`le va ${teamAl(l.team)}`)
	parts.push(`le gusta ${l.hobby[0]}`)
	return parts.join(' · ')
}

// ---- Relación de familia y cómo se dicen ----
export function famRole(a, b) {
	const h = hash01(Math.min(a, b), Math.max(a, b), 79)
	return h < 0.45 ? 'primos' : h < 0.7 ? 'hermanos' : h < 0.85 ? 'cuñados' : 'tios'
}
const elderOf = (a, b) => (hash01(Math.min(a, b), Math.max(a, b), 81) < 0.5 ? Math.min(a, b) : Math.max(a, b))
// Cómo le dice «me» a «other» (a veces nada)
function addrOf(rel, me, other) {
	const o = other.g
	const h = hash01(Math.min(me.id, other.id), Math.max(me.id, other.id), 83)
	if (rel === 'familia') {
		const role = famRole(me.id, other.id)
		if (role === 'primos') return o === 'o' ? 'primo' : 'prima'
		if (role === 'hermanos') return o === 'o' ? (h < 0.5 ? 'carnal' : 'hermano') : (h < 0.5 ? 'manita' : 'hermana')
		if (role === 'cuñados') return o === 'o' ? 'cuñado' : 'cuñada'
		return elderOf(me.id, other.id) === other.id ? (o === 'o' ? 'tío' : 'tía') : (o === 'o' ? 'mijo' : 'mija')
	}
	if (rel === 'amigos') return h < 0.3 ? (o === 'o' ? 'compadre' : 'comadre') : h < 0.55 ? other.first : h < 0.75 ? (o === 'o' ? 'amigo' : 'amiga') : ''
	if (rel === 'conocidos') return h < 0.4 ? (o === 'o' ? 'vecino' : 'vecina') : other.first
	return other.first
}

// ---- Temporada (fechas de México) ----
const PARTS = new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric' })
const EASTER = { 2025: [4, 20], 2026: [4, 5], 2027: [3, 28], 2028: [4, 16], 2029: [4, 1], 2030: [4, 21], 2031: [4, 13] }
export function seasonOf(t = Date.now()) {
	const p = {}
	for (const x of PARTS.formatToParts(new Date(t))) p[x.type] = x.value
	const y = Number(p.year), m = Number(p.month), d = Number(p.day)
	const e = EASTER[y]
	const doy = Date.UTC(y, m - 1, d)
	const easter = e ? Date.UTC(y, e[0] - 1, e[1]) : 0
	return {
		y, m, d,
		navidad: m === 12 && d <= 24, posadas: m === 12 && d >= 14 && d <= 24, aguinaldo: m === 12 && d <= 20, findeanio: m === 12 && d >= 26,
		anionuevo: m === 1 && d <= 6, reyes: m === 1 && d <= 7, cuesta: (m === 1 && d >= 8) || (m === 2 && d <= 5), candelaria: (m === 1 && d >= 24) || (m === 2 && d <= 2),
		amor: m === 2 && d <= 14, semanasanta: Boolean(e) && doy >= easter - 10 * DAY && doy <= easter + 6 * DAY,
		madres: m === 5 && d <= 10, padres: m === 6 && d <= 21, verano: m === 7 || (m === 8 && d <= 15), regreso: (m === 8 && d >= 10) || (m === 9 && d <= 3),
		patrias: m === 9 && d <= 16, muertos: (m === 10 && d >= 20) || (m === 11 && d <= 2), buenfin: m === 11 && d >= 8 && d <= 20,
		liguilla: (m === 11 && d >= 20) || (m === 12 && d <= 15) || (m === 5 && d <= 25), quincena: (d >= 13 && d <= 16) || d >= 28 || d === 1,
		frio: m >= 11 || m <= 2, calor: m >= 4 && m <= 6, lluvias: m >= 6 && m <= 9
	}
}

// ---- Ayudas para los temas ----
const WDAYS = ['el domingo', 'el lunes', 'el martes', 'el miércoles', 'el jueves', 'el viernes', 'el sábado']
const fmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
/** «hoy», «mañana», «el jueves»… de un momento respecto a hoy */
function dayWord(ts, now, wd) {
	const days = Math.round((startOf(ts) - startOf(now)) / DAY)
	if (days === 0) return 'hoy'
	if (days === 1) return 'mañana'
	if (days === -1) return 'ayer'
	if (days === 2) return 'pasado mañana'
	if (days > 2 && days < 7) return WDAYS[(wd + days) % 7]
	if (days < -1 && days > -7) return WDAYS[((wd + days) % 7 + 7) % 7]
	return days > 0 ? 'la próxima semana' : 'la semana pasada'
}
const OFFSET = (() => { try { const s = new Date().toLocaleString('en-US', { timeZone: TZ }); return Date.now() - new Date(s).getTime() } catch { return 6 * 36e5 } })()
function startOf(ts) { const local = ts - OFFSET; return local - (((local % DAY) + DAY) % DAY) }

function ctxFor(x, A, B, extra = {}) {
	const c = {
		A, B, rel: x.rel, fam: x.fam, h: x.h, wd: x.wd, mo: x.mo, s: x.season, now: x.now,
		addrB: addrOf(x.rel, A, B), addrA: addrOf(x.rel, B, A), // cómo le dice A a B, y B a A
		pick, chance: p => Math.random() < p, int: irnd,
		price: (lo, hi, step = 50) => fmt(Math.round(rnd(lo, hi) / step) * step),
		day: off => (off === 1 ? 'mañana' : off === 2 && Math.random() < 0.4 ? 'pasado mañana' : WDAYS[(x.wd + off) % 7]),
		soon: () => c.day(irnd(1, 4)),
		when: ts => dayWord(ts, x.now, x.wd),
		hour: () => pick(['5', '6', '7', '8', '4', '5:30', '6:30']),
		...extra
	}
	return c
}

// ---- Árboles de diálogo ----
// Un nodo es: 'texto' | [texto, ...respuestas posibles] | { m: 'image'|'audio'|'card'|'location'|'contact', cap, fb } | null (termina).
// Las respuestas alternan de persona; un texto que empieza con «+» lo dice la misma persona (mensaje seguido).
// «@» = terminación del que habla (cansad@ → cansado/cansada) y «#» = del que escucha (¿andas ocupad#?).
// { w, n } = respuesta con peso.
const isWeighted = k => k && typeof k === 'object' && !Array.isArray(k) && 'n' in k && 'w' in k
function choose(kids) {
	const ws = kids.map(k => (isWeighted(k) ? k.w : 1))
	let r = Math.random() * ws.reduce((a, b) => a + b, 0)
	for (let i = 0; i < kids.length; i++) { r -= ws[i]; if (r <= 0) return isWeighted(kids[i]) ? kids[i].n : kids[i] }
	const last = kids[kids.length - 1]
	return isWeighted(last) ? last.n : last
}
function render(tree, c) {
	const out = []
	const walk = (node, sp, depth) => {
		if (node == null || depth > 30) return
		if (typeof node === 'function') node = node(c)
		if (node == null) return
		if (!Array.isArray(node)) node = [node]
		let [line, ...kids] = node
		let who = sp
		if (typeof line === 'string' && line[0] === '+') { line = line.slice(1); who = 1 - sp }
		else if (line && typeof line === 'object' && line.same) who = 1 - sp
		if (line != null && line !== '') out.push({ s: who, x: line })
		if (kids.length) walk(choose(kids), 1 - who, depth + 1)
	}
	walk(tree, 0, 0)
	return out
}
const G = /(\p{L})@/gu, L = /(\p{L})#/gu
function finalize(line, speaker, listener) {
	const fix = t => (typeof t === 'string' ? t.replace(G, `$1${speaker.g}`).replace(L, `$1${listener.g}`) : t)
	if (typeof line === 'string') return fix(line)
	const o = { media: line.m, caption: fix(line.cap), fallback: fix(line.fb || '{Ok|Va}') }
	if (line.card) o.card = line.card
	return o
}

// ---- Memoria: de qué hablaron, quién sabe qué y las historias de cada persona ----
export class TalkMemory {
	constructor(data) {
		const d = data && typeof data === 'object' ? data : {}
		this.pairs = d.pairs || {} // pareja → { tema: cuándo }
		this.kn = d.kn || {} // "persona:historia" → [paso que conoce, cuándo se enteró]
		this.sagas = Array.isArray(d.sagas) ? d.sagas : []
		this.past = d.past || {} // persona → historias recientes (para no repetirlas)
		this.nextSaga = d.nextSaga || {}
		this.seq = d.seq || 0
		this.day = d.day || null
		this.used = d.used || {}
		this.dirty = false
	}
	toJSON() {
		const now = Date.now()
		for (const [k, v] of Object.entries(this.pairs)) {
			for (const [t, at] of Object.entries(v)) if (now - at > 45 * DAY) delete v[t]
			if (!Object.keys(v).length) delete this.pairs[k]
		}
		const alive = new Set(this.sagas.map(s => String(s.id)))
		for (const k of Object.keys(this.kn)) if (!alive.has(k.split(':')[1])) delete this.kn[k]
		return { pairs: this.pairs, kn: this.kn, sagas: this.sagas, past: this.past, nextSaga: this.nextSaga, seq: this.seq, day: this.day, used: this.used }
	}
	rollDay(now) { const d = Math.floor(startOf(now) / DAY); if (this.day !== d) { this.day = d; this.used = {} } }
	topicAt(a, b, key) { return this.pairs[pk(a, b)]?.[key] || 0 }
	usedToday(key, now) { this.rollDay(now); return this.used[key] || 0 }
	// ¿A esa persona ya le llegó ese tema (de cualquiera de tus números) desde «since»?
	gotRecently(who, key, since) {
		const id = String(who)
		for (const [k, v] of Object.entries(this.pairs)) if ((v[key] || 0) > since && k.split(':').includes(id)) return true
		return false
	}
	known(who, sagaId) { return this.kn[`${who}:${sagaId}`]?.[0] ?? -1 }
	knownAt(who, sagaId) { return this.kn[`${who}:${sagaId}`]?.[1] || 0 }
	sagasOf(id) { return this.sagas.filter(s => s.o === id && !s.done) }
	note(a, b, keys, effects, now) {
		this.rollDay(now)
		const p = this.pairs[pk(a, b)] ||= {}
		for (const k of keys) { p[k] = now; this.used[k] = (this.used[k] || 0) + 1 }
		for (const e of effects || []) if (e.kind === 'know') this.kn[`${e.who}:${e.saga}`] = [e.st, now]
		this.dirty = true
	}
	// Avanza las historias y empieza nuevas (cada persona trae una o dos a la vez)
	tick(people, now) {
		let changed = false
		for (const s of this.sagas) {
			const def = SAGA_BY_KEY.get(s.k)
			if (!def) { s.done = true; continue }
			while (!s.done && now >= s.next) {
				if (s.st < def.states.length - 1) { s.st++; s.at = s.next; s.next = s.at + rnd(...def.dur[Math.min(s.st, def.dur.length - 1)]) * DAY }
				else s.done = true
				changed = true
			}
		}
		const ids = new Set(people.map(p => p.id))
		const before = this.sagas.length
		this.sagas = this.sagas.filter(s => !s.done && ids.has(s.o))
		if (this.sagas.length !== before) changed = true
		const season = seasonOf(now)
		for (const p of people) {
			if (!p.life) continue
			const act = this.sagas.filter(s => s.o === p.id)
			const want = hash01(p.id, Math.floor(now / (7 * DAY)), 7) < 0.55 ? 2 : 1
			if (act.length >= want || (this.nextSaga[p.id] || 0) > now) continue
			const recent = this.past[p.id] || []
			const opts = SAGAS.filter(d => !recent.includes(d.key) && !act.some(s => s.k === d.key) && (!d.need || d.need(p.life)) && (!d.season || d.season.some(k => season[k])))
			if (!opts.length) continue
			const tot = opts.reduce((n, d) => n + (d.w || 1) * (d.season ? 3 : 1), 0)
			let r = Math.random() * tot
			let def = opts[opts.length - 1]
			for (const d of opts) { r -= (d.w || 1) * (d.season ? 3 : 1); if (r <= 0) { def = d; break } }
			const helpers = { pick, int: irnd, price: (lo, hi, step = 50) => fmt(Math.round(rnd(lo, hi) / step) * step) }
			const s = { id: ++this.seq, k: def.key, o: p.id, st: 0, at: now, d: def.data ? def.data(p.life, helpers) : {} }
			s.next = now + rnd(...def.dur[0]) * DAY
			this.sagas.push(s)
			this.past[p.id] = [def.key, ...recent].slice(0, 10)
			this.nextSaga[p.id] = now + rnd(0.6, 2.2) * DAY
			changed = true
		}
		if (changed) this.dirty = true
	}
}

// ---- Elegir temas ----
function eligible(t, x, A, B, first) {
	if (t.rel && !t.rel.includes(x.rel)) return false
	if (first && t.open === false) return false
	if (!first && t.mid === false) return false
	if (t.when && !t.when.some(w => x.mo[w])) return false
	if (t.not && t.not.some(w => x.mo[w])) return false
	if (x.mo.late && !t.late && !t.when?.includes('late')) return false
	if (t.season && !t.season.some(k => x.season[k])) return false
	if (t.fam && (x.rel !== 'familia' || !t.fam.includes(x.fam))) return false
	if (t.need) { try { if (!t.need({ A, B, rel: x.rel, fam: x.fam, s: x.season, mo: x.mo, h: x.h, wd: x.wd })) return false } catch { return false } }
	return true
}
function topicWeight(t, x, used) {
	let w = t.w ?? 1
	if (t.when) w *= 1.5
	if (t.season) w *= 2.4
	const last = x.mem.topicAt(x.a.id, x.b.id, t.key)
	if (last) { const days = (x.now - last) / DAY; w *= days < 12 ? 0.015 : days < 30 ? 0.25 : 0.7 }
	w /= 1 + 0.6 * x.mem.usedToday(t.key, x.now)
	const cat = t.key.split(':')[0]
	if (used.some(k => k.split(':')[0] === cat)) w *= 0.05
	return w
}
function chooseTopic(x, side, first, used) {
	const A = side === 0 ? x.a : x.b, B = side === 0 ? x.b : x.a
	const cands = []
	for (const t of ALL_TOPICS) {
		if (used.includes(t.key) || !eligible(t, x, A.life, B.life, first)) continue
		const w = topicWeight(t, x, used)
		if (w > 0) cands.push({ w, key: t.key, tree: t.tree, A, B })
	}
	// (de madrugada no se cuentan historias)
	if (!x.mo.late) {
	// Sus historias: lo que le pasa a A y B no sabe (o sabe solo el principio)
	for (const s of x.mem.sagasOf(A.id)) {
		const def = SAGA_BY_KEY.get(s.k)
		if (!def || (def.rel && !def.rel.includes(x.rel)) || used.includes(`saga:${s.k}`)) continue
		const kn = x.mem.known(B.id, s.id)
		if (kn >= s.st) continue
		const st = def.states[s.st]
		const tree = kn >= 0 && st.upd ? st.upd : st.tell
		if (!tree) continue
		const fresh = x.now - s.at < 1.5 * DAY
		cands.push({ w: (fresh ? 3.4 : 1.3) * (kn >= 0 ? 1.4 : 1), key: `saga:${s.k}`, tree, A, B, saga: s, effects: [{ kind: 'know', who: B.id, saga: s.id, st: s.st }] })
	}
	// Lo que A sabe de B y pregunta cómo va («¿ya quedó tu carro?»)
	for (const s of x.mem.sagasOf(B.id)) {
		const def = SAGA_BY_KEY.get(s.k)
		if (!def || used.includes(`saga:${s.k}`)) continue
		const kn = x.mem.known(A.id, s.id)
		if (kn < 0) continue
		if (kn >= s.st && x.now - x.mem.knownAt(A.id, s.id) < 1.2 * DAY) continue
		const st = def.states[s.st]
		if (!st.ask) continue
		cands.push({ w: 2.6, key: `saga:${s.k}`, tree: st.ask, A, B, saga: s, effects: [{ kind: 'know', who: A.id, saga: s.id, st: s.st }] })
	}
	// «¿Qué cuentas?» y B le cuenta lo suyo (no dos veces en la misma charla ni si ya platicaron hoy)
	if ((!first || Math.random() < 0.5) && !x.newsAsked && !(x.gapDays != null && x.gapDays < 0.5)) {
		for (const s of x.mem.sagasOf(B.id)) {
			const def = SAGA_BY_KEY.get(s.k)
			if (!def || (def.rel && !def.rel.includes(x.rel)) || used.includes(`saga:${s.k}`) || x.mem.known(A.id, s.id) >= 0) continue
			const tell = def.states[s.st].tell
			if (!tell) continue
			cands.push({ w: 1.2, key: `saga:${s.k}`, news: true, tree: tell, A, B, saga: s, effects: [{ kind: 'know', who: A.id, saga: s.id, st: s.st }] })
		}
	}
	}
	if (!cands.length) return null
	let r = Math.random() * cands.reduce((n, k) => n + k.w, 0)
	for (const k of cands) { r -= k.w; if (r <= 0) return k }
	return cands[cands.length - 1]
}
const NEWS_Q = ['¿Qué cuentas? ¿Novedades?', '¿Qué me cuentas?', '¿Y qué tal todo? ¿Qué hay de nuevo?', '¿Cómo vas? ¿Qué hay de nuevo?', '¿Qué ha sido de tu vida?']
// Pasa los renglones de un tema (A/B del tema) a la charla (0 = quien empezó la charla)
function topicLines(sel, x, side) {
	if (sel.news) {
		// B cuenta lo suyo: el árbol de la historia se arma con B como dueño y luego se voltea
		const c = ctxFor(x, sel.B, sel.A, { d: sel.saga.d, saga: sel.saga, O: sel.B.life })
		const items = render(sel.tree, c).map(it => ({ s: 1 - it.s, x: finalize(it.x, it.s === 0 ? sel.B.life : sel.A.life, it.s === 0 ? sel.A.life : sel.B.life) }))
		return [{ s: side, x: pick(NEWS_Q) }, ...items.map(it => ({ s: side ^ it.s, x: it.x }))]
	}
	const owner = sel.saga ? (sel.saga.o === sel.A.id ? sel.A.life : sel.B.life) : null
	const c = ctxFor(x, sel.A.life, sel.B.life, sel.saga ? { d: sel.saga.d, saga: sel.saga, O: owner } : {})
	return render(sel.tree, c).map(it => ({ s: side ^ it.s, x: finalize(it.x, it.s === 0 ? sel.A.life : sel.B.life, it.s === 0 ? sel.B.life : sel.A.life) }))
}

const GREET_M = ['Buenos días', 'Buen día', 'Hola', 'Qué onda', 'Holaa', 'Buenas']
const GREET_A = ['Buenas tardes', 'Buenas', 'Hola', 'Qué onda', 'Qué tal', 'Holi']
const GREET_N = ['Buenas noches', 'Hola', 'Qué onda', 'Buenas']
// Cambio de tema: en mensaje aparte («Oye» y luego lo demás) o en el mismo («Por cierto, ¿ya…?»)
const BRIDGE = ['Oye', 'Oye', 'Por cierto', 'Oye, otra cosa', 'Ah, oye', 'Ah, por cierto', 'Oye, una cosa', 'Ah, se me olvidaba', 'Oye, ¿sabes qué?']
const BRIDGE_IN = ['Oye,', 'Por cierto,', 'Ah, y', 'Y oye,']
const CASUAL = /^(Qué onda|Holaa|Holi)$/
const lowerOne = t => t.replace(/^([¿¡]?)(\p{Lu})(\p{Ll})/u, (m, a, b, c2) => a + b.toLowerCase() + c2)
// (si empieza con variantes {A|B|C}, a todas)
function lowerFirst(t) {
	if (t[0] !== '{') return lowerOne(t)
	let d = 0, end = -1
	for (let i = 0; i < t.length; i++) { if (t[i] === '{') d++; else if (t[i] === '}' && --d === 0) { end = i; break } }
	if (end < 0) return lowerOne(t)
	const opts = []
	let dd = 0, last = 1
	for (let i = 1; i < end; i++) { if (t[i] === '{') dd++; else if (t[i] === '}') dd--; else if (t[i] === '|' && dd === 0) { opts.push(t.slice(last, i)); last = i + 1 } }
	opts.push(t.slice(last, end))
	return `{${opts.map(lowerOne).join('|')}}${t.slice(end + 1)}`
}
function greetFor(x, me, other) {
	let list = x.h >= 5 && x.h < 12 ? GREET_M : x.h < 19 && x.h >= 12 ? GREET_A : GREET_N
	if (x.rel === 'conocidos') list = list.filter(g => !CASUAL.test(g)) // al vecino o a la de la tienda, sin «qué onda»
	// Cada quien saluda casi siempre igual
	const fav = list[Math.floor(hash01(me.id, 91) * list.length)]
	let g = Math.random() < 0.6 ? fav : pick(list)
	const addr = addrOf(x.rel, me, other)
	if (addr && Math.random() < (x.rel === 'familia' ? 0.6 : 0.35)) g += ` ${addr}`
	return g
}

/**
 * Arma una charla 1 a 1 entre a (empieza) y b.
 * x: { a: {id, life}, b: {id, life}, rel, fam, h, wd, mo, season, mem, now, gapDays, hot, nuevo: 'a' | 'b' (cuál se acaba de vincular), express }
 * Devuelve { lines, who (0 = a, 1 = b), keys, effects }
 */
export function buildConvo(x) {
	const lines = [], who = [], keys = [], effects = []
	const push = (s, line) => {
		const i = lines.length - 1
		if (i >= 0 && who[i] === s && typeof line === 'string' && line[0] !== '~' && typeof lines[i] === 'string' && lines[i].split('||').length < 3) { lines[i] += `||${line}`; return }
		lines.push(line)
		who.push(s)
	}
	// Primera vez que hablan: «te escribo de mi número nuevo»
	// (si el otro es el que se acaba de vincular, el saludo es al revés: «me pasaron tu número nuevo»)
	if (x.gapDays == null && (x.express || Math.random() < 0.85)) {
		const set = x.nuevo === 'b' ? WELCOME : FIRST_CONTACT
		const fc = set[x.rel] || set.amigos
		const c = ctxFor(x, x.a.life, x.b.life)
		for (const it of render(pick(fc), c)) push(it.s, finalize(it.x, it.s === 0 ? x.a.life : x.b.life, it.s === 0 ? x.b.life : x.a.life))
		keys.push('saludo:primera')
		if (x.express || x.rel === 'trabajo' || x.rel === 'conocidos' || Math.random() < 0.5) return { lines, who, keys, effects }
	}
	const chat = (x.a.life.chatty + x.b.life.chatty) / 2
	// (con poco cupo, un solo tema)
	// (con mucho cupo, «more», platican de más cosas)
	const more = x.more || 0
	const nTopics = x.short ? 1 : 1 + (Math.random() < (x.hot ? 0.6 : 0.34 + chat * 0.2 + 0.25 * more) ? 1 : 0) + (Math.random() < (x.hot ? 0.3 : 0.06 + chat * 0.08 + 0.25 * more) ? 1 : 0) + (Math.random() < 0.15 * more ? 1 : 0)
	for (let k = 0; k < nTopics && lines.length < 20; k++) {
		const first = k === 0 && !lines.length
		// Saca el siguiente tema casi siempre quien recibió el último mensaje (por turnos, como en un chat real)
		const side = first ? 0 : who.length && Math.random() < 0.75 ? 1 - who[who.length - 1] : Math.random() < 0.5 ? 0 : 1
		const sel = chooseTopic(x, side, first, keys)
		if (!sel) break
		let items = topicLines(sel, x, side)
		if (!items.length) continue
		if (sel.news) x.newsAsked = true
		const it0 = items[0]
		if (first && typeof it0.x === 'string' && !sel.key.startsWith('saludo:')) {
			// Saludo: a veces en el mismo mensaje, a veces esperan respuesta, a veces directo al tema.
			// Con quien platicas seguido casi nunca saludas (vas directo); con quien hace días no, más.
			const gd = x.gapDays
			const r = Math.random()
			const formal = x.rel === 'trabajo' || x.rel === 'conocidos'
			const pGreet = gd == null ? 0.7 : gd < 0.3 ? 0.03 : gd < 1.5 ? (formal ? 0.35 : 0.15) : gd < 4 ? (formal ? 0.55 : 0.35) : (formal ? 0.7 : 0.5)
			if (gd != null && gd > 12 && r < 0.6) {
				push(it0.s, `{¡Hola|¡Qué onda|¡Qué milagro} ${addrOf(x.rel, it0.s === 0 ? x.a.life : x.b.life, it0.s === 0 ? x.b.life : x.a.life) || ''}{!| 👋}`.replace(' !', '!').replace('  ', ' '))
				push(1 - it0.s, '{¡Hola!|¡Qué onda!|¡Hola, qué milagro!} {¿Cómo has estado?|Hace mucho que no sabía de ti|¿Qué ha sido de tu vida?}')
				push(it0.s, '{Bien, gracias, aquí echándole ganas|Todo bien, con mucho trabajo|Bien, ya sabes, lo de siempre} {jaja|🙌|}')
			} else if (r < pGreet * 0.6) {
				it0.x = `${greetFor(x, it0.s === 0 ? x.a.life : x.b.life, it0.s === 0 ? x.b.life : x.a.life)}||${it0.x}`
			} else if (r < pGreet) {
				push(it0.s, `${greetFor(x, it0.s === 0 ? x.a.life : x.b.life, it0.s === 0 ? x.b.life : x.a.life)}{ 👋|}`)
				const backs = ['Hola, dime', '¡Hola! ¿Cómo estás?', 'Buenas, ¿qué pasó?', 'Qué onda 👋', 'Qué pasó, dime', 'Hola 👋', '¡Qué onda! ¿Cómo estás?', 'Buenas 👋', 'Hola, ¿qué pasó?', '¿Qué pasó?', 'Dime 👀']
				const back = pick(x.rel === 'conocidos' ? backs.filter(b => !/onda/.test(b)) : backs)
				push(1 - it0.s, back)
				// Si le preguntó cómo está, primero contesta y luego saca el tema
				if (back.includes('Cómo estás') && typeof it0.x === 'string') it0.x = `{Bien, gracias|Muy bien|Todo bien, gracias} {😊|🙌|}||${it0.x}`
			}
		} else if (!first && typeof it0.x === 'string') {
			// Cambio de tema: con «Oye…» o directo, y a veces un rato después (como cuando vuelves al chat)
			const later = Math.random() < 0.3
			const r = Math.random()
			// (seguido, casi siempre con «Oye…»; un rato después, muchas veces directo)
			if (r < (later ? 0.35 : 0.5)) it0.x = `{${BRIDGE.join('|')}}||${lowerFirst(it0.x)}`
			else if (r < (later ? 0.5 : 0.9)) it0.x = `${pick(BRIDGE_IN)} ${lowerFirst(it0.x)}`
			if (later) it0.x = `~${it0.x}`
		}
		for (const it of items) push(it.s, it.x)
		keys.push(sel.key)
		if (sel.effects) effects.push(...sel.effects)
	}
	if (!lines.length) return null
	// Despedida (pocas veces: en la vida real casi todas las charlas solo se quedan ahí; de noche sí se dan las buenas noches)
	const night = x.h >= 21 || x.h < 3
	if (lines.length >= 3 && lines.length <= 13 && Math.random() < (night ? 0.38 : 0.2)) {
		const closer = 1 - who[who.length - 1]
		if (night) { push(closer, '{Bueno, ya me voy a dormir|Ya me voy a acostar, mañana me levanto temprano|Bueno, ya me dio sueño} {😴|🌙|}'); push(1 - closer, '{Descansa|Que descanses|Buenas noches|Sale, descansa} {😴|🌙|🙌|}') }
		else {
			push(closer, pick(['{Bueno, te dejo|Va, te dejo}, {tengo que seguir con el trabajo|voy a hacer de comer|ya me están hablando|voy a seguir con lo mío} {😅|}', '{Va, luego platicamos|Sale, luego hablamos|Bueno, al rato te escribo} {👋|}', '{Bueno, ahí nos vemos|Va, cuídate mucho} {🙌|}']))
			if (Math.random() < 0.75) push(1 - closer, '{Va|Sale|Ok|Va, cuídate} {👋|🙌|😊|}')
		}
	}
	return { lines, who, keys, effects }
}

/** Un solo mensaje para quien todavía no contesta (recién vinculado): saludos que no necesitan respuesta */
export function buildOneShot(x) {
	const c = ctxFor(x, x.a.life, x.b.life)
	const pool = ONE_SHOT.filter(t => (!t.when || t.when.some(w => x.mo[w])) && (!t.not || !t.not.some(w => x.mo[w])) && (!t.season || t.season.some(k => x.season[k])) && (!t.rel || t.rel.includes(x.rel)) && (!t.fresh || x.freshB))
	// Sin repetir: lo que ya le mandó a esa persona (en dos semanas) casi nunca; lo que otro de tus números ya le mandó estos
	// días, poco (que no le lleguen dos «abrígate» iguales); y lo que hoy ya se usó con otros, menos
	const all = pool.length ? pool : ONE_SHOT, m = x.mem
	const unused = m ? all.filter(t => m.topicAt(x.a.id, x.b.id, t.key) <= x.now - 14 * DAY) : all
	const list = unused.length ? unused : all
	const w = t => (m && m.gotRecently(x.b.id, t.key, x.now - 3 * DAY) ? 0.1 : 1) / (1 + 0.5 * (m ? m.usedToday(t.key, x.now) : 0))
	let r = Math.random() * list.reduce((n, k) => n + w(k), 0), t = list[list.length - 1]
	for (const k of list) { r -= w(k); if (r <= 0) { t = k; break } }
	const out = render(t.tree, c).filter(it => it.s === 0).slice(0, 1)
	if (!out.length) return null
	return { lines: [finalize(out[0].x, x.a.life, x.b.life)], who: [0], keys: [t.key], effects: [] }
}

/**
 * Charla en un grupo. x: { people: [{id, life}] (3–5, el primero empieza), kind, h, wd, mo, season, mem, now }
 * Devuelve { lines, who (índice en people), key }
 */
export function buildGroup(x) {
	const pool = GROUP_TALK.filter(t => (!t.kind || t.kind.includes(x.kind)) && (!t.when || t.when.some(w => x.mo[w])) && (!t.not || !t.not.some(w => x.mo[w])) && (!t.season || t.season.some(k => x.season[k])))
	const w = t => (t.w ?? 1) * (t.season ? 2.5 : 1) * (t.when ? 1.4 : 1) / (1 + 0.8 * x.mem.usedToday(`g:${t.key}`, x.now)) * ((x.mem.pairs[`g:${x.gid}`]?.[t.key] || 0) > x.now - 10 * DAY ? 0.03 : 1)
	let r = Math.random() * pool.reduce((n, t) => n + w(t), 0)
	let t = pool[pool.length - 1]
	for (const k of pool) { r -= w(k); if (r <= 0) { t = k; break } }
	if (!t) return null
	const P = x.people.map(p => p.life)
	const g = { P, n: P.length, kind: x.kind, h: x.h, wd: x.wd, mo: x.mo, s: x.season, pick, chance: p => Math.random() < p, int: irnd, price: (lo, hi, step = 50) => fmt(Math.round(rnd(lo, hi) / step) * step), day: off => (off === 1 ? 'mañana' : WDAYS[(x.wd + off) % 7]) }
	const rows = t.lines(g)
	const lines = [], who = []
	for (const [role, text] of rows) {
		if (text == null || text === '') continue
		const i = Math.min(role, P.length - 1)
		const sp = P[i], ls = P[(i + 1) % P.length]
		const line = finalize(text, sp, ls)
		const k = lines.length - 1
		if (k >= 0 && who[k] === i && typeof line === 'string' && typeof lines[k] === 'string') { lines[k] += `||${line}`; continue }
		lines.push(line)
		who.push(i)
	}
	if (lines.length < 2) return null
	return { lines, who, key: t.key }
}
/** Anota que en ese grupo ya se usó ese tema */
export function noteGroup(mem, gid, key, now) {
	mem.rollDay(now)
	const p = mem.pairs[`g:${gid}`] ||= {}
	p[key] = now
	mem.used[`g:${key}`] = (mem.used[`g:${key}`] || 0) + 1
	mem.dirty = true
}
/** Nombre corto de cada historia (para la ficha del número) */
export const SAGA_LABEL = {
	carro: 'Se le descompuso el carro', entrevista: 'Tiene entrevista de trabajo', mudanza: 'Se cambia de casa', dieta: 'Empezó una dieta',
	enfermo: 'Se enfermó', 'mascota-nueva': 'Quiere adoptar una mascota', examen: 'Tiene un examen', boda: 'Tiene una fiesta',
	celular: 'Problemas con su celular', remodelacion: 'Arregla su casa', viaje: 'Se va de viaje', venta: 'Está vendiendo algo',
	festival: 'Festival en la escuela de su hijo', 'mama-salud': 'Su mamá anda mal de salud', tramite: 'Anda en un trámite',
	gym: 'Entró al gym', aparato: 'Se le descompuso un aparato', negocio: 'Quiere empezar a vender algo', 'final-fut': 'Juega una final de fut',
	sobrino: 'Va a tener un sobrino', aguinaldo: 'Espera el aguinaldo', 'posada-org': 'Organiza la posada'
}
export const TALK_STATS = { topics: ALL_TOPICS.length, sagas: SAGAS.length, groups: GROUP_TALK.length }
// Solo para pruebas
export const _test = { render, finalize, ctxFor, eligible, ALL_TOPICS, SAGAS, GROUP_TALK, ONE_SHOT, FIRST_CONTACT, WELCOME }
