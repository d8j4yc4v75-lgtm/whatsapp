// node prueba-clientes.mjs [--mal] — cuántas respuestas de clientes entiende bien, en cada prueba
import fs from 'node:fs'
process.env.DATA_DIR ||= fs.mkdtempSync('/tmp/ia-prueba-')
const { classify } = await import('../../src/smart.js')
for (const n of [1, 2, 3, 4]) {
	const casos = fs.readFileSync(new URL(`pruebas/clientes-${n}.txt`, import.meta.url), 'utf8').split('\n').filter(l => l && l[0] !== '#').map(l => l.split(' | '))
	const mal = casos.map(([debe, t]) => [debe, classify(t) || '-', t]).filter(x => x[0] !== x[1])
	console.log(`prueba ${n}: ${casos.length - mal.length} de ${casos.length}`)
	if (process.argv.includes('--mal')) for (const [a, b, t] of mal) console.log(`  ${t} — es ${a}, entendió ${b}`)
}
process.exit()
