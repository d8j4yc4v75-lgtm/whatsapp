// node prueba-pulir.mjs [archivo] — todo el camino: corrector, frases ya pulidas, modelo y revisión (con IA_VER=1 se ve cada intento)
import fs from 'node:fs'
process.env.DATA_DIR ||= fs.mkdtempSync('/tmp/ia-prueba-')
const { pule } = await import('../../src/ia.js')
const f = process.argv[2] || new URL('pruebas/pruebas.txt', import.meta.url), T = fs.readFileSync(f, 'utf8').split('\n').filter(l => l && l[0] !== '#').map(l => l.split(' | ')[0]); const ms = []; let sin = 0, banco = 0
for (const t of T) { const z = Date.now(), a = await pule({ text: t, rapido: true }), r = a.listo ? a : await pule({ text: t }); const d = Date.now() - z; ms.push(d); if (!r.pulido) sin++; if (a.pulido) banco++; console.log(`${t}\n   = ${r.corregido}\n   → ${r.pulido || '—'}   (${a.pulido ? 'banco' : d + ' ms'})`) }
ms.sort((a, b) => a - b); console.log(T.length, 'mensajes ·', banco, 'del banco ·', sin, 'sin pulir · mediana', ms[ms.length >> 1], 'ms · peor', ms.at(-1)); process.exit()
