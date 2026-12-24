import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { db } from './db.js'
import { DATA_DIR } from './config.js'
import { accountHealth } from './health.js'
import { protectionStatus } from './bans.js'
import { localHour } from './smart.js'
import { vary } from './text.js'
import { sendPush } from './push.js'
import { hasFfmpeg, toOpus, toMp4, toSticker, toSquareJpeg, variantImage, variantAudio, variantSticker, variantGif, cardFont, makeCard, makeTextSticker } from './ffmpeg.js'
import { isOwnJid, resetOwnCache } from './sessions.js'
import {
	SCRIPTS, GROUP_SCRIPTS, GROUP_NAMES, STORY_TEXTS, STORY_COLORS, REACTS, GREET, CONTACT_NAMES,
	ABOUTS, WRONG, WRONG_SORRY, LATE_SORRY, CALL_SCRIPTS,
	hash01, parseCustom, persona, styleText, burstSplit
} from './warmup-scripts.js'
import {
	personaNames, birthdayOf, RELS, relOf, relWeight, REL_SCRIPTS, FORWARD_SCRIPTS, FORWARD_JOKES, GROUP_POLLS, pollConvo,
	STATUS_REPLIES, STATUS_PAIRS, BIRTHDAY, BIRTHDAY_GROUP, ARCS, buildArc,
	generateConvo, GROUP_KINDS, GROUP_KIND_SCRIPTS, GROUP_KIND_POLLS, groupWeight, cardSpec, stickerTextFor, holidayOf
} from './warmup-life.js'
import { lifeOf, lifeSummary, famRole, seasonOf, TalkMemory, buildConvo, buildOneShot, buildGroup, noteGroup, SAGA_LABEL } from './warmup-talk.js'
import { graceReply, welcomeGroup } from './warmup-talk-groups.js'

// Calentamiento: tus propios números conversan entre sí para que las cuentas se vean activas
// y "maduren" antes de usarlas en envíos. Solo son TUS números hablando entre ellos.
//
// - Curva de actividad humana de 24 h; cada número tiene su horario de sueño y su forma de escribir
//   (cómo se ríe, si usa emojis, acentos, abreviaturas, qué tan rápido escribe y contesta).
// - Charlas según el momento del día, con fotos, notas de voz, ubicación y tarjetas de contacto;
//   a veces en dos mensajes seguidos, citando, con reacciones o dejando en visto.
// - Grupo entre tus números con charlas de varios, y estados (historias) que los demás ven.
// - Reparte el cupo del día con un proceso de Poisson sobre la curva de actividad y aprende cuánto
//   dura de verdad cada charla. No se cruza con tus chats reales ni con los envíos masivos.
// - Prueba de entrega: si los mensajes de un número no le llegan a tus otros números, lo pausa y avisa.
// - Madurez 0–100 por número, con consejos (foto, info del perfil…) y cuándo estará listo.
// - Las charlas sobreviven a un reinicio del servidor.
// - Números restringidos por WhatsApp solo contestan (nunca inician) y al terminar la restricción regresan poco a poco.
// - Errores de dedo que se corrigen con «*palabra» o editando el mensaje, como una persona.
// - Seguimiento: días después alguien pregunta «¿cómo te fue en el banco?» sobre una charla anterior.
// - Historial de las últimas charlas para ver qué hizo.
// - Los números maduros platican más con los nuevos (y los nuevos menos entre sí, una charla al día como máximo).
// - Padrinos: eliges qué números maduros hablan más con un número nuevo; los padrinos siguen hablando con los demás.
//   Un padrino con problemas (restringido, amarillo/rojo, lento) deja de hablar con su ahijado hasta recuperarse.
// - Preparar para masivo: sube la actividad los días previos a la fecha elegida y da charla de recuperación después.
// - Si los mensajes de un número tardan en llegar a tus otros números, baja su ritmo antes de que lo restrinjan.
// - Stickers, GIFs, mensajes borrados «para todos», respuestas tardías, charlas de llamadas perdidas y cambios de perfil.
// - Madurez diaria por número: aviso cuando uno queda listo y reporte semanal los lunes.
// - Varios números escriben a la vez y cada uno puede estar en 2–3 charlas; si a esta hora hay pocos platicando y va
//   atrasado, arranca más charlas. Cupos más altos (6–35 al día según antigüedad) y más variedad de con quién habla.
// - Vida simulada (v3): cada número tiene nombre, cumpleaños y relaciones (familia, amigos, trabajo, conocidos) que deciden
//   cuándo y de qué platican; historias de varios días con fechas reales; programa por fases (recién vinculado → listo);
//   tus números se guardan como contactos entre sí, fijan chats, destacan mensajes, responden estados, reenvían,
//   hacen encuestas en el grupo y «revisan el celular» sin escribir. Racha sana: si un número va bien, cada día habla un poco más.
//   Mezcla con masivos: un número que está haciendo masivos también platica con tus números.
// - v4: bitácora de decisiones,
//   «sesiones de uso» (al revisar el celular contesta varios chats en ráfaga), horario según la lada de cada número,
//   generador de charlas, grupos de familia/trabajo/amigos y fotos/audios únicos en cada envío.
// - v5: tarjetas generadas («Buenos días», «Feliz viernes», «Feliz cumpleaños Andrea») y stickers de texto, distintos cada vez,
//   sin subir nada; fechas especiales de México (Navidad, Día de las Madres, fiestas patrias…); prueba de entrega a demanda
//   y diaria; rehabilitación tras una restricción; padrinos automáticos para los nuevos y ficha detallada por número.
// - v5.1 (revisión): consultas rápidas (índice y caché), biblioteca en memoria, grupos solo con quienes de verdad entraron
//   (y se reparan solos), los nuevos platican entre sí si no hay maduros, la pausa por no entregar se reinicia al terminar,
//   tareas de fondo que no se quedan sin correr, guardado del estado sin exceso y aviso de por qué no hay charlas.
// - Intensidad Turbo (×2), Máximo (×3) y «sesión intensiva» (×2.5 por 1–6 h): más charlas a la vez, respuestas más rápidas, charlas que
//   cambian de tema y más grupo. Solo acelera a números sanos y nunca pasa el tope diario según su antigüedad.
// - v6: charlas de verdad, sin IA: cada número es una persona con vida propia (ciudad según su lada, trabajo, pareja, hijos, mascota,
//   equipo) e historias que avanzan por días y le cuenta a varios («se me descompuso el carro» → «¿ya quedó?»); más de 100 temas con
//   respuestas coherentes según la relación, la hora y la temporada, sin repetir tema con la misma persona en semanas (warmup-talk.js).
//   Todos platican con todos: se reparte a quien hoy ha hablado con menos números, por turnos para iniciar, y los nuevos también
//   platican entre sí (poco). Un número con historia (ya se usaba antes de vincularlo, como tu número personal) cuenta como maduro.

const TZ = process.env.TZ_CAMPAIGNS || 'America/Mexico_City'
const DAY = 864e5
const MIN = 60000
const rnd = (a, b) => a + Math.random() * (b - a)
const irnd = (a, b) => Math.floor(rnd(a, b + 1))
const pick = arr => arr[Math.floor(Math.random() * arr.length)]
const sleep = ms => new Promise(r => setTimeout(r, ms))
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const digits = phone => String(phone || '').replace(/\D/g, '')
const jidOf = phone => `${digits(phone)}@s.whatsapp.net`
const WD = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }

const FMT = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: 'numeric', second: 'numeric', weekday: 'short', hourCycle: 'h23' })
function tzNow(t = Date.now()) {
	const p = {}
	for (const x of FMT.formatToParts(new Date(t))) p[x.type] = x.value
	return { h: Number(p.hour) % 24, m: Number(p.minute), s: Number(p.second), wd: WD[p.weekday] }
}
const startOfDay = () => { const t = tzNow(); return Date.now() - ((t.h * 60 + t.m) * 60 + t.s) * 1000 }
const dayKey = () => Math.floor((startOfDay() + 6 * 36e5) / DAY)
const isWeekend = wd => wd === 0 || wd === 6

// Actividad típica de una persona por hora (0–23)
const CURVE = [0.28, 0.14, 0.07, 0.04, 0.04, 0.07, 0.18, 0.42, 0.68, 0.85, 0.95, 1, 1, 0.95, 0.85, 0.82, 0.88, 0.95, 1, 1, 0.95, 0.85, 0.66, 0.46]
const DAY_SUM = CURVE.reduce((a, b) => a + b, 0)
function curveLeft(h, m, end = 24) {
	if (end <= h) return 0
	let s = CURVE[h] * (1 - m / 60)
	for (let x = h + 1; x < end; x++) s += CURVE[x]
	return s
}
function curveSpan(from, to) { let s = 0; for (let x = from; x < to; x++) s += CURVE[x]; return s }

db.exec(`CREATE TABLE IF NOT EXISTS warmup_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL,
  peer_id INTEGER,
  ts INTEGER NOT NULL
)`)
db.exec('CREATE INDEX IF NOT EXISTS idx_warmup_ts ON warmup_log (account_id, ts)')
db.exec('CREATE INDEX IF NOT EXISTS idx_warmup_ts_only ON warmup_log (ts)')
db.exec('CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT)')
// Para saber rápido qué mandó (o recibió) cada número en los últimos minutos sin recorrer todos sus mensajes
try { db.exec('CREATE INDEX IF NOT EXISTS idx_messages_acc_fromme_ts ON messages (account_id, from_me, ts)') } catch {}

// Número con historia: NULL = automático (se detecta por sus chats de antes de vincularlo), 1 = sí, 0 = no
try { db.exec('ALTER TABLE accounts ADD COLUMN warmup_seasoned INTEGER') } catch {}

const q = {
	log: db.prepare('INSERT INTO warmup_log (account_id, peer_id, ts) VALUES (?, ?, ?)'),
	sentSince: db.prepare('SELECT account_id AS id, COUNT(*) AS n FROM warmup_log WHERE ts > ? GROUP BY account_id'),
	groupSince: db.prepare('SELECT account_id AS id, COUNT(*) AS n FROM warmup_log WHERE ts > ? AND peer_id IS NULL GROUP BY account_id'),
	recvSince: db.prepare('SELECT peer_id AS id, COUNT(*) AS n FROM warmup_log WHERE ts > ? AND peer_id IS NOT NULL GROUP BY peer_id'),
	vol: db.prepare('SELECT account_id AS id, COUNT(*) AS n, COUNT(DISTINCT peer_id) AS peers FROM warmup_log WHERE ts > ? GROUP BY account_id'),
	pairs: db.prepare('SELECT account_id AS a, peer_id AS b, MAX(ts) AS t FROM warmup_log WHERE ts > ? AND peer_id IS NOT NULL GROUP BY account_id, peer_id'),
	perDay: db.prepare('SELECT ts FROM warmup_log WHERE ts > ?'),
	peersToday: db.prepare('SELECT account_id AS id, COUNT(DISTINCT peer_id) AS n FROM warmup_log WHERE ts > ? AND peer_id IS NOT NULL GROUP BY account_id'),
	prune: db.prepare('DELETE FROM warmup_log WHERE ts < ?'),
	accounts: db.prepare("SELECT id, name, phone, linked_at, rest_ended_at, rest_until, restricted_until, warmup_seasoned FROM accounts WHERE (kind IS NULL OR kind != 'cloud') AND phone IS NOT NULL AND phone != ''"),
	oldChats: db.prepare('SELECT COUNT(*) AS n, MIN(last_ts) AS a, MAX(last_ts) AS b FROM chats WHERE account_id = ? AND last_ts > 0 AND last_ts < ?'),
	oldMsgs: db.prepare('SELECT COUNT(*) AS n, MIN(ts) AS a, MAX(ts) AS b FROM messages WHERE account_id = ? AND ts > 0 AND ts < ?'),
	met: db.prepare('SELECT DISTINCT account_id AS a, peer_id AS b FROM warmup_log WHERE peer_id IS NOT NULL'),
	getSetting: db.prepare('SELECT value FROM app_settings WHERE key = ?'),
	setSetting: db.prepare('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)'),
	lidsOf: db.prepare('SELECT lid FROM lid_map WHERE pn = ?'),
	chatTs: db.prepare('SELECT last_ts FROM chats WHERE account_id = ? AND jid = ?'),
	lastIn: db.prepare('SELECT id, remote_jid, participant, text FROM messages WHERE account_id = ? AND jid = ? AND from_me = 0 ORDER BY ts DESC LIMIT 1'),
	hasMsg: db.prepare('SELECT 1 FROM messages WHERE account_id = ? AND id = ?'),
	recentOut: db.prepare('SELECT jid FROM messages m WHERE account_id = ? AND from_me = 1 AND ts > ? AND NOT EXISTS (SELECT 1 FROM campaign_items c WHERE c.message_id = m.id) ORDER BY ts DESC LIMIT 30'),
	pairs7: db.prepare('SELECT account_id AS a, peer_id AS b, COUNT(*) AS n FROM warmup_log WHERE ts > ? AND peer_id IS NOT NULL GROUP BY account_id, peer_id'),
	twoWay: db.prepare('SELECT COUNT(*) AS n FROM (SELECT DISTINCT peer_id AS p FROM warmup_log WHERE account_id = ? AND ts > ? AND peer_id IS NOT NULL) x WHERE EXISTS (SELECT 1 FROM warmup_log WHERE account_id = x.p AND peer_id = ? AND ts > ?)')
}
let campStmt = null
let campRecentStmt = null
function campaignToday(since) {
	try {
		campStmt ||= db.prepare("SELECT sent_by AS id, COUNT(*) AS n FROM campaign_items WHERE status = 'sent' AND sent_at > ? GROUP BY sent_by")
		return new Map(campStmt.all(since).map(r => [r.id, r.n]))
	} catch { return new Map() }
}
function campaignRecent(id, since) {
	try {
		campRecentStmt ||= db.prepare("SELECT 1 FROM campaign_items WHERE sent_by = ? AND status IN ('sent', 'sending') AND sent_at > ? LIMIT 1")
		return Boolean(campRecentStmt.get(id, since))
	} catch { return false }
}
const getJSON = (key, def) => { try { return JSON.parse(q.getSetting.get(key)?.value || 'null') ?? def } catch { return def } }
const setJSON = (key, v) => { try { q.setSetting.run(key, JSON.stringify(v)) } catch {} }

// ---- Biblioteca de fotos y notas de voz para el calentamiento ----
const MEDIA_DIR = path.join(DATA_DIR, 'warmup-media')
const IMG = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
const NAME_OK = /^(img|aud|stk|gif)-[\w-]+\.(jpg|png|webp|ogg|mp4)$/
const KIND = { img: 'image', aud: 'audio', stk: 'sticker', gif: 'gif' }
const MAX_FILES = 60
export const library = {
	cache: null,
	list() {
		// Se lee del disco como máximo cada 30 s (antes se leía en cada mensaje)
		if (this.cache && Date.now() - this.cache.at < 30000) return this.cache.files
		const files = this.read()
		this.cache = { at: Date.now(), files }
		return files
	},
	read() {
		try {
			return fs.readdirSync(MEDIA_DIR).filter(f => NAME_OK.test(f)).map(f => {
				const st = fs.statSync(path.join(MEDIA_DIR, f))
				return { name: f, kind: KIND[f.slice(0, 3)], size: st.size, at: st.mtimeMs }
			}).sort((a, b) => b.at - a.at)
		} catch { return [] }
	},
	count(kind) { return this.list().filter(f => f.kind === kind).length },
	changed() { this.cache = null },
	async add(buffer, mime, originalName, as) {
		if (!buffer?.length) throw new Error('Falta el archivo')
		if (buffer.length > 8 * 1024 * 1024) throw new Error('El archivo es muy grande (máximo 8 MB)')
		if (this.list().length >= MAX_FILES) throw new Error(`Máximo ${MAX_FILES} archivos; borra alguno`)
		fs.mkdirSync(MEDIA_DIR, { recursive: true })
		const base = String(mime || '').split(';')[0]
		const id = crypto.randomUUID().slice(0, 12)
		// Sticker: se guarda como WebP 512×512
		if (as === 'sticker' && (IMG[base] || base === 'image/gif')) {
			let webp = buffer
			if (base !== 'image/webp') {
				if (!await hasFfmpeg()) throw new Error('Para stickers sube un .webp (falta ffmpeg en el servidor)')
				webp = await toSticker(buffer)
			}
			const name = `stk-${id}.webp`
			fs.writeFileSync(path.join(MEDIA_DIR, name), webp)
			this.changed()
			return name
		}
		// GIF: WhatsApp los manda como video MP4 sin sonido que se repite
		if (base === 'image/gif' || base === 'video/mp4' || (as === 'gif' && base.startsWith('video/'))) {
			let mp4 = buffer
			if (base !== 'video/mp4') {
				if (!await hasFfmpeg()) throw new Error('Para GIFs sube un .mp4 (falta ffmpeg en el servidor)')
				mp4 = await toMp4(buffer)
			}
			const name = `gif-${id}.mp4`
			fs.writeFileSync(path.join(MEDIA_DIR, name), mp4)
			this.changed()
			return name
		}
		if (IMG[base]) {
			const name = `img-${id}.${IMG[base]}`
			fs.writeFileSync(path.join(MEDIA_DIR, name), buffer)
			this.changed()
			return name
		}
		if (base.startsWith('audio/') || /\.(m4a|mp3|ogg|opus|wav|aac)$/i.test(originalName || '')) {
			let ogg = buffer
			if (!/ogg|opus/.test(base)) {
				if (!await hasFfmpeg()) throw new Error('Para notas de voz sube un .ogg (falta ffmpeg en el servidor)')
				ogg = await toOpus(buffer)
			}
			const name = `aud-${id}.ogg`
			fs.writeFileSync(path.join(MEDIA_DIR, name), ogg)
			this.changed()
			return name
		}
		throw new Error('Sube una foto (JPG, PNG), sticker, GIF o un audio')
	},
	remove(name) {
		if (!NAME_OK.test(String(name))) throw new Error('Archivo inválido')
		fs.rmSync(path.join(MEDIA_DIR, name), { force: true })
		this.changed()
	},
	file(name) {
		if (!NAME_OK.test(String(name))) return null
		const p = path.join(MEDIA_DIR, name)
		return fs.existsSync(p) ? p : null
	}
}

const AVG_LINES = SCRIPTS.reduce((n, s) => n + s.lines.length, 0) / SCRIPTS.length
const DEFAULTS = { enabled: false, auto: true, allDay: true, perDay: 20, minDelay: 25, maxDelay: 150, startHour: 9, endHour: 21, intensity: 'normal', express: true, media: true, stories: true, groups: true, profiles: true, contacts: true, campaignLink: true, mentors: {}, prep: {} }
const INTENSITY = { suave: 0.6, normal: 1, intenso: 1.4, turbo: 2, maximo: 3 }
const BOOST = 2.5 // «sesión intensiva»: multiplica la actividad por unas horas
// Tope diario por antigüedad que ninguna intensidad puede pasar (para no quemar números nuevos).
// En arranque rápido (número nuevo y sano) habla como alguien que acaba de cambiar de número: mucho y con todos.
const capFor = (age, fast) => fast
	? (age < 1 ? 40 : age < 3 ? 160 : age < 7 ? 220 : 320)
	: (age < 1 ? 20 : age < 3 ? 60 : age < 7 ? 100 : age < 14 ? 140 : 320)
// Charla breve: corta donde el que tiene poco cupo ya habló lo suyo (sin dejar una pregunta al aire)
const briefTalk = (r, lim) => {
	if (!r?.lines?.length) return r
	const n = [0, 0]
	for (let i = 0; i < r.lines.length; i++) {
		const w = r.who[i]
		if (++n[w] <= lim[w]) continue
		let end = i
		while (end > 2 && typeof r.lines[end - 1] === 'string' && r.lines[end - 1].includes('?')) end--
		end = Math.max(Math.min(2, r.lines.length), end)
		return { ...r, lines: r.lines.slice(0, end), who: r.who.slice(0, end) }
	}
	return r
}
// Amarillo solo porque casi nadie contesta sus masivos (sin rechazos de WhatsApp): para la charla entre tus números va como sano
const lowReplyOnly = h => Boolean(h && h.level === 'yellow' && /contesta/.test(h.reason || '') && !(h.rejections72h > 0))
// Arranque rápido: con cuántos de tus números debe haber platicado para adelantar fase (día 2 y día 5) y en qué día queda listo
const FAST_PEERS = [6, 10]
const FAST_READY_DAY = 10
// ---- Arranque exprés ----
// Un número sano que aún no está listo ya no espera días: platica con todos tus números a la vez hasta completar sus metas
// (charlas de ida y vuelta, mensajes, contactos, perfil, estado y grupo) y queda listo el mismo día. Casi siempre le escriben
// primero los demás y él contesta: es lo más natural y lo que menos riesgo tiene. Lo único que no se puede apurar es su
// antigüedad: por eso sus masivos empiezan bajos y suben cada día (ver health.js).
const EXPRESS = {
	peers: 10, // con cuántos de tus números platica de ida y vuelta (o con todos los que haya)
	msgs: 50, // mensajes que manda y mensajes que recibe
	live: 4, // chats a la vez
	minMins: 45, // minutos platicando como mínimo, aunque junte todo antes
	softMins: 100, // después de estos minutos ya no espera lo secundario (contactos, perfil, estado y grupo)
	cap: 200, // tope de mensajes del día mientras dura y el día que termina
	burst: 14, // con más de estos mensajes suyos en 10 minutos ya no abre otro chat
	extra: 45 // mensajes de más que pueden dar tus otros números para platicar con él (siempre dentro de su tope)
}
// Espera tras vincular antes de que hable (0 = ninguna: en cuanto lo vinculas platica con todos tus números)
const GRACE_HOURS = Number(process.env.WARMUP_GRACE_HOURS ?? 0) || 0
const GRACE_RECEIVE = 30 // mensajes que puede recibir al día un número recién vinculado (de números distintos)
const GRACE_PER_SENDER = 2 // y cada uno de tus números le manda 2 al día como máximo (aún no contesta: nadie insiste tanto)
const GRACE_GAP = 3 * 36e5 // con unas horas entre uno y otro
const SEASONED_DAYS = 14 // un número con historia cuenta como si llevara al menos 14 días
const SEASONED_GRACE_HOURS = Math.min(2, GRACE_HOURS) // y espera 2 h como máximo después de vincularlo
const MAX_ACTIVE = 16 // charlas a la vez como máximo (en total; con muchos números sube a 8 por cada 5 números)
const PER_NUMBER = 4 // charlas a la vez por número (como una persona que platica con cuatro o cinco a la vez)
const PARALLEL = 6 // números escribiendo al mismo tiempo (con muchos números, uno de cada tres)
const PAIR_PER_DAY = 3 // charlas al día como mínimo permitidas entre los mismos dos números (con pocos números, más: ver pairCap)
const OVERFLOW = 3 // mensajes extra para terminar una charla ya empezada aunque se acabe el cupo
const GROUP_SHARE = 0.14 // parte del cupo de cada número que puede irse en grupos (lo demás, chats 1 a 1)
const COVER_MSGS = 3.5 // cupo mínimo por cada otro número (para platicar con todos, todos los días)
const COVER_REPLY = 2.5 // lo mismo para el que solo contesta (restringido o con rechazos)
const COVER_RESERVE = 3 // mensajes que se le guardan por cada número con el que aún no platica hoy
const COVER_EXTRA = 6 // mensajes de más (dentro del tope) para alcanzar a platicar con los que faltan
const COVER_BY = 0.7 // para cuando ya pasó ~70% de la actividad del día (~6 de la tarde), todos deben haber platicado
const GROUP_GAP = 28 // minutos mínimos entre una charla y la siguiente en el mismo grupo (como un grupo real: ratos)
const FAILS_TO_FLAG = 3
const FLAG_HOURS = 12
const LAT = Number(process.env.WARMUP_LAT || 19.4326)
const LNG = Number(process.env.WARMUP_LNG || -99.1332)
const RECOVER_DAYS = 3 // días de regreso gradual después de una restricción
const MAX_HISTORY = 40

// Error de dedo: intercambia dos letras de una palabra larga ("gracias" → "garcias")
const KEYS = ['qwertyuiop', 'asdfghjklñ', 'zxcvbnm']
const nearKey = ch => { for (const row of KEYS) { const i = row.indexOf(ch); if (i >= 0) return pick([row[i - 1], row[i + 1]].filter(Boolean)) } return null }
function typo(text) {
	const words = [...text.matchAll(/\p{L}{5,}/gu)]
	if (!words.length) return null
	const w = pick(words)
	const i = irnd(1, w[0].length - 3)
	const chars = [...w[0]]
	// Como en el celular: dos letras al revés, una que se comió o la tecla de al lado
	const kind = Math.random()
	if (kind < 0.5) [chars[i], chars[i + 1]] = [chars[i + 1], chars[i]]
	else if (kind < 0.75) chars.splice(i, 1)
	else { const k = nearKey(chars[i]); if (!k) return null; chars[i] = k }
	const bad = chars.join('')
	if (bad === w[0]) return null
	return { text: text.slice(0, w.index) + bad + text.slice(w.index + w[0].length), word: w[0] }
}
// Junta varias burbujas en un solo mensaje: "Hola, ¿cómo estás?" o "Buenas tardes. ¿Ya comiste?"
const JOIN_SOFT = /^(oye|ah|ay|uy|bueno|hola|holaa|qué onda|buenas|buen día|buenos días|buenas tardes|buenas noches|sale|va|ok|okey|sí|si|no|pues|mira|ey|jaja\p{L}*|por cierto|oye, otra cosa|oye, una cosa|ah, oye|ah, por cierto|ah, se me olvidaba)$/iu
function joinBubbles(parts) {
	return parts.reduce((a, b) => {
		if (/[\p{Extended_Pictographic}.!?…,]\uFE0F?$/u.test(a)) return `${a} ${b}`
		// Después de «Oye», «Hola», «Bueno»…: coma y sigue en minúscula
		if (JOIN_SOFT.test(a.trim())) return `${a}, ${b.replace(/^([¿¡]?)(\p{Lu})(?=\p{Ll})/u, (m, x, y) => x + y.toLowerCase())}`
		return `${a}${/^[¿¡]?[A-ZÁÉÍÓÚÑ]/u.test(b) ? '.' : ','} ${b}`
	})
}
// Frases que solo van de noche o de mañana
const NIGHT_LINE = /buenas noches|me voy a dormir|me voy a acostar|ya me dio sueño|que descanses|🌙/i
const MORNING_LINE = /^(\S+ )?\{?(buenos días|buen día)|cómo amaneciste|ya desayunaste/i
const offHour = (t, h) => (NIGHT_LINE.test(t) && h >= 6 && h < 19) || (MORNING_LINE.test(t) && (h >= 14 || h < 4))

// Texto corto de la primera línea para el historial ("{Hola|Buenas}" → "Hola")
const previewOf = line => typeof line === 'string'
	? (ps => ps.length ? joinBubbles(ps) : '')(line.replace(/^~/, '').replace(/\{([^|}]*)[^}]*\}/g, '$1').split('||').map(t => t.replace(/\s+/g, ' ').trim()).filter(Boolean)).slice(0, 70)
	: { image: '📷 Foto', audio: '🎤 Nota de voz', location: '📍 Ubicación', contact: '👤 Contacto', card: '🖼️ Tarjeta', poll: '📊 Encuesta', forward: '↪️ Reenviado', statusReply: '💬 Respuesta a un estado', sticker: '🏷️ Sticker' }[line?.media] || '…'

function moments(h, wd) {
	return {
		morning: h >= 6 && h < 12,
		lunch: h >= 12 && h < 16,
		afternoon: h >= 16 && h < 21,
		night: h >= 21 || h < 3,
		late: h < 5, // de madrugada: solo charlas propias de esa hora
		monday: wd === 1 && h < 14,
		weekend: wd === 5 ? h >= 14 : wd === 6 || wd === 0,
		work: wd >= 1 && wd <= 5 && h >= 9 && h < 18
	}
}
const MOMENT_BOOST = { morning: 2, lunch: 2, afternoon: 1.5, night: 3, monday: 2, weekend: 1.5, work: 1.5 }
// Programa por fases de cada número
const PHASES = [
	{ label: 'Recién vinculado', desc: 'Sin espera: en cuanto lo vinculas empieza su arranque exprés', next: 'De inmediato' },
	{ label: 'Primeros pasos', desc: 'Tus otros números le escriben a la vez y él contesta; se guardan como contactos', next: 'Al platicar con más de tus números' },
	{ label: 'Socializando', desc: 'Platica con todos: fotos, audios, stickers, estado y grupo', next: 'Al juntar más mensajes de ida y vuelta' },
	{ label: 'Activo', desc: 'Ya platicó con casi todos: completa lo último que le falta', next: 'Al completar sus metas' },
	{ label: 'Listo', desc: 'Terminó de calentar: recomendado para envíos masivos', next: '' }
]
const DOY_FMT = new Intl.DateTimeFormat('en-US', { timeZone: process.env.TZ_CAMPAIGNS || 'America/Mexico_City', month: 'numeric', day: 'numeric' })
const MONTH_START = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]
function dayOfYear(t = Date.now()) {
	const p = {}
	for (const x of DOY_FMT.formatToParts(new Date(t))) p[x.type] = x.value
	return MONTH_START[Number(p.month) - 1] + Number(p.day) - 1
}
const pairKey = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`)
const inMins = m => (m < 55 ? `en ~${Math.max(5, Math.round(m / 5) * 5)} min` : m < 80 ? 'en ~1 h' : `en ~${Math.round(m / 30) / 2} h`.replace('.5', '½').replace('~1½', '~1½'))
// Prueba de entrega diaria: saludo que pide respuesta, lo que contesta el otro y, si el saludo lo pide («¿tienes un minuto?»),
// un tema del motor o un cierre para que no quede en el aire
const TEST_OPENERS = [
	{ open: '{Hola|Qué onda|Buenas}, ¿{todo bien|cómo vas|qué tal tu día}?', answer: '{Todo bien|Bien, gracias|Aquí andamos, bien} {🙌|😊|}' },
	{ open: '¿{Estás por ahí|Tienes un minuto}?', answer: '{Sí, dime|Aquí ando, ¿qué pasó?|Sí, ¿qué pasó?}', need: true, close: '{Ah, no, nada, ya lo resolví|No, nada, ya encontré lo que buscaba} {😅|🙌|}' },
	{ open: '{Oye|Hey}, ¿{qué haces|en qué andas}?', answer: '{Nada, aquí en la casa|Aquí trabajando|Aquí nomás} {jaja|}, ¿por?', need: true, close: '{No, por nada, para saludarte|Nada, solo para saludar} {😊|🙌|}' },
	{ open: '{Buenos días|Buen día} {☀️|}, ¿cómo amaneciste?', answer: '{Bien, gracias|Muy bien|Con sueño, pero bien} {😊|🙌|☕}', morning: true },
	{ open: '¿Qué tal tu día?', answer: '{Tranquilo|Pesado, pero bien|Bien, aquí trabajando} {😅|🙌|}' },
	{ open: '{Hola|Qué onda} 👋', answer: '{Hola, dime|Qué onda, dime|Hola, ¿qué pasó?}', need: true, close: '{Nada, solo saludando|No, nada, nomás para saludarte} {😊|🙌|}' }
]
const needs = sc => new Set(sc.lines.filter(l => typeof l === 'object').map(l => l.media))
const keyOf = sc => (typeof sc.lines[0] === 'string' ? sc.lines[0] : JSON.stringify(sc.lines[0])).slice(0, 80)

// Respuesta corta que se puede cambiar por un sticker o una reacción sin que la charla pierda sentido (sin preguntas)
function shortReply(line) {
	if (typeof line !== 'string' || line.includes('||') || /[?¿]/.test(line)) return false
	for (let i = 0; i < 4; i++) if (vary(line).length > 24) return false
	return true
}
// Parte un texto en dos mensajes como lo haría una persona ("Bien, gracias." + "¿Y tú?")
function bubbles(raw) {
	const parts = raw.split('||').map(vary).filter(Boolean)
	if (parts.length > 1) {
		if (Math.random() < 0.8) return parts
		return [joinBubbles(parts)]
	}
	const t = parts[0] || ''
	const m = t.match(/^(.{4,}?[.!?])\s+([¿¡A-ZÁÉÍÓÚÑ].{2,})$/u)
	return m && Math.random() < 0.3 ? [m[1], m[2]] : [t]
}

export class WarmupManager {
	constructor(manager) {
		this.manager = manager
		this.busy = false
		this.convos = new Map() // charlas en curso
		this.speaking = new Set() // números escribiendo en este momento
		this.nextFree = {} // cuándo puede volver a escribir cada número
		this.nextFillAt = 0
		this.busyCache = new Map()
		this.persistedAt = 0
		this.historyDirty = false
		this.groupFails = {}
		this.arcs = [] // historias de varios días en curso
		this.bdays = {} // felicitaciones de cumpleaños ya enviadas (día:de:para)
		this.streak = {} // días seguidos sanos por número
		this.nextPing = {} // cuándo «revisa el celular» cada número
		this.memo = new Map() // textos enviados hace poco por número (para no repetirse)
		this.names = new Map()
		this.phaseSaved = new Map()
		this.events = getJSON('warmup_events', []) // bitácora
		// Restricciones para la bitácora (se guardan: un reinicio o una restricción que «parpadea» no se anotan como nuevas)
		this.restrictSeen = new Set() // números con una restricción en curso
		this.restrictOff = {} // número → desde cuándo dejó de verse restringido (si regresa en menos de 1 h es la misma)
		this.restrictBase = true // sin registro guardado: las restricciones que ya había se toman como vistas
		this.genName = null
		this.saved = getJSON('warmup_contacts', {}) // contactos guardados entre tus números
		this.express = getJSON('warmup_express', {}) // arranque exprés de cada número { at, mins, done… }
		this.expressAt = 0 // próxima vuelta del arranque exprés
		this.expressN = 0 // cuántos números van en arranque exprés ahorita
		this.pinned = getJSON('warmup_pinned', {}) // chats fijados por número
		this.muted = {}
		this.queue = [] // { at, kind: 'say' | 'read' | 'view', ... }
		this.checks = [] // pruebas de entrega pendientes { at, id, from, to }
		this.fails = {} // fallos de entrega seguidos por número
		this.flags = {} // números pausados por no entregar { id: { until, reason } }
		this.recent = [] // guiones usados hace poco
		this.talk = new TalkMemory(getJSON('warmup_talk', null)) // historias de cada persona y temas ya platicados por pareja
		this.met = new Set() // parejas que ya platicaron alguna vez
		this.typoAt = new Map() // cuándo se equivocó al escribir por última vez cada número
		this.stickerAt = new Map() // último sticker en cada chat (no dos seguidos)
		this.groupNextAt = {} // cuándo puede volver a platicar cada grupo (platican a ratos, no todo el día)
		this.sorryAt = new Map() // cuándo se disculpó por contestar tarde cada número
		this.jokesUsed = [] // chistes reenviados hace poco
		this.initLog = {} // quién inició las últimas charlas de cada pareja (para turnarse)
		this.seasonCache = new Map()
		this.seasonSeen = getJSON('warmup_seasoned_seen', {})
		this.seq = 0
		this.avgLines = AVG_LINES
		this.lastActionAt = 0
		// Tras reiniciar, espera unos minutos a que los números se reconecten antes de hablar
		this.nextConvoAt = Date.now() + rnd(2, 8) * MIN
		this.nextHousekeeping = Date.now() + rnd(3, 6) * MIN
		this.profiles = new Map() // perfil de cada número (foto, nombre, info), revisado cada 12 h
		this.recentMedia = []
		this.s = this.loadSettings()
		this.custom = parseCustom(getJSON('warmup_custom', ''))
		this.groups = getJSON('warmup_groups', [])
		this.stories = getJSON('warmup_stories', {})
		this.follows = [] // seguimientos pendientes { from, to, lines, at }
		this.recentSent = new Map() // mensajes de la última hora por número (para el ritmo parejo)
		this.history = getJSON('warmup_history', []) // últimas charlas
		this.quality = {} // últimas pruebas de entrega por número: ok | slow | fail
		this.profileLog = getJSON('warmup_profile', {}) // cambios de perfil hechos por el calentamiento
		this.matHist = getJSON('warmup_maturity', {}) // madurez de cada número por día
		const readyInit = getJSON('warmup_ready', null)
		this.readyNotified = readyInit || {}
		this.readyInit = Boolean(readyInit)
		this.day = null
		this.snap = null
		this.dirty = false
		try { q.prune.run(Date.now() - 60 * DAY) } catch {}
		this.loadPairs()
		try { for (const r of q.met.all()) this.met.add(pairKey(r.a, r.b)) } catch {}
		this.restore()
		this.timer = setInterval(() => this.tick().catch(() => { this.busy = false }), 5000)
		this.timer.unref?.()
	}

	// ---- Ajustes ----
	loadSettings() { return { ...DEFAULTS, ...getJSON('warmup', {}) } }
	settings() { return { ...this.s } }
	save(partial) {
		const s = { ...this.s, ...partial }
		s.perDay = clamp(Number(s.perDay) || DEFAULTS.perDay, 1, 150)
		s.minDelay = clamp(Number(s.minDelay) || DEFAULTS.minDelay, 5, 360)
		s.maxDelay = clamp(Number(s.maxDelay) || DEFAULTS.maxDelay, s.minDelay, 720)
		s.startHour = clamp(Math.floor(Number(s.startHour) || 0), 0, 23)
		s.endHour = clamp(Math.floor(Number(s.endHour) || 24), s.startHour + 1, 24)
		for (const k of ['enabled', 'auto', 'allDay', 'express', 'media', 'stories', 'groups', 'profiles', 'contacts', 'campaignLink']) s[k] = s[k] === undefined ? DEFAULTS[k] : Boolean(s[k])
		if (!INTENSITY[s.intensity]) s.intensity = 'normal'
		s.boostUntil = Number(s.boostUntil) > Date.now() ? Math.min(Number(s.boostUntil), Date.now() + 12 * 36e5) : 0
		// Padrinos: { númeroNuevo: [números maduros que hablan con él] }
		const m = {}
		for (const [k, v] of Object.entries(s.mentors && typeof s.mentors === 'object' ? s.mentors : {})) {
			const id = Number(k)
			const list = [...new Set((Array.isArray(v) ? v : []).map(Number).filter(x => x && x !== id))].slice(0, 12)
			if (id && list.length) m[id] = list
		}
		s.mentors = m
		// Preparar para masivo: { número: fecha en que se va a usar }
		const pr = {}
		for (const [k, v] of Object.entries(s.prep && typeof s.prep === 'object' ? s.prep : {})) {
			const t = Number(v)
			if (Number(k) && t > Date.now() - 2 * DAY && t < Date.now() + 60 * DAY) pr[Number(k)] = t
		}
		s.prep = pr
		setJSON('warmup', s)
		const wasOn = this.s.enabled
		if (s.intensity !== this.s.intensity) this.logEvent('⚙️', `Intensidad: ${{ suave: 'Suave', normal: 'Normal', intenso: 'Intenso', turbo: 'Turbo', maximo: 'Máximo' }[s.intensity]}`)
		if (s.boostUntil && s.boostUntil !== this.s.boostUntil) this.logEvent('⚡', `Sesión intensiva de ${Math.round((s.boostUntil - Date.now()) / 36e5)} h`)
		if (s.enabled !== wasOn) this.logEvent(s.enabled ? '▶️' : '⏸️', s.enabled ? 'Calentamiento activado' : 'Calentamiento en pausa')
		this.s = s
		this.snap = null
		if (s.enabled && !wasOn) this.nextConvoAt = Date.now() + rnd(0.5, 3) * MIN
		if (s.enabled) this.nextConvoAt = Math.min(this.nextConvoAt, Date.now() + (s.boostUntil ? 0.5 : 20) * MIN)
		else { this.convos.clear(); this.queue = [] }
		this.dirty = true
		this.persist(true)
		return s
	}
	// Bitácora: lo que el calentamiento decidió y por qué
	logEvent(icon, text) {
		this.events = [{ at: Date.now(), icon, text }, ...(this.events || [])].slice(0, 60)
		setJSON('warmup_events', this.events)
	}
	// Qué está frenando la charla ahora (se muestra siempre que algo limite a tus números)
	limits(snap) {
		const L = snap.list, out = []
		const n = (f, t) => { const c = L.filter(f).length; if (c) out.push(t(c)) }
		n(a => a.grace, c => `🆕 ${c} número(s) llevan menos de 24 h vinculados: solo reciben mensajes`)
		n(a => !a.grace && !a.express?.on && (a.phase ?? 4) <= 2 && a.fast, c => `🚀 ${c} número(s) en arranque: platican mucho con todos tus números desde que se vinculan (tope ${capFor(1, true)}–${capFor(3, true)} al día)`)
		{ const f = Math.max(0, ...L.map(a => a.feed || 0)); n(a => a.feed > 0, c => `🤝 ${c} número(s) maduros platican hasta ${f} mensajes más al día para darles conversación a los nuevos`) }
		n(a => !a.grace && (a.phase ?? 4) <= 1 && !a.fast, c => `🐣 ${c} número(s) tienen menos de 3 días y no van del todo sanos: hablan poco (tope ${capFor(0)}–${capFor(2)} al día) para no quemarlos`)
		n(a => a.resting, c => `😴 ${c} número(s) en descanso de masivos: platican a ritmo bajo`)
		n(a => a.restricted, c => `⛔ ${c} número(s) restringidos por WhatsApp: solo contestan`)
		n(a => a.level === 'red' && !a.resting && !a.restricted, c => `🔴 ${c} número(s) en rojo (rechazos o mensajes que no se entregan): casi no envían`)
		n(a => a.level === 'yellow' && a.h?.rejections72h > 0, c => `🟡 ${c} número(s) con rechazos recientes: no pasan del ritmo normal`)
		n(a => !a.grace && !a.express?.on && (a.phase ?? 4) >= 2 && this.ageDays(a) < 14 && a.target >= a.cap, c => `📏 ${c} número(s) llegaron al tope diario por antigüedad: sube solo conforme maduran`)
		n(a => a.slow, c => `🐢 ${c} número(s) lentos: hablan a la mitad`)
		n(a => this.flagged(a.id), c => `⚠️ ${c} número(s) en pausa porque sus mensajes no llegan`)
		n(a => a.target > 0 && this.sentToday(a.id) >= a.target, c => `✅ ${c} número(s) ya cumplieron su cupo de hoy`)
		return out
	}
	customText() { return getJSON('warmup_custom', '') }
	saveCustom(text) {
		const t = String(text || '').slice(0, 30000)
		setJSON('warmup_custom', t)
		this.custom = parseCustom(t)
		return { text: t, count: this.custom.length }
	}
	unflag(id) {
		delete this.flags[id]
		this.fails[id] = 0
		this.snap = null
		this.dirty = true
		this.persist()
	}
	// Empieza una charla en cuanto se pueda (botón "Iniciar ahora")
	kick() {
		if (!this.s.enabled) throw new Error('Activa el calentamiento primero')
		this.snap = null
		this.nextConvoAt = Date.now()
		this.forceNext = true
		this.replanOnly = false
		setTimeout(() => this.tick().catch(() => {}), 50)
	}

	// ---- Estado guardado (para no cortar charlas al reiniciar) ----
	persist(force = false) {
		if (!this.dirty) return
		if (!force && Date.now() - (this.persistedAt || 0) < 10000) { this.persistLater(); return }
		this.persistedAt = Date.now()
		this.dirty = false
		setJSON('warmup_state', {
			convos: [...this.convos.values()], queue: this.queue, checks: this.checks, fails: this.fails, flags: this.flags,
			nextConvoAt: this.nextConvoAt, recent: this.recent, seq: this.seq, avgLines: this.avgLines, follows: this.follows, quality: this.quality,
			arcs: this.arcs, bdays: this.bdays, streak: this.streak, initLog: this.initLog,
			restrictSeen: [...this.restrictSeen], restrictOff: this.restrictOff, restrictAt: this.restrictAt || 0
		})
		if (this.expressN) setJSON('warmup_express', this.express)
		if (this.talk.dirty) { this.talk.dirty = false; setJSON('warmup_talk', this.talk) }
		if (this.historyDirty) { this.historyDirty = false; setJSON('warmup_history', this.history.slice(0, MAX_HISTORY)) }
	}
	// Guarda en cuanto se cumplan los 10 s, aunque no pase nada más
	persistLater() {
		if (this.persistTimer) return
		this.persistTimer = setTimeout(() => { this.persistTimer = null; this.persist() }, 10500)
		this.persistTimer.unref?.()
	}
	restore() {
		const st = getJSON('warmup_state', null)
		if (!st) return
		const now = Date.now()
		this.fails = st.fails || {}
		this.follows = (st.follows || []).filter(f => f?.lines?.length && now - f.at < 5 * DAY)
		if (!GRACE_HOURS) { let k = 0; for (const f of this.follows) if (f.grace && f.at > now) f.at = Math.min(f.at, now + (4 + 6 * k++ + rnd(0, 5)) * MIN) }
		// Lo que un número nuevo contestó («perdón, apenas vi tu mensaje») y el otro ya no respondió: lo responde ahora, cada quien
		// a su hora (no todos juntos)
		for (const h of this.history) {
			if (h.answered || !h.followUp || h.group || h.n !== 1 || h.members?.length !== 2 || now - h.at > 12 * 36e5 || !/^(Perdón, apenas|¡Gracias!)/.test(h.preview || '')) continue
			h.answered = true
			this.historyDirty = true
			if (this.follows.some(f => f.reply && f.from === h.members[1] && f.to === h.members[0])) continue
			this.follows.push({ from: h.members[1], to: h.members[0], reply: true, lines: ['{Va|Sale|Va, cuídate|No te preocupes} {😊|👍|🙌}'], at: now + rnd(3, 75) * MIN })
			this.dirty = true
		}
		this.quality = st.quality && typeof st.quality === 'object' ? st.quality : {}
		this.streak = st.streak && typeof st.streak === 'object' ? st.streak : {}
		this.initLog = st.initLog && typeof st.initLog === 'object' ? st.initLog : {}
		this.restrictOff = Object.fromEntries(Object.entries(st.restrictOff && typeof st.restrictOff === 'object' ? st.restrictOff : {}).filter(([, t]) => Number(t) > now - 7 * DAY))
		// El registro de restricciones vale si se revisó hace poco (si estuvo apagado mucho tiempo, se toma lo que hay como ya visto)
		if (Array.isArray(st.restrictSeen) && now - (Number(st.restrictAt) || 0) < 6 * 36e5) {
			this.restrictSeen = new Set(st.restrictSeen)
			this.restrictAt = Number(st.restrictAt)
			this.restrictBase = false
		}
		this.bdays = st.bdays && typeof st.bdays === 'object' ? Object.fromEntries(Object.entries(st.bdays).filter(([k]) => Number(k.split(':')[0]) >= dayKey() - 1)) : {}
		this.arcs = (st.arcs || []).filter(a => a?.steps?.length && a.i < a.steps.length && now - a.steps[a.steps.length - 1].at < 2 * DAY)
		for (const [id, f] of Object.entries(st.flags || {})) if (f?.until > now) this.flags[id] = f
		if (!this.s.enabled) return
		this.seq = st.seq || 0
		if (st.avgLines > 0) this.avgLines = clamp(st.avgLines, 1.5, 6)
		this.recent = (st.recent || []).filter(x => typeof x === 'string')
		this.checks = (st.checks || []).filter(c => c && now - c.at < 6 * 36e5)
		for (const c of st.convos || []) if (c?.order && now - (c.lastAt || 0) < 30 * 36e5) this.convos.set(c.id, c)
		// Lo que se debía hacer mientras estuvo apagado se reprograma escalonado, no todo de golpe
		let k = 0
		this.queue = (st.queue || []).filter(e => e && (e.kind === 'say' ? this.convos.has(e.convoId) : now - e.at < 12 * 36e5))
			.map(e => (e.at < now + 2 * MIN ? { ...e, at: now + (3 + k++ * rnd(1, 3)) * MIN } : e))
		for (const c of this.convos.values()) if (!this.queue.some(e => e.kind === 'say' && e.convoId === c.id)) this.convos.delete(c.id)
		if (st.nextConvoAt > this.nextConvoAt) this.nextConvoAt = st.nextConvoAt
	}

	// ---- Contadores en memoria (se recargan al cambiar de día) ----
	loadCounters() {
		const d = dayKey()
		if (this.day === d) return
		// Al cambiar de día: suma un día a la racha de los que fueron sanos ayer (o la reinicia)
		if (this.day != null && this.lastList) this.updateStreaks(this.lastList, d)
		this.day = d
		const since = startOfDay()
		this.sent = new Map(q.sentSince.all(since).map(r => [r.id, r.n]))
		this.recv = new Map(q.recvSince.all(since).map(r => [r.id, r.n]))
		this.gsent = new Map(q.groupSince.all(since).map(r => [r.id, r.n])) // lo que escribió hoy en grupos
		// Con cuántos de tus números ha platicado hoy cada uno (para repartir: que nadie se quede con 2 o 3)
		this.peers = new Map()
		this.wrote = new Map() // a quién le escribió hoy cada uno
		for (const r of q.pairs.all(since)) { this.addPeer(r.a, r.b); this.addWrote(r.a, r.b) }
		this.sentPair = new Map(q.pairs7.all(since).map(r => [`${r.a}>${r.b}`, r.n])) // cuántos mensajes le mandó hoy cada uno a cada otro
		this.snap = null
		try { q.prune.run(Date.now() - 60 * DAY) } catch {}
	}
	loadPairs() {
		this.pairs = new Map()
		for (const r of q.pairs.all(Date.now() - 14 * DAY)) {
			const k = r.a < r.b ? `${r.a}:${r.b}` : `${r.b}:${r.a}`
			this.pairs.set(k, Math.max(this.pairs.get(k) || 0, r.t))
		}
	}
	lastPair(a, b) { return this.pairs.get(a < b ? `${a}:${b}` : `${b}:${a}`) || 0 }
	addPeer(a, b) {
		if (!this.peers.has(a)) this.peers.set(a, new Set())
		if (!this.peers.has(b)) this.peers.set(b, new Set())
		this.peers.get(a).add(b)
		this.peers.get(b).add(a)
	}
	addWrote(a, b) { if (!this.wrote.has(a)) this.wrote.set(a, new Set()); this.wrote.get(a).add(b) }
	wroteTo(a, b) { this.loadCounters(); return Boolean(this.wrote.get(a)?.has(b)) }
	peersToday(id) { this.loadCounters(); return this.peers.get(id)?.size || 0 }
	talkedToday(a, b) { this.loadCounters(); return Boolean(this.peers.get(a)?.has(b)) }
	// Mensajes que «a» le ha mandado hoy a «b» (1 a 1)
	sentPairToday(a, b) { this.loadCounters(); return this.sentPair?.get(`${a}>${b}`) || 0 }
	// Al recién vinculado (aún no contesta) cada uno de tus números le escribe poco, como la gente: 2 mensajes al día como máximo
	// y con unas horas de por medio (nadie le manda 7 mensajes seguidos a quien no le contesta)
	graceRoom(st, x) {
		if (!x.grace) return true
		return this.recvToday(x.id) < GRACE_RECEIVE && this.sentPairToday(st.id, x.id) < GRACE_PER_SENDER && Date.now() - this.lastPair(st.id, x.id) >= GRACE_GAP
	}
	sentToday(id) { this.loadCounters(); return this.sent.get(id) || 0 }
	groupSentToday(id) { this.loadCounters(); return this.gsent?.get(id) || 0 }
	// Lo de grupo es una parte chica del día (~14% de su cupo): lo principal son sus chats 1 a 1 con todos
	groupRoom(a) { return Math.max(2, Math.round((a.target || 0) * GROUP_SHARE)) - this.groupSentToday(a.id) }
	// ¿Hoy le toca escribirles a todos? (el recién vinculado aún no escribe; si su espera terminó ya tarde, solo le escriben)
	writesToday(a) { return !a.grace && a.target > 0 && !this.flagged(a.id) && (a.dayFrom || 0) < 0.85 }
	// A cuántos de tus números aún no les escribe hoy (de los que le toca)
	uncoveredToday(a) {
		if (!this.writesToday(a)) return 0
		const list = this.snap?.list || []
		let n = 0
		for (const y of list) if (y.id !== a.id && (y.target > 0 || y.grace) && !this.flagged(y.id) && !this.wroteTo(a.id, y.id) && (!a.restricted || this.wroteTo(y.id, a.id) || this.writesToday(y) && !y.restricted)) n++
		return n
	}
	recvToday(id) { this.loadCounters(); return this.recv.get(id) || 0 }
	log(from, to) {
		const now = Date.now()
		q.log.run(from, to ?? null, now)
		this.loadCounters()
		this.sent.set(from, (this.sent.get(from) || 0) + 1)
		this.lastSentAt().set(from, now)
		const rs = this.recentSent.get(from) || []
		rs.push(now)
		this.recentSent.set(from, rs.filter(t => now - t < 60 * MIN))
		if (to == null) this.gsent?.set(from, (this.gsent.get(from) || 0) + 1)
		if (to != null) {
			this.recv.set(to, (this.recv.get(to) || 0) + 1)
			this.pairs.set(from < to ? `${from}:${to}` : `${to}:${from}`, now)
			this.sentPair?.set(`${from}>${to}`, (this.sentPair.get(`${from}>${to}`) || 0) + 1)
			this.addPeer(from, to)
			this.addWrote(from, to)
			this.met.add(pairKey(from, to))
		}
	}

	// Con cuántos de tus números ya platicó de ida y vuelta (30 días); se recalcula cada 10 min
	peersEverMap() {
		const now = Date.now()
		if (this.peersEverCache && now - this.peersEverAt < 10 * MIN) return this.peersEverCache
		const out = new Map(), m = new Map()
		try { for (const r of q.pairs.all(now - 30 * DAY)) { if (!out.has(r.a)) out.set(r.a, new Set()); out.get(r.a).add(r.b) } } catch {}
		for (const [x, ys] of out) { let n = 0; for (const y of ys) if (out.get(y)?.has(x)) n++; m.set(x, n) }
		this.peersEverAt = now
		this.peersEverCache = m
		return m
	}

	// ---- Análisis de cada número ----
	since(a) {
		const s = Math.max(a.linked_at || 0, a.rest_ended_at || 0)
		// Número con historia (ya se usaba antes de vincularlo): cuenta como si llevara al menos 14 días
		return a.seasoned ? Math.min(s || Infinity, Date.now() - SEASONED_DAYS * DAY) : s
	}
	// Horas desde que se vinculó (o regresó de un descanso), sin importar su historia
	linkedHours(a) { const s = Math.max(a.linked_at || 0, a.rest_ended_at || 0); return s ? (Date.now() - s) / 36e5 : 0 }
	// ¿Número con historia? Lo eliges en su ficha o se detecta solo: tenía chats de semanas antes de vincularlo (no es un número nuevo)
	seasonedOf(row) {
		if (row.warmup_seasoned === 1 || row.warmup_seasoned === 0) return row.warmup_seasoned === 1
		return this.detectSeasoned(row)
	}
	detectSeasoned(row) {
		const hit = this.seasonCache.get(row.id)
		if (hit && (hit.v || Date.now() - hit.at < 36e5)) return hit.v
		let v = false
		if (row.linked_at) {
			const cut = row.linked_at - DAY
			try {
				const c = q.oldChats.get(row.id, cut)
				const m = q.oldMsgs.get(row.id, cut)
				v = (c.n >= 12 && c.b - c.a >= 14 * DAY) || (m.n >= 25 && m.b - m.a >= 14 * DAY)
			} catch {}
		}
		this.seasonCache.set(row.id, { at: Date.now(), v })
		if (v && !this.seasonSeen[row.id]) {
			this.seasonSeen[row.id] = Date.now()
			setJSON('warmup_seasoned_seen', this.seasonSeen)
			if (Date.now() - row.linked_at < SEASONED_DAYS * DAY) this.logEvent('📱', `${row.name} ya tenía chats de antes de vincularlo: se trata como número con historia (maduro)`)
		}
		return v
	}
	setSeasoned(id, value) {
		const v = value === true || value === 1 || value === '1' ? 1 : value === false || value === 0 || value === '0' ? 0 : null
		db.prepare('UPDATE accounts SET warmup_seasoned = ? WHERE id = ?').run(v, id)
		this.seasonCache.delete(id)
		const name = q.accounts.all().find(r => r.id === id)?.name || 'Un número'
		this.logEvent('📱', `${name}: ${v === 1 ? 'marcado como número con historia (se trata como maduro)' : v === 0 ? 'marcado como número nuevo' : 'número con historia en automático'}`)
		this.snap = null
		this.snapshot(true)
		return this.numberDetail(id)
	}
	ageDays(a) { const s = this.since(a); return s ? Math.floor((Date.now() - s) / DAY) : 0 }
	ageHours(a) { const s = this.since(a); return s ? (Date.now() - s) / 36e5 : 0 }
	// Horario de sueño propio (de -1 a +2 h); el fin de semana todos se levantan una hora más tarde
	sleepShift(a, wd) { return Math.floor(hash01(a.id, 7) * 4) - 1 + (isWeekend(wd) ? 1 : 0) }
	awake(a, hour, wd = tzNow().wd) { return CURVE[((hour + (a.zoneShift || 0) - this.sleepShift(a, wd)) % 24 + 24) % 24] }
	restDays() { const r = getJSON('rest_days', [0]); return Array.isArray(r) ? r : [0] }
	// Ese día habla un poco más o menos (0.7–1.15); los días de descanso, menos
	dayFactor(a, rest, wd) {
		const f = 0.7 + hash01(a.id, this.day) * 0.45
		return rest.includes(wd) ? f * 0.6 : f
	}
	flagged(id) { const f = this.flags[id]; return Boolean(f && f.until > Date.now()) }

	// MODO AUTOMÁTICO: según estado, rechazos, antigüedad, masivos de hoy e intensidad
	autoBase(a, h, camp) {
		if (!h || a.grace) return 0
		if (h.restrictedUntil) return 6 // restringido: no puede iniciar chats nuevos, solo contesta
		// Descanso de masivos: el descanso es de masivos, no de platicar; charlar con tus números le ayuda a recuperarse
		if (h.restUntil) return h.rejections24h >= 2 ? 6 : 40
		if (h.level === 'red') return h.rejections24h >= 2 ? 3 : 0 // con rechazos, muy poco; si sus mensajes no se entregan, nada
		const age = h.ageDays
		// Que platiquen mucho todo el día, como alguien que usa WhatsApp de verdad. Arranque rápido: un número nuevo y sano
		// platica como quien acaba de cambiar de número (con el arranque exprés, hasta 200 el primer día); los maduros
		// 175–205. Si no va del todo sano, menos, pero lo suficiente para platicar con todos.
		// «Casi nadie le contesta» es de sus masivos: para platicar con tus números no cuenta (al contrario, que le contesten
		// le ayuda). Solo los rechazos de WhatsApp le bajan la charla, y aun así platica con todos.
		const fast = this.fastOk(a)
		let base
		if (age < 14 && fast && a.express?.done) base = 175 // terminó su arranque exprés: platica como cualquier número activo
		else if (age < 3) base = fast ? 60 + 40 * age : 25 + 15 * age
		else if (h.level === 'yellow' && !lowReplyOnly(h)) base = 60
		else if (age < 14) base = fast ? 175 : age < 7 ? 70 : 100
		else if (age < 30) base = 175
		else base = 205
		// Mezcla con masivos: por cada 4 mensajes de masivo, uno de charla con tus números (hasta 15 más)
		if (camp >= 10 && h.level === 'green') base += Math.min(15, Math.round(camp * 0.25))
		if (a.recovering) base *= 0.5 // acaba de salir de una restricción: regresa poco a poco
		if (holidayOf()) base *= 1.15 // en días festivos la gente platica más
		return base * this.prepFactor(a) * this.multiplierFor(a) * this.streakBonus(a)
	}
	boostActive() { return Number(this.s.boostUntil) > Date.now() }
	// ¿Modo acelerado? (Turbo o sesión intensiva)
	hot() { return this.s.intensity === 'turbo' || this.s.intensity === 'maximo' || this.boostActive() }
	// Solo se acelera a los números sanos: en verde, o nuevos (o con pocas respuestas en masivos) sin rechazos.
	// Antes un número de menos de 3 días quedaba fuera (salía en amarillo por nuevo) y hablaba casi nada en Máximo;
	// lo que lo protege es el tope diario por antigüedad. Restringidos, lentos, en descanso o con rechazos: máximo lo normal.
	multiplierFor(a) {
		const m = INTENSITY[this.s.intensity || 'normal'] * (this.boostActive() ? BOOST : 1)
		const sound = !a.restricted && !a.slow && !a.recovering && !a.resting && (a.level === 'green' || (a.level === 'yellow' && !(a.h?.rejections72h > 0)))
		return sound ? m : Math.min(1, m)
	}
	// Racha sana: +4% por cada día seguido sin problemas (hasta +50%)
	streakBonus(a) {
		const healthy = a.level === 'green' && !a.restricted && !a.slow && !a.resting
		return healthy ? 1 + Math.min(0.5, 0.04 * (this.streak[a.id]?.n || 0)) : 1
	}
	updateStreaks(list, d) {
		for (const a of list) {
			const st = this.streak[a.id] ||= { n: 0, day: null }
			if (st.day === d) continue
			const healthy = a.level === 'green' && !a.restricted && !a.slow && !this.flagged(a.id) && !a.resting
			st.n = healthy ? st.n + 1 : 0
			st.day = d
		}
		this.dirty = true
	}
	// ¿Va bien para el arranque rápido? Número nuevo (sin historia) en verde, o en amarillo solo por ser nuevo,
	// sin rechazos, sin lentitud, sin restricción ni descanso y entregando sus mensajes
	fastOk(a) {
		const h = a.h
		if (!h || a.seasoned) return false
		const newOnly = h.level === 'yellow' && (/calentando/.test(h.reason || '') || lowReplyOnly(h))
		return (h.level === 'green' || newOnly) && !(h.rejections72h > 0) && !a.restricted && !a.recovering && !a.resting && !a.slow && !this.flagged(a.id)
	}
	// Por qué no va en arranque rápido (para explicarlo en su ficha)
	fastWhy(a) { return a.seasoned ? 'Tiene historia: ya se trata como maduro' : this.healthWhy(a) }
	// Qué problema tiene para platicar a buen ritmo (null = va sano)
	healthWhy(a) {
		const h = a.h || {}
		if (this.flagged(a.id)) return 'Sus mensajes no les llegan a tus otros números'
		if (a.restricted) return 'WhatsApp lo restringió'
		if (a.recovering) return 'Está saliendo de una restricción'
		if (a.resting) return 'Está en descanso de masivos'
		if (a.slow) return 'Sus mensajes tardan en llegar'
		if (h.rejections72h > 0) return 'Tuvo rechazos en los últimos 3 días'
		if (h.level === 'red' || (h.level === 'yellow' && !lowReplyOnly(h) && !/calentando/.test(h.reason || ''))) return h.reason || 'Su estado no está en verde'
		return null
	}

	// ---- Arranque exprés ----
	// Cómo va un número: { on, pct, goals, eta… } mientras dura, { done } cuando ya terminó, null si no le toca
	expressOf(a, vol, recv, mates, ready) {
		const now = Date.now()
		let st = this.express[a.id]
		// Lo volviste a vincular o ya pasaron dos semanas: ese arranque ya no cuenta
		if (st && ((a.linked_at && st.at < a.linked_at - 5 * MIN) || (st.done && now - st.done > 14 * DAY) || (ready && !st.done && !st.off))) { delete this.express[a.id]; st = null; this.saveExpress() }
		if (st?.done) return { on: false, done: st.done, mins: Math.round(st.mins || 0), pct: 1 }
		if (st?.off || a.grace || (!st && ready) || !this.s.enabled || (!this.s.express && !st?.manual)) return null
		const why = this.healthWhy(a) ||
			(a.restricted_until && now - a.restricted_until < 14 * DAY ? 'WhatsApp lo restringió hace poco: sube con calma' : null) ||
			(mates < 1 ? 'No hay otro número sano conectado para platicar' : null)
		if (!st) {
			if (why) return { on: false, why, pct: 0 }
			st = this.express[a.id] = { at: now, mins: 0, next: now + rnd(0.5, 2) * MIN }
			this.logEvent('⚡', `${a.name} empezó su arranque exprés: platica con todos tus números hasta quedar listo`)
			this.saveExpress()
		}
		// Si otros números se desconectan un momento (al reiniciar, por ejemplo) no se le piden menos metas
		if (mates >= (st.mates || 0)) Object.assign(st, { mates, matesAt: now })
		else if (now - st.matesAt > 30 * MIN) st.mates = mates
		const goals = this.expressGoals(a, st, vol, recv, st.mates)
		const all = goals.reduce((n, g) => n + g.w, 0)
		const pct = goals.reduce((n, g) => n + g.w * Math.min(1, g.n / g.need), 0) / all
		st.p0 ??= pct
		const mins = st.mins || 0
		if (!why && mins >= EXPRESS.minMins && goals.every(g => g.n >= g.need || (!g.core && mins >= EXPRESS.softMins))) {
			// Lo que escribió en el arranque va aparte: el resto del día sigue platicando a ritmo normal
			Object.assign(st, { done: now, day: dayKey(), sent0: this.sentToday(a.id), from0: this.dayFracAt(now) })
			this.saveExpress()
			return { on: false, done: now, mins: Math.round(mins), pct: 1 }
		}
		// Lo que le falta, al ritmo que lleva
		const rate = mins >= 8 && pct > st.p0 ? (pct - st.p0) / mins : 1 / 60
		const eta = Math.round(clamp(Math.max(EXPRESS.minMins - mins, (1 - pct) / Math.max(rate, 1 / 180)), 3, 240))
		return { on: !why, why, pct: Math.min(0.99, pct), eta, mins: Math.round(mins), goals: goals.map(({ key, n, need, text, detail }) => ({ key, n, need, ok: n >= need, text, detail })) }
	}
	// Sus metas y cuánto lleva de cada una. Las principales (core) no se perdonan; las demás dejan de esperarse a los 100 min
	expressGoals(a, st, vol, recv, mates) {
		const peers = Math.min(a.seasoned ? 6 : EXPRESS.peers, Math.max(1, mates)) // el que ya se usaba antes necesita menos
		const msgs = Math.min(a.seasoned ? 25 : EXPRESS.msgs, 10 + 10 * peers)
		const sent = vol?.n || 0, got = recv || 0
		const goals = [
			{ key: 'charlas', core: true, w: 30, n: Math.min(a.peersEver || 0, peers), need: peers, text: peers === 1 ? 'Platicar con tu otro número' : `Platicar con ${peers} de tus números` },
			{ key: 'mensajes', core: true, w: 40, n: Math.min(sent, msgs) + Math.min(got, msgs), need: msgs * 2, text: `Mandar y recibir ${msgs} mensajes`, detail: `${Math.min(sent, msgs)} y ${Math.min(got, msgs)}` },
			{ key: 'entrega', core: true, w: 5, n: Math.min(3, (this.quality[a.id] || []).slice(-6).filter(x => x === 'ok').length), need: 3, text: 'Que sus mensajes lleguen' }
		]
		if (this.s.contacts) {
			let n = 0
			for (const x of this.rows || []) if (x.id !== a.id && this.saved[`${a.id}>${x.id}`] && this.saved[`${x.id}>${a.id}`]) n++
			goals.push({ key: 'contactos', w: 10, n: Math.min(n, peers), need: peers, text: 'Guardarse como contactos' })
		}
		if (this.s.profiles) {
			const p = this.profiles.get(a.id)
			const photo = Boolean(p?.picture || st.noPhoto || !this.s.media || !library.count('image'))
			goals.push({ key: 'perfil', w: 5, n: p?.at ? (p.about || st.noAbout ? 1 : 0) + (photo ? 1 : 0) : 0, need: 2, text: 'Foto e info de perfil' })
		}
		if (this.s.stories) goals.push({ key: 'estado', w: 5, n: st.noStory || (this.stories[a.id] || 0) > Date.now() - 4 * DAY ? 1 : 0, need: 1, text: 'Publicar un estado' })
		if (this.s.groups && mates >= 2 && !st.noGroup) goals.push({ key: 'grupo', w: 10, n: st.group ? 1 : 0, need: 1, text: 'Platicar en un grupo' })
		return goals
	}
	saveExpress() { setJSON('warmup_express', this.express) }
	// Con cuántos de tus números ya platicó de ida y vuelta (sin esperar al recuento de cada 10 min)
	twoWay(id) { try { return q.twoWay.get(id, Date.now() - 30 * DAY, id, Date.now() - 30 * DAY).n } catch { return 0 } }
	// Botón «Calentar ya» (o detenerlo) en la ficha de un número
	setExpress(id, on) {
		const a = this.snapshot(true).byId.get(id)
		if (!a) throw Object.assign(new Error('Ese número no está conectado'), { status: 404 })
		if (on) {
			if (!this.s.enabled) throw new Error('Activa el calentamiento primero')
			if (a.phase >= 4) throw new Error('Ese número ya está listo')
			const why = this.healthWhy(a)
			if (why) throw new Error(`Por ahora no conviene acelerarlo: ${why}`)
			this.express[id] = { at: Date.now(), mins: 0, next: Date.now(), manual: true }
			this.logEvent('⚡', `${a.name} empezó su arranque exprés: platica con todos tus números hasta quedar listo`)
			this.expressAt = 0
		} else {
			this.express[id] = { at: Date.now(), off: true }
			this.logEvent('⚡', `Detuviste el arranque exprés de ${a.name}: sigue a su ritmo`)
		}
		this.saveExpress()
		this.snapshot(true)
		return this.numberDetail(id)
	}
	// Abre los chats de los números en arranque exprés: hasta 4 a la vez cada uno, primero con quien nunca ha platicado
	expressStep(snap, h, wd) {
		const now = Date.now()
		const dt = Math.min(1, (now - (this.expressLast || now)) / MIN)
		this.expressLast = now
		if (!this.inWindow(h)) return
		let live = null
		for (const a of snap.list) {
			const st = this.express[a.id]
			if (!a.express?.on || !st || this.awake(a, h, wd) < 0.2) continue // de madrugada duerme, como todos
			st.mins = (st.mins || 0) + dt
			if (now < (st.next || 0) || !this.live(a.id) || this.busyReal(a.id)) continue
			live ||= this.liveIds()
			const need = a.express.goals?.some(g => (g.key === 'charlas' || g.key === 'mensajes') && !g.ok)
			const recent = (this.recentSent.get(a.id) || []).filter(t => now - t < 10 * MIN).length
			if (recent >= EXPRESS.burst || (live.per.get(a.id) || 0) >= (need ? EXPRESS.live : 2)) { st.next = now + rnd(8, 25) * 1000; continue }
			const ok = this.expressTalk(a, snap, h, wd, live)
			st.next = now + rnd(25, ok ? 85 : 45) * 1000
			if (ok) live = null
		}
	}
	expressTalk(a, snap, h, wd, live) {
		const now = Date.now()
		const cands = []
		for (const x of snap.list) {
			if (x.id === a.id || x.grace || !this.live(x.id) || this.flagged(x.id) || this.onlyReplies(x) || this.busyReal(x.id) || this.inConvoWith(a.id, x.id)) continue
			const aw = this.awake(x, h, wd)
			if (aw < 0.25 || (live.per.get(x.id) || 0) > PER_NUMBER || !this.canSpeak(x, false, EXPRESS.extra)) continue
			let w = (0.3 + aw) * Math.sqrt(relWeight(relOf(a.id, x.id), h, wd)) / (1 + this.pairToday(a.id, x.id))
			if (!this.met.has(pairKey(a.id, x.id))) w *= 8 // primero, con quien nunca ha platicado
			else if (now - this.lastPair(a.id, x.id) < 8 * MIN) w *= 0.05 // deja descansar el chat un rato
			w *= x.express?.on ? 0.4 : (x.phase ?? 4) >= 3 ? 1.5 : 1 // dos nuevos entre sí, menos; con los maduros, más
			cands.push({ x, w })
		}
		const x = weighted(cands, c => c.w)?.x
		if (!x) return null
		// Casi siempre le escribe el otro y él contesta
		const first = !this.met.has(pairKey(a.id, x.id))
		const his = Math.random() < (first ? 0.75 : 0.6)
		const [from, to] = his ? [x, a] : [a, x]
		if (!this.canSpeak(from, false, EXPRESS.extra)) return null
		const t = this.talkFor(from, to, relOf(from.id, to.id), h, wd, moments(h, wd), true, { express: true, nuevo: his ? 'b' : 'a' })
		if (!t) return null
		this.countPair(from.id, to.id)
		this.noteInit(from.id, to.id)
		return this.startConvo({ members: [from.id, to.id], order: t.order, lines: t.lines, engine: true, express: true, topic: t.keys.join(' + ') }, { lines: t.lines }, false)
	}
	// Lo demás de una cuenta que se usa: contactos, info y foto de perfil, un estado y un grupo (una cosa a la vez, repartidas)
	async expressCare(snap, h, wd) {
		if (this.caring || !this.inWindow(h)) return
		const now = Date.now()
		const a = snap.list.find(x => x.express?.on && this.live(x.id) && this.awake(x, h, wd) >= 0.2 && now >= (this.express[x.id]?.care || 0))
		if (!a) return
		const st = this.express[a.id]
		st.care = now + rnd(25, 60) * 1000
		const session = this.manager.sessions.get(a.id)
		const prof = this.profiles.get(a.id)
		const open = new Set((a.express.goals || []).filter(g => !g.ok).map(g => g.key))
		const mins = st.mins || 0
		const todo = []
		if (!prof?.at) todo.push({ w: 50, run: async () => {
			const p = await session.getProfile()
			this.profiles.set(a.id, { at: Date.now(), picture: Boolean(p.picture), name: Boolean(p.name), about: Boolean(p.status) })
		} })
		if (open.has('contactos')) {
			const pairs = snap.list.filter(x => x.id !== a.id && this.wroteTo(a.id, x.id) && this.wroteTo(x.id, a.id)).flatMap(x => [[a, x], [x, a]]).filter(([m, o]) => !this.saved[`${m.id}>${o.id}`] && this.live(m.id))
			if (pairs.length) todo.push({ w: 10, run: () => this.saveContactOf(...pick(pairs)) })
		}
		if (open.has('perfil') && prof?.at && mins >= 6) {
			if (!prof.about && !st.noAbout) todo.push({ w: 3, run: () => this.changeAbout(a), fail: () => { st.noAbout = true } })
			if (mins >= 10 && !prof.picture && !st.noPhoto && this.s.media && library.count('image')) todo.push({ w: 3, run: async () => { if (!await this.changePhoto(a)) st.noPhoto = true }, fail: () => { st.noPhoto = true } })
		}
		if (open.has('estado') && mins >= 14) todo.push({ w: 3, run: () => this.postStory(a, snap, h, wd), fail: () => { st.noStory = (st.storyFails = (st.storyFails || 0) + 1) >= 2 } })
		if (open.has('grupo') && mins >= 12 && now - (st.hello || 0) > 20 * MIN) todo.push({ w: 3, run: () => this.expressGroup(a, st, snap, h, wd) })
		const job = weighted(todo, x => x.w)
		if (!job) return
		this.caring = true
		try { await job.run() } catch { job.fail?.() } finally { this.caring = false; this.snap = null; this.dirty = true }
	}
	// Entra a uno de los grupos de tus números (o se crea uno), lo presentan y saluda
	async expressGroup(a, st, snap, h, wd) {
		const fail = () => { if ((st.groupFails = (st.groupFails || 0) + 1) >= 2) st.noGroup = true }
		const sound = x => !x.grace && x.level !== 'red' && !x.restricted && !this.flagged(x.id) && this.live(x.id)
		const groups = this.groupsList()
		let g = groups.find(x => x.members.includes(a.id))
		if (!g) {
			const open = groups.filter(x => x.members.length < 20 && snap.byId.has(x.owner) && sound(snap.byId.get(x.owner)))
			g = weighted(open, x => 0.2 + groupWeight(this.kindOf(x), h, wd)) || null
			if (g) {
				try { await this.manager.sessions.get(g.owner).addToGroup(g.jid, [jidOf(a.phone)]) } catch { return fail() }
				g.members.push(a.id)
				g.lastAdd = Date.now()
				setJSON('warmup_groups', this.groups)
			} else if (groups.length < 3) {
				const ok = snap.list.filter(x => x.id !== a.id && sound(x) && this.met.has(pairKey(a.id, x.id)))
				if (ok.length < 2) return
				const owner = [...ok].sort((x, y) => this.since(x) - this.since(y))[0] // lo crea el de más tiempo
				const kind = ['amigos', 'familia', 'trabajo'].find(k => !groups.some(x => this.kindOf(x) === k))
				g = await this.newGroup(owner, [owner, a, ...weightedSample(ok.filter(x => x.id !== owner.id), () => 1, irnd(3, 6))], kind)
			}
			if (!g?.members.includes(a.id)) return fail()
		}
		if (this.groupBusy(g.jid)) return
		const mates = weightedSample(snap.list.filter(x => x.id !== a.id && g.members.includes(x.id) && sound(x) && this.canSpeak(x, false, EXPRESS.extra)), x => 0.1 + this.awake(x, h, wd), 2)
		if (!mates.length) return
		const who = [mates[0].id, (mates[1] || mates[0]).id, a.id]
		const rows = welcomeGroup(this.names.get(a.id)?.first || 'el nuevo', this.lifeFor(a).g)
		const lines = rows.map(x => x[1])
		st.hello = Date.now()
		this.startConvo({ group: g.jid, members: [...new Set(who)], order: rows.map(x => who[x[0]]), lines, engine: true, express: true }, { lines }, false)
	}
	// Fase del programa: 0 recién vinculado · 1 primeros pasos · 2 socializando · 3 activo · 4 listo.
	// En arranque exprés avanza según sus metas; cuando las completa queda listo (mientras siga sano).
	phaseOf(a) {
		const x = a.express
		if (x?.done && !this.healthWhy(a)) return 4
		if (x?.on) return x.pct < 0.3 ? 1 : x.pct < 0.65 ? 2 : 3
		return this.phaseByDays(a)
	}
	// Sin arranque exprés (lo apagaste o tuvo problemas), por días: si va sano y ya platicó con varios de tus números,
	// adelanta (día 2, día 5 y listo el día 10); si no, días 3, 7 y 14.
	phaseByDays(a) {
		if (a.grace) return 0
		const days = this.ageHours(a) / 24
		const fast = this.fastOk(a)
		const peers = a.peersEver || 0
		if (days < (fast && peers >= FAST_PEERS[0] ? 2 : 3)) return 1
		if (days < (fast && peers >= FAST_PEERS[1] ? 5 : 7)) return 2
		if (days < (fast ? FAST_READY_DAY : 14) || (a.mature?.score ?? 0) < 70 || a.level !== 'green') return 3
		return 4
	}
	phaseProgress(a) {
		if (a.express?.on) return a.express.pct
		const days = this.ageHours(a) / 24
		const fast = this.fastOk(a), peers = a.peersEver || 0
		const path = (from, to, need) => clamp(Math.min((days - from) / (to - from), need ? peers / need : 1), 0, 1)
		switch (a.phase) {
			case 0: return clamp(this.linkedHours(a) / (a.seasoned ? SEASONED_GRACE_HOURS : GRACE_HOURS), 0, 1)
			case 1: return Math.max(path(1, 3), fast ? path(1, 2, FAST_PEERS[0]) : 0)
			case 2: return Math.max(path(3, 7), fast ? path(2, 5, FAST_PEERS[1]) : 0)
			case 3: return clamp(Math.min(days / (fast ? FAST_READY_DAY : 14), (a.mature?.score ?? 0) / 70), 0, 1)
			default: return 1
		}
	}
	// Cuándo pasa a la siguiente fase y qué le falta (texto para la pantalla)
	phaseNext(a) {
		if (a.express?.on) return `Listo ${inMins(a.express.eta)}`
		const days = this.ageHours(a) / 24
		const fast = this.fastOk(a), peers = a.peersEver || 0, score = a.mature?.score ?? 0
		const when = d => { const h = (d - days) * 24; return h <= 1 ? 'en menos de 1 h' : h < 36 ? `en ~${Math.round(h)} h` : `en ~${Math.round(h / 24)} días` }
		const step = (label, fastDay, slowDay, need) => {
			if (!fast) return `${label} ${when(slowDay)}`
			if (peers >= need) return `${label} ${when(fastDay)}`
			const n = `${need - peers} de tus números más`
			return days >= fastDay ? `${label} en cuanto platique con ${n} (o ${when(slowDay)})` : `${label} ${when(fastDay)} si platica con ${n} (si no, ${when(slowDay)})`
		}
		switch (a.phase) {
			case 0: { const left = (a.seasoned ? SEASONED_GRACE_HOURS : GRACE_HOURS) - this.linkedHours(a); return `Primeros pasos ${left <= 1 ? 'en menos de 1 h' : `en ~${Math.round(left)} h`}` }
			case 1: return step('Socializando', 2, 3, FAST_PEERS[0])
			case 2: return step('Activo', 5, 7, FAST_PEERS[1])
			case 3: {
				const d = fast ? FAST_READY_DAY : 14
				const need = [days < d ? when(d) : null, score < 70 ? `al llegar a madurez 70 (va en ${score})` : null, a.level !== 'green' ? 'cuando esté en verde' : null].filter(Boolean)
				return `Listo para masivos ${need.join(' y ') || 'muy pronto'}`
			}
			default: return ''
		}
	}

	// Preparar para masivo: los 5 días previos sube poco a poco (hasta ×1.75); 2 días después, charla de recuperación
	prepFactor(a) {
		const t = this.s.prep?.[a.id]
		if (!t) return 1
		const d = (t - Date.now()) / DAY
		if (d > 5) return 1
		if (d > 0) return 1 + (5 - d) * 0.15
		if (d > -2) return 1.3
		return 1
	}
	// Señales de lentitud: la mitad o más de las últimas pruebas llegaron tarde o no llegaron
	isSlow(id) {
		const last = (this.quality[id] || []).slice(-8)
		return last.length >= 4 && last.filter(x => x !== 'ok').length / last.length >= 0.5
	}
	addQuality(id, r, snap) {
		const was = this.isSlow(id)
		this.quality[id] = [...(this.quality[id] || []), r].slice(-10)
		this.dirty = true
		if (!was && this.isSlow(id) && !this.flagged(id)) {
			this.snap = null
			const name = snap?.byId.get(id)?.name || 'Un número'
			this.logEvent('🐢', `${name}: sus mensajes tardan en llegar; habla a la mitad`)
			sendPush({ title: `🐢 ${name}: sus mensajes tardan en llegar`, body: 'El calentamiento bajó su ritmo a la mitad para cuidarlo. Evita usarlo en masivos hasta que se normalice.', url: '/#/settings' })
		}
	}

	// Madurez 0–100: antigüedad, charlas, con cuántos habla, perfil completo y salud
	maturity(a, vol, recv) {
		const age = Math.min(1, this.ageDays(a) / 14) * 35
		const talk = Math.min(1, ((vol?.n || 0) + (recv || 0)) / 150) * 25
		const peers = Math.min(1, (vol?.peers || 0) / 3) * 10
		const p = this.profiles.get(a.id)
		const known = p && 'picture' in p
		const prof = known ? (p.picture ? 6 : 0) + (p.name ? 4 : 0) + (p.about ? 5 : 0) : 7
		const health = a.level === 'green' ? 15 : a.level === 'yellow' ? 7 : 0
		let score = Math.round(age + talk + peers + prof + health)
		// En arranque exprés la madurez va con sus metas (al completarlas queda en 72 o más y luego sigue subiendo con los días)
		if (a.express?.on) score = Math.max(score, Math.round(12 + 57 * a.express.pct))
		else if (a.express?.done && !this.healthWhy(a)) score = Math.max(score, 72)
		if (this.flagged(a.id) || a.restricted) score = Math.round(score * 0.5)
		const tips = []
		if (this.flagged(a.id)) tips.push('Sus mensajes no les llegan a tus otros números: puede estar restringido')
		if (a.restricted) tips.push('WhatsApp lo restringió: solo contesta, no inicia charlas')
		if (a.recovering) tips.push('Saliendo de una restricción: habla a la mitad unos días')
		if (a.slow) tips.push('Sus mensajes tardan en llegar: habla a la mitad hasta que se normalice')
		if (known && !p.picture) tips.push('Ponle foto de perfil')
		if (known && !p.name) tips.push('Ponle nombre al perfil')
		if (known && !p.about) tips.push('Escribe una info en su perfil')
		if (this.ageDays(a) < 3) tips.push(a.express?.done ? 'Es nuevo: empieza con pocos masivos, el tope sube cada día' : 'Aún es nuevo: no lo uses en masivos grandes')
		else if ((vol?.peers || 0) < 2) tips.push('Le falta hablar con más de tus números')
		const gain = 2.5 + 25 * 2 * Math.max(1, a.target) / 150
		const readyIn = score >= 70 ? 0 : Math.min(30, Math.ceil((70 - score) / gain))
		return { score, label: score >= 70 ? 'Listo' : score >= 40 ? 'Templado' : 'Frío', readyIn, tips }
	}

	// Foto del momento: números conectados con su salud, cupo y madurez (se recalcula cada minuto)
	snapshot(force = false) {
		this.loadCounters()
		if (!force && this.snap && Date.now() - this.snap.at < MIN) return this.snap
		const s = this.s
		const now = Date.now()
		const { wd } = tzNow()
		const rest = this.restDays()
		const camp = campaignToday(startOfDay())
		// Pausas por no entregar que ya terminaron: se borran y el número empieza de cero (si no, la primera falla lo volvía a pausar)
		for (const [id, f] of Object.entries(this.flags)) if (!f || f.until <= now) { delete this.flags[id]; this.fails[id] = 0; this.dirty = true }
		const vol = new Map(q.vol.all(now - 14 * DAY).map(r => [r.id, r]))
		const recv14 = new Map(q.recvSince.all(now - 14 * DAY).map(r => [r.id, r.n]))
		const peersEver = this.peersEverMap()
		const list = []
		const rows = q.accounts.all()
		this.names = personaNames(rows.map(r => r.id))
		this.rows = rows
		// Primera vuelta sin registro guardado: las restricciones que ya había se toman como vistas (no se anotan como nuevas)
		if (this.restrictBase) {
			this.restrictBase = false
			for (const row of rows) if (row.restricted_until) this.restrictSeen.add(row.id)
			this.restrictAt = now
			this.dirty = true
		}
		else if (now - (this.restrictAt || 0) > 10 * MIN) { this.restrictAt = now; this.dirty = true }
		for (const row of rows) {
			const sst = this.manager.sessions.get(row.id)?.status
			if (sst !== 'connected') continue
			row.seasoned = this.seasonedOf(row)
			const a = { ...row, grace: this.linkedHours(row) < (row.seasoned ? SEASONED_GRACE_HOURS : GRACE_HOURS), campaign: camp.get(row.id) || 0 }
			let h = null
			try { h = accountHealth(a.id, 'connected') } catch {}
			// Con historia: la antigüedad (y el amarillo por «recién vinculado») sale del número, no de cuándo se vinculó
			if (h && a.seasoned) {
				const young = h.level === 'yellow' && (h.ageDays || 0) < 3 && !(h.rejections72h > 0) && /calentando/.test(h.reason || '')
				h = { ...h, ageDays: Math.max(h.ageDays || 0, this.ageDays(a)), ...(young ? { level: 'green' } : {}) }
			}
			a.h = h
			a.level = h?.level || 'red'
			a.resting = Boolean(h?.restUntil || (a.rest_until && a.rest_until > now))
			a.restricted = Boolean(h?.restrictedUntil)
			a.restrictedUntil = h?.restrictedUntil || null
			a.slow = this.isSlow(a.id)
			// Horario según la lada: un número de Tijuana vive dos horas antes que uno de la Ciudad de México
			try { const lh = localHour(a.phone, now); a.zoneShift = ((lh - tzNow(now).h + 36) % 24) - 12 } catch { a.zoneShift = 0 }
			if (a.restricted) {
				if (this.restrictOff[a.id]) { delete this.restrictOff[a.id]; this.dirty = true } // regresó luego luego: es la misma restricción
				if (!this.restrictSeen.has(a.id)) {
					this.restrictSeen.add(a.id)
					this.dirty = true
					this.logEvent('⛔', `WhatsApp restringió a ${a.name}: solo contesta hasta que se le quite`)
				}
			}
			else if (this.restrictSeen.has(a.id)) {
				// Se le quitó si WhatsApp lo confirma o si pasa 1 h sin que regrese (si vuelve antes, es la misma restricción)
				const off = this.restrictOff[a.id] || now
				if (!this.restrictOff[a.id]) { this.restrictOff[a.id] = now; this.dirty = true }
				if (!a.restricted_until || now - off >= 36e5) {
					this.restrictSeen.delete(a.id)
					delete this.restrictOff[a.id]
					this.dirty = true
					this.logEvent('🩹', `A ${a.name} se le quitó la restricción: regresa poco a poco`)
				}
			}
			a.recovering = !a.restricted && Boolean(a.restricted_until && a.restricted_until <= now && now - a.restricted_until < RECOVER_DAYS * DAY)
			a.peersEver = peersEver.get(a.id) || 0
			a.fast = this.fastOk(a)
			list.push(a)
		}
		// Números sanos con los que puede platicar cada uno (para saber cuánto pedirle a uno en arranque exprés)
		const sound = new Set(list.filter(a => !a.grace && !this.flagged(a.id) && !this.onlyReplies(a)).map(a => a.id))
		this.expressN = 0
		for (const a of list) {
			const h = a.h
			let base
			a.persona = persona(a.id)
			a.target = 0
			if (!this.express[a.id]?.done) {
				if (this.express[a.id] || this.s.express) a.peersEver = this.twoWay(a.id)
				// (si por sus días y su madurez ya está listo, no le toca)
				a.mature = this.maturity(a, vol.get(a.id), recv14.get(a.id))
			}
			a.express = this.expressOf(a, vol.get(a.id), recv14.get(a.id), sound.size - (sound.has(a.id) ? 1 : 0), a.mature ? this.phaseByDays(a) === 4 : false)
			if (a.express?.on) this.expressN++
			if (s.auto) base = this.autoBase(a, h, a.campaign)
			else base = a.grace || a.level === 'red' ? 0 : a.restricted ? Math.min(s.perDay, 3) : Math.min(s.perDay, 3 + 2 * this.ageDays(a)) * (a.recovering ? 0.5 : 1) * this.prepFactor(a) * this.multiplierFor(a)
			a.target = base ? Math.max(1, Math.round(base * this.dayFactor(a, rest, wd))) : 0
			if (!s.auto) a.target = Math.min(Math.round(s.perDay * this.multiplierFor(a)), a.target)
			a.cap = capFor(this.ageDays(a), a.fast)
			a.target = Math.min(a.target, a.cap)
			// El día que termina su periodo de gracia solo le toca lo que queda del día (sin atracón en la tarde)
			a.dayFrom = 0
			const graceEnd = Math.max(a.linked_at || 0, a.rest_ended_at || 0) + (a.seasoned ? SEASONED_GRACE_HOURS : GRACE_HOURS) * 36e5
			if (!a.grace && graceEnd > startOfDay()) {
				a.dayFrom = this.dayFracAt(graceEnd)
				if (a.target) a.target = Math.max(2, Math.round(a.target * clamp(1 - a.dayFrom, 0.3, 1)))
			}
			if (a.slow && a.target) a.target = Math.max(1, Math.round(a.target * 0.5))
			// En arranque exprés: lo que le falta para sus metas y un poco más (sin repartirlo en todo el día)
			if (a.express?.on || (a.express?.done && a.fast)) a.cap = Math.max(a.cap, EXPRESS.cap)
			if (a.express?.on) {
				const left = a.express.goals.find(g => g.key === 'mensajes')
				a.target = Math.min(a.cap - 5, Math.max(a.target, this.sentToday(a.id) + (left ? left.need - left.n : 0) + 25))
			}
			const st = this.express[a.id]
			if (a.express?.done && st?.day === dayKey() && a.target) {
				a.pace0 = { sent: st.sent0 || 0, from: st.from0 || 0 }
				a.target = Math.min(a.cap - 5, a.pace0.sent + Math.round(base * clamp(1 - a.pace0.from, 0.1, 1)))
			}
			if (this.flagged(a.id)) a.target = 0
			a.mature = this.maturity(a, vol.get(a.id), recv14.get(a.id))
			a.phase = this.phaseOf(a)
			// Se guarda en la cuenta para que los masivos ajusten su límite diario según la madurez
			const prevPh = this.phaseSaved.get(a.id)
			if (prevPh && prevPh.phase !== a.phase && !(a.phase === 4 && !this.readyNotified[a.id])) this.logEvent('🎓', `${a.name} pasó a la fase ${a.phase + 1}: ${PHASES[a.phase].label}`)
			if (!prevPh || prevPh.phase !== a.phase || Math.abs(prevPh.score - a.mature.score) >= 3) {
				try { db.prepare('UPDATE accounts SET warmup_phase = ?, warmup_score = ? WHERE id = ?').run(a.phase, a.mature.score, a.id) } catch {}
				this.phaseSaved.set(a.id, { phase: a.phase, score: a.mature.score })
			}
		}
		// Todos con todos, todos los días: a cada quien le alcanza el cupo para platicar con todos tus números (con charlas
		// cortas si hace falta). El que solo contesta, lo justo para contestarle a todos. Nunca pasa su tope por antigüedad.
		if (s.auto) for (const a of list) {
			if (a.grace || !(a.target > 0) || this.flagged(a.id)) continue
			const floor = Math.round((this.onlyReplies(a) ? COVER_REPLY : COVER_MSGS) * (list.length - 1) * clamp(1 - (a.dayFrom || 0), 0.3, 1))
			if (floor > a.target) a.target = Math.min(a.cap, floor)
		}
		// Si hay números en arranque, los maduros y sanos platican más para darles conversación (sin quedarse sin cupo)
		const newbies = list.filter(a => (a.express?.on || (a.fast && (a.phase ?? 4) <= 2)) && !a.grace && a.target > 0)
		const veteran = a => !a.express?.on && (a.seasoned || this.ageDays(a) >= 7)
		const feeders = list.filter(a => (a.phase ?? 4) >= 3 && veteran(a) && a.target > 0 && a.level === 'green' && !a.restricted && !a.slow && !a.resting && !this.flagged(a.id))
		const feed = feeders.length ? Math.min(60, Math.round(newbies.reduce((n, a) => n + a.target, 0) * 0.7 / feeders.length)) : 0
		for (const f of feeders) { f.feed = Math.max(0, Math.min(f.cap, f.target + feed) - f.target); f.target += f.feed }
		this.snap = { at: now, list, byId: new Map(list.map(a => [a.id, a])), hasElders: list.some(a => (a.phase ?? 0) >= 2) }
		// Con pocos números se platica más con cada uno (como con tus contactos de siempre): 20 números → 6 al día por pareja, 8 → 12
		this.pairCap = clamp(Math.ceil(100 / Math.max(1, list.length - 1)), PAIR_PER_DAY, 12)
		// Padrinos automáticos: un número nuevo sin padrinos elegidos recibe a los 3 más maduros y sanos
		const elders = list.filter(x => (x.phase ?? 0) >= 3 && veteran(x) && this.mentorOk(x.id)).sort((x, y) => (y.mature?.score ?? 0) - (x.mature?.score ?? 0))
		for (const a of list) a.autoMentors = (a.phase ?? 4) <= 1 && !this.mentorsOf(a.id).length ? elders.filter(x => x.id !== a.id).slice(0, 3).map(x => x.id) : []
		this.lastList = list
		this.trackMaturity(list)
		return this.snap
	}
	// Guarda la madurez del día y avisa cuando un número queda listo para masivos
	trackMaturity(list) {
		const d = String(dayKey())
		const day = this.matHist[d] ||= {}
		for (const a of list) {
			day[a.id] = a.mature.score
			if (a.phase === 4 && !this.readyNotified[a.id]) {
				this.readyNotified[a.id] = Date.now()
				const x = a.express?.done && Date.now() - a.express.done < 36e5 ? a.express : null
				if (this.readyInit && this.s.enabled) {
					sendPush({ title: `✅ ${a.name} ya está listo para masivos`, body: x ? 'Terminó su arranque exprés. Por ser nuevo empieza con pocos envíos y el tope sube solo cada día.' : `Madurez ${a.mature.score}/100 en el calentamiento.`, url: '/#/warmup' })
					this.logEvent('✅', x ? `${a.name} quedó listo para masivos en ${x.mins >= 90 ? `${Math.round(x.mins / 30) / 2} h` : `${x.mins} min`} de arranque exprés` : `${a.name} quedó listo para masivos (madurez ${a.mature.score})`)
				}
			} else if ((a.phase <= 2 || a.mature.score < 55) && this.readyNotified[a.id]) delete this.readyNotified[a.id]
		}
		if (!this.readyInit) this.readyInit = true // la primera vez no avisa de los que ya estaban listos
		if (Date.now() - (this.matSavedAt || 0) > 10 * MIN) {
			this.matSavedAt = Date.now()
			for (const k of Object.keys(this.matHist)) if (Number(k) < Number(d) - 35) delete this.matHist[k]
			setJSON('warmup_maturity', this.matHist)
			setJSON('warmup_ready', this.readyNotified)
		}
	}
	// Cuánto subió (o bajó) la madurez en los últimos 7 días
	weekDelta(id, score) {
		const d = dayKey()
		for (const back of [7, 6, 8, 5, 9, 4, 3, 2, 1]) {
			const v = this.matHist[String(d - back)]?.[id]
			if (v != null) return score - v
		}
		return null
	}
	live(id) { return this.manager.sessions.get(id)?.status === 'connected' }
	// El tope por antigüedad es firme: cerca de él ya no empieza charlas y lo extra para terminar una cabe dentro del tope
	canSpeak(a, continuing, extra = 0) {
		if (a.grace || !(a.target > 0)) return false
		const cap = a.cap ?? Infinity
		return this.sentToday(a.id) < (continuing ? Math.min(a.target + OVERFLOW + extra, cap) : Math.min(a.target + extra, cap - OVERFLOW))
	}
	// Contestar lo que le acaban de escribir aunque ya no le quede cupo del día (nadie se queda sin respuesta). No si está en
	// su espera, si hoy no debe enviar (rojo, mensajes que no llegan), si está restringido o si ya llegó a su tope por antigüedad
	canAnswer(a) { return Boolean(a) && !a.grace && a.target > 0 && !a.restricted && a.level !== 'red' && !this.flagged(a.id) && this.sentToday(a.id) < (a.cap ?? Infinity) - 1 }
	// Solo contesta (no inicia charlas): restringido por WhatsApp o en rojo por rechazos o mensajes que no llegan
	onlyReplies(a) { return Boolean(a.restricted || (a.level === 'red' && !a.resting)) }
	// Cuántos mensajes le quedan antes del tope (para no pasarse con burbujas, correcciones o un mensaje equivocado)
	roomLeft(a) { return Math.max(1, (a.cap ?? Infinity) - this.sentToday(a.id)) }
	// ¿Está ocupado en algo real? (un chat con un cliente o un envío masivo en los últimos minutos)
	// (los masivos ya no cuentan: un número que hace masivos también platica con tus números, como una persona;
	// solo espera mientras está escribiendo uno, porque nadie escribe en dos chats a la vez)
	busyReal(id) {
		// Está escribiendo un mensaje de un envío masivo
		if ((this.manager.sessions.get(id)?.campaignTypingUntil || 0) > Date.now()) return true
		// Se revisa muchas veces por minuto: se guarda la respuesta 20 s
		const hit = this.busyCache.get(id)
		if (hit && Date.now() - hit.at < 20000) return hit.v
		const since = Date.now() - 3 * MIN
		let v = false
		try { v = q.recentOut.all(id, since).some(r => !isOwnJid(r.jid)) } catch {}
		this.busyCache.set(id, { at: Date.now(), v })
		return v
	}
	inWindow(hour) {
		const s = this.s
		return s.allDay || (hour >= s.startHour && hour < s.endHour)
	}
	// JID con el que este número tiene guardado el chat del otro (puede estar como @lid)
	chatJid(accountId, phone) {
		const pn = jidOf(phone)
		let best = pn
		let bestTs = q.chatTs.get(accountId, pn)?.last_ts ?? -1
		for (const { lid } of q.lidsOf.all(pn)) {
			const t = q.chatTs.get(accountId, lid)?.last_ts ?? -1
			if (t > bestTs) { best = lid; bestTs = t }
		}
		return best
	}
	group() { return this.groups.find(g => g?.jid) || null }
	// ¿Ya hay una charla en curso en ese grupo? (una a la vez, si no se enciman los mensajes)
	groupBusy(jid) { for (const c of this.convos.values()) if (c.group === jid) return true; return false }
	// ¿Lo de grupos va dentro de su parte del día? (en total, ~14% de lo que se escribe)
	groupShareOk(snap) {
		let all = 0, g = 0
		for (const a of snap.list) { all += this.sentToday(a.id); g += this.groupSentToday(a.id) }
		return g <= all * GROUP_SHARE + 6
	}
	groupsList() { return this.groups.filter(g => g?.jid) }
	// El tipo de un grupo viejo (de antes de los tipos) se deduce de su nombre
	kindOf(g) { return g?.kind || (/famil|primo/i.test(g?.subject || '') ? 'familia' : 'amigos') }
	available() {
		const m = this.s.media
		const card = Boolean(m && cardFont())
		return { image: m && library.count('image') > 0, audio: m && library.count('audio') > 0, sticker: m && library.count('sticker') > 0, gif: m && library.count('gif') > 0, location: m, contact: m, card, textSticker: card }
	}

	// Red de quién platica con quién (últimos 7 días) con su relación
	network(list) {
		const ids = new Set(list.map(a => a.id))
		const agg = new Map()
		try {
			for (const r of q.pairs7.all(Date.now() - 7 * DAY)) {
				if (!ids.has(r.a) || !ids.has(r.b)) continue
				const k = pairKey(r.a, r.b)
				agg.set(k, (agg.get(k) || 0) + r.n)
			}
		} catch {}
		return {
			nodes: list.map(a => ({ id: a.id, name: a.name, phase: a.phase, score: a.mature?.score ?? 0 })),
			edges: [...agg].map(([k, n]) => { const [a, b] = k.split(':').map(Number); return { a, b, n, rel: relOf(a, b) } })
		}
	}
	hourlyToday(sod) {
		const out = Array(24).fill(0)
		try { for (const { ts } of q.perDay.all(sod)) out[tzNow(ts).h]++ } catch {}
		return out
	}

	// Por qué ahora hay poca o ninguna charla (para que no parezca que no funciona)
	diagnose(snap, h) {
		const out = []
		const list = snap.list
		if (!this.s.enabled) return ['El calentamiento está en pausa']
		if (list.length < 2) return [`Necesitas al menos 2 números conectados (ahora: ${list.length})`]
		if (!this.inWindow(h)) out.push('Es fuera del horario que elegiste')
		else if (CURVE[h] < 0.15) out.push('Es de madrugada: casi todos «duermen» y solo hay charla muy de vez en cuando (así se ve natural)')
		const speakers = list.filter(a => this.canSpeak(a, false))
		if (!speakers.length) {
			const grace = list.filter(a => a.grace).length, quota = list.filter(a => !a.grace && a.target > 0 && this.sentToday(a.id) >= a.target).length
			const stopped = list.filter(a => !a.grace && a.target === 0).length
			if (quota) out.push(`${quota} número(s) ya cumplieron su cupo de hoy: mañana siguen (o sube la intensidad)`)
			if (grace) out.push(`${grace} número(s) llevan menos de 24 h vinculados: solo reciben mensajes`)
			if (stopped) out.push(`${stopped} número(s) no envían hoy (en pausa, restringidos, en descanso o con rechazos)`)
		} else if (speakers.length === 1 && !list.some(a => a.id !== speakers[0].id && this.allowedPair(speakers[0].id, a.id))) out.push('Solo un número puede hablar y no tiene con quién (revisa sus padrinos)')
		const busy = list.filter(a => this.busyReal(a.id)).length
		if (busy) out.push(`${busy} número(s) están atendiendo a un cliente en este momento: retoman en unos minutos`)
		return out
	}

	// ---- Estado para la pantalla ----
	status() {
		const s = this.s
		const snap = this.snapshot()
		const { h, m, wd } = tzNow()
		const list = snap.list
		const total = list.reduce((n, a) => n + a.target, 0)
		const sent = list.reduce((n, a) => n + this.sentToday(a.id), 0)
		const w = CURVE[h]
		const sod = startOfDay()
		const week = Array(7).fill(0)
		try {
			for (const { ts } of q.perDay.all(sod - 6 * DAY)) {
				const i = 6 - Math.floor((sod + DAY - 1 - ts) / DAY)
				if (i >= 0 && i < 7) week[i]++
			}
		} catch {}
		const speakers = list.filter(a => !a.grace && a.target > 0).length
		let peers = new Map()
		try { peers = new Map(q.peersToday.all(sod).map(r => [r.id, r.n])) } catch {}
		const g = this.group()
		const allGroups = this.groupsList().map(x => ({ subject: x.subject, members: (x.members || []).length, kind: this.kindOf(x) }))
		const files = library.list()
		return {
			...s,
			eligible: list.length,
			running: s.enabled && list.length >= 2 && speakers >= 1,
			plan: {
				totalPerDay: total,
				sentToday: sent,
				activity: !this.inWindow(h) ? 'fuera' : w >= 0.7 ? 'alta' : w >= 0.3 ? 'media' : 'baja',
				nextConvoIn: s.enabled ? Math.max(0, Math.round((this.nextConvoAt - Date.now()) / MIN)) : null,
				activeConvos: this.convos.size,
				typingNow: this.speaking.size,
				startHour: s.allDay ? 0 : s.startHour,
				endHour: s.allDay ? 24 : s.endHour,
				week,
				dayLeft: Math.round(curveLeft(h, m) / DAY_SUM * 100)
			},
			group: g ? { subject: g.subject, members: (g.members || []).length } : null,
			library: { images: files.filter(f => f.kind === 'image').length, audios: files.filter(f => f.kind === 'audio').length, stickers: files.filter(f => f.kind === 'sticker').length, gifs: files.filter(f => f.kind === 'gif').length, files },
			customCount: this.custom.length,
			groupsList: allGroups, // (no «groups»: ese nombre es el interruptor de los ajustes)
			events: (this.events || []).slice(0, 25),
			uniqueMedia: this.uniqueSent || 0,
			generatedMedia: this.genSent || 0,
			holiday: holidayOf()?.title || null,
			test: this.test ? { ...this.test, results: this.test.results.map(r => ({ id: r.id, name: r.name, toName: r.toName, state: r.state, ms: r.ms, error: r.error })) } : null,
			pendingFollows: this.follows.length,
			why: this.diagnose(snap, h),
			protection: (() => { try { return protectionStatus(this.manager) } catch { return null } })(),
			limits: this.limits(snap),
			boostUntil: this.boostActive() ? this.s.boostUntil : 0,
			hot: this.hot(),
			history: this.history.slice(0, 15),
			network: this.network(list),
			hourly: this.hourlyToday(sod),
			phases: PHASES.map(x => ({ label: x.label, desc: x.desc })),
			rels: RELS,
			arcs: this.arcs.filter(x => snap.byId.has(x.a) && snap.byId.has(x.b)).slice(0, 12).map(x => ({ key: x.key, a: x.a, b: x.b, eventAt: x.eventAt, step: x.i, steps: x.steps.length, nextAt: x.steps[x.i]?.at || null })),
			birthdays: list.filter(a => birthdayOf(a.id) === dayOfYear()).map(a => a.id),
			contactsSaved: Object.values(this.saved).filter(x => x?.ok).length,
			constancy: this.constancyList(),
			coverage: (() => { const c = this.coverage(snap); return { done: c.done, total: c.total, missing: c.missing.slice(0, 40) } })(),
			numbers: list.map(a => ({
				id: a.id, name: a.name, sentToday: this.sentToday(a.id), receivedToday: this.recvToday(a.id), target: a.target,
				ageDays: this.ageDays(a), asleep: this.awake(a, h, wd) < 0.15, grace: a.grace, resting: a.resting,
				level: a.level, campaignToday: a.campaign, flagged: this.flagged(a.id) ? this.flags[a.id] : null,
				restrictedUntil: a.restrictedUntil, recovering: a.recovering,
				mentors: this.mentorsOf(a.id), godchildren: this.godchildrenOf(a.id), mentorsPaused: this.mentorsOf(a.id).filter(m => !this.mentorOk(m)),
				slow: a.slow, prepAt: this.s.prep?.[a.id] || null, cap: a.cap, atCap: a.target >= a.cap, seasoned: Boolean(a.seasoned),
				peersToday: peers.get(a.id) || 0, convos: this.convCount(a.id), busyReal: this.busyReal(a.id), weekDelta: this.weekDelta(a.id, a.mature.score),
				maturity: a.mature,
				inConvo: [...this.convos.values()].some(c => c.members.includes(a.id)),
				persona: this.names.get(a.id) || null,
				express: a.express || null,
				phase: a.phase, phaseLabel: PHASES[a.phase]?.label, phaseDesc: PHASES[a.phase]?.desc, phaseNext: this.phaseNext(a) || PHASES[a.phase]?.next, phaseProgress: this.phaseProgress(a), fast: Boolean(a.fast),
				autoMentors: a.autoMentors || [],
				streak: this.streak[a.id]?.n || 0, streakBonus: Math.round((this.streakBonus(a) - 1) * 100),
				risk: a.h?.risk ? { score: a.h.risk.score, level: a.h.risk.level, label: a.h.risk.label, reasons: a.h.risk.reasons.slice(0, 4), good: a.h.risk.good || [] } : null,
				suggestedDaily: a.h?.suggestedDaily ?? null, brakes: a.h?.brakes || [], manualDaily: a.h?.manual || 0,
				contacts: Object.entries(this.saved).filter(([k, v]) => v?.ok && k.startsWith(`${a.id}>`)).length
			}))
		}
	}

	// ---- Motor ----
	async tick() {
		if (this.busy || !this.s.enabled) return
		const now = Date.now()
		// Sin nada pendiente no se toca la base de datos
		const due = now >= this.nextConvoAt || now >= this.nextFillAt || now >= this.expressAt || now >= this.nextHousekeeping || this.queue.some(e => e.at <= now) || this.checks.some(c => c.at <= now)
		if (!due) return
		this.busy = true
		try {
			const snap = this.snapshot()
			this.runChecks(snap)
			if (snap.list.length < 2) {
				if (now >= this.nextConvoAt) this.nextConvoAt = now + rnd(3, 8) * MIN
				if (now >= this.nextHousekeeping) this.nextHousekeeping = now + 10 * MIN
				return
			}
			// 0) «Revisa el celular»: cada número se conecta un momento varias veces al día, sin escribir
			{
				const { h: hh, wd: wdd } = tzNow()
				for (const a of snap.list) {
					if (this.nextPing[a.id] == null) { this.nextPing[a.id] = now + rnd(1, 40) * MIN; continue }
					if (this.nextPing[a.id] > now) continue
					const w = this.awake(a, hh, wdd)
					this.nextPing[a.id] = now + (w < 0.3 ? rnd(90, 240) : rnd(25, 100) / Math.max(w, 0.3)) * MIN
					if (w >= 0.3 && !this.speaking.has(a.id)) {
						this.manager.sessions.get(a.id)?.online(irnd(15, 60) * 1000)?.catch?.(() => {})
						// Sesión de uso: ya que abrió WhatsApp, lee y contesta lo pendiente de una vez (en ráfaga)
						let k = 0
						for (const ev of this.queue) {
							if (ev.at <= now || ev.at > now + 20 * MIN) continue
							if (ev.kind === 'read' && ev.readerId === a.id) { ev.at = now + rnd(5, 40) * 1000; this.dirty = true }
							else if (ev.kind === 'say') {
								const c = this.convos.get(ev.convoId)
								if (c && c.order[c.i] === a.id) { ev.at = now + (20 + 25 * k++ + rnd(0, 30)) * 1000; this.dirty = true }
							}
						}
					}
				}
			}
			// 1) Lecturas y vistas de estados pendientes: el que recibió se conecta y abre el chat
			for (const ev of this.queue.filter(e => (e.kind === 'read' || e.kind === 'view') && e.at <= now)) {
				this.queue = this.queue.filter(e => e !== ev)
				this.dirty = true
				const id = ev.readerId
				const session = this.manager.sessions.get(id)
				if (!session || !this.live(id)) continue
				try {
					await session.online(irnd(12, 40) * 1000)
					if (ev.kind === 'view') {
						await session.viewStatus(ev.poster, ev.msgId)
						// A veces contesta el estado («¿Dónde es eso?») y el otro le responde
						const viewer = snap.byId.get(id), poster = snap.byId.get(ev.posterId)
						if (viewer && poster && (viewer.phase ?? 4) >= 2 && Math.random() < 0.22 && this.convos.size < this.maxActive(snap.list) && this.convCount(id) < PER_NUMBER && this.convCount(poster.id) < PER_NUMBER + 1 && !this.inConvoWith(id, poster.id) && this.allowedPair(id, poster.id)) {
							const [q, ans] = pick(STATUS_PAIRS)
							const lines = [{ media: 'statusReply', statusId: ev.msgId, poster: ev.poster, statusText: ev.text || '', text: q }, ans]
							this.startConvo({ members: [id, poster.id], order: [id, poster.id], lines, statusReply: true }, { lines }, false)
						}
					} else {
						const chat = ev.group || this.chatJid(id, ev.fromPhone)
						await session.markRead(chat)
						// De vez en cuando destaca (⭐) un mensaje, sobre todo fotos, ubicaciones o contactos
						if (ev.msgId && !ev.group && Math.random() < (ev.media ? 0.12 : 0.02)) await session.starMessage(chat, ev.msgId, false).catch(() => {})
					}
				} catch {}
			}
			// 2) Varios números pueden escribir a la vez (cada uno en su teléfono), pero cada número un mensaje a la vez
			let acted = false
			const maxPar = Math.max(this.hot() ? PARALLEL + 2 : PARALLEL, Math.ceil(snap.list.length / 3)) + Math.min(6, this.expressN * 2)
			for (const ev of this.queue.filter(e => e.kind === 'say' && e.at <= Date.now()).sort((a, b) => a.at - b.at)) {
				if (this.speaking.size >= maxPar) break
				const c = this.convos.get(ev.convoId)
				if (!c) { this.queue = this.queue.filter(e => e !== ev); this.dirty = true; continue }
				const sp = c.order[c.i]
				if (this.speaking.has(sp) || (this.nextFree[sp] || 0) > Date.now()) continue
				this.queue = this.queue.filter(e => e !== ev)
				this.dirty = true
				this.speaking.add(sp)
				acted = true
				this.say(ev, snap).catch(() => {}).finally(() => {
					this.speaking.delete(sp)
					this.nextFree[sp] = Date.now() + irnd(4, 12) * 1000 // respiro de ese número antes de su siguiente mensaje
					this.dirty = true
					this.persist()
				})
			}
			// 2b) Números en arranque exprés: les abre chats con todos y va completando lo demás (contactos, perfil, estado, grupo)
			if (Date.now() >= this.expressAt) {
				this.expressAt = Date.now() + (this.expressN ? 8000 : MIN)
				if (this.expressN) {
					const { h, wd } = tzNow()
					this.expressStep(snap, h, wd)
					this.expressCare(snap, h, wd).catch(() => {})
				}
			}
			// 3) ¿Empieza otra charla? Además del ritmo planeado, si hay pocos platicando a esta hora y va atrasado, arranca otra
			const { h, m, wd } = tzNow()
			let fill = false
			if (Date.now() >= this.nextFillAt) {
				this.nextFillAt = Date.now() + rnd(0.5, 1.5) * MIN
				this.dayFrac = this.dayFracAt(Date.now())
				fill = this.needsFill(snap, h, m, wd)
			}
			const regular = Date.now() >= this.nextConvoAt
			if (regular || fill) {
				const force = this.forceNext
				this.forceNext = false
				const go = force || fill || (!this.replanOnly && this.inWindow(h))
				const r = go ? this.spawn(snap, h, wd, force) : 'skip'
				if (fill && !regular) this.nextFillAt = Date.now() + rnd(1, 4) * MIN
				// Si todos están ocupados en otras charlas, la nueva solo se pospone unos minutos
				else if (r === 'busy') { this.nextConvoAt = Date.now() + rnd(2, 6) * MIN; this.replanOnly = false }
				else this.scheduleNextConvo(snap)
				this.dirty = true
			}
			// 4) Tareas de fondo: perfil, grupo y estados
			if ((!acted && Date.now() >= this.nextHousekeeping) || Date.now() >= this.nextHousekeeping + 3 * MIN) {
				this.nextHousekeeping = Date.now() + rnd(4, 9) * MIN
				await this.housekeeping(snap)
			}
		} finally {
			this.busy = false
			this.persist()
		}
	}

	async housekeeping(snap) {
		const now = Date.now()
		{
			const sod = startOfDay()
			for (const row of q.accounts.all().filter(r => this.constCache?.get(r.id)?.sod !== sod).slice(0, 3)) this.constancyOf(row.id)
		}
		// Perfil (foto, nombre, info) de un número a la vez, cada 12 h
		const stale = snap.list.find(a => (this.profiles.get(a.id)?.at || 0) < now - 12 * 36e5)
		if (stale) {
			try {
				const p = await this.manager.sessions.get(stale.id).getProfile()
				this.profiles.set(stale.id, { at: now, picture: Boolean(p.picture), name: Boolean(p.name), about: Boolean(p.status) })
				this.snap = null
			} catch { this.profiles.set(stale.id, { ...(this.profiles.get(stale.id) || {}), at: now - 11 * 36e5 }) }
		}
		try { this.weeklyReport(snap) } catch {}
		// Prueba de entrega automática: una vez al día, entre 9 y 11
		{
			const { h: hh } = tzNow()
			const d = String(dayKey())
			if (hh >= 9 && hh < 11 && getJSON('warmup_lasttest', null) !== d && !this.test?.running && snap.list.length >= 2) {
				setJSON('warmup_lasttest', d)
				this.runTest('auto').catch(() => {})
			}
		}
		const { h, wd } = tzNow()
		if (!this.inWindow(h) || CURVE[h] < 0.6) return
		await this.maybeProfileChange(snap).catch(() => {})
		await this.maybeSaveContact(snap).catch(() => {})
		await this.maybePinChat(snap).catch(() => {})
		await this.maybeMuteGroup(snap).catch(() => {})
		await this.ensureGroup(snap).catch(() => {})
		await this.maybeStory(snap, h, wd).catch(() => {})
	}

	// Crea un grupo entre tus números; devuelve el grupo (null si WhatsApp no dejó)
	async newGroup(owner, members, kind) {
		const now = Date.now(), subject = pick(GROUP_KINDS[kind].names)
		const session = this.manager.sessions.get(owner.id)
		let gid = null
		try { gid = await session.createGroup(subject, members.filter(a => a.id !== owner.id).map(a => jidOf(a.phone))) }
		catch (e) { this.logEvent('👥', `No se pudo crear el grupo «${subject}» (${String(e?.message || 'error').slice(0, 50)}); se intenta de nuevo en unas horas`); return null }
		if (!gid) return null
		// Solo cuentan los que de verdad quedaron dentro (WhatsApp a veces no deja agregar a alguno)
		let confirmed = members
		try {
			await sleep(3000)
			const phones = new Set(await session.groupParticipantPhones(gid))
			if (phones.size) confirmed = members.filter(a => a.id === owner.id || phones.has(digits(a.phone)))
		} catch {}
		const g = { jid: gid, owner: owner.id, members: confirmed.map(a => a.id), subject, kind, at: now, lastAdd: confirmed.length < members.length ? now : 0 }
		this.groups = [...this.groupsList(), g]
		setJSON('warmup_groups', this.groups)
		resetOwnCache()
		this.logEvent('👥', `Se creó el grupo «${subject}» con ${confirmed.length} de tus números${confirmed.length < members.length ? ` (${members.length - confirmed.length} no se pudieron agregar; se reintenta después)` : ''}`)
		this.lastActionAt = Date.now() + irnd(20, 60) * 1000
		return g
	}
	// Un grupo entre tus números, como el de la familia o los amigos
	async ensureGroup(snap) {
		if (!this.s.groups) return
		const now = Date.now()
		const ok = snap.list.filter(a => !a.grace && !a.express?.on && (a.phase ?? 4) >= 2 && a.level !== 'red' && !this.flagged(a.id) && (this.ageDays(a) >= 2 || a.express?.done) && !this.busyReal(a.id))
		const groups = this.groupsList()
		// Hasta 3 grupos (amigos, familia, trabajo) según cuántos números haya; uno nuevo cada 8 h como máximo
		const maxGroups = ok.length >= 6 ? 3 : ok.length >= 4 ? 2 : 1
		const lastCreated = Math.max(0, ...groups.map(g => g.at || 0))
		if (groups.length < maxGroups && ok.length >= 3 && now - (this.lastGroupTry || 0) > 3 * 36e5 && (!groups.length || now - lastCreated > 8 * 36e5)) {
			this.lastGroupTry = now
			const have = new Set(groups.map(g => this.kindOf(g)))
			const kind = ['amigos', 'familia', 'trabajo'].find(k => !have.has(k))
			if (!kind) return
			const def = GROUP_KINDS[kind]
			// Integrantes: los que tienen esa relación entre sí, empezando por el más antiguo
			const owner = [...ok].sort((a, b) => this.since(a) - this.since(b))[0]
			const affinity = x => ok.filter(y => y.id !== x.id && relOf(x.id, y.id) === def.rel).length + (relOf(owner.id, x.id) === def.rel ? 2 : 0)
			const members = [owner, ...ok.filter(x => x.id !== owner.id).sort((x, y) => affinity(y) - affinity(x)).slice(0, irnd(4, 8))]
			if (members.length < 3) return
			await this.newGroup(owner, members, kind)
			return
		}
		// Suma a un número a algún grupo (uno cada 4 h por grupo como máximo)
		for (const g of groups) {
			const add = ok.find(a => !g.members.includes(a.id) && (this.kindOf(g) === 'amigos' || relOf(g.owner, a.id) === GROUP_KINDS[this.kindOf(g)]?.rel || Math.random() < 0.3))
			if (add && g.members.length < 16 && now - (g.lastAdd || 0) > 4 * 36e5 && this.live(g.owner)) {
				try {
					await this.manager.sessions.get(g.owner).addToGroup(g.jid, [jidOf(add.phone)])
					g.members.push(add.id)
				} catch {}
				g.lastAdd = now
				setJSON('warmup_groups', this.groups)
				return
			}
		}
	}

	// Estados (historias): cada número publica uno cada 1–2 días y medio; tus otros números lo ven
	async maybeStory(snap, h, wd) {
		if (!this.s.stories || Math.random() > (holidayOf() ? 0.7 : 0.35)) return
		const now = Date.now()
		const holi = Boolean(holidayOf())
		const due = snap.list.filter(a => !a.grace && (a.phase ?? 4) >= 2 && a.level !== 'red' && !this.flagged(a.id) && this.canSpeak(a, true) && this.awake(a, h, wd) >= 0.6 &&
			now - (this.stories[a.id] || 0) > (holi ? 0.6 : 0.9 + hash01(a.id, this.day) * 1.6) * DAY && !this.busyReal(a.id))
		const a = pick(due)
		if (a) await this.postStory(a, snap, h, wd)
	}
	async postStory(a, snap, h, wd) {
		const now = Date.now()
		// Solo lo ven tus otros números vinculados (nunca contactos ni clientes)
		const viewers = snap.list.filter(x => x.id !== a.id && digits(x.phone) && digits(x.phone) !== digits(a.phone) && isOwnJid(jidOf(x.phone)))
		if (!viewers.length) return
		const session = this.manager.sessions.get(a.id)
		const jids = viewers.map(x => jidOf(x.phone))
		const hol = holidayOf()
		const useCard = this.available().card && (hol || Math.random() < 0.45)
		const img = !useCard && this.s.media && Math.random() < 0.4 ? this.pickMedia('image') : null
		let storyText = ''
		const text = () => (storyText = styleText(vary(pick(STORY_TEXTS)), a.persona))
		let res
		if (useCard) {
			// Tarjeta del momento: la fecha especial, buenos días, buenas noches, fin de semana o bendiciones
			const spec = cardSpec(hol ? 'holiday' : h < 12 ? 'morning' : h >= 20 ? 'night' : [5, 6, 0].includes(wd) ? 'weekend' : 'blessing', { wd, holiday: hol })
			storyText = spec.title
			res = await session.postStatus({ image: await makeCard(spec), mimetype: 'image/jpeg', caption: Math.random() < 0.3 ? text() : undefined }, jids)
			this.genSent = (this.genSent || 0) + 1
		} else res = img
			? await session.postStatus({ image: (await this.uniqueMedia('image', img.path)).buffer, mimetype: 'image/jpeg', caption: Math.random() < 0.6 ? text() : undefined }, jids)
			: await session.postStatus({ text: text() }, jids, { backgroundColor: pick(STORY_COLORS), font: irnd(0, 4) })
		this.stories[a.id] = now
		setJSON('warmup_stories', this.stories)
		this.log(a.id, null)
		this.lastActionAt = Date.now() + irnd(15, 40) * 1000
		// Los demás lo van viendo a lo largo del día, cuando están despiertos
		if (res?.id) {
			for (const v of viewers) {
				if (Math.random() > 0.85) continue
				const t = this.replyTiming(v, h, wd)
				this.queue.push({ at: now + t.readIn + rnd(1, 120) * MIN, kind: 'view', readerId: v.id, poster: res.from, posterId: a.id, msgId: res.id, text: storyText })
			}
			this.dirty = true
		}
	}

	// Lee un archivo de la biblioteca y lo devuelve como versión única (si no se puede, el original)
	async uniqueMedia(kind, file) {
		const buf = fs.readFileSync(file)
		if (!await hasFfmpeg()) return { buffer: buf, unique: false }
		const fn = { image: variantImage, audio: variantAudio, sticker: variantSticker, gif: variantGif }[kind]
		try { const out = await fn(buf); this.uniqueSent = (this.uniqueSent || 0) + 1; return { buffer: out, unique: true } }
		catch { return { buffer: buf, unique: false } }
	}

	pickMedia(kind) {
		const files = library.list().filter(f => f.kind === kind)
		if (!files.length) return null
		const f = weighted(files, x => (this.recentMedia.includes(x.name) ? 0.1 : 1))
		this.recentMedia = [f.name, ...this.recentMedia].slice(0, 6)
		return { ...f, path: path.join(MEDIA_DIR, f.name) }
	}

	// Prueba de entrega: el mensaje debe aparecer en el otro número. Si no le llega varias veces, se pausa.
	runChecks(snap) {
		const now = Date.now()
		const due = this.checks.filter(c => c.at <= now)
		if (!due.length) return
		this.checks = this.checks.filter(c => c.at > now)
		this.dirty = true
		for (const c of due) {
			if (!this.live(c.to)) continue // el otro estaba desconectado: no cuenta
			// Primera revisión a los 3 min; si aún no llega, otra a los 10 min (llegó tarde = señal de lentitud)
			if (q.hasMsg.get(c.to, c.id)) { this.fails[c.from] = 0; this.addQuality(c.from, c.stage === 1 ? 'ok' : c.stage === 2 ? 'slow' : 'ok', snap); continue }
			if (c.stage === 1) { this.checks.push({ ...c, at: now + 7 * MIN, stage: 2 }); continue }
			this.fails[c.from] = (this.fails[c.from] || 0) + 1
			if (this.fails[c.from] >= FAILS_TO_FLAG && !this.flagged(c.from)) {
				const name = snap.byId.get(c.from)?.name || 'Un número'
				this.flags[c.from] = { until: now + FLAG_HOURS * 36e5, at: now, reason: `${this.fails[c.from]} mensajes seguidos no llegaron a tus otros números` }
				this.logEvent('⚠️', `${snap.byId.get(c.from)?.name || 'Un número'}: sus mensajes no llegan; pausado ${FLAG_HOURS} h`)
				this.snap = null
				sendPush({ title: `⚠️ ${name}: sus mensajes no llegan`, body: 'El calentamiento lo pausó 12 h. Puede estar restringido por WhatsApp: no lo uses en masivos por ahora.', url: '/#/settings' })
				for (const cv of [...this.convos.values()]) if (cv.members.includes(c.from)) this.end(cv.id, 'pausada')
			}
			this.addQuality(c.from, 'fail', snap)
		}
	}

	// ---- Padrinos y emparejamiento por madurez ----
	mentorsOf(id) { return (this.s.mentors?.[id] || []).map(Number) }
	// Un padrino solo cuenta si está sano: conectado, en verde, sin restricción, sin descanso y sin señales de lentitud
	mentorOk(id) {
		const a = this.snap?.byId.get(id)
		return Boolean(a && a.level === 'green' && !a.restricted && !a.resting && !a.slow && !this.flagged(id))
	}
	godchildrenOf(id) { return Object.keys(this.s.mentors || {}).map(Number).filter(t => this.mentorsOf(t).includes(id)) }
	// Todos con todos, todos los días. Un número con padrinos platica con sus padrinos bastante más seguido (lo da el peso de
	// la pareja), pero también con todos los demás; los nuevos también platican entre sí.
	allowedPair(a, b) { return a !== b }
	pairBoost(a, b) {
		// Padrino ↔ ahijado: bastante más seguido, pero sin acaparar al padrino (sigue hablando con los demás)
		if (a.autoMentors?.includes(b.id) || b.autoMentors?.includes(a.id)) return this.lastPair(a.id, b.id) > Date.now() - 3 * 36e5 ? 1.2 : 3
		if ((this.mentorsOf(a.id).includes(b.id) && this.mentorOk(b.id)) || (this.mentorsOf(b.id).includes(a.id) && this.mentorOk(a.id))) return this.lastPair(a.id, b.id) > Date.now() - 3 * 36e5 ? 1.2 : 3
		const sa = a.mature?.score ?? 0, sb = b.mature?.score ?? 0
		const newA = sa < 40 || this.ageDays(a) < 7, newB = sb < 40 || this.ageDays(b) < 7
		if ((sa >= 70 && newB) || (sb >= 70 && newA)) return 1.8 // maduro con nuevo
		if (sa >= 40 && sb >= 40 && (newA || newB)) return 1.3 // templado con nuevo
		if (newA && newB) return (a.phase ?? 4) <= 1 && (b.phase ?? 4) <= 1 ? 0.6 : 0.85 // dos nuevos entre sí, un poco menos
		return 1
	}
	// Qué tanto le toca a «x» platicar ahora con «st» (el que empieza)
	partnerWeight(st, x, hour, wd) {
		const now = Date.now()
		const last = this.lastPair(st.id, x.id)
		const both1 = (st.phase ?? 4) <= 1 && (x.phase ?? 4) <= 1
		// Cada chat se retoma varias veces al día, repartido (no 5 horas callado y luego todo junto): más a la pareja que lleva
		// más rato sin escribirse respecto a lo normal para ella (con más números, cada pareja se escribe menos seguido)
		const spacing = clamp(13 * 36e5 / Math.max(1, (this.pairCap || PAIR_PER_DAY) * 0.7), 1.5 * 36e5, 8 * 36e5)
		let w = (0.2 + this.awake(x, hour, wd)) *
			(last ? clamp((now - last) / spacing, 0.12, 2) : 2.5) * // los que hace rato (o nunca) no platican, más
			(this.pairToday(st.id, x.id) >= (both1 ? 2 : this.pairCap || PAIR_PER_DAY) ? 0.06 : 1) * // dos nuevos: dos charlas al día como máximo
			relWeight(relOf(st.id, x.id), hour, wd) * // la familia en la mañana y noche, el trabajo en horario laboral…
			(1 + Math.min(0.5, x.campaign / 80)) * // si hoy hizo masivos, un poco más de charla «normal»
			this.pairBoost(st, x)
		// Todos con todos: más a quien hoy ha platicado con menos de tus números y a quien hoy no ha hablado con este
		w *= 1 + 1.2 / (1 + this.peersToday(x.id))
		// (la pareja que hoy no ha cruzado palabra, bastante más; y entre más avanza el día, más urgente: que nadie se quede sin platicar)
		if (!this.wroteTo(st.id, x.id)) w *= ((x.phase ?? 4) <= 2 ? 2.2 : 1.6) * (1 + 2.5 * (this.dayFrac ?? 0.5))
		// Número nuevo (fases 1 y 2) que va atrasado con su cupo del día: tus números le escriben más (él casi no inicia)
		w *= 1 + 3 * this.newbieLag(x)
		// Ritmo parejo: más a quien lleva rato sin escribir
		w *= this.paceFactor(x, 0.7)
		// Al recién vinculado le escriben varios distintos (no siempre el mismo); al que ya no tiene cupo, poco
		if (x.grace) w *= this.talkedToday(st.id, x.id) ? 0.15 : 1.4
		else if (!this.canSpeak(x, false)) w *= 0.35
		// Un número nuevo que no va del todo sano le escribe primero menos a quien nunca ha platicado con él (el sano, en
		// arranque, les escribe a todos desde el principio: «este es mi número nuevo»)
		if ((st.phase ?? 4) <= 1 && !st.fast && !this.met.has(pairKey(st.id, x.id))) w *= 0.4
		// Turnos: si este inició las dos últimas, ahora le toca al otro; si el otro inició la última, este le «regresa» la plática
		const ini = this.initLog[pairKey(st.id, x.id)] || []
		if (ini[0] === st.id && ini[1] === st.id) w *= 0.4
		else if (ini[0] === x.id) w *= 1.3
		return w
	}
	// Qué tan atrasado va un número nuevo con lo que debería llevar a esta hora (0 = al corriente, 1 = muy atrasado)
	newbieLag(x) {
		if (x.grace || (x.phase ?? 4) > 2 || !(x.target > 0)) return 0
		const f0 = x.dayFrom || 0 // si hoy terminó su gracia, cuenta desde entonces
		const p = clamp(((this.dayFrac ?? 0.5) - f0) / Math.max(0.05, 1 - f0), 0, 1)
		return clamp((x.target * p - this.sentToday(x.id)) / Math.max(3, x.target * 0.25), 0, 1)
	}
	// Qué parte del día de actividad ya pasó a esa hora (según la curva y tu horario)
	dayFracAt(t) {
		const { h, m } = tzNow(t)
		const end = this.s.allDay ? 24 : this.s.endHour
		const daySum = this.s.allDay ? DAY_SUM : curveSpan(this.s.startHour, this.s.endHour)
		return daySum > 0 ? clamp(1 - curveLeft(h, m, end) / daySum, 0, 1) : 0.5
	}
	noteInit(a, b) {
		const k = pairKey(a, b)
		this.initLog[k] = [a, ...(this.initLog[k] || [])].slice(0, 3)
		if (Object.keys(this.initLog).length > 2000) this.initLog = Object.fromEntries(Object.entries(this.initLog).slice(-1000))
	}
	// La vida de cada número (estable: sale de su id, su nombre y su lada)
	lifeFor(a) { return lifeOf(a.id, this.names.get(a.id)?.first || 'Juan', a.phone) }
	people() { return (this.rows || this.snap?.list || []).map(r => ({ id: r.id, life: this.lifeFor(r) })) }
	// Días desde la última vez que platicaron (null = nunca: «te escribo de mi número nuevo»)
	gapDays(a, b) {
		const t = this.lastPair(a.id, b.id)
		if (t) return (Date.now() - t) / DAY
		if (this.met.has(pairKey(a.id, b.id)) || this.talk.pairs[a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`]) return 30
		try {
			const ts = q.chatTs.get(a.id, this.chatJid(a.id, b.phone))?.last_ts
			if (ts) return Math.max(1, (Date.now() - ts) / DAY)
		} catch {}
		return null
	}
	// Las fotos, audios o tarjetas que no se pueden mandar ahora se vuelven su texto
	mediaOk(lines) {
		const av = this.available()
		return lines.map(l => (l && typeof l === 'object' && l.media && !av[l.media] ? l.fallback || '{Ok|Va}' : l))
	}
	// Charla 1 a 1 con el motor nuevo (temas coherentes, historias de cada quien y sin repetir)
	talkFor(starter, partner, rel, hour, wd, mo, canReply, opts = {}) {
		const now = Date.now()
		this.talk.tick(this.people(), now)
		const x = {
			a: { id: starter.id, life: this.lifeFor(starter) }, b: { id: partner.id, life: this.lifeFor(partner) },
			rel, fam: rel === 'familia' ? famRole(starter.id, partner.id) : null, h: hour, wd, mo, season: seasonOf(now),
			mem: this.talk, now, gapDays: opts.gapDays ?? this.gapDays(starter, partner), hot: this.hot(), nuevo: opts.nuevo, express: opts.express
		}
		let r = null
		try {
			if (!canReply) r = buildOneShot({ ...x, freshB: Boolean(partner.grace) }) // aún no contesta: un mensaje suelto
			else {
				// Con poco cupo, un solo tema; con mucho, charlas largas de varios temas (como cuando platicas de todo un rato)
				const room = Math.min(starter.target - this.sentToday(starter.id), partner.target - this.sentToday(partner.id))
				// Si lo que le queda no alcanza para platicar con todos los que faltan hoy, charla corta (que alcance para todos)
				const per = a => (a.target - this.sentToday(a.id)) / Math.max(1, this.uncoveredToday(a))
				const tight = Math.min(per(starter), per(partner)) < 8
				x.short = opts.short || mo.late || room < 6 || tight || Math.random() < (room > 40 ? 0.2 : 0.4)
				x.more = tight ? 0 : clamp(room / 60, 0, 1)
				// Arranque exprés: charlas completas (con uno o dos temas), sin ahorrar cupo
				if (opts.express) { x.short = Math.random() < 0.45; x.more = 0.4 }
				r = buildConvo(x)
				// Con poquito cupo (o si solo contesta): charla breve, habla una o dos veces y ya (que le alcance para todos)
				const low = a => this.onlyReplies(a) || per(a) < 4
				if (!opts.express && (low(starter) || low(partner))) r = briefTalk(r, [low(starter) ? 2 : Infinity, low(partner) ? 2 : Infinity])
			}
		} catch { r = null }
		if (!r?.lines?.length) return null
		this.talk.note(starter.id, partner.id, r.keys, r.effects, now)
		return { lines: this.mediaOk(r.lines), order: r.who.map(w => (w === 0 ? starter.id : partner.id)), keys: r.keys }
	}
	// Charla en un grupo con el motor nuevo
	groupTalk(g, kind, people, hour, wd, mo) {
		const now = Date.now()
		let r = null
		try { r = buildGroup({ people: people.map(p => ({ id: p.id, life: this.lifeFor(p) })), kind, h: hour, wd, mo, season: seasonOf(now), mem: this.talk, now, gid: g.jid }) } catch { r = null }
		if (!r?.lines?.length) return null
		noteGroup(this.talk, g.jid, r.key, now)
		return { lines: this.mediaOk(r.lines), order: r.who.map(i => people[i].id) }
	}

	// Charlas que «deberían» ir en curso a esta hora: 6 por cada 10 números despiertos con cupo (8 acelerado).
	// Solo rellena si va atrasado respecto a la curva del día, para que el cupo alcance hasta la noche.
	needsFill(snap, h, m, wd) {
		if (!this.inWindow(h) || CURVE[h] < 0.4) return false
		const total = snap.list.reduce((n, a) => n + a.target, 0)
		if (!total) return false
		const sent = snap.list.reduce((n, a) => n + Math.min(a.target, this.sentToday(a.id)), 0)
		const end = this.s.allDay ? 24 : this.s.endHour
		const daySum = this.s.allDay ? DAY_SUM : curveSpan(this.s.startHour, this.s.endHour)
		const expected = 1 - curveLeft(h, m, end) / daySum
		// Constancia: alguien despierto y con cupo ya lleva más de lo normal sin escribir (si en total no van adelantados)
		if (sent / total < expected + 0.03 && snap.list.some(a => !a.express?.on && this.overdue(a, h, wd) > 1 && this.live(a.id) && !this.flagged(a.id) && !this.busyReal(a.id))) return true
		const awake = snap.list.filter(a => this.canSpeak(a, false) && this.awake(a, h, wd) >= 0.5)
		const desired = Math.floor(awake.length * (this.hot() ? 0.85 : 0.6) * CURVE[h])
		if (this.liveIds().n >= desired) return false
		return sent / total < expected - 0.02
	}
	// Charlas a la vez como máximo (en total)
	maxActive(list) { const m = Math.max(MAX_ACTIVE, Math.ceil(list.length * 1.6)); return Math.min(this.hot() ? m + 6 : m, list.length * (this.hot() ? 2.2 : 1.8)) }
	convCount(id) { let n = 0; for (const c of this.convos.values()) if (c.members.includes(id)) n++; return n }
	// Charlas «en vivo»: con un mensaje hace menos de 8 min o con el siguiente a punto de salir. Una charla que espera
	// a que el otro conteste (tarda en ver el mensaje) no ocupa: mientras, platica en otros chats, como una persona
	liveIds() {
		const now = Date.now()
		const soon = new Set(this.queue.filter(e => e.kind === 'say' && e.at - now < 5 * MIN).map(e => e.convoId))
		// (las charlas de grupo no cuentan: el grupo va aparte y no le quita lugar a sus chats 1 a 1)
		const live = [...this.convos.values()].filter(c => !c.group && (now - (c.lastAt || 0) < 8 * MIN || soon.has(c.id)))
		const per = new Map()
		for (const c of live) for (const id of c.members) per.set(id, (per.get(id) || 0) + 1)
		// (las del arranque exprés van aparte: no le quitan lugar a las charlas de los demás)
		return { n: live.filter(c => !c.express).length, per }
	}
	// Cuándo escribió por última vez cada número (al arrancar sale de la bitácora)
	lastSentAt() {
		if (!this.lastSent) {
			this.lastSent = new Map()
			try { for (const r of db.prepare('SELECT account_id AS id, MAX(ts) AS t FROM warmup_log WHERE ts > ? GROUP BY account_id').all(Date.now() - DAY)) this.lastSent.set(r.id, r.t) } catch {}
		}
		return this.lastSent
	}
	// Ritmo parejo todo el día (como un número que platica con distintos chats de la mañana a la noche, no una hora sí
	// y otra no): al que lleva rato sin escribir le toca más; al que acaba de escribir mucho, menos
	// Hueco normal entre sus charlas para que el cupo que le queda le alcance parejo hasta la noche
	// (si va adelantado, espacia; si va atrasado, junta). Más de ese hueco sin escribir: ya «le toca»
	paceGap(a, wd = tzNow().wd) {
		const left = (a.target || 0) - this.sentToday(a.id)
		if (left <= 0) return Infinity
		const { h, m } = tzNow()
		const end = Math.min(24, (this.s.allDay ? 23 : this.s.endHour) + this.sleepShift(a, wd))
		return clamp(Math.max(30, (end - h) * 60 - m) / Math.max(1, left / 2.5), 15, 120)
	}
	// Minutos sin escribir (contando desde que despertó: en la mañana no «debe» nada de la noche)
	idleMin(a) {
		const now = Date.now()
		const wake = startOfDay() + (8 + this.sleepShift(a, tzNow().wd) - (a.zoneShift || 0)) * 36e5
		return Math.max(0, now - Math.max(this.lastSentAt().get(a.id) || 0, wake)) / MIN
	}
	// Cuánto va adelantado (+) o atrasado (−) con su cupo para esta hora del día
	paceDelta(a) {
		const f = this.dayFrac ?? this.dayFracAt(Date.now())
		// (el día que terminó su arranque exprés, cuenta desde entonces)
		const p = a.pace0
		if (p) return this.sentToday(a.id) - p.sent - ((a.target || 0) - p.sent) * clamp((f - p.from) / Math.max(0.05, 1 - p.from), 0, 1)
		return this.sentToday(a.id) - (a.target || 0) * f
	}
	overdue(a, hour, wd) {
		if (a.grace || !(a.target >= 30) || !this.canSpeak(a, false) || this.awake(a, hour, wd) < 0.6) return 0
		// Si va adelantado con su cupo, espera más (si no, se queda sin cupo para la noche); pero nunca más de ~55 min
		return this.idleMin(a) / Math.min(55, this.paceGap(a, wd) * (this.paceDelta(a) > 3 ? 1.4 : 1))
	}
	paceFactor(a, strength = 1) {
		if (a.grace || !(a.target > 0)) return 1
		const now = Date.now()
		let f = 1 + clamp(this.idleMin(a) / this.paceGap(a) - 0.5, 0, 3) * strength
		const recent = (this.recentSent.get(a.id) || []).filter(t => now - t < 30 * MIN).length
		if (recent > 2 * Math.max(2, a.target / 28)) f *= 0.5
		// Va adelantado con su cupo para esta hora: que se espacie (si no, se le acaba antes de la noche)
		const d = this.paceDelta(a)
		if (d > Math.max(4, a.target * 0.1)) f *= 0.25
		else if (d > 2) f *= 0.6
		return f
	}
	// ¿Ya platican ahorita en su chat 1 a 1? (estar juntos en una charla del grupo no impide escribirse aparte)
	inConvoWith(a, b) { for (const c of this.convos.values()) if (!c.group && c.members.includes(a) && c.members.includes(b)) return true; return false }
	pairToday(a, b) {
		const d = dayKey()
		if (this.pairDay !== d) { this.pairDay = d; this.pairCount = {} }
		return this.pairCount[a < b ? `${a}:${b}` : `${b}:${a}`] || 0
	}
	countPair(a, b) { this.pairToday(a, b); const k = a < b ? `${a}:${b}` : `${b}:${a}`; this.pairCount[k] = (this.pairCount[k] || 0) + 1 }

	// Parejas de hoy: cuántas ya platicaron 1 a 1 de las que pueden: los dos se escribieron (al recién vinculado basta con que
	// le escriban: aún no contesta). Si ninguno de los dos puede iniciar (recién vinculado o restringido), no cuenta.
	coverage(snap) {
		const list = snap.list.filter(a => (a.target > 0 || a.grace) && !this.flagged(a.id))
		const starts = a => this.writesToday(a) && !a.restricted
		let total = 0, done = 0
		const missing = []
		for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
			const A = list[i], B = list[j]
			const ab = this.wroteTo(A.id, B.id), ba = this.wroteTo(B.id, A.id)
			if (!starts(A) && !starts(B) && !ab && !ba) continue
			total++
			if ((ab || ba) && (ab || !this.writesToday(A)) && (ba || !this.writesToday(B))) done++
			else missing.push([A.id, B.id])
		}
		return { total, done, missing }
	}
	// Todos con todos, todos los días: si la cobertura del día va atrasada (a las ~6 de la tarde ya deben haber platicado
	// todas las parejas), la siguiente charla es de una pareja que hoy aún no platica; si va al corriente, a veces también
	// (repartido en el día). Primero los que más pendientes tienen.
	coverStep(snap, free, hour, wd, mo, force) {
		if (mo.late && !force) return null
		const cov = this.coverage(snap)
		if (!cov.missing.length) return null
		const behind = cov.done / cov.total < clamp((this.dayFrac ?? 0.5) / COVER_BY, 0, 1)
		if (!force && !behind && Math.random() > 0.35) return null
		const list = snap.list, n = list.length
		const unc = new Map(list.map(a => [a.id, this.uncoveredToday(a)]))
		const cands = []
		for (const [ia, ib] of cov.missing) {
			const A = snap.byId.get(ia), B = snap.byId.get(ib)
			if (!A || !B || !free(A) || !free(B) || this.inConvoWith(ia, ib)) continue
			for (const [st, x] of [[A, B], [B, A]]) {
				if (this.wroteTo(st.id, x.id)) continue // este ya le escribió: le toca al otro
				if (st.grace || (st.restricted && !this.wroteTo(x.id, st.id)) || !this.canSpeak(st, false, COVER_EXTRA)) continue
				if (!this.graceRoom(st, x)) continue // al recién vinculado, poquito y espaciado
				const aw = this.awake(st, hour, wd)
				if (!force && aw < 0.25) continue
				const ini = this.initLog[pairKey(st.id, x.id)] || []
				const w = aw ** 1.5 * (0.3 + this.awake(x, hour, wd)) * (1 + 2 * unc.get(st.id) / n) * (1 + 2 * unc.get(x.id) / n) *
					relWeight(relOf(st.id, x.id), hour, wd) * (ini[0] === st.id ? 0.5 : 1) * ((st.phase ?? 4) <= 1 ? 0.6 : 1) *
					(this.onlyReplies(st) ? 0.25 : 1) * // con rechazos: mejor que el otro le escriba
					(x.grace || this.canSpeak(x, true, COVER_EXTRA) ? 1 : 0.2) // mejor con quien todavía puede contestar
				if (w > 0) cands.push({ st, x, w })
			}
		}
		return weighted(cands, c => c.w)
	}
	// Charla 1 a 1 del motor entre dos números (cover = para que platiquen todos con todos hoy)
	pairTalk(starter, partner, hour, wd, mo, force, extra = {}) {
		const canReply = !partner.grace && this.canSpeak(partner, true, extra.cover ? COVER_EXTRA : 0)
		const t = this.talkFor(starter, partner, relOf(starter.id, partner.id), hour, wd, mo, canReply)
		if (!t) return null
		this.countPair(starter.id, partner.id)
		this.noteInit(starter.id, partner.id)
		return this.startConvo({ members: [starter.id, partner.id], order: t.order, lines: t.lines, engine: true, topic: t.keys.join(' + '), ...extra }, { lines: t.lines }, force)
	}

	spawn(snap, hour, wd, force = false) {
		const list = snap.list
		const hot = this.hot()
		const live = this.liveIds()
		if (live.n >= this.maxActive(list)) return 'busy'
		// Charlas en vivo a la vez por número: 2 (3 si platica mucho, como alguien con varios chats abiertos)
		const perNumber = id => (hot ? PER_NUMBER + 1 : PER_NUMBER) + ((snap.byId.get(id)?.target || 0) >= 100 ? 1 : 0)
		const busyIds = new Set([...live.per].filter(([id, n]) => n >= perNumber(id)).map(([id]) => id))
		// (los que van en arranque exprés llevan su propio ritmo: expressStep)
		const free = a => !busyIds.has(a.id) && !a.express?.on && this.live(a.id) && !this.flagged(a.id) && !this.busyReal(a.id)
		const ready = list.filter(a => free(a) && this.canSpeak(a, false) && !this.onlyReplies(a)) // un restringido (o con rechazos) no inicia charlas
		const mo = moments(hour, wd)
		const now = Date.now()
		// Qué parte del día ya pasó (según la curva de actividad): para ver qué nuevos van atrasados
		this.dayFrac = this.dayFracAt(now)
		// 1) Pasos de historias de varios días que ya tocan («¿sigue en pie lo de hoy?», «ya llegué»)
		for (const arc of this.arcs) {
			const st = arc.steps[arc.i]
			if (!st) continue
			if (now > st.at + (st.event ? 1.5 : 8) * 36e5) { arc.i++; this.dirty = true; continue } // se pasó la hora: ese paso ya no
			if (now < st.at) continue
			const A = snap.byId.get(arc.a), B = snap.byId.get(arc.b)
			if (!A || !B || !free(A) || !free(B) || this.inConvoWith(arc.a, arc.b)) continue
			const first = st.starter === 'a' ? A : B
			if (first.restricted || !this.canSpeak(first, true) || this.awake(first, hour, wd) < 0.35) continue
			return this.runArcStep(arc, force)
		}
		this.arcs = this.arcs.filter(a => a.i < a.steps.length)
		// 2) Cumpleaños: sus amigos y familia lo felicitan (y en el grupo)
		if (hour >= 8 && hour <= 21) {
			const doy = dayOfYear(now)
			const d = dayKey()
			for (const b of list.filter(x => birthdayOf(x.id) === doy && x.phase >= 1 && free(x))) {
				const name = this.names.get(b.id)?.first
				const g = this.groupsList().find(gg => gg.members.includes(b.id) && this.kindOf(gg) !== 'trabajo') || this.groupsList().find(gg => gg.members.includes(b.id))
				if (g && this.s.groups && !this.bdays[`${d}:g:${b.id}`] && !this.groupBusy(g.jid)) {
					const others = ready.filter(x => x.id !== b.id && g.members.includes(x.id) && x.phase >= 2 && !this.mentorsOf(x.id).length)
					if (others.length >= 2) {
						this.bdays[`${d}:g:${b.id}`] = 1
						const two = weightedSample(others, () => 1, 2)
						const lines = BIRTHDAY_GROUP(name)
						// Primero la tarjeta con su nombre y luego los mensajes
						if (this.available().card) { lines.unshift({ media: 'card', card: 'birthday', name, fallback: `¡Feliz cumpleaños ${name}! 🎂` }); two.unshift(two[0]) }
						const order = lines.length === 4 ? [two[0].id, two[1].id, two[2].id, b.id] : [two[0].id, two[1].id, b.id]
						return this.startConvo({ group: g.jid, members: [...new Set([...two.map(x => x.id), b.id])], order, lines, birthday: true }, { lines }, force)
					}
				}
				const friends = ready.filter(x => x.id !== b.id && ['familia', 'amigos'].includes(relOf(x.id, b.id)) && !this.bdays[`${d}:${x.id}:${b.id}`] && this.allowedPair(x.id, b.id) && !this.inConvoWith(x.id, b.id))
				const x = pick(friends)
				if (x && Math.random() < 0.6) {
					this.bdays[`${d}:${x.id}:${b.id}`] = 1
					const lines = BIRTHDAY(name)
					// A veces primero le manda una tarjeta de cumpleaños con su nombre
					if (this.available().card && x.phase >= 2 && Math.random() < 0.4) lines[0] = { media: 'card', card: 'birthday', name, fallback: lines[0] }
					if (!this.bdays[`${d}:log:${b.id}`]) { this.bdays[`${d}:log:${b.id}`] = 1; this.logEvent('🎂', `Hoy «cumple años» ${name} (${b.name}): lo felicitan sus amigos y familia`) }
					return this.startConvo({ members: [x.id, b.id], order: [x.id, b.id, x.id], lines, birthday: true }, { lines }, force)
				}
			}
		}
		// 2b) Fechas especiales (Navidad, Día de las Madres…): se felicitan en los grupos y entre familia y amigos
		const hol = holidayOf(now)
		if (hol && hour >= 9 && hour <= 21) {
			const d = dayKey()
			if (!this.bdays[`${d}:hlog`]) { this.bdays[`${d}:hlog`] = 1; this.logEvent('🎉', `Hoy es «${hol.title}»: tus números se felicitan y publican estados`) }
			const card = this.available().card
			for (const gg of this.s.groups ? this.groupsList() : []) {
				if (this.bdays[`${d}:hg:${gg.jid}`] || this.groupBusy(gg.jid)) continue
				const mem = ready.filter(x => gg.members.includes(x.id) && x.phase >= 2 && !this.mentorsOf(x.id).length)
				if (mem.length < 2) continue
				this.bdays[`${d}:hg:${gg.jid}`] = 1
				const ppl = weightedSample(mem, () => 1, Math.min(3, mem.length))
				const lines = [card ? { media: 'card', card: 'holiday', fallback: pick(hol.greet) } : pick(hol.greet), pick(hol.reply), pick(ppl.length > 2 ? hol.reply : hol.greet)]
				const order = [ppl[0].id, ppl[1].id, (ppl[2] || ppl[0]).id]
				return this.startConvo({ group: gg.jid, members: ppl.map(x => x.id), order, lines, holiday: hol.key }, { lines }, force)
			}
			const pairsH = []
			for (const x of ready) for (const y of list) {
				if (y.id === x.id || !free(y) || !['familia', 'amigos'].includes(relOf(x.id, y.id)) || this.bdays[`${d}:h:${pairKey(x.id, y.id)}`]) continue
				if (!this.allowedPair(x.id, y.id) || this.inConvoWith(x.id, y.id)) continue
				pairsH.push([x, y])
			}
			const ph = pick(pairsH)
			if (ph && Math.random() < 0.5) {
				const [x, y] = ph
				this.bdays[`${d}:h:${pairKey(x.id, y.id)}`] = 1
				const lines = [card && x.phase >= 2 && Math.random() < 0.5 ? { media: 'card', card: 'holiday', fallback: pick(hol.greet) } : pick(hol.greet), pick(hol.reply)]
				return this.startConvo({ members: [x.id, y.id], order: [x.id, y.id], lines, holiday: hol.key }, { lines }, force)
			}
		}
		// 3) Seguimiento de una charla de días anteriores («¿cómo te fue en el banco?»)
		this.follows = this.follows.filter(f => now - f.at < 5 * DAY)
		const fromOk = f => { if (ready.some(a => a.id === f.from)) return true; const fa = f.reply && snap.byId.get(f.from); return Boolean(fa && free(fa) && this.canAnswer(fa)) }
		const fu = this.follows.find(f => f.at <= now && this.allowedPair(f.from, f.to) && fromOk(f) && list.some(x => x.id === f.to && free(x)) && this.awake(snap.byId.get(f.from), hour, wd) >= 0.5)
		if (fu && Math.random() < 0.7) {
			this.follows = this.follows.filter(f => f !== fu)
			const to = snap.byId.get(fu.to)
			let lines = [...fu.lines]
			if (to.grace) lines = lines.slice(0, 1)
			return this.startConvo({ members: [fu.from, fu.to], order: lines.map((_, i) => (i % 2 === 0 ? fu.from : fu.to)), lines, followUp: true, isReply: Boolean(fu.reply) }, { lines }, force)
		}
		// 4) Todos con todos, todos los días: las parejas que hoy aún no platican
		const cv = this.coverStep(snap, free, hour, wd, mo, force)
		if (cv) { const r = this.pairTalk(cv.st, cv.x, hour, wd, mo, force, { cover: true }); if (r) return r }
		const fitOf = sc => (!sc.when ? (mo.night ? 0.4 : 1) : mo[sc.when] ? MOMENT_BOOST[sc.when] : 0)
		// A veces la charla es en uno de los grupos de tus números (el de trabajo en horario laboral, el de familia mañana y noche…).
		// Como un grupo de verdad: platican a ratos y es una parte chica de lo que escribe cada quien (lo principal son sus
		// chats 1 a 1 con todos). Quien ya escribió su parte de hoy en grupos, ya no entra.
		const gMembers = gg => ready.filter(a => gg.members.includes(a.id) && a.phase >= 2 && this.groupRoom(a) > 0)
		const g = this.s.groups && (CURVE[hour] >= 0.4 || force) && this.groupShareOk(snap) && Math.random() < (this.hot() ? 0.32 : 0.26)
			? weighted(this.groupsList().filter(gg => now >= (this.groupNextAt[gg.jid] || 0) && gMembers(gg).length >= 3 && !this.groupBusy(gg.jid)), gg => groupWeight(this.kindOf(gg), hour, wd)) : null
		if (g) {
			const kind = this.kindOf(g)
			const members = gMembers(g)
			if (members.length >= 3) {
				const people = weightedSample(members, a => 0.2 + this.awake(a, hour, wd), Math.min(members.length, irnd(3, 6)))
				// A veces es una encuesta («¿Qué pedimos?», «¿A qué hora la junta?») y los demás contestan
				// (una al día por grupo como mucho, y sin repetir la misma en la semana)
				const seen = this.talk.pairs[`g:${g.jid}`] || {}
				const lastPoll = Math.max(0, ...Object.entries(seen).filter(([k]) => k.startsWith('poll:')).map(([, t]) => t))
				if (people.length >= 3 && Math.random() < 0.2 && Date.now() - lastPoll > 20 * 3600e3) {
					const poll = weighted(GROUP_KIND_POLLS[kind] || GROUP_POLLS, p => ((seen[`poll:${p.name}`] || 0) > Date.now() - 7 * DAY ? 0.02 : 1))
					noteGroup(this.talk, g.jid, `poll:${poll.name}`, Date.now())
					const lines = pollConvo(poll)
					const order = [people[0].id, people[1].id, people[2].id, people[0].id]
					return this.startConvo({ group: g.jid, members: people.map(p => p.id), order, lines, poll: true }, { lines }, force)
				}
				// Una charla del motor nuevo (posada, tanda, el partido, la junta…); el banco anterior solo si no hay nada para este momento
				const t = this.groupTalk(g, kind, people, hour, wd, mo)
				if (t) return this.startConvo({ group: g.jid, members: [...new Set(t.order)], order: t.order, lines: t.lines, engine: true }, { lines: t.lines }, force)
				const pool = [...(kind === 'trabajo' ? [] : GROUP_SCRIPTS), ...(GROUP_KIND_SCRIPTS[kind] || []).map(x => ({ ...x, weight: 1.5 }))]
				const script = weighted(pool, sc => fitOf(sc) * (sc.weight || 1) * (this.recent.includes(keyOf(sc)) ? 0.05 : 1))
				if (script && people.length >= 3) {
					const order = [people[0].id]
					for (let i = 1; i < script.lines.length; i++) order.push(pick(people.filter(p => p.id !== order[i - 1])).id)
					return this.startConvo({ group: g.jid, members: people.map(p => p.id), order, lines: [...script.lines], when: script.when }, script, force)
				}
			}
		}
		// Con quién puede hablar cada uno (respeta a los padrinos mientras el número está en sus primeros días)
		const partnersOf = st => list.filter(x => x.id !== st.id && free(x) && !this.inConvoWith(st.id, x.id) && this.allowedPair(st.id, x.id) && this.graceRoom(st, x))
		// Quién empieza: el que está despierto y aún tiene cupo (los padrinos con su ahijado libre, más).
		// Con quién: todos con todos. Más a quien hoy ha platicado con menos de tus números, a quien no ha hablado con él hoy,
		// a quien hace mucho (o nunca) no le escribe y a quien le toca por turno; los maduros un poco más con los nuevos.
		// Reserva: si lo que le queda apenas alcanza para los que aún no platican con él hoy, no se le va en repetir con otros
		const uncN = new Map(list.map(a => [a.id, this.uncoveredToday(a)]))
		const spare = a => a.target - this.sentToday(a.id) - COVER_RESERVE * (uncN.get(a.id) || 0)
		const cands = []
		for (const st of ready) {
			const left = st.target - this.sentToday(st.id)
			if (left <= 0) continue
			const ps = partnersOf(st)
			if (!ps.length) continue
			const kids = (this.mentorOk(st.id) ? this.godchildrenOf(st.id) : []).filter(k => { const x = snap.byId.get(k); return x && free(x) && this.graceRoom(st, x) })
			const aw = this.awake(st, hour, wd)
			if (!force && aw < 0.25) continue // dormido: no empieza charlas (sí contesta cuando despierta)
			const ws = (force ? 1 : aw ** 1.5) * left * (kids.length ? 1.5 : 1) *
				((st.phase ?? 4) <= 1 && !st.fast ? 0.6 : 1) * // en sus primeros días, si no va del todo sano, inicia menos
				this.paceFactor(st) * // el que lleva rato sin escribir, más (ritmo parejo todo el día)
				(campaignRecent(st.id, now - 30 * MIN) ? 1.6 : 1) * // si está haciendo masivos, platica entre envíos
				(1 + 1.5 * ps.filter(x => !this.wroteTo(st.id, x.id)).length / ps.length) // aún no les escribe hoy a varios: le toca
			if (!(ws > 0)) continue
			const wps = ps.map(x => [x, this.partnerWeight(st, x, hour, wd) * ((this.wroteTo(st.id, x.id) && spare(st) < 6) || (this.wroteTo(x.id, st.id) && spare(x) < 6) ? 0.03 : 1)])
			const tot = wps.reduce((n, [, w]) => n + w, 0)
			if (!(tot > 0)) continue
			for (const [x, w] of wps) if (w > 0) cands.push({ st, x, w: ws * w / tot })
		}
		// Constancia: si alguien ya lleva mucho sin escribir, la charla nueva es con él (sin huecos de horas)
		const due = list.filter(a => free(a) && this.overdue(a, hour, wd) > 1).sort((a, b) => this.overdue(b, hour, wd) - this.overdue(a, hour, wd))[0]
		const mine = due ? cands.filter(c => c.st.id === due.id || c.x.id === due.id) : []
		const sel = weighted(mine.length ? mine : cands, c => c.w)
		if (!sel) return list.some(a => busyIds.has(a.id) && this.canSpeak(a, false)) || this.convos.size ? 'busy' : 'none'
		const starter = sel.st, partner = sel.x
		const rel = relOf(starter.id, partner.id)
		const minPhase = Math.min(starter.phase ?? 4, partner.phase ?? 4)
		const canReply = !partner.grace && this.canSpeak(partner, true)
		// De madrugada solo se escriben los que ya se conocen y de cosas de esa hora («¿sigues despierto?», «no puedo dormir»)
		const late = mo.late && !force
		if (late && (!canReply || this.gapDays(starter, partner) === null)) return 'none'
		// De vez en cuando, una historia corta del banco anterior («¿comemos el jueves?»)
		if (!late && canReply && minPhase >= 2 && this.arcs.length < 30 && Math.random() < 0.05 && !this.arcs.some(x => pairKey(x.a, x.b) === pairKey(starter.id, partner.id))) {
			const def = pick(ARCS.filter(x => x.rels.includes(rel)))
			if (def) {
				const built = buildArc(def, startOfDay(), wd)
				const arc = { id: ++this.seq, a: starter.id, b: partner.id, key: built.key, steps: built.steps, i: 0, eventAt: built.eventAt }
				this.arcs.push(arc)
				this.countPair(starter.id, partner.id)
				this.noteInit(starter.id, partner.id)
				return this.runArcStep(arc, force)
			}
		}
		// Tus propios guiones (si escribiste alguno) y, de vez en cuando, los de fotos, notas de voz, llamadas o reenvíos
		let script = null
		if (!late && canReply && this.custom.length && Math.random() < 0.15) script = this.pickScript(hour, wd, rel, minPhase, 'custom')
		if (!late && !script && canReply && minPhase >= 2 && this.s.media && Math.random() < 0.08) script = this.pickScript(hour, wd, rel, minPhase, 'media')
		// Lo normal: el motor de charlas (temas coherentes, las historias de cada quien y sin repetir con la misma persona)
		if (!script) {
			const t = this.talkFor(starter, partner, rel, hour, wd, mo, canReply)
			if (t) {
				this.countPair(starter.id, partner.id)
				this.noteInit(starter.id, partner.id)
				return this.startConvo({ members: [starter.id, partner.id], order: t.order, lines: t.lines, engine: true, topic: t.keys.join(' + ') }, { lines: t.lines }, force)
			}
		}
		if (late) return 'none'
		// Banco anterior (si el motor no tuvo nada para este momento)
		this.genName = this.names.get(partner.id)?.first || null
		script ||= this.pickScript(hour, wd, rel, minPhase)
		this.genName = null
		if (!script) return 'none'
		let lines = [...script.lines]
		// A veces lo saluda por su nombre
		const nm = this.names.get(partner.id)?.first
		let named = false
		if (nm && !script.greets && !script.forward && rel !== 'conocidos' && typeof lines[0] === 'string' && Math.random() < 0.2) {
			lines[0] = rel === 'trabajo' ? `{Hola|${hour >= 5 && hour < 12 ? 'Buen día' : hour >= 12 && hour < 19 ? 'Buenas tardes' : 'Buenas noches'}|Oye} ${nm}||${lines[0]}` : `{Hola|Qué onda|Oye|Hey} ${nm}||${lines[0]}`
			named = true
		}
		// Recién vinculado: solo recibe (un mensaje, sin respuesta)
		if (!canReply) lines = lines.slice(0, 1)
		if (!named && !script.when && !script.greets && !script.custom && !script.forward && typeof lines[0] === 'string' && Math.random() < 0.25) {
			lines[0] = `${mo.morning ? GREET.morning : hour >= 12 && hour < 19 ? GREET.afternoon : GREET.night}||${lines[0]}`
		}
		const order = lines.map((_, i) => (i % 2 === 0 ? starter.id : partner.id))
		this.countPair(starter.id, partner.id)
		this.noteInit(starter.id, partner.id)
		return this.startConvo({ members: [starter.id, partner.id], order, lines, when: script.when }, script, force)
	}
	// El recién vinculado contesta, ya pasadas sus 24 h, a los que le escribieron (uno por número, hasta 8)
	queueGraceReply(sender, fresh, topic) {
		if (this.follows.some(f => f.grace && f.from === fresh.id && f.to === sender.id)) return
		if (this.follows.filter(f => f.grace && f.from === fresh.id).length >= 8) return
		const left = Math.max(0, (fresh.seasoned ? SEASONED_GRACE_HOURS : GRACE_HOURS) - this.linkedHours(fresh))
		this.follows.push({ from: fresh.id, to: sender.id, grace: true, lines: graceReply(topic), at: Date.now() + (left + rnd(0.3, 8)) * 36e5 })
		this.dirty = true
	}
	// Arranca el paso que toca de una historia (cada paso es una charla corta)
	runArcStep(arc, force) {
		const st = arc.steps[arc.i]
		const first = st.starter === 'a' ? arc.a : arc.b
		const second = first === arc.a ? arc.b : arc.a
		const lines = [...st.lines]
		arc.i++
		this.dirty = true
		return this.startConvo({ members: [first, second], order: lines.map((_, k) => (k % 2 === 0 ? first : second)), lines, arc: arc.key }, { lines }, force)
	}

	// Guion según el momento, la relación de los dos (trabajo, familia, amigos…) y su fase
	// only: 'custom' = solo tus guiones · 'media' = solo los de fotos, notas de voz, llamadas perdidas o reenvíos
	pickScript(hour, wd, rel = null, phase = 4, only = null) {
		const mo = moments(hour, wd)
		const fitOf = sc => (!sc.when ? (mo.night ? 0.4 : 1) : mo[sc.when] ? MOMENT_BOOST[sc.when] : 0)
		const av = this.available()
		const relScripts = rel ? (REL_SCRIPTS[rel] || []).map(x => ({ ...x, weight: 1.6 })) : []
		const pool = only === 'custom' ? [...this.custom]
			: only === 'media' ? [...SCRIPTS.filter(sc => needs(sc).size), ...CALL_SCRIPTS, ...relScripts.filter(sc => needs(sc).size),
				...(phase >= 3 ? FORWARD_SCRIPTS : [])]
			: [...SCRIPTS, ...CALL_SCRIPTS.map(x => ({ ...x, weight: 0.6 })), ...this.custom, ...relScripts,
				...(phase >= 3 ? FORWARD_SCRIPTS.map(x => ({ ...x, weight: 0.35 })) : []),
				{ gen: true, weight: 2.2, lines: [] }] // charla armada por el generador (mil combinaciones)
		const sc = weighted(pool, sc => {
			if (sc.gen) return sc.weight
			if (phase < 2 && needs(sc).size) return 0 // en las primeras fases, solo texto
			for (const n of needs(sc)) if (n !== 'forward' && !av[n]) return 0
			return fitOf(sc) * (sc.weight ?? (sc.custom ? 1.5 : 1)) * (this.recent.includes(keyOf(sc)) ? 0.03 : 1)
		})
		if (sc?.gen) { const g = generateConvo({ rel, mo, name: this.genName }); return { lines: g.lines, greets: g.greets, generated: true } }
		return sc
	}
	startConvo(c, script, force) {
		this.recent = [keyOf(script), ...this.recent].slice(0, 14)
		const id = ++this.seq
		this.convos.set(id, { id, ...c, when: c.when || null, follow: script.follow || null, preview: previewOf(c.lines[0]), startedAt: Date.now(), i: 0, n: 0, postponed: 0, lastAt: Date.now() })
		// El grupo se queda quieto un rato antes de la siguiente plática
		if (c.group) this.groupNextAt[c.group] = Date.now() + GROUP_GAP * rnd(0.8, 1.6) * (this.hot() ? 0.8 : 1) * MIN
		this.queue.push({ at: Date.now() + rnd(force ? 0 : 5, force ? 5 : 40) * 1000, kind: 'say', convoId: id })
		this.dirty = true
		return 'ok'
	}

	end(convoId, reason = 'cortada') {
		// Aprende cuántos mensajes salen de verdad por charla (algunas acaban antes) para planear mejor
		const c = this.convos.get(convoId)
		if (c?.n && !c.group) this.avgLines = clamp(this.avgLines * 0.92 + c.n * 0.08, 1.5, 6)
		if (c) {
			// Si la charla terminó bien y tiene seguimiento, el que escuchaba pregunta en 1–2 días
			if (c.follow && !c.group && (reason === 'completa' || reason === 'reacción') && c.members.length === 2 && this.follows.filter(f => !f.grace).length < 20) {
				this.follows.push({ from: c.members[1], to: c.members[0], lines: c.follow, at: Date.now() + rnd(18, 50) * 36e5 })
			}
			if (c.n || reason !== 'cortada') {
				let chat = null
				try {
					const other = this.snap?.byId.get(c.members[1])
					chat = c.group ? `${c.members[0]}:${c.group}` : other ? `${c.members[0]}:${this.chatJid(c.members[0], other.phone)}` : null
				} catch {}
				this.history.unshift({ at: Date.now(), startedAt: c.startedAt || null, members: c.members, group: Boolean(c.group), preview: c.preview || '', n: c.n, reason, followUp: Boolean(c.followUp), chat })
				this.history = this.history.slice(0, MAX_HISTORY)
				this.historyDirty = true
			}
		}
		this.convos.delete(convoId)
		this.queue = this.queue.filter(e => !(e.kind === 'say' && e.convoId === convoId))
		this.dirty = true
	}

	// Escribe a la velocidad de una persona en el celular (4–8 letras por segundo) y, si el texto es largo,
	// renueva el «escribiendo…» cada ~10 s como hace WhatsApp
	async typeFor(session, toJid, text, p) {
		let ms = Math.min(32000, irnd(600, 1400) + [...String(text || '')].length * (p?.speed || 180) * rnd(0.85, 1.15))
		session.warmTypingUntil = Date.now() + ms + 3000 // mientras, ese número no escribe un mensaje masivo
		while (ms > 0) {
			const step = Math.min(ms, irnd(8000, 11000))
			await sleep(step)
			ms -= step
			if (ms > 0) await session.setPresence(toJid, 'composing')
		}
	}
	// Manda una línea del guion (texto, foto, nota de voz, ubicación o contacto). Devuelve los IDs enviados.
	async sendLine(session, speaker, toJid, line, ctx) {
		const p = speaker.persona
		const ids = []
		const typing = async text => {
			await session.setPresence(toJid, 'composing')
			// A veces duda: deja de escribir y vuelve a empezar
			if (text.length > 18 && Math.random() < 0.15) {
				await sleep(irnd(1500, 3500))
				await session.setPresence(toJid, 'paused')
				await sleep(irnd(1500, 5000))
				await session.setPresence(toJid, 'composing')
			}
			await this.typeFor(session, toJid, text, p)
		}
		const sendText = async (raw, quoted) => {
			// No repite el mismo texto que mandó en los últimos días (vuelve a sortear las variantes)
			const memo = this.memo.get(speaker.id) || new Map()
			const recentText = t => t.length > 12 && Date.now() - (memo.get(t.toLowerCase()) || 0) < 3 * DAY
			// (cada quien a su manera: unos mandan «Oye» y luego lo demás en otro mensaje)
			const make = () => bubbles(raw).flatMap(t => burstSplit(t, p)).map(t => styleText(t, p))
			let parts = make()
			for (let k = 0; k < 4 && parts.some(recentText); k++) parts = make()
			const room = ctx?.room ?? Infinity
			if (parts.length > 1 && parts.length > room) parts = [joinBubbles(parts)]
			for (const t of parts) memo.set(t.toLowerCase(), Date.now())
			if (memo.size > 400) for (const k of [...memo.keys()].slice(0, 100)) memo.delete(k)
			this.memo.set(speaker.id, memo)
			for (let j = 0; j < parts.length; j++) {
				await typing(parts[j])
				// A veces se le va un error de dedo y luego lo corrige
				// (no se equivoca dos veces seguidas en poco rato)
				const bad = Math.random() < (p.typos ?? 0.04) && Date.now() - (this.typoAt.get(speaker.id) || 0) > 20 * MIN ? typo(parts[j]) : null
				if (bad) this.typoAt.set(speaker.id, Date.now())
				const r = await session.send(toJid, { text: bad ? bad.text : parts[j] }, undefined, j === 0 && quoted ? { quoted } : undefined)
				if (r?.id) ids.push(r.id)
				const fixRoll = Math.random()
				// Casi la mitad lo corrige con «*palabra», algunos editan el mensaje y otros lo dejan así
				if (bad && r?.id && fixRoll < 0.62) {
					if (fixRoll < 0.45 && ids.length + parts.length - j < room) {
						await sleep(irnd(1200, 3500))
						await session.setPresence(toJid, 'composing')
						await sleep(irnd(800, 1800))
						const fix = await session.send(toJid, { text: `*${p.noAccent ? bad.word.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : bad.word}` })
						if (fix?.id) ids.push(fix.id)
					} else {
						await sleep(irnd(3000, 9000))
						await session.editMessage(r.id, parts[j]).catch(() => {})
					}
				}
				if (j < parts.length - 1) await sleep(irnd(500, 1800))
			}
		}
		// En las primeras fases solo manda texto
		if (typeof line === 'object' && (speaker.phase ?? 4) < 2 && !['statusReply'].includes(line.media)) line = line.fallback || '{Ok|Va}'
		if (typeof line === 'string') {
			const av = (speaker.phase ?? 4) >= 2 ? this.available() : {}
			// Respuesta corta → a veces solo un sticker
			if (ctx.reply && (av.sticker || av.textSticker) && shortReply(line) && Date.now() - (this.stickerAt.get(ctx.chat) || 0) > 10 * MIN && Math.random() < 0.05 + 0.08 * (p.emoji || 0)) {
				// De tu biblioteca o, si no hay, uno de texto hecho al momento («Jajaja», «Va», «Gracias»…)
				const f = av.sticker && (!av.textSticker || Math.random() < 0.6) ? this.pickMedia('sticker') : null
				let sticker = null
				try { sticker = f ? (await this.uniqueMedia('sticker', f.path)).buffer : await makeTextSticker(stickerTextFor(line, tzNow().h)) } catch {}
				if (sticker) {
					await session.setPresence(toJid, 'composing')
					await sleep(irnd(1500, 3500))
					const r = await session.send(toJid, { sticker })
					if (r?.id) { this.genSent = (this.genSent || 0) + (f ? 0 : 1); ids.push(r.id); this.stickerAt.set(ctx.chat, Date.now()); return ids }
				}
			}
			await sendText(line, ctx.quoted)
			// Si se ríe, a veces manda un GIF después
			if (av.gif && ids.length < (ctx?.room ?? Infinity) && /(ja){2,}|😂|🤣|jsjs/i.test(line) && Math.random() < 0.18) {
				const f = this.pickMedia('gif')
				if (f) {
					await sleep(irnd(1500, 4000))
					const r = await session.send(toJid, { video: (await this.uniqueMedia('gif', f.path)).buffer, gifPlayback: true, mimetype: 'video/mp4' })
					if (r?.id) ids.push(r.id)
				}
			}
			return ids
		}
		let content = null
		if (line.media === 'poll' && line.poll) {
			// Encuesta en el grupo
			await session.setPresence(toJid, 'composing')
			await sleep(irnd(3000, 7000))
			content = { poll: { name: line.poll.name, values: line.poll.values, selectableCount: 1 } }
		} else if (line.media === 'forward') {
			// Reenvía un chiste de los que circulan por WhatsApp (sale con la marca «Reenviado»), con un comentario antes o después
			const { wd } = tzNow()
			const jokes = FORWARD_JOKES.filter(j => wd === 1 || !/^Lunes/.test(j)) // el de los lunes, solo en lunes
			const text = pick(jokes.filter(j => !this.jokesUsed.includes(j))) || pick(jokes)
			this.jokesUsed = [text, ...this.jokesUsed].slice(0, 15)
			const room = ctx?.room ?? Infinity
			if (line.pre && room > 1) { await sendText(line.pre); await sleep(irnd(1000, 2500)) }
			await sleep(irnd(1500, 4000))
			const r = await session.send(toJid, { forward: { key: { fromMe: false }, message: { conversation: text } } })
			if (r?.id) ids.push(r.id)
			if (line.post && r?.id && ids.length < room) { await sleep(irnd(2500, 7000)); await sendText(line.post) }
			return ids
		} else if (line.media === 'statusReply' && line.statusId) {
			// Contesta un estado: el mensaje sale citando el estado, como en WhatsApp
			const text = styleText(vary(line.text || pick(STATUS_REPLIES)), p)
			await typing(text)
			const quoted = { key: { remoteJid: 'status@broadcast', id: line.statusId, participant: line.poster, fromMe: false }, message: { conversation: line.statusText || '📷' } }
			const r = await session.send(toJid, { text }, undefined, { quoted })
			if (r?.id) ids.push(r.id)
			return ids
		} else if (line.media === 'card') {
			// Tarjeta hecha al momento («Buenos días», «Feliz cumpleaños …», fecha especial)
			try {
				const { wd } = tzNow()
				const img = await makeCard(cardSpec(line.card, { name: line.name, wd, holiday: holidayOf() }))
				await session.setPresence(toJid, 'composing')
				await sleep(irnd(2000, 5000))
				content = { image: img, mimetype: 'image/jpeg', caption: line.caption ? styleText(vary(line.caption), p) : undefined }
				this.genSent = (this.genSent || 0) + 1
			} catch {}
		} else if (line.media === 'image') {
			const f = this.pickMedia('image')
			if (f) {
				const caption = line.caption ? styleText(vary(line.caption), p) : ''
				await session.setPresence(toJid, 'composing')
				await sleep(irnd(2500, 6000)) // busca la foto en la galería
				const u = await this.uniqueMedia('image', f.path)
				content = { image: u.buffer, caption: caption || undefined, mimetype: u.unique || f.name.endsWith('.jpg') ? 'image/jpeg' : f.name.endsWith('.png') ? 'image/png' : 'image/webp' }
			}
		} else if (line.media === 'audio') {
			const f = this.pickMedia('audio')
			if (f) {
				const secs = clamp(f.size * 8 / 32000, 2, 25)
				await session.recording(toJid, secs * 1000 + irnd(500, 1500)) // "grabando audio…"
				content = { audio: (await this.uniqueMedia('audio', f.path)).buffer, mimetype: 'audio/ogg; codecs=opus', ptt: true }
			}
		} else if (line.media === 'location') {
			// Cada número tiene su zona habitual en la ciudad
			const lat = LAT + (hash01(speaker.id, 31) - 0.5) * 0.12 + rnd(-0.004, 0.004)
			const lng = LNG + (hash01(speaker.id, 32) - 0.5) * 0.12 + rnd(-0.004, 0.004)
			await session.setPresence(toJid, 'composing')
			await sleep(irnd(2000, 4500))
			content = { location: { degreesLatitude: Number(lat.toFixed(6)), degreesLongitude: Number(lng.toFixed(6)) } }
		} else if (line.media === 'contact' && ctx.third) {
			// Le pasa la tarjeta de otro de tus números
			const name = pick(CONTACT_NAMES)
			const d = digits(ctx.third.phone)
			await session.setPresence(toJid, 'composing')
			await sleep(irnd(2500, 5000))
			content = { contacts: { displayName: name, contacts: [{ vcard: `BEGIN:VCARD\nVERSION:3.0\nFN:${name}\nTEL;type=CELL;waid=${d}:+${d}\nEND:VCARD` }] } }
		}
		if (!content) { await sendText(line.fallback || '{Ok|Va}'); return ids }
		const r = await session.send(toJid, content)
		if (r?.id) ids.push(r.id)
		return ids
	}

	async say(ev, snap) {
		const c = this.convos.get(ev.convoId)
		if (!c) return
		const speaker = snap.byId.get(c.order[c.i])
		const listeners = c.members.filter(id => id !== c.order[c.i]).map(id => snap.byId.get(id)).filter(Boolean)
		if (!speaker || !listeners.length || !this.live(speaker.id) || this.flagged(speaker.id)) return this.end(c.id)
		// Le acaban de escribir (o es la respuesta pendiente a un mensaje): aunque ya no tenga cupo del día, contesta eso y ahí
		// queda la charla (nadie se queda sin respuesta; su tope por antigüedad sí se respeta)
		const replying = !c.group && (c.i > 0 ? c.order[c.i - 1] !== speaker.id : Boolean(c.isReply))
		if (!this.canSpeak(speaker, c.i > 0, c.express ? EXPRESS.extra : c.cover ? COVER_EXTRA : 0)) {
			if (!replying || !this.canAnswer(speaker)) return this.end(c.id)
			c.lastWord = true
		}
		// Si está atendiendo un chat real o un envío masivo, contesta un poco después (si le escribieron, aunque tarde)
		if (this.busyReal(speaker.id)) {
			if (++c.postponed > (replying ? 15 : 4)) return this.end(c.id, 'ocupado')
			this.queue.push({ ...ev, at: Date.now() + rnd(2, 6) * MIN })
			return
		}
		const isLast = c.i === c.lines.length - 1
		const answering = c.i > 0 && c.order[c.i - 1] !== speaker.id // contesta al otro (no es su segundo mensaje seguido)
		const afterQuestion = answering && typeof c.lines[c.i - 1] === 'string' && c.lines[c.i - 1].includes('?') // le acaban de preguntar algo
		const session = this.manager.sessions.get(speaker.id)
		const one = c.group ? null : listeners[0]
		const toJid = c.group || jidOf(one.phone)
		const chat = c.group || this.chatJid(speaker.id, one.phone)
		const { h, wd } = tzNow()
		let line = c.lines[c.i]
		// «~» = lo dice un rato después (volvió al chat con otro tema): se le quita la marca
		const resumed = typeof line === 'string' && line[0] === '~'
		if (resumed) line = line.slice(1)
		// Si la charla se alargó y lo que sigue ya no va con la hora («buenas noches» a medio día), ahí queda
		if (c.i > 0 && typeof line === 'string' && offHour(line, h)) return this.end(c.id, 'completa')
		// Contesta tarde: a veces empieza disculpándose (no siempre, y no cada rato)
		if (c.late && typeof line === 'string' && Math.random() < 0.65 && Date.now() - (this.sorryAt.get(speaker.id) || 0) > 480 * MIN) {
			line = LATE_SORRY + line
			this.sorryAt.set(speaker.id, Date.now())
		}
		c.late = false
		let ids = []
		try {
			await session.online(irnd(25, 90) * 1000)
			// Antes de contestar abre el chat: lo que le llegó queda en «leído» (nadie contesta sin haber visto el mensaje)
			const pend = this.queue.filter(e => e.kind === 'read' && e.readerId === speaker.id && (c.group ? e.group === c.group : !e.group && e.fromPhone === one.phone))
			if (pend.length) {
				this.queue = this.queue.filter(e => !pend.includes(e))
				await session.markRead(chat).catch(() => {})
				await sleep(irnd(1500, 4000))
			}
			// El cierre a veces es solo una reacción (👍) en vez de escribir (si hoy ya le escribió: si no, le contesta con texto)
			if (isLast && answering && !afterQuestion && shortReply(line) && (c.group || this.wroteTo(speaker.id, one.id)) && Math.random() < 0.3 && await session.reactLast(chat, pick(REACTS))) {
				this.log(speaker.id, one?.id)
				c.n++
				return this.end(c.id, 'reacción')
			}
			// A media charla, a veces reacciona y luego contesta
			if (answering && !isLast && Math.random() < 0.13) { await session.reactLast(chat, pick(REACTS)); await sleep(irnd(800, 2500)) }
			// A veces contesta citando el mensaje anterior
			let quoted
			if (answering && !resumed && typeof line === 'string' && Math.random() < (c.group ? 0.15 : 0.08)) {
				const r = q.lastIn.get(speaker.id, chat)
				if (r?.text) quoted = { key: { remoteJid: r.remote_jid, id: r.id, fromMe: false, participant: r.participant || undefined }, message: { conversation: r.text } }
			}
			const third = snap.list.find(a => !c.members.includes(a.id))
			// Muy de vez en cuando manda algo que era para otro chat y lo borra para todos
			if (!c.group && (speaker.phase ?? 4) >= 3 && this.roomLeft(speaker) > 4 && Math.random() < 0.015) ids.push(...await this.wrongMessage(session, speaker, toJid))
			ids.push(...await this.sendLine(session, speaker, toJid, line, { quoted, third, reply: answering && !afterQuestion && !resumed, chat, room: this.roomLeft(speaker) - ids.length }))
			for (let k = 0; k < ids.length; k++) this.log(speaker.id, one?.id)
			c.n += ids.length
			if (c.group && ids.length && this.express[speaker.id]) this.express[speaker.id].group = Date.now()
			// Al recién vinculado le llegó un mensaje suelto: al terminar sus 24 h lo contesta («perdón, apenas lo vi»)
			if (one?.grace && ids.length && c.lines.length === 1 && /^one:/.test(c.topic || '')) this.queueGraceReply(speaker, one, c.topic)
			await session.setPresence(toJid, 'paused')
		} catch (e) {
			if (c.group) this.groupSendFailed(c.group, speaker, e)
			return this.end(c.id, 'error')
		} finally {
			this.lastActionAt = Date.now() + irnd(6, 18) * 1000 // respiro antes de cualquier otro envío
		}
		// Quién está «en el chat» (escribió hace poco): lo siguiente lo ve casi al instante
		c.seen = { ...(c.seen || {}), [speaker.id]: Date.now() }
		// Prueba de entrega del último mensaje (solo charlas 1 a 1)
		if (one && ids.length) this.checks.push({ at: Date.now() + 3 * MIN, stage: 1, id: ids[ids.length - 1], from: speaker.id, to: one.id })
		c.i++
		c.lastAt = Date.now()
		this.dirty = true
		// Los que reciben lo leen cuando pueden
		let next = null
		for (const l of listeners) {
			const t = this.replyTiming(l, h, wd, c)
			if (!c.group || Math.random() < 0.8) this.queue.push({ at: Date.now() + t.readIn, kind: 'read', readerId: l.id, fromPhone: speaker.phone, group: c.group || undefined, msgId: ids[ids.length - 1], media: typeof line === 'object' })
			if (c.i < c.lines.length && l.id === c.order[c.i]) next = t
		}
		if (c.lastWord) return this.end(c.id, 'completa')
		// Fin del guion, o a veces se queda "en visto".
		// Un "buenas noches" a alguien dormido solo se lee en la mañana, no se contesta.
		// En modo acelerado, a veces la charla sigue con otro tema («Oye, otra cosa…») en vez de terminar
		// (las charlas del motor ya traen sus cambios de tema)
		if (c.i >= c.lines.length && !c.group && !c.engine && (c.chained || 0) < (this.hot() ? 3 : 1) && Math.random() < (this.hot() ? 0.6 : 0.3)) {
			const other = c.members.find(id => id !== speaker.id)
			const o = snap.byId.get(other)
			const sc = o && this.canSpeak(o, true) && this.canSpeak(speaker, true) && this.awake(o, h, wd) >= 0.5 ? this.pickScript(h, wd, relOf(speaker.id, other), Math.min(speaker.phase ?? 4, o.phase ?? 4)) : null
			if (sc && !sc.greets) {
				const extra = [...sc.lines]
				if (typeof extra[0] === 'string') extra[0] = `{Oye|Por cierto|Otra cosa|Oye, cambiando de tema}||${extra[0]}`
				this.recent = [keyOf(sc), ...this.recent].slice(0, 14)
				extra.forEach((l, k) => { c.lines.push(l); c.order.push(k % 2 === 0 ? other : speaker.id) })
				c.follow = sc.follow || c.follow
				c.chained = (c.chained || 0) + 1
				next = null
				for (const l of listeners) if (l.id === other) next = this.replyTiming(l, h, wd)
			}
		}
		const nextSpeaker = c.i < c.lines.length ? snap.byId.get(c.order[c.i]) : null
		const asleep = nextSpeaker ? this.awake(nextSpeaker, h, wd) < 0.15 : false
		if (!nextSpeaker || (asleep && c.when === 'night')) return this.end(c.id, 'completa')
		if (!c.express && c.i >= 2 && nextSpeaker.id !== speaker.id && Math.random() < (c.engine ? 0.025 : this.hot() ? 0.03 : 0.07)) return this.end(c.id, 'en visto')
		// Si el siguiente mensaje es del mismo (foto y luego texto, o dos mensajes seguidos), va casi enseguida
		if (nextSpeaker.id === speaker.id) next = { readIn: 0, replyIn: rnd(1.5, 8) * 1000 }
		next ||= this.replyTiming(nextSpeaker, h, wd)
		// A veces lo ve horas después y contesta disculpándose
		let late = 0
		if (!c.group && !c.express && nextSpeaker.id !== speaker.id && !next.inChat && this.awake(nextSpeaker, h, wd) >= 0.5 && Math.random() < 0.05) { late = rnd(60, 240) * MIN; c.late = true }
		// Cambio de tema «un rato después»: el chat se queda quieto unos minutos y luego vuelve con otra cosa
		const nl = c.lines[c.i]
		const pause = !late && typeof nl === 'string' && nl[0] === '~' && this.awake(nextSpeaker, h, wd) >= 0.5 ? (c.express ? rnd(0.5, 3) : rnd(3, 25)) * MIN : 0
		this.queue.push({ at: Date.now() + next.readIn + next.replyIn + late + pause, kind: 'say', convoId: c.id })
	}

	// Un número no pudo escribir en el grupo: si le pasa 2 veces, seguramente no está en el grupo (WhatsApp no lo agregó).
	// Se saca de la lista para que no lo intente más (y no cuente como mensajes rechazados); después se le vuelve a invitar.
	groupSendFailed(gjid, speaker, err) {
		const g = this.groupsList().find(x => x.jid === gjid)
		if (!g || g.owner === speaker.id) return
		const k = `${gjid}:${speaker.id}`
		this.groupFails[k] = (this.groupFails[k] || 0) + 1
		if (this.groupFails[k] < 2) return
		delete this.groupFails[k]
		g.members = g.members.filter(id => id !== speaker.id)
		g.lastAdd = Date.now() // se le vuelve a invitar mañana
		setJSON('warmup_groups', this.groups)
		this.logEvent('👥', `${speaker.name} no pudo escribir en «${g.subject}» (${String(err?.message || 'error').slice(0, 40)}): se le vuelve a invitar después`)
	}

	// Manda un mensaje que «era para otro chat», lo borra para todos y a veces se disculpa
	async wrongMessage(session, speaker, toJid) {
		const ids = []
		// Desactivado: borraba «para todos» y eso quita el mensaje también de los teléfonos (no se borra nada del celular)
		if (ids.length === 0) return ids
		const p = speaker.persona
		try {
			const w = await session.send(toJid, { text: styleText(vary(pick(WRONG)), p) })
			if (!w?.id) return ids
			ids.push(w.id)
			await sleep(irnd(4000, 15000))
			await session.deleteForEveryone(w.id)
			if (Math.random() < 0.5) {
				await sleep(irnd(1000, 3000))
				const r = await session.send(toJid, { text: styleText(vary(pick(WRONG_SORRY)), p) })
				if (r?.id) ids.push(r.id)
			}
			await sleep(irnd(1500, 4000))
		} catch {}
		return ids
	}

	// De vez en cuando cambia la info del perfil (cada 10–22 días) o la foto (cada 35–65 días, o si no tiene)
	async maybeProfileChange(snap) {
		if (!this.s.profiles || Math.random() > 0.3) return
		const now = Date.now()
		const cands = snap.list.filter(a => !a.grace && a.level !== 'red' && !a.restricted && !this.flagged(a.id) && !this.busyReal(a.id))
		for (const a of cands.sort(() => Math.random() - 0.5)) {
			if ((a.phase ?? 4) < 2 && this.profiles.get(a.id)?.picture !== false) continue // en las primeras fases solo se le pone foto si no tiene
			const log = this.profileLog[a.id] ||= {}
			if (now - (log.about || this.since(a)) > (10 + hash01(a.id, 41) * 12) * DAY) return this.changeAbout(a)
			const prof = this.profiles.get(a.id)
			const photoDue = (prof && prof.picture === false) || now - (log.photo || this.since(a)) > (35 + hash01(a.id, 42) * 30) * DAY
			if (this.s.media && photoDue && await this.changePhoto(a)) return
		}
	}
	async changeAbout(a) {
		const log = this.profileLog[a.id] ||= {}
		const text = pick(ABOUTS.filter(x => x !== log.aboutText))
		await this.manager.sessions.get(a.id).setProfileStatus(text)
		Object.assign(log, { about: Date.now(), aboutText: text })
		setJSON('warmup_profile', this.profileLog)
		this.profiles.set(a.id, { ...(this.profiles.get(a.id) || {}), about: true })
		this.lastActionAt = Date.now() + irnd(15, 40) * 1000
	}
	// Le pone una foto de tu biblioteca que no tenga otro número (false = no hay cuál)
	async changePhoto(a) {
		if (!await hasFfmpeg()) return false
		const used = new Set(Object.values(this.profileLog).map(x => x?.photoName).filter(Boolean))
		const img = pick(library.list().filter(f => f.kind === 'image' && !used.has(f.name)))
		if (!img) return false
		const jpeg = await toSquareJpeg(fs.readFileSync(path.join(MEDIA_DIR, img.name)))
		await this.manager.sessions.get(a.id).setProfilePhoto(jpeg)
		Object.assign(this.profileLog[a.id] ||= {}, { photo: Date.now(), photoName: img.name })
		setJSON('warmup_profile', this.profileLog)
		this.profiles.set(a.id, { ...(this.profiles.get(a.id) || {}), picture: true })
		this.snap = null
		this.lastActionAt = Date.now() + irnd(15, 40) * 1000
		return true
	}

	// Tus números se guardan como contactos entre sí (después de haber platicado), con el nombre que les pusiste
	async maybeSaveContact(snap) {
		if (!this.s.contacts || Math.random() > 0.6) return
		const now = Date.now()
		const cands = []
		for (const a of snap.list) {
			if ((a.phase ?? 4) < 1 || this.busyReal(a.id)) continue
			for (const b of snap.list) {
				if (b.id === a.id || !this.lastPair(a.id, b.id)) continue
				const k = `${a.id}>${b.id}`
				const st = this.saved[k]
				if (st?.ok || (st && now - st.at < 3 * DAY)) continue
				cands.push([a, b])
			}
		}
		const c = pick(cands)
		if (!c) return
		await this.saveContactOf(c[0], c[1])
	}
	async saveContactOf(a, b) {
		const now = Date.now(), k = `${a.id}>${b.id}`
		try {
			await this.manager.sessions.get(a.id).saveContact(jidOf(b.phone), b.name || this.names.get(b.id)?.first || 'Contacto')
			this.saved[k] = { at: now, ok: true }
		} catch (e) { this.saved[k] = { at: now, ok: false, error: String(e?.message || e).slice(0, 80) } }
		setJSON('warmup_contacts', this.saved)
		this.lastActionAt = Date.now() + irnd(10, 30) * 1000
	}
	// Cada número fija el chat con quien más platica de su familia o amigos (una vez)
	async maybePinChat(snap) {
		if (Math.random() > 0.25) return
		const a = pick(snap.list.filter(x => (x.phase ?? 4) >= 2 && !this.pinned[x.id] && !this.busyReal(x.id)))
		if (!a) return
		const close = snap.list.filter(b => b.id !== a.id && ['familia', 'amigos'].includes(relOf(a.id, b.id)) && this.lastPair(a.id, b.id))
			.sort((x, y) => this.lastPair(a.id, y.id) - this.lastPair(a.id, x.id))[0]
		if (!close) return
		try { await this.manager.sessions.get(a.id).pinChat(this.chatJid(a.id, close.phone), true); this.pinned[a.id] = { at: Date.now(), peer: close.id } }
		catch { this.pinned[a.id] = { at: Date.now(), failed: true } }
		setJSON('warmup_pinned', this.pinned)
	}
	// A veces alguien silencia el grupo unas horas, como cuando hay mucho mensaje
	async maybeMuteGroup(snap) {
		const g = pick(this.groupsList())
		if (!g || Math.random() > 0.05) return
		const d = dayKey()
		const m = pick(snap.list.filter(x => g.members.includes(x.id) && (this.muted[x.id] == null || d - this.muted[x.id] >= 3) && (x.phase ?? 4) >= 2))
		if (!m) return
		this.muted[m.id] = d
		await this.manager.sessions.get(m.id).muteChat(g.jid, irnd(2, 8) * 36e5)
	}

	// Reporte semanal (lunes después de las 9): cuánto subió la madurez y cuáles ya están listos
	weeklyReport(snap) {
		const { h, wd } = tzNow()
		const wk = String(Math.floor(dayKey() / 7))
		if (wd !== 1 || h < 9 || getJSON('warmup_report', null) === wk || !snap.list.length) return
		setJSON('warmup_report', wk)
		const rows = snap.list.map(a => ({ a, d: this.weekDelta(a.id, a.mature.score) }))
		if (rows.every(r => r.d == null)) return // aún no hay una semana de historia para comparar
		const up = rows.filter(r => r.d > 0).length
		const ready = snap.list.filter(a => a.mature.score >= 70).map(a => a.name)
		const best = rows.filter(r => r.d > 0).sort((x, y) => y.d - x.d)[0]
		sendPush({
			title: '📈 Reporte semanal del calentamiento',
			body: `${up} de ${snap.list.length} números subieron de madurez.${best ? ` El que más: ${best.a.name} (+${best.d}).` : ''} Listos para masivos: ${ready.length ? ready.join(', ') : 'ninguno aún'}.`,
			url: '/#/warmup'
		})
		this.logEvent('📈', `Reporte semanal: ${up} de ${snap.list.length} subieron de madurez; listos: ${ready.length ? ready.join(', ') : 'ninguno'}`)
	}

	// ---- Prueba de entrega ----
	// Cada número le escribe a otro de tus números y se mide si llegó y en cuánto tiempo. La charla sigue normal.
	async runTest(trigger = 'manual') {
		if (this.test?.running) return this.test
		const snap = this.snapshot(true)
		const list = snap.list.filter(a => this.live(a.id) && !a.grace)
		if (list.length < 2) throw new Error('Se necesitan al menos 2 números conectados (y con más de 24 h)')
		this.test = { running: true, trigger, startedAt: Date.now(), results: list.map(a => ({ id: a.id, name: a.name, state: 'pending' })) }
		this.testInner(snap, list).catch(() => {}).finally(() => {
			const t = this.test
			t.running = false
			t.finishedAt = Date.now()
			const ok = t.results.filter(r => r.state === 'ok'), bad = t.results.filter(r => r.state === 'fail' || r.state === 'error')
			this.logEvent('🧪', `Prueba de entrega${t.trigger === 'auto' ? ' diaria' : ''}: ${ok.length} de ${t.results.length} llegaron${bad.length ? ` · no llegaron: ${bad.map(r => r.name).join(', ')}` : ''}`)
			if (bad.length) sendPush({ title: `🧪 ${bad.length} número(s) no entregaron`, body: `${bad.map(r => r.name).join(', ')}: sus mensajes no llegaron a tus otros números. Evita usarlos en masivos por ahora.`, url: '/#/warmup' })
			this.snap = null
		})
		return this.test
	}
	async testInner(snap, list) {
		const { h, wd } = tzNow()
		// Revisa las entregas mientras sigue enviando (cada 2 s), para medir bien cuánto tardó cada uno
		let sending = true
		const check = () => {
			for (const r of this.test.results.filter(x => x.state === 'sent')) {
				if (q.hasMsg.get(r.to, r.msgId)) Object.assign(r, { state: 'ok', ms: Date.now() - r.sentAt })
				else if (Date.now() - r.sentAt > 90 * 1000) r.state = 'fail'
			}
		}
		const watcher = (async () => { while (sending || this.test.results.some(r => r.state === 'sent')) { check(); await sleep(2000) } })()
		const hits = new Map(), done = new Set()
		// La diaria se reparte en la mañana (un número cada 3–9 min): que no escriban todos a la misma hora
		const gap = () => (this.test.trigger === 'auto' ? rnd(0.6, 1.4) * clamp(200 / list.length, 3, 12) * MIN : irnd(2000, 5000))
		for (const a of list) {
			const r = this.test.results.find(x => x.id === a.id)
			const { h, wd } = tzNow()
			if (!this.live(a.id)) { Object.assign(r, { state: 'error', error: 'Se desconectó' }); continue }
			for (let k = 0; k < 20 && this.speaking.has(a.id); k++) await sleep(3000) // si está escribiendo en otro chat, espera
			// A uno de los más maduros, repartiendo (que no le lleguen todas al mismo) y sin repetir la pareja al revés
			const others = list.filter(x => x.id !== a.id).sort((x, y) => (hits.get(x.id) || 0) - (hits.get(y.id) || 0) || (done.has(pairKey(a.id, x.id)) ? 1 : 0) - (done.has(pairKey(a.id, y.id)) ? 1 : 0) || (y.mature?.score ?? 0) - (x.mature?.score ?? 0))
			const b = others[Math.floor(Math.random() * Math.min(3, others.length))]
			hits.set(b.id, (hits.get(b.id) || 0) + 1)
			done.add(pairKey(a.id, b.id))
			r.to = b.id; r.toName = b.name
			try {
				const session = this.manager.sessions.get(a.id)
				// Un saludo que pide respuesta; casi siempre el otro contesta y la charla sigue con un tema de verdad
				this.testOpen ||= {}
				const op = pick(TEST_OPENERS.filter(o => o !== this.testOpen[a.id] && (!o.morning || (h >= 5 && h < 12))))
				this.testOpen[a.id] = op
				const text = styleText(vary(op.open), a.persona)
				await session.setPresence(jidOf(b.phone), 'composing')
				await this.typeFor(session, jidOf(b.phone), text, a.persona)
				const sent = await session.send(jidOf(b.phone), { text })
				if (!sent?.id) throw new Error('No se envió')
				this.log(a.id, b.id)
				Object.assign(r, { state: 'sent', sentAt: Date.now(), msgId: sent.id })
				// La charla sigue: el otro lo lee y a veces contesta (no todos a la vez, para no amontonar charlas)
				const t = this.replyTiming(b, h, wd)
				this.queue.push({ at: Date.now() + t.readIn, kind: 'read', readerId: b.id, fromPhone: a.phone, msgId: sent.id })
				this.dirty = true
				// Casi siempre contesta; a veces sigue con un tema corto (sin que todos platiquen a la vez a la misma hora)
				const roll = Math.random()
				if (roll < 0.15 || this.convos.size >= this.maxActive(snap.list) || !this.canSpeak(b, true) || this.inConvoWith(a.id, b.id)) { check(); await sleep(gap()); continue }
				const id = ++this.seq
				const t2 = roll < (op.need ? 0.6 : 0.35) ? this.talkFor(a, b, relOf(a.id, b.id), h, wd, moments(h, wd), true, { gapDays: 0.05, short: true }) : null // (sin volver a saludar)
				const lines = [text, op.answer, ...(t2 ? t2.lines : op.need ? [op.close] : [])]
				const order = [a.id, b.id, ...(t2 ? t2.order : op.need ? [a.id] : [])]
				this.convos.set(id, { id, members: [a.id, b.id], order, lines, when: null, follow: null, preview: text.slice(0, 70), startedAt: Date.now(), i: 1, n: 1, postponed: 0, lastAt: Date.now(), test: true, engine: Boolean(t2) })
				this.queue.push({ at: Date.now() + t.readIn + t.replyIn, kind: 'say', convoId: id })
			} catch (e) { Object.assign(r, { state: 'error', error: String(e?.message || e).slice(0, 80) }) }
			check()
			await sleep(gap())
		}
		// Espera a que lleguen los que faltan (hasta 90 s cada uno)
		sending = false
		await watcher
		for (const r of this.test.results) {
			if (r.state === 'ok') this.addQuality(r.id, r.ms > 30000 ? 'slow' : 'ok', snap)
			else if (r.state === 'fail' && this.live(r.to)) this.addQuality(r.id, 'fail', snap)
		}
	}

	// ---- Constancia: cómo usa WhatsApp cada número (7 días completos, de sus mensajes reales sin contar masivos) ----
	// En cuántas horas del día escribe (8 a 22 h), con cuántos chats distintos por hora, su hueco más largo sin escribir
	// y cuántos masivos manda al día. Los que platican parejo todo el día con distintos chats son los que más aguantan.
	constancyOf(id, fresh = false) {
		this.constCache ||= new Map()
		const hit = this.constCache.get(id)
		const sod = startOfDay()
		if (hit && hit.sod === sod && !fresh) return hit.v
		const row = q.accounts.all().find(r => r.id === id)
		let v = null
		if (row) {
			const W0 = 8, W1 = 22, from = sod - 7 * DAY
			try {
				const camp = db.prepare("SELECT message_id AS id, sent_at AS t FROM campaign_items WHERE sent_by = ? AND status = 'sent' AND sent_at >= ? AND sent_at < ?").all(id, from, sod)
				const skip = new Set(camp.map(r => r.id).filter(Boolean))
				const mine = db.prepare("SELECT id, remote_jid AS j, ts FROM messages WHERE account_id = ? AND from_me = 1 AND ts >= ? AND ts < ? AND remote_jid NOT LIKE '%broadcast' ORDER BY ts").all(id, from, sod).filter(m => !skip.has(m.id))
				const linked = Math.max(row.linked_at || 0, row.rest_ended_at || 0)
				const days = []
				for (let d = 0; d < 7; d++) {
					const ds = from + d * DAY, ws = ds + W0 * 36e5, we = ds + W1 * 36e5
					if (linked > ws) continue // aún no estaba vinculado (o se vinculó a medio día)
					const dm = mine.filter(m => m.ts >= ws && m.ts < we)
					const hours = new Map()
					for (const m of dm) { const hh = Math.floor((m.ts - ds) / 36e5); if (!hours.has(hh)) hours.set(hh, new Set()); hours.get(hh).add(m.j) }
					let gap = 0, prev = ws
					for (const m of dm) { gap = Math.max(gap, m.ts - prev); prev = m.ts }
					gap = Math.max(gap, we - prev)
					const all = mine.filter(m => m.ts >= ds && m.ts < ds + DAY)
					days.push({ active: hours.size, chats: hours.size ? [...hours.values()].reduce((n, x) => n + x.size, 0) / hours.size : 0, gap: gap / MIN, sent: all.length, distinct: new Set(all.map(m => m.j)).size, camp: camp.filter(r => r.t >= ds && r.t < ds + DAY).length })
				}
				if (days.length) {
					const avg = k => days.reduce((n, x) => n + x[k], 0) / days.length
					const gaps = days.map(x => x.gap).sort((a, b) => a - b)
					v = {
						days: days.length, hours: W1 - W0,
						activeHours: Math.round(avg('active') * 10) / 10,
						activePct: Math.round(avg('active') / (W1 - W0) * 100),
						chatsPerHour: Math.round(avg('chats') * 10) / 10,
						gapMin: Math.round(gaps[Math.floor(gaps.length / 2)]),
						perDay: Math.round(avg('sent')),
						chatsPerDay: Math.round(avg('distinct')),
						campPerDay: Math.round(avg('camp'))
					}
				}
			} catch { v = null }
		}
		this.constCache.set(id, { sod, v })
		return v
	}
	// Ranking de constancia de todos tus números (se calcula uno por uno en segundo plano; aquí solo se lee)
	constancyList() {
		const out = []
		for (const row of q.accounts.all()) {
			const v = this.constCache?.get(row.id)?.v
			if (v) out.push({ id: row.id, name: row.name, ...v })
		}
		return out.sort((a, b) => b.activePct - a.activePct || a.gapMin - b.gapMin)
	}

	// ---- Ficha de un número ----
	numberDetail(id) {
		const snap = this.snapshot()
		const a = snap.byId.get(id)
		if (!a) throw Object.assign(new Error('Ese número no está conectado'), { status: 404 })
		const sod = startOfDay()
		const from = sod - 13 * DAY
		const bucket = ts => Math.floor((ts - from) / DAY)
		const days = Array.from({ length: 14 }, (_, i) => ({ day: from + i * DAY, sent: 0, received: 0, campaign: 0 }))
		try {
			for (const { ts } of db.prepare('SELECT ts FROM warmup_log WHERE account_id = ? AND ts > ?').all(id, from)) { const i = bucket(ts); if (days[i]) days[i].sent++ }
			for (const { ts } of db.prepare('SELECT ts FROM warmup_log WHERE peer_id = ? AND ts > ?').all(id, from)) { const i = bucket(ts); if (days[i]) days[i].received++ }
			for (const { t } of db.prepare("SELECT sent_at AS t FROM campaign_items WHERE sent_by = ? AND status = 'sent' AND sent_at > ?").all(id, from)) { const i = bucket(t); if (days[i]) days[i].campaign++ }
		} catch {}
		const partners = new Map()
		try {
			for (const r of q.pairs7.all(Date.now() - 7 * DAY)) {
				if (r.a !== id && r.b !== id) continue
				const o = r.a === id ? r.b : r.a
				partners.set(o, (partners.get(o) || 0) + r.n)
			}
		} catch {}
		// Plan de los próximos 7 días (si sigue sano): cuánto platicaría cada día
		const plan = []
		if (this.s.auto && a.h) {
			for (let k = 1; k <= 7; k++) {
				const age = (a.h.ageDays || 0) + k
				const fake = { ...a, grace: false, recovering: a.recovering && k < 3 }
				const savedStreak = this.streak[id]
				this.streak[id] = { n: (savedStreak?.n || 0) + k, day: null }
				// el amarillo por «recién vinculado» se quita al cumplir 3 días
				const lvl = a.h.level === 'yellow' && /calentando/.test(a.h.reason || '') && age >= 3 ? 'green' : a.h.level
				let base = this.autoBase(fake, { ...a.h, ageDays: age, level: lvl }, 0)
				this.streak[id] = savedStreak
				if (!savedStreak) delete this.streak[id]
				plan.push({ day: sod + k * DAY, target: Math.min(capFor(age, a.fast), Math.round(base)) })
			}
		}
		const age = this.ageDays(a)
		const etaDays = a.phase >= 4 || a.express?.on ? 0 : Math.max(0, Math.ceil((a.fast ? FAST_READY_DAY : 14) - age), a.mature?.readyIn || 0)
		// Arranque rápido: qué lleva y qué le falta
		const fastInfo = a.seasoned || a.phase >= 4 || a.express ? null : (() => {
			const need = a.phase <= 1 ? FAST_PEERS[0] : FAST_PEERS[1]
			const h = a.h || {}
			return {
				on: Boolean(a.fast), why: a.fast ? null : this.fastWhy(a),
				checks: [
					{ ok: a.peersEver >= need, text: `Ya platicó con ${a.peersEver} de tus números (necesita ${need})` },
					{ ok: !(h.rejections72h > 0) && !a.restricted, text: 'Sin rechazos ni restricciones' },
					{ ok: !a.slow && !this.flagged(id), text: 'Sus mensajes llegan a tiempo' },
					{ ok: (a.mature?.score ?? 0) >= 70, text: `Madurez ${a.mature?.score ?? 0}/70` }
				]
			}
		})()
		return {
			id, name: a.name, persona: this.names.get(id) || null, phase: a.phase, phaseLabel: PHASES[a.phase]?.label, phaseNext: this.phaseNext(a) || PHASES[a.phase]?.next, fast: fastInfo, express: a.express || null, canExpress: a.phase < 4 && !a.express?.on && this.s.enabled && !this.healthWhy(a),
			constancy: this.constancyOf(id),
			phaseProgress: this.phaseProgress(a), maturity: a.mature, target: a.target, sentToday: this.sentToday(id), ageDays: age, etaDays,
			days, plan, zoneShift: a.zoneShift || 0, streak: this.streak[id]?.n || 0,
			partners: [...partners].sort((x, y) => y[1] - x[1]).map(([o, n]) => ({ id: o, name: snap.byId.get(o)?.name || `#${o}`, n, rel: relOf(id, o) })),
			groups: this.groupsList().filter(g => g.members.includes(id)).map(g => ({ subject: g.subject, kind: this.kindOf(g), members: g.members.length })),
			quality: this.quality[id] || [],
			mentors: this.mentorsOf(id), autoMentors: a.autoMentors || [],
			events: (this.events || []).filter(e => e.text.includes(a.name)).slice(0, 10),
			// Su vida y lo que le está pasando (de eso platica con los demás)
			life: lifeSummary(this.lifeFor(a)),
			sagas: this.talk.sagasOf(id).map(sg => ({ label: SAGA_LABEL[sg.k] || sg.k, since: sg.at, knownBy: snap.list.filter(x => this.talk.known(x.id, sg.id) >= 0).length })),
			seasoned: { value: a.warmup_seasoned ?? null, on: Boolean(a.seasoned), detected: a.warmup_seasoned == null ? Boolean(a.seasoned) : this.detectSeasoned(a) },
			peersToday: this.peersToday(id), linkedDays: Math.floor(this.linkedHours(a) / 24)
		}
	}

	// Cuándo lee y cuándo contesta, según qué tan despierto está y qué tan rápido suele contestar
	replyTiming(a, hour, wd, c = null) {
		const w = this.awake(a, hour, wd)
		const pace = (a.persona?.pace || 1) * (this.hot() ? 0.5 : 1)
		// En plena plática (escribió en este chat hace menos de 4 min) tiene el chat abierto: lo ve casi al instante
		if (c?.seen?.[a.id] && Date.now() - c.seen[a.id] < 4 * MIN && w >= 0.07 && Math.random() < 0.8) return { readIn: rnd(1, 8) * 1000, replyIn: rnd(2, 14) * 1000 * pace, inChat: true }
		// Arranque exprés: tiene WhatsApp abierto y va de un chat a otro
		if (c?.express && w >= 0.2) return { readIn: (Math.random() < 0.85 ? rnd(2, 25) : rnd(25, 100)) * 1000, replyIn: rnd(3, 25) * 1000 * pace }
		if (w < 0.15) { // dormido: lo verá cuando despierte
			let ahead = 1
			while (ahead < 24 && this.awake(a, (hour + ahead) % 24, wd) < 0.35) ahead++
			const { m } = tzNow()
			return { readIn: ((ahead * 60 - m) + rnd(0, 50)) * MIN, replyIn: rnd(0.3, 5) * MIN }
		}
		if (w < 0.5) return { readIn: rnd(1, 25) * MIN * pace, replyIn: rnd(0.25, 3) * MIN }
		const r = Math.random()
		const readIn = (r < 0.7 ? rnd(4, 45) * 1000 : r < 0.93 ? rnd(1, 8) * MIN : rnd(8, 35) * MIN) * pace
		return { readIn, replyIn: rnd(10, 90) * 1000 * pace }
	}

	// Cada cuánto empieza una charla nueva: reparte lo que falta del día según la curva de actividad,
	// así se pone al corriente si va atrasado, pero sin amontonar charlas de noche.
	scheduleNextConvo(snap) {
		const s = this.s
		const { h, m } = tzNow()
		const w = Math.max(CURVE[h], 0.04)
		let gapMin
		if (!s.auto) {
			gapMin = rnd(s.minDelay, s.maxDelay) / Math.max(w, 0.2)
		} else {
			const list = snap.list
			const total = list.reduce((n, a) => n + a.target, 0)
			const left = list.reduce((n, a) => n + Math.max(0, a.target - this.sentToday(a.id)), 0)
			const end = s.allDay ? 24 : s.endHour
			const daySum = s.allDay ? DAY_SUM : curveSpan(s.startHour, s.endHour)
			const curveRest = curveLeft(h, m, end)
			// Charlas que tocan en lo que queda de hoy (con tope para ponerse al corriente poco a poco)
			const fair = total / this.avgLines * curveRest / daySum * 1.15
			const today = left < 2 ? 0 : Math.min(left / this.avgLines, fair)
			const kToday = curveRest > 0 ? today / curveRest : 0
			const kTomorrow = total / this.avgLines / daySum
			// Proceso de Poisson con ritmo que cambia cada hora: recorre el reloj de 5 en 5 minutos
			// acumulando actividad hasta "gastar" un intervalo aleatorio
			const need = -Math.log(1 - Math.random())
			let acc = 0
			gapMin = 24 * 60
			for (let t = 5; t <= 24 * 60; t += 5) {
				const mins = h * 60 + m + t
				const hour = Math.floor(mins / 60) % 24
				const k = mins < 24 * 60 ? kToday : kTomorrow
				if (this.inWindow(hour)) acc += k * CURVE[hour] * 5 / 60
				if (acc >= need) { gapMin = t - rnd(0, 5); break }
			}
			if (!total) gapMin = rnd(15, 30) // aún no hay quién hable (recién vinculados): revisa luego
		}
		// Si falta mucho, solo vuelve a planear dentro de 2 h (por si cambian los números); no inicia charla
		this.replanOnly = gapMin > 120
		this.nextConvoAt = Date.now() + clamp(gapMin, this.hot() ? 1.5 : 4, 120) * MIN
	}
}

// Elige un elemento al azar según su peso
function weighted(list, weightOf) {
	const items = list.map(x => [x, Math.max(0, weightOf(x) || 0)]).filter(([, w]) => w > 0)
	const total = items.reduce((n, [, w]) => n + w, 0)
	if (!total) return null
	let r = Math.random() * total
	for (const [x, w] of items) { r -= w; if (r <= 0) return x }
	return items[items.length - 1][0]
}
// Elige n elementos distintos según su peso
function weightedSample(list, weightOf, n) {
	const pool = [...list]
	const out = []
	while (out.length < n && pool.length) {
		const x = weighted(pool, weightOf)
		if (!x) break
		out.push(x)
		pool.splice(pool.indexOf(x), 1)
	}
	return out
}
