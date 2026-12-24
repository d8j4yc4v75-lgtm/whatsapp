import { db } from './db.js'
import { amountOf, classify, money, promisePart, promisedDate } from './smart.js'
import { arreglado, norm } from './entender.js'
import { esPregunta } from './acentos.js'

// «Qué contestar»: tres respuestas ya redactadas según lo que dijo el cliente. No inventa saldos, fechas ni descuentos:
// solo usa el monto y el día que él mencionó. Cada una es [qué hace, de usted, de tú].

const R = {
	pagado: [
		['Pedir el comprobante', '¡Muchas gracias por avisarme! ¿Me podría compartir su comprobante para registrarlo, por favor?', '¡Muchas gracias por avisarme! ¿Me podrías compartir tu comprobante para registrarlo, por favor?'],
		['Revisar y confirmarle', 'Gracias por avisarme. Reviso que se refleje su pago y, en cuanto aparezca, se lo confirmo.', 'Gracias por avisarme. Reviso que se refleje tu pago y, en cuanto aparezca, te lo confirmo.'],
		['Preguntar monto y fecha', 'Muchas gracias. ¿Me podría indicar el monto y la fecha en que lo realizó para ubicarlo, por favor?', 'Muchas gracias. ¿Me podrías indicar el monto y la fecha en que lo realizaste para ubicarlo, por favor?']
	],
	comprobante: [
		['Confirmar que llegó', '¡Muchas gracias! Recibí su comprobante. En cuanto se refleje el pago, se lo confirmo.', '¡Muchas gracias! Recibí tu comprobante. En cuanto se refleje el pago, te lo confirmo.'],
		['Agradecer el pago', 'Recibido, muchas gracias por su pago. Que tenga excelente día.', 'Recibido, muchas gracias por tu pago. Que tengas excelente día.'],
		['Pedir una foto más clara', 'Muchas gracias. ¿Me podría enviar la foto un poco más clara, donde se vean el folio y la fecha, por favor?', 'Muchas gracias. ¿Me podrías enviar la foto un poco más clara, donde se vean el folio y la fecha, por favor?']
	],
	promesa: [
		['Dejarlo registrado', 'Perfecto, queda registrado su pago{pago}.{datos} Al realizarlo, compártame su comprobante, por favor. ¡Gracias!', 'Perfecto, queda registrado tu pago{pago}.{datos} Al realizarlo, compárteme tu comprobante, por favor. ¡Gracias!'],
		['Confirmar el monto', 'Muy bien, muchas gracias. ¿Me confirma qué cantidad va a cubrir ese día, por favor?', 'Muy bien, muchas gracias. ¿Me confirmas qué cantidad vas a cubrir ese día, por favor?', x => !x.monto],
		['Preguntar la hora', 'Muy bien, muchas gracias. ¿A qué hora aproximadamente realizaría su pago, para estar al pendiente?', 'Muy bien, muchas gracias. ¿A qué hora aproximadamente realizarías tu pago, para estar al pendiente?', x => x.monto],
		['Ofrecer un recordatorio', 'De acuerdo, muchas gracias. Si gusta, le envío un recordatorio ese día para que no se le pase.', 'De acuerdo, muchas gracias. Si gustas, te envío un recordatorio ese día para que no se te pase.']
	],
	seguimiento_pago: [
		['Preguntar el día', 'Gracias por avisarme. ¿Qué día de ese mes le vendría bien realizar su pago?', 'Gracias por avisarme. ¿Qué día de ese mes te vendría bien realizar tu pago?'],
		['Pedir algo antes', 'Lo entiendo. ¿Le sería posible cubrir al menos una parte antes de esa fecha?', 'Lo entiendo. ¿Te sería posible cubrir al menos una parte antes de esa fecha?'],
		['Quedar al pendiente', 'De acuerdo, lo dejo anotado y me comunico con usted en esa fecha. Muchas gracias.', 'De acuerdo, lo dejo anotado y me comunico contigo en esa fecha. Muchas gracias.']
	],
	datos_pago: [
		['Enviar los datos', 'Con gusto. En un momento le comparto los datos para realizar su pago.', 'Con gusto. En un momento te comparto los datos para realizar tu pago.'],
		['Preguntar cómo va a pagar', 'Claro que sí. ¿Su pago sería por transferencia o en efectivo? Así le comparto los datos correctos.', 'Claro que sí. ¿Tu pago sería por transferencia o en efectivo? Así te comparto los datos correctos.'],
		['Preguntar el monto', 'Con gusto se los comparto. ¿Qué cantidad va a cubrir, por favor?', 'Con gusto te los comparto. ¿Qué cantidad vas a cubrir, por favor?']
	],
	saldo: [
		['Revisar su cuenta', 'Con gusto. Permítame un momento para revisar su cuenta y le comparto el detalle.', 'Con gusto. Permíteme un momento para revisar tu cuenta y te comparto el detalle.'],
		['Pedir su nombre', 'Claro que sí. ¿Me podría confirmar su nombre completo para ubicar su cuenta, por favor?', 'Claro que sí. ¿Me podrías confirmar tu nombre completo para ubicar tu cuenta, por favor?'],
		['Ofrecer pagarlo en partes', 'Con gusto le comparto su saldo. Si lo desea, también podemos revisar cómo cubrirlo en partes.', 'Con gusto te comparto tu saldo. Si lo deseas, también podemos revisar cómo cubrirlo en partes.']
	],
	negociar: [
		['Preguntar monto y fecha', 'Claro que sí, podemos revisarlo. ¿Qué cantidad le sería posible cubrir y en qué fecha?', 'Claro que sí, podemos revisarlo. ¿Qué cantidad te sería posible cubrir y en qué fecha?'],
		['Hablar de pagos en partes', 'Podemos revisar si es posible dividirlo en partes. ¿Le resultaría mejor cada semana o cada quincena?', 'Podemos revisar si es posible dividirlo en partes. ¿Te resultaría mejor cada semana o cada quincena?'],
		['Consultar sus opciones', 'Permítame revisar qué opciones hay disponibles para su cuenta y en un momento se las comparto.', 'Permíteme revisar qué opciones hay disponibles para tu cuenta y en un momento te las comparto.']
	],
	sin_dinero: [
		['Preguntar cuánto puede', 'Entiendo su situación. ¿Qué cantidad le sería posible cubrir, aunque sea una parte, y en qué fecha?', 'Entiendo tu situación. ¿Qué cantidad te sería posible cubrir, aunque sea una parte, y en qué fecha?'],
		['Preguntar una fecha', 'Entiendo, gracias por comentármelo. ¿Para qué fecha considera que le sería posible realizar su pago?', 'Entiendo, gracias por comentármelo. ¿Para qué fecha consideras que te sería posible realizar tu pago?'],
		['Buscar pagos más pequeños', 'Entiendo. Podemos revisar pagos más pequeños que se ajusten a sus posibilidades. ¿Le parece bien?', 'Entiendo. Podemos revisar pagos más pequeños que se ajusten a tus posibilidades. ¿Te parece bien?']
	],
	se_niega: [
		['Aclarar con calma', 'Entiendo su postura. Si me lo permite, le comparto el detalle de la cuenta para aclarar cualquier duda.', 'Entiendo tu postura. Si me lo permites, te comparto el detalle de la cuenta para aclarar cualquier duda.'],
		['Preguntar el motivo', 'Entiendo. ¿Me podría comentar el motivo para revisarlo y darle una respuesta?', 'Entiendo. ¿Me podrías comentar el motivo para revisarlo y darte una respuesta?'],
		['Dejar la puerta abierta', 'De acuerdo, lo entiendo. Si más adelante desea revisarlo, quedo a sus órdenes.', 'De acuerdo, lo entiendo. Si más adelante deseas revisarlo, quedo a tus órdenes.']
	],
	molesto: [
		['Disculparse', 'Le ofrezco una disculpa si mis mensajes le causaron alguna molestia. Mi intención es ayudarle a encontrar una solución.', 'Te ofrezco una disculpa si mis mensajes te causaron alguna molestia. Mi intención es ayudarte a encontrar una solución.'],
		['Preguntar a qué hora', 'Lo entiendo y le ofrezco una disculpa. ¿A qué hora le resulta mejor que lo revisemos?', 'Lo entiendo y te ofrezco una disculpa. ¿A qué hora te resulta mejor que lo revisemos?'],
		['Dejarlo para después', 'Lo entiendo. Por hoy no insisto más; quedo a sus órdenes cuando guste revisarlo.', 'Lo entiendo. Por hoy no insisto más; quedo a tus órdenes cuando gustes revisarlo.']
	],
	queja: [
		['Disculparse y revisar', 'Lamento mucho lo ocurrido y le ofrezco una disculpa. Voy a revisar su caso para darle una respuesta.', 'Lamento mucho lo ocurrido y te ofrezco una disculpa. Voy a revisar tu caso para darte una respuesta.'],
		['Preguntar qué pasó', 'Lamento la molestia. ¿Me podría contar qué ocurrió y en qué fecha, para poder revisarlo?', 'Lamento la molestia. ¿Me podrías contar qué ocurrió y en qué fecha, para poder revisarlo?'],
		['Tomar nota', 'Tomo nota de lo que me comenta para que se revise. Le agradezco que me lo haya hecho saber.', 'Tomo nota de lo que me comentas para que se revise. Te agradezco que me lo hayas hecho saber.']
	],
	baja: [
		['Respetar su decisión', 'De acuerdo, tomo nota de su solicitud. Disculpe la molestia y que tenga buen día.', 'De acuerdo, tomo nota de tu solicitud. Disculpa la molestia y que tengas buen día.'],
		['Dejar este contacto', 'Entendido. Si más adelante necesita algo, puede escribirme a este número. Que tenga buen día.', 'Entendido. Si más adelante necesitas algo, puedes escribirme a este número. Que tengas buen día.']
	],
	equivocado: [
		['Disculparse', 'Una disculpa por la molestia. Voy a pedir que se corrija el registro. Que tenga buen día.', 'Una disculpa por la molestia. Voy a pedir que se corrija el registro. Que tengas buen día.'],
		['Preguntar si lo conoce', 'Gracias por avisarme y disculpe la molestia. ¿De casualidad conoce a la persona que busco?', 'Gracias por avisarme y disculpa la molestia. ¿De casualidad conoces a la persona que busco?'],
		['Preguntar desde cuándo', 'Gracias por avisarme. ¿Me podría decir desde cuándo tiene este número, para corregir el registro?', 'Gracias por avisarme. ¿Me podrías decir desde cuándo tienes este número, para corregir el registro?']
	],
	saludo: [
		['Saludar', '{saludo}. ¿En qué le puedo ayudar?', '{saludo}. ¿En qué te puedo ayudar?'],
		['Retomar el pago', '{saludo}, gracias por responder. ¿Me podría confirmar cuándo le sería posible realizar su pago?', '{saludo}, gracias por responder. ¿Me podrías confirmar cuándo te sería posible realizar tu pago?'],
		['Ofrecer una llamada', '{saludo}. ¿Le parece si le llamo para platicarlo con calma?', '{saludo}. ¿Te parece si te llamo para platicarlo con calma?']
	],
	deacuerdo: [
		['Quedar al pendiente', 'Muchas gracias. Quedo al pendiente.', 'Muchas gracias. Quedo al pendiente.'],
		['Confirmar la fecha', 'Perfecto. ¿Me confirma entonces la fecha de su pago, por favor?', 'Perfecto. ¿Me confirmas entonces la fecha de tu pago, por favor?'],
		['Pedir el comprobante', 'Gracias. Al realizar su pago, compártame el comprobante por este medio, por favor.', 'Gracias. Al realizar tu pago, compárteme el comprobante por este medio, por favor.']
	],
	pregunta: [
		['Revisar y responderle', 'Permítame revisarlo y en un momento le confirmo.', 'Permíteme revisarlo y en un momento te confirmo.'],
		['Pedir más detalle', 'Con gusto le ayudo. ¿Me podría dar un poco más de detalle, por favor?', 'Con gusto te ayudo. ¿Me podrías dar un poco más de detalle, por favor?'],
		['Ofrecer una llamada', 'Con gusto se lo explico. ¿Le parece si le llamo?', 'Con gusto te lo explico. ¿Te parece si te llamo?']
	],
	archivo: [
		['Confirmar que llegó', 'Recibido, muchas gracias. Permítame revisarlo.', 'Recibido, muchas gracias. Permíteme revisarlo.'],
		['Preguntar qué es', 'Recibido, gracias. ¿Me podría indicar a qué corresponde, por favor?', 'Recibido, gracias. ¿Me podrías indicar a qué corresponde, por favor?'],
		['Pedir una foto más clara', 'Gracias. ¿Me la podría enviar un poco más clara, por favor?', 'Gracias. ¿Me la podrías enviar un poco más clara, por favor?']
	],
	audio: [
		['Decirle que lo escuchas', 'Permítame escuchar su mensaje y en un momento le respondo.', 'Permíteme escuchar tu mensaje y en un momento te respondo.'],
		['Pedir que lo escriba', 'En este momento no puedo escuchar audios. ¿Me lo podría escribir, por favor?', 'En este momento no puedo escuchar audios. ¿Me lo podrías escribir, por favor?']
	],
	llamada: [
		['Preguntar a qué hora', 'Claro que sí. ¿A qué hora le resulta mejor que le llame?', 'Claro que sí. ¿A qué hora te resulta mejor que te llame?'],
		['Llamarle ahora', 'Con gusto, en un momento le marco. Por favor esté al pendiente de su teléfono.', 'Con gusto, en un momento te marco. Por favor está al pendiente de tu teléfono.'],
		['Seguir por mensaje', 'Si lo prefiere, también podemos revisarlo por este medio. ¿Le parece bien?', 'Si lo prefieres, también podemos revisarlo por este medio. ¿Te parece bien?']
	],
	te_llama: [
		['Quedar al pendiente', 'De acuerdo, quedo al pendiente de su llamada. Muchas gracias.', 'De acuerdo, quedo al pendiente de tu llamada. Muchas gracias.'],
		['Preguntar a qué hora', 'Muy bien, muchas gracias. ¿A qué hora aproximadamente me llamaría, para estar al pendiente?', 'Muy bien, muchas gracias. ¿A qué hora aproximadamente me llamarías, para estar al pendiente?'],
		['Seguir por mensaje', 'De acuerdo. Si se le facilita más, también podemos revisarlo por este medio.', 'De acuerdo. Si se te facilita más, también podemos revisarlo por este medio.']
	],
	ocupado: [
		['Preguntar a qué hora', 'No se preocupe. ¿A qué hora le puedo escribir para revisarlo con calma?', 'No te preocupes. ¿A qué hora te puedo escribir para revisarlo con calma?'],
		['Esperar su respuesta', 'Sin problema. Quedo al pendiente; me responde en cuanto se desocupe, por favor.', 'Sin problema. Quedo al pendiente; me respondes en cuanto te desocupes, por favor.'],
		['Pedir solo la fecha', 'Entiendo, no le quito mucho tiempo. ¿Solo me podría confirmar qué día realizaría su pago?', 'Entiendo, no te quito mucho tiempo. ¿Solo me podrías confirmar qué día realizarías tu pago?']
	],
	quien: [
		['Explicar el motivo', '{saludo}. Le escribo para dar seguimiento a su cuenta. ¿Hablo con el titular?', '{saludo}. Te escribo para dar seguimiento a tu cuenta. ¿Hablo con el titular?'],
		['Pedir su nombre', '{saludo}. Con gusto le explico. ¿Me podría confirmar con quién tengo el gusto, por favor?', '{saludo}. Con gusto te explico. ¿Me podrías confirmar con quién tengo el gusto, por favor?'],
		['Ofrecer una llamada', '{saludo}. Le escribo por un asunto de su cuenta. Si gusta, le llamo para explicárselo.', '{saludo}. Te escribo por un asunto de tu cuenta. Si gustas, te llamo para explicártelo.']
	],
	sin_fecha: [
		['Preguntar qué día', 'Muy bien, gracias por avisarme. ¿Qué día sería aproximadamente, para dejarlo anotado?', 'Muy bien, gracias por avisarme. ¿Qué día sería aproximadamente, para dejarlo anotado?'],
		['Preguntar cuánto', 'De acuerdo, muchas gracias. ¿Qué cantidad le sería posible cubrir en ese momento?', 'De acuerdo, muchas gracias. ¿Qué cantidad te sería posible cubrir en ese momento?'],
		['Pedir algo antes', 'Lo entiendo. ¿Le sería posible cubrir al menos una parte antes de esa fecha?', 'Lo entiendo. ¿Te sería posible cubrir al menos una parte antes de esa fecha?']
	],
	dificil: [
		['Mostrar empatía', 'Lamento mucho lo que me comenta y espero que todo mejore pronto. Cuando le sea posible, revisamos con calma su cuenta.', 'Lamento mucho lo que me comentas y espero que todo mejore pronto. Cuando te sea posible, revisamos con calma tu cuenta.'],
		['Buscar una solución', 'Lamento mucho la situación. Si le parece bien, busquemos juntos una opción que se ajuste a lo que está pasando.', 'Lamento mucho la situación. Si te parece bien, busquemos juntos una opción que se ajuste a lo que estás pasando.'],
		['Dejarlo para después', 'Lamento mucho escucharlo. Hoy no le quito más tiempo; ¿qué día le puedo escribir de nuevo?', 'Lamento mucho escucharlo. Hoy no te quito más tiempo; ¿qué día te puedo escribir de nuevo?']
	],
	pasar: [
		['Confirmar hora y lugar', 'Con gusto. ¿Me podría confirmar el domicilio y a qué hora le puedo encontrar, por favor?', 'Con gusto. ¿Me podrías confirmar el domicilio y a qué hora te puedo encontrar, por favor?'],
		['Preguntar el monto', 'Claro que sí. ¿Qué cantidad va a entregar, para llevar su recibo?', 'Claro que sí. ¿Qué cantidad vas a entregar, para llevar tu recibo?'],
		['Ofrecer un depósito', 'Si se le facilita más, también puede realizarlo por transferencia. ¿Le comparto los datos?', 'Si se te facilita más, también puedes realizarlo por transferencia. ¿Te comparto los datos?']
	],
	otro: [
		['Agradecer', 'Muchas gracias por su respuesta. Quedo al pendiente.', 'Muchas gracias por tu respuesta. Quedo al pendiente.'],
		['Preguntar la fecha de pago', 'Gracias por su mensaje. ¿Me podría indicar cuándo le sería posible realizar su pago?', 'Gracias por tu mensaje. ¿Me podrías indicar cuándo te sería posible realizar tu pago?'],
		['Pedir más detalle', 'Le agradezco que me lo comente. ¿Me podría dar un poco más de detalle, por favor?', 'Te agradezco que me lo comentes. ¿Me podrías dar un poco más de detalle, por favor?']
	],
	silencio: [
		['Dar seguimiento', '{saludo}. ¿Pudo ver mi mensaje anterior? Quedo al pendiente de su respuesta.', '{saludo}. ¿Pudiste ver mi mensaje anterior? Quedo al pendiente de tu respuesta.'],
		['Preguntar la fecha de pago', '{saludo}. ¿Me podría confirmar cuándo le sería posible realizar su pago, por favor?', '{saludo}. ¿Me podrías confirmar cuándo te sería posible realizar tu pago, por favor?'],
		['Ofrecer ayuda', '{saludo}. Le escribo para saber si tiene alguna duda en la que pueda ayudarle.', '{saludo}. Te escribo para saber si tienes alguna duda en la que pueda ayudarte.']
	]
}
const DICE = {
	pagado: 'Dice que ya pagó', comprobante: 'Mandó su comprobante', promesa: 'Dice que va a pagar', seguimiento_pago: 'Dice que paga más adelante', datos_pago: 'Pide los datos para pagar', saldo: 'Pregunta cuánto debe', negociar: 'Quiere llegar a un acuerdo',
	sin_dinero: 'Dice que por ahora no puede pagar', se_niega: 'No quiere pagar', molesto: 'Está molesto', queja: 'Tiene una queja', baja: 'Pide que ya no le escribas', equivocado: 'Dice que el número está equivocado', saludo: 'Te saludó', deacuerdo: 'Está de acuerdo',
	llamada: 'Quiere que le llames', te_llama: 'Dice que te llama', ocupado: 'Dice que está ocupado', quien: 'Pregunta quién eres', sin_fecha: 'Dice que paga más adelante, sin fecha', dificil: 'Te cuenta una situación difícil', pasar: 'Pide que pases por el pago',
	pregunta: 'Te hizo una pregunta', archivo: 'Te mandó un archivo', audio: 'Te mandó un audio', otro: '', silencio: 'No ha contestado tu último mensaje'
}
// Lo que no decide el clasificador: se busca por cómo se dice
const TEMAS = [
	['llamada', /\b(me (puede|podria|puedes|podrias) (marcar|llamar|hablar)|marqueme|llameme|hableme|marcame|llamame|hablame|(puede|puedes|podria|podrias) (marcarme|llamarme|hablarme)|me (marca|llama|marcas|llamas)\b)/],
	['te_llama', /\b(yo )?(le|te|lo) (marco|llamo|hablo|regreso la llamada)\b|\bahorita (marco|llamo)\b/],
	['ocupado', /\b(estoy (trabajando|ocupad[oa]|manejando|en (el trabajo|junta|una junta|clase|el doctor|consulta))|ando (trabajando|ocupad[oa]|manejando)|no puedo (hablar|contestar|atender)|ahorita (no puedo|estoy trabajando|ando trabajando)|al rato (le|te) (contesto|escribo|mando mensaje)|mas tarde (le|te) (contesto|escribo))\b/],
	['quien', /^(quien (es|habla|eres|me escribe|me habla)|de (parte de quien|donde (me )?(habla|escribe|es))|con quien (hablo|tengo el gusto)|quien es (usted|este)|y (usted|tu) quien (es|eres)|para que( soy bueno)?|que (quiere|necesita|se le ofrece|asunto)|de que (es|se trata)|cual es el asunto|disculpe quien (es|habla))\b/],
	['pasar', /\b((puede|puedes|podria|podrias) (pasar|venir)( a mi casa)? por|pase por (el|su|mi) (dinero|pago|abono)|venga por|que pasen por|aqui (lo|la) espero|lo espero en (mi|la) casa)\b/],
	['seguimiento_pago', /\b((el|al|para el|hasta el) (proximo|otro|siguiente) mes|mes que (viene|entra)|a (fin|finales|principios|inicios) de(l)? (mes|ano)|(para|hasta|en) (enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre))\b/],
	['sin_fecha', /\b(cuando|en cuanto|hasta que|apenas|ya que|luego que|nomas que) (yo )?(me )?(cobre|paguen|depositen|pague|tenga|pueda|consiga|salga|caiga|junte|llegue|presten|den)\b|\b(luego|despues|al rato|mas adelante|otro dia|en estos dias|entre semana|un dia de estos|la proxima semana|la otra semana|la semana que (entra|viene)) (le |te |se lo )?(pago|deposito|abono|doy|veo|mando)?\b/]
]
const DIFICIL = /\b(fallecio|fallecimiento|murio|se nos fue|velorio|funeral|luto|hospital|hospitalizad[oa]|internad[oa]|operaron|operacion|cirugia|quimio\w*|cancer|terapia intensiva|accidente|me chocaron|me asaltaron|me robaron|se quemo|se inundo)\b/
const PRIMERO = ['queja', 'baja', 'equivocado', 'se_niega', 'molesto']
const MES = { ene: 'enero', feb: 'febrero', mar: 'marzo', abr: 'abril', may: 'mayo', jun: 'junio', jul: 'julio', ago: 'agosto', sep: 'septiembre', sept: 'septiembre', oct: 'octubre', nov: 'noviembre', dic: 'diciembre' }
const TZ = process.env.TZ_CAMPAIGNS || 'America/Mexico_City'
const saludo = now => { const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' }).format(now)); return h < 12 ? 'Buenos días' : h < 19 ? 'Buenas tardes' : 'Buenas noches' }

/** Los últimos mensajes del chat, del más viejo al más nuevo */
export function ultimos(accountId, jid, n = 16) {
	return db.prepare('SELECT from_me, type, text, ts FROM messages WHERE account_id = ? AND jid = ? AND deleted = 0 AND (from_me = 0 OR status > 0) ORDER BY ts DESC, rowid DESC LIMIT ?').all(accountId, jid, n).reverse()
}

export function sugerencias(mensajes, trato = 'usted', now = Date.now()) {
	const mio = mensajes.findLastIndex(m => m.from_me), suyos = mensajes.slice(mio + 1).slice(-5), ultimo = suyos.at(-1)
	let tema = 'silencio', texto = ''
	if (ultimo) {
		const textos = suyos.map(m => String(m.text || '').trim()).filter(Boolean)
		texto = textos.at(-1) || ''
		const temas = [...textos].reverse().map(t => [classify(t), t]), junto = textos.length > 1 ? classify(textos.join(' ')) : null
		const hit = temas.find(([i]) => PRIMERO.includes(i)) || temas.find(([i]) => i) || [junto, textos.join(' ')]
		const n = norm(arreglado(texto)), foto = suyos.some(m => m.type === 'image' || m.type === 'document')
		const porComo = TEMAS.find(([, re]) => re.test(n))?.[0]
		if (DIFICIL.test(norm(arreglado(textos.join(' ')))) && !['pagado', 'promesa', 'queja'].includes(hit[0])) tema = 'dificil'
		else if (hit[0] && R[hit[0]] && !(hit[0] === 'promesa' && porComo === 'pasar')) { tema = hit[0]; texto = hit[1] }
		else if (porComo) tema = porComo
		else if (!texto) tema = ultimo.type === 'audio' ? 'audio' : 'archivo'
		else if (/^(hola|buen dia|buenos dias|buenas( tardes| noches)?|que tal|si digame|digame|mande)( (hola|buen dia|buenos dias|buenas( tardes| noches)?|que tal))*$/.test(n)) tema = 'saludo'
		else if (/^(ok|okey|oki|si|esta bien|de acuerdo|perfecto|va|sale|gracias|muchas gracias|claro|claro que si|enterad[oa]|listo|ok gracias|si gracias|bueno|muy bien)( (gracias|si|ok|esta bien))*$/.test(n)) tema = 'deacuerdo'
		else if (texto.includes('?') || esPregunta(n.split(' ')) > 0.85) tema = 'pregunta'
		else tema = 'otro'
		if (tema === 'pagado' && (foto || /\b(comprobante|adjunto|ticket)\b/.test(n))) tema = 'comprobante'
	}
	const dato = tema === 'promesa' ? promisePart(texto) || texto : texto
	const monto = tema === 'promesa' ? amountOf(dato) : null, cuando = tema === 'promesa' ? promisedDate(dato)?.text?.replace(/ de (\p{L}+)\.?$/u, (m, x) => ` de ${MES[x] || x}`) : null
	const x = { monto, pago: `${monto ? ' de ' + money(monto) : ''}${cuando ? (cuando === 'hoy' ? ' para hoy' : ` para el ${cuando}`) : ''}`, datos: tema === 'promesa' && classify(texto.replace(dato, ' ')) === 'datos_pago' ? (trato === 'tu' ? ' En un momento te comparto los datos.' : ' En un momento le comparto los datos.') : '', saludo: saludo(now) }
	const opciones = R[tema].filter(o => !o[3] || o[3](x)).slice(0, 3).map(o => ({ titulo: o[0], texto: (trato === 'tu' ? o[2] : o[1]).replace(/\{(\w+)\}/g, (_, k) => x[k] ?? '') }))
	const resumen = tema === 'promesa' ? `Dice que paga${cuando ? (cuando === 'hoy' ? ' hoy' : ` el ${cuando}`) : ''}${monto ? `${cuando ? ',' : ''} ${money(monto)}` : cuando ? '' : ' pronto'}` : DICE[tema]
	return { tema, resumen, cita: ultimo ? (String(ultimo.text || '').trim() || { image: 'Foto', video: 'Video', audio: 'Audio', document: 'Documento', sticker: 'Sticker' }[ultimo.type] || 'Archivo').slice(0, 220) : '', opciones }
}
