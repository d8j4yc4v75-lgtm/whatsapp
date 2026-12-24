// Charlas en grupo (familia, amigos, trabajo), mensajes sueltos para números recién vinculados y el primer mensaje
// entre dos números que nunca habían hablado («te escribo de mi número nuevo»).
// En los grupos cada renglón es [quién, texto]: 0 = quien empieza, 1, 2, 3… = los demás (g.P[i] es su vida, g.n cuántos son).

import { teamPl, teamEl, teamDel, teamAl } from './warmup-talk-topics.js'

const more = (g, k, rows) => (g.n > k ? rows : [])
const T = s => s.replace(/^./, m => m.toUpperCase())

export const GROUP_TALK = [
	// ---------- Familia ----------
	{ key: 'fam:buenos-dias', kind: ['familia'], when: ['morning'], w: 1.2, lines: g => [
		[0, g.chance(0.4) ? { m: 'card', card: 'morning', fb: '{Buenos días familia|Buen día a todos} {☀️|❤️|🙏}' } : '{Buenos días familia|Buen día a todos|Buenos días, bendiciones} {☀️|❤️|🙏}'],
		[1, '{Buenos días|Buen día} {🙏|❤️|☀️|}'], [2, '{Buen día a todos|Buenos días, bendiciones|Buenos días} {🙏|❤️|}'],
		...more(g, 3, [[3, '{Buenos días|Buen día} {☀️|🙌|}']])] },
	{ key: 'fam:buenas-noches', kind: ['familia'], when: ['night'], lines: g => [
		[0, g.chance(0.35) ? { m: 'card', card: 'night', fb: '{Buenas noches familia|Que descansen} {🌙|🙏|}' } : '{Buenas noches familia|Que descansen todos|Dios los bendiga, buenas noches} {🌙|🙏|❤️}'],
		[1, '{Buenas noches|Descansen} {🙏|😴|🌙|}'], [2, '{Igualmente|Buenas noches, bendiciones} {❤️|🙏|}']] },
	{ key: 'fam:domingo', kind: ['familia'], not: ['night'], w: 1.2, lines: g => { const comida = g.pick(['mole', 'pozole', 'carne asada', 'enchiladas', 'barbacoa', 'tamales']); return [
		[0, '{¿Quién viene el domingo a comer?|¿Comemos todos juntos el domingo?|El domingo hay comida en la casa, ¿quién viene?}'],
		[1, '{Nosotros sí|Yo voy|Ahí estaremos} {🙋|🙌|}'], [2, '{Yo llego tarde, pero llego|Nosotros también|Yo no puedo, tengo trabajo} {😅|🙌|😕}'],
		[0, `{Va, voy a hacer ${comida}|Perfecto, hay ${comida}} {😋|}`], [1, '{Yo llevo las tortillas|Yo llevo refrescos|Yo llevo el postre} {🙌|🍰|}'],
		...more(g, 3, [[3, '{Yo llevo el pan|Yo llevo las tostadas|Nosotros llevamos el agua} {👍|}']])] } },
	{ key: 'fam:abuela', kind: ['familia'], not: ['night'], lines: g => g.pick([
		[[0, '{¿Alguien ha hablado con la abuela?|¿Cómo sigue la abuela?}'], [1, '{Yo hablé con ella ayer, está bien|Yo fui el domingo, anda contenta} {🙏|❤️|}'],
			[2, '{Qué bueno|Qué bueno, al rato le marco} {❤️|🙏|}'], [0, '{Hay que ir a verla el domingo|Va, el fin le llevo pan} {❤️|}']],
		[[0, '{¿Alguien ha hablado con la abuela?|¿Cómo sigue la abuela?|¿Quién fue a ver a la abuela?}'], [1, '{Ayer le marqué, le dolía la rodilla|Yo fui ayer, anda con gripa} {😕|🙏|}'],
			[2, '{Hay que llevarla al doctor|Pobre, hay que ir a verla|Le voy a marcar al rato} {🙏|❤️|}'], [0, '{Sí, yo la llevo el lunes|Hay que turnarnos para ir|Va, yo le llevo un caldito} {❤️|🙏|}']]
	]) },
	{ key: 'fam:fotos-viejas', kind: ['familia'], lines: g => [
		[0, '{Encontré fotos de cuando éramos niños|Mi mamá sacó el álbum de fotos viejas} {😂|🥹|}'],
		[1, '{Jajaja mándalas|No, qué vergüenza|Ay, qué recuerdos} {😂|🙈|🥹}'],
		...g.pick([[[2, `Seguro sale ${g.P[1].first} con su corte de hongo {😂|}`], [1, '{Jaja cállate|No es cierto} {😂|🤣|}']],
			[[2, 'Yo salgo chimuel@ en todas {😂|}'], [1, '{Jajaja sí, me acuerdo|Jaja todos salimos igual} {😂|🤣|}']]]),
		[0, '{Jaja ahorita las escaneo|Al rato las mando} {😂|}']] },
	{ key: 'fam:navidad-donde', kind: ['familia'], season: ['navidad'], w: 1.4, lines: g => { const k = g.int(0, 2); return [
		[0, '{¿Dónde va a ser la cena de Navidad este año?|¿Ya decidimos dónde hacemos Navidad?|¿Con quién nos toca Navidad este año?} {🎄|}'],
		[1, [`En casa de mi mamá, ¿no? {🎄|}`, `Puede ser en mi casa {🎄|}`, `Yo digo que en casa de ${g.P[2].first} {🎄|}`][k]], [2, ['{Va, yo llevo el bacalao|Por mí está bien} {🙌|🎄|}', '{Va, yo llevo el bacalao|Perfecto, ¿qué llevamos?} {🙌|🎄|}', '{Va, yo pongo la casa|Sale, en mi casa entonces} {🙌|🎄|}'][k]],
		...more(g, 3, [[3, '{Yo hago la ensalada de manzana|Yo llevo los romeritos|Nosotros llevamos el pavo} {😋|}']]),
		[0, '{Perfecto, yo llevo el ponche|Va, yo llevo el refresco y los vasos} {☕|🎄|}']] } },
	{ key: 'fam:intercambio', kind: ['familia', 'amigos'], season: ['navidad'], w: 1.3, lines: g => { const m = g.price(200, 500, 50); return [
		[0, '{¿Hacemos intercambio este año?|¿Va a haber intercambio de regalos?|¿Quién entra al intercambio?} {🎁|}'],
		[1, '{¡Sí! ¿De cuánto?|Yo sí entro|Va, pero que no sea muy caro} {🎁|🙋|😅}'], [0, `{Como de ${m}, ¿les parece?|Yo digo que de ${m}}`],
		[2, '{Va, yo hago el sorteo|Me parece bien|Yo entro} {👍|🎁|}'], ...more(g, 3, [[3, '{Yo también|Apúntenme} {🙋|}']]), [1, '{Sale|Va, ya quiero saber quién me toca} {🎁|😂|}']] } },
	{ key: 'fam:posada', kind: ['familia', 'amigos'], season: ['navidad'], lines: g => [
		[0, '{¿Hacemos posada este año?|¿Quién organiza la posada?|¿Cuándo hacemos la posada?} {🪅|🎉|}'],
		[1, '{Yo pongo la casa|El 21 está bien|Va, yo llevo la piñata} {🙌|🪅|}'], [2, '{Yo llevo los tamales|Yo el ponche|Yo los aguinaldos para los niños} {🫔|☕|🍬}'],
		...more(g, 3, [[3, '{Yo llevo música|Yo llevo refrescos} {🎶|🥤|}']]), [0, '{Va, quedamos así|Perfecto, luego confirmamos la fecha} {🎉|}']] },
	{ key: 'fam:frio', kind: ['familia'], season: ['frio'], lines: g => [
		[0, '{Abríguense que va a hacer mucho frío|Dicen que esta semana va a helar} {🥶|🧣|}'],
		[1, '{Sí, ya vi en las noticias|Gracias, igual ustedes|Ya saqué las cobijas} {🥶|🙏|}'], [2, '{Cuidado con los niños|Igualmente, abríguense} {🙏|❤️|}']] },
	{ key: 'fam:cumple-mama', kind: ['familia'], lines: g => [
		[0, '{¿Qué le vamos a regalar a mi tía en su cumple?|Ya viene el cumple de la abuela, ¿qué hacemos?} {🎂|}'],
		[1, '{Una comida en la casa|Un pastel y mariachis|Cooperamos para algo bonito} {🎂|🎺|}'], [2, '{Yo coopero|Va, yo llevo el pastel|Me parece bien} {🙌|🎂|}'],
		[0, '{Va, luego nos ponemos de acuerdo|Perfecto, yo me encargo} {👍|}']] },
	{ key: 'fam:futbol', kind: ['familia', 'amigos'], lines: g => { const t = g.P.find(p => p.team)?.team || 'América'; return [
		[0, `{¿Vieron el partido ${teamDel(t)}?|¿Quién vio ${teamAl(t)}?} {⚽|}`], ...g.pick([
			[[1, '{Sí, qué partidazo|Sí, ¡qué golazo!} {🔥|⚽|}'], [2, `{Puro ${t}|Ahora sí se pusieron las pilas} {🔥|💪|}`], [0, '{Así se juega|Ahora sí vamos por todo} {🙌|⚽|}']],
			[[1, '{Ni me digas|No me lo recuerdes} {😩|🤦|}'], [2, '{Jaja otra vez|El árbitro estaba comprado} {😂|😡|}'], [0, '{Jaja siempre lo mismo|Ya veremos la próxima} {😂|⚽|}']]])] } },

	// ---------- Amigos ----------
	{ key: 'ami:carne-asada', kind: ['amigos'], w: 1.3, lines: g => [
		[0, '{¿Y si hacemos carnita asada el sábado?|¿Carne asada este fin?|Ya hace falta una carnita asada} {🔥|🥩|}'],
		[1, '{¡Va!|Obvio|Yo me apunto} {🙌|🔥|}'], [2, '{Yo llevo las chelas|Yo llevo el carbón|Yo la salsa} {🍻|🔥|🌶️}'],
		...more(g, 3, [[3, '{Yo llevo las tortillas|Yo pongo la música|Yo el guacamole} {🙌|🎶|🥑}']]),
		[0, '{En mi casa a las 3|Va, en la casa de siempre, a las 2} {👍|}'], [1, '{Sale|Ahí nos vemos} {🔥|🍻|}']] },
	{ key: 'ami:futbol', kind: ['amigos', 'trabajo'], not: ['night'], lines: g => [
		[0, '{¿Quién juega el domingo?|¿Hay fut el domingo?|Faltan jugadores para el domingo} {⚽|}'],
		[1, '{Yo|Yo voy|Cuenten conmigo} {🙋|⚽|}'], [2, '{Yo no puedo, tengo compromiso|Yo sí, pero llego tarde|Yo voy} {😕|⚽|}'],
		[0, '{Faltan dos|Ya casi completamos|Va, a las 10 en la cancha} {⚽|}'], ...more(g, 3, [[3, '{Yo le digo a mi primo|Yo llevo el balón} {👍|}']])] },
	{ key: 'ami:meme', kind: ['amigos'], lines: g => [
		[0, { m: 'image', cap: '{Jajaja|😂😂|Jajaja somos nosotros}', fb: '{Jajaja vi un meme que es igualito a nosotros|Vi un meme y me acordé de ustedes} {😂|}' }],
		[1, '{Jajaja|No manches|Jajaja tal cual} {😂|🤣|}'], [2, `{Igualito a ${g.P[1].first}|Jajaja ${g.P[1].first} tal cual|Jajaja es ${g.P[1].first} cuando se enoja} {😂|}`], [1, '{Jaja cállate|No es cierto} {😂|🤣|}']] },
	{ key: 'ami:salida', kind: ['amigos'], not: ['morning'], lines: g => [
		[0, '{¿Salimos el viernes?|¿Unas chelas el viernes?|¿Salimos este fin?} {🍻|🙌|}'],
		[1, '{¿A dónde?|Va, ¿qué hacemos?|Yo sí}'], [0, '{A unos tacos y luego unas chelas|Al bar de siempre|A cenar algo} {🌮|🍻|}'],
		[2, '{Va, yo sí|Yo llego tarde|Yo no puedo, ando sin dinero} {🙌|😅|😩}'], [1, '{Sale, ¿a qué hora?|Va} {👍|}'], [0, '{A las 8|Como a las 9} {👍|}']] },
	{ key: 'ami:recuerdo', kind: ['amigos'], lines: g => { const p = g.pick(['Acapulco', 'Veracruz', 'la playa', 'Cuernavaca']); return [
		[0, `{¿Se acuerdan del viaje a ${p}?|Me acordé del viaje a ${p}} {😂|}`],
		[1, '{Jajaja cómo olvidarlo|No manches, qué tiempos} {😂|🥹|}'], [2, '{Cuando se nos ponchó la llanta|Cuando nos perdimos en la carretera|Cuando nos quedamos sin dinero} {😂|🤣|}'],
		[0, '{Hay que repetirlo|Este año hay que ir otra vez} {🙌|}'], [1, '{Sí, este año sí|Va, a ahorrar} {😂|💸|}']] } },
	{ key: 'ami:liguilla', kind: ['amigos', 'trabajo'], season: ['liguilla'], lines: g => { const ts = g.P.map(p => p.team).filter(Boolean); const a = ts[0] || 'América', b = ts.find(t => t !== a) || 'Chivas'; return [
		[0, '{¿Quién va a ser campeón?|¿Cómo ven la liguilla?|¿Apuestas para la liguilla?} {🏆|⚽|}'],
		[1, `{${T(teamEl(a))}, obvio|Este año es ${teamDel(a)}} {😎|}`], [2, `{Ni lo sueñes, ${teamEl(b)}|Jaja ${teamEl(a)} no ${teamPl(a) ? 'pasan' : 'pasa'} de cuartos} {😂|}`],
		...more(g, 3, [[3, '{Yo nomás veo los partidos por las alitas|A mí me da igual mientras haya botana} {😂|🍗|}']]), [0, '{Jaja ya veremos|Apuesten unos tacos} {😂|🌮|}']] } },
	{ key: 'ami:serie', kind: ['amigos'], lines: g => g.pick([
		[[0, '¿Ya vieron la serie nueva que todos comentan?'], [1, '{Yo ya la vi, está buenísima|Ya la terminé, está muy buena} {🔥|😍|}'],
			[2, '{No me cuenten nada|Yo apenas voy en el capítulo 3} {🙈|😅|}'], [1, '{Jaja no digo nada|Ok, sin spoilers} {🤐|😂|}']],
		[[0, '{¿Qué serie me recomiendan?|Ya me acabé la serie, ¿qué veo ahora?}'], [1, '{Ve la de narcos|Ve una coreana, te va a gustar|Ve una de misterio, está buenísima} {🔥|😍|}'],
			[2, '{Esa está muy buena|Yo la vi en una semana} {👌|😂|}'], [0, '{Va, hoy la empiezo|Sale, la voy a buscar} {🙌|}']]
	]) },
	{ key: 'ami:quincena', kind: ['amigos', 'trabajo'], season: ['quincena'], lines: g => [
		[0, '{Ya es quincena|Ya cayó la quincena} {🤑|💸|}'], [1, '{Para pagar deudas|Y ya se fue|A mí todavía no} {😂|😩|}'],
		[2, '{Jaja igual|Bienvenidos al club} {😂|🤝|}']] },
	{ key: 'ami:tacos', kind: ['amigos'], when: ['afternoon', 'night'], lines: g => [
		[0, '{Tengo antojo de unos tacos, ¿quién se avienta?|¿Quién se avienta unos tacos?} {🌮|🤤|}'], [1, '{Yo|Va|Ya mero salgo} {🙋|🌮|}'],
		[2, '{Yo ya cené|Yo voy|Pásenme la ubicación} {😩|🌮|📍}'], [0, '{En los de siempre en 20 minutos|Va, en la esquina de siempre} {🌮|}']] },

	// ---------- Trabajo ----------
	{ key: 'tra:junta', kind: ['trabajo'], when: ['work'], w: 1.2, lines: g => { const [q, a] = g.pick([['¿Es en la sala de juntas?', '{Sí, en la de siempre|Sí, en la sala grande}'],
		['¿Es en línea?', '{Sí, ahorita mando el link|No, es presencial}'], ['¿Hay que llevar algo?', '{Nada más el reporte del mes|Nomás los pendientes de la semana}']]); return [
		[0, `{Recuerden que hoy hay junta a las ${g.pick(['10', '11', '12', '4', '5'])}|La junta se movió para mañana|Junta en 10 minutos}`],
		[1, '{Enterado|Gracias|Va} {👍|}'], [2, q], [0, a], ...more(g, 3, [[3, '{👍|Enterado}']])] } },
	{ key: 'tra:comida', kind: ['trabajo'], when: ['work', 'lunch'], w: 1.1, lines: g => [
		[0, '{¿Qué pedimos de comer?|¿Pedimos comida?|¿Quién quiere comida?}'],
		[1, '{¿Tacos?|¿Pizza?|¿Pollo?}'], [2, '{Ayer comimos eso, mejor sushi|Va, yo me apunto|Va}'], [0, '{Va, ¿cuántos?|Sale, ¿quién más se apunta?}'],
		[1, '{Yo|Yo también} {🙋|}'], ...more(g, 3, [[3, '{Yo también|Apúntenme} {🙋|}']])] },
	{ key: 'tra:viernes', kind: ['trabajo'], when: ['weekend'], lines: g => [
		[0, g.wd === 5 ? '{Ya es viernes|Por fin viernes} {🙌|🎉|}' : '{Por fin fin de semana|Qué bueno que ya es fin de semana} {🙌|😴|}'], [1, '{Por fin|Ya era hora} {😩|🙌|}'],
		[2, g.wd === 5 ? '{¿Unas chelas saliendo?|¿Vamos por algo saliendo?} {🍻|}' : '{¿Unas chelas al rato?|¿Nos vemos para unas chelas?} {🍻|}'],
		[0, '{Va|Yo sí|Hoy no puedo} {🙌|😕|}']] },
	{ key: 'tra:lunes', kind: ['trabajo'], when: ['monday'], lines: g => [
		[0, '{Buenos días, ánimo que es lunes|Feliz lunes, equipo|Buenos días a todos} {😩|☕|💪}'],
		[1, '{Buenos días|Buen día} {😴|☕|}'], [2, '{Ya quiero que sea viernes|Buenos días, ánimo} {😩|💪|}']] },
	{ key: 'tra:posada', kind: ['trabajo'], season: ['navidad'], w: 1.4, lines: g => { const m = g.price(200, 400, 50); return [
		[0, '{¿Ya saben cuándo es la posada?|¿Siempre sí hay posada este año?|Ya pusieron la fecha de la posada} {🎉|🎄|}'],
		[1, `{Dicen que el ${g.int(15, 20)}|Creo que el viernes ${g.int(15, 20)}} {🎉|}`], ...g.pick([[[2, '¿Va a haber intercambio?'], [0, `{Sí, de ${m}|Creo que sí, de ${m}}`]],
			[[2, '¿Dónde va a ser?'], [0, '{En el salón de siempre|Dicen que en un restaurante}']]]), ...more(g, 3, [[3, '{Ya quiero saber quién me toca|Va} {🎁|😂|}']])] } },
	{ key: 'tra:cumple', kind: ['trabajo'], when: ['work'], lines: g => { const n = g.pick(['Lupita', 'Toño', 'la de recepción', 'el de sistemas', 'Rosy', 'Memo']); return [
		[0, `{Hoy cumple ${n}, ¿cooperamos para el pastel?|Mañana es el cumple de ${n}, ¿hacemos algo?} {🎂|}`],
		[1, '{Va, ¿cuánto?|Claro|Yo coopero} {🎂|}'], [0, `{${g.pick(['50', '80', '100'])} cada quien|Lo que puedan}`],
		[2, '{Ya te di|Ahorita te paso|Yo llevo las velas} {👍|🎂|}']] } },
	{ key: 'tra:sistema', kind: ['trabajo'], when: ['work'], lines: g => [
		...g.pick([[[0, '{¿A alguien más se le cayó el sistema?|¿A alguien más se le fue el internet?}'], [1, '{Sí, a mí también|A mí sí me funciona|Igual, no sirve nada} {😩|🤔|}']],
			[[0, 'No me abre el correo, ¿a ustedes sí?'], [1, '{A mí tampoco|A mí sí me abre|Tampoco, no sirve nada} {😩|🤔|}']]]), [2, '{Ya le reporté a sistemas|Dicen que ya lo están arreglando} {👍|}'],
		[0, '{Gracias|Va, a esperar} {🙏|😅|}']] },
	{ key: 'tra:aguinaldo', kind: ['trabajo'], season: ['aguinaldo'], lines: g => [
		[0, '{¿Ya saben cuándo cae el aguinaldo?|¿Alguien sabe del aguinaldo?} {🤑|}'], [1, `{Dicen que el ${g.int(12, 20)}|Antes del 20 por ley} {🤑|}`],
		[2, '{Ojalá sea antes|Ya lo tengo gastado} {🙏|😂|}'], ...more(g, 3, [[3, '{Jaja igual|Ya merito} {😂|}']])] },
	{ key: 'tra:guardia', kind: ['trabajo'], season: ['navidad'], lines: g => [
		[0, '{¿Quién se queda de guardia el 24?|¿Ya está el rol de vacaciones?|¿Quién trabaja el 24 y el 31?}'],
		[1, '{Yo el 24 no puedo|Yo me quedo el 31|Ya lo mandó la jefa} {😕|👍|}'], [2, '{Yo me quedo el 24, no hay problema|Sorteémoslo} {👍|😂|}'],
		[0, '{Va, gracias|Perfecto, así quedamos} {🙏|}']] },
	{ key: 'tra:cafe', kind: ['trabajo'], when: ['morning', 'work'], lines: g => [
		[0, '{¿Alguien quiere café? Voy a la tienda|Voy por café, ¿les traigo?} {☕|}'], [1, '{Yo, uno americano|Yo un capuchino|Yo un té} {🙏|☕|}'],
		[2, '{Yo no, gracias|Yo uno igual} {🙏|}'], [0, '{Va|Sale, ahorita regreso} {👍|}']] },
	{ key: 'tra:tarde', kind: ['trabajo'], when: ['morning'], lines: g => [
		[0, '{Voy tarde, hay mucho tráfico|Llego en 15, se me hizo tarde} {😩|🚗|}'], [1, '{Aquí te cubro|No ha llegado la jefa, apúrate} {👍|😬|}'],
		[0, '{Gracias|Te debo una} {🙏|}']] },

	{ key: 'tra:chisme', kind: ['trabajo'], lines: g => { const n = g.pick(['el de compras', 'la de contabilidad', 'Memo', 'Rosy', 'el nuevo', 'la licenciada']); return [
		[0, `{¿Ya supieron que ${n} renunció?|¿Supieron que ${n} se va?|Dicen que ${n} se cambia de área}`], [1, '{¡¿Neta?!|No sabía|¿Y eso?} {😳|👀|}'],
		[2, '{Sí, desde la semana pasada|Le ofrecieron algo mejor|Yo ya sabía} {👀|😅|}'], [0, '{Lo vamos a extrañar|Pues que le vaya bien|A ver a quién ponen} {😕|🙌|}']] } },
	{ key: 'tra:manana', kind: ['trabajo'], not: ['work'], lines: g => [
		[0, '{¿Mañana entramos a la hora de siempre?|¿Mañana es horario normal?|¿Mañana se trabaja normal?}'],
		[1, '{Sí, normal|Creo que sí|A las 9, como siempre} {👍|}'], [2, '{Yo entendí lo mismo|Sí, normal} {👍|}'], [0, g.h >= 20 || g.h < 4 ? '{Va, gracias|Ok, buenas noches} {🙏|🌙|}' : '{Va, gracias|Ok, gracias} {🙏|👍|}']] },

	// ---------- Cualquiera ----------
	{ key: 'gen:frio', season: ['frio'], lines: g => [
		[0, g.h < 12 ? '{Qué frío está haciendo|Hoy amaneció helado} {🥶|}' : '{Qué frío está haciendo|Está helando} {🥶|}'], [1, '{Ni me digas|Horrible} {🥶|}'], [2, '{Día de pozole|Día de quedarse en la cama} {😂|🍲|😴}']] },
	{ key: 'gen:diciembre', season: ['navidad'], lines: g => [
		[0, '{Ya llegó diciembre|Ya es diciembre y no siento que haya pasado el año} {🎄|😩|}'], [1, '{Se pasó volando|Ya mero se acaba el año} {😩|🎄|}'],
		...g.pick([[[2, '¿Ya pusieron el árbol? {🎄|}'], [0, '{Yo sí, desde el puente|Yo todavía no|Ya merito} {🎄|😂|}']],
			[[2, 'Ya quiero vacaciones {😴|😩|}'], [0, '{Igual, ya me urgen|Ya merito} {😩|🙌|}']]])] }
]

// Un solo mensaje para quien todavía no contesta (recién vinculado)
export const ONE_SHOT = [
	{ key: 'one:buenos-dias', when: ['morning'], tree: c => [`{Buenos días|Buen día} ${c.addrB || ''} {☀️|🙏|😊}, {que tengas bonito día|que te vaya bien hoy|bendiciones}`] },
	{ key: 'one:card-dia', when: ['morning'], tree: c => [{ m: 'card', card: 'morning', fb: '{Buenos días|Buen día} {☀️|🙏}' }] },
	{ key: 'one:buenas-noches', when: ['night'], tree: c => ['{Buenas noches|Que descanses} {🌙|😴|🙏}'] },
	{ key: 'one:card-noche', when: ['night'], tree: c => [{ m: 'card', card: 'night', fb: 'Buenas noches {🌙|}' }] },
	{ key: 'one:guardado', fresh: true, tree: c => ['{Ya guardé tu número nuevo|Ya te agregué a mis contactos|Ya te guardé, gracias por pasarme tu número} {👍|😊|🙌}'] },
	{ key: 'one:bienvenido', fresh: true, rel: ['familia', 'amigos'], tree: c => [`{Qué bueno que ya tienes WhatsApp de nuevo|Ya te tengo en mis contactos} ${c.addrB || ''} {😊|🙌|}`] },
	{ key: 'one:dia', when: ['morning', 'lunch'], tree: c => ['{Que tengas bonito día|Que te vaya súper bien hoy|Échale ganas hoy} {🙌|😊|💪}'] },
	{ key: 'one:domingo', rel: ['familia'], tree: c => ['{No se te olvide lo del domingo|Te esperamos el domingo} {😉|❤️|}'] },
	{ key: 'one:receta', rel: ['familia', 'amigos'], tree: c => ['{Luego te paso la receta que te dije|Luego te cuento lo que te dije} {😉|}'] },
	{ key: 'one:frio', season: ['frio'], tree: c => ['{Abrígate que está haciendo mucho frío|Cuídate del frío} {🥶|🧣|}'] },
	{ key: 'one:fin', when: ['weekend'], tree: c => [{ m: 'card', card: 'weekend', fb: '{Feliz fin de semana|Disfruta el fin} {🙌|😎}' }] },
	{ key: 'one:navidad', season: ['navidad'], tree: c => ['{Ya se siente la Navidad|Ya huele a diciembre} {🎄|✨|}'] },
	{ key: 'one:numero-viejo', fresh: true, tree: c => ['{Ya borré tu número viejo|Ya actualicé tu número en mis contactos|Listo, ya cambié tu número} {👍|😊|}'] },
	{ key: 'one:cuidate', rel: ['familia', 'amigos'], tree: c => [`{Cuídate mucho|Cuídate, eh} ${c.addrB || ''} {🙏|❤️|😊}`] },
	{ key: 'one:bendiciones', rel: ['familia'], tree: c => [`{Que Dios te bendiga|Bendiciones} ${c.addrB || ''} {🙏|❤️}`] },
	{ key: 'one:saludos', rel: ['familia', 'amigos'], tree: c => ['{Mándale saludos a todos|Saludos a todos por allá|Salúdame a tu familia} {❤️|🙏|😊}'] },
	{ key: 'one:marco', not: ['night'], tree: c => ['{Al rato te marco|Luego te marco para platicar|Al rato te hablo} {📞|😊|}'] },
	{ key: 'one:trabajo', when: ['work'], tree: c => ['{Hoy no paro de trabajar|Ando con mucho trabajo hoy} {😩|😅|}, {luego platicamos|al rato te escribo bien}'] },
	{ key: 'one:fotos', tree: c => ['{Luego te paso las fotos|Al rato te mando las fotos} {📸|😊|}'] },
	{ key: 'one:avisame', tree: c => ['{Cualquier cosa me avisas|Lo que se te ofrezca, me dices} {🙌|😊|👍}'] },
	{ key: 'one:gracias', tree: c => ['{Gracias por todo|Mil gracias por el favor|Gracias por lo del otro día} {🙏|😊|}'] },
	{ key: 'one:cafe', when: ['morning'], tree: c => ['{Ya con mi cafecito|Empezando el día con un cafecito} {☕|😊|}'] },
	{ key: 'one:comer', when: ['lunch'], rel: ['familia'], tree: c => ['{No se te olvide comer|Come bien, eh} {😋|🍲|}'] },
	{ key: 'one:lunes', when: ['monday'], tree: c => ['{Ánimo con el lunes|Feliz lunes} {💪|☕|😅}'] },
	{ key: 'one:pendiente', rel: ['trabajo'], when: ['work'], tree: c => ['{Mañana vemos lo pendiente|Luego vemos lo que quedó pendiente} {👍|}'] },
	{ key: 'one:aguinaldo', season: ['aguinaldo'], tree: c => ['{Ya merito el aguinaldo|Ya quiero que caiga el aguinaldo} {🙌|💸|😂}'] },
	{ key: 'one:posada', season: ['posadas'], rel: ['familia', 'amigos', 'trabajo'], tree: c => ['{No faltes a la posada|Ya mero la posada, no vayas a faltar} {🎄|🎉|😉}'] },
	{ key: 'one:quincena', season: ['quincena'], not: ['night'], tree: c => ['{Por fin quincena|Ya cayó la quincena} {🙌|💸|😂}'] }
]

// Lo que contesta un número nuevo, ya que puede escribir, a lo que le mandaron en sus primeras 24 h
// (y lo que le responde el otro). Sin @/# porque son líneas sueltas.
const GRACE_REPLIES = {
	fresh: ['{¡Gracias!|Gracias por guardarme|¡Gracias! Yo también ya te guardé} {😊|🙏|👍}', '{De nada|Va|Para lo que se ofrezca} {😊|👍|🙌}'],
	greet: ['{Perdón, apenas vi tu mensaje|Hasta ahorita vi tu mensaje|Ay, perdón, no lo había visto} {😅|}, {gracias, igualmente|igualmente, gracias} {😊|🙏|}', '{No te preocupes|Jaja no pasa nada|Va, saludos} {😊|👋|}'],
	domingo: ['{Perdón, apenas vi tu mensaje|Hasta ahorita lo vi} {😅|}, {sí, ahí estaré|va, no se me olvida} {😊|👍|}', '{Va, te esperamos|Sale} {❤️|👍|}'],
	receta: ['{Perdón, apenas lo vi|Hasta ahorita lo vi} {😅|}, {va, gracias|sí, porfa} {😊|🙏|}', '{Sale, al rato te la paso|Va, luego te digo} {👍|😊|}'],
	frio: ['{Perdón, apenas vi tu mensaje|Hasta ahorita lo vi} {😅|}, {gracias, tú también cuídate|sí, está durísimo el frío} {🥶|🙏|}', '{Igual tú|Sí, abrígate} {🧣|😊|}'],
	navidad: ['{Perdón, apenas lo vi|Hasta ahorita lo vi} {😅|}, {sí, ya se siente|ya mero las posadas} {🎄|😊|}', '{Jaja sí|Ya mero} {🎄|✨|}'],
	ok: ['{Perdón, apenas vi tu mensaje|Hasta ahorita lo vi|Ay, perdón, no lo había visto} {😅|}, {va, gracias|sale, gracias} {😊|👍|}', '{Va|Sale|No te preocupes} {😊|👍|}'],
	later: ['{Perdón, apenas vi tu mensaje|Hasta ahorita lo vi} {😅|}, {va, cuando puedas|sale, aquí ando} {😊|👍|}', '{Va|Sale} {👍|😊|}'],
	gracias: ['{Perdón, apenas lo vi|Hasta ahorita lo vi} {😅|}, {de nada|no hay de qué|para eso estamos} {😊|🙏|}', '{🙏|😊|❤️}'],
	cafe: ['{Perdón, apenas lo vi|Hasta ahorita lo vi} {😅|}, {qué rico|se me antojó} {☕|😋|}', '{Jaja sí|Bien rico} {☕|😊|}'],
	dinero: ['{Perdón, apenas lo vi|Hasta ahorita lo vi} {😅|}, {jaja sí, ya urge|ya merito} {🙌|💸|}', '{Jaja sí|Ya merito} {🙌|😂|}']
}
// Qué respuesta va con cada mensaje suelto (lo que no está aquí se contesta como saludo: «gracias, igualmente»)
const GRACE_KIND = {
	guardado: 'fresh', bienvenido: 'fresh', 'numero-viejo': 'fresh', domingo: 'domingo', receta: 'receta', frio: 'frio', navidad: 'navidad', posada: 'navidad',
	marco: 'later', trabajo: 'later', fotos: 'later', pendiente: 'later', avisame: 'ok', gracias: 'gracias', cafe: 'cafe', aguinaldo: 'dinero', quincena: 'dinero'
}
export function graceReply(key) {
	const k = GRACE_KIND[/one:([\w-]+)/.exec(key || '')?.[1]] || 'greet'
	return [...GRACE_REPLIES[k]]
}

// Primer mensaje entre dos números que nunca habían hablado
const greetH = c => (c.h >= 5 && c.h < 12 ? 'Buen día' : c.h >= 12 && c.h < 19 ? 'Buenas tardes' : 'Buenas noches')
const AREAS = { oficina: [['de contabilidad', 'para lo de las facturas'], ['de recursos humanos', 'para lo de tus papeles']], compu: [['de sistemas', 'por si algo falla con tu compu']], ventas: [['de ventas', 'para lo de los pedidos']], planta: [['de almacén', 'para lo de las entregas']], banco: [['de la sucursal', 'para lo de los depósitos']] }
// «el hospital» → «del hospital» / «en el hospital» (si trabaja en la calle o en su casa, «del trabajo»)
const deAt = (at, pre = 'de') => (!at || /calle|casa|ruta/.test(at) ? (pre === 'de' ? 'del trabajo' : 'en el trabajo') : pre === 'de' && at.startsWith('el ') ? `del ${at.slice(3)}` : `${pre} ${at}`)
// «Me robaron el celular / se me cayó al agua»: número nuevo con su historia
const phoneStory = c => { const [what, ok] = c.pick([['me robaron el celular', '{Sí, nomás el susto|Sí, todo bien, nada más el susto}'], ['se me cayó el celular al agua', '{Sí, nada más perdí mis fotos|Sí, todo bien, ya ni modo}'], ['se me descompuso el celular', '{Sí, pero ya no prendió|Sí, ya lo di por perdido}']]); return [
	`${c.addrB ? `${T(c.addrB)}, s` : 'Hola, s'}oy ${c.A.first}, ${what} {😩|🤦|}, este es mi número nuevo`,
	['{¡No manches! ¿Estás bien?|¿Pero estás bien?|¡Qué mala onda! ¿Todo bien?} {😳|😮|}', [`${ok} {😅|😩|}`, ['{Qué bueno|Lo bueno es que estás bien} {🙏|❤️|}, ya te guardé', ['{Gracias|Gracias, pásale mi número a los demás} {🙏|😊|}', null]]]],
	['{Uy, qué coraje|Ay, qué mala suerte} {😩|😮|}, ya te guardé', ['{Gracias|Sí, ni modo} {🙏|😅|}', null]]] }
export const FIRST_CONTACT = {
	familia: [
		c => [`{Hola|Holaa} ${c.addrB}, {este es mi número nuevo|cambié de número, este es el nuevo|te escribo de mi número nuevo} {🙌|😊|}, {guárdalo|agrégalo}`,
			['{Va, ya lo guardé|Ok, ya te agregué|Sale} {👍|🙌|}', ['{Gracias|Va} {😊|❤️|}', null], ['¿Y el otro?', ['{Lo perdí|Se me descompuso el celular|Ya no lo voy a usar}', ['{Ah, ok|Va, ya te guardé} {👍|}']]]],
			[`{¡Hola ${c.addrA}!|Hola} {¿Cómo estás?|¿Qué pasó con el otro?}`, ['{Bien, gracias, nada más cambié de número|Se me descompuso el otro cel} {😅|}', ['{Va, ya te guardé|Ok, ya lo agregué} {👍|}']]]],
		c => [`${c.addrB ? `${c.addrB.replace(/^./, m => m.toUpperCase())}, ` : ''}{soy ${c.A.first}|habla ${c.A.first}}, {me pasó tu número mi mamá|me dio tu número mi tía}, {para tenerte en el WhatsApp|para que me tengas}`,
			[`{¡Hola ${c.A.first}!|¡Qué gusto!} {Ya te guardé|Ahorita te agrego} {😊|❤️|}`, ['{Saludos a todos por allá|Un abrazo} {❤️|🙏|}', ['{Igualmente|Igual, salúdame a los tuyos} {❤️|}', null]]]],
		c => [`{Hola|Holaa} ${c.addrB}, soy ${c.A.first} {😊|👋|}, {me cambié de compañía y ahora tengo este número|ya tengo WhatsApp en este número}, {¿me guardas?|guárdame porfa}`,
			[`{¡Hola ${c.addrA}!|¡Hola!} {Claro, ya te guardé|Va, ya te agregué} {❤️|😊|}`, ['{Gracias|Va, gracias} {😊|🙏|}', null], ['{¿Cómo están por allá?|¿Cómo está la familia?}', ['{Todos bien, gracias a Dios|Bien, aquí con mucho trabajo} {🙏|😊|}', ['{Qué bueno|Me da gusto} {❤️|}', null]]]]],
		phoneStory
	],
	amigos: [
		c => [`{Qué onda|Hola|Qué tal}, soy ${c.A.first}, {este es mi número nuevo|cambié de número}`,
			[`{¡Qué onda ${c.A.first}!|¡Hola ${c.A.first}!} {Ya te guardé|Va, ya lo agregué} {👍|🙌|}`, ['{Va|Sale} {👍|}, {¿cómo has estado?|¿qué cuentas?}', ['{Bien, aquí trabajando|Todo bien, con mucho trabajo} {😊|}', ['{Qué bueno|Igual, aquí andamos} {🙌|}', null]]], null]],
		c => { const via = c.pick(['Toño', 'Memo', 'mi prima', 'Lupita', 'tu primo']); return [`{Hola, ¿eres ${c.B.first}?|Hola, ¿${c.B.first}?} {Me pasó tu número ${via}|${T(via)} me pasó tu número}`,
			['{Sí, ¿quién habla?|Sí, soy yo, ¿quién es?|Hola, sí, ¿quién eres?}', [`{Soy ${c.A.first}, nos conocimos en la fiesta de ${via}|Soy ${c.A.first}, ${c.A.g === 'a' ? 'la amiga' : 'el amigo'} de ${via}} {😅|👋|}`, ['{¡Ah, claro! Ya te guardé|Ahh, ya, ya me acordé|Ya me acordé, qué onda} {😂|🙌|}', ['{Jaja va|Va, ya quedamos agregados} {😊|👍|}', null]]]]] },
		c => { const [ctx, fol, ans] = c.pick([
			['del gym', '{A ver si coincidimos en el gym|Nos vemos en el gym}', '{Va, ahí nos vemos|Sale, yo voy en las mañanas} {💪|👍|}'],
			['de la boda de Toño', '{Estuvo buena la fiesta, ¿no?|Qué buena estuvo la boda}', '{Sí, buenísima|Sí, todavía ando cansad@} {😂|🎉|}'],
			['del fut', '{¿Vas a ir a jugar el domingo?|¿El domingo hay partido?}', '{Sí, ahí nos vemos|Creo que sí, a las 10} {⚽|👍|}'],
			['de la escuela de los niños', '{Para avisarnos de las juntas|Así nos pasamos las tareas}', '{Sí, perfecto|Va, para lo que se ofrezca} {👍|😊|}']]); return [
			`{Qué onda|Hola|Holaa}, soy ${c.A.first} ${ctx} {👋|😄|}, {quedamos de agregarnos|me pasaste tu número el otro día}`,
			[`{¡Qué onda ${c.A.first}!|¡Ah, hola!|¡Hola! Sí, claro} {Ya te guardé|Va, ya te agregué} {👍|😄|}`, [fol, [ans, null]], null]] },
		phoneStory
	],
	trabajo: [
		c => [`${c.h >= 5 && c.h < 12 ? '{Buen día|Hola, buen día}' : c.h >= 12 && c.h < 19 ? '{Buenas tardes|Hola, buenas tardes}' : '{Buenas noches|Hola, buenas noches}'}, soy ${c.A.first} {de la oficina|del trabajo}, {me pasaron tu número|me dieron tu número en recursos humanos} {👋|}`,
			[`{Hola ${c.A.first}|Mucho gusto}, {ya te guardé|aquí estoy para lo que se ofrezca} {👍|🙌|}`, ['{Gracias|Igualmente} {🙏|👍|}', null]]],
		c => [`{Hola ${c.B.first}|Buenas, ${c.B.first}|Qué tal}, soy ${c.A.first}, {me agregaron al grupo del trabajo y vi tu número|te escribo para tenerte agregad#|te agrego para lo del trabajo|te guardé del grupo de la chamba}`,
			['{¡Hola! Ya te guardé|Hola, mucho gusto} {👍|😊|}', ['{Igualmente|Gracias} {🙌|}', null]]],
		c => {
			// El área sale de su trabajo (una maestra no se presenta como «la de recursos humanos») y solo en horario de oficina
			const opts = AREAS[c.A.job?.cat]
			if (!opts || c.h < 8 || c.h >= 20) return [`{Hola ${c.B.first}|Qué tal ${c.B.first}}, soy ${c.A.first} {del trabajo|${deAt(c.A.job?.at)}}, {te escribo para tenerte agregad#|para que tengas mi número}`,
				['{Hola, mucho gusto|Ya te guardé|Hola, sí, ya te agregué} {👍|😊|}', ['{Igualmente|Gracias} {🙌|}', null], null]]
			const [area, why] = c.pick(opts)
			return [`${greetH(c)}, soy ${c.A.first} ${area} {👋|}, te escribo para que tengas mi número, ${why}`,
				[`{Hola ${c.A.first}, mucho gusto|Gracias, ya te guardé|Perfecto, ya te agregué} {👍|🙌|}`, ['{Igualmente|A tus órdenes} {🙌|👍|}', null], null]]
		},
		c => [`{Hola|Qué tal}, soy ${c.A.first}, {entré hace poco|soy nuev@} {en el trabajo|${deAt(c.A.job?.at, 'en')}}, {me pasaron tu número|me dijeron que te escribiera}`,
			['{Hola, bienvenid#|Ah, hola, mucho gusto|Bienvenid#} {🙌|😊|}', ['{Gracias|Gracias, cualquier cosa te pregunto} {🙏|😅|}', ['{Claro, a la orden|Sí, sin pena} {👍|}', null]]]]
	],
	conocidos: [
		c => [`${c.h >= 5 && c.h < 12 ? 'Hola, buen día' : c.h >= 12 && c.h < 19 ? 'Hola, buenas tardes' : 'Hola, buenas noches'}, soy ${c.A.first}, ${c.A.g === 'a' ? '{la vecina de enfrente|la vecina del 4|la de la tienda}' : '{el vecino de enfrente|el vecino del 4|el de la tienda}'} {👋|}`,
			[`{Hola ${c.A.first}, mucho gusto|Ah, hola, ya te guardé|Hola, qué tal} {😊|👍|}`, ['{Igualmente|Gracias, para lo que se ofrezca} {🙌|😊|}', null]]],
		c => [`${c.h >= 5 && c.h < 12 ? '{Hola, buen día|Buen día}' : c.h >= 12 && c.h < 19 ? '{Hola, buenas|Buenas tardes}' : '{Hola, buenas|Buenas noches}'}, ¿${c.B.first}? Me pasaron su número {en el grupo de la colonia|en la junta de vecinos}`,
			['{Sí, soy yo|Sí, dígame} {😊|}', [`{Soy ${c.A.first}, para tenerl# agregad#|Mucho gusto, soy ${c.A.first}}`, ['{Mucho gusto|Igualmente} {🙌|}', null]]]],
		c => {
			// Solo si de veras tiene un hijo en la escuela (y el otro también tiene niños)
			const kid = (c.A.kids || []).find(k => k.age >= 4 && k.age <= 15)?.first
			if (!kid || !(c.B.kids || []).length) return [`${greetH(c)}, soy ${c.A.first}, ${c.A.g === 'a' ? '{la vecina de la esquina|la del 6}' : '{el vecino de la esquina|el del 6}'}, {me pasaron su número en el grupo de la colonia|para tenerl# agregad#} {👋|}`,
				['{Hola, mucho gusto|Ah, hola, ya l# guardé} {😊|👍|}', ['{Igualmente, para lo que se ofrezca|Gracias} {🙌|😊|}', null]]]
			return [
			`${greetH(c)}, soy ${c.A.first}, ${c.A.g === 'a' ? 'la mamá' : 'el papá'} de ${kid}, {del salón de los niños|de la escuela} {👋|😊|}, {para tenerl# agregad#|me pasaron su número en la junta}`,
			['{Ah, hola, mucho gusto|Hola, sí, ya l# guardé} {😊|👍|}', ['{Igualmente, para lo de las tareas|Mucho gusto, cualquier cosa de la escuela nos avisamos} {🙌|😊|}', ['{Claro|Sí, perfecto} {👍|}', null]]]] }
	]
}

// Primer mensaje hacia un número que se acaba de vincular: le escribe el otro («me pasaron tu número nuevo») y él contesta.
// Es lo más natural y lo que menos riesgo tiene: un número nuevo que recibe y contesta, no uno que les escribe a todos.
export const WELCOME = {
	familia: [
		c => [`{Hola|Holaa} ${c.addrB}, soy ${c.A.first}, {me pasó mi mamá tu número nuevo|me dijeron que ya tienes número nuevo} {😊|👋|}`,
			[`{¡Hola ${c.addrA}!|¡Hola!} {Sí, ya es este|Sí, este es el bueno} {😊|🙌|}`, ['{Va, ya te guardé|Ok, ya te agregué} {👍|❤️|}', ['{Gracias, yo también ya te guardé|Va, igual yo} {😊|🙌|}', null], null]],
			[`{¡Hola ${c.addrA}!|¡Qué gusto!} {Ya te guardé|Ahorita te agrego} {❤️|😊|}`, ['{¿Y qué pasó con el otro?|¿Y por qué cambiaste?}', ['{Se me descompuso el celular|Ya casi no tenía señal con la otra compañía|Me salió más barato este plan} {😅|}', ['{Ah, ya|Bueno, ya quedaste guardad#} {👍|}', null]]]]],
		c => [`{Hola|Holaa} ${c.addrB}, {¿este es tu número nuevo?|¿ya es este tu número?}`,
			['{Sí, ya es este|Sí, guárdalo} {🙌|👍|}', ['{Listo, ya quedó|Va, ya te guardé} {😊|👍|}', ['{Gracias|Va} {❤️|😊|}', null], null]],
			['{Sí|Sí, este}, ¿quién habla?', [`{Soy ${c.A.first}|${c.A.first}, ¿ya no me tienes?} {😂|😅|}`, ['{¡Ay, perdón! Es que|Jaja perdón, es que} {perdí mis contactos|todavía no paso mis contactos} {😅|🙈|}', ['{No te preocupes|Jaja no pasa nada} {😊|}', null]]]]],
		c => [`{Hola|Holaa} ${c.addrB} {👋|😊|}, {para que me guardes en tu número nuevo|te escribo para que tengas mi número}, soy ${c.A.first}`,
			[`{Gracias|Va, gracias} ${c.addrA}, {ya te guardé|ya te agregué} {😊|🙌|}`, ['{¿Cómo estás?|¿Cómo va todo?}', ['{Bien, gracias a Dios|Todo bien, aquí con mucho trabajo} {🙏|😊|}, ¿{y tú|ustedes}?', ['{Bien también|Todos bien}, {gracias|gracias a Dios} {❤️|🙏|}', null]]], null]]
	],
	amigos: [
		c => { const via = c.pick(['Toño', 'Memo', 'Lupita', 'Beto']); return [`{Qué onda|Hola|Qué tal} ${c.B.first}, soy ${c.A.first}, {me pasó ${via} tu número nuevo|${via} me pasó tu número} {👋|😄|}`,
			['{¡Qué onda!|¡Hola!} {Sí, este es el nuevo|Sí, ya es este} {🙌|😄|}', ['{Va, ya te guardé|Sale, ya te agregué} {👍|}', ['{Va, igual|Gracias} {👍|🙌|}', null], null], ['¿{Cómo has estado|Qué cuentas}?', ['{Bien, aquí trabajando|Todo tranquilo} {😊|}, ¿y tú?', ['{Igual, aquí andamos|Bien también} {🙌|}', null]]]]] },
		c => [`{¿${c.B.first}?|Hola, ¿eres ${c.B.first}?} Soy ${c.A.first}, {el número que tenía ya no sale|me dijeron que ya cambiaste de número} {😅|👋|}`,
			['{Sí, ya cambié|Sí, ya es este} {😅|👍|}', ['{Ah, ya decía|Va, ya lo cambié en mis contactos} {😂|👍|}', ['{Jaja sí, perdón, no le avisé a nadie|Gracias, te iba a avisar} {😅|🙈|}', null], null]]],
		c => [`{Ya supe que estrenas número|Ya me pasaron tu número nuevo} {😂|👀|}`,
			['{Jaja sí|Sí, apenas}, ¿quién habla?', [`{Soy ${c.A.first}|${c.A.first}, ¿ya no te acuerdas?} {😂|😅|}`, ['{Ahh, ¡qué onda!|Ah, claro, perdón} {😂|😅|}, {ya te guardé|ahorita te agrego}', ['{Va|Sale} {👍|🙌|}', null]]]]],
		c => { const [ctx, fol, ans] = c.pick([
			['del gym', '{¿Sigues yendo en las mañanas?|¿Vas a ir hoy al gym?}', '{Sí, casi diario|Hoy no creo, ando cansad@|Sí, al rato voy} {💪|😅|}'],
			['del fut', '{¿Vas a ir a jugar el domingo?|¿Sí vas el domingo?}', '{Sí, ahí nos vemos|Creo que sí} {⚽|👍|}'],
			['de la prepa', '{¿Cómo te ha ido?|¿Qué ha sido de tu vida?}', '{Bien, trabajando mucho|Todo bien, ya sabes, en la chamba} {😅|🙌|}']]); return [
			`{Hola|Qué onda} ${c.B.first}, soy ${c.A.first} ${ctx}, {este ya es tu número, ¿no?|¿este es el nuevo?} {👋|😄|}`,
			['{Sí, este es|Sí, ya es este} {🙌|👍|}', [fol, [ans, ['{Va|Qué bueno} {🙌|👍|}', null], null]], ['{Va, ya te guardé|Sale, ya te agregué} {👍|🙌|}', null]]] }
	],
	trabajo: [
		c => [`${greetH(c)}, soy ${c.A.first} {del trabajo|de la oficina}, {me pasaron tu número nuevo|me dieron tu número} {👋|}`,
			['{Hola, mucho gusto|Hola, sí, ya es este mi número} {👍|😊|}', ['{Perfecto, ya te guardé|Va, gracias} {👍|🙌|}', ['{Igual, gracias|A la orden} {🙌|}', null], null]]],
		c => [`{Hola|Qué tal} ${c.B.first}, {¿ya es este tu WhatsApp?|¿este ya es tu número?} Soy ${c.A.first} {del trabajo|de la chamba}`,
			['{Sí, este es|Sí, ya es este} {👍|}', ['{Va, te agrego al grupo|Listo, ya te guardé} {🙌|👍|}', ['{Gracias|Va, gracias} {🙏|👍|}', null]]]],
		c => [`${greetH(c)} ${c.B.first}, soy ${c.A.first}, {te escribo para que tengas mi número|para lo que necesites del trabajo} {👋|👍|}`,
			['{Gracias, ya te guardé|Perfecto, gracias} {🙏|👍|}', ['{Va, ahí te aviso cualquier cosa|Sale, bienvenid#} {🙌|}', null], null]]
	],
	conocidos: [
		c => [`${greetH(c)}, soy ${c.A.first}, ${c.A.g === 'a' ? '{la vecina de enfrente|la vecina del 4|la de la tienda}' : '{el vecino de enfrente|el vecino del 4|el de la tienda}'}. {Me pasaron su número|Le escribo para tener su número} {👋|}`,
			['{Hola, mucho gusto|Ah, hola, sí, este es} {😊|👍|}', ['{Gracias, ya l# guardé|Igualmente, para lo que se ofrezca} {🙌|😊|}', ['{Gracias|Igualmente} {🙏|😊|}', null], null]]],
		c => [`{Hola|Buenas}, ¿${c.B.first}? {Me dieron este número en la junta de vecinos|Me pasaron este número en el grupo de la colonia}`,
			['{Sí, soy yo|Sí, dígame} {😊|}', [`{Soy ${c.A.first}, para tenerl# agregad#|Mucho gusto, soy ${c.A.first}} {👋|}`, ['{Mucho gusto, ya l# guardé|Igualmente, gracias} {🙌|👍|}', null]]]]
	]
}
// En el grupo, cuando entra un número nuevo: uno lo presenta, lo saludan y él contesta. who: 0 y 1 = los de siempre, 2 = el nuevo
export const welcomeGroup = (name, g) => {
	const o = g === 'a' ? 'a' : 'o'
	const fin = [[0, '{Qué bueno, ya estamos todos|Ya nada más falta que se ponga de acuerdo la bola|Va, ya quedó} {😂|🙌|}'], [2, '{Jaja sí|Aquí ando para lo que se ofrezca} {😂|🙌|}']]
	const w = [
		[[0, `{Ya agregué a ${name}|Les agrego a ${name}, es su número nuevo} {🙌|👋|}`], [1, `{Bienvenid${o}|Hola} ${name} {👋|🎉|}`], [2, '{Hola a todos|Hola, gracias por agregarme} {👋|😊|}']],
		[[0, `{Este es el número nuevo de ${name}, guárdenlo|${name} cambió de número, ya lo agregué} {👍|}`], [1, '{Va, ya lo guardé|Listo, gracias} {👍|}'], [2, '{Gracias|Sí, este es el bueno, el otro ya no} {😅|🙌|}']],
		[[2, '{Hola a todos|Buenas, ya estoy por acá} {👋|😄|}'], [0, `{¡${name}!|Ya era hora} {😂|🙌|}`], [1, `{Bienvenid${o}|Qué onda ${name}} {🎉|👋|}`]]
	]
	return [...w[Math.floor(Math.random() * w.length)], ...fin.slice(0, Math.floor(Math.random() * 3))]
}
