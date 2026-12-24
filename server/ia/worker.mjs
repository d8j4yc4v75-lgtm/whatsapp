import fs from 'node:fs'
import os from 'node:os'
import { getLlama } from 'node-llama-cpp'

// El motor de la IA propia. Corre en su propio proceso, con menos prioridad: si algo le pasa, WhatsApp sigue igual.
try { os.setPriority(10) } catch {}
try { fs.writeFileSync('/proc/self/oom_score_adj', '1000') } catch {} // si faltara memoria, se cierra este proceso y no el de los números

const [modelPath, lora, threads] = process.argv.slice(2)
const llama = await getLlama({ gpu: false, build: 'never', logLevel: 'error', maxThreads: Number(threads) || 2, progressLogs: false })
const model = await llama.loadModel({ modelPath, gpuLayers: 0, useMmap: false })
// El mensaje y su respuesta caben de sobra en 768 fichas; un lote chico ahorra memoria
const abreCon = n => model.createContext({ contextSize: 768, batchSize: 64, threads: n, lora, ignoreMemorySafetyChecks: true })
let ctx, seq

// Igual que en el entrenamiento (scripts/ia/entrenar.py): si cambia una, cambia la otra
const PIDE = { usted: 'Pule este mensaje, de usted:\n', tu: 'Pule este mensaje, de tú:\n', corrige: 'Corrige la ortografía:\n' }
const abre = [model.tokens.bos, ...model.tokenize('<start_of_turn>user\n', true)], cierra = model.tokenize('<end_of_turn>\n<start_of_turn>model\n', true)
const fichas = (tarea, texto) => [...abre, ...model.tokenize(PIDE[tarea] + texto.replace(/<\/?\w+>/g, ' '), false), ...cierra]

const cancelados = new Set()
async function escribe({ id, tarea, texto, temp = 0, semilla, hasta }) {
	const todo = fichas(tarea, texto), max = Math.min(260, 60 + texto.length), out = []
	if (todo.length + max > 760) throw new Error('mensaje largo')
	await seq.adaptStateToTokens(todo.slice(0, -1), false) // la última ficha siempre se vuelve a leer: si no, repetir el mismo mensaje saldría vacío
	const opciones = temp ? { temperature: temp, topP: 0.9, topK: 40, seed: semilla } : { temperature: 0 }
	for await (const t of seq.evaluate(todo.slice(seq.nextTokenIndex), opciones)) {
		if (model.isEogToken(t)) return model.detokenize(out).trim()
		out.push(t)
		if (out.length >= max) throw new Error('no terminó')
		if (cancelados.has(id) || Date.now() > hasta || (!id && espera)) throw new Error('cancelado')
	}
	return model.detokenize(out).trim()
}

let fila = Promise.resolve(), espera = 0 // mensajes por contestar
process.on('message', m => {
	if (m.cancela) { cancelados.add(m.cancela); return }
	espera++
	fila = fila.then(async () => {
		const t0 = Date.now()
		try {
			if (cancelados.has(m.id)) throw new Error('cancelado')
			process.send({ id: m.id, texto: await escribe(m), ms: Date.now() - t0 })
		} catch (e) { process.send({ id: m.id, error: e.message }) }
		cancelados.delete(m.id)
		espera--
	})
})
process.on('disconnect', () => process.exit(0))
// La primera vez es la más lenta: que no le toque a un mensaje
const prueba = async (tope = Infinity) => {
	const t = Date.now()
	await escribe({ id: 0, tarea: 'usted', texto: '¿Me puede decir cuándo va a pagar?', hasta: t + tope }).catch(() => {})
	return Date.now() - t
}
const con = async n => { ctx = await abreCon(n); seq = ctx.getSequence(); await escribe({ id: 0, tarea: 'usted', texto: 'hola', hasta: Date.now() + 4000 }).catch(() => {}) }
await con(Math.min(2, Number(threads) || 2))
process.send({ listo: true })
// Empieza con dos núcleos y, cuando está desocupado, prueba si con más escribe más rápido (en un servidor muy ocupado sale peor)
if (Number(threads) > 2) setTimeout(() => {
	fila = fila.then(async () => {
		if (espera) return
		const dos = await prueba(), antes = [ctx, seq]
		if (espera) return
		ctx = await abreCon(Number(threads))
		seq = ctx.getSequence()
		const mas = await prueba(dos) + await prueba(dos)
		if (mas < dos * 1.6) await antes[0].dispose()
		else { await ctx.dispose(); [ctx, seq] = antes }
	}).catch(() => {})
}, 6000)
if (process.env.IA_FICHAS) process.send({ fichas: JSON.parse(process.env.IA_FICHAS).map(([a, b]) => fichas(a, b)) })
