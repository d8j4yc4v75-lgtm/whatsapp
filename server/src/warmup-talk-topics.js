// Banco de temas para las charlas del calentamiento (parte 1). Cada tema arma un árbol de diálogo: el primer renglón lo
// dice quien saca el tema (A), las respuestas alternan (B, A, B…) y cada rama es coherente con lo que se dijo antes.
// c.A / c.B: la vida de cada uno (trabajo, hijos, mascota, equipo…). «@» = terminación del que habla, «#» = del que escucha.
// Un texto que empieza con «+» lo dice la misma persona (mensaje seguido).

// Cómo le fue en el trabajo según a qué se dedica
const JOB = {
	salud: { busy: ['tuve guardia toda la noche', 'hubo muchísimos pacientes', 'llegaron varias urgencias seguidas', 'no me senté en todo el turno'], ok: ['estuvo tranquilo, pocos pacientes', 'nada más papeleo', 'tranquilo, por fin'] },
	escuela: { busy: ['calificando exámenes', 'los niños andaban insoportables', 'preparando lo del festival', 'junta con papás toda la tarde'], ok: ['tranquilo, los niños se portaron bien', 'bien, hoy salimos temprano'] },
	oficina: { busy: ['cierre de mes, ya sabes', 'mil pendientes', 'juntas todo el día', 'el sistema estuvo fallando'], ok: ['tranquilo, poco trabajo', 'bien, salí temprano'] },
	ventas: { busy: ['vino muchísima gente', 'inventario todo el día', 'no paré de atender clientes'], ok: ['flojo, casi no hubo ventas', 'tranquilo, poca gente'] },
	chofer: { busy: ['hice como 20 viajes', 'tráfico todo el día', 'me tocaron puros viajes largos'], ok: ['pocos viajes, flojo', 'tranquilo, me regresé temprano'] },
	planta: { busy: ['falló una máquina y fue un caos', 'producción a tope', 'auditoría todo el día'], ok: ['tranquilo, todo en orden', 'bien, sin broncas'] },
	banco: { busy: ['fila larguísima todo el día', 'quincena, imagínate', 'se cayó el sistema dos veces'], ok: ['tranquilo para ser banco', 'bien, poca gente'] },
	compu: { busy: ['un error en el sistema que no salía', 'entregas para ayer', 'juntas y más juntas'], ok: ['tranquilo, puros detalles', 'bien, terminé temprano'] },
	taller: { busy: ['llegaron como seis carros', 'un motor que no quedaba', 'puros clientes con prisa'], ok: ['tranquilo, puro cambio de aceite', 'flojo, poco trabajo'] },
	estetica: { busy: ['no paré de cortar', 'puros tintes y peinados', 'llegaron tres novias a peinarse'], ok: ['flojo, pocas clientas', 'tranquilo'] },
	cocina: { busy: ['estuvo lleno el restaurante', 'no paramos ni para comer', 'un evento de 80 personas'], ok: ['tranquilo, poca gente', 'bien, salí temprano'] },
	negocio: { busy: ['vendí bien hoy', 'surtiendo la tienda todo el día', 'no paró de venir gente'], ok: ['flojo, casi no vino nadie', 'tranquilo'] },
	uni: { busy: ['exámenes y tareas', 'exposición en equipo', 'entregas de fin de semestre'], ok: ['clases tranquilas', 'bien, salimos temprano'] }
}
const jobOf = l => JOB[l.job.cat] || JOB.oficina
const atWork = l => ({ uni: 'en la uni, en clase', chofer: 'en la calle, haciendo viajes', compu: 'aquí en la casa, trabajando', negocio: 'aquí en la tiendita' }[l.job.cat] || `aquí en ${l.job.at}`)
const FOOD = ['tacos de pastor', 'pozole', 'enchiladas', 'una torta', 'comida corrida', 'pollo con arroz', 'milanesa', 'sopa de fideo', 'chilaquiles', 'tostadas', 'quesadillas', 'tortas de papa', 'chiles rellenos', 'flautas', 'carne en su jugo', 'mole con arroz']
const DESAYUNO = ['chilaquiles', 'unos huevitos a la mexicana', 'pan con café', 'un tamal y atole', 'molletes', 'fruta con yogurt', 'unas sincronizadas', 'nomás un café']
const CENA = ['pan con café', 'quesadillas', 'unos tacos', 'cereal', 'unas tostadas', 'sobras de la comida', 'un elote', 'unos tamales']
const ANTOJO = ['unos tacos', 'unos elotes', 'unos esquites', 'unos churros', 'una pizza', 'unas hamburguesas', 'unos tamales', 'una nieve', 'unas papas', 'un pozole']
const SERIES = ['una de narcos', 'una coreana', 'una de policías', 'una de misterio', 'La casa de papel otra vez', 'una de zombies', 'una novela turca', 'Stranger Things', 'una de abogados']
const PELIS = ['una de terror', 'una de acción', 'una comedia', 'la de Marvel nueva', 'una de Disney con los niños', 'una de risa']
const TEAMRIVAL = { América: ['Chivas', 'Pumas', 'Cruz Azul'], Chivas: ['América', 'Atlas'], 'Cruz Azul': ['América', 'Pumas'], Pumas: ['América', 'Cruz Azul'], Tigres: ['Rayados'], Rayados: ['Tigres'], Atlas: ['Chivas'], Toluca: ['América'], León: ['Chivas'], Santos: ['Monterrey'] }
// Equipos con artículo: «el América», «las Chivas», «los Pumas»
const TEAM_ART = { Chivas: 'las', Pumas: 'los', Tigres: 'los', Rayados: 'los' }
export const teamPl = t => Boolean(TEAM_ART[t])
export const teamEl = t => `${TEAM_ART[t] || 'el'} ${t}`
export const teamDel = t => (TEAM_ART[t] ? `de ${TEAM_ART[t]} ${t}` : `del ${t}`)
export const teamAl = t => (TEAM_ART[t] ? `a ${TEAM_ART[t]} ${t}` : `al ${t}`)
const teamTu = t => `${TEAM_ART[t] ? 'tus' : 'tu'} ${t}`
const n_ = (t, v) => (teamPl(t) ? v + 'n' : v)
const score = (c, win) => { const a = c.int(1, 3), b = c.int(0, a - 1); return win ? `${a}-${b}` : `${b}-${a}` }

export const TOPICS = [
	// ---------- Saludos (solo para empezar) ----------
	{ key: 'saludo:como-estas', mid: false, w: 1.3, tree: c => ['{¿Cómo estás?|¿Cómo vas?|¿Qué tal todo?|¿Cómo te va?|¿Cómo andas?}',
		['{Bien, gracias|Muy bien|Bien, bien|Todo bien} {🙌|😊|}. ¿{Y tú|Tú qué tal|Tú cómo vas}?',
			['{Bien también|Todo tranquilo|Aquí, echándole ganas|Bien, gracias a Dios} {🙌|🙏|}', ['{Qué bueno|Me da gusto|Así me gusta} {😊|👏|}'], null],
			['Pues ahí, {cansad@|con mucho trabajo|un poco estresad@|con sueño} {😅|😩|}', ['{Ánimo|Ya mero es fin de semana|Échale ganas|Tómalo con calma} {💪|🙏|}', ['{Gracias|Sí, ya falta poco} {🙏|😅|}']]]],
		['{Pues ahí la llevo|Más o menos|Ahí vamos}, {con gripa|sin dormir bien|con muchas cosas encima} {😩|😕|}',
			['¿Y eso? ¿{Qué pasó|Todo bien}?',
				['{Nada grave, pura gripa|Mucho trabajo y poco sueño|Cosas de la casa, nada grave}, ya {pasará|se me quitará} {jaja|}',
					['{Cuídate mucho|Tómate algo y descansa|Ánimo, todo pasa} {🙏|❤️|}', ['Gracias {🙏|❤️|😊}']]]]]] },
	{ key: 'saludo:que-haces', mid: false, w: 1.1, tree: c => ['{¿Qué haces?|¿Qué andas haciendo?|¿En qué andas?|¿Qué haciendo?}',
		...(c.mo.work || c.B.job.turno ? [[`${atWork(c.B)} {😅|}`, ['{Ánimo|Ya falta poco|Uff} {💪|jaja|}', ['{Sí, ya merito|Jaja sí, ya quiero salir|Gracias} {🙌|}']], ['¿A qué hora sales?', ['{A las 6|Como a las 7|Hoy tarde, hay mucho pendiente|A las 3 hoy}', ['{Va|Ánimo|Uff, ya casi}']]]]] : []),
		['Nada, {aquí en la casa|viendo la tele|descansando|de flojera} {jaja|}, ¿y tú?', ['{Aquí, igual|Lo mismo|Aquí con los pendientes} {😅|jaja|}', ['{Jaja así se vale|Bien|Qué envidia} {😂|}'], null]],
		['{Haciendo de comer|Lavando ropa|Limpiando la casa|En el súper|Haciendo unos mandados}, ¿por?',
			['Nada, {para saludarte|para ver cómo estabas}', ['{Ay, qué lindo|Jaja gracias|Aquí andamos} {😊|🙌|}']],
			['Para ver si {querías ir por unos tacos al rato|te animabas a salir el fin|ya habías visto lo que te mandé}', ['{Jaja va, al rato te digo|Hoy no puedo, otro día|Sale, ¿a qué hora?|Todavía no lo veo, ahorita}']]]] },
	{ key: 'saludo:buenos-dias', mid: false, when: ['morning'], w: 1.1, tree: c => {
		const how = ['{Buenos días|Buen día} {🙌|☀️|}. {Bien, gracias, ¿y tú?|Con sueño jaja, ¿y tú?|Bien, ya con mi cafecito ☕, ¿y tú?}',
			['{Bien, gracias a Dios|Igual, con sueño|Bien, ya en chinga desde temprano} {😅|☕|}', ['{Ánimo|Que tengas bonito día|A darle} {💪|🙏|☀️}', null]],
			['Ya despiert@ desde las {5|6} {😩|}', ['{Uff|Madrugador#|Ánimo} {jaja|💪|}']]]
		return c.chance(0.35) ? ['Buenos días, ¿cómo amaneciste? {☀️|😊|🙏|}', how]
			: ['{Buenos días|Buen día} {☀️|😊|🙏|}', ['{Buenos días|Buen día} {🙌|☀️|😊|}', null, ['¿{Cómo amaneciste|Cómo dormiste}?', ['{Bien, gracias|Con sueño jaja|Bien, ¿y tú?} {😊|☕|}', null]]],
				['{Buen día|Buenos días} {😊|}, ¿{ya desayunaste|ya vas al trabajo|ya estás despiert#}?', ['{Todavía no|Apenas|Ya, gracias} {☕|jaja|}', ['{Va|Ok}, {que tengas buen día|ánimo hoy} {🙌|}']]]]
	} },
	{ key: 'saludo:buenas-noches', mid: false, when: ['night'], late: true, tree: c => ['{¿Sigues despiert#?|¿Andas despiert#?|¿Todavía despiert#?}',
		['{Sí, todavía|Aquí sigo|Apenas me estoy acostando} {jaja|😴|}, ¿qué pasó?',
			['Nada, {no podía dormir|para saber cómo estabas|me acordé de algo chistoso}', ['{Jaja|Ah, ok} {😂|}, {yo ya me voy a dormir|mañana me cuentas}', ['{Va, descansa|Sale, buenas noches} {😴|🌙|}']]],
			['{¿Mañana tienes que madrugar?|¿Mañana trabajas?}', ['{Sí, a las 7 entro|No, mañana descanso|Sí, como siempre} {😩|🙌|}', ['{Uff, a dormir entonces|Qué envidia|Descansa} {😴|}']]]],
		['{Ya casi|Ya estaba dormid@} {😴|}', ['{Perdón|Ups} {jaja|😅}, {mañana hablamos|descansa}', ['{Jaja va|Buenas noches} {🌙|}']]]] },

	// ---------- Comida ----------
	{ key: 'comida:ya-comiste', when: ['lunch'], w: 1.2, tree: c => { const f = c.pick(FOOD); return ['{¿Ya comiste?|¿Ya comiste algo?|¿Ya comiste o todavía no?}',
		[`{Sí, ya|Ya, hace rato}. ${f} {😋|🤤|}`,
			['{Qué rico|Se me antojó|Provecho} {🤤|😋|}', ['{Jaja|Estaba buenísimo} {😂|}, ¿{y tú|tú ya}?', ['{Yo todavía no|Apenas voy} {jaja|😅|}', ['{Ándale, come algo|No te malpases eh} {😂|}']], [`{Ya, unas quesadillas|Yo ya, ${c.pick(FOOD)}} {😋|}`, ['{Provecho|Rico} {😋|}']]]],
			['¿{Dónde|De dónde} {lo compraste|lo pediste}?', ['{Lo hice yo|Aquí en la fonda de la esquina|Lo pedí por Rappi|De la cocina económica} {jaja|}', ['{Ah, va|Está buena esa|Pásame el dato} {👌|}']]]],
		['{Todavía no|Apenas voy|No he tenido tiempo} {😩|😅|}', ['{¿Y eso?|Come algo|No te malpases}', ['{Mucho trabajo|No me ha dado tiempo|Ahorita como algo} {jaja|}', ['{Ándale|Va, provecho} {😅|🙏|}']]]],
		[`{Aquí en la casa hicieron|Hoy hay} ${f} {😋|}`, ['{Qué rico|Ya me dio hambre|Guárdame tantito} {🤤|jaja|}', ['{Jaja ven|Ya se acabó} {😂|}']]]] } },
	{ key: 'comida:desayuno', when: ['morning'], tree: c => ['{¿Ya desayunaste?|¿Qué desayunaste?}',
		[`{Sí, ${c.pick(DESAYUNO)}|${c.pick(DESAYUNO)}} {☕|}`, ['{Qué rico|Mmm} {😋|}', null], ['{Yo nomás un café|Yo apenas voy} {😅|☕|}', ['{Desayuna bien|Come algo, no te malpases} {🙏|}', null]]],
		[`${c.pick(DESAYUNO)}, ¿y tú?`, ['{Yo nomás un café|Yo apenas voy|Yo todavía nada} {😅|☕|}', ['{Desayuna bien|Come algo, no te malpases} {🙏|}', null]], [`{Yo ${c.pick(DESAYUNO)}|Yo igual} {😋|}`, null]],
		['{Todavía no|Nada, voy tarde|Nomás un café} {😩|☕}', ['{Desayuna algo|Cómprate un tamal|No te vayas sin comer} {😅|}', ['{Jaja va|Ahorita compro algo} {🙌|}']]]] },
	{ key: 'comida:cena', when: ['night'], not: ['late'], tree: c => ['{¿Ya cenaste?|¿Qué cenaste?}',
		[`{Sí, ${c.pick(CENA)}|${c.pick(CENA)}} {jaja|😋|}`, ['{Qué rico|Mmm} {😋|}', null], ['{Yo no he cenado|Yo apenas voy a cenar} {😅|}', ['{Ándale, cena algo|¿Y qué vas a cenar?}', ['{Unas quesadillas|Un cereal jaja|Lo que haya} {😅|}']]]],
		['{Todavía no|No tengo hambre|Ando a dieta} {jaja|😅}', ['{Jaja|Va} {😂|}, {yo sí cené bien|ya es tarde para cenar}']]] },
	{ key: 'comida:antojo', not: ['morning'], tree: c => { const a = c.pick(ANTOJO); return [`{Traigo un antojo de|Tengo ganas de|Se me antojó comer} ${a} {🤤|😩|}`,
		['{Uy sí|Nooo, no me digas eso|A mí también}, ¿{vamos|vamos al rato|caemos}?', ['{Va|Sale}, ¿a qué hora?', ['{Como a las 7|Saliendo del trabajo|En una hora}', ['{Va|Sale} {👍|🙌|}']]], ['{Va|Sale}, ¿a dónde?', ['{Donde siempre|A los de la esquina}', ['{Va|Sale} {👍|🙌|}']]], ['{Jaja ya quisiera, ando sin dinero|Mejor el fin de semana} {😂|}', ['{Jaja va|Ok, el sábado} {🤝|}']]],
		['{Pues cómprate|Ve por} unos {jaja|😂}', ['{Jaja ya voy|Ando a dieta|No tengo quien me acompañe} {😩|😂}', ['{Jaja ni modo|Yo te acompaño|Ándale, una vez al año no hace daño} {😂|}']]],
		[`Yo comí ${a} {ayer|el fin} {😋|}`, ['{Envidia|Qué mala|Y no me invitaste} {😂|😒}', ['{Jaja la próxima|Para la otra te invito} {🙌|}']]]] } },
	{ key: 'comida:receta', rel: ['familia', 'amigos'], tree: c => { const r = c.pick([['la salsa verde', 'tomate, chile serrano, ajo y cilantro, todo hervido y licuado'], ['el arroz', 'primero lo frío bien, luego jitomate licuado con ajo y cebolla, y el caldo'], ['los frijoles', 'en olla express con cebolla y ajo, ya después los frío con manteca'], ['el pozole', 'maíz pozolero, carne de puerco y el chile guajillo, lo dejo como 3 horas'], ['las enchiladas', 'la salsa con chile guajillo y ancho, y las tortillas pasadas por aceite']]); return [`¿Cómo haces ${r[0]}? {La mía nunca sale igual|Me quedó horrible la última vez} {😂|😩|}`,
		[`{Fácil|Mira}: ${r[1]} {👌|}`, ['{Ah, ok|Gracias|Va, lo voy a intentar} {🙏|}', ['{Luego me dices cómo te quedó|Ya me contarás} {jaja|😋|}', null]], ['¿Y cuánto {tiempo|le dejas}?', ['{Como 20 minutos|Hasta que hierva bien|Al tanteo, la neta} {jaja|}', ['{Jaja va|Ok, gracias} {🙏|}']]]],
		['{Uy, eso lo hace mi mamá|Ni idea, eso lo hace mi mamá} {jaja|😂}', ['{Jaja pregúntale porfa|Pregúntale y me dices} {😂|🙏|}', ['{Va, le pregunto|Ok, al rato te digo}']]], ['Ni idea, yo lo compro hecho {jaja|😂}', ['{Jaja igual debería hacer eso|Jaja va} {😂|}']]] } },
	{ key: 'comida:hice', rel: ['familia', 'amigos'], tree: c => { const d = c.pick(['pozole', 'mole', 'enchiladas', 'tamales', 'un pastel', 'chiles rellenos', 'flan', 'pan de elote']); return [`Hice ${d} {😋|🤤|}`,
		['{Qué rico|Mmm|Guárdame} {🤤|😋|}', ['{Jaja ven por tu plato|Te guardo tantito|Si vienes te doy} {😂|😊|}', ['{Al rato paso|Ojalá pudiera|Voy saliendo} {jaja|😂|🏃}', null]]],
		['¿{Y eso|Para qué ocasión|Y ese milagro}?', ['{Nada, se me antojó|Para la comida del domingo|Era para los niños} {jaja|}', ['{Ah, va|Guárdame un poco} {😋|}']]],
		['+{Me quedó bien rico|Me salió buenísimo} {😋|}, {la receta de mi mamá|primera vez que lo hago}', ['{Qué rico|Mmm|Pásame la receta} {🤤|😍|}', ['{Jaja te guardo tantito|Luego te la paso} {😊|}']]]] } },
	{ key: 'comida:tacos-salida', rel: ['amigos', 'trabajo'], when: ['afternoon', 'work'], tree: c => ['{¿Vamos por unos tacos saliendo?|¿Unos tacos saliendo del trabajo?|¿Cenamos tacos al rato?}',
		['{Va|Sale|Obvio}, ¿{a cuáles|dónde}?', [`{A los de siempre|A los de la esquina|A unos de ${c.pick(['pastor', 'suadero', 'canasta', 'birria', 'bistec'])}}`, ['{Va, ahí nos vemos|Sale, te veo allá|Perfecto} {🌮|👍|}']]],
		['{Hoy no puedo|Uy, hoy no}, {tengo que llegar temprano|ando sin dinero|ya quedé}, ¿{mañana|otro día}?', ['{Va, mañana|Sale, otro día|Ok, te tomo la palabra} {👍|}']]] },

	// ---------- Trabajo ----------
	{ key: 'trabajo:como-te-fue', rel: ['familia', 'amigos'], not: ['morning'], tree: c => { const j = jobOf(c.B); return ['{¿Cómo te fue en el trabajo?|¿Qué tal el trabajo hoy?|¿Cómo estuvo el día?}',
		[`{Pesado|Uff, pesado|Cansado}, ${c.pick(j.busy)} {😩|😮‍💨|}`, ['{Uff|Ánimo|Qué pesado} {💪|😅|}, ¿ya saliste?', ['{Ya, voy en camino|Apenas voy saliendo|Ya estoy en la casa} {🙌|}', ['{Descansa|Échate un rato|A descansar} {😴|🙏|}']]], ['¿Y eso?', ['Así es {esto|el trabajo} {jaja|😅}, {mañana será otro día|ni modo}', ['{Ánimo|Ya mero es fin de semana} {💪|}']]]],
		[`{Bien|Tranquilo}, ${c.pick(j.ok)} {🙌|😌|}`, ['{Qué bueno|Así se vale|Qué envidia} {😂|🙌|}', ['{Jaja de vez en cuando|Sí, hacía falta} {😅|}', null]]]] } },
	{ key: 'trabajo:queja', rel: ['familia', 'amigos'], tree: c => { const j = jobOf(c.A); return [`{Hoy fue un día pesadísimo|Qué día tan pesado|Ya no puedo más} {😩|😮‍💨}`,
		['{¿Por?|¿Qué pasó?|¿Y eso?}', [`${c.pick(j.busy)}, {y todavía me falta|y mañana igual|ya estoy muert@} {😩|}`, ['{Ánimo|Uff|Échale ganas} {💪|🙏|}, {ya casi es fin de semana|descansa hoy|tómate algo}', ['{Gracias|Sí, eso haré} {🙏|😴|}']]]],
		['{Ánimo|Uff, te entiendo|Igual yo} {💪|😩|}', ['{Gracias|Ni modo} {🙏|jaja|}, {así es esto|ya mero termina la semana}', null]]] } },
	{ key: 'trabajo:a-que-hora-sales', when: ['work'], rel: ['familia', 'amigos'], tree: c => ['{¿A qué hora sales hoy?|¿Hoy sales temprano?|¿Sales a la hora de siempre?}',
		['{A las 6|Como a las 7|A las 5 hoy|Hoy salgo tarde} {😩|🙌|}, ¿por?', ['{Para ver si pasabas por mí|Para ir a comer algo|Nada, para ver si nos veíamos}', ['{Va, te aviso cuando salga|Sale, ¿dónde?|Hoy no puedo, perdón} {👍|}']]],
		['{No sé, hay mucho trabajo|Quién sabe} {😩|}', ['{Uff|Ánimo} {💪|}, {avísame|me dices}', ['{Va|Ok} {👍|}']]]] },
	{ key: 'trabajo:quincena', season: ['quincena'], rel: ['familia', 'amigos', 'trabajo'], tree: c => ['{¿Ya te pagaron?|¿Ya cayó la quincena?|¿Ya te depositaron?}',
		['{Sí, ya|Ya cayó} {🙌|💸|🤑}', ['{Qué bueno|A mí todavía no|Ya hay para los tacos} {😂|🙌|}', ['{Jaja|Y se va a ir rapidísimo} {😂|💸|}', null]]],
		['{Todavía no|Nada}, {siempre se tardan|hasta mañana|a ver si en la tarde} {😩|}', ['{Igual yo|Uff|Ojalá caiga hoy} {😅|🙏|}']]] },
	{ key: 'trabajo:turno', need: ({ B }) => B.job.turno, rel: ['familia', 'amigos'], tree: c => ['{¿Hoy te toca guardia?|¿Hoy trabajas de noche?|¿Hoy te toca turno de noche?}',
		['{Sí, hoy toca|Sí, de noche toda la semana} {😩|}', ['{Uff, ánimo|Llévate café|Cuídate} {💪|☕|}', ['{Gracias|Ya ni modo} {🙏|😅|}']]],
		['{No, hoy descanso|Hoy me tocó de día} {🙌|😌}', ['{Qué bueno|Aprovecha a dormir} {😴|🙌|}']]] },
	{ key: 'trabajo:vacaciones', rel: ['familia', 'amigos'], tree: c => ['{¿Cuándo tienes vacaciones?|¿Ya te dieron vacaciones?|¿Vas a tomar vacaciones?}',
		[`{Hasta ${c.pick(['Semana Santa', 'el próximo mes', 'verano', 'el otro año'])}|Quién sabe, no me las quieren dar} {😩|}`, ['{Uff|Ya falta poco|Ni modo} {😅|}', ['¿{Y tú|Tú cuándo}?', ['{Yo en un mes|Yo ya me las gasté|Yo tampoco sé} {😂|}']]]],
		['{La próxima semana|En unos días} {🙌|😎}', ['¿Y a dónde vas?', [`{A ${c.pick(['la playa', 'Oaxaca', 'casa de mis papás'])}|Nada más a descansar} {😎|😴}`, ['{Disfruta|Qué bien|Manda fotos} {🙌|}']]], ['{Qué envidia|Disfrútalas} {😎|🙌|}', null]]] },

	// ---------- Compañeros de trabajo ----------
	{ key: 'oficina:junta', rel: ['trabajo'], when: ['work'], tree: c => ['{¿A qué hora es la junta?|¿Siempre sí hay junta hoy?|¿Ya empezó la junta?}',
		[`{A las ${c.pick(['10', '11', '12', '4', '5'])}|Creo que se movió para mañana|Ya va a empezar}`, ['{Va, gracias|Ok, ahí nos vemos|Gracias por avisar} {👍|}', ['{De nada|Sale} {👍|}', null]], ['¿Es obligatoria? {jaja|}', ['{Jaja sí|Creo que sí|Pues dijeron que todos} {😅|}', ['{Ni modo|Va} {😩|}']]]],
		['{Ni idea|No sé}, {pregúntale a la jefa|no han dicho nada}', ['{Va, le pregunto|Ok} {👍|}']]] },
	{ key: 'oficina:jefe', rel: ['trabajo'], when: ['work'], tree: c => { const j = c.pick(['el jefe', 'la jefa', 'el licenciado', 'la licenciada']); return [`¿Ya llegó ${j}?`,
		['{Sí, y viene de malas|Sí, desde temprano|Todavía no} {😬|😅|}', ['{Uff|Ya valimos|Va, gracias} {😂|😬|}, {ahorita llego|voy para allá|me apuro}', ['{Jaja apúrate|Te cubro} {😂|}', null]]],
		['{No ha llegado|Dijo que hoy no viene} {🙌|😎}', ['{Qué bueno|Fiesta|A trabajar tranquilos} {😂|🙌}']]] } },
	{ key: 'oficina:reporte', rel: ['trabajo'], when: ['work'], tree: c => ['{¿Ya mandaste el reporte?|¿Ya tienes lo de ayer?|¿Me pasas el archivo cuando puedas?}',
		['{Ya casi|En un rato te lo mando|Sí, ahorita te lo paso}', ['{Va, gracias|Ok, sin prisa|Perfecto}', ['{De nada|Sale} {👍|}', null]]],
		['{Ya lo mandé desde temprano|Ya te lo había mandado} {👀|}', ['{Ah, perdón, no lo había visto|Ya lo vi, gracias} {😅|🙏}']]] },
	{ key: 'oficina:comida', rel: ['trabajo'], when: ['work'], tree: c => ['{¿Pedimos algo de comer?|¿Pedimos comida?|¿Vas a pedir comida?}',
		[`{Yo traje comida|Traje mi tupper} {jaja|}`, ['{Ah, va|Yo voy a pedir algo|Qué organizad#} {😂|}']],
		[`{Va, ¿qué pedimos?|Sale, ¿qué se te antoja?}`, [`{${c.pick(['Tacos', 'Pizza', 'Sushi', 'Tortas', 'Pollo', 'Comida corrida'])}|Lo que tú quieras}`, ['{Va, ya pedí|Sale, ¿cuánto te toca?|Perfecto} {👍|}']]]] },
	{ key: 'oficina:cafe', rel: ['trabajo'], when: ['work'], tree: c => ['{¿Bajamos por un café?|¿Un cafecito?|Necesito un café urgente} {☕|}',
		['{Va|Sale|Ya era hora}, {te veo abajo|ahorita voy} {☕|}', null, ['{Jaja yo invito|Va, te espero}']],
		['{Ahorita no puedo, estoy en llamada|En 10 minutos, ¿va?}', ['{Va|Ok, avísame} {👍|}']]] },
	{ key: 'oficina:home', rel: ['trabajo'], need: ({ wd }) => wd >= 1 && wd <= 4, tree: c => ['{¿Mañana vas a la oficina?|¿Mañana vienes a la oficina o home office?}',
		['Sí, voy, ¿{y tú|tú}?', ['{Yo también|Igual yo} {😅|}', ['{Va, ahí nos vemos|Va, nos vemos allá} {👍|}', null]], ['Yo desde casa {😅|}', ['{Ah ok|Qué envidia} {😂|}', null]]],
		['No, home office, ¿{y tú|tú}?', ['Yo sí voy {😩|}', ['{Suerte con el tráfico|Ánimo con el tráfico} {😂|}', null]], ['{Yo también|Igual, desde casa} {😅|}', ['{Así sí|Qué bien} {👍|}', null]]],
		['Todavía no sé, ¿{y tú|tú}?', ['Yo sí voy', ['{Va, si voy te aviso|Ok, si voy te escribo} {👍|}', null]], ['Yo desde casa {😅|}', ['{Ok|Ah ok} {👍|}', null]]]] },
	{ key: 'oficina:posada', rel: ['trabajo'], season: ['navidad'], tree: c => c.pick([
		['{¿Vas a ir a la posada de la oficina?|¿Sí vas a ir a la posada?} {🎄|🎉|}',
			['{Sí, obvio|Creo que sí|Todavía no sé} {🎄|🎉|}, ¿{tú|y tú}?', ['{Yo sí|Yo también|Yo no puedo ese día} {😅|}', ['{Va|Ahí nos vemos} {🎉|}', null]]]],
		['{¿Quién te tocó en el intercambio?|¿Ya sabes quién te tocó en el intercambio?} {🎁|}',
			[`{Me tocó ${c.pick(['el de sistemas', 'la de recepción', 'el contador', 'la nueva'])}|Todavía no hacen el sorteo} {🎁|}`, ['{Jaja ¿y qué le vas a dar?|¿Y qué le vas a dar?}', [`${c.pick(['Una taza', 'Una botella', 'Unos chocolates', 'Una bufanda'])}, creo {😅|}`, ['{Jaja va|Buena idea} {👍|}']], ['Ni idea, ¿qué me recomiendas? {😅|}', ['{Unos chocolates nunca fallan|Una taza y listo} {🍫|☕|}']]]]]]) },
	{ key: 'oficina:cumple', rel: ['trabajo'], when: ['work'], tree: c => { const n = c.pick(['Lupita', 'Toño', 'el de contabilidad', 'la de recepción', 'Memo', 'Rosy']); return [`Hoy es el cumple de ${n}, ¿cooperamos para el pastel?`,
		['{Va, ¿cuánto?|Claro|Sale} {🎂|}', [`{Como ${c.pick(['50', '80', '100'])} cada quien|Lo que puedas}`, ['{Va, ahorita te paso|Ok, al rato te doy} {👍|}']]],
		['{Ya coopere|Ya le di a Lupita} {jaja|}', ['{Ah, va|Perfecto} {👍|}']]] } },

	// ---------- Familia ----------
	{ key: 'familia:mama', need: ({ B }) => B.mom, rel: ['amigos', 'familia'], not: ['night'], tree: c => (c.rel === 'familia' && c.fam === 'hermanos'
		? ['{¿Ya hablaste con mi mamá?|¿Has hablado con mi mamá?|¿Cómo viste a mi mamá?}',
			['{Sí, ayer|Sí, hoy en la mañana} {🙏|}, {está bien|anda contenta|anda con la rodilla otra vez}', ['{Qué bueno|Ay, hay que llevarla al doctor|Voy a marcarle} {🙏|}', ['{Sí, márcale|Sí, el sábado la llevo} {🙏|}', null]]],
			['{No, ¿por?|Todavía no}', ['{Dice que no le marcamos|Quiere que vayamos el domingo|Está medio enferma} {😅|😕|}', ['{Ay, le marco al rato|Va, el domingo vamos|Ahorita le hablo} {🙏|}']]]]
		: [`¿Cómo está tu ${c.fam === 'primos' ? 'mamá' : 'mamá'}?${c.fam === 'primos' ? ' Salúdame a mi tía' : ''}`,
			['{Bien, gracias|Bien, ahí anda|Muy bien} {🙏|😊|}, {te manda saludos|ya está mejor|anda feliz con sus plantas}', ['{Qué bueno|Me da gusto} {🙏|😊|}, {salúdamela|mándale un abrazo}', ['{Yo le digo|Claro} {😊|❤️|}']]],
			['{Ahí va, con la presión|Un poco enferma|Con su rodilla}, {pero bien|ya fue al doctor} {🙏|}', ['{Ay, que se mejore|Que se cuide mucho} {🙏|❤️|}', ['Gracias {🙏|❤️|}']]]]) },
	{ key: 'familia:hijos-escuela', need: ({ B }) => B.kid && B.kid.age >= 4, rel: ['familia', 'amigos', 'conocidos'], not: ['night'], tree: c => { const k = c.B.kid; return [`¿Cómo le va a ${k.first} en ${k.school}?`,
		[`{Bien|Muy bien}, {le gusta mucho|ya hasta tiene novi${k.g === 'o' ? 'a' : 'o'} jaja|sacó 10 en matemáticas} {😂|🙌|😊}`, ['{Qué bueno|Jaja qué bárbar' + k.g + '|Ya está grande} {😂|😊|}', ['{Sí, ya está enorme|Jaja sí, ni me digas} {😅|}', null]]],
		['{Ahí va|Más o menos}, {le cuestan las matemáticas|no quiere hacer la tarea|lo regañaron por platicar} {😩|😂}', ['{Jaja todos pasamos por eso|Ya se le pasará|Hay que echarle ganas} {😂|💪|}', ['{Jaja sí|Eso espero} {😅|🙏}']]],
		...(c.s.navidad ? [['{Bien|Muy bien}, ya está ensayando para el festival navideño {🎄|😂}', ['{¡Qué bonito! ¿De qué va a salir?|Jaja ¿de qué va a salir?}', [`{De ${c.pick(['pastor', 'borreguito', 'estrella', 'Santa Claus', 'ángel'])}|De arbolito} {😂|🎄}`, ['{Jaja qué lindo|Mándame foto|Ya quiero ver} {😍|😂|}']]]]] : [])] } },
	{ key: 'familia:hijo-cuenta', need: ({ A }) => A.kid && A.kid.age >= 3, rel: ['familia', 'amigos'], tree: c => { const k = c.A.kid; return c.chance(0.7)
		? [`${k.first} ${c.pick(['pintó la pared con plumón', 'se comió todo el pastel', 'dice que quiere ser youtuber', 'me pidió un celular', 'se cayó en la escuela pero está bien'])} {😩|😂|🤦}`,
			['{Jajaja|No manches|Ay, ' + k.first + '} {😂|🤣|}', ['{Ya no sé qué hacer con ' + (k.g === 'o' ? 'él' : 'ella') + '|Me tiene loc@|Así son} {😂|😩|}', ['{Jaja así son los niños|Tenle paciencia|Está en la edad} {😂|🙏|}', null]]]]
		: [`{No sabes lo que dijo|Me hizo reír muchísimo} ${k.first} {😂|}`,
			['¿{Qué dijo|Qué pasó}? {😂|}', [`{Que ${c.pick(['ya tiene novi' + (k.g === 'o' ? 'a' : 'o'), 'quiere ser astronauta', 'yo canto muy feo', 'su maestra es su mejor amiga'])}|Le preguntaron qué quería ser de grande y dijo que youtuber} {😂|🤦|}`, ['{Jajaja|Qué bárbar' + k.g + '|Ay, los niños} {😂|🤣|}', null]]]] } },
	{ key: 'familia:pareja', need: ({ B }) => B.pareja, rel: ['familia', 'amigos'], tree: c => [`¿Cómo está ${c.B.pareja.first}?`,
		['{Bien, gracias|Bien, trabajando mucho|Ahí anda} {😊|}, {te manda saludos|ayer preguntó por ti}', ['{Salúdal' + c.B.pareja.g + '|Mándale saludos} {😊|🙌|}', ['{Yo le digo|Claro} {😊|}', null]]],
		['{Ahí anda, con mucho trabajo|Un poco enferm' + c.B.pareja.g + '|De viaje por el trabajo} {😅|}', ['{Ay, que se cuide|Uff, salúdal' + c.B.pareja.g + '} {🙏|}', ['{Gracias|Yo le digo} {😊|}']]]] },
	{ key: 'familia:comida-domingo', rel: ['familia'], not: ['night'], tree: c => [`¿{Vienen a comer el domingo|Van a venir el domingo|Hacemos comida el domingo}?`,
		[`{Sí|Creo que sí|Sí, ahí estaremos}, ¿qué {vas a hacer|hay de comer}?`, [`${c.pick(['Mole', 'Pozole', 'Carne asada', 'Enchiladas', 'Barbacoa', 'Chiles rellenos'])} {😋|}`, ['{Uy, ahí estaré|Yo llevo el postre|Yo llevo refrescos} {😋|🙌|}', ['{Va|Perfecto, los espero} {❤️|😊|}', null]]], ['Todavía no sé, ¿qué se te antoja?', [`{${c.pick(['Un pozolito', 'Unas enchiladas', 'Carne asada', 'Lo que hagas está bien'])}|Lo que hagas está bien} {😋|😊|}`, ['{Va, entonces eso|Sale, los espero} {❤️|😊|}', null]]]],
		['{No creo, tenemos compromiso|Este domingo no podemos}, ¿el otro?', ['{Va, el otro|Ni modo, el próximo} {😕|👍|}']]] },
	{ key: 'familia:abuela', rel: ['familia'], fam: ['primos', 'hermanos'], not: ['night'], tree: c => ['{¿Ya fuiste a ver a la abuela?|¿Has visto a la abuela?|¿Fuiste a ver a la abuela?}',
		['{Sí, el domingo|Sí, ayer} {🙏|}, {está bien, regañando a todos|ya camina mejor|anda con la presión}', ['{Jaja típico|Qué bueno|Hay que ir a verla} {😂|🙏|}', ['{Sí, vamos el fin|Ve, le da mucho gusto} {❤️|}']]],
		['{No he podido|Todavía no} {😕|}, {¿tú sí fuiste?|¿tú ya la viste?}', ['{Sí, está bien, pregunta mucho por ti|Sí, ahí va, ya está mejor} {🙏|}', ['{Ay, voy a ir el sábado|Le voy a marcar} {❤️|}']]]] },
	{ key: 'familia:tia', rel: ['familia'], fam: ['primos'], need: ({ B }) => B.mom, tree: c => ['{¿Cómo sigue mi tía?|¿Qué tal mi tía?|¿Cómo está mi tía?}',
		['{Bien, gracias|Ya está mejor|Bien, ahí anda} {🙏|}, {te manda saludos|pregunta cuándo vienes}', ['{Ay, salúdamela|Un día de estos voy} {❤️|😊|}', null]]] },
	{ key: 'familia:sobrinos', rel: ['familia'], fam: ['hermanos', 'tios', 'cuñados'], need: ({ B }) => B.kids.length, tree: c => ['{¿Cómo están los niños?|¿Y mis sobrinos?|¿Cómo están los chamacos?}',
		[`{Bien, latosos como siempre|Bien, ya grandísimos|Bien, ${c.B.kid.first} ya ${c.pick(['camina solito', 'lee solito', 'quiere celular', 'está en la edad difícil'])}} {😂|😩|}`, ['{Jaja dales un beso|Ya quiero verlos|Salúdamelos} {😘|❤️|}', ['{Jaja yo les digo|Vengan el fin} {😊|}', null]]]] },

	// ---------- Mascotas ----------
	{ key: 'mascota:como-esta', need: ({ B }) => B.pet, rel: ['familia', 'amigos'], tree: c => { const p = c.B.pet; return [`¿Cómo está ${p.name}?`,
		[`{Bien, latos${p.g} como siempre|Bien, ahorita está dormid${p.g}|Bien, ya está gordísim${p.g}} {😂|🐶|🐱}`.replace('🐶|🐱', p.k === 'perro' ? '🐶' : '🐱'), ['{Jaja|Qué bonit' + p.g + '} {😍|}, {mándale saludos|dale un abrazo de mi parte}', ['{Jaja yo le digo|Se los doy} {😂|❤️|}', null]]],
		[`{Ahí va|Más o menos}, l${p.g} llevé al veterinario {ayer|el lunes}`, ['¿Y eso? ¿Qué tenía?', [`{Nada grave, una infección|Comió algo que no debía|Le pusieron sus vacunas} {😕|}`, ['{Ay, qué bueno que no fue nada|Pobrecit' + p.g + '} {🙏|😢|}', ['{Sí, ya está mejor|Ya anda corriendo otra vez} {🙌|}']]]]],
		...(p.k === 'perro' ? [[`{Bien, aquí está echad${p.g} a mis pies|Bien, hoy l${p.g} bañé y anda bien perfumad${p.g}} {🐶|😂|}`, ['{Jajaja|Qué bonit' + p.g + '|Ay, ' + p.name + '} {😍|😂}']]] : [])] } },
	{ key: 'mascota:travesura', need: ({ A }) => A.pet, rel: ['familia', 'amigos'], tree: c => { const p = c.A.pet; return [`${p.name} ${p.k === 'perro' ? c.pick(['se comió mi chancla', 'rompió el cojín del sillón', 'se escapó otra vez', 'se comió la comida de la mesa', 'no dejó dormir a nadie ladrando']) : c.pick(['tiró el florero', 'rasguñó el sillón', 'se subió a la mesa', 'se metió al clóset y no salía'])} {😩|🤦|😂}`,
		['{Jajaja|No manches|Ay, ' + p.name + '} {😂|🤣}', ['{Ya no sé qué hacer|Me va a volver loc@|Lo bueno es que es bonit' + p.g + '} {😩|😂}', ['{Jaja así son|Paciencia|Es parte del paquete} {😂|}', null]]],
		['¿{Otra vez|Y luego}? {jaja|😂}', ['{Sí, otra vez|Todos los días es algo} {😩|}', ['{Jaja pobre de ti|Tienes que entrenarl' + p.g + '} {😂|}']]]] } },

	// ---------- Futbol y deporte ----------
	{ key: 'futbol:partido', need: ({ A, B }) => A.team || B.team, rel: ['amigos', 'familia', 'trabajo'], tree: c => { const t = c.B.team || c.A.team; const mine = c.B.team === t; const r = c.pick(['gano', 'pierde', 'empata']); const g0 = c.int(0, 2); const sc = r === 'empata' ? `${g0}-${g0}` : score(c, r === 'gano'); return [`{¿Viste el partido ${teamDel(t)}?|¿Viste ${teamAl(t)}?|¿Qué tal ${teamEl(t)} ayer?} {⚽|}`,
		r === 'gano'
			? (mine ? [`{Sí, ganamos ${sc}|Sí, qué partidazo, ${sc}|Obvio, ${sc}} {🔥|⚽|🙌}`, ['{Jaja suerte|Estuvo bueno|Ya era hora} {😂|}', ['{Suerte no, nivel|Jaja ya viene el campeonato} {😎|🏆|}', ['{Jaja sí cómo no|Ya veremos} {😂|}']]], null] : [teamPl(t) ? `Sí, ganaron ${sc} {⚽|}` : `{Sí, ganaron ${sc}|Sí, ganó ${sc}} {⚽|}`, ['{Ya era hora|Jaja por fin} {😂|🙌|}', null]])
			: r === 'pierde'
				? (mine ? [`{Ni me digas|No me recuerdes|Sí, perdimos ${sc}} {😩|😡|🤦}`, ['{Jajaja|Era obvio|Ni modo} {😂|}', ['{Ya ni le voy a ver|Puro robo|El árbitro estaba comprado} {😡|😂}', ['{Jaja siempre dicen lo mismo|Ya habrá revancha} {😂|}']]]] : [`{Sí, ${teamPl(t) ? 'perdieron' : 'perdió'} ${sc}|Sí, les ganaron ${sc}} {😂|⚽|}`, ['Ni me digas {😩|}', ['{Ya habrá revancha|Ni modo, a la otra} {😅|}']], ['Puro robo {😡|}', ['{Jaja siempre dicen lo mismo|Jaja sí, cómo no} {😂|}']]])
				: [`{Sí, empate ${sc}|Sí, nada, empate} {😐|}`, ['{Ni fu ni fa|Aburridísimo|Al menos no perdieron} {😂|}', null]]] } },
	{ key: 'futbol:rival', need: ({ A, B }) => A.team && B.team && A.team !== B.team, rel: ['amigos', 'trabajo', 'familia'], tree: c => { const a = c.A.team, b = c.B.team; return [
		`{Este fin ${teamEl(a)} le${teamPl(b) ? 's' : ''} ${n_(a, 'gana')} a ${teamTu(b)}|Ya prepárate, ${teamEl(a)} ${n_(a, 'va')} por todo} {😎|🔥|😂}`,
		[`{Jajaja sí cómo no|Ni en tus sueños|Ya quisieras} {😂|🤣}, ${teamEl(b)} {${n_(b, 'está')} mejor|ni se ${n_(b, 'despeina')}}`, ['{Eso dices siempre|Ya veremos el domingo} {😂|}', ['{¿Apostamos unos tacos?|¿Apostamos?} {😎|🌮|}', ['{Va, apostados|Sale, unos tacos} {🤝|🌮|}', null]]]],
		['{¿Apostamos?|Va, ¿qué apostamos?}', ['{Unos tacos|Una cena|Unas chelas} {🌮|🍻|}', ['{Va|Sale, apostado} {🤝|}']]]] } },
	{ key: 'futbol:liguilla', season: ['liguilla'], need: ({ A, B }) => A.team || B.team, rel: ['amigos', 'familia', 'trabajo'], tree: c => { const t = c.A.team || c.B.team; return [`{¿Cómo ves ${teamAl(t)} en la liguilla?|¿Ya viste los partidos de liguilla?|¿Quién crees que sea campeón?}`,
		[`{Yo digo que ${teamEl(t)} ${n_(t, 'llega')} a la final|Está difícil, pero tengo fe|Yo ya no le tengo fe} {🙏|😂|⚽}`, ['{Jaja ojalá|Ni lo sueñes|Va a estar bueno} {😂|🔥|}', ['{Ya veremos|Al tiempo} {😎|}', null]]],
		[`{Ni idea, este año está muy pareja|Yo le voy a quien sea menos al América|El que gane, pero que juegue bonito} {😂|}`, ['{Jaja|Va a estar buena} {⚽|}']]] } },
	{ key: 'futbol:cascarita', need: ({ B }) => B.hobby.includes('jugar fut'), rel: ['amigos', 'trabajo'], tree: c => ['{¿Vas a jugar el domingo?|¿Hay fut este fin?|¿Siempre sí hay partido el domingo?} {⚽|}',
		['{Sí, a las 10|Sí, en la cancha de siempre|Creo que sí} {⚽|}, ¿{vas|te animas}?', ['{Va, ahí estaré|Llevo los balones} {👍|}', ['{Va|Ahí nos vemos} {⚽|}', null]], ['{No sé si pueda|A ver si puedo} {😅|}', ['{Ándale, nos falta uno|Va, me avisas} {⚽|👍|}', null]]],
		['{No, me lastimé el tobillo|Este domingo no hay|No puedo, tengo compromiso} {😩|}', ['{Uy, recupérate|Ni modo, el otro} {🙏|}']]] },
	{ key: 'deporte:pelea', rel: ['amigos', 'trabajo'], tree: c => ['{¿Viste la pelea del sábado?|¿Viste el box anoche?} {🥊|}',
		['{Sí, estuvo buenísima|Sí, pero muy aburrida|No, me quedé dormid@} {🥊|😴|}', ['{Jaja|Yo igual|A mí me gustó} {😂|}', null]]] },

	// ---------- Series, música y redes ----------
	{ key: 'series:que-ves', rel: ['amigos', 'familia'], tree: c => { const s = c.pick(SERIES); return ['{¿Qué estás viendo ahorita?|¿Qué serie me recomiendas?|¿Viste algo bueno últimamente?}',
		[`{Estoy viendo ${s}|Ando viendo ${s}} {😄|}`, ['¿{Y está buena|Está buena}?', ['{Buenísima|Está bien, no es la gran cosa|Me tiene enganchad@} {😍|😅|}', ['{Va, la voy a buscar|Pásame el nombre|Ok, la empiezo hoy} {👀|}', null]]], ['{Esa ya la vi|Ah, esa me la recomendaron} {jaja|}', ['{¿Y qué tal?|¿Te gustó?}', ['{Buenísima|Me gustó el final|Más o menos} {👌|}']]]],
		['{Nada, puro YouTube|Nada, ya no me da tiempo|Las noticias jaja} {😅|}, ¿{tú|y tú}?', [`{Yo ${s}|Una que me recomendó ${c.pick(['mi hermana', 'mi prima', 'un compañero'])}}`, ['{Pásame el nombre|Va, luego la busco} {👀|}']]]] } },
	{ key: 'series:pelicula', rel: ['amigos', 'familia'], tree: c => { const p = c.pick(PELIS); return [`{Ayer vimos ${p}|Fuimos al cine a ver ${p}} {🍿|}`,
		['{¿Y qué tal?|¿Estuvo buena?|¿Valió la pena?}', ['{Buenísima|Más o menos|Malísima, me dormí} {😂|🍿|😴}', ['{Jaja|Va, la veré|Me ahorraste el boleto} {😂|}', null]]],
		['{Uy, yo quiero verla|¿Sin mí?|Esa la quiero ver} {😒|😂|}', ['{Jaja la vemos otra vez|Vamos el fin} {😂|🍿}']]] } },
	{ key: 'musica:concierto', rel: ['amigos', 'familia'], tree: c => { const a = c.pick(['Grupo Firme', 'Los Ángeles Azules', 'Luis Miguel', 'Maná', 'Karol G', 'Bad Bunny', 'Peso Pluma', 'la Arrolladora', 'Julión', 'Café Tacvba', 'Junior H']); return [`{¿Supiste que viene ${a}?|¿Vas a ir al concierto de ${a}?|Viene ${a} y ya quiero ir} {😍|🎶|}`,
		['{¡¿Neta?!|No sabía|Uy, ya vi}, ¿{cuánto cuestan los boletos|cuándo es}?', [`{Como ${c.price(900, 3500, 100)} los más baratos|Todavía no sé, pero ya estoy ahorrando} {😩|😂|}`, ['{Uff, carísimo|Vamos|Hay que ahorrar} {😂|🙌|}', ['{Jaja va, ahorramos|Ni modo, a verlo en YouTube} {😂|}', null]]]],
		['{No me gusta mucho|Paso jaja|Está caro} {😂|}', ['{Jaja va|Tú te lo pierdes} {😂|}']]] } },
	{ key: 'redes:video', rel: ['amigos', 'familia'], tree: c => ['{¿Viste el video que te mandé?|Jajaja ¿ya viste lo que te mandé?|¿Ya viste el video que te pasé?} {😂|}',
		['{Jajaja sí|Ya lo vi} {😂|🤣|}', ['{Igualito a ti|Me acordé de ti} {😂|}', ['{Jaja cállate|No es cierto} {😂|🤣}', null]], ['{Estoy llorando de risa|¿Verdad que está buenísimo?} {😂|}', ['{Jajaja sí|Ya lo vi como cinco veces} {😂|🤣}', null]]],
		['{Todavía no, ahorita lo veo|No lo he visto, al rato} {😅|}', ['{Va, luego me dices|Te vas a reír} {😂|}', null]],
		['{¿Cuál?|No me llegó nada} {🤔|}', ['{Ahí te lo mando otra vez|El del perrito|Te lo reenvío} {😂|}', ['{Jaja va|Ya lo vi, qué risa} {😂|}']]]] },
	{ key: 'redes:meme', rel: ['amigos', 'familia', 'trabajo'], tree: c => [{ m: 'image', cap: '{Jajaja mira|Ve esto|Me acordé de ti} {😂|🤣|}', fb: '{Jajaja te iba a mandar un meme|Vi un meme buenísimo} {😂|}' },
		['{Jajaja|No manches|Estoy llorando} {😂|🤣}', ['{Jaja verdad|Igualito} {😂|}', null], null]] }
]
