import { readFileSync } from 'node:fs'

// Español escrito con prisa: qué palabras existen, cómo suenan y cuál quisieron poner.
// Lo usan el corrector (tus mensajes) y el que entiende las respuestas de los clientes.
// datos/palabras.txt: 1.ª línea = palabras de cobranza (las más usadas primero); 2.ª = las demás del español, por frecuencia; 3.ª = más verbos.

const [COBRANZA, COMUNES, VERBOS] = readFileSync(new URL('./datos/palabras.txt', import.meta.url), 'utf8').split('\n').map(l => l.split(' ').filter(Boolean))

export const plano = w => w.toLowerCase().normalize('NFD').replace(/[̀-̂̄-ͯ]/g, '').replace(/̃/g, '').replace(/ñ/g, 'n')
/** Cómo suena: «depocito» y «depósito» dan lo mismo */
export const sonido = w => plano(w)
	.replace(/ch/g, '1').replace(/h/g, '').replace(/qu(?=[ei])/g, 'k').replace(/q/g, 'k').replace(/gu(?=[ei])/g, '2').replace(/g(?=[ei])/g, 'j').replace(/2/g, 'g')
	.replace(/c(?=[ei])/g, 's').replace(/c/g, 'k').replace(/z/g, 's').replace(/v/g, 'b').replace(/ll/g, 'y').replace(/x(?=[pct])/g, 's').replace(/n(?=[pb])/g, 'm')
	.replace(/(.)\1+/g, '$1')

// Un punto solo cierra la frase si después hay un espacio, y nunca el de «Lic. Pérez» ni el de «5 p.m. en la tienda»:
// los montos con centavos, los correos y los enlaces van enteros
const ABREVIADO = /(?:^|[^\p{L}])(?:lic|ing|dra?|arq|prof|av|col|n[uú]m|sra?|srta)\.$/iu, HORA = /\d\s?[ap]\.\s?m\.$/i
export function oraciones(linea) {
	const out = []
	for (const x of String(linea).trim().split(/(?<=[.!?…])\s+/)) {
		const ult = out.at(-1)
		if (ult && (ABREVIADO.test(ult) || (HORA.test(ult) && !/^[¿¡]?\p{Lu}/u.test(x)))) out[out.length - 1] += ' ' + x
		else if (x) out.push(x)
	}
	return out
}

// Abreviaturas y faltas que también son otra palabra (no se pueden deducir solas)
export const ABREV = {
	__proto__: null, q: 'que', qdamos: 'quedamos', kedamos: 'quedamos', qdo: 'quedó', qda: 'queda', qdó: 'quedó', k: 'que', ke: 'que', qe: 'que', xq: 'porque', pq: 'porque', porq: 'porque', xk: 'porque', xke: 'porque', xque: 'porque', x: 'por', d: 'de', pa: 'para', pal: 'para el', pra: 'para', dnd: 'donde',
	tmb: 'también', tb: 'también', tmbn: 'también', tambn: 'también', tanbien: 'también', xfa: 'por favor', xfavor: 'por favor', porfa: 'por favor', porfas: 'por favor', porfavor: 'por favor', pls: 'por favor', plis: 'por favor', pf: 'por favor',
	ntp: 'no te preocupes', msj: 'mensaje', msjs: 'mensajes', msg: 'mensaje', bn: 'bien', vien: 'bien', grax: 'gracias', grs: 'gracias', graxias: 'gracias', ola: 'hola', aki: 'aquí', aver: 'a ver', haver: 'a ver', osea: 'o sea', nose: 'no sé', enserio: 'en serio',
	apesar: 'a pesar', nomas: 'nomás', namas: 'nada más', tqm: 'te quiero mucho', vdd: 'verdad', dnro: 'dinero', cta: 'cuenta', trans: 'transferencia', transf: 'transferencia', depo: 'depósito', qna: 'quincena', sem: 'semana', num: 'número', tel: 'teléfono',
	toy: 'estoy', ta: 'está', tas: 'estás', tan: 'tan', tngo: 'tengo', tiens: 'tienes', orita: 'ahorita', horita: 'ahorita', aorita: 'ahorita', aurita: 'ahorita', ahurita: 'ahorita', oi: 'hoy', oy: 'hoy', hoi: 'hoy', lla: 'ya', yaa: 'ya',
	boy: 'voy', bas: 'vas', ba: 'va', bamos: 'vamos', aller: 'ayer', ayr: 'ayer', page: 'pague', pge: 'pague', asta: 'hasta', aser: 'hacer', acer: 'hacer', haser: 'hacer', asen: 'hacen', ase: 'hace', ago: 'hago', aga: 'haga', agan: 'hagan', ise: 'hice', hise: 'hice', iso: 'hizo', izo: 'hizo',
	echo: 'hecho', ay: 'hay', ai: 'ahí', aya: 'haya', devo: 'debo', deve: 'debe', deven: 'deben', devia: 'debía', ud: 'usted', uds: 'ustedes', uste: 'usted', sr: 'señor', sra: 'señora', srta: 'señorita', sñor: 'señor', biernes: 'viernes', vier: 'viernes', mierc: 'miércoles', sab: 'sábado',
	mnna: 'mañana', mnn: 'mañana', mna: 'mañana', manna: 'mañana', manana: 'mañana', mñn: 'mañana', mñna: 'mañana', tiket: 'ticket', tikect: 'ticket', tiquet: 'ticket', tikets: 'tickets', weno: 'bueno', wenas: 'buenas', wenos: 'buenos', bno: 'bueno', buens: 'buenas', cdo: 'cuando', cnd: 'cuando', kien: 'quién', nesecito: 'necesito', nesesito: 'necesito', necesit: 'necesito', ocupo: 'necesito',
	aunq: 'aunque', aunke: 'aunque', aunk: 'aunque', porke: 'porque', pork: 'porque', algn: 'alguien', ntc: 'no te creas', qedo: 'quedó', entons: 'entonces', entonc: 'entonces', ntonces: 'entonces', pes: 'pues', pos: 'pues', pss: 'pues', ps: 'pues', deme: 'deme', fabor: 'favor', arto: 'harto', arta: 'harta', asia: 'hacia', abeces: 'a veces', aveces: 'a veces', atravez: 'a través', travajo: 'trabajo', chamba: 'chamba', quenta: 'cuenta', cuneta: 'cuenta', cuanta: 'cuánta', dispoible: 'disponible', resivo: 'recibo', cel: 'celular', whats: 'WhatsApp', wats: 'WhatsApp', watsap: 'WhatsApp', whatsap: 'WhatsApp', pf: 'por favor'
}

Object.assign(ABREV, { deselo: 'déselo', desela: 'désela', deselos: 'déselos', daselo: 'dáselo', dasela: 'dásela', demelo: 'démelo', demela: 'démela', damelo: 'dámelo', damela: 'dámela', dimelo: 'dímelo', diselo: 'díselo', leelo: 'léelo', vealo: 'véalo', veala: 'véala', oigame: 'óigame', oyeme: 'óyeme' })
// «Me confundi», «le atendi»: lo que uno hizo, no lo que hizo otro («confundió»)
for (const w of 'abri acudi agradeci apareci asisti atendi cai comparti comprendi confundi conoci consegui converti corregi crei cumpli decidi despedi devolvi dividi elegi entendi escribi exigi imprimi insisti lei movi ofreci parti pedi perdi permiti preferi prometi recibi repeti resolvi respondi sali segui senti servi subi sugeri vendi volvi'.split(' ')) ABREV[w] ||= w.slice(0, -1) + 'í'

const PESO = new Map()   // palabra → qué tan probable es (las de cobranza pesan más)
VERBOS.concat('descuentas descuentan descuente descuenten atiendes atiendas resuelves resuelvas requiero requiera corrija corrijan agradezca aparezco venza venzan convenzo convenza supervisora supervisoras contadora cobradora gestora asesora encargada licenciada abogada promotora ejecutiva rehúso rehúsa rehúsan mareado mareada'.split(' ')).forEach(w => PESO.set(w, -1))
COMUNES.forEach((w, i) => PESO.set(w, 4 - Math.log10(i + 10)))
COBRANZA.forEach((w, i) => PESO.set(w, 7 - Math.log10(i + 10)))
const DE_COBRANZA = new Set(COBRANZA)
const porPlano = new Map(), porSonido = new Map(), porInicial = new Map()
for (const [w, p] of PESO) {
	const l = plano(w), s = sonido(w)
	if (!(PESO.get(porPlano.get(l)) >= p)) porPlano.set(l, w)
	if (!(PESO.get(porSonido.get(s)) >= p)) porSonido.set(s, w)
}
for (const w of COBRANZA) if (w.length > 3) { const k = sonido(w)[0]; porInicial.has(k) ? porInicial.get(k).push(w) : porInicial.set(k, [w]) }
export const existe = w => PESO.has(w.toLowerCase())
export const deCobranza = w => DE_COBRANZA.has(w.toLowerCase())
/** La forma con acento más usada: «numero» → «número» */
export const conAcento = w => porPlano.get(plano(w)) || null

const CERCA = { q: 'wa', w: 'qes', e: 'wrsd', r: 'etdf', t: 'ryfg', y: 'tugh', u: 'yihj', i: 'uojk', o: 'ipkl', p: 'olñ', a: 'qsz', s: 'adwzx', d: 'sfecx', f: 'dgrcv', g: 'fhtvb', h: 'gjybn', j: 'hkunm', k: 'jlim', l: 'kop', z: 'xsa', x: 'zcsd', c: 'xvdf', v: 'cbfg', b: 'vngh', n: 'bmhj', m: 'njk' }
/** Qué tan lejos está una palabra de otra, contando teclas vecinas y letras cambiadas de lugar */
export function distancia(a, b, tope = 3) {
	if (Math.abs(a.length - b.length) > tope) return 9
	let p2 = null, p = Array.from({ length: b.length + 1 }, (_, j) => j * 0.9)
	for (let i = 1; i <= a.length; i++) {
		const f = [i * 0.9]; let min = f[0]
		for (let j = 1; j <= b.length; j++) {
			const x = a[i - 1], y = b[j - 1]
			f[j] = Math.min(p[j] + (x === a[i - 2] ? 0.4 : 0.9), f[j - 1] + (y === b[j - 2] ? 0.4 : 0.9), p[j - 1] + (x === y ? 0 : CERCA[x]?.includes(y) ? 0.7 : 1))
			if (p2 && x === b[j - 2] && a[i - 2] === y) f[j] = Math.min(f[j], p2[j - 2] + 0.6)
			if (f[j] < min) min = f[j]
		}
		if (min > tope) return 9
		p2 = p; p = f
	}
	return p[b.length]
}

const visto = new Map()
/** La palabra que quisieron escribir, o la misma si ya existe o no se parece a ninguna. `cliente` = solo interesa entender (se arriesga más). */
export function arregla(w, cliente = false) {
	const low = w.toLowerCase(), k = (cliente ? '1' : '0') + low
	if (visto.has(k)) return visto.get(k)
	const r = busca(low, cliente)
	if (visto.size > 20000) visto.clear()
	visto.set(k, r); return r
}
// Verbos con pronombre pegado: «marcarle», «mandarselo» → «mandárselo», «confirmeme» → «confírmeme»
const PEGADO = '(?:me|te|se|nos)?(?:lo|la|los|las|le|les)|me|te|se|nos'
const INFINITIVO = new RegExp(`^(\\p{L}+)([aei])r(${PEGADO})$`, 'u'), GERUNDIO = new RegExp(`^(\\p{L}*?)(a|ie|ye)ndo(${PEGADO})$`, 'u'), IMPERATIVO = new RegExp(`^(\\p{L}{3,}?[ae]n?)(${PEGADO})$`, 'u')
const TILDE = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú' }, DOS = /^(me|te|se|nos)(lo|la|los|las|le|les)$/
function pegado(w) {
	let m = INFINITIVO.exec(w)
	if (m && PESO.has(m[1] + m[2] + 'r')) return m[1] + (DOS.test(m[3]) ? TILDE[m[2]] : m[2]) + 'r' + m[3]
	m = GERUNDIO.exec(w)
	if (m && (PESO.has(m[1] + m[2] + 'ndo') || formas(m[1] + m[2] + 'ndo').length)) return m[1] + m[2].replace(/[ae]$/, v => TILDE[v]) + 'ndo' + m[3]
	m = IMPERATIVO.exec(w)
	if (!m) return null
	const son = formas(m[1]), hiato = son.find(x => /[íú][ae]n?$/.test(x))
	if (hiato) return hiato + m[2]   // «envíe» → «envíemela»
	if (!PESO.has(m[1]) && !son.length) return null
	const v = [...m[1].matchAll(/(?<=[qg])u(?=[ei])|[aeo]?[iu]?[aeo][iu]?|[iu]/g)].filter(x => !/^u$/.test(x[0]) || !/[qg]/.test(m[1][x.index - 1] || '')).at(-2)
	if (!v) return null
	const k = v.index + Math.max(0, v[0].search(/[aeo]/))
	return m[1].slice(0, k) + TILDE[m[1][k]] + m[1].slice(k + 1) + m[2]
}
// Formas de los verbos regulares: «confirmaría», «depositando» o «revisemos» existen aunque la lista de palabras no las traiga
const FIN = {
	ar: 'o as a amos an aste ó aron aba abas ábamos aban ando ado ada ados adas aré arás ará aremos arán aría arías aríamos arían ara aras áramos aran',
	'ar ': 'e é es emos en',
	er: 'o es e emos en í iste ió ieron ía ías íamos ían iendo ido ida idos idas eré erás erá eremos erán ería erías eríamos erían a as amos an iera ieras iéramos ieran',
	ir: 'o es e imos en í iste ió ieron ía ías íamos ían iendo ido ida idos idas iré irás irá iremos irán iría irías iríamos irían a as amos an iera ieras iéramos ieran'
}
const FINALES = Object.entries(FIN).map(([v, l]) => { const m = new Map(); for (const f of l.split(' ')) m.set(plano(f), [...(m.get(plano(f)) || []), f]); return [v.trim(), m, v.length > 2] })
// «Envío, envías, envíe», «continúo, continúa»: el acento se oye en la i o en la u
const HIATO = /^(?:(?:re)?env|(?:des)?conf|desv|enfr|gu|var|vac|ampl|cr|esp|f|roc|aver|ans|resfr|esqu|contrar|extrav)i$|^(?:act|efect|contin|eval|grad|sit|acent|except|punt|insin|habit|perpet|fluct)u$/
/** Las formas de verbo que se escriben con esas letras, con su acento: «confirmara» → [confirmará, confirmara] */
export function formas(w) {
	const l = plano(w), out = []
	for (let n = Math.min(7, l.length - 2); n > 0; n--) for (const [v, m, cambia] of FINALES) {
		const f = m.get(l.slice(-n))
		if (!f) continue
		const s = l.slice(0, -n), raices = !cambia ? [s] : s.endsWith('qu') ? [s.slice(0, -2) + 'c'] : s.endsWith('gu') ? [s.slice(0, -1)] : s.endsWith('c') ? [s.slice(0, -1) + 'z'] : [s]
		if (raices.some(r => r.length > 1 && PESO.has(r + v))) out.push(...f.map(x => HIATO.test(s) && /^(?:o|as|a|an|e|es|en)$/.test(x) ? s.slice(0, -1) + (s.endsWith('i') ? 'í' : 'ú') + x : s + x))
	}
	return out
}
function busca(w, cliente) {
	if (ABREV[w]) return ABREV[w]
	if (PESO.has(w) && (!cliente || DE_COBRANZA.has(w) || PESO.get(w) > 1)) return w
	const l = plano(w), s = sonido(w), f = w.length > 3 ? formas(w) : []
	if (f.includes(w) && l !== w) return w   // trae su acento puesto y es un verbo: «le informé»
	if (porPlano.has(l)) return porPlano.get(l)
	if (w.length < 3) return w
	if (f.length) return f.includes(w) ? w : f[0]
	const junto = w.length > 5 && pegado(w.normalize('NFD').replace(/[\u0300\u0301\u0308]/g, '').normalize('NFC'))
	if (junto) return junto
	const mismo = porSonido.get(s)
	if (mismo && (w.length > 3 || DE_COBRANZA.has(mismo))) return mismo
	if (/(.)\1\1/.test(w)) { const c = w.replace(/(.)\1+/g, '$1'); if (PESO.has(c) || porPlano.has(c)) return porPlano.get(c) || c }   // «graciasss», «hooola»
	if (w.length < 4 || /[áéíó]$/.test(w)) return w
	// se parece a una palabra de cobranza (empieza con el mismo sonido, o trae cambiadas las dos primeras letras)
	const tope = w.length >= 8 ? 2.2 : w.length >= 6 ? 1.6 : 1
	let mejor = null, min = 9
	for (const ini of new Set([s[0], s[1]])) for (const c of porInicial.get(ini) || []) {
		if (Math.abs(c.length - w.length) > 3) continue
		const d = Math.min(distancia(l, plano(c), tope), distancia(s, sonido(c), tope) + 0.15)
		const n = d + (7 - PESO.get(c)) * 0.06
		if (d <= tope && n < min) { min = n; mejor = c }
	}
	if (mejor) return mejor
	// se comieron media palabra: «divurlo» → «dividirlo» (mismas consonantes al principio y al final)
	if (w.length >= 6) {
		const h = l.replace(/[aeiou]/g, ''); let uno = null
		for (const c of porInicial.get(s[0]) || []) {
			const g = plano(c).replace(/[aeiou]/g, '')
			if (c.length > w.length && c.length - w.length <= 3 && g.length - h.length <= 1 && g.startsWith(h.slice(0, 2)) && g.endsWith(h.slice(-2)) && l.slice(0, 3) === plano(c).slice(0, 3) && l.slice(-2) === plano(c).slice(-2)) { if (uno) return w; uno = c }
		}
		if (uno) return uno
	}
	return w
}
