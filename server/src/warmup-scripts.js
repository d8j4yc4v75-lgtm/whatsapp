// Guiones, estados y "personalidad" de cada número para el calentamiento

// Número pseudoaleatorio estable entre 0 y 1 (mismo resultado para los mismos datos)
export const hash01 = (...nums) => { let h = 2166136261; for (const n of nums) { h ^= n; h = Math.imul(h, 16777619) } return (h >>> 0) / 4294967296 }

// Guiones 1 a 1: las líneas se alternan entre los dos números (A, B, A, B…).
// {a|b|c} = variantes; opciones vacías ({😅|}) a veces no ponen nada; "||" = dos mensajes seguidos.
// Una línea puede ser multimedia: { media: 'image' | 'audio' | 'location' | 'contact', caption, fallback }.
// when: morning (6–11), lunch (12–16), afternoon (16–20), night (21–2), monday, weekend (vie–dom).
// greets: el guion ya empieza saludando (no se le antepone "Buenas tardes").
export const SCRIPTS = [
	{ greets: true, lines: ['{Hola|Qué onda|Buenas}||¿{cómo vas|cómo estás|qué tal todo}?', '{Bien|Muy bien|Todo bien}, {gracias|aquí andamos}. ¿{Y tú|Tú qué tal}?', '{Bien también|Todo tranquilo|Aquí, trabajando} {😅|🙌|}', '{Qué bueno|Me da gusto|Excelente} {👍|}'] },
	{ when: 'lunch', lines: ['¿Ya {comiste|almorzaste}?', '{Todavía no|Apenas voy|Sí, hace rato} {😂|}', '{Yo tampoco|Yo ya|Igual} jaja, {hoy hay|me tocó} {tacos|pozole|comida corrida|tortas|enchiladas}', '{Qué rico|Se me antojó|Provecho} {🤤|😋|}'] },
	{ lines: ['Oye, ¿{al final|entonces} {quedó|salió} lo {de ayer|del pendiente|que vimos}?', '{Sí, ya quedó|Todavía no, mañana|Ya casi}', '{Va, me avisas|Ok, quedo atento|Perfecto, gracias}', '{Sale|Claro|Va} {👍|}'] },
	{ lines: ['¿{Viste|Supiste} lo del partido {de anoche|del domingo|de ayer}?', '{Sí|Nooo}, {qué partidazo|estuvo malísimo|no lo vi}', '{Jajaja|Neta|No manches}, {a ver el próximo|ni modo}', '{Sí|Ojalá} {⚽|😂|}'] },
	{ lines: ['¿{Cómo está|Qué tal} el {tráfico|clima} {por allá|hoy}?', '{Horrible|Tranquilo|Está lloviendo} {😩|☔|}', '{Igual aquí|Aquí está soleado|Uff} {jaja|}', '{Cuídate|Ni modo|Ánimo} {🙏|}'] },
	{ lines: ['¿{Me pasas|Me mandas} {el número|los datos|la dirección} {cuando puedas|al rato}?', '{Claro|Sí}, {ahorita te lo paso|dame un minuto|en un rato}', '{Gracias|Mil gracias|Va}'] },
	{ when: 'weekend', lines: ['{Feliz|Buen} {fin de semana|viernes} {🎉|🙌|}', '{Igualmente|Gracias, igual}! ¿{Qué planes|Vas a salir}?', '{Nada|Descansar|Ver series} {jaja|😂|}, ¿{y tú|tú}?', '{Igual|Lo mismo}, {a descansar|tranquilo} {😴|}'] },
	{ lines: ['¿{A qué hora|Cuándo} {nos vemos|pasas}?', '{Como a las|Tipo} {5|6|7}, ¿{te parece|va}?', '{Va, perfecto|Sale|Ok}'] },
	{ follow: ['{Perdón, se me pasó|Oye, ¿sí te llegó} {lo que te dije|la foto|el archivo}? {😅|}', '{No te preocupes|Sí, gracias|Ya lo vi}', '{Va|Ok} {👍|}'], lines: ['{Te mando|Ahí te va} {la foto|el archivo|lo que me pediste} {más tarde|al rato}', '{Va, gracias|Ok, sin prisa|Perfecto}'] },
	{ follow: ['¿Siempre {pagaste|alcanzaste a pagar} lo {del recibo|de la luz|del súper}?', '{Sí, ya|Ya quedó, gracias|Ya, ayer}', '{Va|Bien} {👍|}'], lines: ['¿Ya {pagaste|hiciste} {lo de la luz|el súper|lo del recibo}?', '{Sí, ayer|Todavía no, mañana|Ya mero}', '{Ok|Va}, {no se te olvide|cualquier cosa me dices}', '{Sí|Claro} {😅|👍|}'] },
	{ lines: ['{Qué calor|Qué frío} {hace hoy|está haciendo} {🥵|🥶|}', '{Demasiado|Muchísimo|Sí, horrible} {jaja|}', '{Ya quiero que cambie|Ni modo} {😂|}'] },
	{ follow: ['¿Cómo {sigue|ha seguido} {tu familia|tu mamá|todo en tu casa}?', '{Mejor, gracias|Ya mucho mejor|Ahí va, poco a poco} {🙏|}', '{Qué bueno|Me da gusto} {🙌|}'], lines: ['¿Cómo {sigue|está} {tu mamá|tu familia|tu papá}?', '{Mejor, gracias|Bien, gracias por preguntar|Ahí va}', '{Qué bueno|Me alegra} {🙏|}, {saludos|mándale saludos}', '{Gracias|Igual} {🙌|}'] },
	{ lines: ['{Oye|Fíjate} que {vi|me acordé de} {algo chistoso|una cosa curiosa|algo bien curioso} {jaja|😂}', '¿{Qué cosa|De qué}?', '{Luego te cuento|Al rato te digo} {jaja|}', '{Va|Ok, me dejas con la duda} {😂|}'] },
	{ follow: ['¿{Siempre encontraste|Ya encontraste} {a alguien|quién te ayudara|lo que buscabas}?', '{Sí, ya|Todavía no|Ya, gracias por preguntar}', '{Qué bueno|Avísame si necesitas|Va} {👍|}'], lines: ['¿{Conoces|Sabes de} {algún|un} {mecánico|doctor|plomero|electricista} {bueno|de confianza}?', '{Sí, te paso su número|Déjame preguntar|Mmm no, pero pregunto}', '{Gracias|Te lo agradezco}'] },
	{ when: 'morning', greets: true, lines: ['{Buenos días|Buen día} {☀️|}', '{Buenos días|Buen día}! ¿{Cómo amaneciste|Qué tal}?', '{Bien|Con sueño} {jaja|😴|}', '{Igual|Ánimo} {☕|}'] },
	{ when: 'morning', greets: true, lines: ['{Buenos días|Buen día}, ¿{ya desayunaste|ya vas para allá}?', '{Apenas|Ya, gracias|Todavía no} {☕|}', '{Va|Ok}, {buen día|que te vaya bien}'] },
	{ when: 'night', greets: true, lines: ['{Buenas noches|Ya me voy a dormir} {😴|🌙|}', '{Descansa|Buenas noches|Que descanses}', '{Igualmente|Gracias}'] },
	{ when: 'night', lines: ['¿{Todavía no te duermes|Ya te dormiste}?', '{Ya casi|Todavía no} {jaja|😴|}', '{Igual|Yo también ya me voy}, {buenas noches|descansa}'] },
	{ follow: ['¿{Ya la viste|Al final viste} {la serie|la película}?', '{Sí, ya voy a la mitad|Todavía no, este fin|Ya, me encantó} {😄|}', '{Te dije|Luego me cuentas|Va} {jaja|}'], lines: ['¿Ya {viste|empezaste} {la serie|la película} que te dije?', '{Todavía no|Apenas voy empezando|Todavía no, este fin}', '{Tienes que verla|Te va a gustar|Luego me cuentas} {😄|}'] },
	{ lines: ['{Gracias por|Gracias, ya me llegó} {lo de ayer|el paquete|la info}', '{De nada|Con gusto|Para eso estamos} {🙌|}'] },
	{ follow: ['¿{Qué tal estuvo|Cómo estuvo} {la reunión|la comida}?', '{Bien, tranquila|Estuvo buena|Larga jaja}', '{Qué bueno|Ah, va} {😄|}'], lines: ['¿{Vas a ir|Irás} {a la reunión|a la comida} {del sábado|de mañana}?', '{Sí|Creo que sí|No creo}, ¿{tú|y tú}?', '{Yo sí|Todavía no sé}', '{Va, ahí nos vemos|Ok, me avisas}'] },
	{ lines: ['{Ando|Estoy} {en el súper|haciendo mandados|en la calle}, ¿{necesitas algo|se te ofrece algo}?', '{No, gracias|Si ves {pan|leche|tortillas}, tráeme porfa}', '{Va|Sale|Ok} {👍|}'] },
	{ lines: ['¿{Tienes un minuto|Puedes hablar}?', '{Sí, dime|Ahorita sí, ¿qué pasó?|Dame 5 minutos, ¿qué pasó?}', '{Nada grave|Luego te marco|Era para ver lo de mañana}, {al rato hablamos|no te preocupes}', '{Va|Ok, al rato} {👍|}'] },
	{ lines: ['{Ya llegué|Ya estoy en casa} {🙌|}', '{Qué bueno|Perfecto}, {descansa|me avisas cualquier cosa}'] },
	{ when: 'monday', lines: ['{Ya es lunes|Otra vez lunes} {😩|😴|}', '{Ni me digas|No me recuerdes|Ánimo} {jaja|😂|}', '{A darle|Ni modo, a trabajar} {💪|}'] },
	{ lines: ['¿{Tienes|Traes} {cargador|cable} {de iPhone|tipo C}?', '{Sí, ¿lo necesitas?|Creo que sí, ¿lo necesitas?}', '{Sí porfa|No, ya conseguí, gracias|Al rato, ahorita no}', '{Va|Ok} {👍|}'] },
	{ follow: ['¿{Cómo te fue|Qué tal te fue} {con el trámite|en el banco|con lo que tenías que hacer}?', '{Bien, ya quedó|Un rollo, pero ya quedó|Mal, hay que regresar} {😅|}', '{Qué bueno|Uff|Ni modo} {jaja|}'], lines: ['{Mañana|El lunes} {tengo que|hay que} {ir al banco|pasar al centro|hacer un trámite}, ¿{me acompañas|vas a ir}?', '{Sí, ¿a qué hora?|Depende de la hora, ¿a qué hora?}', '{Temprano|Como a las 10|En la tarde}', '{Va|Ok, me avisas} {👍|}'] },
	{ lines: ['{Se me olvidó|Ya no me acordé de} {decirte|comentarte} lo {de mañana|del sábado} {😅|}', '¿{Qué pasó|Qué cosa}?', '{Que siempre sí|Que se movió para otro día|Que al final no}', '{Ah, ok|Va, gracias por avisar|Entendido}'] },
	{ greets: true, lines: ['{Buenas|Hola}, ¿{todo bien|cómo va el día}?', '{Todo bien|Pesado pero bien|Tranquilo}, ¿{y tú|tú}?', '{Igual|Bien, gracias} {🙌|}'] },
	{ lines: ['¿{Ya viste|Viste} el precio de {la gasolina|el gas|las tortillas|el aguacate}?', '{Sí, carísimo|No manches, ¿subió otra vez?|Ni me digas}', '{Todo sube|Así está todo} {😩|}'] },
	{ when: 'afternoon', lines: ['¿Qué {vas a hacer|haces} {hoy en la noche|al rato}?', '{Nada|Descansar|Ver una peli}, ¿{por?|qué pasó?}', '{Para ver si salíamos|Nada, era pregunta} {jaja|}', '{Va, luego vemos|Otro día} {👍|}'] },
	{ when: 'afternoon', lines: ['¿{Sigues en el trabajo|Ya saliste}?', '{Todavía no|Ya mero|Ya, voy en camino}', '{Va|Ok}, {con cuidado|avísame cuando llegues}'] },
	{ lines: ['¿Ya {llegaste|estás en tu casa}?', '{Ya|Todavía no, ya casi|Sí, hace rato}', '{Va|Ok}, {avísame|cuídate}'] },
	{ lines: ['{Ando sin pila|Estoy que no puedo} {hoy|jaja}', '{¿Mucho trabajo?|¿Mucha chamba?|¿Y eso? ¿Mucho trabajo?}', '{Sí, bastante|Un montón} {😩|}', '{Ánimo|Ya mero es fin de semana} {💪|}'] },
	{ lines: ['¿{Sabes|Supiste} si {mañana|el lunes} {abren|trabajan} {los bancos|las oficinas}?', '{Creo que sí|No sé, déjame ver|Sí, normal}', '{Gracias|Va, gracias}'] },
	{ lines: ['{Mira|Oye}, {me acordé de ti|me pasó algo chistoso} {jaja|😂}', '{Jajaja|Jaja} ¿{qué pasó|por?} {😂|}', '{Luego te cuento bien|Al rato te platico} {jaja|}'] },
	{ lines: ['¿{Me puedes|Puedes} marcar {cuando puedas|al rato}?', '{Sí, en 10 min|Ahorita no puedo, en un rato|Va}', '{Ok|Gracias}'] },
	{ weight: 0.25, lines: ['{Feliz cumpleaños|Felicidades}!! {🎂|🎉|🥳}', '{Muchas gracias|Gracias}!! {❤️|🙌|}'] },
	// ---- Con fotos, notas de voz, ubicación y contactos ----
	{ lines: ['¿Me {mandas|pasas} la foto {de ayer|que tomaste|que me dijiste}?', { media: 'image', caption: '{Ahí va|Esta|Mira|}', fallback: '{Ahorita te la mando|Al rato te la paso}' }, '{Qué bonita|Gracias|Salió bien|Quedó padre} {😍|🙌|👌|}'] },
	{ lines: [{ media: 'image', caption: '{Mira|Ve esto|Jaja mira} {😂|👀|}', fallback: '{Ahorita te mando una foto|Te debo una foto} {jaja|}' }, '{Jajaja|Qué buena|Nooo} {😂|🤣|}', '{Verdad|Jaja sí} {😂|}'] },
	{ lines: ['{Te mandé un audio|Escucha el audio cuando puedas}', { media: 'audio', fallback: '{Va, ahorita lo escucho|Ok, al rato lo oigo}' }, '{Ok|Va|Entendido}, {gracias|ahí te aviso}'] },
	{ lines: [{ media: 'audio', fallback: '{Oye, luego te marco|Te marco al rato}' }, '{Jaja va|Ok, ahorita lo veo|Va, gracias|Sale}', '{👍|Va}'] },
	{ lines: ['¿{Dónde estás|Dónde quedamos|Me pasas la ubicación}?', { media: 'location', fallback: '{En el centro|Ya casi llego|Aquí en la casa}' }, '{Va, voy para allá|Ok, llego en 15|Perfecto, gracias} {🚗|👍|}'] },
	{ lines: ['¿{Me pasas|Tienes} el número {del que me dijiste|de tu primo|de la señora}?', { media: 'contact', fallback: '{Ahorita te lo paso|Déjame buscarlo}' }, '{Gracias|Mil gracias|Va, le marco} {🙏|}'] }
]

// Charlas en el grupo de tus números: cada línea la dice alguien distinto al anterior
export const GROUP_SCRIPTS = [
	{ lines: ['{Buenos días|Buen día} {a todos|familia|gente} {☀️|}', '{Buenos días|Buen día} {🙌|☕|}', '{Buen día|Igualmente} {👋|}'] },
	{ lines: ['¿{Quién va|Quiénes van} {el sábado|mañana|al rato}?', '{Yo sí|Yo voy|Cuenten conmigo}', '{Yo no puedo|Yo creo que sí|A mí me falta ver}', '{Va|Ok}, {luego confirmamos|ahí nos vemos} {👍|}'] },
	{ lines: ['{Feliz fin de semana|Feliz viernes} {🎉|🍻|}', '{Igualmente|Igual} {🙌|}', '{Descansen|A disfrutar} {😎|}'], when: 'weekend' },
	{ lines: ['{Ya llegué|Ya estoy aquí} {🙌|}', '{Qué bueno|Perfecto}', '{Va|Ok} {👍|}'] },
	{ lines: ['¿{Alguien sabe|Saben} si {mañana hay|habrá} {clases|servicio|tráfico}?', '{Creo que sí|Ni idea|Yo escuché que no}', '{Yo también escuché eso|Hay que checar}', '{Gracias|Va, gracias} {🙏|}'] },
	{ lines: ['{Jajaja|Jaja} {miren esto|vean} {😂|🤣|}', '{Jajaja|Nooo} {😂|}', '{Jaja qué buena|Qué risa} {🤣|}'] },
	{ lines: ['{Buenas noches|Me voy a dormir} {😴|🌙|}', '{Descansen|Buenas noches}', '{Bonita noche|Igualmente} {🌙|}'], when: 'night' }
]
export const GROUP_NAMES = ['Familia 🏡', 'Los de siempre', 'Primos', 'Amigos ⚽', 'La banda', 'Compas', 'Equipo 💪', 'Vecinos']

// Estados (historias) de texto
export const STORY_TEXTS = [
	'{Buenos días|Buen día} {☀️|🌤️|} {Bendiciones|Excelente día} {🙏|}',
	'{Feliz|Bonito} {lunes|inicio de semana} {💪|}',
	'{Feliz viernes|Por fin viernes} {🎉|🙌|}',
	'{Agradecido|Agradecida} {por un día más|con la vida} {🙏|❤️|}',
	'{A darle con todo|Trabajando} {💪|🔥|}',
	'{Qué bonito día|Qué día tan bonito} {☀️|😊|}',
	'{Domingo de descanso|Domingo familiar} {😌|🏡|}',
	'{Todo pasa por algo|Paso a paso} {✨|🙏|}',
	'{Café y a trabajar|Primero el café} {☕|}'
]
export const STORY_COLORS = ['#128C7E', '#25D366', '#34B7F1', '#7C5CFF', '#FF6B6B', '#F4A261', '#2A9D8F', '#E76F51', '#264653']

// Info del perfil que cada número cambia de vez en cuando
export const ABOUTS = ['Disponible', 'Ocupado', 'En el trabajo', 'Solo urgencias', 'En el gym 💪', 'Batería baja 🔋', 'Durmiendo 😴', 'Hoy no hay mañana', 'Todo pasa por algo ✨',
	'Dios es bueno 🙏', 'Trabajando 💼', 'En camino 🚗', 'Fin de semana 🎉', 'Café ☕', 'Con mi familia ❤️', 'Paso a pasito', 'Viviendo 🙌', 'No hay mal que dure 100 años', '...', 'Aquí andamos']
// Mensajes "equivocados" que se borran para todos
export const WRONG = ['¿Ya llegaste?', 'Te veo en 10', 'Mándame la lista porfa', 'Ya salí', '¿Compraste lo que te dije?', 'Voy para allá', 'Ok mañana te paso', '¿A qué hora era?']
export const WRONG_SORRY = ['{Perdón|Sorry}, era para otra persona {😅|}', 'Me equivoqué de chat {jaja|😅}', '{Ups|Perdón}, no era para ti {jaja|}']
export const LATE_SORRY = '{{Perdón|Una disculpa|Sorry|Ay, perdón}, {apenas vi tu mensaje|no había visto tu mensaje|hasta ahorita vi tu mensaje|se me pasó contestarte|no había agarrado el cel}|{Perdón|Sorry}, andaba {en la calle|manejando|en una junta|sin pila}|Uy, apenas lo veo} {😅|🙏|}||'
// Charlas sobre llamadas perdidas (WhatsApp no deja hacer llamadas desde aquí)
export const CALL_SCRIPTS = [
	{ lines: ['{Te marqué|Te llamé} hace rato, ¿{todo bien|andas en algo}?', '{Perdón|Sorry}, {no lo escuché|estaba manejando|traía el cel en silencio} {😅|}. ¿{Qué pasó|Qué ocupabas}?', '{Nada grave|Era para lo de mañana|Ya lo resolví}, {luego te cuento|al rato hablamos}', '{Va|Ok} {👍|}'] },
	{ lines: ['{Tengo una llamada perdida tuya|Vi que me marcaste}, ¿{qué pasó|todo bien}?', '{Sí, ya no es nada, gracias|Ah sí, ya quedó, gracias|Era para preguntarte algo, pero ya lo resolví}', '{Ok|Va|Ah, ok}, {cualquier cosa me dices|aquí ando} {👍|}'] },
	{ lines: ['¿{Puedo marcarte|Te puedo llamar} {en un rato|al rato|más tarde}?', '{Sí, márcame como en 20|Ahorita no puedo, mejor en la tarde|Claro}', '{Va|Ok}, {te marco|luego te marco} {👍|}'] }
]
export const REACTS = ['👍', '❤️', '😂', '🙌', '👌', '🔥', '😅', '🙏']
export const GREET = { morning: '{Buenos días|Buen día}', afternoon: '{Buenas tardes|Buenas}', night: '{Buenas noches|Buenas}' }
export const CONTACT_NAMES = ['Juan', 'Carlos', 'Luis', 'Miguel', 'Jorge', 'Ana', 'María', 'Laura', 'Sofía', 'Lupita', 'Don Pepe', 'Sra. Rosa', 'Toño', 'Paco']

// Convierte texto de "Guiones propios": cada charla separada por una línea en blanco, una línea por mensaje
export function parseCustom(text) {
	const out = []
	for (const block of String(text || '').split(/\r?\n\s*\r?\n/)) {
		const lines = block.split(/\r?\n/).map(l => l.trim().slice(0, 300)).filter(Boolean)
		if (lines.length >= 2) out.push({ lines: lines.slice(0, 10), custom: true })
		if (out.length >= 60) break
	}
	return out
}

// ---- Personalidad: cada número escribe a su manera (estable para siempre) ----
// Cada rasgo con su propio sorteo bien revuelto (con el hash de arriba salían casi iguales: un número era «todo
// informal» y otro «todo formal»)
const mix = (...nums) => {
	let h = 0x9e3779b9
	for (const n of nums) { h = Math.imul(h ^ (Number(n) >>> 0), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16 }
	return (h >>> 0) / 4294967296
}
const LAUGHS = ['jaja', 'jajaja', 'jajaj', 'jsjs', 'JAJAJA', 'jeje', 'jajajaja', 'jajsjs', 'ajajaja']
// Sus palabras de siempre: unos dicen «Va», otros «Sale» u «Ok»; unos «¿Neta?», otros «¿A poco?»
const OK_W = [['Va', 24], ['Sale', 18], ['Ok', 22], ['Okey', 7], ['Okis', 4], ['Sip', 4], ['Va va', 4], ['Ok ok', 3], ['Va que va', 3], ['Órale', 3]]
const YES_W = [['Sí', 44], ['Sip', 10], ['Sii', 10], ['Simón', 5], ['Aja', 8], ['Sí sí', 6], ['Claro', 10]]
const THX_W = [['Gracias', 48], ['Mil gracias', 12], ['Muchas gracias', 10], ['Grax', 5], ['Graciaas', 7], ['Gracias!!', 8]]
const WOW_W = [['¿Neta?', 40], ['¿En serio?', 35], ['¿A poco?', 25]]
const WOWX_W = [['No manches', 65], ['No inventes', 35]]
const GOOD_W = [['qué bien', 40], ['qué bueno', 25], ['qué padre', 20], ['qué chido', 15]]
// Emojis favoritos: de cada familia usa casi siempre el mismo (unos 😂 y otros 🤣; 👍 o 👌; con tono de piel o sin)
const EMO_FAM = [['😂', '🤣', '😆', '😹'], ['👍', '👌', '🙌', '✌️', '👍🏻', '👍🏽'], ['❤️', '🥰', '😘', '💕', '😍', '🫶'], ['😩', '😔', '😞', '🥺', '😢', '😫'], ['🙏', '🙏🏻', '🙏🏽', '🤗'], ['😊', '☺️', '😁', '🙂', '😃'], ['😅', '😬', '🙈']]
const wpick = (list, x) => { let r = x * list.reduce((n, [, w]) => n + w, 0); for (const [v, w] of list) { r -= w; if (r <= 0) return v } return list[0][0] }
export function persona(id) {
	const r = k => mix(id, k)
	const cm = r(33), mk = r(36)
	return {
		laugh: LAUGHS[Math.floor(r(11) * LAUGHS.length)],
		lower: r(12) < 0.3, // empieza en minúscula
		noAccent: r(13) < 0.3, // no pone acentos
		noInvQ: r(14) < 0.6, // no usa ¿ ni ¡ (casi nadie los escribe en el celular)
		emoji: r(15) < 0.15 ? 0.1 + r(40) * 0.2 : Math.min(1, 0.35 + r(41) * 0.9), // qué tanto usa emojis (algunos casi nada)
		abbrev: r(16) < 0.3, // q, xq, tmb, porfa, ntp
		speed: 120 + r(17) * 150, // ms por letra al escribir (de 4 a 8 letras por segundo, como en el celular)
		dropPeriod: r(18) < 0.6,
		pace: 0.6 + r(19) * 0.9, // qué tan rápido contesta (menos = más rápido)
		typos: 0.015 + r(20) * 0.05, // qué tan seguido se equivoca al escribir
		ok: wpick(OK_W, r(21)), yes: wpick(YES_W, r(22)), thx: wpick(THX_W, r(23)), wow: wpick(WOW_W, r(24)), wowx: wpick(WOWX_W, r(27)), good: wpick(GOOD_W, r(25)),
		same: 0.65 + r(26) * 0.3, // qué tanto repite sus palabras (nadie dice siempre lo mismo)
		emo: EMO_FAM.map((f, i) => f[Math.floor(r(50 + i) * f.length)]),
		emoRep: r(31) < 0.35 ? 0.15 + r(32) * 0.35 : 0, // 😂😂😂
		commas: cm < 0.45 ? 0 : cm < 0.8 ? 1 : 2, // 0 = casi no pone comas, 1 = no después de «Ah», «Sí», «Va»…, 2 = sí las pone
		elong: r(34) < 0.4 ? 0.12 + r(35) * 0.3 : 0, // «holaaa», «siii», «graciaas»
		marks: mk < 0.14 ? 2 : mk < 0.3 ? 0 : 1, // 2 = «??» y «!!», 0 = ni el signo de pregunta
		tail: r(37) < 0.35 ? 0.04 + r(38) * 0.08 : 0, // termina frases con «jaja»
		burst: 0.1 + r(39) * 0.5 // manda «Oye» y lo demás en otro mensaje
	}
}
const EMOJI = /\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*/gu
const ACC = { á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u', Á: 'A', É: 'E', Í: 'I', Ó: 'O', Ú: 'U' }
const bare = e => e.replace(/[\uFE0F\u{1F3FB}-\u{1F3FF}]/gu, '')
const FAM_OF = new Map()
EMO_FAM.forEach((f, i) => f.forEach(e => FAM_OF.set(bare(e), i)))
const word = s => new RegExp(`(?<![\\p{L}\\p{N}])(?:${s})(?![\\p{L}\\p{N}])`, 'iu')
// Copia si empezaba con mayúscula o no
const capLike = (src, w) => w.replace(/^([¿¡]?)(\p{L})/u, (m, a, b) => a + (/^[¿¡]?\p{Lu}/u.test(src) ? b.toUpperCase() : b.toLowerCase()))
// Solo si lo que sigue es un signo, un emoji o el final: «Va, gracias» cambia, «Va a llover» no
const END = '(?=\\s*(?:[,.!?…]|$|\\p{Extended_Pictographic}))'
const OK_RE = new RegExp(`^(?:va|sale|ok|okey|okis)${END}`, 'iu')
const YES_RE = new RegExp(`^s[ií]${END}`, 'iu')
const THX_RE = new RegExp(`(?<![\\p{L}])(?:muchas gracias|mil gracias|gracias)${END}`, 'iu')
const WOW_RE = /^¡?¿(?:neta|en serio|a poco)\?!?(?![\p{L}])/iu
const WOWX_RE = /^(?:no manches|no inventes)(?![\p{L}])/iu
const GOOD_RE = /(?<![\p{L}])qué (?:bien|bueno|padre|chido)(?![\p{L}])/iu
const INTERJ = /(^|\s)(ah|oh|sí|si|no|va|sale|ok|okey|bueno|oye|pues|hola|uy|ay|ya|claro|gracias|órale|sip|aja|uff|mmm|ándale|híjole|jaja\p{L}*)\s*,\s/giu
const SAD = /murió|falleci|hospital|enferm|triste|susto|duele|dolor|accidente|robaron|choc|temblor|sismo|operaci|urgencias|presión|pésame|velorio|lastim|doctor|médic|medicina|reposo|bronquitis|gripa|fiebre|tos\b|muela|cl[ií]nica|estudios|😩|😔|😢|🥺|😞|😫|😰|🙏/iu
const ELONG = /(?<![\p{L}])(hola|holi|s[ií]|no|gracias|bye|buenas|ándale|nada|claro|va|sale)(?=\s*[!?.,]*\s*(?:\p{Extended_Pictographic}|$))/iu
export function styleText(text, p) {
	if (!p) return text
	let t = String(text)
	const sad = SAD.test(t)
	t = t.replace(/(?<![\p{L}])(ja){2,}j?(?![\p{L}])/giu, () => p.laugh)
	// Sus palabras de siempre (casi siempre: nadie es 100% igual)
	const own = () => Math.random() < (p.same ?? 0.8)
	if (p.wow && own()) t = t.replace(WOW_RE, m => capLike(m, /!/.test(m) ? `¡${p.wow}!` : p.wow))
	if (p.wowx && own()) t = t.replace(WOWX_RE, m => capLike(m, p.wowx))
	if (p.good && own()) t = t.replace(GOOD_RE, m => capLike(m, p.good))
	if (p.ok && own()) t = t.replace(OK_RE, m => capLike(m, p.ok))
	if (p.yes && own()) t = t.replace(YES_RE, m => capLike(m, p.yes))
	if (p.thx && own()) t = t.replace(THX_RE, m => capLike(m, p.thx))
	// Emojis: unos casi no usan; los que sí, casi siempre los mismos
	const stripped = t.replace(EMOJI, m => (Math.random() < p.emoji ? m : ''))
	if (stripped.replace(/\s/g, '')) t = stripped // si solo era un emoji, se queda
	if (p.emo) {
		t = t.replace(EMOJI, m => {
			const f = FAM_OF.get(bare(m))
			let e = f != null && Math.random() < 0.8 ? p.emo[f] : m
			if (p.emoRep && (f === 0 || f === 2) && Math.random() < p.emoRep) e = e.repeat(Math.random() < 0.6 ? 2 : 3)
			return e
		})
	}
	if (p.noInvQ) t = t.replace(/[¿¡]/g, '')
	if (p.abbrev) {
		t = t.replace(/\btambién\b/gi, 'tmb').replace(/\bporque\b/gi, 'xq').replace(/\bpor favor\b/gi, 'porfa')
			.replace(/\bque\b/g, m => (Math.random() < 0.5 ? 'q' : m))
			.replace(word('no te preocupes'), m => (Math.random() < 0.6 ? 'ntp' : m))
			.replace(word('pues'), m => (Math.random() < 0.4 ? 'ps' : m))
			.replace(word('te quiero mucho'), 'tqm')
			.replace(word('mensaje'), m => (Math.random() < 0.4 ? 'msj' : m))
	}
	// Comas: casi nadie las pone en el chat
	if (p.commas === 0) t = t.replace(/,\s+/g, ' ')
	else if (p.commas === 1) t = t.replace(INTERJ, '$1$2 ')
	if (p.marks === 2) t = t.replace(/([?!])(?=\s*(?:\p{Extended_Pictographic}|$))/u, '$1$1')
	else if (p.marks === 0 && p.noInvQ) t = t.replace(/\?(?=\s*(?:\p{Extended_Pictographic}|$))/u, '')
	// «Holaaa», «siii», «graciaas» (en mensajes cortos)
	if (p.elong && t.length <= 18 && Math.random() < p.elong) {
		t = t.replace(ELONG, w => {
			const b = w.replace(/í/g, 'i')
			const n = 1 + Math.floor(Math.random() * 2)
			return /s$/i.test(b) && b.length > 2 ? b.slice(0, -1) + b.slice(-2, -1).repeat(n) + b.slice(-1) : b + b.slice(-1).repeat(n)
		})
	}
	// A veces cierra con su risa («ya voy jaja»), nunca en algo triste
	if (p.tail && !sad && t.length >= 8 && !/\?|(ja|je|js){2}|😂|🤣/i.test(t) && Math.random() < p.tail) {
		const m = t.match(/(\s*(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\uFE0F|\u200D)+)$/u)
		t = m ? `${t.slice(0, m.index).trimEnd()} ${p.laugh}${m[1]}` : `${t.replace(/[.!]$/, '')} ${p.laugh}`
	}
	if (p.noAccent) t = t.replace(/[áéíóúÁÉÍÓÚ]/g, c => ACC[c])
	if (p.lower) t = t.replace(/^([¿¡]?)(\p{Lu})/u, (m, a, b) => a + b.toLowerCase())
	if (p.dropPeriod) t = t.replace(/\.$/, '')
	return t.replace(/([?!]),/g, '$1').replace(/[ \t]+/g, ' ').replace(/ +([,.!?])/g, '$1').trim() || text
}
// «Oye, ¿ya viste…?» → «Oye» + «¿Ya viste…?» en dos mensajes (como escribe mucha gente)
const BURST = /^(oye|mira|ah|bueno|hola|holaa|qué onda|ey|pues|uy|ay|no manches|no inventes|fíjate|buenas|buen día|buenos días|buenas tardes|buenas noches)((?:\s+\p{Lu}\p{Ll}+)?)\s*,\s*(\S.{11,})$/iu
export function burstSplit(t, p) {
	const m = BURST.exec(String(t))
	if (!m || !(Math.random() < (p?.burst ?? 0))) return [t]
	return [m[1] + m[2], m[3].replace(/^([¿¡]?)(\p{Ll})/u, (x, a, b) => a + b.toUpperCase())]
}
