import fs from 'node:fs'
import path from 'node:path'
import { BufferJSON, initAuthCreds, proto } from 'baileys'
import { db } from './db.js'
import { lidPairsFromKeys, saveLidMapping } from './lidfix.js'

// Las llaves de WhatsApp se guardan en SQLite en lugar de miles de archivos pequeños,
// que ocupan mucho más disco. Los archivos de versiones anteriores se migran al leerlos.
db.exec(`
CREATE TABLE IF NOT EXISTS auth_keys (
  account_id INTEGER NOT NULL,
  type TEXT NOT NULL,
  id TEXT NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY (account_id, type, id)
);
-- Llaves de un número que WhatsApp desvinculó solo: se guardan unos días por si fue un error y se puede recuperar sin QR
CREATE TABLE IF NOT EXISTS auth_keys_archive (
  account_id INTEGER NOT NULL,
  type TEXT NOT NULL,
  id TEXT NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY (account_id, type, id)
);
CREATE TABLE IF NOT EXISTS auth_archive (
  account_id INTEGER PRIMARY KEY,
  archived_at INTEGER NOT NULL,
  device TEXT,
  linked_at INTEGER
);
`)

const ARCHIVE_DAYS = 7

const q = {
	get: db.prepare('SELECT value FROM auth_keys WHERE account_id = ? AND type = ? AND id = ?'),
	set: db.prepare('INSERT OR REPLACE INTO auth_keys (account_id, type, id, value) VALUES (?, ?, ?, ?)'),
	del: db.prepare('DELETE FROM auth_keys WHERE account_id = ? AND type = ? AND id = ?'),
	clear: db.prepare('DELETE FROM auth_keys WHERE account_id = ?'),
	hasCreds: db.prepare("SELECT 1 FROM auth_keys WHERE account_id = ? AND type = 'creds' AND id = 'creds'"),
	creds: db.prepare("SELECT value FROM auth_keys WHERE account_id = ? AND type = 'creds' AND id = 'creds'"),
	ids: db.prepare('SELECT id FROM auth_keys WHERE account_id = ? AND type = ?').pluck(),
	archive: db.prepare("INSERT INTO auth_keys_archive (account_id, type, id, value) SELECT account_id, type, id, value FROM auth_keys WHERE account_id = ? AND type != 'message-secret'"),
	getArchive: db.prepare('SELECT * FROM auth_archive WHERE account_id = ?'),
	unarchive: db.prepare('INSERT INTO auth_keys (account_id, type, id, value) SELECT account_id, type, id, value FROM auth_keys_archive WHERE account_id = ?'),
	dropArchive: db.prepare('DELETE FROM auth_keys_archive WHERE account_id = ?'),
	dropArchiveMeta: db.prepare('DELETE FROM auth_archive WHERE account_id = ?'),
	oldArchives: db.prepare('SELECT account_id FROM auth_archive WHERE archived_at < ?').pluck()
}

// Mismo nombre de archivo que usaba useMultiFileAuthState
const fileName = file => file.replace(/\//g, '__').replace(/:/g, '-')

export function hasAuth(accountId, folder) {
	return Boolean(q.hasCreds.get(accountId)) || fs.existsSync(path.join(folder, 'creds.json'))
}

/**
 * Borra la vinculación. Con `keep` (WhatsApp cerró la sesión sin que tú lo pidieras) las llaves se guardan aparte
 * unos días: si fue un error, «Recuperar la sesión anterior» la vuelve a usar sin escanear el QR.
 */
export function clearAuth(accountId, folder, { keep = false } = {}) {
	db.transaction(() => {
		q.dropArchive.run(accountId)
		q.dropArchiveMeta.run(accountId)
		if (keep && q.hasCreds.get(accountId)) {
			q.archive.run(accountId)
			// (se prepara aquí: esas columnas de «accounts» las agregan otros módulos al arrancar)
			db.prepare('INSERT INTO auth_archive (account_id, archived_at, device, linked_at) SELECT id, ?, device, linked_at FROM accounts WHERE id = ?').run(Date.now(), accountId)
		}
		q.clear.run(accountId)
	})()
	fs.rmSync(folder, { recursive: true, force: true })
}

/** Sesión guardada de un número que WhatsApp desvinculó solo (null si no hay o ya pasó el plazo) */
export function archivedAuth(accountId) {
	const a = q.getArchive.get(accountId)
	if (!a) return null
	if (Date.now() - a.archived_at > ARCHIVE_DAYS * 864e5) { dropArchive(accountId); return null }
	return a
}

function dropArchive(accountId) {
	db.transaction(() => { q.dropArchive.run(accountId); q.dropArchiveMeta.run(accountId) })()
}

/** Vuelve a poner las llaves guardadas. Devuelve el dispositivo y la fecha de vinculación que tenía */
export function restoreAuth(accountId) {
	return db.transaction(() => {
		const a = archivedAuth(accountId)
		if (!a) throw new Error('Ya no hay una sesión guardada de este número')
		const cur = q.creds.get(accountId)
		let registered = false
		try { registered = Boolean(cur && JSON.parse(cur.value).registered) } catch {}
		if (registered) throw new Error('Este número ya se vinculó otra vez')
		q.clear.run(accountId)
		q.unarchive.run(accountId)
		q.dropArchive.run(accountId)
		q.dropArchiveMeta.run(accountId)
		return a
	})()
}

/** Quita las sesiones guardadas que ya pasaron el plazo */
export function purgeArchives() {
	const old = q.oldArchives.all(Date.now() - ARCHIVE_DAYS * 864e5)
	for (const id of old) dropArchive(id)
	return old.length
}

export function useSqliteAuthState(accountId, folder) {
	const read = (type, id) => {
		const row = q.get.get(accountId, type, id)
		if (row) return JSON.parse(row.value, BufferJSON.reviver)
		// Migración perezosa desde el archivo antiguo
		const file = path.join(folder, fileName(type === 'creds' ? 'creds.json' : `${type}-${id}.json`))
		if (!fs.existsSync(file)) return null
		let raw
		try {
			raw = fs.readFileSync(file, 'utf8')
		} catch {
			return null
		}
		// Si no se puede copiar (por ejemplo, disco lleno) se sigue usando el archivo
		try {
			q.set.run(accountId, type, id, raw)
			fs.rmSync(file, { force: true })
		} catch {}
		try {
			return JSON.parse(raw, BufferJSON.reviver)
		} catch {
			return null
		}
	}

	const write = (type, id, value) => {
		q.set.run(accountId, type, id, JSON.stringify(value, BufferJSON.replacer))
	}

	const remove = (type, id) => {
		q.del.run(accountId, type, id)
		fs.rmSync(path.join(folder, fileName(`${type}-${id}.json`)), { force: true })
	}

	const creds = read('creds', 'creds') || initAuthCreds()

	return {
		state: {
			creds,
			keys: {
				get: async (type, ids) => {
					const data = {}
					for (const id of ids) {
						let value = read(type, id)
						if (type === 'app-state-sync-key' && value) value = proto.Message.AppStateSyncKeyData.fromObject(value)
						data[id] = value
					}
					return data
				},
				set: async data => {
					db.transaction(() => {
						for (const type in data) {
							for (const id in data[type]) {
								const value = data[type][id]
								if (value) write(type, id, value)
								else remove(type, id)
							}
						}
					})()
					// Equivalencias LID → número: se copian aparte para no perderlas si el número se desvincula
					if (data['lid-mapping']) {
						for (const [lid, pn] of lidPairsFromKeys(Object.entries(data['lid-mapping']))) {
							try { saveLidMapping(lid, pn) } catch {}
						}
					}
				},
				// La librería lista ids para borrar secretos de chats eliminados y para migrar sesiones a LID.
				// Se leen todos de una vez: la conexión a la base es compartida y no puede quedar ocupada entre esperas.
				listIds: async function* (type) {
					for (const id of q.ids.all(accountId, type)) yield id
				}
			}
		},
		saveCreds: async () => write('creds', 'creds', creds)
	}
}
