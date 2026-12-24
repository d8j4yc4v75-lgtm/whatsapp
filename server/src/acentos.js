import { readFileSync } from 'node:fs'
import { plano as sinAcento } from './palabras.js'

// Pone el acento que toca según lo que va antes y después («ya deposito» → depositó, «el deposito» → depósito)
// y nota cuándo una frase es pregunta aunque no lleve signos. Aprendió de frases ya escritas (scripts/ia/entrena-acentos.mjs).

export const TAM = 32768
export const plano = w => sinAcento(w)
const cubeta = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return (h ^ (h >>> 13)) & (TAM - 1) }
/** Dónde lleva el acento: nada, al final («pagó») o en medio («depósito») */
export const marca = v => /[áéíóú][ns]?$/.test(v) ? 'f' : /[áéíóúñ]/.test(v) ? 'm' : 'n'

/** `corte[i]` = antes de esa palabra hay una coma o un signo que abre */
export function senasAcento(w, i, variante, pregunta, corte) {
	const p1 = w[i - 1] || '^', p2 = w[i - 2] || '^', n1 = w[i + 1] || '$', n2 = w[i + 2] || '$', a = variante + '|', b = w[i].slice(-2) + marca(variante) + '|'
	const s = [a, b, a + 'p' + p1, b + 'p' + p1, a + 'n' + n1, b + 'n' + n1, a + 'q' + p2 + ' ' + p1, b + 'q' + p2 + ' ' + p1, a + 'd' + p1 + ' ' + n1, b + 'd' + p1 + ' ' + n1, a + 'm' + n1 + ' ' + n2, a + 'r' + p2, a + 's' + n2]
	if (pregunta) s.push(a + '?', b + '?', b + '?p' + p1, a + '?' + (i ? 'x' : '^'))
	if (corte) s.push(a + (corte[i] ? ',' : '-'), b + (corte[i] ? ',' : '-'), a + (corte[i] ? ',n' : '-n') + n1, a + (corte[i + 1] ? ';' : ':'))
	return s.map(cubeta)
}
export function senasPregunta(w) {
	const s = ['#', '1' + w[0], '2' + w[0] + ' ' + (w[1] || '$'), '3' + w.slice(0, 3).join(' '), 'z' + w.at(-1), 'l' + Math.min(9, w.length)]
	for (let i = 0; i < Math.min(w.length, 14); i++) { s.push('w' + w[i]); if (i) s.push('b' + w[i - 1] + ' ' + w[i]) }
	return [...new Set(s.map(x => cubeta('¿' + x)))]
}

let red = null
function carga() {
	if (red) return red
	const d = JSON.parse(readFileSync(new URL('./datos/acentos.json', import.meta.url), 'utf8')), variantes = new Map()
	for (const v of d.variantes.split('|')) { const l = v.split(' '); variantes.set(plano(l[0]), l) }
	const lee = x => { const b = Buffer.from(x.pesos, 'base64'); return { e: x.escala, w: new Int8Array(b.buffer, b.byteOffset, b.length) } }
	return red = { variantes, a: lee(d.acento), q: lee(d.pregunta) }
}
// Después de estas palabras va el nombre y no el verbo: «lo del depósito», «su abono», «un cobro»
const NOMBRE = /^(del|al|un|su|mi|tu|este|ese|aquel|cada|otro|algun|ningun|primer|segundo|tercer|proximo|siguiente|ultimo|dicho|mismo|nuevo|doble|medio)$/
// «El» puede ser «él» («él depositó ayer»); con esto después, o al final, es el nombre: «el depósito de ayer», «falta el abono»
const TRAS_NOMBRE = /^(de|del|que|es|fue|era|sale|son|esta|sigue|aparece|queda|quedo|tarda|se|completo|minimo|pendiente|vencido|atrasado|inicial|semanal|quincenal|mensual|total)$/
const vaNombre = (w, i) => i > 0 && (NOMBRE.test(w[i - 1]) || (w[i - 1] === 'el' && (i === w.length - 1 || TRAS_NOMBRE.test(w[i + 1]))))
/** Las palabras de una oración con el acento que toca. `fija[i]` = esa palabra ya la escribieron con acento y se respeta */
export function acentua(palabras, pregunta, fija = []) {
	const { variantes, a } = carga(), w = palabras.map(plano)
	return palabras.map((x, i) => {
		const v = fija[i] ? null : variantes.get(w[i])
		if (!v) return x
		if (v.length === 1) return v[0]
		let mejor = x, max = -Infinity, son = v
		if (vaNombre(w, i)) { const sin = v.filter(c => !/[óé]$/.test(c)), medio = sin.filter(c => marca(c) === 'm'); if (sin.length && sin.length < v.length) son = medio.length ? medio : sin }
		for (const c of son) { let s = 0; for (const f of senasAcento(w, i, c, pregunta)) s += a.w[f]; if (s > max) { max = s; mejor = c } }
		return mejor
	})
}
/** Qué tan seguro es que sea una pregunta (0 a 1) */
export function esPregunta(palabras) {
	if (!palabras.length) return 0
	const { q } = carga()
	let s = 0
	for (const f of senasPregunta(palabras.map(plano))) s += q.w[f]
	return 1 / (1 + Math.exp(-s * q.e))
}
