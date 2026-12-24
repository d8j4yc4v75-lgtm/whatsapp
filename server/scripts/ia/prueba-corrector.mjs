// «Solo corregido»: cada renglón de pruebas/corrector.txt es «como se escribió → como debe quedar». node prueba-corrector.mjs
import fs from 'node:fs'
import { correct } from '../../src/corrector.js'
const L = fs.readFileSync(new URL('./pruebas/corrector.txt', import.meta.url), 'utf8').split('\n').filter(l => l.includes(' → '))
const mal = L.map(l => l.split(' → ')).filter(([a, b]) => correct(a) !== b)
for (const [a, b] of mal) console.log(`${a}\n   sale: ${correct(a)}\n   debe: ${b}`)
console.log(`${L.length - mal.length} de ${L.length} bien`)
process.exit(mal.length ? 1 : 0)
