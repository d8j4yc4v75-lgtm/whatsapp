// Aprende a entender lo que contestan los clientes: python clientes.py && node entrena-entender.mjs → src/datos/entender.json
import { readFileSync, writeFileSync } from 'node:fs'
import { senas, TAM } from '../../src/entender.js'
const CL = ['queja', 'baja', 'equivocado', 'se_niega', 'pagado', 'promesa', 'sin_dinero', 'datos_pago', 'negociar', 'saldo', 'molesto', '-'], N = CL.length
const D = readFileSync('clientes.jsonl', 'utf8').split('\n').map(l => JSON.parse(l)).map(([i, t]) => [CL.indexOf(i), senas(t)])
const cu = new Array(N).fill(0); D.forEach(([c]) => cu[c]++); const peso = cu.map(n => Math.min(2, D.length / N / n) ** 0.5)
const W = new Float64Array(TAM * N), G = new Float64Array(TAM * N).fill(1e-6), B = new Array(N).fill(0); const LR = 0.25, L2 = 3e-6
let seed = 5; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
for (let e = 0; e < 14; e++) {
	for (let i = D.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1));[D[i], D[j]] = [D[j], D[i]] }
	let per = 0, ok = 0
	for (const [y, todas] of D) {
		const s = todas.filter(() => rnd() > 0.25)   // se tapan señas al azar para que no dependa de una sola
		const z = B.slice(); for (const f of s) for (let c = 0; c < N; c++) z[c] += W[f * N + c]
		const m = Math.max(...z), p = z.map(v => Math.exp(v - m)), t = p.reduce((a, b) => a + b, 0)
		per -= Math.log(p[y] / t); if (z.indexOf(m) === y) ok++
		for (let c = 0; c < N; c++) { const g = (p[c] / t - (c === y ? 0.97 + 0.03 / N : 0.03 / N)) * peso[y]; B[c] -= 0.01 * g; for (const f of s) { const k = f * N + c, q = g + L2 * W[k]; G[k] += q * q; W[k] -= LR * q / Math.sqrt(G[k] + 1) } }
	}
	if (e % 4 === 1 || e === 13) console.log('vuelta', e + 1, 'pérdida', (per / D.length).toFixed(3), 'aciertos', (100 * ok / D.length).toFixed(1) + ' %')
}
const max = W.reduce((a, b) => Math.max(a, Math.abs(b)), 0), escala = max / 127
writeFileSync(new URL('../../src/datos/entender.json', import.meta.url), JSON.stringify({ clases: CL, escala: +escala.toFixed(6), base: B.map(b => +b.toFixed(4)), pesos: Buffer.from(Int8Array.from(W, v => Math.round(v / escala)).buffer).toString('base64') }))
