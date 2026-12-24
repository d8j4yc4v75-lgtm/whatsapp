import { tratoEn } from './trato.js'
import { oraciones } from './palabras.js'

// Mejora un mensaje solo con reglas: cambia lo coloquial por su forma amable y deja lo demás igual. Sale al instante y nunca inventa.
// Se usa cuando el modelo no está a la mano (el APK, poca memoria) o cuando nada de lo que escribió pasó la revisión.

const V = s => new RegExp(`(?<!\\p{L})(?:${s})(?!\\p{L})`, 'giu')
const como = (molde, t) => /^\p{Lu}/u.test(molde) ? t[0].toUpperCase() + t.slice(1) : t
// Un verbo por otro, en todas sus formas y con lo que lleve pegado («mándemelo» → «envíemelo»)
const TERMINA = 'o|as?|amos|an|é|aste|ó|aron|e|es|emos|en|ar|ado|ando|aba|abas|aban|ará|arás|aré|aría|arías|aría'
const verbo = (raices, forma) => [new RegExp(`(?<!\\p{L})(${raices})(${TERMINA})((?:me|te|se|le|nos|les)?(?:l[oa]s?)?)(?!\\p{L})`, 'giu'), (m, r, fin, pega) => como(m, forma(r.toLowerCase(), fin.toLowerCase(), pega.toLowerCase()))]
const FUERTE = /^(?:o|as?|an|e|es|en)$/
const envia = (r, fin, pega) => (FUERTE.test(fin) ? 'enví' : 'envi') + fin + pega
const llama = (r, fin, pega) => (r[1] === 'á' ? 'llám' : 'llam') + fin + pega
const revisa = (r, fin, pega) => 'revis' + fin + pega

const DATO = '(?:(?:la|el|los|las|mi|un|una|nuestra?|este|esta|estos) )(?:n[uú]meros? de (?:cuenta|tarjeta|referencia|cliente|WhatsApp)|cuentas?|CLABE|tarjeta|datos|referencias?|link|liga|enlace|ubicaci[oó]n|direcci[oó]n|ficha|convenio|correo|estado de cuenta|PDF|foto|captura|informaci[oó]n|recibo|carta)'
const CAMBIOS = [
	[new RegExp(`(?<!\\p{L})(?:(?:ah[ií]|aqu[ií]) )?(le|te|les) (?:mando|paso|dejo|van?|env[ií]o|doy)(?= ${DATO}(?!\\p{L}))`, 'giu'), (m, a) => como(m, a.toLowerCase() + ' comparto')],
	verbo('mand|mánd', envia),
	[V('((?:le|te|me|les|nos|que me|a) )marc(o|as?|ó|aste|amos|an|aron|aba|ar(?:le|te|me|les)?|ará|aré|aría)'), (m, a, fin) => a + 'llam' + fin],
	[V('((?:le|te|me|les|nos) )marqu(e|é|en|es)'), (m, a, fin) => a + 'llam' + fin],
	[V('marcar(le|te|me|les)'), (m, a) => como(m, 'llamar' + a)], [V('márqueme'), m => como(m, 'llámeme')], [V('márcame'), m => como(m, 'llámame')],
	verbo('chec|chéc', revisa), [V('chequé'), m => como(m, 'revisé')], [V('que cheque(n|mos)?'), (m, a = '') => 'que revise' + a], [V('chéquelo'), m => como(m, 'revíselo')],
	[/(?<!\p{L})(le|te) hablo de (su|tu|lo de su|lo de tu)(?= )/giu, (m, a, b) => como(m, `me comunico con${/le/i.test(a) ? ' usted' : 'tigo'} por ${b}`)], [/(?<!\p{L})(le|te) hablo del?(?= (?!parte|nuevo|nueva|aqu[ií]|ac[aá]|mi )\p{L})/giu, (m, a) => como(m, `me comunico con${/le/i.test(a) ? ' usted' : 'tigo'} de parte de${/l$/i.test(m) ? 'l' : ''}`)],
	[/(?<!\p{L})le hablo(?= (?:por|para|de) )/giu, m => como(m, 'me comunico con usted')], [/(?<!\p{L})te hablo(?= (?:por|para|de) )/giu, m => como(m, 'me comunico contigo')],
	[V('me dijo'), m => como(m, 'me comentó')], [V('me dijiste'), m => como(m, 'me comentaste')], [V('le dije'), m => como(m, 'le comenté')], [V('te dije'), m => como(m, 'te comenté')],
	[/^buenas,/iu, 'Buen día,'], [V('no cayó nada'), 'no se reflejó nada'], [V('(?:sí|ya) cayó'), 'ya se reflejó'], [V('no (?:me )?ha caído'), 'no se ha reflejado'],
	[V('hasta ahorita'), 'hasta el momento'], [V('ahorita(?: mismo| mismito)?'), m => como(m, 'en este momento')],
	[V('nomás(?: que)?'), m => como(m, 'solo')],
	[V('(?:todo )?de un (?:solo )?(?:jalón|golpe)'), 'en una sola exhibición'], [V('de volada|en friega|en chinga'), 'lo antes posible'],
	[V('aunque sean?(?= (?:\\$|\\d|la mitad|una parte|algo|un))'), m => como(m, 'al menos')],
	[V('ocupo'), m => como(m, 'necesito')], [V('ocupa(?= (?:algo|más|ayuda|que|el|la|un))'), m => como(m, 'necesita')], [V('ocupas(?= (?:algo|más|ayuda|que|el|la|un))'), m => como(m, 'necesitas')],
	[V('no se (?:apure|agüite|espante)'), m => como(m, 'no se preocupe')], [V('no te (?:apures|agüites|espantes)'), m => como(m, 'no te preocupes')],
	[V('lo que quedamos'), m => como(m, 'lo que acordamos')], [V('como quedamos'), m => como(m, 'como acordamos')], [V('quedamos (?:en )?que'), m => como(m, 'acordamos que')], [V('quedamos de'), m => como(m, 'acordamos')],
	[V('agarr(ar|e|a)(?= (?:el|la|ese|esa) (?:descuento|promoción|oferta))'), (m, f) => 'aprovech' + f],
	[V('(?<!se (?:le|te|me) )juntar(lo|la|los|las)?'), (m, a = '') => como(m, 'reunir' + a)], [V('juntando'), 'reuniendo'],
	[V('arregl(ar|arlo|amos|arla)'), (m, f) => como(m, { ar: 'resolver', arlo: 'resolverlo', arla: 'resolverla', amos: 'resolvemos' }[f])],
	[V('feria|lana|varo'), 'dinero'], [V('el jefe'), 'mi supervisor'], [V('mi jefe'), m => como(m, 'mi supervisor')],
	[V('ya sin falta'), 'sin falta'], [V('no hay problema|no hay bronca'), m => como(m, 'no hay ningún inconveniente')], [V('bronca'), 'problema'],
	[V('no me deje en visto'), m => como(m, 'le agradecería mucho que me respondiera')], [V('no me dejes en visto'), m => como(m, 'te agradecería mucho que me respondieras')],
	[V('no me falle'), m => como(m, 'le pido que me cumpla')], [V('no me falles'), m => como(m, 'te pido que me cumplas')],
	[V('de hoy(?=[.,;?!])'), 'del día de hoy'], [V('(?<!día de )hoy(?=[.,;?!])'), 'el día de hoy'], [V('(?<!(?:día|lo) de |desde )ayer(?=[.,;?!])'), 'el día de ayer']
]
// Cantidades de dinero que se escribieron a secas: «son 1500» → «son $1,500»
const DINERO = /(?<=(?<!\p{L})(?:pag\p{L}+|abon\p{L}+|deposit\p{L}+|transfi?e?r\p{L}+|son|sean?|serían?|menos|de|dar|dé|deme|dame|da|falt\p{L}+|debe|queda\p{L}*|cobro|los|y|con|qued\p{L}+ en|est[aá] en|subi?ó? a|sube a|baj\p{L}+ a|dejo en|aceptar?|acepto|juntar?|sea) )(\d{3,6})(?= (?:pesos|hoy|mañana|ahorita|en este momento|el|y|de una|al|para|por|cada|en|a la|este|esta)|[.,;?!]|$)(?!\s*(?:días|horas))/giu
const SUELTO = /(?<![$\d.,:/-])\d{3,6}(?![\d%:/-]|[.,]\d| (?:días|horas|veces|piezas|puntos|personas|clientes))/g
const pesos = n => +n >= 100 && !(+n > 2009 && +n < 2036) ? '$' + Number(n).toLocaleString('en-US') : n

const COMAS = [[/(?<=(?:hoy|algo|mañana)) (?=al menos)/iu, ', '], [/^((?:le|te) agradecería.*?),? por favor(?=\.?$)/iu, '$1']]
const PREGUNTA = 'si|cuándo|cuánto|cuántos|cuántas|dónde|cómo|qué|quién|a qué|en qué|con quién|para cuándo|por qué|cuál'
const dos = t => / y (?:yo|le|te|lo|la|se|nos|el|con|me|ya)(?!\p{L})/iu.test(t)   // son dos cosas: mejor dejarlo como está
const conFavor = t => /por favor/i.test(t) ? t.replace(/,? por favor$/i, ', por favor') : t + ', por favor'

const AQUI_ESTA = new RegExp(`^(?:ah[ií]|aqu[ií]) est[aá]n?(?= ${DATO}(?!\\p{L}))`, 'iu')
function oracion(o, tu) {
	const me = tu ? '¿Me podrías' : '¿Me podría', confirma = tu ? '¿Me confirmas si ' : '¿Me confirma si '
	let t = o
	const acuerdo = /^(?:ok|okey|okay|está bien|sale|va|órale|bueno)(?:\s*[,.]\s*|\s+(?=pero|entonces|gracias|le|te|lo|la)|$)/i.exec(t)
	if (acuerdo) t = 'De acuerdo' + (t.length > acuerdo[0].length ? ', ' + t.slice(acuerdo[0].length).replace(/^\p{Lu}(?=\p{Ll})/u, x => x.toLowerCase()) : '.')
	else t = t.replace(/^(?:(?:oiga|oye|mire|mira|pues|este(?=,)|fíjese que|fíjate que|es que|a ver),?\s+)+/i, '')
	for (const [a, b] of CAMBIOS) t = t.replace(a, b)
	t = t.replace(AQUI_ESTA, tu ? 'Te comparto' : 'Le comparto')
	if (t.search(DINERO) >= 0) t = t.replace(SUELTO, pesos)
	for (const [a, b] of COMAS) t = t.replace(a, b)
	t = t.replace(/(\$[\d,]+) pesos(?!\p{L})/giu, '$1').replace(/(?<!\p{L})de el día/gu, 'del día')
	const cuerpo = t.replace(/^[¿¡\s]+|[.?!\s]+$/g, ''), minus = s => s[0].toLowerCase() + s.slice(1)
	const cortes = /podría|podrías|por favor|gust[ae]|parece|le sería|te sería|agradecer|disculp|perdón|permít/i.test(cuerpo)
	let m
	// Lo que se pide a secas se vuelve una pregunta amable
	if (!/[?¿]/.test(t)) {
		if (m = new RegExp(`^(?:díga|dí|di)me (${PREGUNTA}) (.+)$`, 'iu').exec(cuerpo)) t = dos(m[2]) ? t : `${me} ${m[1].toLowerCase() === 'si' ? 'confirmar' : 'indicar'} ${m[1].toLowerCase()} ${conFavor(m[2])}?`
		else if (m = /^(?:envíeme|envíame|páseme|pásame|compártame|compárteme|regáleme|regálame) (.+)$/iu.exec(cuerpo)) t = dos(m[1]) ? t : `${me} compartir ${conFavor(m[1])}?`
		else if (m = /^(?:envíe|envía|comparta|comparte|pase|pasa) ((?:(?:la|una|su|tu|el|un|los|sus|tus) )?)((foto|captura|imagen|ubicación|comprobante|recibo|ticket|INE|identificación|estado de cuenta|datos)(?!\p{L}).*)$/iu.exec(cuerpo)) t = dos(m[2]) ? t : `${me} compartir ${conFavor((m[1] || (/^(?:foto|captura|imagen|ubicación)$/i.test(m[3]) ? 'la ' : /^(?:comprobante|recibo|ticket|estado)/i.test(m[3]) ? 'el ' : tu ? 'tu ' : 'su ')) + m[2])}?`
		else if (m = /^(?:deme|dame|déme) ((?:un|su|tu|el|los|la|sus|tus) (?:otro )?(?:número|teléfono|celular|correo|nombre|dirección|domicilio|datos|referencias?|folio|comprobante|ubicación)(?!\p{L}).*)$/iu.exec(cuerpo)) t = dos(m[1]) ? t : `${me} proporcionar ${conFavor(m[1])}?`
		else if (/^(?:avíseme|avísame|confírmeme|confírmame|contésteme|contéstame|llámeme|llámame|espéreme|espérame|deposite|deposita|pague|paga|abone|abona|revise|revisa|vaya|venga|firme|firma|guarde|guarda|busque|busca)(?!\p{L})/iu.test(cuerpo) && !cortes && cuerpo.length < 90) t = conFavor(cuerpo) + '.'
	} else if (!cortes && /^¿[^¿?]+\?$/.test(t.trim()) && !/,/.test(cuerpo)) {
		if (/^me puedes? /i.test(cuerpo)) t = `¿Me podría${tu ? 's' : ''} ${cuerpo.replace(/^me puedes? /i, '')}?`
		else if (/^puedes? /i.test(cuerpo)) t = `¿Podría${tu ? 's' : ''} ${cuerpo.replace(/^puedes? /i, '')}?`
		else if (/^(?:qué pasó|por qué|cómo (?:le|te) fue|qué (?:dijo|le dijeron|te dijeron))(?!\p{L})/iu.test(cuerpo)) t = `${me} comentar ${minus(cuerpo)}?`
		else if (/^(?:cuándo|cuánto|dónde|quién(?! me)|a qué|en qué|qué día|qué fecha|a dónde|para cuándo|con quién|cuál)(?!\p{L})/iu.test(cuerpo)) t = `${me} indicar ${minus(cuerpo)}, por favor?`
		else if (/^(?:ya|sí|siempre sí|hoy sí|todavía|aún|vas? a|recibió|recibiste|pudo|pudiste|depositó|depositaste|pagó|pagaste)(?!\p{L})/iu.test(cuerpo) && cuerpo.split(' ').length < 11 && !/^sí o no/i.test(cuerpo)) t = `${confirma}${minus(cuerpo.replace(/^(?:siempre |hoy )?sí /i, x => /^hoy/i.test(x) ? 'hoy ' : ''))}, por favor?`
	}
	return t.replace(/^([¿¡]?)(\p{Ll})/u, (x, a, b) => a + b.toUpperCase())
}

/** La versión amable de un mensaje ya corregido; igual al que entra si no hay nada que mejorar */
export function suaviza(texto, trato) {
	const tu = (tratoEn(texto) || trato) === 'tu'
	return texto.split('\n').map(l => oraciones(l).map(o => oracion(o, tu)).filter(Boolean).join(' ')).join('\n')
}
