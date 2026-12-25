import { ABREV, arregla, existe, plano, formas } from './palabras.js'
import { acentua, esPregunta } from './acentos.js'

// Corrige lo que escribes sin cambiar tus palabras: faltas, abreviaturas, acentos según el contexto, signos y mayúsculas.
// Es instantáneo y se hace aquí mismo. La versión mejor redactada la escribe la IA propia (ia.js).

// Lo que no se toca: enlaces, correos, códigos y cifras
const PROTECTED = /`[^`\n]+`|(?:https?:\/\/|www\.)[^\s<>]+|\b[\w-]+(?:\.[\w-]+)+\/[^\s<>]*|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\{\w*\}|\{\{\w+\}\}|\b\d{1,2}(?:[:.]\d{2})?\s?[ap]\.?\s?m\b\.?|[$#@]?\b[\p{L}\d_-]*\d(?:[\p{L}\d_-]|[.,:/](?=\d))*/giu
const SOLO_CLIENTE = new Set(['ocupo', 'cuanta', 'trans', 'sem', 'asia', 'echo']) // en tus mensajes estas sí pueden ir así
const keepCase = (src, out) => src.length > 1 && src === src.toUpperCase() ? out.toUpperCase() : /^\p{Lu}/u.test(src) ? out[0].toUpperCase() + out.slice(1) : out
const ASK = /^(que|como|cuando|donde|adonde|cuanto|cuanta|cuantos|cuantas|quien|quienes|cual|cuales)$/
const NOMBRES = /^(don|doña|señora?|señorita|lic|licenciad[oa]|ing|ingenier[oa]|dra?|doctora?|arq|prof|sr|sra|srta|joven|hermano|hermana)$/i

/** Juntas y separaciones que no se ven palabra por palabra */
const FRASES = [
	[/\bhaber (?=(si|cuando|cu[aá]ndo|qu[eé]|c[oó]mo|d[ií]game|dime)\b)/gi, 'a ver '],
	[/\b(no|ya|me|te|le|les|lo|la|los|las|se|nos|que|nunca|usted|todav[ií]a|a[uú]n|si|s[ií]) a (?=\p{L}+(?:ado|ido|dicho|hecho|visto|puesto|escrito|vuelto|roto|abierto)\b)/giu, '$1 ha '],
	[/\b(no|ya|me|te|le|les|lo|la|los|las|se|yo|nunca) e (?=\p{L}+(?:ado|ido|dicho|hecho|visto|puesto|escrito|vuelto)\b)/giu, '$1 he '],
	[/\b(voy|vas|va|vamos|van|iba|iban) (?=(hacer|pagar|mandar|depositar|llamar|marcar|poder|tener|ir|dar|ver|estar|abonar|hablar|esperar|venir)\b)/gi, '$1 a '],
	[/\b(?:hay|ay) (?=(le|les|te|lo|la|los|las|se|nos) (?!(?:hay|va|van)\b))/gi, 'ahí '],
	[/\ba el (?=(?!\p{Lu})\p{L})/gu, 'al '], [/\bde el (?=(banco|d[ií]a|mes|pago|dep[oó]sito|cr[eé]dito|sistema|n[uú]mero|convenio|saldo|adeudo|se[ñn]or|cliente|titular|contrato|pr[eé]stamo|monto|total|trabajo|resto|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|a[ñn]o|recibo|ticket|comprobante|atraso|acuerdo|abono|descuento|gerente|jefe|due[ñn]o)\b)/gi, 'del '],
	[/\bpor que (?=(ya|no se|es|est[aá]|si no|sino|luego|despu[eé]s)\b)/gi, 'porque '],
	[/\b(otra|una|tal|cada|alguna|esta|[uú]ltima|primera|segunda|en|rara|a la) ves(?! que\b)\b/gi, '$1 vez'], [/\baveces\b/gi, 'a veces'],
	[/\bi (?=\p{L})/g, 'y '], [/\bde acuerdo a\b/gi, 'de acuerdo con'], [/\balomejor\b/gi, 'a lo mejor'], [/\btalve[sz]\b/gi, 'tal vez'], [/\bderrepente\b/gi, 'de repente'], [/\balmenos\b/gi, 'al menos'], [/\bhaiga\b/gi, 'haya'], [/\bhaigan\b/gi, 'hayan']
].map(([re, por]) => [new RegExp(re.source.replaceAll('\\b', '(?:(?<!\\p{L})(?=\\p{L})|(?<=\\p{L})(?!\\p{L}))'), 'u' + re.flags.replace('u', '')), por])   // \b no cuenta los acentos: «compartiría el» daba «compartiríal»

// Nombres de persona (los que además son otra palabra solo cuentan después de «señor», «hola»…) y nombres propios de siempre
export const PILA = new Set(`aaron abigail abraham adalberto adela adolfo agustina aida alan aldo alexis alicia alondra amalia amelia anahi andrea anel angelica anselmo arely ariadna ariel arnulfo aracely artemio aurelio aurelia axel bernardo berta bertha brayan bruno camila camilo candelaria carlota carolina catalina cayetano cecilia celia celso clemente cleotilde damian dario delfina delfino diego dionisio edgar edith efren eleazar eleuterio eliseo eloisa elsa elvia elvira emanuel emilia emiliano emilio emma enriqueta epifanio erasmo erendira eric erick erika ernestina esteban estefania esther eugenia eugenio eulalia eusebio eva evangelina evaristo evelia evelyn ezequiel fatima faustino fausto federico fermin fidel filiberto flavio florencio florentino fortino francisca genaro georgina gilberto giovanni gisela gregorio griselda guillermina heriberto herlinda hermelinda herminia higinio hilario hilda homero horacio humberto ignacia ileana imelda irene irving isaac isabela isaias isidro itzel jacinto jacobo jacqueline janet jaqueline jeronimo jonathan joselyn josue juanita julieta juliana julia justino karen katia kevin lamberto lazaro leobardo leonardo leonel leonor leopoldo lidia liliana lilia lizbeth lorenza lorenzo lourdes luciano lucila lucina lucrecia luisa macario manuela marcela marcelino marcelo margarito mariano maricruz maritza marlene martina mateo matilde mauricio mauro maximino mayra melissa micaela minerva mirna mireya misael moises monserrat nadia nahum narciso natalia nataly nereida nicolasa noe noemi nora norberto octavio odilon olivia omar orlando osvaldo pamela paola pascual patricio paulina paula petra porfirio priscila rafaela ramiro ramona raymundo reinaldo rene reyna roberta rodrigo rolando romualdo ronaldo rosalba rosalia rosalinda rosalva rosaura rosendo roxana rufino ruth sabino sabrina samuel saul selene serafin severiano silvestre silviano simona sonia tadeo tania teofilo teodoro tiburcio tobias ubaldo ulises uriel valentina valeria vanessa vicente victorina virginia viviana wendy wilfrido ximena yadira yamileth yanet yaneth yazmin yesenia yessica yuliana zaira zenaida zoila juan jose luis carlos jorge pedro miguel antonio francisco manuel javier fernando ricardo eduardo roberto alejandro sergio raul arturo gerardo hector oscar mario rafael enrique ruben alberto alfredo armando gustavo guillermo marcos david daniel jesus martin ramon salvador jaime ernesto ignacio pablo andres felipe gabriel adrian ivan hugo victor cesar rodolfo rogelio agustin alfonso abel ismael saul omar edgar erick diego emilio esteban gilberto gonzalo leonardo lorenzo moises noe octavio orlando rene rodrigo samuel santiago sebastian tomas ulises vicente xavier
	maria guadalupe juana margarita veronica patricia leticia martha marta alejandra elizabeth silvia yolanda teresa ana carmen laura sandra claudia monica gabriela araceli irma rosario lorena adriana maricela beatriz susana cristina karla karina brenda diana fernanda daniela mariana jessica fabiola miriam ofelia josefina elena gloria graciela isabel lucia magdalena maribel marisol nancy olga raquel rebeca rocio sofia sonia veronica virginia xochitl yesenia liliana lourdes eva elvira ester estela francisca irene julia lidia luisa micaela`.split(/\s+/))
export const PILA2 = new Set('clara alba perla iris santa roman modesto placido urbano marcial marina estela amparo azucena dalia esmeralda jazmin natividad roque vidal regina florencia lucio beto pepe paco lupe lupita chuy toño nacho memo lalo quique kike paty lety gaby vero ceci mary chela tere nando rafa moy poncho pancho charly licha malena tony sandy susi yola lola chayo rosa angel luz paz esperanza consuelo mercedes dolores socorro alma flor blanca pilar victoria angeles soledad concepcion refugio trinidad domingo leon franco delia nieves aurora reyes cruz santos marco julio norma'.split(' '))
const PROPIOS = { elektra: 'Elektra', coppel: 'Coppel', oxxo: 'OXXO', bbva: 'BBVA', bancomer: 'Bancomer', banorte: 'Banorte', santander: 'Santander', banamex: 'Banamex', citibanamex: 'Citibanamex', hsbc: 'HSBC', scotiabank: 'Scotiabank', azteca: 'Azteca', walmart: 'Walmart', bodega: 'bodega', liverpool: 'Liverpool', telcel: 'Telcel', mexico: 'México', infonavit: 'Infonavit', imss: 'IMSS', ine: 'INE', curp: 'CURP', rfc: 'RFC', pdf: 'PDF', clabe: 'CLABE', spei: 'SPEI', whatsapp: 'WhatsApp', facebook: 'Facebook', google: 'Google' }
// Apellidos comunes: con mayúscula y acento cuando van después de un nombre («juan perez»)
export const APELLIDOS = new Map(`García Martínez Hernández López González Pérez Rodríguez Sánchez Ramírez Fernández Flores Gómez Morales Vázquez Vásquez Jiménez Torres Díaz Gutiérrez Ruiz Mendoza Aguilar Ortiz Moreno Castillo Romero Álvarez Méndez Chávez Rivera Juárez Ramos Domínguez Herrera Medina Castro Vargas Guzmán Velázquez Rojas Contreras Salazar Luna Ortega Guerrero Santiago Estrada Bautista Cortés Soto Alvarado Espinoza Espinosa Lara Ávila Ríos Cervantes Silva Delgado Vega Márquez Sandoval Carrillo León Mejía Solís Rosas Ibarra Valdez Núñez Campos Santos Camacho Navarro Peña Maldonado Rosales Acosta Miranda Trejo Cabrera Valencia Nava Castañeda Pacheco Robles Molina Rangel Fuentes Huerta Meza Aguirre Cárdenas Orozco Padilla Ayala Salas Valenzuela Zúñiga Ochoa Salinas Mora Tapia Serrano Durán Olvera Macías Zamora Calderón Arellano Suárez Barrera Zavala Villegas Gallegos Lozano Galván Figueroa Beltrán Villanueva Sosa Andrade Velasco Arias Marín Garza Ponce Esquivel Pineda Alonso Palacios Trujillo Rocha Rubio Bernal Benítez Escobar Galindo Cuevas Osorio Carmona Montoya Reyes Cruz`.split(' ').map(a => [plano(a), a]))
const CON_ACENTO = new Map('José Raúl Héctor Óscar Rubén Jesús Martín Ramón Andrés Adrián Iván Víctor Agustín Joaquín César Ángel Sofía Rocío Lucía María Mónica Verónica Angélica Inés Belén Néstor Julián Fabián Sebastián Tomás Nicolás Moisés Benjamín Germán Hernán Simón Valentín Efraín Matías Elías Álvaro Félix Noé Ángela Ángeles Concepción Asunción Araceli'.split(' ').map(a => [plano(a), a]))
const nombrePropio = w => w === w.toLowerCase() && CON_ACENTO.get(plano(w)) || conMayuscula(w)
const conMayuscula = w => w[0].toUpperCase() + w.slice(1)
const SALUDO = /^(\s*[¿¡]?(?:hola|buen d[ií]a|buenos d[ií]as|buenas tardes|buenas noches|buenas|buen[oa]s? (?:d[ií]as?|tardes?|noches?)|oiga|oye|disculpe|disculpa|gracias|muchas gracias)[,.]?\s+)((?:(?:don|do[ñn]a|se[ñn]or|se[ñn]ora|se[ñn]orita|lic|licenciado|licenciada)\s+)?\p{L}+(?:\s+\p{L}+)?)(?=\s+\p{L}|\s*[,.?!]|$)/iu
/** «hola juan como estas» → «Hola, Juan, ¿cómo estás?» */
function saludoConNombre(t, nombres) {
	const esNombre = w => nombres.has(plano(w)) || PILA.has(plano(w))
	t = t.replace(SALUDO, (m, hola, resto) => {
		const p = resto.split(/\s+/), trato = /^(don|do[ñn]a|se[ñn]or|se[ñn]ora|se[ñn]orita|lic|licenciad[oa])$/i.test(p[0]), a = trato ? 1 : 0, quien = []
		for (let i = a; i < p.length && (esNombre(p[i]) || (i === a && PILA2.has(plano(p[i])) && (trato || !/^(de|del|a|al|para|por|el|la|le|te)$/i.test(p[i + 1] || '')))); i++) quien.push(nombrePropio(p[i]))
		if (!quien.length && !trato) return m
		const n = a + quien.length, sigue = p.slice(n).join(' ')
		return hola.replace(/[,.]?\s+$/, ', ') + [...p.slice(0, a), ...quien].join(' ') + (sigue || /^\s+\p{L}/u.test(t.slice(m.length)) ? ',' : '') + (sigue ? ' ' + sigue : '')
	})
	return t.replace(/^(.{0,40}?)(?:,\s*|\s+|^)¿?(c[oó]mo (?:est[aá]s?|has estado|ha estado|le va|te va|amaneci[oó]|amaneciste)|qu[eé] tal)(?:\s*[?,.]\s*|\s+(?=\p{L})|$)/iu, (m, a, c, i, todo) => !SALUDO.test(a + ' x') && !/^\s*$/.test(a) && !/^(hola|buen)/i.test(a) ? m
		: `${a.replace(/[,.]$/, '')}${a.trim() ? ', ' : ''}¿${keepCase(c, c.toLowerCase().replace(/^como/, 'cómo').replace(/^que/, 'qué').replace(/esta(s?)$/, 'está$1').replace('amanecio', 'amaneció'))}?${todo.length > m.length ? ' ' : ''}`)
}

function arreglaPalabras(texto, nombres) {
	const todoMayus = texto === texto.toUpperCase() && /\p{Lu}{3}/u.test(texto)
	let i = 0, fin = -1
	return texto.replace(/\p{L}+/gu, (w, en) => {
		const low = w.toLowerCase(), pl = plano(low), sigueNombre = en === fin + 1 && texto[fin] === ' ' && APELLIDOS.has(pl)
		if (sigueNombre || nombres.has(pl) || PILA.has(pl) || (PILA2.has(pl) && NOMBRES.test(texto.slice(0, en).trim().split(/\s+/).at(-1)?.replace('\u0004', '') || ''))) fin = en + w.length
		if (sigueNombre && w === low) return APELLIDOS.get(pl)
		const previa = texto.slice(0, en).trim().split(/\s+/).at(-1) || ''
		if (w === low && APELLIDOS.has(pl) && (/^(?:lic|ing|dra?|arq|prof|av|calle)\u0004?$/iu.test(previa) || /^(?:señora?|señorita|sra?|srta|don|doña|licenciad[oa]|ingenier[oa]|doctora?)$/iu.test(previa) || (NOMBRES.test(previa) && !existe(low)))) { fin = en + w.length; return APELLIDOS.get(pl) }
		if (w === low && low.length > 2 && /^(?:av|col)\u0004$/iu.test(previa) && !/^(?:de|del|la|las|los|el|san|santa)$/.test(low)) return nombrePropio(arregla(w))
		const primera = !i++ || /[.!?¿¡:\n]\s*$/.test(texto.slice(0, en))
		if (nombres.has(plano(low)) || (PILA.has(plano(low)) && low === w)) return w === low ? nombrePropio(w) : w
		if (Object.hasOwn(PROPIOS, low)) return todoMayus ? w : PROPIOS[low]
		// Una palabra con mayúscula a media frase que no existe es un nombre
		if (!todoMayus && !primera && /^\p{Lu}/u.test(w) && !Object.hasOwn(ABREV, low) && !existe(low)) return w
		if (NOMBRES.test(texto.slice(0, en).trim().split(/\s+/).at(-1)?.replace('\u0004', '') || '') && (PILA2.has(plano(low)) || (/^(?:que|ya|no|y|le|me|se|la|el|los|de|si|sí|buen\p{L}*|como|cómo|por|para|va|en|hoy|su|tiene|puede)$/u.test(low) ? false : /^do[nñ]a?$/i.test(texto.slice(0, en).trim().split(/\s+/).at(-1)) || !existe(low) && !Object.hasOwn(ABREV, low)))) return nombrePropio(w)
		if (Object.hasOwn(ABREV, low) && SOLO_CLIENTE.has(low)) return w
		const r = arregla(w)
		return r === low ? w : keepCase(w, r)
	})
}

const oraciones = line => line.match(/[^.!?…]+[.!?…]*|[.!?…]+/g) || [line]
const sueltas = s => [...s.matchAll(/\p{L}+|\d+/gu)]

// Así empieza una pregunta aunque no traiga signos
const EMPIEZA = /^(?:c[oó]mo (?:le (?:hag|hac|puedo)|quedamos|hacemos|hago|puedo|gusta|prefiere|quiere|quieres|va a|vas a)[^,]*$|(?:a|en|de|para|desde|hasta) d[oó]nde |(?:(?:a|en|de|para|desde|hasta|con) )?(?:qu[eé] (?:d[ií]a|hora|fecha|banco|cantidad|monto|tienda|sucursal|parte|n[uú]mero)|cu[aá]nt[oa]s?|cu[aá]l|qui[eé]n(?:es)?) (?!antes|corresponda|quiera|guste))/
const RECLAMO = /^si mejor |^qu[eé] pas[oó] (?:con|que)|^(?:ya|s[ií]) (?:pudo|pudiste|revis[oó]|revisaste|vio|viste|ley[oó]|le[ií]ste|junt[oó]|juntaste|consigui[oó]|conseguiste|decidi[oó]|decidiste|pens[oó]|pensaste|chec[oó]|checaste) |^me (?:regala|permite|hace (?:el|un) favor|har[ií]a|podr[ií]a)s? |^por ?que (?:no )?(?:me (?:bloque|colg|cuelg|dej|ignor|contest|respond|avis|dij|pag)|ha |has |pag[aó]|contest|respond)/
function arreglaOracion(s, seguido, literales = []) {
	// Los números van apartados como \0n\0: para decidir acentos cuenta el número de verdad
	const deVerdad = (m, t) => t[m.index - 1] === '\u0000' ? /\d+/.exec(literales[+m[0]])?.[0] || m[0] : m[0].toLowerCase()
	const lead = s.match(/^\s*/)[0]
	let body = s.slice(lead.length)
	if (!body) return s
	body = body.replace(/^(hola|oye|oiga|mire|mira|disculpa|disculpe|perd[oó]n|buen d[ií]a|buenos d[ií]as|buenas tardes|buenas noches)\s+(?=\p{L})/iu, (m, a) => /^(mire|mira|perd[oó]n|disculp\w+)$/i.test(a) && /^(el|la|lo|que|por)\s/i.test(body.slice(m.length)) ? m : `${a}, `)
	if (/^(mire|diga|oiga)\b/i.test(body)) body = body.replace(/^(mire|diga|oiga)(?=,|\s)/i, m => m + '\u0001')
	const cola = body.match(/[.!?…]+\s*$/)?.[0] || '', final = cola.trim()
	let palabras = sueltas(body), pregunta = final.includes('?') || body.includes('¿')
	let saludo = /^(?:(?:hola|oye|oiga|buen d[ií]a|buenos d[ií]as|buenas tardes|buenas noches|disculpe|disculpa|mire|mira|perd[oó]n|entonces|pero|y|bueno|ok|o sea)\u0001?(?:,\s*|\s+(?=[\p{L}])))+(?<!(?:^|[, ])y )/iu.exec(body)?.[0].length || 0
	if (saludo) saludo += /^(?:(?:señora?|señorita|don|doña|lic\p{L}*) )?\p{Lu}\p{L}+(?: \p{Lu}\p{L}+)?,\s*/u.exec(body.slice(saludo))?.[0].length || 0
	if (!pregunta && !/[!…]/.test(final) && final !== '...' && !/^si [^,]+, (?:le|te|ya|yo|se|no) /i.test(body)) {
		const p = palabras.filter(m => m.index >= saludo).map(m => deVerdad(m, body))
		const p1 = p[0] === 'y' ? p.slice(1) : p, dice = p1.join(' ')
		if (p1.length > 1 && p.length < 16 && (Math.max(esPregunta(p), esPregunta(p1)) > (EMPIEZA.test(dice) ? 0.4 : 0.88) || RECLAMO.test(dice))) { pregunta = true; body = body.slice(0, body.length - cola.length) + '?' }
	}
	// Los acentos se deciden con la frase completa; lo que ya trae acento se respeta
	palabras = sueltas(body)
	const nuevas = acentua(palabras.map(m => deVerdad(m, body)), pregunta, palabras.map(m => /[áéíóúñ]/i.test(m[0]) || /\d/.test(m[0]) || /\u0000/.test(body[m.index - 1] || '') || body[m.index + m[0].length] === '\u0001'))
	for (let i = palabras.length - 1; i >= 0; i--) {
		if (/\d/.test(palabras[i][0])) continue
		const m = palabras[i], n = keepCase(m[0], nuevas[i])
		if (n !== m[0]) body = body.slice(0, m.index) + n + body.slice(m.index + m[0].length)
	}
	for (const [re, por] of YA_ACENTO) body = body.replace(re, por)
	if (pregunta && !body.includes('¿') && /\?/.test(body)) {
		// La pregunta empieza después del saludo, o en el interrogativo que va después de una coma
		let at = saludo
		const aQuien = /^(?:(?:[Mm]i )?(?:[Aa]mig[oa]s?|[Jj]ef[ea]|[Cc]ompa(?:dre)?|[Cc]omadre|[Vv]ecin[oa]|[Jj]oven|[Pp]atr[oó]n|[Pp]atrona|[Ss]e[ñn]or(?:a|ita)?|[Dd]on|[Dd]o[ñn]a)(?: \p{Lu}\p{L}+){0,2}|\p{Lu}\p{Ll}+(?: \p{Lu}\p{Ll}+)?(?!, [^?]*(?:,| o )[^?]*\?)), (?=\p{L})/u.exec(body.slice(at))
		if (aQuien) at += aQuien[0].length
		for (const m of body.matchAll(/,\s*(por qu[eé]|\p{L}+)/giu)) if (ASK.test(plano(m[1])) || /^por qu/i.test(m[1])) { at = m.index + m[0].length - m[1].length; break }
		body = body.slice(0, at) + '¿' + body.slice(at)
	} else if (/^[^?]*!/.test(final) && !body.includes('¡') && final.includes('!')) body = body.slice(0, saludo) + '¡' + body.slice(saludo)
	body = body.replace(/¿\s*(por qu[eé]|porqu[eé]|\p{L}+)/giu, (m, w) => /^por\s?qu/i.test(w) ? '¿' + keepCase(w, 'por qué') : ASK.test(plano(w)) ? '¿' + keepCase(w, INTERROGA[plano(w)]) : '¿' + w)
	if (!seguido) body = body.replace(/^([¿¡]?)(\p{Ll})/u, (m, p, c) => p + c.toUpperCase())
	return lead + body.replace('\u0001', '')
}
// Acentos que se saben por las palabras de junto
const YA_ACENTO = [
	[/(?<!\p{L})(le|te|les|nos|me) falto(?!\p{L}| al respeto)/giu, '$1 faltó'],
	[/(?<!\p{L})(me|te|le|nos|se lo|se la) rechazo(?!\p{L})/giu, '$1 rechazó'],
	[/(?<!\p{L})([éÉ]l) depósito(?!\p{L})/gu, '$1 depositó'], [/^(¿?)depósito (?=(?:completo|algo|todo) o )/iu, (m, a) => a + (/D/.test(m) ? 'D' : 'd') + 'epositó '], [/^(¿?por ?qu[eé] (?:no )?me (?:bloque|dej|ignor|contest|avis|deposit|pag|cort|colg))o(?!\p{L})/iu, '$1ó'],
	[/(?<!\p{L})(cuando|en cuanto|hasta que|para que|antes de que|despu[eé]s de que) ((?:(?:me|lo|la|le|se|nos|te|ya|usted) )*)(pagu|deposit|liquid|abon|realic|confirm|firm|junt|cobr|termin)é(?!\p{L})/giu, '$1 $2$3e'],
	[/(?<!\p{L})no sé (?=(?:me|le|te|les|nos|preocupe|deje|vaya|olvide|atrase|apure|moleste|enoje|espere|confíe|quede|pase|tarde|vale|puede|pudo|ha|había|hizo|haga|refleja|reflejó|registró|recibió|encuentra)(?!\p{L}))/giu, m => m.replace('é', 'e')],
	[/(?<=[úu]ltima vez (?:solo |nada m[aá]s |nom[aá]s )?(?:me )?)(pag|deposit|abon|mand)o(?!\p{L})/giu, '$1ó'], [/(?<=(?:anotado|registrado|apuntado) )qué(?= (?:son|es|fue|fueron|debe|falta)(?!\p{L}))/giu, 'que'], [/(?<!\p{L})([Dd])é(me|le|nos|les)(?!\p{L})/gu, '$1e$2'],
	[/(?<=(?:que|cuando|cuanto) se )(\p{L}+)é(?!\p{L})/giu, (m, a) => a.length < 3 ? m : `${a}e`], [/(?<=(?:que|cuando|cuanto) )quedé(?= \p{L}+[ai]d[oa])/giu, 'quede'],
	[/^(\p{L}{2,})é(?= [^.?!]* y (?:m[aá]nd|env[ií]|p[aá]s|comp[aá]rt|av[ií]s|conf[ií]rm|gu[aá]rd)\p{L}+(?:me|l[oa])(?!\p{L}))/iu, '$1e'],
	[/(?<!\p{L}|que )(ya (?:le|les|te|lo|la|los|las|se lo|se la) )(\p{L}{2,}e)(?= \p{L}|[.,]|$)/giu, (m, a, b) => { const f = formas(b); return f.includes(b) && f.includes(b.slice(0, -1) + 'é') ? a + b.slice(0, -1) + 'é' : m }],
	[/(?<!\p{L})con gustó(?!\p{L})/giu, 'con gusto'], [/(?<=(?:tengo|tenga|tiene|tienes|tenemos|ten) )presenté(?!\p{L})/giu, 'presente'], [/(?<=cuando )llegué(?= (?:pregunt|me |av[ií]s|dig|p[ií]d|busqu))/giu, 'llegue'],
	[/(?<=(?:^|, |\. |yo |ahorita |momento |rato )(?:lo|la|los|las|le|les|te|se lo|se la) )(revis|busc|cancel|consult|verific|investig|chec|anot|registr)ó(?=[^.?!]* y (?:le|te|se l[oa]) (?:confirmo|aviso|digo|mando|env[ií]o|marco|paso|escribo|llamo|comento|informo|comparto))/giu, '$1o'],
	[/(?<!(?:a|con|para|de|por|que a) )(?<!\p{L})(usted|[ÉéEe]lla|[Éé]l|su (?:espos[oa]|herman[oa]|hij[oa]|mam[aá]|pap[aá]|jef[ea]|aval)) ((?:(?:ya|no|me|se|nos|nunca|solo|tambi[eé]n|s[ií]) )*)(\p{L}{2,}o)(?!\p{L})/gu, (m, a, b, c) => { const x = c.slice(0, -1) + 'ó', f = formas(c); return f.includes(c) && f.includes(x) ? `${a} ${b}${x}` : m }],
	[/(?<!\p{L})(se (?:(?:me|te|le|nos) (?=(?:pas|olvid|atras|venc|junt|acab|termin|complic|quem|cerr|borr)))?)(\p{L}{2,}o)(?!\p{L})/giu, (m, a, c) => { const x = c.slice(0, -1) + 'ó', f = formas(c); return f.includes(c) && f.includes(x) ? a + x : m }],
	[/(?<!\p{L})((?:lo que |que )?(?:le|te|les|se l[oa]s?) )(\p{L}{2,}e)(?= (?:ayer|antier|anoche|hace (?:rato|un|una|dos|tres|\u0000)|la (?:semana|vez|quincena) pasada|el (?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|mes|d[ií]a) pasado)(?!\p{L}))/giu, (m, a, c) => { const x = c.slice(0, -1) + 'é', f = formas(c); return f.includes(c) && f.includes(x) ? a + x : m }],
	[/(?<!\p{L})((?:para que|que (?:no )?se (?:le|te|me|nos)) (?:(?:no|ya|se|le|te|me|nos|lo|la|les) )*)(\p{L}{2,})é(?!\p{L})/giu, (m, a, c) => c.length < 2 ? m : `${a}${c}e`],
	[/(?<!\p{L})([Ee])sta (?=(?:me |le |te |se |lo |la )?\p{L}{2,}(?:ando|iendo|yendo)(?!\p{L}))/gu, '$1stá '], [/(?<=^|[.,;] )([Éé])l (?=(?:del?|que) )/gu, (m, a) => (a === 'É' ? 'El ' : 'el ')],
	[/ignoré(?= (?:el|este|mi|los|estos) (?:mensaje|aviso|recordatorio)s?)/giu, m => m.replace('é', 'e')], [/(?<= y )si (?=(?:le|te|me|nos|se l[oa]) \p{L}+(?:ó|aron|ieron)(?!\p{L}))/gu, 'sí '],
	[/(?<!\p{L})([Éé])l (?=\u0000|\d|(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|d[ií]a|mes|pago|dep[oó]sito|banco|recibo|ticket|saldo|sistema|convenio|n[uú]mero|comprobante|descuento|resto|total|monto)(?!\p{L}))/gu, (m, a) => (a === 'É' ? 'El ' : 'el ')],
	[/((?:expli|dig|dij|dic|decir|s[eé]|sab|ver|ense[ñn]|indi)\p{L}*(?: [^,.?!]{1,20})?) como (?=(?!ayer)\p{L}{2,}[aei]r(?:l[oa]s?|le|se)?(?!\p{L}))/giu, '$1 cómo '],
	[/(?<=para que (?:ya |usted |todo )?)este (?=(?:\p{L}+[ai]d[oa]|al|tranquil[oa]|bien|list[oa]|en|a)(?!\p{L}))/giu, 'esté '],
	[/^sí(?= (?:puedes?|gustas?|quieres?|alcanzas?), )/iu, 'si'], [/^consulte(?= con (?:el|la|mi) (?:gerente|jef[ea]|supervisora?|licenciad[oa]|encargad[oa]|tienda|empresa|financiera|direcci[oó]n))/iu, 'Consulté'], [/(?<=ya no )viva(?= (?:aqu[ií]|ah[ií]|en|con)(?!\p{L}))/iu, 'vive'], [/^cuánto antes/iu, m => m.replace('á', 'a')], [/^[Hh]ay (?=(?:disculp\p{L}+|perd[oó]n\p{L}*|dios|se[ñn]or\p{L}*|no puede ser)(?!\p{L}))/u, 'Ay, '],
	[/ o (cuando|donde|como|cuanto|cuanta|cuantos|cuantas|quien|cual)\?$/iu, (m, a) => ` o ${INTERROGA[a.toLowerCase()]}?`],
	[/((?:dice|dijo|dicen|dijeron|creo|parece) que) si(?=(?: (?:te|le|se|l[oa]s?|hay|nos|me|no))*(?: \p{L}+){1,3}[.!]?$|[.!]?$)/iu, (m, a) => `${a} sí`],
	[/^sí (?=(?:me |le |te |nos |no )?(?:puede|paga|deposita|abona|liquida|quiere|gusta|tiene|necesita|cumple)s? [^.?!¿]{3,} (?:le|te|se|ya|nos) \p{L}+)/iu, m => m[0] + 'i '],
	[/(^|[,¿] ?)si (?=(?:me |nos )?(?:va|vas|puede|puedes|pudo|pudiste|recibi[oó]|recibiste|podr[aá]s?) [^,]*\?|(?:le|te) lleg(?:ó|aron)[^,]*\?)/iu, (m, a) => a + (/\p{Lu}/u.test(m) ? 'Sí ' : 'sí ')],
	[/(\p{L}+,?) sí (?=(?:quieres?|gustas?|prefieres?)[.!?]*$)/iu, (m, a) => /^(?:que|yo|usted|t[uú]|[eé]l|ella|ellos|pero|no|ahora|eso|esto)$/i.test(a) ? m : `${a} si `],
	[/(?<!\p{L})(aqu[ií]|nosotros|yo|eso|ese|ahora|esta vez) si (?=(?:le|te|lo|la|los|se|nos|les|puedo|podemos|tenemos|tengo|cumpl\p{L}+) )/giu, '$1 sí '],
	[/(?<!\p{L})(dig[oa]|dice|dicen|dime|d[ií]game|sé|sabe|sabes|explico|explique|aviso|indico|indique|confirm[ae]|confirmo|pregunto|pregunte|checo|ver|vemos|veo) (cual|cuales|quien|quienes|cuanto|cuanta|cuantos|cuantas|donde)(?!\p{L})/giu, (m, a, b) => `${a} ${INTERROGA[b.toLowerCase()]}`],
	[/(?<!\p{L})(d[ií]game|dime|me (?:dices?|digas?|avisas?|confirmas?)|av[ií]seme|av[ií]same) que (?=(?:d[ií]a|hora|fecha|banco|n[uú]mero|cantidad|tienda|sucursal)(?!\p{L}))/giu, '$1 qué '], [/^a quién (?=corresponda)/iu, 'A quien '],
	[/((?:agradecer|gustar|pedir|encantar)[ií]a (?:mucho )?que (?:(?:no|me|le|lo|la|te|se|nos|les|usted) )*\p{L}+[aei]r)á(s|n)?(?!\p{L})/giu, '$1a$2'],
	[/(?<=(?:^|[^\p{L}¿])para )cuándo(?= (?:ya )?(?:le |te |me |se )?(?:pueda|puedas|quiera|quieras|guste|gustes|tenga|tengas|salga|cobre|llegue|regrese|termine|reciba|sea|est[eé]|haya)(?!\p{L}))/giu, 'cuando'],
	[/^usé (?=(?:la|el|esa|ese|esta|este|su) (?:mism[oa]|referencia|cuenta|n[uú]mero|liga|link|clave|ficha|recibo|c[oó]digo)(?!\p{L}))/iu, 'Use ']
]
// Comas y puntos que casi nadie pone al escribir de prisa
const QUE = 'si|cu[aá]ndo|cu[aá]nto|d[oó]nde|c[oó]mo|qu[eé]|qui[eé]n|a qu[eé]|en qu[eé]|cu[aá]l'
const CORTES = [
	[/^(¿?con qui[eé]n hablo)(?=[.?]*$)/iu, '$1\u0001'],
	[/^([^¿?]{6,}?[\p{L}\u0000]),? ((?:tienes?|me (?:regalas?|das?|permites?)) un (?:minut\p{L}+|moment\p{L}+|segund\p{L}+))\.?$/iu, (m, a, b) => /(?:^|\s)(?:si|cuando|que|no|ya|y|o|pero|usted|t[uú])$/iu.test(a) ? m : `${a}. ¿${conMayuscula(b)}?`],
	[/^([^¿?]{4,}?[\p{L}\u0000]),? (felicidades|felicitaciones|bendiciones|que (?:tengas?|pases?|est[eé]s?|descanses?) (?:un |una |muy )?(?:buen|bonit|excelent|lind|feliz|bien)[^,.]{0,20}|que (?:le|te) vaya (?:muy )?bien)[.!]?$/iu, (m, a, b) => /(?:^|\s)(?:espero|deseo|para|deseamos|esperamos|y|ojal[aá]|con|sin)$/iu.test(a) ? m : `${a}. ${conMayuscula(b)}.`],
	[/(\p{L}{3,}|\u0000) (?=por eso )/giu, (m, a) => /^(?:que|pero|porque|entonces|y|es|fue|ser[aá]|solo|nom[aá]s|justo|precisamente)$/iu.test(a) ? m : `${a}, `],
	[/^(¿?me (?:puede|podr[ií]a)s? (?:mandar|enviar|pasar|reenviar|compartir|dar|tomar)[^,.?¿]{3,40}?),? ((?:se ve|no se (?:ve|alcanza|lee)|sale|no me lleg[oó]|est[aá] (?:borros|cortad|incomplet))[^.?¿]*)[.?]?$/iu, (m, a, b) => /(?:^|\s)(?:que|donde|porque|si|como|cuando|pero|ya)$/iu.test(a) ? m : `¿${conMayuscula(a.replace('¿', ''))}? ${conMayuscula(b)}`],
	[/(\p{L}{3,}) (?=fue (?:un error|error m[ií]o|mi error|sin querer|por error)[.!]?$)/iu, (m, a) => /^(?:que|eso|esto|porque|pero|si|no|ya|creo|solo|todo|tambi[eé]n)$/iu.test(a) ? m : `${a}, `],
	[/^(no es [^,.?¿]{3,30}?),? (es (?:para|por|solo|un|una) )/iu, '$1, $2'], [/^((?:h?ay,? )?(?:disculp[ea]|perd[oó]n(?:e|a)?)),? (?=me (?:equivoqu|confund))/iu, '$1, '],
	[/^(qu[eé] bueno que [^,.?¿]{3,30}?) (?=ya me (?:ten|hab)[ií]a )/iu, '$1, '],
	[/^por favor (?=\p{L}{2,}(?:me|le|l[oa]|se|te)l?[oa]?s? )/iu, 'Por favor, '],
	[/^(si no (?:me |nos |l[oa] )?(?:responde|contesta|paga|deposita|confirma|avisa|marca|manda)s? (?:antes|hoy|ma[ñn]ana|en)[^,.?¿]{0,25}?) (?=(?:l[oa] pierde|se (?:pierde|vence|cancela|va|le)|ya (?:no|se)|pierde|le va|te va) ?)/iu, '$1, '],
	[/^([^¿?]{8,}?[\p{L}\u0000]),? (me l[oa]s? (?:puedes?|podr[ií]as?|escribes?|mandas?|env[ií]as?|reenv[ií]as?|repites?|pasas?|compartes?|confirmas?|explicas?)(?: [^¿?.,]{1,25})?)[.?]?$/iu, (m, a, b) => /(?:^|\s)(?:si|que|cuando|no|ya|usted|t[uú]|[eé]l|ella|cu[aá]ndo|qui[eé]n|c[oó]mo|y|o|pero|quien|donde)$/iu.test(a) || /(?:^|\s)(?:si|cuando|qui[eé]n|cu[aá]ndo)(?:\s|$)/iu.test(a) ? m : `${a}, ¿${b}?`],
	[/^(qu[eé] pas[oó] con [^.?!¿]+?),? (no (?:l[oa]s? (?:veo|encuentro)|me (?:aparece|ha llegado|lleg[oó])|aparece|ha ca[ií]do)[^?]*)$/iu, (m, a, b) => `¿Q${a.slice(1)}? N${b.slice(1)}`],
	[/(\p{L}{3,}|\u0000) (?=(?:ya no (?:hay|le puedo|te puedo|se puede|puedo)|despu[eé]s ya|luego ya|no son \u0000|est[aá] mal (?:ese|esa|el|la)|use (?:el|la|ese|esa|este|esta) ))/giu, (m, a) => /^(?:que|pero|porque|entonces|y|o|si|sí|cuando|como|por|para|eso|esto|usted|mes|semana|ella|cuenta|recibo|dice|dijo|creo)$/iu.test(a) ? m : `${a}, `],
	[/(no son \u0000\d+\u0000) (?=son \u0000)/giu, '$1, '],
	[/((?:cuenta|tarjeta|clabe|n[uú]mero|referencia|folio|celular|tel[eé]fono|whatsapp|correo)[^.,?¿]*?\u0000\d+\u0000(?: \u0000\d+\u0000)*),? (?=(?:deposite|deposita|pague|paga|abone|abona|transfiera|transfiere|m[aá]rqueme|m[aá]rcame|ll[aá]meme|ll[aá]mame|m[aá]ndeme|m[aá]ndame|av[ií]seme|av[ií]same|me (?:manda|avisa|marca|confirma)s?|cualquier (?:duda|cosa))(?!\p{L}))/giu, '$1. '],
	[/^(si (?:puede|puedes|gusta|gustas|quiere|quieres|alcanza|alcanzas)) (?=(?:deposit[ea]|pagu?[ea]|abon[ea]|m[aá]nd[ea]me|venga|ven|pase|pasa|ll[aá]m[ea]me|m[aá]rqueme|m[aá]rcame|av[ií]s[ea]me|transfiera|transfiere|vaya|h[aá]gal[oa]|hazl[oa])(?!\p{L}))/iu, '$1, '],
	[/^([^?¿]{8,}\u0000),? (est[aá] bien|(?:le|te) (?:parece|queda|late)(?: bien)?|de acuerdo|sale|va)\?$/iu, '$1, ¿$2?'],
	[/^(no (?:es necesario|hace falta|necesita) que (?:venga|vaya|pague|mande|traiga)[^,]{0,25}?) (?=con (?:una?|el|la|su) [^,]{2,25} (?:basta|es suficiente|alcanza))/iu, '$1, '],
	[/(\p{L}{4,}) (?=usted (?:ya |me |no )?(?:firm|qued|dij|acept|pid|prometi|sab|autoriz)\p{L}+)/iu, (m, a) => /^(?:para|pero|como|cuando|porque|aunque|entonces|solo|mejor|tambi[eé]n|sobre|donde|mientras|hasta|cree|creo|dijeron|espero|seg[uú]n|desde)$/iu.test(a) ? m : `${a}, `],
	[/^(si ya (?:(?:me |lo |la )?\p{L}+[oó]|(?:hizo|realiz[oó]) [^,]{3,20}?|pag[oó])(?: (?:hoy|ayer))?) (?=(?:ignore|omita|no haga|haga caso|m[aá]ndeme|m[aá]ndame|av[ií]seme|av[ií]same|comp[aá]rtame|env[ií]eme|p[aá]seme|gracias) )/iu, '$1, '],
	[/^(no (?:se preocupe|te preocupes)|no se apure|no te apures|disculpe|disculpa|perd[oó]n|una disculpa)(?= \p{Ll})(?! (?:por|de|si|que|en|con|la|el|lo|es|mi|a|pero|y|tanto)(?!\p{L}))/iu, '$1,'],
	[/^(si no me (?:contesta|responde|paga|avisa|confirma|deposita|marca|llama)s?(?: (?:hoy|ma[ñn]ana))?)(?= (?:no|ya|se|le|te|voy|vamos|mejor)(?!\p{L}))/iu, '$1,'],
	[/(\p{L}{3,}) (?=no hay (?:ning[uú]n )?(?:problema|inconveniente|bronca)[.!]?$)/iu, (m, a) => /^(?:que|pero|para|como|aunque|porque|entonces|aqu[ií]|ah[ií]|all[aá]|donde|creo|conmigo|usted|nosotros|m[ií]|parte|nosotras|ellos)$/i.test(a) ? m : `${a}, `],
	[/(\p{L}{3,}) no (?=de (?:est[ae]|la|el|mi|su)(?!\p{L}))/iu, (m, a) => /^(?:que|pero|porque|como|pues)$/i.test(a) ? m : `${a}, no `],
	[/(?<=(?:cobraba|pagaba|el|d[ií]a|era) (?:el )?\u0000\d+\u0000) ya es (?=\u0000)/iu, ', y ya es '],   // aquí los números van apartados entre \\0
	[/(\p{L}{3,}) (?=es (?:la|el) mism[ao][.!]?$)/iu, (m, a) => /^(?:que|pero|porque|como|cuenta|n[uú]mero|referencia|siempre|tambi[eé]n|este|esta|ese|esa|todo|eso|esto|monto|precio|pago|cantidad)$/i.test(a) ? m : `${a}, `],
	[/(\p{L}{3,}) (?=(?:checo|reviso) y (?:le|te|lo|se) )/iu, (m, a) => /^(?:que|pero|cuando|ahorita|luego|entonces|solo|nom[aá]s|ma[ñn]ana|mientras|deje|hoy|orita|tarde|rato|si)$/i.test(a) ? m : `${a}, `],
	[/^((?:ya )?(?:le|te|se l[oa]s?) (?:mand|envi|pas|dej|compart)\p{L}+ [^?¿]{3,}?),? ((?:s[ií] |ya )?(?:l[oa]s? (?:viste|vio|recibiste|recibi[oó]|le[ií]ste|ley[oó]|checaste|chec[oó])|(?:le|te) lleg(?:[oó]|aron)))\?$/iu, (m, a, b) => `${a}, ¿${b.replace(/^si /i, 'sí ')}?`],
	[/^(me (?:confund[ií]|equivoqu[eé])(?: de \p{L}+)?) (?=(?:no|era|es|son|una) )/iu, '$1, '],
	[/^([^¿?]{10,}?[\p{L}\u0000]),? (verdad|cierto)\.?$/iu, (m, a, b) => /(?:^|\s)(?:es|la|de|en|por|lo|una|no|ser|toda|era|sea|tan|muy|que|si|mi|su|tu|propia|algo|nada|todo|pura|mera|\p{L}+mente)$/iu.test(a) ? m : `${a}, ¿${b.toLowerCase()}?`],
	[/(\p{L}{2,} (?:\p{L}{2,}|\u0000\d+\u0000)) pero (?=\S+ \S)/giu, '$1, pero '],
	[/(\p{L}{2,}|\u0000) (?=por favor[.?!]*$)/iu, (m, a) => /^(?:y|pero|o|que|si|ya)$/i.test(a) ? m : `${a}, `],
	[/(\p{L}{4,}) (?=(?:ella|[eé]l) (?:le|te|lo|la|ya) )/iu, (m, a) => /^(?:para|pero|como|cuando|porque|aunque|entonces|solo|mejor|tambi[eé]n|sobre|dice|dijo|donde|mientras|hasta|cree|creo|dijeron|espero)$/i.test(a) ? m : `${a}, `],
	[/^(si no es (?:usted|t[uú]|(?:su|tu|el|la) \p{L}+)) (?=(?:disculpe|disculpa|una disculpa|perd[oó]n|ign[oó]r|haga caso|haz caso))/iu, '$1, '],
	[/^(d[ií]game la verdad|dime la verdad|sea sincer[oa]|s[eé] sincer[oa]|con toda confianza),? (?=[^¿?]+\?$)/iu, '$1, ¿'],
	[/(\u0000|\p{L}{3,}) no (?=(?:el |la |de |a )?\u0000\d+\u0000[.!]?$)/iu, (m, a) => /^(?:que|pero|porque|como|ya|son|si|usted)$/i.test(a) ? m : `${a}, no `],
	[/((?:es|era|fue|ser[ií]a) (?:el|la) \p{L}+) no (?=(?:el|la) \p{L}+[.!]?$)/iu, '$1, no '],
	[/(\p{L}{4,}|\u0000) (?=nom[aá]s (?:le|te) (?:falta|queda)n? )/iu, (m, a) => /^(?:pero|porque|entonces|aunque)$/i.test(a) ? m : `${a}, `],
	[/(\p{L}{4,}) (?=aqu[ií] s[ií] (?:le|te|se|lo) )/iu, '$1, '],
	[/^(cuando (?:(?:liquid|pagu|termin|deposit|acab|firm|cobr|junt|llegu)[eé]|pueda|tenga|salga)[ns]?(?: [^,.?¿]{1,30}?)?) (?=(?:le|te|se l[oa]|me) (?:mando|env[ií]o|marco|paso|entrego|aviso|digo|avisas?|mandas?|marcas?|dices?|doy|hago) ?)/iu, '$1, '],
	[/(\p{L}{3,}|\u0000) (?=(?:no (?:faltes?|me falles?|se (?:le|te) olvide|lo olvides?)|aprov[eé]chel[oa]|aprov[eé]chal[oa]|ya es (?:lo [uú]ltimo|mucho|tarde|lo menos))[.!]?$)/iu, (m, a, i, todo) => /(?:^|\s)(?:que|pero|porque|entonces|para|solo|favor|usted|cuando|nada m[aá]s|nom[aá]s)$/i.test(todo.slice(0, i) + a) ? m : `${a}, `],
	[/(\p{L}{3,}) (?=yo (?:solo|nom[aá]s) )/iu, (m, a) => /^(?:que|pero|porque|entonces|aunque|como)$/i.test(a) ? m : `${a}, `],
	[/^((?:gracias por|(?:le|te) agradezco) (?:su|tu) (?:pago|abono|dep[oó]sito|apoyo|confianza|comprensi[oó]n)) (?=(?:le|te|ya|en cuanto|ahorita|se) )/iu, '$1, '],
	[/(ya no (?:sirve|funciona|existe|est[aá] activ[ao])) (?=(?:le|te|ahorita|ya) )/iu, '$1, '],
	[/^((?:si (?:me |nos )?(?:abona|paga|deposita|da|liquida|manda|puede)s?|pagando|depositando|abonando|liquidando|dando) [^,.?¿]{0,40}?(?:hoy|ma[ñn]ana|el (?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)|\u0000\d+\u0000)) (?=(?:le|te|ya|yo|se|queda|quedamos|evita|evitamos) )/iu, '$1, '],
	[/^(si no (?:puedes?|vas? a poder|alcanzas?)(?: [^,.?¿]{1,25}?)?) (?=(?:d[ií]game|dime|av[ií]seme|av[ií]same|m[aá]rqueme|m[aá]rcame|h[aá]bleme|h[aá]blame) )/iu, '$1, '],
	[/^(?!¿|(?:a |en |de |para )?(?:qu[eé]|cu[aá]\p{L}+|c[oó]mo|qui[eé]n|d[oó]nde|por|si|me|le|te|se|ya|puede|puedes|cree|no) )([^?¿]{12,}?[\p{L}\u0000]),? ((?:va|vas) a (?:estar|poder)(?: ah[ií])?|(?:s[ií] )?(?:puede|puedes|se puede)|est[aá] bien|(?:le|te) (?:parece|queda|late|acomoda)(?: bien)?|est[aá]s? de acuerdo|(?:s[ií] )?me entiendes?|c[oó]mo (?:la )?ves?|qu[eé] dices?|sale|de acuerdo)\?$/iu, (m, a, b) => /(?:^|\s)(?:que|si|cuando|ya|no|cual|donde|como|usted|s[ií]|eso|así)$/i.test(a) ? m : `${a}, ¿${b}?`],
	[/^(¿?(?:qui[eé]n|cu[aá]l) [^?¿,]+?) ((?:usted|t[uú]) o (?:su|tu|la|el|un|mi) \p{L}+\?)/iu, '$1, $2'],
	[new RegExp(`^(?!(?:si|cuando|en cuanto|para|como|ya que|mejor|entonces) )(.*\\p{L}{2,}),? (d[ií]game|dime) (?=(?:${QUE})(?!\\p{L}))`, 'iu'), (m, a, b) => /(?:^|\s)(?:t[uú]|usted|que|no|se|y|o|pero|nom[aá]s|solo|favor|mejor|entonces|me|le|oiga|oye|mire|bueno|pues|ok|tardes|d[ií]as|noches|hola|nada|m[aá]s|eso|va|bien|por favor)$/i.test(a) ? m : `${a}. ${b[0].toUpperCase()}${b.slice(1)} `]
]
const INTERROGA = { que: 'qué', como: 'cómo', cuando: 'cuándo', donde: 'dónde', adonde: 'adónde', cuanto: 'cuánto', cuanta: 'cuánta', cuantos: 'cuántos', cuantas: 'cuántas', quien: 'quién', quienes: 'quiénes', cual: 'cuál', cuales: 'cuáles' }

// «Sr. Pedro», «Lic. Pérez», «5pm»: ese punto no termina la frase (\u0004 lo aparta mientras se corrige)
const HORA = /(\d)\s?([ap])\.?\s?m\.?$/i
function arreglaLinea(line, nombres) {
	if (!line.trim()) return line
	const literales = []
	line = line.replace(/(?<!\p{L})(sra?|srta|uds?)\.(?=\s+\S)/giu, '$1').replace(/(?<!\p{L})n(?:o|[uú]m)\. ?(?=de (?:cuenta|tarjeta|cliente|contrato|cr[eé]dito|referencia|folio|tel[eé]fono|celular|convenio|empleado|orden))/giu, 'número ')
		.replace(/(?<!\p{L})(lic|ing|dra?|arq|prof|av|col|n[uú]m)\.(?=\s+\S)/giu, '$1\u0004').replace(/(?<!\p{L})(etc)\.(?=\s+\p{Ll})/giu, '$1\u0004')
	let t = arreglaPalabras(line.replace(PROTECTED, v => `\u0000${literales.push(v.replace(HORA, (m, n, x) => `${n} ${x.toLowerCase()}.m.`)) - 1}\u0000`), nombres)
	for (const [re, a] of FRASES) t = t.replace(re, (m, uno) => { const r = a.replace('$1', typeof uno === 'string' ? uno : ''); return /^\p{Lu}/u.test(m) ? r[0].toUpperCase() + r.slice(1) : r })
	t = saludoConNombre(t, nombres).replace(/^((?:oye|oiga|hola|mire|mira|buen d[ií]a|buenos d[ií]as|buenas tardes|buenas noches|perd[oó]n|disculpe|disculpa),? (?:(?:mi )?(?:amig[oa]|compa|compadre|comadre|vecin[oa]|joven|don|doña|estimad[oa])|jef[ea]|patr[oó]n|patrona)) (?=\p{Ll})/iu, (m, a) => /(?:don|doña)$/i.test(a) ? m : `${a}, `)
		.replace(/^(?=[Dd](?:on|o[ñn]a) [^?]*\?|[Ss]e[ñn]or)((?:[Dd]on|[Dd]o[ñn]a|[Ss]e[ñn]or(?:a|ita)?)(?: \p{Lu}\p{L}+){1,3}|[Ss]e[ñn]or(?:a|ita)?) (?=(?:ya|puede|va|tiene|le|cu[aá]ndo|qu[eé]|c[oó]mo|no|s[ií]|su|hoy|ma[ñn]ana|buen\p{L}*)(?!\p{L}))/u, '$1, ')
		.replace(/^(vecin[oa]|amig[oa]|joven|compadre|comadre|jef[ea]|patr[oó]n|patrona) (?=(?:ya|puede|puedes|va|vas|tiene|tienes|le|te|cu[aá]ndo|qu[eé]|c[oó]mo|no|si|su|tu|hoy|ma[ñn]ana|buen\p{L}*)(?!\p{L}))/iu, '$1, ')
	t = t.replace(/[ \t]{2,}/g, ' ')
		.replace(/!{2,}/g, '!').replace(/\?{2,}/g, '?').replace(/[?!]*\?[?!]*/g, m => m.includes('!') ? '?' : m).replace(/\.{4,}/g, '...').replace(/(?<!\.)\.\.(?!\.)/g, '...').replace(/,{2,}/g, ',')
		.replace(/\s+([,.;:?!])/g, '$1').replace(/([,;:])(?=\p{L})/gu, '$1 ').replace(/([.?!])(?=[\p{Lu}¿¡])/gu, '$1 ').replace(/([?!])(?=\p{L})/gu, '$1 ').replace(/(\p{Ll}{2,})\.(?=\p{Ll}{2,})/gu, '$1. ')
	t = t.replace(/(\p{L}|\u0000) (gracias)\b/giu, (m, a, g, i, all) => /(muchas|much[ií]simas|mil|las|de|dar|doy|y|su|tu|cu[aá]ntas|sus)$/i.test(all.slice(0, i + 1).split(/\s/).pop()) ? m : `${a}, ${g}`)
	t = t.replace(/(?<=[\p{L}\d]),? (quedo (?:al pendiente|atent[oa])|saludos)(?=[.!]?$)/iu, (m, q) => '. ' + conMayuscula(q))
		.replace(/^([^¿?]*?[\p{L}\d]),? ((?:no )?es verdad|(?:no )?es cierto|verdad|no|cierto)\?$/iu, (m, a, q) => (q.toLowerCase() === 'no' && a.split(/\s+/).length < 3) || / o$/.test(a) ? m : `${a}, ¿${q.toLowerCase()}?`)
	t = oraciones(t).map(o => { const [, a, b, c] = /^(\s*)([\s\S]*?)(\s*)$/.exec(o); return a + CORTES.reduce((x, [re, por]) => x.replace(re, por), b) + c }).join('')
	const partes = oraciones(t)
	return partes.map((s, i) => arreglaOracion(s, i > 0 && /(\.\.\.|…)\s*$/.test(partes[i - 1]) && /^\s*\p{Ll}/u.test(s), literales)).join('').trim().replace(/\u0000(\d+)\u0000(\.?)/g, (m, i, punto) => literales[i] + (/m\.$/.test(literales[i]) && HORA.test(literales[i]) ? '' : punto)).replace(/\u0004/g, '.')
}

/** Las mismas palabras, bien escritas. `nombres` = los del chat, para no «corregirlos» */
export function correct(text, nombres = []) {
	const set = new Set(nombres.flatMap(n => String(n || '').match(/\p{L}{3,}/gu) || []).map(plano).filter(n => !COMUN.has(n)))
	let out = String(text).replace(/\r/g, '').split('\n').map(l => arreglaLinea(l, set)).join('\n').trim()
	if (!/(?:https?:\/\/|www\.)\S+$|[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(out) && /[\p{L}\p{N})]$/u.test(out) && (out.split(/\s+/).length > 3 || /\n/.test(out))) out += '.'
	return out
}
// Palabras que también van en los nombres guardados («Juan pago 24») y sí se corrigen
const COMUN = new Set('pago pagos pagar pagado abono cliente clienta deudor deudora credito saldo cuenta banco tienda convenio promesa nuevo nueva numero senor senora los las del para con sin casa trabajo papa mama hijo hija esposo esposa buen buena bueno dia dias tarde noche hoy manana gracias que por usted'.split(' '))
