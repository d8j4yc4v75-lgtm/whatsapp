import { norm } from './entender.js'
import { existe, formas, plano } from './palabras.js'
import { hablaDeTu, tratoEn } from './trato.js'

// Antes de enseñarte lo que escribió la IA se compara con tu mensaje: que no cambie montos, días ni horas, que no quite un «no»,
// que una pregunta siga siendo pregunta y que no meta temas que no mencionaste (descuentos, jurídico, visitas…).

const NUMERO = {
	dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15,
	dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21, veintidos: 22, veintitres: 23, veinticuatro: 24,
	veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90,
	cien: 100, ciento: 100, doscientos: 200, trescientos: 300, cuatrocientos: 400, quinientos: 500, seiscientos: 600, setecientos: 700, ochocientos: 800, novecientos: 900
}
/** Las cifras de un texto, escritas como sea: «2 mil», «$2,000» y «dos mil» son lo mismo */
export function numeros(text) {
	const out = []
	const t = plano(String(text || '')).replace(/\bmil (?=gracias|disculpas|perdon|veces)/g, ' ').replace(/\b(\d+)(?:er|ro|ra|do|da|to|ta|vo|va|mo|ma)\b|\d+\s?[ºª°]/g, ' ')
		.replace(/(\d)[,'](?=\d{3}(?!\d))/g, '$1').replace(/(?<![\d.])(\d{1,3})\.(?=\d{3}(?![\d.]))/g, '$1').replace(/(\d)\.0+\b/g, '$1')
	let total = null, part = null, digit = false, and = false
	const flush = () => { if (total !== null || part !== null) out.push((total || 0) + (part || 0)); total = part = null; digit = and = false }
	const fits = v => part === null || (!digit && ((v < 100 && part % 100 === 0) || (v < 10 && and && part % 10 === 0 && part % 100 >= 30)))
	for (const w of t.match(/\d+(?:\.\d+)?|[a-z]+/g) || []) {
		if (/^\d/.test(w)) {
			if (total !== null && part === null && /^\d{3}$/.test(w)) { part = Number(w); flush(); continue } // «2 mil 500»
			flush(); part = Number(w); digit = true
		} else if (w === 'mil' || (w === 'k' && digit)) {
			if (total !== null) flush()
			total = (part ?? 1) * 1000; part = null; digit = and = false
		} else if (Object.hasOwn(NUMERO, w)) {
			if (!fits(NUMERO[w])) flush()
			part = (part || 0) + NUMERO[w]; and = false
		} else if (w === 'y' && part !== null && !digit) and = true
		else if (/^una?o?$/.test(w) && and && part % 100 >= 30 && part % 10 === 0) { part += 1; and = false }
		else flush()
	}
	flush()
	return out
}

const DIAS = 'lunes|martes|miercoles|jueves|viernes|sabado|domingo', MESES = 'enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre'
/** Los momentos que menciona: días de la semana, meses, ayer, hoy, mañana, quincena… */
function momentos(n) {
	const s = new Set()
	for (const m of n.matchAll(new RegExp(`\\b(${DIAS}|${MESES}|ayer|antier|anteayer|quincenas?|quincenal(?:es|mente)?|semanas?|semanal(?:es|mente)?|mes|meses|mensual(?:es|mente|idad|idades)?|anos?|horas?|minutos?|navidad)\\b`, 'g')))
		s.add(m[1].replace(/^(ante|an)(ayer|tier)$/, 'antier').replace(/^(quincena|semana|ano|hora|minuto)s$/, '$1').replace(/^quincenal.*/, 'quincena').replace(/^semanal.*/, 'semana').replace(/^(mensual.*|meses)$/, 'mes'))
	if (/\b(hoy|ahorita|ahora|en este momento|al rato|mas tarde|en un momento|enseguida|esta (tarde|noche|manana))\b/.test(n)) s.add('hoy')
	if (/(?<!\b(la|esta|en la|por la|de la|cada|una|toda la) )\bmanana\b/.test(n)) s.add(/pasado manana/.test(n) ? 'pasado mañana' : 'mañana')
	if (/\b(la|esta|por la|en la|de la) manana\b/.test(n)) s.add('en la mañana')
	if (/\b(tardes?)\b/.test(n.replace(/mas tarde|buenas tardes|llegar tarde/g, ''))) s.add('en la tarde')
	if (/\bnoche\b/.test(n.replace(/buenas noches/g, ''))) s.add('en la noche')
	return s
}
// Temas delicados: si no los mencionaste, la IA no los puede agregar; si los mencionaste, no los puede quitar
const TEMAS = {
	'lo jurídico': /\b(juridic\w*|legal\w*|demand\w*|abogad\w*|(?<!sin )embarg\w*|ministerio|denunci\w*|judicial\w*|juicio|juzgado)\b/,
	'el buró': /\bburo\b/,
	'un descuento': /\b(descuent\w*|promocion\w*|rebaj\w*|quita|condon\w*|bonific\w*)\b/,
	'los intereses': /\b(interes(es)?|recargos?|moratori\w*|comision\w*|penaliza\w*|multas?)\b/,
	'una visita': /\b(visit\w*|(?<!en (?:su|ese) )domicilio|ir a buscar\w*|acudir a su|a su casa|en su casa)\b/,
	'la familia': /\b(espos\w*|hij[oa]s?|mama|papa|madre|padre|herman\w*|familiar\w*|familia|vecin\w*|aval\w*|cunad\w*|suegr\w*)\b/,
	'la identificación': /\b(ine|identificacion|credencial|curp)\b/,
	'el trabajo': /\b(trabaj(?!ando)\w*|empleo|empresa|patron)\b/,
	'la salud': /\b(enferm\w*|hospital\w*|operacion|accident\w*|salud)\b/,
	'el efectivo': /\befectivo\b/, 'el convenio': /\bconvenio\w*\b/, 'la oficina': /\b(oficina|sucursal|despacho)\b/, 'el comprobante': /\b(comprobante|ticket|(?<=\b(?:el|su|un|tu|mi|con) )recibo|voucher|captura)\b/,
	'la policía': /\b(policia|carcel|delito|fraude|estafa)\b/
}
const SUAVES = new Set(['la familia', 'el trabajo', 'la salud', 'el comprobante', 'la oficina', 'el convenio', 'una visita'])
const NIEGA = /\b(no|ni|nunca|jamas|tampoco|sin|nada|nadie|ningun[oa]?|imposible|evit\w+|falta\w*|pendientes?|ya no)\b/

// ---- Que no invente ----
const VACIAS = new Set('que por para con una uno los las del como mas pero este esta esto ese esa eso usted favor sera seria puede podria poder quiere tiene haber hay son era fue ser estar esta estan muy tan sus mis nos les hoy ayer dia'.split(' '))
// Palabras que dicen lo mismo: si una de estas está en tu mensaje, la IA puede usar las demás de su renglón
const GRUPOS = [
	/^(pag\w*|abon\w*|deposit\w*|transfer\w*|cubr\w*|cubiert\w*|liquid\w*|cuotas?|parcialidad\w*|mensualidad\w*|exhibicion|aport\w*|montos?|cantidad\w*|dinero|pesos?|feria|lana|efectivo|saldos?|saldar|adeud\w*|deb[eoia]\w*|deud\w*|cuentas?|compromisos?|credit\w*|atras\w*|venc\w*|corriente|cobr\w*|pendiente\w*|reun\w*|junt\w*|complet\w*|resto|diferencia|total\w*|regulariz\w*|dar|doy|deme|dando|cumpl\w*|falt(a|an|o|aron|e|en|aba))$/,
	/^(mand\w*|envi\w*|compart\w*|pas(o|e|a|as|ar|eme|ame|arle|arme|es)|reenv\w*|proporcion\w*|adjunt\w*|entreg\w*|dar\w*|deme|dame|doy)$/,
	/^(habl\w*|marc\w*|llam\w*|comuni\w*|contact\w*|respond\w*|respuesta\w*|contest\w*|mensaj\w*|escrib\w*|platic\w*|convers\w*|dig\w*|dic\w*|dij\w*|coment\w*|avis\w*|inform\w*|indic\w*|mencion\w*|notific\w*|visto|ley\w*|leer|telefono|localiz\w*|encuentr\w*|encontr\w*|busc\w*|conoc\w*|insist\w*|record\w*|recuerd\w*|cont(ar|arme|esto)|verlo|verla|confirm\w*|recado|silencio)$/,
	/^(hoy|manana|lunes|martes|miercoles|jueves|viernes|sabado|domingo|esper\w*|tiempo|plazos?|prorroga|dias?|fechas?|anticip\w*|antes|organi\w*|program\w*|horarios?|horas?|cuando|pronto|rapido|urg\w*|ahorita|momento|tard\w*|temprano|previ\w*|brev\w*|rato|extend\w*|limite|proxim\w*|siguiente\w*)$/,
	/^(conven\w*|acuerd\w*|acord\w*|qued\w*|arregl\w*|negoci\w*|plan(es)?|propuest\w*|propon\w*|trato|ofrec\w*|ofrez\w*|opcion\w*|alternativa\w*|soluci\w*|resolv\w*|resuel\w*|establec\w*|contempla\w*|compromet\w*|promet\w*)$/,
	/^(chec\w*|cheq\w*|revis\w*|verific\w*|valid\w*|consult\w*|ver|veo|vea|viste|vio|vemos|aparec\w*|aparez\w*|reflej\w*|registr\w*|sistema|cay\w*|cae\w*|caig\w*|caido|lleg\w*|recib\w*|entr(o|a|ar|e)|muestr\w*|sal(e|io|ir)|aplic\w*|acredit\w*|anot\w*|quedo|confirm\w*|pregunt\w*)$/,
	/^(cobr\w*|sueldo|quincen\w*|salario|nomina|pagan|deposit(an|en)|ingres\w*|trabaj\w*|labor\w*|chamba)$/,
	/^(sub\w*|aument\w*|increment\w*|gener\w*|crec\w*|crez\w*|acumul\w*|mayor\w*|mas|reduc\w*|reduj\w*|baj\w*|menor\w*|menos|descuent\w*|quit\w*|elimin\w*|condon\w*|chiquit\w*|pequen\w*|ajust\w*|cambi\w*|modific\w*|mover\w*|mueve\w*)$/,
	/^(termin\w*|conclu\w*|finaliz\w*|acab\w*|cierr\w*|cerr\w*|liquid\w*|liber\w*|ultim\w*|definitiv\w*)$/,
	/^(ir|iba|van?|voy|vamos|vaya\w*|veng\w*|ven(ir|ga|go|imos)?|vien\w*|vino|vendr\w*|acud\w*|visit\w*|domicilio|casa|direccion|cita|present\w*|llegar|recog\w*|pas(ar|o|e|a|aria|ara|amos)|sal(go|ir|e))$/,
	/^(parec\w*|conven\w*|convien\w*|mejor\w*|gust\w*|prefi\w*|prefer\w*|acomod\w*|comod\w*|result\w*|quier\w*|dese\w*|adecuad\w*|sirv\w*|interes\w*|ventaj\w*|benefici\w*|aprovech\w*|agarr\w*)$/,
	/^(sig\w*|segui\w*|continu\w*|todavia|aun|manten\w*|mantien\w*|siempre|mism\w*|iguald?\w*|otra|vez|veces|ocasion\w*|nuev\w*|anterior\w*|pasad\w*|reiter\w*|repit\w*|vuelv\w*|volv\w*)$/,
	/^(divid\w*|part(e|es|ir|irlo|imos)|mitad\w*|pagos|cada|dos|ambos|difer\w*)$/,
	/^(expli\w*|inform\w*|detall\w*|datos?|aclar\w*|dudas?|pregunt\w*|entend\w*|entiend\w*|resolver)$/,
	/^(firm\w*|document\w*|papel\w*|carta|constancia|contrato|recib(o|os)|comprobante\w*|ticket\w*|foto\w*|captura\w*|imagen\w*|archivo\w*|pdf|enlace\w*|link\w*|liga)$/,
	/^(jefe|supervisor\w*|gerente|encargad\w*|area|departamento|autoriz\w*|asign\w*|personal|companer\w*)$/
]
// Cortesía y muletillas: nunca cuentan como algo nuevo
const CORTES = /^(favor|gracias|much\w*|podri\w*|pod(er|emos|ra|ran|ras|re)|pued\w*|pud\w*|posib\w*|realiz\w*|hacer\w*|hacen?|hizo|hag\w*|hech\w*|efectu\w*|llev\w*|confirm\w*|coment\w*|indi(c|q)\w*|inform\w*|agrade\w*|disculp\w*|perdon\w*|lament\w*|permit\w*|apoy\w*|ayud\w*|gust\w*|sug(i|e)\w*|recom\w*|necesari\w*|necesit\w*|requ(i|e)\w*|import\w*|pendiente|quedo|seguimiento|atent\w*|atencion|atend\w*|atiend\w*|saludos|buen\w*|cordial\w*|momento|entiend\w*|comprend\w*|comprension|claro|adelante|medio|respecto|relaci\w*|tema|motivo|asunto|situacion|consider\w*|manera|forma|caso|lugar|algun\w*|ningun\w*|cualquier\w*|correspond\w*|encuentr\w*|cont(ar|amos)|cuent(o|a|e|en|an)|ten(er|ga|go|gan|emos|ia)|tien\w*|haber|habia\w*|hub\w*|hem\w*|hay\w*|sid\w*|ser(a|ia|an|ian)|esta(r|ba|re|mos|ria)|solicit\w*|pid\w*|pedir\w*|orden\w*|servir\w*|preocup\w*|tranquil\w*|calma|confianza|contigo|conmigo|nuestr\w*|tambien|solo|unic\w*|solamente|sino|aunque|mientras|entonces|desde|entre|sobre|ante|cual\w*|quien\w*|donde|como|cuanto\w*|algo|alguien|nada|nadie|todo\w*|toda\w*|cada|otr\w*|propi\w*|ademas|incluso|apenas|actual\w*|directa\w*|realmente|amable\w*|estimad\w*|senor\w*|usted\w*|aqui|alli|ahi|ese|esos|esas|estos|estas|aquel\w*|inconvenient\w*|problem\w*|dificult\w*|complicad\w*|efecto|trat(a|o|ar|arse)|nombre|persona|deten\w*|dej\w*|tom\w*|pon\w*|mano|cuidad\w*|pudier\w*|logr\w*|intent\w*|trav\w*|cerca|tan|bien|listo|excelente|exito|animo|encant\w*|dispon\w*|dispuest\w*|mir(e|a|en)|oig(a|an)|fij\w*|ocup\w*|sean?|nomas|verdad|bueno|pues|osea|simplemente|sola\w*)$/
const palabras = t => norm(t).split(' ').filter(w => w.length > 3 && !VACIAS.has(w) && !/^[$\d]/.test(w))
const raiz = w => w.replace(/^(des|re)(?=\w{5})/, '').slice(0, w.length > 7 ? 5 : 4)
/** Lo que dice la versión de la IA y no viene en tu mensaje, frase por frase: [{ frase, hay, nuevas }] */
export function agregado(borrador, salida) {
	const wa = norm(borrador).split(' '), raices = new Set(wa.filter(w => w.length > 2).map(raiz))
	const vale = GRUPOS.filter((g, i) => wa.some(w => g.test(w)) || (!i && /\$|\d{2}/.test(borrador)))
	return salida.split(/(?<=[.!?…])\s+/).map(frase => {
		const hay = palabras(frase).filter(w => !CORTES.test(w))
		return { frase, hay, nuevas: hay.filter(w => !raices.has(raiz(w)) && !vale.some(g => g.test(w))) }
	})
}

// Quién hace qué
const YO_MANDO = /\b(?:le|te|se l[oa]s?) (?:l[oa]s? )?(?:mand|envi|pas|compart|reenvi|dej)(?:o|e|i|amos|are|imos)\b|\bya se l[oa]s? (?:mand|envi|pas)e\b|\bvoy a (?:mandar|enviar|pasar)(?:le|te|sel[oa]s?|tel[oa]s?)\b/
const PIDO_MANDE = /\b(?:mand|envi|pas|compart|reenvi|regal|d|proporcion)(?:a|e|en|an)me(?:l[oa]s?)?\b|\bme (?:l[oa]s? )?(?:mand|envi|pas|compart|reenvi|da|de)(?:a|as|e|es|en|ar|ara|aras|as|io|aste|o)?\b|\b(?:mandar|enviar|pasar|compartir|reenviar|dar|proporcionar)me(?:l[oa]s?)?\b|\bme (?:l[oa]s? )?(?:podri|pued|podr)\w+ (?:mandar|enviar|pasar|compartir|reenviar|dar|proporcionar)\b/
const ME_DIJO = /\bme (?:dijo|dijiste|comento|comentaste|aviso|avisaste|prometio|prometiste|aseguro|aseguraste|indico|menciono|confirmo|confirmaste)\b|\b(?:usted|tu) (?:dijo|dijiste|quedo|quedaste)\b/
const LE_DIJE = /\b(?:le|te) (?:dije|comente|ofreci|avise|indique|mencione|propuse|informe|confirme|prometi)\b/
const PIDE = /\b(?:\w+(?:[aei]|en|an)me(?:l[oa]s?)?|me (?:l[oa]s? )?(?:\w+)|necesit\w*|ocup\w*|quier\w*|urg\w*|falta\w*|fav\w*|tien\w* que|deb\w*|pong\w*|pon|pag(?:ue|a)|deposit(?:e|a)|abon(?:e|a)|vay\w*|veng\w*|haga|haz|busque|trat\w*|no (?:se|te) \w+|a ver|cuando|si (?:no|gusta|quiere|puede))\b/
const DISCULPA = /\b(?:disculp\w*|perdon\w*|pena|molest\w*|tard\w*|equivoq\w*|error|siento|lament\w*|sorry|falla|falle|confund\w*|se me|no (?:era para|(?:le |te |lo |la )?(?:pude|entend\w*|entiendo|alcance|vi|escuche|oi|conteste)))\b/
const DE_MI = /\bme (?:voy|equivoque|confundi|tarde|enferme|toca|dieron|dijeron|autorizaron|piden|pidieron|cambiaron|quede|quedo|salgo|urge)\b|\b(?:estoy|estaba|estare|salgo|llego|regreso|trabajo|ando) (?:en|de|a|con|fuera|ocupad[oa]|enferm[oa])\b/
const YO = /\b(?:me|mi|mis|yo|conmigo|nos|nuestr\w+|estoy|estaba|estare|salgo|llego|regreso|trabajo|cuento|encuentro|tengo|puedo|podre|recibi|voy|necesito|laboro|colaboro|agradec\w+|quedo|\w+(?:e|é)r[eé]|\w+are|\w+ire|acabo|hice|realice|comento|informo|sigo)\b/
const YO_AVISO = /\b(?:le|te) (?:digo|aviso|confirmo|hablo|marco|llamo|escribo|cuento|platico|explico|comento|respondo|contesto)\b/
const ME_PIDE = /\bme (?:podri\w+|pued\w+) (?:comentar|confirmar|indicar|avisar|decir|responder|platicar|informar)\b|\bme (?:confirma|indica|comenta|avisa)s?\b/
const HECHO = /\b(?:qued(?:o|aron|a)|esta|estan|fue|fueron|ha sido) (?:ya )?(?:cubiert|registrad|liquidad|pagad|abonad|aplicad|reflejad|confirmad|acreditad|contemplad|programad)\w*|\brecib(?:i|io|imos|iste|ieron)\b|\bse (?:registro|reflejo|aplico|acredito|realizo)\b/
const HUBO = /\b(?:qued\w+|registr\w+|reflej\w+|aplic\w+|recib\w+|lleg\w+|cay\w+|cae\w*|caid\w+|entr\w+|pag(?:o|ue|aste|ado|aron|os)|deposit(?:o|e|aste|ado)|cubr\w*|cubiert\w*|liquid\w+|abon(?:o|e|aste|ado)|hizo|hiciste|hecho|hub\w*|cumpl\w+|anot\w+|marco|contest\w*|respond\w*|me (?:mando|mandaste|envio|enviaste|paso|dio|diste|falto|fallo|fallaste)|cobr\w*|vin\w*|realiz\w*|ha (?:sido )?\w+do)\b/
// Lo que no se puede perder: si tu mensaje lo dice, la versión de la IA también (con esa palabra u otra que diga lo mismo)
const CLAVES = [
	['el pago', /\b(?:pag(?:o|os|ar|ue|uen|a|as|arlo|arme|ando|ado|aron|aria|ara)|abon\w+|liquid\w+|deposit\w+)\b/, /^(?:pag\w*|abon\w*|liquid\w*|deposit\w*|transfer\w*|cubr\w*|cubiert\w*|sald\w*|regulariz\w*|corriente|termin\w*|conclu\w*|finaliz\w*|cumpl\w*|complet\w*|junt\w*|reun\w*|montos?|cantidad\w*|aport\w*|parcialidad\w*|exhibicion\w*|total\w*|saldos?|resto|diferencia|cuotas?|mensualidad\w*|realiz\w*|hacer\w*|comprobante\w*|cobr\w*|adeudos?|recib\w*|reflej\w*|registr\w*|compromiso\w*|convenio|acuerdo|plan|efectu\w*|efectivo)$/, a => /\bliquid/.test(a) ? /^(?:pag\w*|liquid\w*|cubr\w*|cubiert\w*|sald\w*|termin\w*|conclu\w*|finaliz\w*|complet\w*|total\w*|regulariz\w*)$/ : null],
	['la firma', /\bfirm\w+\b/, /^(?:firm\w+|formaliz\w+)$/],
	['lo que quitas', /\b(?:quito|quitamos|quitar(?:le|te|les)?|quitan|borr(?:o|a|an|amos|ar|arle|arte)|perdon(?:o|amos|an|ar|arle|arte)|condon\w+|descuento|descont\w+)\b/, /^(?:quit\w*|borr\w*|perdon\w*|condon\w*|descont\w*|descuent\w*|elimin\w*|bonific\w*|cancel\w*|retir\w*|sin|baja|deb\w*|exent\w*|reduc\w*|liber\w*|liquid\w*)$/],
	['la llamada', /(?<!\bse )\b(?:llam(?:o|a|e|ar|eme|ame|arme|arle|arte|ada|adas|amos|aron|aste)|marc(?:o|ar|arme|arle|arte|ame|amos|aron|aste)|marqu\w+)\b/, /^(?:llam\w*|marc\w*|marqu\w*|comuni\w*|contact\w*|habl\w*|telefon\w*|respond\w*|respuesta\w*|atend\w*|contest\w*|localiz\w*)$/],
	['el cómo', /\bcomo (?:pag|deposit|hacer|transfer|abon|liquid)\w*r(?:l[oa]|le)?\b/, /^(?:como|formas?|maneras?|pasos?|proceso|procedimiento|metodos?|opciones)$/],
	['lo que se pierde', /\b(?:pierd(?:e|a|as|es)|perd(?:er|era|io|emos))\b/, /^(?:pierd\w*|perd\w*|cancel\w*|venc\w*|vence|vig\w*|aprovech\w*|respet\w*|disponible|valid\w*|mantener\w*|conserv\w*|extravi\w*|dej\w*|desaprovech\w*|efecto|evit\w*|quit\w*)$/],
	['lo que das', /\b(?:le|te|les) (?:doy|damos|puedo dar|podemos dar)\b/, /^(?:doy|dar\w*|dam\w*|otorg\w*|ofre\w*|brind\w*|conced\w*|permit\w*|extend\w*|extien\w*|ampli\w*|esper\w*|tien\w*|cuent\w*|present\w*|entreg\w*|compart\w*|proporc\w*|aplic\w*|dejo|dejamos|mand\w*|envi\w*|plazo|mantener\w*|respet\w*|registr\w*|apoy\w*|consider\w*|cerr\w*|cierr\w*|agradec\w*|deseo|qued\w*|baja)$/]
]
// Lo que la IA suele agregar de su cuenta: [qué, cómo se ve en su versión, qué tendría que traer tu mensaje para que valga]
const AGREGA = [
	['una llamada', /\b(?:llam(?:ar|arme|arle|arte|ada|adas|eme|ame)|comunicarse conmigo)\b/, /\b(?:llam\w*|marc\w*|marqu\w*|comuni\w*|habl\w*|contact\w*|telefon\w*|cel\w*|contest\w*|atend\w*|colg\w*|cuelg\w*|respond\w*)\b/],
	['una entrega', /\bentregas?\b/, /\b(?:entreg\w*|doy|dar\w*|de|da|dan|paquete|pedido)\b/],
	['documentos', /\bdocumentos?\b|\bdocumentacion\b/, /\b(?:document\w*|papel\w*|ine|credencial|identificacion|firm\w*|contrato|carta|comprobante\w*|hojas?|formato|pdf|archivo|requisitos?|constancia)\b/],
	['«reciente»', /\brecientes?\b/, /\b(?:recient\w*|ultim\w*|nuev\w*|hace poco|apenas|recien) (?!$)(?!que le|precio|oferta|es)/],
	['«actualizar»', /\bactualiz\w*\b/, /\b(?:actuali\w*|cambi\w*|nuev\w*|al dia|al corriente|datos|corrig\w*|correg\w*|mal)\b/],
	['«me recuerda»', /\bme (?:recuerda|recordaria|(?:podria|puede) recordar)\b/, /\b(?:recuerd\w*|record\w*|olvid\w*|acuerd\w*)\b/],
	['«no es necesario»', /\bno (?:es|sera) necesario\b/, /\b(?:necesari\w*|necesit\w*|necesid\w*|hace falta|falta que|ocup\w*|tien\w* que|tenga\w* que|obligat\w*|obligad\w*|requ\w*|no (?:me |se )?(?:venga|vaya|mande|traiga|pague|lleve|haga))\b/],
	['«después de su pago»', /\b(?:despues de|tras) (?:su|tu|el) pago\b/, /\b(?:despues de (?:que )?(?:pag|deposit|su|tu)\w*|(?:pag|deposit|liquid|abon)\w+)\b/],
	['«días»', /\bdias\b/, /\b(?:dias?|plazos?|semana\w*|fechas?|tiempo|quincena\w*|mes\w*|chance|prorroga|diario|lunes|martes|miercoles|jueves|viernes|sabado|domingo|hoy|manana|tard\w*|oportunidad|vez|veces)\b/],
	['otra persona', /\b(?:otra|la|una|alguna) persona\b|\balguien mas\b/, /\b(?:persona\w*|alguien|quien\w*|otr[oa]s?(?! vez)|titular|aval|compadre|familiar\w*|cualquier\w*)\b/],
	['«vive en»', /\bviv\w+ en (?:la|el) (?:senora?|senorita|don|dona)\b/, /\bviv\w+ en (?:la|el) (?:senora?|senorita|don|dona)\b/],
	['«listo»', /\b(?:seria|sera|quedo de|es|fue) list[oa]s?\b/, /\blist[oa]s?\b/]
]
const VOY = /\b(?:paso|pasamos|pasare|voy|vamos|ire|llego|llegamos|acudo|acudire|pasaremos|visito|visitare|pasaria|estare|estoy)\b/
const VOY_A = /\b(?:paso|pasamos|pasare|voy|vamos|ire|llego|llegamos) (?:(?:hoy|manana|el|la|al|en|por|pasado|lunes|martes|miercoles|jueves|viernes|sabado|domingo|rato|tarde|como|a|las|\d+) )*(?:a|por|para) (?:su|tu|verl[oa]|verte|visitarl[oa]|alla|cobrar)\b/
const VENGA = /\b(?:podra|podria|puede|podras|podrias|puedes|pudo|(?:le|te) (?:es|seria|sera) posible) (?:\w+ )?(?:pasar|ir|acudir|venir|asistir)\b/
const LO_CHECO = /\b(?:lo|la|los|las|yo|ahorita|luego|y) (?:checo|reviso|consulto|verifico|busco|pregunto|investigo|averiguo|valido)\b/
const CHECARE = /\b(?:re?vis\w+|verific\w+|consult\w+|chec\w+|cheq\w+|busc\w+|busq\w+|valid\w+|pregunt\w+|investig\w+|averigu\w+|confirmo|confirmare|permit\w+|corrobor\w+)\b/
const PARIENTE = /\b(?:espos[oa]|marido|mujer|hij[oa]s?|mama|papa|herman[oa]s?|sobrin[oa]|cunad[oa]|suegr[oa]|ti[oa]|prim[oa]|abuel[oa]|vecin[oa]|aval|patron|jefe de usted)\b/
// «cómo quedaría» no es «cómo quedó», ni «depositará» es «depositó»
const LO_QUE_VIENE = /(?<!\p{L})(\p{L}{3,}?)[aei]r(?:ían?|ías|íamos|á|án|ás|é|emos)(?!\p{L})/giu, LO_QUE_PASO = /(?<!\p{L})(\p{L}{3,}?)(?:ió|ó|é|í|aron|ieron|aste|iste)(?!\p{L})/giu
const raices = (t, re) => new Set([...t.matchAll(re)].map(m => plano(m[1])))
function cambiaTiempo(borrador, salida) {
	const va = raices(borrador, LO_QUE_VIENE), fue = raices(borrador, LO_QUE_PASO)
	return [...raices(salida, LO_QUE_PASO)].some(r => va.has(r) && !fue.has(r)) || [...raices(salida, LO_QUE_VIENE)].some(r => fue.has(r) && !va.has(r))
}
const DOBLE = /\b(?:me|le|te|les|lo|la|los|las) (?:puedo|podemos|podria|podriamos|puede|pueden|puedes|podra|podre|quiero|queremos|quiere|voy a|vamos a|va a|van a|vas a|pude|pudo) \w{2,}[aei]r(?:me|le|te|les|lo|la|los|las|nos|sel[oa]s?|tel[oa]s?|mel[oa]s?)\b|\b(?:se|te) l[oa]s? agradezco (?:mucho )?(?:su|tu|el|la|que)\b/
const DIGAME = /\b(?:dig(?:a|an)|di|avis(?:e|a|en)|confirm(?:e|a|en)|coment(?:e|a|en)|cuent(?:e|a)|marqu?(?:e|a)|contest(?:e|a)|respond(?:a|e)|escrib(?:a|e)|llam(?:e|a))me(?:l[oa])?\b/
// ¿Esa palabra existe? Para que nunca salga una inventada («veí», «resolvible»)
const inventada = (salida, borrador) => { const suyas = new Set(norm(borrador).split(' ')); return (salida.match(/(?<![\p{L}\d$.@/])\p{Ll}[\p{L}]{2,}(?![\p{L}@/])|(?<=^¿?|[.!?] ¿?)\p{Lu}\p{Ll}{2,}(?!\p{L})/gu) || []).map(w => w.toLowerCase()).find(w => !existe(w) && !suyas.has(plano(w)) && !formas(w).length && !CONJUNTO.test(plano(w))) }
const CONJUNTO = /^\w+(?:me|le|te|les|lo|la|los|las|nos|sel[oa]s?|tel[oa]s?|mel[oa]s?|mente|ito|ita|itos|itas)$/
// Frases que dicen algo (ni saludo ni pura cortesía)
const cuentan = frases => frases.filter(f => !/^\s*¿?(?:hola|buen[oa]?s?)\b(?:\P{L}+\p{L}+){0,2}\P{L}*$/iu.test(f) && palabras(f).some(w => !CORTES.test(w))).length
/** ¿Cambia quién hace qué, afirma algo que no dijiste o pierde lo que decías? */
export function sentido(borrador, salida) {
	const a = norm(borrador), b = norm(salida)
	if (/\b(?:le|te|les) (?:es|sera|seria|fue) posible \w+(?:le|te|les|sel[oa]s?|tel[oa]s?)\b/.test(b)) return 'enreda quién puede'
	if (/\b(?:puedo|podemos)\b/.test(a) && !/\b(?:puedo|podemos|podre|podremos|podria|podriamos|me (?:es|sera|seria|fue|resulta)|nos (?:es|sera|seria|fue|resulta)|esta en mis|permit\w+|cuento|autoriz\w+|alcance|manejo|corresponde)\b/.test(b) && /\b(?:le|te) (?:es|sera|seria) (?:posible|dificil)\b/.test(b)) return 'cambia quién puede'
	if (YO_MANDO.test(a) && !PIDO_MANDE.test(a) && PIDO_MANDE.test(b)) return 'pide lo que tú mandas'
	if (PIDO_MANDE.test(a) && !YO_MANDO.test(a) && YO_MANDO.test(b) && !PIDO_MANDE.test(b)) return 'ofrece lo que tú pides'
	if (ME_DIJO.test(a) && LE_DIJE.test(b) && !ME_DIJO.test(b)) return 'cambia quién lo dijo'
	if (LE_DIJE.test(a) && ME_DIJO.test(b) && !LE_DIJE.test(b)) return 'cambia quién lo dijo'
	if (/\btambien\b/.test(b) && !/\b(?:tambien|igual|ademas|aparte|tampoco)\b/.test(a)) return 'agrega «también»'
	if (HECHO.test(b) && !HUBO.test(a)) return 'da algo por hecho'
	// «No me deje en visto» → «le agradecería que me dejara en visto»: el mismo verbo, pero ya sin el no
	if (!/\b(?:no|ni|nunca|sin|evit\w+|tampoco|nadie|ningun\w*|nada|dej\w+ de)\b/.test(b)) for (const m of a.matchAll(/\b(?:no|nunca|tampoco) (?:(?:me|le|se|te|lo|la|los|las|nos|les) )*([a-z]{4,})/g)) if (b.split(' ').some(w => w.length > 3 && w.startsWith(m[1].slice(0, Math.min(4, m[1].length - 1)))) && !/^(?:cre|import|quier)/.test(m[1])) return 'quita el «no»'
	if (/\bpuede[ns]?\b/.test(a) && !/\b(?:pued\w*|podr\w*|posib\w*|gust\w*|permit\w*|opcion\w*|alcan\w*|logr\w*)\b/.test(b) && /\b\w{3,}(?:ara|era|ira|aran|eran|iran|aras|eras|iras)\b/.test(b)) return 'da por seguro lo que solo se puede'
	if (/\b(?:una disculpa|disculpe|disculpa|disculpame|perdon|lamento)\b/.test(b) && !DISCULPA.test(a)) return 'pide una disculpa que no diste'
	// Lo que dices de ti («ya casi me voy», «me equivoqué») no puede quedar como si fuera de la otra persona
	const yo = a.match(DE_MI)
	if ((yo && !YO.test(b)) || (/\bme voy\b/.test(a) && !/\b(?:me voy|retir\w*|salir|salgo|ausentar\w*|disponible|mi (?:horario|jornada|turno|dia))\b/.test(b))) return 'cambia de quién hablas'
	if (/\b(?:sueldo|salario|nomina)\b/.test(b) && !/\b(?:sueldo|salario|nomina|cobr\w*|pagan|pagaron|deposit(?:an|en|aron)|quincen\w*|trabaj\w*|raya|gana|dinero)\b/.test(a)) return 'habla del sueldo'
	if (/\bcobr(?:a|as|o|aste|aba|abas|e|es)\b/.test(a) && !/\b(?:cobr\w*|sueldo|ingres\w*|quincen\w*|pagan|depositan|recib\w* (?:su|tu|el) pago|(?:su|tu) (?:dia|fecha) de pago)\b/.test(b) && /\b(?:pag|cubr|deposit|abon)\w*/.test(b) && !/\b(?:pag|deposit|abon)\w*/.test(a)) return 'confunde cobrar con pagar'
	if (YO_AVISO.test(a) && !/[?¿]/.test(borrador) && !/\b(?:\w+[ae]n?me(?:l[oa]s?)?|si|cuando|necesit\w*|ocup\w*)\b/.test(a) && ME_PIDE.test(b)) return 'pide lo que tú vas a hacer'
	if (/(?<![\p{L}])(?<!cada )(?:sus?|mis?|tus?|nuestr[oa]s?|el|la|los|las|una?|de|a|en|con|por|para|que|y|o|cuy[oa]s?)[.?!…]*$/iu.test(salida)) return 'queda cortado'
	// Una afirmación tuya no se vuelve pregunta
	const frases = salida.split(/(?<=[.!?…])\s+/)
	if (cuentan(frases) - Math.max(1, cuentan(borrador.split(/[.!?…,;¿\n]+/))) > 0 && frases.length - (borrador.match(/[^.!?…\n]*\p{L}[^.!?…\n]*/gu) || []).length > 1) return 'agrega frases'
	if (!/[?¿]/.test(borrador) && !PIDE.test(a) && frases.every(f => /[?¿]/.test(f))) return 'lo volvió pregunta'
	const w = b.split(' '), quien = a.match(PARIENTE)
	if (quien && !PARIENTE.test(b) && !/(?<!\p{L})(?:él|ella|ellos)(?!\p{L})/iu.test(salida)) return `quita a «${quien[0]}»`
	if (/\bal menos (?:el dia|hoy|para|en)\b/.test(b)) return 'queda incompleto'
	if (cambiaTiempo(borrador, salida)) return 'cambia el tiempo'
	if (/\b(?:deposit[ea]|pagu?[ea]|abon[ea]|transfier[ea]|liquid[ea]|cubr[ea]|envi[ea]|mand[ea]) de (?:\$ ?)?\d/.test(b)) return 'está mal dicho'
	for (const [que, re, vale, mejor] of CLAVES) if (re.test(a)) { const g = mejor?.(a) || vale; if (!w.some(x => g.test(x))) return `quita ${que}` }
	for (const [que, re, vale] of AGREGA) if (re.test(b) && !re.test(a) && !vale.test(a)) return `agrega ${que}`
	if (/\b(?:lo|la|los|las|te) (?:espero|esperamos)\b/.test(a) && /\b(?:oficina|aqui|sucursal|tienda|casa|banco|a las? \d)\b/.test(a) && !/\b(?:pag|deposit|abon)\w*/.test(a) && /\bpago\b/.test(b)) return 'agrega un pago'
	if (/(?<!\p{L})(?:él|ella)(?!\p{L})/iu.test(salida) && !/(?<!\p{L})(?:él|ella|quien|supervisor\p{L}*|licenciad\p{L}|jef[ea]|compa[ñn]er\p{L}|asesor\p{L}*)(?!\p{L})/iu.test(borrador)) return 'agrega «él»'
	if (VOY_A.test(a) && VENGA.test(b) && !VOY.test(b)) return 'cambia quién va'
	if (/\bme (?:esta[ns]? (?:llamando|marcando|hablando)|llam(?:o|a|aste|an)|marc(?:o|a|aste|an))\b/.test(a) && /\bme (?:podri\w+|pued\w+) (?:llamar|marcar|hablar)\b/.test(b)) return 'cambia quién llama'
	if (/\b(?:pagamos|abonamos|depositamos|liquidamos|cubrimos)\b/.test(b) && !/\b\w+(?:amos|emos|imos)\b/.test(a)) return 'cambia quién paga'
	const suyo = a.match(/\b\w+[aei]r(?:te|se)l([oa])(s?)\b/)
	if (suyo && new RegExp(`\\b\\w+[aei]r(?:te|se)l${suyo[1] === 'o' ? 'a' : 'o'}${suyo[2]}\\b`).test(b)) return 'cambia de qué hablas'
	if (LO_CHECO.test(a) && !CHECARE.test(b)) return 'quita lo que vas a hacer'
	if (DOBLE.test(b) && !DOBLE.test(a)) return 'repite el pronombre'
	if (/\bsino\b[^.?!]*\bno\b/.test(b) && !/\bsino\b/.test(a)) return 'enreda el «no»'
	if (/\bsi (?:usted |ud )?no es (?!posible|necesario|molestia|mucha|problema)/.test(a) && !/\bsi (?:usted |este |esta |ese |ya )*no (?:es (?!posible)|se trata|corresponde)|equivoc\w+|\bde no ser\b/.test(b)) return 'cambia la condición'
	if (/\b(?:le|te|les) (?:pagan|depositan)\b/.test(a) && !/\b(?:pagan|depositan|depositen|recib\w+|cobr\w+|sueldo|nomina|ingres\w+|percib\w+|salario|(?:dia|fecha)s? de (?:pago|cobro))\b/.test(b)) return 'cambia quién paga'
	if (/\bse me (?:present|atras|complic|junt|venc|pas|dificult)\w+/.test(b) && !/\bse me\b|\bme (?:atras|complic)/.test(a)) return 'cambia de quién hablas'
	if (/\b(?:le|te|les) (?:pagan|depositan|pagaron|depositaron|van a pagar)\b/.test(a) && /\b(?:realizar|hacer|cubrir|efectuar|realice|haga) (?:su|el|tu|un) (?:pago|deposito)\b|\bpagar\b/.test(b)) return 'confunde cobrar con pagar'
	if (DIGAME.test(a) && !/\b(?:me|mi|conmigo|nos|\w+[aeir]n?me(?:l[oa]s?)?|agrade\w+|quedo)\b/.test(b) && /\b\w+[aei]r(?:le|te|les)\b/.test(b)) return 'cambia a quién avisa'
	if (/\bd(?:ar|e|a|ando) (?:su|tu|el) (?:numero|nombre|referencia)\b/.test(a) && !/\b(?:dar|da|dando|de (?:su|tu|el)|proporcion\w+|indi\w+|mencion\w+|present\w+|compart\w+|dig\w+|dec\w+|muestr\w+|mostr\w+)\b/.test(b)) return 'cambia lo que hay que dar'
	for (const [de, por] of [['mi', 'su|tu'], ['su|tu', 'mi']]) for (const m of a.matchAll(new RegExp(`\\b(?:${de}) (\\w{4,})\\b`, 'g'))) if (new RegExp(`\\b(?:${por}) ${m[1]}\\b`).test(b) && !new RegExp(`\\b(?:${de}) ${m[1]}\\b`).test(b) && !new RegExp(`\\b(?:${por}) ${m[1]}\\b`).test(a)) return 'cambia de quién es'
	const rara = inventada(salida, borrador)
	if (rara) return `inventa la palabra «${rara}»`
	const mas = agregado(borrador, salida), otro = mas.find(x => x.nuevas.length > 1 && x.nuevas.length / x.hay.length > 0.5)
	if (otro) return `agrega «${otro.nuevas.slice(0, 2).join(', ')}»`
	// Lo que decías sigue ahí
	const tuyo = palabras(borrador).filter(w => !CORTES.test(w)), wb = b.split(' '), raices = new Set(wb.filter(w => w.length > 2).map(raiz))
	const queda = tuyo.filter(w => raices.has(raiz(w)) || GRUPOS.some(g => g.test(w) && wb.some(x => g.test(x))))
	if (tuyo.length > 1 ? queda.length / tuyo.length < 0.3 : tuyo.length && !queda.length && /\bno\b/.test(a) && !/\bno\b/.test(b)) return 'pierde lo que decías'
	return ''
}

// «No me ha llegado», «no puedo», «no hay»: ese no nunca se pierde («no me deje esperando» sí puede decirse «le agradecería…»)
const DICE_NO = /\bno (?:(?:me|le|se|te|lo|la|los|las|nos|les) )*(?:ha|han|has|he|hemos|hay|hubo|es|son|era|fue|esta|estan|estoy|puedo|podemos|tengo|tenemos|veo|vi|recib\w+|llega|llego|llegaron|cae|cayo|aparec\w+|deja|dejan|acepta\w*|alcanz\w+|autoriza\w*|coincide\w*|vino|pago|deposito|cumplio|aviso|mando|envio|funciona|sirve|trabajo|paso|registr\w+|reflej\w+)\b/
const cifras = l => l.filter(n => n > 1).map(n => String(n))
const mil = n => Number(n).toLocaleString('en-US')
/** Qué está mal, en palabras; vacío si todo bien. `trato` = 'usted' | 'tu' */
export function revisa(borrador, salida, trato) {
	const out = String(salida || '').trim()
	if (!out) return 'viene vacío'
	const a = norm(borrador), b = norm(out), pa = a.split(' '), pb = b.split(' ')
	if (out.length > Math.max(140, borrador.length * 3.2 + 40)) return 'se alargó de más'
	if (/[{}<>[\]]|\bopcion \d|aqui (tienes|hay)/.test(b)) return 'trae algo que no va'
	// Se repite
	const vistos = new Set()
	for (let i = 0; i + 5 <= pb.length; i++) { const k = pb.slice(i, i + 5).join(' '); if (vistos.has(k)) return 'se repite'; vistos.add(k) }
	if (/\b(\w{3,}) \1\b/.test(b)) return 'se repite'
	// Cifras
	const na = cifras(numeros(borrador)), nb = cifras(numeros(out))
	const nueva = nb.find(n => !na.includes(n)), falta = na.find(n => !nb.includes(n))
	if (nueva) return `pone ${mil(nueva)}`
	const doble = nb.find(n => Number(n) > 31 && nb.filter(x => x === n).length > na.filter(x => x === n).length)
	if (doble) return `repite ${mil(doble)}`
	if (falta && !(falta === '2' && /\b(ambos|ambas|cada un[oa]|mitad)\b/.test(b))) return `quita ${mil(falta)}`
	if (/\$\s*\d{1,3},\d{1,2}(?!\d)|\d,\d{4}/.test(out)) return 'escribe mal una cantidad'
	// Días y momentos
	const ma = momentos(a), mb = momentos(b)
	for (const m of mb) if (!ma.has(m) && !(m === 'hoy' && !/\bhoy\b/.test(b))) return `pone «${m}»`
	for (const m of ma) if (!mb.has(m) && !(m === 'hoy' && !/\bhoy\b/.test(a)) && !/^(hora|minuto|ano)$/.test(m)) return `quita «${m}»`
	// Temas
	for (const [t, re] of Object.entries(TEMAS)) {
		const enA = re.test(a), enB = re.test(b)
		if (enB && !enA) return `habla de ${t}`
		if (enA && !enB && !SUAVES.has(t)) return `quita lo de ${t}`
	}
	// Sentido
	const noA = (a.match(/\b(no|ni|nunca|tampoco)\b/g) || []).length, noB = (b.match(/\b(no|ni|nunca|tampoco)\b/g) || []).length
	if (noB && !noA && !NIEGA.test(a) && !/\b(olvid\w+|equivo\w+|ocupad\w+|dificil|imposible|caida|cerrad\w+)\b/.test(a)) return 'agrega un «no»'
	if (noA && !NIEGA.test(b) && (DICE_NO.test(a) || !/\b(agradeceria|sugiero|recomiendo|importante|necesario|aun|continu\w+|despreocup\w+|disculpa|lamento|concluy\w+|favor)\b/.test(b))) return 'quita el «no»'
	if (/[?¿]/.test(borrador) && !/[?¿]/.test(out) && !/\b(agradeceria|gustaria|indique(me)?|confirme(me)?|necesito|comente(me)?|digame|dime)\b/.test(b)) return 'ya no pregunta'
	if (trato === 'usted' && hablaDeTu(out)) return 'habla de tú'
	if (trato === 'tu' && (tratoEn(out) === 'usted' || (/\bsi (?:ya )?(?:l[oa]s? )?(?:pudo|puede|podra|podria|realizo|recibio|hizo|deposito|pago|tiene|vio|leyo)\b/.test(b) && !/\b(?:su|sus|el|ella|quien|pudo|puede|podra|realizo|recibio|hizo|deposito|pago|tiene|vio|leyo)\b/.test(a)))) return 'habla de usted'
	return ''
}

/** Qué tanto se parece lo que dicen dos versiones (0 a 1): sirve para escoger la mejor de varias */
export function parecido(a, b) {
	const f = t => new Set(norm(t).split(' ').filter(w => w.length > 2 && !VACIAS.has(w)).map(w => w.slice(0, 5))), x = f(a), y = f(b)
	if (!x.size || !y.size) return 0
	let n = 0
	for (const w of x) if (y.has(w)) n++
	return 2 * n / (x.size + y.size)
}
