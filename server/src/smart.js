import { db } from './db.js'
import { sendPush } from './push.js'
import { adivina, arreglado, norm } from './entender.js'

// Asistente: entiende lo que contesta el cliente (sin poner etiquetas: esas solo las pones tú).
// - Queja / amenaza de denuncia → aviso.
// - Dice que ya pagó → nota y quita los recordatorios de promesa.
// - Promete pagar → nota, historial de promesas y recordatorio el día que dijo (si no está conectada la hoja de pagos).
// - En todos los casos deja una respuesta sugerida.
// Primero corrige las faltas de ortografía, luego usa reglas en español de México y, si ninguna aplica, lo que aprendió de ejemplos (entender.js). Sin servicios externos.

const TZ_OFFSET_H = Number(process.env.TZ_OFFSET_HOURS || -6) // México centro (sin horario de verano)

export { norm }

const PAY_VERB = '(pago|deposito|transfiero|abono|liquido|cubro|pagare|depositare|transferire|abonare|hago el (pago|deposito)|mando el (pago|deposito)|voy a (pagar|depositar|abonar|transferir|liquidar))'
const WHEN = '(hoy|manana|pasado manana|lunes|martes|miercoles|jueves|viernes|sabado|domingo|(la )?(proxima|siguiente|otra) semana|semana que (entra|viene)|fin de semana|(?<!por |cada |por la )quincena|fin de mes|el \\d{1,2}|dia \\d{1,2}|en la tarde|en la noche|al rato|mas tarde|antes de las \\d{1,2}|en (\\d+|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|diez|quince) dias?)'
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const MONTH_FOLLOWUP = new RegExp(
	`\\b(?:(?:no (?:puedo|podre) pagar hasta)|(?<!no )(?:puedo|podria|podre|voy a) pagar (?:en|hasta)) (${MONTHS.join('|')})(?: (?:de )?(20\\d{2}))?\\b`
)
const FOLLOWUP_PREFIX = '🤖 Seguimiento de pago'
const PROMISE = new RegExp(`\\b(${PAY_VERB}\\b.*\\b${WHEN}\\b|\\b${WHEN}\\b.*\\b${PAY_VERB}\\b|cuando me paguen|en cuanto me paguen)`)
const WHEN_RE = new RegExp(`\\b${WHEN}\\b`)
// «No puedo comprometerme a un pago hoy», «hoy no le puedo pagar»: lo contrario de una promesa
const CANT_PAY = /\bno (?:(?:le|les|te|me|lo|se) )?(?:puedo|podre|podria|podemos|voy a poder|vamos a poder|alcanzo a|me alcanza para|es posible|me es posible|tengo para|tengo con que|tengo como)(?: [a-z\u00f1]+){0,4}? (?:(?:pagar|depositar|abonar|liquidar|transferir|cubrir|comprometer)[a-z]*|(?:el|un|ningun|mi|su|algun|otro) (?:pago|deposito|abono|compromiso)|compromiso)\b/

// El orden importa: lo más delicado primero
const RULES = [
	['queja', /\b(acoso|acosando|acosar|hostig\w*|denunci\w*|demand(?!en\b|eme\b|enme\b)\w*|condusef|profeco|redeco|reportar\w*|reporte|amenaz\w*|extorsi\w*|fraude|estafa\w*|policia|abogado|ministerio publico)\b/],
	['baja', /^(baja|stop|alto|no molestar)$|\b(ya no me (escriban|escribas|manden|mandes|envien|molesten|marquen|busquen)|dejen de (escribir\w*|mandar\w*|molestar\w*|marcar\w*)|no me (escriban|escribas|molesten|vuelvan a escribir|manden mensajes)|(eliminen|borren) mi numero|darme de baja|me doy de baja)\b/],
	['equivocado', /\b(numero equivocado|esta equivocad\w*|se equivoc\w*|equivocacion|no soy (yo|esa persona|el|ella|quien busca\w*)|no conozco a|no lo conozco|no la conozco|no se quien es|aqui no vive|no vive aqui|no es mi (deuda|cuenta)|no tengo ninguna deuda|yo no tengo deuda|yo no saque)\b/],
	['se_niega', /\b(no (voy|pienso|vamos) a pagar\w*|no (le|les|te) (debo|voy a pagar)|no (les|le|te) pienso (dar|pagar)|no reconozco (esa|la|ninguna) deuda|no pagare|no voy a dar (ni|nada))\b/],
	['pagado', /\b(ya (le |te |les )?(pague|deposite|transferi|liquide|abone|cubri|salde|realice el pago|hice el (pago|deposito)|quedo pagado|esta pagado|quedo liquidado)|(pago|deposito|transferencia) (realizad[oa]|hech[oa])|ya (quedo|esta|se hizo|salio|hice|realice) (hech[oa] )?(el|la|mi|su|ese|este) (pago|deposito|transferencia|abono)|ya (fui|fue|fueron)( (mi|el|la) [a-z]+)? a (pagar|depositar|abonar)|(ya )?(te|le) (mande|envie) el comprobante|(aqui|ahi) (esta|va|le va|te va) el comprobante|adjunto (el )?comprobante)\b/],
	['seguimiento_pago', MONTH_FOLLOWUP],
	['promesa', PROMISE],
	['sin_dinero', /\b(no tengo (dinero|lana|trabajo|con que|para pagar)|(me )?(quede|estoy) sin (trabajo|chamba|dinero|lana)|me (corrieron|despidieron)|estoy (desemplead[oa]|enfermo|enferma|hospitalizad\w*)|(no|aun no|todavia no) me (han|an|a|ha) pagado|la verdad no puedo|no puedo (ahora|ahorita|por (ahora|el momento)|este mes|esta (semana|quincena))$|ando (corto|corta|sin lana|bajo de dinero)|no me alcanza|ahorita no (puedo(?! (?:contest|habl|atend|ver|leer|escrib|platic|escuch|abrir|recib|salir|ir))|tengo(?! (?:senal|internet|datos|saldo|tiempo)))|situacion (dificil|complicada)|no he podido pagar)\b/],
	['datos_pago', /\b(a que cuenta|numero de cuenta|clabe|donde (le |te )?(deposito|pago)|datos (para (pagar|depositar)|de pago|bancarios|de la cuenta)|como (le |te )?(pago|deposito)|referencia de pago|en que banco|me (pasa|pasas|da|das) (la cuenta|los datos))\b/],
	['saldo', /\b(cuant[oa]s (pagos|abonos|mensualidades|semanas|quincenas|meses) (me |le |nos )?(falta|queda|debo|llevo|son|he)\w*)\b/],
	['negociar', /\b(descuento|no (puedo|alcanzo a) pagar (todo|eso|tanto)|en partes|pagos? (chiquitos|pequenos|parciales)|abonos|(?<!(?:firm\w*|lei|vi|llego|recibi|tengo|mand\w*|envi\w*) (?:el|mi|su) )convenio|plazos|mensualidades|quita(?! mi| ese| este| el numero)|(cuanto|cual) es (lo menos|lo minimo|el (pago )?minimo))\b/],
	['saldo', /\b(cuanto (debo|le debo|les debo|es(?! lo (?:menos|minimo))|seria(?! lo (?:menos|minimo))|tengo que pagar)|de (que|donde) es (la|esa|esta) deuda|cual es mi (saldo|adeudo|deuda)|mi saldo|saldo pendiente|por que (les|le) debo|de que es)\b/]
]
// Enojo sin llegar a queja formal: se marca además de la intención principal
const ANGRY = /\b(ching\w*|pinche\w*|pendej\w*|cabron\w*|idiota\w*|estupid\w*|imbecil\w*|vergu?\w*|mierda|carajo|fastidi\w*|harto|harta|hartos|que (lata|molestia)|ya (basta|estuvo)|dejen de (chingar|joder|fregar)|no (sean|seas) (necios|necio|encajosos))\b/

// Lo aprendido solo cuenta si está bastante seguro y el mensaje trae alguna palabra que lo respalde
const SURE = { pagado: 0.7, promesa: 0.6, queja: 0.7, se_niega: 0.65, baja: 0.65, molesto: 0.65 }
const NOT_YET = /\b(no|aun no|todavia no|tampoco|sin) (?:(?:le|les|lo|la|se|te|me) )*(?:(?:he|ha|hemos|han|pude|pudo|alcance a|fui a) )?(?:pag|deposit|transfer|abon|liquid)/
const BACKED = {
	pagado: t => /\b(pag|deposit|transfer|transfir|abon|liquid|sald|cubr|comprobante|recibo|ticket|ficha|captura|foto|dinero|envie|mande|quede|quedo|descont|rebaj|cay|caer|di |cumpl|al corriente|cubierto|cuenta|oxxo|banco|tienda|tenerlo|ahi (?:esta|van?|tiene)|van|\d{3})/.test(t) && !NOT_YET.test(t),
	promesa: (t, raw) => Boolean(promisedDate(raw) || /\b(cuando|cobr|en cuanto|apenas|nomas que|nada mas que|luego que|saliendo|al salir|terminando|voy (a|al|para)|al rato|ahorita|deme|dame|esper|aguant|aguinaldo|tanda|utilidades|prest|vend|para|a mas tardar|pasando|despues|llegando|permit|al rat|mediodia|a las \d|este|esta semana|entre semana|otro mes|mes que|completo|prometo|comprometo|palabra|en (un|una|unos|unas|la|el|est[aeo]s?|enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre))/.test(t))
}
// Preguntar de qué se trata no es preguntar cuánto debe
const NADA = /^(?:(?:hola|buen(?:o|a|os|as)? ?(?:dias?|tardes?|noches?)?|disculpe|oiga|ok|y|pero|si|bueno) )*(?:(?:de|sobre) que (?:se trata|trata|es|asunto es)(?: (?:esto|el asunto|su mensaje))?|para que (?:soy bueno|es|seria)|(?:y )?(?:usted )?de donde me (?:habla|escribe|marca)|quien (?:es|habla|me escribe|me habla)(?: usted)?)$/
export function classify(text) {
	const raw = arreglado(text)
	const t = norm(raw)
	if (!t || NADA.test(t)) return null
	const best = t.length < 400 ? adivina(raw)[0] : { intent: '-', p: 0 }
	for (const [intent, re] of RULES) if (re.test(t) && (intent !== 'promesa' || partOf(raw))) {
		// «ya les pagué y siguen cobrando, los voy a demandar»: manda lo delicado
		return (intent === 'pagado' || intent === 'promesa') && best.p > 0.9 && ['queja', 'baja', 'se_niega', 'negociar'].includes(best.intent) ? best.intent : intent
	}
	// «$1,500 el lunes», «te mando quinientos mañana»: monto + fecha también es promesa
	if (amountOf(raw) && WHEN_RE.test(t) && partOf(raw)) return best.p > 0.9 && best.intent === 'negociar' ? 'negociar' : 'promesa'
	if (ANGRY.test(t)) return 'molesto'
	return best.intent !== '-' && best.p >= (SURE[best.intent] || 0.55) && (!BACKED[best.intent] || BACKED[best.intent](t, raw)) ? best.intent : null
}
const promiseLike = raw => { const t = norm(raw); return PROMISE.test(t) || Boolean(amountOf(raw) && WHEN_RE.test(t)) }
/** La parte del mensaje que promete: «hoy no puedo pagar, pero el viernes le deposito» → «el viernes le deposito»; null si no promete */
export const promisePart = text => partOf(arreglado(text))
function partOf(raw) {
	if (!promiseLike(raw)) return null
	const clauses = raw.split(/[.,;:!?¡¿\n]+|\b(?:pero|sino|mejor|entonces|as[ií] que)\b/i)
	const kept = clauses.filter(c => !CANT_PAY.test(norm(c)))
	if (kept.length === clauses.length) return raw
	const rest = kept.join(' ').replace(/\s+/g, ' ').trim()
	return rest && promiseLike(rest) ? rest : null
}
export const isAngry = text => ANGRY.test(norm(arreglado(text)))

const WORDNUM = { cien: 100, doscientos: 200, trescientos: 300, cuatrocientos: 400, quinientos: 500, seiscientos: 600, setecientos: 700, ochocientos: 800, novecientos: 900, mil: 1000 }
/** Monto que menciona el cliente: «$1,500», «500 pesos», «2 mil», «quinientos» */
export function amountOf(text) {
	const raw = String(text || '').replace(/(\d)[,.](?=\d{3}\b)/g, '$1') // 1,500 → 1500
	const t = norm(raw.replace(/\$/g, ' $ '))
	let m = raw.match(/\$\s?(\d{1,3}(?:[,.]\d{3})+|\d+)(?:\.\d{1,2})?/)
	if (m) return Number(m[1].replace(/[,.]/g, ''))
	m = t.match(/\b(\d+(?:\.\d+)?)\s?(mil|k)\b/)
	if (m) return Math.round(Number(m[1]) * 1000)
	m = t.match(/\b(\d{1,3}(?:,\d{3})+|\d{2,6})\s?(pesos|varos|baros|mxn)\b/) || t.match(/\b(?:abono|abonar|deposito|depositar|pago|pagar|doy|dar|mando|transfiero|liquido|cubro)\w* (?:de |los |unos )?(\d{1,3}(?:,\d{3})+|\d{3,6})\b/)
	if (m) return Number(m[1].replace(/,/g, ''))
	m = t.match(/\b(cien|doscientos|trescientos|cuatrocientos|quinientos|seiscientos|setecientos|ochocientos|novecientos|mil)( pesos)?\b/)
	if (m && (m[2] || /\b(pag|deposit|abon|transfer|doy|dar|mando)\w*/.test(t))) return WORDNUM[m[1]]
	return null
}
export const money = n => '$' + Number(n).toLocaleString('es-MX')

// Cada intención: el aviso (tag) y la etiqueta que antes se ponía sola (label, para quitarla de los chats)
export const INTENTS = {
	queja: { label: 'Queja', color: '#FF3B30', tag: '⚠️ Queja' },
	baja: { label: 'Pidió baja', color: '#8E8E93', tag: '🚫 Pidió baja' },
	equivocado: { label: 'Número equivocado', color: '#FF2D55', tag: '❓ Número equivocado' },
	pagado: { label: 'Pagó', color: '#25D366', tag: '💰 Dice que ya pagó' },
	promesa: { label: 'Promesa de pago', color: '#FF9500', tag: '🤝 Promete pagar' },
	seguimiento_pago: { label: 'Seguimiento de pago', color: '#FF9500', tag: '📅 Pide seguimiento de pago' },
	datos_pago: { label: 'Pide datos de pago', color: '#0A84FF', tag: '🏦 Pide datos de pago' },
	negociar: { label: 'Quiere negociar', color: '#AF52DE', tag: '💬 Quiere negociar' },
	se_niega: { label: 'Se niega a pagar', color: '#C0392B', tag: '✋ Se niega a pagar' },
	sin_dinero: { label: 'Sin dinero', color: '#A2845E', tag: '🪙 Dice que no tiene dinero' },
	saldo: { label: 'Pregunta saldo', color: '#5AC8FA', tag: '🧾 Pregunta su saldo' },
	molesto: { label: 'Molesto', color: '#FF6B35', tag: '😠 Está molesto' },
	incumplida: { label: 'Promesa incumplida', color: '#D9480F', tag: '⏰ Promesa incumplida' }
}

// ---- Fecha prometida ----
const WEEKDAYS = { domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6 }
const NUM = { un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 7, diez: 10, quince: 15 }

// "Hoy" en México: año, mes, día y día de la semana
function mxToday(now = Date.now()) {
	const d = new Date(now + TZ_OFFSET_H * 3600e3)
	return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), wd: d.getUTCDay(), h: d.getUTCHours() }
}
// Hora local de México → marca de tiempo
const mxTime = (y, m, d, h) => Date.UTC(y, m, d, h) - TZ_OFFSET_H * 3600e3
const lastDayOf = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate()

function paymentFollowup(text, messageAt, now) {
	const match = norm(arreglado(text)).match(MONTH_FOLLOWUP)
	if (!match) return null
	const today = mxToday(messageAt)
	const month = MONTHS.indexOf(match[1])
	const year = match[2] ? Number(match[2]) : today.y + Number(month < today.m)
	if (year < today.y || (year === today.y && month < today.m)) return null
	const day = year === today.y && month === today.m ? today.d : 1
	return { at: Math.max(mxTime(year, month, day, 10), now), period: `${match[1]} de ${year}` }
}

/** Devuelve { at, text } con el día que el cliente dijo que paga (a las 10 am; si es hoy, a las 6 pm) */
export function promisedDate(text, now = Date.now()) {
	const t = norm(arreglado(text))
	const today = mxToday(now)
	let addDays = null
	let day = null
	if (/\bpasado manana\b/.test(t)) addDays = 2
	else if (/\bmanana\b/.test(t)) addDays = 1
	else if (/\b(hoy|al rato|mas tarde|en la tarde|en la noche|antes de las \d{1,2})\b/.test(t)) addDays = 0
	else {
		const n = t.match(/\ben (\d+|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|diez|quince) dias?\b/)
		if (n) addDays = Number(n[1]) || NUM[n[1]] || null
	}
	if (addDays === null) {
		const w = t.match(/\b(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/)
		if (w) addDays = (WEEKDAYS[w[1]] - today.wd + 7) % 7
		// En viernes, «el viernes le deposito» es el que sigue: si fuera hoy, diría «hoy»
		if (addDays === 0 && new RegExp(`\\b(el|proximo|siguiente|otro)( dia)? ${w[1]}\\b`).test(t)) addDays = 7
	}
	if (addDays === null && /\bfin de semana\b/.test(t)) addDays = (6 - today.wd + 7) % 7
	if (addDays === null && /\b((proxima|siguiente|otra) semana|semana que (entra|viene))\b/.test(t)) addDays = ((1 - today.wd + 7) % 7) || 7
	if (addDays === null) {
		const dm = t.match(/\b(?:el|dia) (\d{1,2})\b/)
		if (dm && Number(dm[1]) >= 1 && Number(dm[1]) <= 31) day = Number(dm[1])
		else if (/\bquincena\b|cuando me paguen|en cuanto me paguen/.test(t)) day = today.d < 15 ? 15 : lastDayOf(today.y, today.m)
		else if (/\bfin de mes\b/.test(t)) day = lastDayOf(today.y, today.m)
	}
	let y = today.y, m = today.m, d
	if (addDays !== null) {
		const base = new Date(Date.UTC(today.y, today.m, today.d + addDays))
		y = base.getUTCFullYear(); m = base.getUTCMonth(); d = base.getUTCDate()
	} else if (day !== null) {
		if (day < today.d) { m += 1; if (m > 11) { m = 0; y += 1 } }
		d = Math.min(day, lastDayOf(y, m))
	} else return null
	const isToday = y === today.y && m === today.m && d === today.d
	const at = mxTime(y, m, d, isToday ? Math.max(18, today.h + 2) : 10)
	const label = new Date(at).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'America/Mexico_City' })
	return { at, text: isToday ? 'hoy' : label }
}

// ---- Acciones automáticas ----
const setting = key => db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key)?.value
export const smartEnabled = () => setting('smart') !== '0'
// Con tu hoja de pagos conectada, los recordatorios salen solo de lo que está en la hoja (no de lo que el cliente dice en el chat)
const sheetActive = () => Boolean(setting('sheet_key') && setting('sheet_last'))
const BOT_REMINDERS = "done = 0 AND (kind IS NULL OR kind != 'send') AND text LIKE '🤖%'"
/** Quita los recordatorios automáticos del chat (🤖) si la hoja está conectada. Devuelve las conversaciones tocadas. */
export function dropChatReminders(key = null) {
	if (!sheetActive()) return []
	const rows = db.prepare(`SELECT id, conv_key FROM reminders WHERE ${BOT_REMINDERS}${key ? ' AND conv_key = ?' : ''}`).all(...(key ? [key] : []))
	const done = db.prepare('UPDATE reminders SET done = 1, done_at = ? WHERE id = ?')
	for (const r of rows) done.run(Date.now(), r.id)
	return [...new Set(rows.map(r => r.conv_key))]
}
export function setSmartEnabled(on) { db.prepare("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('smart', ?)").run(on ? '1' : '0') }

try { db.exec('ALTER TABLE messages ADD COLUMN intent TEXT') } catch {}

// Las etiquetas solo las pones tú: el asistente ya no pone ni quita ninguna.
// Una sola vez: se quitan de los chats las etiquetas que el asistente había puesto solo (las demás se quedan)
function clearAutoLabels() {
	if (setting('auto_labels_cleared') === '1') return
	const names = [...new Set(Object.values(INTENTS).map(i => i.label.toLowerCase()))]
	db.prepare(`DELETE FROM conversation_labels WHERE label_id IN (SELECT id FROM labels WHERE lower(name) IN (${names.map(() => '?').join(', ')}))`).run(...names)
	db.prepare("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('auto_labels_cleared', '1')").run()
}

// ---- Historial de promesas ----
db.exec(`CREATE TABLE IF NOT EXISTS promises (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conv_key TEXT NOT NULL,
  at INTEGER NOT NULL,
  amount INTEGER,
  text TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  closed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_promises_conv ON promises (conv_key, status);`)
try { db.exec('ALTER TABLE messages ADD COLUMN suggestion TEXT') } catch {}

export function promiseHistory(key) {
	const rows = db.prepare('SELECT status, COUNT(*) n FROM promises WHERE conv_key = ? GROUP BY status').all(key)
	const c = Object.fromEntries(rows.map(r => [r.status, r.n]))
	return { total: rows.reduce((a, r) => a + r.n, 0), kept: c.kept || 0, broken: c.broken || 0, pending: c.pending || 0 }
}
const ord = n => n + 'ª'
const setBotNote = (key, text) => {
	const note = db.prepare('SELECT text FROM conversation_notes WHERE conv_key = ?').get(key)
	if (!note || note.text.startsWith('🤖')) db.prepare('INSERT OR REPLACE INTO conversation_notes (conv_key, text, updated_at) VALUES (?, ?, ?)').run(key, text, Date.now())
}

// ---- Respuesta sugerida (de usted, lista para editar) ----
function suggestionFor(intent, text, { date, amount, hist } = {}) {
	const t = norm(arreglado(text))
	switch (intent) {
		case 'queja': return 'Lamento mucho la molestia. Tomamos nota de su comentario. Si desea revisar su cuenta, con gusto le atiendo por este medio.'
		case 'baja': return 'Tomo nota de su mensaje. Si desea revisar su saldo u opciones de pago, con gusto le atiendo por este medio.'
		case 'equivocado': return 'Una disculpa por la molestia. Vamos a revisar nuestro registro. Que tenga buen día.'
		case 'se_niega': return 'Entiendo. Con gusto le explico el detalle del adeudo y las opciones que tenemos para regularizarlo. ¿Le comparto la información?'
		case 'pagado': return /comprobante|adjunt/.test(t)
			? '¡Muchas gracias! Recibimos su comprobante; en cuanto se vea reflejado el pago se lo confirmo.'
			: '¡Gracias por su pago! ¿Me podría compartir su comprobante para registrarlo?'
		case 'promesa': {
			const what = `${amount ? `de ${money(amount)} ` : ''}${date ? (date === 'hoy' ? 'para hoy' : `para el ${date}`) : ''}`.trim()
			const again = hist?.broken ? ' Le pido de favor que esta vez se pueda cumplir para mantener su cuenta en orden.' : ''
			const data = RULES.find(([i]) => i === 'datos_pago')[1].test(norm(arreglado(text))) ? ' En un momento le comparto los datos para su pago.' : ''
			return `Perfecto, queda registrado su compromiso de pago${what ? ' ' + what : ''}.${data}${again} Al realizarlo, por favor compártame su comprobante. ¡Gracias!`
		}
		case 'seguimiento_pago': return 'Gracias por avisarme. ¿Qué día le vendría bien que retomemos el tema del pago?'
		case 'sin_dinero': return 'Entiendo su situación. Podemos buscar una opción que se ajuste a sus posibilidades, como pagos en partes. ¿Cuánto podría abonar y en qué fecha?'
		case 'datos_pago': return 'Con gusto, en un momento le comparto los datos para realizar su pago.'
		case 'negociar': return 'Claro, podemos revisar opciones. ¿Qué monto podría cubrir y en qué fecha? Con eso le propongo un plan.'
		case 'saldo': return 'Con gusto le comparto el detalle de su saldo. Permítame un momento.'
		case 'molesto': return 'Una disculpa si nuestros mensajes le causaron molestia. Mi intención es ayudarle a encontrar una solución. ¿Le parece si lo revisamos juntos?'
	}
	return null
}
/**
 * Se llama con cada mensaje que escribe un cliente (no grupos). Devuelve la intención detectada.
 * key = "cuenta:jid" de la conversación.
 */
export function smartIncoming({ accountId, jid, msgId, text, messageAt }) {
	if (!smartEnabled() || !text) return null
	const intent = classify(text)
	if (!intent) return null
	const key = `${accountId}:${jid}`
	// «No les debo nada» después de pagar no es negarse a pagar
	if (intent === 'se_niega' && (db.prepare("SELECT 1 FROM messages WHERE account_id = ? AND jid = ? AND intent = 'pagado' LIMIT 1").get(accountId, jid) || db.prepare("SELECT 1 FROM promises WHERE conv_key = ? AND status = 'kept' LIMIT 1").get(key))) return null
	const now = Date.now()
	const followup = intent === 'seguimiento_pago' ? paymentFollowup(text, messageAt || now, now) : null
	if (intent === 'seguimiento_pago' && !followup) return null
	const amount = amountOf(intent === 'promesa' ? promisePart(text) || text : text)
	let extra = {}
	if (intent === 'pagado') {
		// Ya pagó: sus promesas quedan cumplidas y los recordatorios automáticos ya no hacen falta
		db.prepare("UPDATE promises SET status = 'kept', closed_at = ? WHERE conv_key = ? AND status = 'pending'").run(now, key)
		db.prepare("UPDATE reminders SET done = 1 WHERE conv_key = ? AND done = 0 AND text LIKE '🤖%'").run(key)
		const h = promiseHistory(key)
		setBotNote(key, `🤖 Dice que pagó${amount ? ' ' + money(amount) : ''} (${new Date(now).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', timeZone: 'America/Mexico_City' })})${h.total ? ` · promesas: ${h.kept} cumplida(s), ${h.broken} incumplida(s)` : ''}`)
	}
	if (intent === 'promesa') {
		const p = promisedDate(promisePart(text) || text)
		// La promesa anterior que ya venció sin pago cuenta como incumplida
		const prev = db.prepare("SELECT id, at FROM promises WHERE conv_key = ? AND status = 'pending' ORDER BY at DESC").all(key)
		for (const r of prev) db.prepare("UPDATE promises SET status = ?, closed_at = ? WHERE id = ?").run(r.at < now ? 'broken' : 'replaced', now, r.id)
		if (p) {
			db.prepare('INSERT INTO promises (conv_key, at, amount, text, created_at) VALUES (?, ?, ?, ?, ?)').run(key, p.at, amount, String(text).slice(0, 300), now)
			const h = promiseHistory(key)
			const n = h.total - (db.prepare("SELECT COUNT(*) n FROM promises WHERE conv_key = ? AND status = 'replaced'").get(key).n)
			const what = `${amount ? money(amount) + ' ' : ''}${p.text}`
			const reminderText = `🤖 ${n > 1 ? ord(n) + ' promesa: ' : 'Prometió '}pagar ${what}${h.broken ? ` (${h.broken} incumplida${h.broken > 1 ? 's' : ''})` : ''}: «${String(text).slice(0, 120)}»`
			const existing = db.prepare("SELECT id FROM reminders WHERE conv_key = ? AND done = 0 AND text LIKE '🤖%' AND text NOT LIKE ?").get(key, `${FOLLOWUP_PREFIX}%`)
			if (sheetActive()) dropChatReminders(key)
			else if (existing) db.prepare('UPDATE reminders SET at = ?, text = ? WHERE id = ?').run(p.at, reminderText, existing.id)
			else db.prepare('INSERT INTO reminders (conv_key, at, text, created_at) VALUES (?, ?, ?, ?)').run(key, p.at, reminderText, now)
			setBotNote(key, `🤖 ${n > 1 ? ord(n) + ' promesa' : 'Promesa'}: pagar ${what}${h.broken ? ` · ${h.broken} incumplida${h.broken > 1 ? 's' : ''} antes` : ''}`)
			extra = { date: p.text, amount, hist: h }
		} else extra = { amount }
	}
	if (followup && !sheetActive()) {
		const reminderText = `${FOLLOWUP_PREFIX} para ${followup.period} (sin día confirmado): «${String(text).slice(0, 120)}»`
		const existing = db.prepare('SELECT id FROM reminders WHERE conv_key = ? AND done = 0 AND text LIKE ?').get(key, `${FOLLOWUP_PREFIX}%`)
		if (existing) db.prepare('UPDATE reminders SET at = ?, text = ? WHERE id = ?').run(followup.at, reminderText, existing.id)
		else db.prepare('INSERT INTO reminders (conv_key, at, text, created_at) VALUES (?, ?, ?, ?)').run(key, followup.at, reminderText, now)
	}
	if (intent === 'negociar' || intent === 'sin_dinero') {
		if (amount) setBotNote(key, `🤖 Ofrece ${money(amount)}${intent === 'sin_dinero' ? ' (dice que no tiene dinero)' : ''}`)
	}
	const suggestion = suggestionFor(intent, text, extra)
	db.prepare('UPDATE messages SET intent = ?, suggestion = ? WHERE account_id = ? AND id = ?').run(intent, suggestion, accountId, msgId)
	return intent
}

// ---- Promesas que se detectaron mal antes («no puedo comprometerme a un pago hoy»): se quitan con su recordatorio, nota y respuesta sugerida ----
function recheckPromises() {
	if (setting('promise_recheck') === '1') return
	const wrong = t => t && promiseLike(t) && !promisePart(t)
	for (const p of db.prepare("SELECT id, conv_key, text FROM promises WHERE status = 'pending'").all().filter(p => wrong(p.text))) {
		db.prepare('DELETE FROM promises WHERE id = ?').run(p.id)
		if (db.prepare("SELECT 1 FROM promises WHERE conv_key = ? AND status = 'pending'").get(p.conv_key)) continue
		db.prepare(`UPDATE reminders SET done = 1, done_at = ? WHERE conv_key = ? AND ${BOT_REMINDERS} AND text NOT LIKE ?`).run(Date.now(), p.conv_key, `${FOLLOWUP_PREFIX}%`)
		db.prepare("DELETE FROM conversation_notes WHERE conv_key = ? AND text LIKE '🤖%' AND text LIKE '%romesa: pagar%'").run(p.conv_key)
	}
	for (const m of db.prepare("SELECT account_id, id, text FROM messages WHERE intent = 'promesa'").all().filter(m => wrong(m.text))) {
		const intent = classify(m.text)
		db.prepare('UPDATE messages SET intent = ?, suggestion = ? WHERE account_id = ? AND id = ?').run(intent, intent ? suggestionFor(intent, m.text) : null, m.account_id, m.id)
	}
	db.prepare("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('promise_recheck', '1')").run()
}
setTimeout(() => {
	try { clearAutoLabels() } catch (e) { console.error('[smart] etiquetas', e.message) }
	try { recheckPromises() } catch (e) { console.error('[smart] recheck', e.message) }
	try { dropChatReminders() } catch (e) { console.error('[smart] recordatorios', e.message) }
}, 3000).unref()

// ---- La hoja de pagos dice cómo quedó una promesa: la nota del chat lo dice ----
export function promiseOutcome(key, outcome, noteText) {
	if (!smartEnabled()) return
	if (outcome === 'paid') db.prepare("UPDATE reminders SET done = 1 WHERE conv_key = ? AND done = 0 AND text LIKE '🤖%'").run(key)
	if (noteText) setBotNote(key, noteText)
}

// ---- Promesas vencidas: si pasó un día de la fecha y no dijo que pagó, se marca incumplida ----
export function checkBrokenPromises(now = Date.now()) {
	const due = db.prepare("SELECT * FROM promises WHERE status = 'pending' AND at < ?").all(now - 24 * 3600e3)
	for (const p of due) {
		db.prepare("UPDATE promises SET status = 'broken', closed_at = ? WHERE id = ?").run(now, p.id)
		const h = promiseHistory(p.conv_key)
		setBotNote(p.conv_key, `🤖 No cumplió su promesa${p.amount ? ' de ' + money(p.amount) : ''} · ${h.broken} incumplida${h.broken > 1 ? 's' : ''}, ${h.kept} cumplida${h.kept === 1 ? '' : 's'}`)
		const name = db.prepare('SELECT name FROM chats WHERE account_id = ? AND jid = ?').get(Number(p.conv_key.split(':')[0]), p.conv_key.slice(p.conv_key.indexOf(':') + 1))?.name
		try { sendPush({ title: `${INTENTS.incumplida.tag} · ${name || '+' + p.conv_key.split(':')[1].split('@')[0]}`, body: `No avisó su pago${p.amount ? ' de ' + money(p.amount) : ''}. Dale seguimiento.`, jid: p.conv_key }) } catch {}
	}
	return due.length
}
setInterval(() => { try { if (smartEnabled()) checkBrokenPromises() } catch {} }, 30 * 60e3).unref()

// ---- Aviso diario: a las 9 am (México) cuántas promesas vencen hoy y cuánto suman ----
export function promiseDigest(now = Date.now()) {
	const mx = new Date(now + TZ_OFFSET_H * 3600e3)
	if (mx.getUTCHours() < 9) return null
	const dayKey = mx.toISOString().slice(0, 10)
	if (db.prepare("SELECT value FROM app_settings WHERE key = 'promise_digest'").get()?.value === dayKey) return null
	db.prepare("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('promise_digest', ?)").run(dayKey)
	const start = Date.UTC(mx.getUTCFullYear(), mx.getUTCMonth(), mx.getUTCDate()) - TZ_OFFSET_H * 3600e3
	const today = db.prepare("SELECT COUNT(*) n, COALESCE(SUM(amount), 0) total FROM promises WHERE status = 'pending' AND at >= ? AND at < ?").get(start, start + 864e5)
	const overdue = db.prepare("SELECT COUNT(*) n FROM promises WHERE status = 'pending' AND at < ?").get(start).n
	if (!today.n && !overdue) return null
	const parts = []
	if (today.n) parts.push(`Hoy vence${today.n === 1 ? '' : 'n'} ${today.n} promesa${today.n === 1 ? '' : 's'}${today.total ? ' por $' + Math.round(today.total).toLocaleString('es-MX') : ''}`)
	if (overdue) parts.push(`${overdue} vencida${overdue === 1 ? '' : 's'} sin pago`)
	const msg = { title: '🤝 Promesas de pago', body: parts.join(' · ') }
	sendPush({ ...msg, url: '/#/campaigns' })
	return msg
}
setInterval(() => { try { if (smartEnabled()) promiseDigest() } catch {} }, 10 * 60e3).unref()

// ---- Hora local del cliente según su lada (México) ----
const LADA_TZ = [
	[/^(664|665|686|646|661|616|658)/, 'America/Tijuana'], // Baja California
	[/^(612|613|615|624)/, 'America/Mazatlan'], // Baja California Sur
	[/^(662|644|631|642|653|622|623|632|633|634|637|638|641|643|645|647)/, 'America/Hermosillo'], // Sonora
	[/^(667|668|669|672|673|687|694|696|697|698)/, 'America/Mazatlan'], // Sinaloa
	[/^(311|319|323|324|325|327|389)/, 'America/Mazatlan'], // Nayarit
	[/^656/, 'America/Ciudad_Juarez'], // Ciudad Juárez
	[/^(998|984|983|987)/, 'America/Cancun'] // Quintana Roo
]
export function zoneFor(phone) {
	const digits = String(phone || '').replace(/\D/g, '')
	if (!digits.startsWith('52')) return null
	const national = digits.replace(/^521?/, '').slice(-10)
	for (const [re, zone] of LADA_TZ) if (re.test(national)) return zone
	return 'America/Mexico_City'
}
// Un formato por zona (crearlo es lo lento; se usa en cada contacto revisado de los envíos)
const hourFmts = new Map()
function hourFmt(zone) {
	let f = hourFmts.get(zone)
	if (!f) {
		try { f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', hourCycle: 'h23' }) }
		catch { f = hourFmt('America/Mexico_City') }
		hourFmts.set(zone, f)
	}
	return f
}
export function localHour(phone, now = Date.now()) {
	return Number(hourFmt(zoneFor(phone) || 'America/Mexico_City').format(new Date(now))) % 24
}
/** ¿Es buena hora para escribirle a este cliente? Su hora local dentro del horario del envío y del horario legal (7 a 22 h) */
export function goodLocalTime(phone, startHour, endHour, now = Date.now()) {
	const h = localHour(phone, now)
	if (h < 7 || h >= 22) return false
	if (startHour <= endHour) return h >= startHour && h < endHour
	return true
}

