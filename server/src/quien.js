import { db } from './db.js'
import { PILA, PILA2, APELLIDOS } from './corrector.js'

// ---- ¿De quién es este celular? ----
// Antes de mandar un recordatorio se compara el nombre de la hoja con lo que la app ya sabe de ese celular: las listas de
// tus envíos, tu Excel de clientes, a quién saludas en ese chat y si de ahí contestaron que es número equivocado.
// Así un celular mal copiado en la hoja no le llega a otra persona.

const plano = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const CORTAS = {
	gpe: 'guadalupe', ma: 'maria', mta: 'marta', fco: 'francisco', fca: 'francisca', jse: 'jose', alej: 'alejandro',
	hdz: 'hernandez', hdez: 'hernandez', rdz: 'rodriguez', rguez: 'rodriguez', glz: 'gonzalez', gzz: 'gonzalez', glez: 'gonzalez', mtz: 'martinez', mtnz: 'martinez',
	lpz: 'lopez', prz: 'perez', rmz: 'ramirez', jmz: 'jimenez', gtz: 'gutierrez', gtrz: 'gutierrez', fdz: 'fernandez', dmz: 'dominguez', dguez: 'dominguez', vzz: 'vazquez', vzqz: 'vazquez', schz: 'sanchez',
	lupita: 'guadalupe', lupe: 'guadalupe', tono: 'antonio', tony: 'antonio', pepe: 'jose', paco: 'francisco', pancho: 'francisco', chuy: 'jesus', nacho: 'ignacio', memo: 'guillermo', lalo: 'eduardo', quique: 'enrique', kike: 'enrique',
	paty: 'patricia', lety: 'leticia', gaby: 'gabriela', vero: 'veronica', ceci: 'cecilia', mary: 'maria', tere: 'teresa', nando: 'fernando', rafa: 'rafael', licha: 'alicia', malena: 'magdalena', yola: 'yolanda', lola: 'dolores', chayo: 'rosario', charly: 'carlos', poncho: 'alfonso'
}
const RELLENO = new Set('de del la las los el e y sr sra srta senor senora senorita lic ing dr dra don dona vda viuda cliente titular'.split(' '))
const sinNota = v => String(v ?? '').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim() // «Juan Pérez (titular)»
/** Las palabras de un nombre, sin acentos, títulos ni «de la» y con las abreviaturas completas (Hdz, Gpe, Ma.) */
export const palabras = nombre => plano(sinNota(nombre)).split(/[^a-z]+/).filter(w => w.length > 1 && !RELLENO.has(w)).map(w => CORTAS[w] || w)

// Nombres de pila y apellidos: los del corrector y otros comunes en México. Los que pueden ser las dos cosas (Cruz, Santos, Reyes…) no deciden
const NOMBRES = new Set([...PILA, ...`abril adan aide aleida alejandrina alex alfonsina alonso alvaro amado ambrosio anabel anastacio anastasia angela anita antonia antonieta arcelia armida arminda arsenio asuncion augusto azalia baltazar barbara bartolo belen benita
	benito benjamin bernabe bernarda bernardina bibiana blas bonifacio brandon brigida carina carmela casandra casimiro celestino celina chantal christian cindy cipriano cirilo citlali citlalli clarisa claudio clementina concha
	conrado constantino cornelio crescencio crispin cristian cristobal cuauhtemoc cynthia damaris danna dante dayana debora demetrio denisse deyanira domitila donaciano donato dora doris dulce edelmira eduarda edwin efigenia efrain
	eladio elia eliana elias eliazar eligio elisa elisabeth eloy elpidio emerenciana emigdio encarnacion enedina engracia epigmenio erandi esau estanislao estephanie eufemia eulogio eunice eustaquio everardo ezequiela fabian fabiana
	fabio feliciano felicitas felipa felisa felix ferminia fidela fidencio flora florentina fortunato francelia gabino gaspar gema genoveva geovanni geraldine german gerson gildardo gladys glenda graciano gregoria gumaro haydee
	hermenegildo hermila herminio hernan hipolito honorio hortensia iliana indalecio ines ingrid isabella isai israel itzayana ivette ivonne iza jade jair jairo janeth jennifer jessenia jimena jimmy joana joaquin joaquina joel johana
	johanna johnny jonatan jordan jorgina jovita julian juventino karely karim karime keila kenia kenneth kimberly lauro leandro leocadio leslie lilian lisandro lizeth lizette lluvia loreto lucero luciana ludivina lydia mabel macaria
	magali magaly malinda manolo marcelina marcia mariela marilu marlen marlon matias maura maximiliano maximina mayela melania melchor melina merced miguelina milagros miroslava modesta montserrat myriam nahomi nayeli nayely neftali
	nelida nelly nelson nemesio nestor nicasio nicolas nicole nidia noelia nohemi nohemy nubia obed octaviano odette olegario olimpia oralia orlanda otilia ovidio palmira pastor paulino penelope perfecto petronila placida porfiria
	primitivo prisciliano procopio prudencio quirino renata renato reynaldo ricarda rigoberto rita rogaciano rogelia romana romelia romina rosalina rosana rosaria rubi ruby rufina rutilio sabas sabina sagrario salma salome salvadora
	sara sarahi sarai saray secundino selena serafina severo sheila sherlyn sigifredo silverio silvina simon sixto sotero tamara teodora teodulo teofila teresita tereso timoteo tomasa toribio tranquilino ursula valente valentin
	valerio vanesa venancio vicenta viridiana vladimir wenceslao wilber william yahaira yahir yair yajaira yareli yaritza yenifer yoselin yuri yuridia yvonne zacarias zenon zoe zulema america yeni
	brian bryan brayan brayam braian kevin kevyn kevin axel alan allan ian erik eric erick ernesto ezequiel ulises uriel dilan dylan derek emilio emiliano santino thiago matteo mateo leonel lionel jesica jessica yesica yesenia jazmine estefania estefany stephany fanny ariana ariadna aranza aranzazu ximena itzel regina renatta valeria vianey vianney viviana yareth yadira yamileth zaira zaida`.split(/\s+/)])
const APES = new Set([...APELLIDOS.keys(), ...`abarca aburto aceves aguayo aguilera alarcon alba alcala alcantara alcaraz aldana alfaro almaguer almanza altamirano amador amaya anaya angeles angulo aparicio aranda araujo arce arciniega arredondo arreola arriaga arroyo arteaga
	arzate avalos avendano avilez ayon baca badillo baez balderas banuelos barajas barba barbosa barragan barraza barrientos barrios basurto becerra becerril bello berumen blanco bonilla borja botello bravo briones briseno brito bueno
	burgos bustamante bustos caballero cabello cadena calvillo camarena camarillo campa campuzano canales cano cantu caraveo carbajal cardona cardoso carranza carrasco carreno carreon carrera casas casillas castellanos castorena
	cazares ceballos cedillo ceja centeno cerda cerna chacon chavarria chavira cisneros colin colunga conde cordero cordova corona coronado coronel corral corrales correa cortez cota covarrubias cuellar cuenca davalos davila deleon
	delgadillo duarte duenas echeverria elizalde elizondo enriquez escalante escalona escamilla escobedo escudero esparza espino esquivias estrella fajardo farias ferrer fierro flore franco frias gaitan galaviz galicia gallardo galvez
	gamboa gamez gaona garay garduno garibay garrido gastelum gaytan gil giron godinez godoy gongora gracia granado granados grande grijalva guerra guevara guillen guitron haro heredia hermosillo hidalgo hinojosa holguin hurtado
	ibanez iniguez islas jaimes jaramillo jasso jauregui labastida landa landeros leal ledesma leyva licea limon linares lira lizarraga llamas llanas loera lomeli longoria loya lozada lucio luevano lugo lujan macedo machado madera
	madrid madrigal magana manriquez manzano marcial mares mariscal marroquin mata matus maya mayorga medrano melendez melgar melo mena menchaca mercado merino mireles moctezuma mojica monarrez mondragon monreal monroy montalvo
	montano montenegro montero montes montiel moran moreira morones mota moya moyron munguia muniz munoz murguia murillo najera naranjo narvaez natera navarrete negrete nevarez nieto nieves noriega noyola obregon ocampo ojeda olachea
	olague oliva olivares olivas olivo olmos ontiveros oropeza orta osuna oviedo pantoja paredes parra pastrana patino paz pedraza pedroza pelayo perales peralta perea pereyra pina pinedo pinon pizano placencia plascencia plata
	polanco polo porras portillo posada posadas prado preciado prieto puente puga pulido quezada quijano quintana quintanilla quintero quiroga quiroz rascon razo rea rebolledo recendiz regalado rendon renteria resendiz reynoso rico
	rincon rivas rivero robledo roblero rodarte roldan roman romo roque rosado rubalcaba rueda ruelas ruvalcaba saenz sainz salcedo salcido saldana saldivar salgado salmeron samaniego sancen santamaria santana santillan santoyo
	saucedo segovia segura sepulveda serna servin sierra sifuentes siller simental solano solorio solorzano soria soriano sotelo tafoya talavera tamayo tejeda tellez tello teran terrazas tinoco tirado toledano toledo tolentino topete
	torre toscano tovar treto trevino trinidad ugalde ulloa urbina uribe urrutia vaca valadez valdes valdivia valdovinos valle vallejo valles vara varela vela velarde velazco velez venegas venzor vera verdugo vergara victoria vidal
	villa villagomez villalobos villalpando villarreal villasenor virgen vizcarra yanez yepez zaldivar zambrano zapata zaragoza zarate zepeda zermeno`.split(/\s+/)])
const PALABRA = new Set([...PILA2].map(plano)) // Rosa, Luz, Domingo…: son nombres, pero solos en una frase pueden ser otra cosa
const pilaTodos = new Set([...NOMBRES, ...PALABRA])
const esPila = w => pilaTodos.has(w) && !APES.has(w)
const esApellido = w => !pilaTodos.has(w) // o una palabra que no se conoce
const conocida = w => pilaTodos.has(w) || APES.has(w)
// «María Guadalupe» y «Guadalupe» son la misma, pero «María» no es «Mario» ni «José» es «Martha»
const MUJER = new Set('carmen isabel maribel marisol beatriz raquel esther ester ruth miriam araceli aracely judith edith lourdes mercedes dolores rocio socorro consuelo xochitl nancy karen elizabeth elisabeth lizbeth lizeth leonor belen abigail evelyn marlene marlen irene soledad concepcion asuncion encarnacion luz flor pilar paz itzel arely yazmin jazmin monserrat montserrat jennifer janet janeth yaneth yanet jaqueline jacqueline'.split(' '))
const LOSDOS = new Set('guadalupe jesus rosario refugio trinidad ines angeles cruz santos amparo loreto maria jose'.split(' '))
const deMujer = w => /a$/.test(w) || MUJER.has(w) || LOSDOS.has(w)
const deHombre = w => !/a$/.test(w) && !MUJER.has(w) || LOSDOS.has(w)
// Como suena: Hernández/Ernandes, Vázquez/Basques, Ximénez/Jiménez
const suena = w => w.replace(/ch/g, '#').replace(/h/g, '').replace(/v/g, 'b').replace(/z/g, 's').replace(/c(?=[ei])/g, 's').replace(/qu(?=[ei])|[ck]/g, 'c').replace(/x|g(?=[ei])/g, 'j').replace(/ll|y/g, 'i').replace(/ph/g, 'f').replace(/n(?=[bp])/g, 'm').replace(/m$/, 'n').replace(/(.)\1+/g, '$1')
function aUnaLetra(a, b) {
	if (Math.abs(a.length - b.length) > 1) return false
	let i = 0
	while (i < a.length && a[i] === b[i]) i++
	return a.length === b.length ? a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2)) : a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1)
}
// Una falta de dedo se perdona, pero Mario y María, o Rojas y Rosas, son distintos
const igual = (a, b) => a === b || suena(a) === suena(b) || (a.length > 4 && b.length > 4 && !(conocida(a) && conocida(b)) && aUnaLetra(a, b))
const esta = (w, lista) => lista.some(x => igual(w, x))
const todas = (lista, en) => lista.every(w => esta(w, en))

// ¿Alguno de estos nombres de pila está en el otro nombre? María o José solos no dicen mucho: van con el segundo nombre
function cabe(pila, otro) {
	const clave = l => l.filter(w => w !== 'maria' && w !== 'jose'), suyos = otro.filter(esPila)
	if (clave(pila).some(w => esta(w, otro))) return true
	if (clave(pila).length && clave(suyos).length) return false
	const [solo, con] = clave(pila).length ? [suyos, clave(pila)] : [pila, clave(suyos)]
	return con.length ? (solo.includes('maria') && con.some(deMujer)) || (solo.includes('jose') && con.some(deHombre)) : solo.some(w => otro.includes(w))
}
/**
 * ¿Los dos nombres pueden ser de la misma persona? (en cualquier orden, con o sin segundo nombre o apellido)
 * notas = uno es como se guardó el contacto y puede traer algo más: «Juan Pérez Coppel», «Martha esposa Juan Pérez»
 */
export function mismaPersona(uno, otro, notas = false) {
	const a = palabras(uno), b = palabras(otro)
	if (!a.length || !b.length) return true // sin nombre no hay qué comparar
	let apA = a.filter(esApellido), apB = b.filter(esApellido)
	if (notas && apA.some(w => esta(w, apB))) { apA = apA.filter(w => APES.has(w) || esta(w, b)); apB = apB.filter(w => APES.has(w) || esta(w, a)) }
	if (apA.length && apB.length) {
		const [pocos, muchos] = apA.length <= apB.length ? [apA, b] : [apB, a]
		if (!todas(pocos, muchos) && !(apA.length === apB.length && todas(apB, a))) return false
	}
	const nA = a.filter(esPila), nB = b.filter(esPila)
	if (nA.length && nB.length && !cabe(nA, b) && !cabe(nB, a)) return false
	// Con una sola palabra, o «Juan Carlos» y «Pérez López», no hay cómo saber que son distintos. Dos nombres completos comparten al menos dos palabras
	if (a.length < 2 || b.length < 2) return true
	return a.filter(w => esta(w, b)).length > (a.length > 2 && b.length > 2 ? 1 : 0) || (a.length + b.length < 5 && ((a.every(esPila) && b.every(esApellido)) || (b.every(esPila) && a.every(esApellido))))
}

const LUGAR = /^(san|santa|santo|ciudad|cd|villa|puerto|colonia|col|calle|av|avenida|estado|edo|municipio|nuevo|nueva|baja|banco)\b/
/** ¿Este dato parece el nombre de una persona? */
export function esNombre(v) {
	const s = sinNota(v)
	if (!s || s.length > 70 || /[^\p{L}\s.,'’´`-]/u.test(s) || LUGAR.test(plano(s))) return false
	const w = palabras(s)
	return w.length === 1 ? esPila(w[0]) && !PALABRA.has(w[0]) : w.length < 9 && w.some(conocida)
}

const lista = v => { try { const x = JSON.parse(v); return Array.isArray(x) ? x : [] } catch { return [] } }
// En cada envío, cuál dato de la lista es el nombre (-1 = no trae). La lista de un envío no cambia: se revisa una vez
const columnas = new Map()
function columnaNombre(id) {
	if (columnas.has(id)) return columnas.get(id)
	const filas = db.prepare('SELECT params FROM campaign_items WHERE campaign_id = ? GROUP BY phone ORDER BY MIN(id) LIMIT 150').all(id).map(r => lista(r.params))
	let mejor = -1, cuantos = 0
	for (let i = 0; i < Math.min(12, Math.max(0, ...filas.map(f => f.length))); i++) {
		const vals = filas.map(f => String(f[i] ?? '').trim()).filter(Boolean)
		const son = vals.filter(esNombre).length
		// La mayoría parecen nombres y casi no se repiten (una ciudad o un banco sí)
		if (son > cuantos && son >= filas.length / 2 && (vals.length < 8 || new Set(vals.map(plano)).size >= vals.length * 0.35)) { cuantos = son; mejor = i }
	}
	if (filas.length) columnas.set(id, mejor)
	return mejor
}

const diez = p => String(p || '').replace(/\D/g, '').slice(-10)
const pns = tel => [`521${tel}@s.whatsapp.net`, `52${tel}@s.whatsapp.net`]
const jidsDe = tel => [...pns(tel), ...db.prepare('SELECT lid FROM lid_map WHERE pn IN (?, ?)').all(...pns(tel)).map(r => r.lid)]

/** A quién le pertenece ese celular según las listas de tus envíos y tu Excel de clientes: [{ name, from }] */
function enTusListas(tel) {
	const out = []
	const pon = (name, from) => { name = sinNota(name); if (esNombre(name) && !out.some(x => x.name === name)) out.push({ name, from }) }
	try { pon(db.prepare('SELECT name FROM client_data WHERE phone = ?').get('52' + tel)?.name, 'excel') } catch {}
	for (const r of db.prepare('SELECT DISTINCT campaign_id, params FROM campaign_items WHERE phone IN (?, ?) ORDER BY campaign_id DESC LIMIT 60').all('52' + tel, '521' + tel)) {
		const col = columnaNombre(r.campaign_id)
		if (col >= 0) pon(lista(r.params)[col], 'lista')
	}
	return out
}

// «Hola, Juan Pérez», «Buenas tardes, Sra. María»: a quién saludas (sin contar «soy Sofía» ni «Lic. Sofía»)
const SALUDO = /(?<!\p{L})(?:hola|buen(?:os|as|a)?(?:\s+(?:d[ií]as?|tardes?|noches?))?|estimad[oa]|apreciable)[\s,.:!¡]+(?:buen(?:os|as|a)?\s+(?:d[ií]as?|tardes?|noches?)[\s,.:!¡]+)?(?:(?:sr|sra|srta|se[ñn]or|se[ñn]ora|se[ñn]orita|don|do[ñn]a|joven|c)\.?\s+)*(\p{L}+(?:[ \t]+\p{L}+){0,6})/giu
export function saludado(text) {
	const out = []
	for (const m of String(text || '').slice(0, 600).normalize('NFC').matchAll(SALUDO)) {
		const w = m[1].split(/\s+/), quien = []
		for (const x of w) { const p = plano(x); if (conocida(CORTAS[p] || p) || (quien.length && /^(de|del|la|los|las)$/.test(p))) quien.push(x); else break }
		const p = palabras(quien.join(' '))
		// «Rosa», «Luz» o «Domingo» solos pueden ser otra cosa: cuentan si les sigue otro nombre
		if (p.length && pilaTodos.has(p[0]) && (p.length > 1 || (esPila(p[0]) && !PALABRA.has(p[0])))) out.push(quien.join(' '))
	}
	return out
}
const cuentas = () => new Set(db.prepare('SELECT name FROM accounts').all().flatMap(a => palabras(a.name)))
function aQuienSaludas(jids) {
	const ph = jids.map(() => '?').join(', '), mios = cuentas()
	// Los recordatorios de la hoja no cuentan: llevan el nombre que se está revisando
	const hoja = new Set(db.prepare(`SELECT text FROM reminders WHERE source = 'sheet' AND done = 1 AND substr(conv_key, instr(conv_key, ':') + 1) IN (${ph})`).all(...jids).map(r => r.text))
	const out = new Set()
	for (const m of db.prepare(`SELECT text FROM messages WHERE jid IN (${ph}) AND from_me = 1 AND deleted = 0 AND text IS NOT NULL ORDER BY ts DESC LIMIT 80`).all(...jids)) {
		if (!hoja.has(m.text)) for (const n of saludado(m.text)) if (!palabras(n).every(w => mios.has(w))) out.add(n)
	}
	return [...out]
}

/** El otro celular que tiene esa persona en tus listas (para sugerir el correcto), si solo hay uno */
export function suCelular(name, tel) {
	const w = [...new Set(palabras(name))].filter(x => x.length > 3).sort((a, b) => b.length - a.length).slice(0, 2)
	if (w.length < 2) return null
	const like = w.map(x => `%${x.replace(/[aeioun]/g, '_')}%`) // con o sin acentos
	const out = new Set()
	for (const r of db.prepare('SELECT DISTINCT campaign_id, phone, params FROM campaign_items WHERE params LIKE ? AND params LIKE ? LIMIT 400').all(...like)) {
		const col = columnaNombre(r.campaign_id), n = col >= 0 && lista(r.params)[col]
		if (n && palabras(n).length > 1 && mismaPersona(n, name)) out.add(diez(r.phone))
	}
	try { for (const r of db.prepare('SELECT phone, name FROM client_data WHERE name LIKE ? AND name LIKE ? LIMIT 100').all(...like)) if (palabras(r.name).length > 1 && mismaPersona(r.name, name)) out.add(diez(r.phone)) } catch {}
	out.delete(tel)
	return out.size === 1 ? [...out][0] : null
}

// «No es mi deuda» lo dice también el cliente; aquí solo cuenta que ese celular sea de otra persona
const NIEGA = /deuda|cuenta|credito|prestamo|saque|debo/
const AJENO = /equivoc|\bno soy\b|no conozco|no l[aoe]s? conozco|no se quien|no vive|no es (el|su|mi) (numero|celular|telefono)/
/** Lo último que contestaron desde ese celular fue que es número equivocado (o tú le pusiste esa etiqueta) */
function equivocado(jids, desde) {
	const ph = jids.map(() => '?').join(', ')
	const m = db.prepare(`SELECT ts, text, intent FROM messages WHERE jid IN (${ph}) AND from_me = 0 AND deleted = 0 AND intent IN ('equivocado', 'promesa', 'pagado', 'datos_pago', 'negociar', 'saldo', 'sin_dinero') ORDER BY ts DESC LIMIT 1`).get(...jids)
	const t = plano(m?.text)
	if (m?.intent === 'equivocado' && m.ts > desde && (AJENO.test(t) || !NIEGA.test(t))) return { code: 'equivocado', text: String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 90) }
	if (desde) return null
	const l = db.prepare(`SELECT l.name FROM conversation_labels c JOIN labels l ON l.id = c.label_id WHERE substr(c.jid, instr(c.jid, ':') + 1) IN (${ph}) AND l.name LIKE '%quivocad%' LIMIT 1`).get(...jids)
	return l ? { code: 'equivocado', label: l.name } : null
}

// Cuando confirmas «sí es su celular» se queda guardado y no se vuelve a preguntar
db.exec('CREATE TABLE IF NOT EXISTS phone_ok (phone TEXT NOT NULL, name TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (phone, name))')
export const confirmaCelular = (tel, name) => db.prepare('INSERT OR REPLACE INTO phone_ok (phone, name, at) VALUES (?, ?, ?)').run(tel, String(name || ''), Date.now())

/**
 * ¿Hay duda de que ese celular (10 dígitos) sea de esa persona? null = no.
 * otros = las demás personas que en tu hoja tienen ese mismo celular: [{ name, row }]
 */
export function dudaDe(tel, name, otros = []) {
	const jids = jidsDe(tel)
	const visto = Math.max(0, ...db.prepare('SELECT name, at FROM phone_ok WHERE phone = ?').all(tel).filter(r => mismaPersona(r.name, name)).map(r => r.at))
	const no = equivocado(jids, visto)
	if (no) return no
	if (visto || !palabras(name).length) return null
	const listas = enTusListas(tel)
	if (listas.some(x => mismaPersona(x.name, name))) return null
	const ph = jids.map(() => '?').join(', ')
	const rivales = [...listas, ...otros].map(x => x.name).filter(n => !mismaPersona(n, name))
	// Con qué nombre lo guardaste, su nombre de WhatsApp y a quién saludas en ese chat (un «Juan» solo no decide entre dos Juanes)
	const contactos = db.prepare(`SELECT name, notify, saved FROM contacts WHERE jid IN (${ph})`).all(...jids)
	const guardado = contactos.filter(c => c.saved).map(c => c.name).filter(esNombre), saludos = aQuienSaludas(jids)
	const perfil = contactos.flatMap(c => [c.notify, c.saved ? null : c.name]).filter(esNombre)
	if ([...guardado, ...perfil, ...saludos].some(n => mismaPersona(n, name, true) && !rivales.some(r => mismaPersona(n, r, true)))) return null
	// Su nombre de WhatsApp puede ser cualquiera (el de su esposa, un apodo): a favor sirve, en contra no
	const saludo = saludos.some(n => mismaPersona(n, name)) ? null : saludos.find(n => !perfil.some(x => mismaPersona(x, n, true)))
	const otro = otros.find(o => !mismaPersona(o.name, name))
	const d = listas.length ? { code: listas[0].from, who: listas[0].name }
		: guardado.length && !guardado.some(n => mismaPersona(n, name, true)) ? { code: 'contacto', who: guardado[0] }
		: saludo ? { code: 'saludo', who: saludo }
		: otro ? { code: 'hoja', who: otro.name, row: otro.row || null } : null
	if (!d) return null
	const right = suCelular(name, tel)
	return right ? { ...d, right } : d
}

/** Los recordatorios de la hoja que están detenidos porque ese celular parece de otra persona (sus ids) */
export function detenidos() {
	try { return new Set(db.prepare('SELECT j.value FROM sheet_promises p, json_each(p.slots) j WHERE p.duda IS NOT NULL').pluck().all()) } catch { return new Set() }
}

/** En un mensaje programado a mano: ¿saluda a alguien que no es el de ese chat? Devuelve { dice, es } */
export function saludaAOtro(text, tel, name = '') {
	const n = saludado(text)[0]
	if (!n || !tel) return null
	const jids = jidsDe(tel), ph = jids.map(() => '?').join(', ')
	const suyo = [...enTusListas(tel).map(x => x.name), name,
		...db.prepare('SELECT name FROM sheet_promises WHERE phone = ? AND in_sheet = 1').all(tel).map(r => r.name),
		...db.prepare(`SELECT name, notify FROM contacts WHERE jid IN (${ph})`).all(...jids).flatMap(c => [c.name, c.notify])].filter(esNombre)
	return suyo.length && !suyo.some(x => mismaPersona(x, n, true)) ? { dice: n, es: suyo[0] } : null
}
