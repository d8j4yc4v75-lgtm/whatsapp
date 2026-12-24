// Mensajes con montos, horas, cuentas, correos y enlaces: nada de eso puede cambiar.
// node scripts/ia/prueba-montos.mjs (con el modelo) · IA=0 node scripts/ia/prueba-montos.mjs (solo reglas)
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
process.env.DATA_DIR ||= mkdtempSync(path.join(tmpdir(), 'prueba-'))
const { pule } = await import('../../src/ia.js')
const T = process.argv.slice(2).length ? process.argv.slice(2) : ['aqui esta el link https://pagos.mx/ab12 para que pague. me avisa cuando quede', 'mandeme el comprobante a este correo pagos@empresa.com porfa', 'su saldo es de 1500.50 y puede pagar hoy', 'le paso la cuenta 4152 3133 1234 5678 deposite 1500', 'quedamos a las 5.30 en la tienda', 'le mando la cuenta bbva 4152313312345678 a nombre de juan perez', 'ahi te va la clabe 012180001234567890', 'son 1,250.75 y se vence a las 5:30 p.m.', 'le marco a las 5pm esta bien?', 'la referencia es AB12345 para que deposite', 'pague en www.miempresa.com.mx/pagar es rapido', 'el lic. perez le marca mañana a las 10 am', 'deposite 850.50 a la tarjeta 4152-3133-1234-5678 y me manda foto', 'hola {nombre} le recuerdo su pago de {monto}', 'son $2,300.00 en total', 'mi numero es 55 1234 5678 marqueme', 'le mande el pdf a su correo juan.perez@gmail.com ya lo vio?', 'el folio es 884512 y vence el 24/12/2026', 'paga 500.50 hoy y 500.50 el viernes', 'su adeudo es de 12,350.99 pero si paga hoy son 9,000']
const sagrado = t => t.match(/https?:\/\/\S+|www\.\S+|[\w.+-]+@[\w.-]+\w|\d[\d ,.:/-]*\d|\d|\{\w+\}/g).map(x => x.replace(/[,$ ]/g, '').replace(/\.00$/, ''))
let mal = 0
for (const text of T) {
	const r = await pule({ text }), out = r.pulido || r.corregido, junto = out.replace(/(?<=\d),(?=\d{3})/g, '').replace(/(?<=\d) (?=\d)/g, '')
	const falta = sagrado(text).filter(x => !junto.includes(x))
	if (falta.length) mal++
	console.log(falta.length ? ' MAL ' + falta : '  ok ', text, '\n        →', r.pulido || `(solo corregido) ${r.corregido}`)
}
console.log(mal ? mal + ' mal' : 'todo bien'); process.exit(mal ? 1 : 0)
