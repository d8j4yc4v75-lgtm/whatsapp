import { norm } from './entender.js'

// ¿El mensaje le habla de tú o de usted? Se cuentan las señas de cada uno y gana el que tenga más.

const DE_TU = new RegExp('\\b(' + [
	'tu|tus|te|ti|contigo|tuy[oa]s?|eres|puedes|tienes|quieres|vas|podrias|gustas|necesitas|debes|sabes|crees|haces|dices|pagas|depositas|mandas|vienes|cobras|recuerdas|prefieres|ocupas|quedas|andas|dijiste|fuiste|diste|hiciste',
	'estas(?= (?:bien|ahi|al|list[oa]|disponible|a tiempo|enterad[oa]|de acuerdo|trabajando|pagando|interesad[oa]|en (?:tu|casa)|ocupad[oa]|molest[oa]))',
	// Terminaciones de «tú» en pasado y condicional, menos palabras que se parecen
	'(?!(?:exist|trist|insist|consist|resist|persist|asist|chist|desist|bast|contrast|desgast|gast|subsist)e\\b)\\w{3,}(?:aste|iste|arias|erias|irias)',
	// Lo que se pide: «mándame», «avísame», «compárteme», «dime»…
	'(?:avis|mand|pas|confirm|indic|llam|marc|cuent|envi|ayud|esper|deposit|contest|perdon|disculp|dej|regal|pag|present|recuerd|platic|explic|apoy|ech|d)ame(?:l[oa]s?)?|(?:compart|escrib|respond|permit|transfier|entiend|promet)eme(?:l[oa]s?)?|(?:di|haz|pon)me(?:l[oa]s?)?',
	// «me avisas», «cuando hagas», «para que deposites» (sin las que también son cosas: cuentas, firmas, entregas…)
	'(?:avis|mand|confirm|indic|llam|marc|envi|ayud|deposit|contest|dej|regal|abon|liquid|revis|chec|llev|termin|acab|junt|logr|busc|regres|lleg|trabaj|habl|piens|anot|platic|explic|consig|aprovech|alcanz)as',
	'(?:hag|pued|teng|veng|vay|dig|pong|salg|sep|quier|recib|escrib|viv|le|respond|compart|permit|entiend|cumpl|pid|sig|consig|transfier)as|(?:ve|cumpl|recib|escrib|respond|compart|entiend|pid|sigu|sal|pon)es',
	'(?:avis|mand|confirm|indiqu|llam|marqu|cuent|envi|ayud|deposit|contest|dej|pagu|abon|liquid|firm|entregu|revis|llev|termin|acab|qued|junt|logr|busqu|cobr|regres|llegu|trabaj|habl|piens|anot|platiqu|expliqu|preocup|olvid|atras|esper|pas|molest|enoj|falt)es',
	'has(?= (?:\\w+[ai]do|hecho|visto|dicho|puesto|vuelto)\\b)|me das|permites|esperas|entiendes|continuas',
	'(?!(?:comparte|reparte|imparte|convierte|advierte|divierte|invierte)\\b)\\w{3,}(?:ar|er|ir)te(?:l[oa]s?)?',
	'dile|fijate|acuerdate|oye|checa|no te|amig[oa]|compa|bro'
].join('|') + ')\\b', 'g')
const DE_USTED = new RegExp('\\b(' + [
	'usted|ustedes|le|les|su|sus|suy[oa]s?|se (?:lo|la|los|las)|senor|senora|senorita|don|dona|oiga|mire|disculpe|perdone|permita|digale|fijese|acuerdese|paguele',
	'(?:avis|mand|pas|confirm|indiqu|llam|marqu|cuent|envi|ayud|esper|deposit|contest|perdon|disculp|dej|regal|pagu|present|recuerd|platiqu|expliqu|apoy|d|entregu|cheque)e(?:n)?me(?:l[oa]s?)?|(?:compart|escrib|respond|permit|transfier|entiend|promet|dig|hag|pong)a(?:n)?me(?:l[oa]s?)?'
].join('|') + ')\\b', 'g')
// «¿puede pagar hoy?», «¿cuándo va a depositar?»: en una pregunta, también es de usted
const PREGUNTA_USTED = /\b(puede|podria|quiere|tiene|va a|gusta|necesita|debe|sabe|cree|prefiere|recuerda|pago|deposito|realizo|recibio|leyo|vio|alcanza)\b/

// «realizarás», «podrás», «tendrás» (con su acento, que es lo que las distingue de «primeras»)
const FUTURO = /(?<!\p{L})\p{L}*[aeirdb]rás(?!\p{L})/giu

const cuantas = (n, re) => (n.match(re) || []).length
export const hablaDeTu = texto => cuantas(norm(texto), DE_TU) + cuantas(String(texto), FUTURO) > 0
export function tratoEn(texto) {
	const n = norm(texto), tu = cuantas(n, DE_TU) + cuantas(String(texto), FUTURO), usted = cuantas(n, DE_USTED)
	if (tu > usted) return 'tu'
	return usted || (/[?¿]/.test(texto) && PREGUNTA_USTED.test(n)) ? 'usted' : ''
}
