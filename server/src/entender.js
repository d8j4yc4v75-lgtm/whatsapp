import { readFileSync } from 'node:fs'
import { arregla, sonido } from './palabras.js'

// Entiende lo que quiso decir el cliente aunque lo escriba con faltas («ya depocite», «aorita no tngo»).
// Aprendió de cientos de respuestas escritas a mano (scripts/ia); aquí solo se usan los pesos que quedaron. Tarda menos de un milisegundo.

export const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[¿?¡!.,;:()"«»*_~]+/g, ' ').replace(/\s+/g, ' ').trim()
/** El mensaje con las faltas corregidas (conserva los signos): «ya depocite» → «ya deposité» */
export const arreglado = t => String(t || '').replace(/(?<![\d\p{L}])\p{L}+/gu, w => arregla(w, true))

export const TAM = 16384
const cubeta = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) } return (h ^ (h >>> 13)) & (TAM - 1) }
/** Las señas del mensaje: palabras, parejas de palabras y pedacitos de cómo suena */
export function senas(t) {
	const w = norm(arreglado(t)).replace(/\d+/g, '0').split(' ').filter(Boolean).slice(0, 60), out = new Set()
	for (let i = 0; i < w.length; i++) {
		out.add(cubeta('w' + w[i])); out.add(cubeta('b' + (w[i - 1] || '^') + ' ' + w[i]))
		if (i > 1) out.add(cubeta('t' + w[i - 2] + ' ' + w[i - 1] + ' ' + w[i]))
		const s = '<' + sonido(w[i]) + '>'
		for (let j = 0; j + 4 <= s.length; j++) out.add(cubeta('c' + s.slice(j, j + 4)))
	}
	if (w.length) out.add(cubeta('b' + w.at(-1) + ' $'))
	if (/\?/.test(t)) out.add(cubeta('?'))
	out.add(cubeta('n' + Math.min(6, w.length)))
	return [...out]
}

let red = null
function carga() {
	if (red) return red
	const d = JSON.parse(readFileSync(new URL('./datos/entender.json', import.meta.url), 'utf8'))
	const b = Buffer.from(d.pesos, 'base64')
	return red = { clases: d.clases, escala: d.escala, base: d.base, pesos: new Int8Array(b.buffer, b.byteOffset, b.length) }
}
/** → [{ intent, p }] de mayor a menor */
export function adivina(text) {
	const { clases, escala, base, pesos } = carga(), s = senas(text), n = clases.length
	const z = clases.map((_, c) => { let v = base[c]; for (const i of s) v += pesos[i * n + c] * escala; return v })
	const m = Math.max(...z), e = z.map(v => Math.exp(v - m)), t = e.reduce((a, b) => a + b, 0)
	return clases.map((intent, c) => ({ intent, p: e[c] / t })).sort((a, b) => b.p - a.p)
}
