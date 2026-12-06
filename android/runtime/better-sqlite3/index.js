'use strict'
// Reemplazo de better-sqlite3 para la app de Android: misma API (la que usa MultiWA) sobre el SQLite
// que ya trae Node (node:sqlite). En Android no se puede compilar el módulo nativo de better-sqlite3.
const fs = require('node:fs')
const { DatabaseSync } = require('node:sqlite')

const isNamed = v => v !== null && typeof v === 'object' && !Array.isArray(v) && !ArrayBuffer.isView(v) && !(v instanceof ArrayBuffer) && !(v instanceof Date)

function value(v) {
	if (v === undefined) return null
	if (typeof v === 'boolean') return v ? 1 : 0
	if (v instanceof Date) return v.getTime()
	return v
}

function params(args) {
	let named = null
	const pos = []
	for (const a of args) {
		if (Array.isArray(a)) for (const x of a) pos.push(value(x))
		else if (isNamed(a)) {
			named = named || {}
			for (const k of Object.keys(a)) named[k] = value(a[k])
		} else pos.push(value(a))
	}
	return named ? [named, ...pos] : pos
}

const toBuffer = v => (v instanceof Uint8Array && !Buffer.isBuffer(v) ? Buffer.from(v.buffer, v.byteOffset, v.byteLength) : v)

function fixRow(row) {
	for (const k in row) {
		const v = row[k]
		if (v instanceof Uint8Array && !Buffer.isBuffer(v)) row[k] = toBuffer(v)
	}
	return row
}

class Statement {
	constructor(database, stmt, source) {
		this.database = database
		this.source = source
		this._s = stmt
		this._pluck = false
		this._raw = false
		this._bound = null
		try { stmt.setAllowUnknownNamedParameters(true) } catch {}
	}

	get reader() {
		try { return this._s.columns().length > 0 } catch { return /^\s*(select|pragma|with|values|explain)\b/i.test(this.source) || /\breturning\b/i.test(this.source) }
	}

	_arrays() {
		const on = this._pluck || this._raw
		try { this._s.setReturnArrays(on); this._native = true } catch { this._native = false }
	}

	pluck(on = true) { this._pluck = !!on; if (on) this._raw = false; this._arrays(); return this }
	raw(on = true) { this._raw = !!on; if (on) this._pluck = false; this._arrays(); return this }
	expand() { throw new TypeError('expand() no está disponible en esta versión') }
	safeIntegers(on = true) { this._s.setReadBigInts(!!on); return this }
	columns() { return this._s.columns() }
	bind(...args) { this._bound = params(args); return this }

	_args(args) { return args.length ? params(args) : this._bound || [] }

	_out(r) {
		if (r === undefined || r === null) return r
		if (this._pluck) return toBuffer(this._native ? r[0] : Object.values(r)[0])
		if (this._raw) return (this._native ? r : Object.values(r)).map(toBuffer)
		return fixRow(r)
	}

	run(...args) { return this._s.run(...this._args(args)) }
	get(...args) { return this._out(this._s.get(...this._args(args))) }
	all(...args) {
		const rows = this._s.all(...this._args(args))
		for (let i = 0; i < rows.length; i++) rows[i] = this._out(rows[i])
		return rows
	}
	* iterate(...args) { for (const r of this._s.iterate(...this._args(args))) yield this._out(r) }
}

class Database {
	constructor(filename, options = {}) {
		const file = filename == null || filename === '' ? ':memory:' : String(filename)
		if (options.fileMustExist && file !== ':memory:' && !fs.existsSync(file)) throw new TypeError(`Cannot open database because the directory or file does not exist: ${file}`)
		this.name = file
		this.memory = file === ':memory:'
		this.readonly = !!options.readonly
		this._db = new DatabaseSync(file, {
			readOnly: this.readonly,
			timeout: options.timeout ?? 5000,
			enableForeignKeyConstraints: true,
			enableDoubleQuotedStringLiterals: false,
		})
		this._depth = 0
		this._sp = 0
		// Igual que better-sqlite3: escrituras rápidas con WAL y caché de 16 MB
		if (!this.readonly) {
			try { this._db.exec('PRAGMA synchronous = NORMAL; PRAGMA cache_size = -16000') } catch {}
		}
	}

	get open() { return this._db.isOpen !== undefined ? this._db.isOpen : true }
	get inTransaction() { return this._db.isTransaction !== undefined ? this._db.isTransaction : this._depth > 0 }

	prepare(source) { return new Statement(this, this._db.prepare(source), source) }
	exec(source) { this._db.exec(source); return this }

	pragma(source, options = {}) {
		const stmt = this.prepare(`PRAGMA ${source}`)
		return options.simple ? stmt.pluck().get() : stmt.all()
	}

	transaction(fn) {
		if (typeof fn !== 'function') throw new TypeError('Expected first argument to be a function')
		const db = this
		const wrap = mode => function (...args) {
			if (db.inTransaction) {
				const sp = `bs3_sp_${++db._sp}`
				db._db.exec(`SAVEPOINT ${sp}`)
				try {
					const r = fn.apply(this, args)
					db._db.exec(`RELEASE ${sp}`)
					return r
				} catch (e) {
					try { db._db.exec(`ROLLBACK TO ${sp}`); db._db.exec(`RELEASE ${sp}`) } catch {}
					throw e
				}
			}
			db._db.exec(`BEGIN ${mode}`)
			db._depth++
			try {
				const r = fn.apply(this, args)
				db._db.exec('COMMIT')
				return r
			} catch (e) {
				try { if (db.inTransaction) db._db.exec('ROLLBACK') } catch {}
				throw e
			} finally {
				db._depth--
			}
		}
		const tx = wrap('')
		tx.deferred = wrap('DEFERRED')
		tx.immediate = wrap('IMMEDIATE')
		tx.exclusive = wrap('EXCLUSIVE')
		tx.default = tx
		return tx
	}

	function(name, options, fn) {
		if (typeof options === 'function') { fn = options; options = {} }
		this._db.function(name, { deterministic: !!options.deterministic, directOnly: !!options.directOnly, varargs: !!options.varargs, useBigIntArguments: !!options.safeIntegers }, fn)
		return this
	}

	aggregate(name, options) {
		this._db.aggregate(name, { start: options.start, step: options.step, result: options.result, inverse: options.inverse, deterministic: !!options.deterministic, directOnly: !!options.directOnly, varargs: !!options.varargs, useBigIntArguments: !!options.safeIntegers })
		return this
	}

	async backup(destination) {
		this._db.exec(`VACUUM INTO '${String(destination).replace(/'/g, "''")}'`)
		return { totalPages: 0, remainingPages: 0 }
	}

	serialize() { throw new TypeError('serialize() no está disponible en esta versión') }
	loadExtension() { throw new TypeError('loadExtension() no está disponible en esta versión') }
	defaultSafeIntegers() { return this }
	unsafeMode() { return this }

	close() { if (this.open) this._db.close(); return this }
}

module.exports = Database
module.exports.default = Database
module.exports.Database = Database
module.exports.SqliteError = class SqliteError extends Error {
	constructor(message, code) { super(message); this.name = 'SqliteError'; this.code = code }
}
