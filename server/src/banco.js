import { readFileSync } from 'node:fs'
import { plano } from './palabras.js'
import { correct } from './corrector.js'
import { esPregunta } from './acentos.js'

// Las frases de todos los días ya pulidas a mano: si lo que escribiste es una de ellas (aunque cambien el monto, el día o la hora),
// la versión pulida sale al instante y siempre bien. Lo demás lo escribe el modelo (ia.js).

const lee = f => readFileSync(new URL(`./datos/frases-${f}.txt`, import.meta.url), 'utf8').split('\n').filter(l => l && l[0] !== '#').map(l => l.split(' | ').map(x => x.trim()))
const CUENTA = { dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12 }, EN_LETRA = Object.fromEntries(Object.entries(CUENTA).map(([a, b]) => [b, a]))
const DIA = /^(lunes|martes|miercoles|jueves|viernes|sabado|domingo)$/, DIA_BIEN = { miercoles: 'miércoles', sabado: 'sábado' }
// Muletillas que no cambian lo que se dice
const RELLENO = new Set('oiga oye pues mire mira este bueno entonces eh ah ahorita mismo favor porfavor'.split(' '))
const pesos = n => '$' + Number(n).toLocaleString('en-US')

/** Un texto en piezas: las palabras sin acento, y aparte los montos, días y cantidades para volverlos a poner */
function piezas(t) {
	const out = []
	for (const m of t.matchAll(/\$?\s?\d{1,3}(?:,\d{3})+(?:\.\d+)?|\$?\s?\d+(?:\.\d+)?|\p{L}+|[?!.;:]/gu)) {
		const x = m[0].trim(), low = plano(x)
		if (/\d/.test(x)) { const n = Number(x.replace(/[$,\s]/g, '')); out.push(n >= 100 ? { k: '#', v: n } : { k: '%', v: n }) }
		else if (Object.hasOwn(CUENTA, low)) out.push({ k: '%', v: CUENTA[low] })
		else if (DIA.test(low)) out.push({ k: '@', v: DIA_BIEN[low] || low })
		else if (/\p{L}/u.test(x)) out.push({ k: /\p{L}{3}[óé]$/u.test(x) ? low + '´' : low }) // «hablo» y «habló» no son lo mismo
		else out.push({ k: x, signo: true })
	}
	return out
}
const clave = p => p.filter(x => !x.signo && !RELLENO.has(x.k)).map(x => x.k).join(' ')

/** Cambia en la versión pulida los montos, días y cantidades por huecos; null si no cuadran con los del original */
function molde(origen, pulido) {
	const val = origen.filter(x => 'v' in x), usados = val.map(() => false)
	const toma = (k, v) => { const i = val.findIndex(x => x.k === k && x.v === v); if (i >= 0) usados[i] = true; return i }
	const t = pulido.replace(/\$(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|(?<![\d$])\d+(?![\d,])|(?<!\p{L})(dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|lunes|martes|miércoles|jueves|viernes|sábado|domingo)(?!\p{L})/gu, (m, a, b) => {
		const i = a ? toma('#', Number(a.replace(/,/g, ''))) : b ? DIA.test(plano(b)) ? toma('@', b) : toma('%', CUENTA[b]) : toma(Number(m) >= 100 ? '#' : '%', Number(m))
		return i < 0 ? m : `\u0002${i}${a ? '$' : b ? 'l' : 'n'}\u0003`
	})
	return usados.every(Boolean) ? t : null
}
const llena = (t, val) => t.replace(/\u0002(\d+)([$ln])\u0003/g, (_, i, como) => { const { k, v } = val[i]; return k === '@' ? v : como === '$' ? pesos(v) : como === 'l' ? EN_LETRA[v] || v : v })

let banco = null
function carga() {
	if (banco) return banco
	banco = { usted: new Map(), tu: new Map(), max: 0 }
	const pon = (cual, origen, pulido) => {
		const p = piezas(origen), t = molde(p, pulido), exacta = t === null
		if (exacta) return
		const k = clave(p), pregunta = origen.includes('¿'), dos = banco[cual].get(k) || []
		// La misma frase puede ser pregunta y aviso: «¿Ya quedó su pago?» y «Ya quedó su pago.»
		if (!k || dos.some(x => x.pregunta === pregunta)) return
		banco[cual].set(k, [...dos, { t, pregunta }])
		banco.max = Math.max(banco.max, k.split(' ').length)
	}
	for (const [a, b] of lee('usted')) { pon('usted', a, b); pon('usted', b, b) }
	for (const [a, b, c] of lee('tu')) { pon('tu', a, b); pon('usted', a, c); pon('tu', b, b); pon('usted', c, c) }
	return banco
}

const SALUDO = /^((?:(?:hola|buen d[ií]a|buenos d[ií]as|buenas tardes|buenas noches|muy buen(?:os|as) (?:d[ií]as|tardes|noches))[,.]?\s*)+)((?:(?:señora?|señorita|don|doña) )?\p{Lu}\p{L}+(?: \p{Lu}\p{L}+)?(?=[,.]|$))?[,.]?\s*/iu
const mayus = s => s.replace(/^([¿¡]?)(\p{Ll})/u, (m, a, b) => a + b.toUpperCase())

/** La versión pulida si se arma por completo con frases del banco; si no, null */
export function pulidoDeBanco(texto, trato = 'usted', nombres = []) {
	let t = correct(texto, nombres), saludo = ''
	const s = SALUDO.exec(t)
	if (s) {
		const nombre = s[2] && /^\p{Lu}/u.test(s[2]) ? s[2] : ''
		saludo = mayus(s[1].trim().replace(/[,.]$/, '').toLowerCase()) + (nombre ? `, ${nombre}` : '') + '.'
		t = t.slice(s[0].length - (s[2] && !nombre ? s[2].length : 0)).trim()
		if (!t) return saludo
	}
	const b = carga()[trato], p = piezas(t).filter(x => x.signo || !RELLENO.has(x.k)), n = p.length
	if (!n || n > 60) return null
	// La forma de cubrir todo el mensaje con menos frases
	const mejor = Array(n + 1).fill(null)
	mejor[0] = []
	for (let i = 0; i < n; i++) {
		if (!mejor[i]) continue
		if (p[i].signo) { if (!mejor[i + 1] || mejor[i].length < mejor[i + 1].length) mejor[i + 1] = mejor[i]; continue }
		for (let j = i + 1, k = ''; j <= n && !p[j - 1].signo; j++) {
			k += (k ? ' ' : '') + p[j - 1].k
			const dos = b.get(k)
			if (!dos) continue
			const largo = k.split(' ').length, fin = j === n || p[j].signo
			// Una o dos palabras sueltas en medio de una frase no bastan para partirla ahí
			if (!fin && largo < 3 || !(i === 0 || p[i - 1].signo) && largo < 3) continue
			const pregunta = fin && p[j]?.k === '?', f = dos.find(x => x.pregunta === pregunta) || dos[0]
			if (f.pregunta !== pregunta && (f.pregunta ? /[.!]/.test(texto) || esPregunta(k.replace(/´/g, '').split(' ')) < 0.3 : pregunta)) continue
			if (!mejor[j] || mejor[i].length + 1 < mejor[j].length) mejor[j] = [...mejor[i], llena(f.t, p.slice(i, j).filter(x => 'v' in x))]
		}
	}
	return mejor[n]?.length ? [saludo, ...mejor[n]].filter(Boolean).join(' ') : null
}
