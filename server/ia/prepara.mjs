import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

// Trae el modelo abierto que usa la IA propia y le quita lo que no hace falta: de 262 mil piezas de todos los idiomas
// se quedan las del español. Contesta lo mismo, pero ocupa la mitad de memoria y escribe más rápido.
// Se hace al vuelo, sin guardar el archivo completo, y al final se revisa que haya quedado idéntico al probado.

const AQUI = path.dirname(fileURLToPath(import.meta.url))
const { modelo } = JSON.parse(fs.readFileSync(path.join(AQUI, 'modelo.json'), 'utf8'))

/** Los números de las piezas que se quedan */
function piezas() {
	const b = fs.readFileSync(path.join(AQUI, 'piezas.bin')), out = []
	for (let i = 0, last = -1; i < b.length;) {
		let d = 0, s = 0
		while (b[i] & 128) { d |= (b[i++] & 127) << s; s += 7 }
		d |= b[i++] << s
		out.push(last += d + 1)
	}
	return out
}

/** Lee de una descarga en pedazos exactos */
class Lector {
	constructor(iter) { this.iter = iter; this.buf = Buffer.alloc(0); this.pos = 0 }
	async junta(n) {
		if (this.buf.length >= n) return
		const partes = [this.buf]
		let total = this.buf.length
		while (total < n) {
			const { value, done } = await this.iter.next()
			if (done) throw new Error('la descarga se cortó')
			partes.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength))
			total += value.byteLength
		}
		this.buf = Buffer.concat(partes, total)
	}
	async toma(n) {
		await this.junta(n)
		const r = this.buf.subarray(0, n)
		this.buf = this.buf.subarray(n)
		this.pos += n
		return r
	}
	/** Pasa n bytes a `fn` conforme llegan, sin juntarlos */
	async pasa(n, fn) {
		while (n > 0) {
			if (!this.buf.length) await this.junta(1)
			const r = this.buf.subarray(0, Math.min(n, this.buf.length))
			this.buf = this.buf.subarray(r.length)
			this.pos += r.length
			n -= r.length
			await fn(r)
		}
	}
}

const FIJO = { 0: 1, 1: 1, 2: 2, 3: 2, 4: 4, 5: 4, 6: 4, 7: 1, 10: 8, 11: 8, 12: 8 }
const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b }
const u64 = n => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b }

export async function recorta(iter, salida, bytes = modelo.bytes) {
	const r = new Lector(iter), quedan = piezas()
	const num = async () => Number((await r.toma(8)).readBigUInt64LE())
	const texto = async () => { const n = await num(); return Buffer.from(await r.toma(n)) }
	if ((await r.toma(4)).toString() !== 'GGUF') throw new Error('no es un modelo')
	const cabeza = [Buffer.from('GGUF'), Buffer.from(await r.toma(4))]
	const nTensores = await num(), nDatos = await num(), datos = []
	let vocab = 0
	for (let i = 0; i < nDatos; i++) {
		const clave = await texto(), tipo = (await r.toma(4)).readUInt32LE(), partes = [u64(clave.length), clave, u32(tipo)], k = clave.toString()
		if (tipo === 8) { const v = await texto(); partes.push(u64(v.length), v) }
		else if (tipo === 9) {
			const de = (await r.toma(4)).readUInt32LE(), n = await num(), filtra = /^tokenizer\.ggml\.(tokens|scores|token_type)$/.test(k), lista = []
			if (filtra) vocab = n
			if (de === 8) for (let j = 0; j < n; j++) { const v = await texto(); lista.push(Buffer.concat([u64(v.length), v])) }
			else { const todo = Buffer.from(await r.toma(n * FIJO[de])); for (let j = 0; j < n; j++) lista.push(todo.subarray(j * FIJO[de], (j + 1) * FIJO[de])) }
			const sale = filtra ? quedan.map(j => lista[j]) : lista
			partes.push(u32(de), u64(sale.length), ...sale)
		} else partes.push(Buffer.from(await r.toma(FIJO[tipo])))
		if (k !== 'tokenizer.chat_template') datos.push(Buffer.concat(partes))
	}
	const tensores = []
	for (let i = 0; i < nTensores; i++) {
		const nombre = await texto(), dims = [], nd = (await r.toma(4)).readUInt32LE()
		for (let d = 0; d < nd; d++) dims.push(await num())
		tensores.push({ nombre, dims, tipo: (await r.toma(4)).readUInt32LE(), en: await num() })
	}
	await r.toma((32 - r.pos % 32) % 32)
	const fin = bytes - r.pos, base = r.pos
	const orden = [...tensores].sort((a, b) => a.en - b.en)
	orden.forEach((t, i) => { t.ocupa = (orden[i + 1]?.en ?? fin) - t.en })
	let en = 0
	for (const t of orden) {
		t.sale = en
		if (t.nombre.toString() === 'token_embd.weight') {
			t.fila = Math.floor(t.ocupa / vocab) // lo que sobra es relleno
			t.dims[1] = quedan.length
			t.queda = t.fila * quedan.length
		} else t.queda = t.ocupa
		en += Math.ceil(t.queda / 32) * 32
	}
	cabeza.push(u64(nTensores), u64(datos.length), ...datos)
	for (const t of tensores) cabeza.push(u64(t.nombre.length), t.nombre, u32(t.dims.length), ...t.dims.map(u64), u32(t.tipo), u64(t.sale))
	const fd = fs.openSync(salida, 'w'), sha = createHash('sha256')
	let escrito = 0
	const pon = b => { sha.update(b); fs.writeSync(fd, b); escrito += b.length }
	const rellena = () => { const n = (32 - escrito % 32) % 32; if (n) pon(Buffer.alloc(n)) }
	try {
		pon(Buffer.concat(cabeza))
		rellena()
		for (const t of orden) {
			if (base + t.en !== r.pos) throw new Error('el modelo viene en otro orden')
			if (t.fila) {
				let q = 0
				for (let j = 0; j < vocab; j += 1024) {
					const n = Math.min(1024, vocab - j), bloque = await r.toma(n * t.fila), sale = []
					for (; q < quedan.length && quedan[q] < j + n; q++) sale.push(bloque.subarray((quedan[q] - j) * t.fila, (quedan[q] - j + 1) * t.fila))
					if (sale.length) pon(Buffer.concat(sale))
				}
				await r.toma(t.ocupa - vocab * t.fila)
			} else await r.pasa(t.ocupa, pon)
			rellena()
		}
	} finally { fs.closeSync(fd) }
	return { sha: sha.digest('hex'), bytes: escrito }
}

/** Deja el modelo listo en `destino`. Si ya está, no hace nada */
export async function prepara(destino, signal) {
	if (fs.existsSync(destino)) return false
	const parcial = `${destino}.parcial`
	fs.mkdirSync(path.dirname(destino), { recursive: true })
	const res = await fetch(modelo.url, { signal })
	if (!res.ok) throw new Error(`el modelo no se pudo descargar (${res.status})`)
	try {
		const { sha } = await recorta(res.body[Symbol.asyncIterator](), parcial)
		if (sha !== modelo.sha256) throw new Error('el modelo llegó distinto al probado')
		fs.renameSync(parcial, destino)
	} finally { fs.rmSync(parcial, { force: true }) }
	return true
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const destino = process.argv[2] || path.join(AQUI, 'modelo.gguf')
	for (let i = 1; i <= 3; i++) {
		try { console.log(await prepara(destino) ? 'IA lista' : 'La IA ya estaba lista'); process.exit(0) } catch (e) { console.error(`Intento ${i}:`, e.message) }
		await new Promise(r => setTimeout(r, 3000 * i))
	}
	process.exit(1)
}
