// node prueba-revisa.mjs [cuántos mostrar] — cuántos ejemplos buenos marca por error el revisor y cuántos malos detecta
import { readFileSync } from 'node:fs'
import { revisa, sentido } from '../../src/revisa.js'

const lee = f => readFileSync(new URL(f, import.meta.url), 'utf8').split('\n').filter(l => l && l[0] !== '#').map(l => l.split(' | '))
const buenos = [...lee('../../src/datos/frases-usted.txt').map(([a, b]) => [a, b, 'usted']), ...lee('../../src/datos/frases-tu.txt').flatMap(([a, b, c]) => [[a, b, 'tu'], [a, c, 'usted']])]
const por = {}
let mal = 0
for (const [a, b, trato] of buenos) {
	const r = revisa(a, b, trato) || sentido(a, b)
	if (r) { mal++; (por[r.replace(/[\d,]+|«.*»/, 'X')] ||= []).push(`${a} → ${b}   [${r}]`) }
}
console.log(`ejemplos buenos marcados: ${mal} de ${buenos.length}`)
for (const [k, v] of Object.entries(por).sort((a, b) => b[1].length - a[1].length)) console.log(`\n${k}: ${v.length}`, ...v.slice(0, Number(process.argv[2]) || 0).map(x => '\n  ' + x))
const malos = lee('pruebas/malas.txt'), pasan = malos.filter(([a, b, trato = 'usted']) => !revisa(a, b, trato) && !sentido(a, b))
console.log(`\nmalos detectados: ${malos.length - pasan.length} de ${malos.length}`, ...pasan.map(x => '\n  se cuela: ' + x.join(' → ')))
