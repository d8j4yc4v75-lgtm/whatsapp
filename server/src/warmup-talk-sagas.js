// Historias de varios días: a cada número le pasan cosas que avanzan («se me descompuso el carro» → «dicen que es el
// clutch» → «ya quedó, me cobraron 2,500») y se las cuenta a varios de sus contactos; los que ya saben le preguntan cómo va.
// En cada paso: tell = se lo cuenta a quien no sabía nada (se entiende solo), upd = a quien ya sabía lo anterior,
// ask = el otro le pregunta (aquí el dueño de la historia es c.B). c.O = la vida del dueño, c.d = los datos de la historia,
// c.when(c.saga.next) = cuándo pasa lo siguiente («el jueves», «mañana»). dur = días que dura cada paso.

const T = s => s.replace(/^./, m => m.toUpperCase())

export const SAGAS = [
	{
		key: 'carro', need: l => l.car, w: 1.2, dur: [[0.6, 1.5], [1, 2.5], [2, 4]],
		data: (l, h) => ({ car: l.car, falla: h.pick(['la bomba de gasolina', 'el clutch', 'la batería', 'los frenos', 'el alternador', 'la marcha', 'una manguera rota', 'la banda del motor']), costo: h.price(900, 6500, 100), sint: h.pick(['no quiere arrancar', 'hace un ruido rarísimo', 'se calienta mucho', 'se apagó en pleno semáforo']) }),
		states: [
			{
				tell: c => [`{Se me descompuso el carro|Ya se me descompuso el carro otra vez|Tronó el carro} {😩|🤦|😤}`,
					['{¿Qué le pasó?|No manches, ¿qué tiene?|¿Y eso?}', [`{No sé, ${c.d.sint}|${T(c.d.sint)}}. {Mañana lo llevo al taller|Lo voy a llevar al taller|Ya le hablé al mecánico}`, ['{Uy, ojalá no sea nada caro|Ojalá sea algo sencillo|Suerte} {🙏|}', ['{Eso espero|Ya veremos} {🙏|😩|}', null]], ['{¿Necesitas que te lleve a algún lado?|Si necesitas aventón me dices}', ['{Gracias, por ahora no|Te aviso, gracias} {🙏|}']]]],
					['{Uff, qué mala suerte|Ay no|Qué mal} {😩|}, ¿{dónde te quedaste|estás bien}?', ['{Aquí en la casa, por suerte|Ya en la casa, lo dejé en la calle|Bien, nomás el susto} {😅|}', ['{Qué bueno|Menos mal} {🙏|}']]]],
				ask: c => ['{¿Ya llevaste el carro al taller?|¿Qué pasó con tu carro?|¿Ya revisaron tu carro?}',
					['{Hoy lo llevo|Mañana lo llevo|Todavía no, no he tenido tiempo} {😩|}', ['{Ojalá no sea nada grave|Va, me cuentas|Suerte} {🙏|}', null]]]
			},
			{
				tell: c => [`{Llevé el carro al taller|Tengo el carro en el taller}, {se me había descompuesto|${c.d.sint}}. Dicen que es ${c.d.falla} {😩|}`,
					['{¿Y cuánto te va a salir?|¿Es caro?|Uy, ¿cuánto te cobran?}', [`{Como ${c.d.costo}|Me dijeron que ${c.d.costo}} {😩|💸|}`, ['{Uff|Ni modo|Bueno, al menos ya sabes qué es} {😅|}', ['{Sí, ni modo|Ya qué} {😩|}', null]]]]],
				upd: c => [`{Ya me dijeron qué tiene el carro|Ya revisaron el carro}: ${c.d.falla} {😩|}`,
					['{¿Y es caro?|¿Cuánto te cobran?|Uff, ¿y cuándo te lo dan?}', [`{Como ${c.d.costo}|${c.d.costo}, ni modo}. Me lo entregan ${c.when(c.saga.next)}`, ['{Bueno, al menos ya sabes qué es|Uff, pero bueno|Ni modo} {😅|🙏|}', null]]]],
				ask: c => ['{¿Qué te dijeron del carro?|¿Ya sabes qué tiene tu carro?|¿Cómo va tu carro?}',
					[`{Que es ${c.d.falla}|Es ${c.d.falla}} {😩|}. Me lo entregan ${c.when(c.saga.next)}`, ['{¿Y cuánto te va a costar?|¿Te salió caro?}', [`{${c.d.costo}|Como ${c.d.costo}} {💸|😩|}`, ['{Uff|Ni modo, ya ni modo|Bueno, ya quedará} {😅|}', null]]]]]
			},
			{
				tell: c => [`{Por fin ya tengo el carro|Ya me entregaron el carro}, {estuvo en el taller unos días|se me había descompuesto} {🙌|😅|}`,
					['{¿Qué tenía?|¿Qué le pasó?|¡Qué bueno! ¿Qué era?}', [`${T(c.d.falla)}, me cobraron ${c.d.costo} {😩|💸|}`, ['{Uff, pero bueno, ya quedó|Al menos ya lo tienes|Ni modo} {🙏|😅|}', null]]]],
				upd: c => [`{Ya me entregaron el carro|Ya quedó el carro} {🙌|🚗|}`,
					['{¡Qué bueno!|Ya era hora} {🙌|}, ¿{cuánto te cobraron al final|quedó bien}?', [`{${c.d.costo}, lo que dijeron|Sí, ya anda bien. Me cobraron ${c.d.costo}} {😅|}`, ['{Bueno, ya quedó|Ya con eso} {👍|}', null]]]],
				ask: c => ['{¿Ya te entregaron el carro?|¿Ya quedó tu carro?|¿Ya tienes tu carro?}',
					[`{Sí, ya quedó|Sí, ya lo tengo} {🙌|}, me cobraron ${c.d.costo}`, ['{Uff, pero bueno, ya lo tienes|Qué bueno|Ya era hora} {👍|🙏|}', null]]]
			}
		]
	},
	{
		key: 'entrevista', need: l => l.job.cat !== 'negocio', w: 1, dur: [[1, 3], [1.5, 3.5], [3, 6]],
		data: (l, h) => ({ ok: Math.random() < 0.7, donde: h.pick(['una empresa de logística', 'un hospital', 'una tienda departamental', 'un despacho', 'una fábrica', 'una escuela particular', 'un banco', 'un call center']), mas: h.pick(['pagan mejor', 'queda más cerca de mi casa', 'tiene prestaciones', 'el horario es mejor']) }),
		states: [
			{
				tell: c => [`{Tengo una entrevista de trabajo ${c.when(c.saga.next)}|Me hablaron para una entrevista de trabajo, es ${c.when(c.saga.next)}} {😬|🙏|}`,
					['{¡Qué bien!|Suerte|¡Éxito!} {🙌|🍀|}, ¿{de qué es|dónde es}?', [`En ${c.d.donde}, {${c.d.mas}|me interesa mucho}`, ['{Te va a ir súper bien|Mucha suerte|Échale ganas} {💪|🍀|}', ['{Gracias|Eso espero} {🙏|😬|}', null]]]],
					['{¿Y tu trabajo de ahora?|¿Te quieres cambiar?}', [`{Sí, ya me quiero cambiar|Es que en el otro ${c.d.mas}} {😅|}`, ['{Va, suerte|Ojalá se haga} {🍀|🙏|}']]]],
				ask: c => ['{¿Cuándo es tu entrevista?|¿Ya te preparaste para la entrevista?}',
					[`{${T(c.when(c.saga.next))}|Es ${c.when(c.saga.next)}} {😬|}`, ['{Suerte|Te va a ir bien} {🍀|💪|}', null]]]
			},
			{
				tell: c => [`{Fui a una entrevista de trabajo|Ya fui a la entrevista en ${c.d.donde}}, {creo que me fue bien|no sé cómo me fue} {😬|🙏|}`,
					['{¿Y qué te dijeron?|¡Qué bien! ¿Y qué te dijeron?}', [`{Que me avisan ${c.when(c.saga.next)}|Que me hablan esta semana} {🙏|}`, ['{Seguro te quedas|Crucemos los dedos} {🤞|🍀|}', null]]]],
				upd: c => ['{Ya fui a la entrevista|Ya pasé la entrevista} {😮‍💨|}',
					['{¿Y qué tal?|¿Cómo te fue?|¿Y?} {👀|}', [`{Bien, creo|Me hicieron muchas preguntas, pero bien} {😅|}. Me avisan ${c.when(c.saga.next)}`, ['{Seguro te quedas|Crucemos los dedos} {🤞|}', null]]]],
				ask: c => ['{¿Cómo te fue en la entrevista?|¿Ya te dijeron algo de la entrevista?|¿Qué tal la entrevista?}',
					[`{Bien, creo|Todavía no me dicen nada} {😬|}. Me avisan ${c.when(c.saga.next)}`, ['{Seguro te quedas|Suerte|Crucemos los dedos} {🤞|🍀|}', null]]]
			},
			{
				tell: c => (c.d.ok
					? [`{¡Me quedé en el trabajo nuevo!|Me dieron el trabajo en ${c.d.donde}} {🙌|🎉|}`, ['{¡Felicidades!|¡Qué bien!|¡Eso!} {🎉|👏|}, ¿{cuándo entras|cuándo empiezas}?', [`{${T(c.soon())}|La próxima semana}`, ['{Mucho éxito|Te lo mereces} {💪|🙌|}', ['Gracias {🙏|❤️|}', null]]]]]
					: [`{No me quedé en el trabajo que te conté|Me hablaron, no me quedé} {😕|}`, ['{Ay, ni modo|Ya saldrá algo mejor|Era para algo mejor} {🙏|💪|}', ['{Sí, ni modo|Gracias, a seguir buscando} {🙏|}', null]]]),
				upd: c => (c.d.ok
					? ['{¡Me quedé!|¡Ya me hablaron, me quedé!} {🎉|🙌|}', ['{¡Felicidades!|¡Te dije!|¡Eso!} {🎉|👏|}', ['{Gracias|Ya entro la próxima semana} {🙏|😊|}', null]]]
					: ['{Ya me hablaron, no me quedé|No me quedé en el trabajo} {😕|}', ['{Ay, ni modo|Ya saldrá algo mejor} {🙏|}', ['{Sí, gracias|A seguir buscando} {💪|}', null]]]),
				ask: c => ['{¿Ya te hablaron del trabajo?|¿Qué pasó con el trabajo nuevo?|¿Te quedaste en el trabajo?}',
					[c.d.ok ? `{Sí, me quedé|¡Sí! Ya entro ${c.soon()}} {🎉|🙌|}` : '{No me quedé|No, me dijeron que no} {😕|}', [c.d.ok ? '{¡Felicidades!|¡Qué bien!} {🎉|👏|}' : '{Ni modo, ya saldrá algo|Ya habrá otra oportunidad} {🙏|💪|}', null]]]
			}
		]
	},
	{
		key: 'mudanza', w: 0.8, dur: [[2, 5], [1, 2.5], [3, 6]],
		data: (l, h) => ({ tipo: h.pick(['un depa', 'una casa']), zona: h.pick(['por el centro', 'cerca de mi trabajo', 'en una colonia más tranquila', 'cerca de mis papás', 'más cerca de la escuela de los niños']), renta: h.price(4500, 13000, 500) }),
		states: [
			{
				tell: c => [`{Ya encontramos ${c.d.tipo}|Ya rentamos ${c.d.tipo}}, nos cambiamos ${c.when(c.saga.next)} {🙌|📦|}`,
					['{¡Qué bien!|¡Felicidades!|¿Neta?} {🎉|🙌|}, ¿{dónde|por dónde queda}?', [`${T(c.d.zona)} {😊|}`, ['{Qué bien|Está muy bien|Me tienes que invitar} {🙌|😊|}', ['{Claro, cuando estemos instalados|Obvio} {😊|🏠|}', null]], ['¿Y cuánto pagas?', [`{${c.d.renta} al mes|Como ${c.d.renta}} {😅|}`, ['{Está bien|Uff, pero vale la pena} {👌|}']]]]]],
				ask: c => ['{¿Cuándo te cambias?|¿Ya tienes todo listo para la mudanza?|¿Ya empacaste?}',
					[`{${T(c.when(c.saga.next))}|Ya casi, ${c.when(c.saga.next)}}, {todavía me falta empacar todo|ya tengo cajas por todos lados} {😩|📦|}`, ['{Si necesitas ayuda me dices|Ánimo|Uff, suerte} {💪|📦|}', null]]]
			},
			{
				tell: c => ['{Estamos en plena mudanza|Hoy nos estamos cambiando de casa|Cajas por todos lados, nos estamos mudando} {📦|😩|}',
					['{Uff, ánimo|¿Necesitas ayuda?|Suerte con eso} {💪|📦|}', ['{Gracias, ya casi acabamos|Ya contratamos una mudanza|Sí, no termino nunca} {😅|}', ['{Ánimo|Ya mero} {💪|}', null]]]],
				upd: c => ['{Ya nos estamos cambiando|Hoy es la mudanza} {📦|😩|}',
					['{Ánimo|¿Cómo va?|¿Ya casi?} {💪|}', ['{Ya casi, falta la cocina|Me duele todo de cargar cajas} {😩|😂|}', ['{Jaja ánimo|Ya merito} {💪|}', null]]]],
				ask: c => ['{¿Cómo va la mudanza?|¿Ya te cambiaste?}',
					['{En eso estamos|Ya casi, falta acomodar todo} {📦|😩|}', ['{Ánimo|Ya merito} {💪|}', null]]]
			},
			{
				tell: c => [`{Ya estamos en ${c.d.tipo} nuevo|Ya nos cambiamos}, ${c.d.zona} {🏠|🙌|}`.replace('una casa nuevo', 'la casa nueva').replace('un depa nuevo', 'el depa nuevo'),
					['{¡Qué bien!|¡Felicidades!} {🎉|🏠|}, ¿{y qué tal|ya te acomodaste}?', ['{Todavía hay cajas por todos lados|Ya casi todo|Está bien bonito} {😂|😊|}', ['{Me tienes que invitar|Luego voy a conocer} {😊|}', ['{Claro, cuando quieras|Obvio} {🏠|😊|}', null]]]]],
				upd: c => ['{Ya quedó la mudanza|Ya estamos instalados} {🏠|🙌|}',
					['{¡Qué bueno!|Ya era hora} {🙌|}, ¿{cuándo me invitas|qué tal la casa}?', ['{Cuando quieras|Ven el fin} {😊|🏠|}', null]]],
				ask: c => ['{¿Qué tal la casa nueva?|¿Ya te acomodaste en la casa nueva?|¿Cómo te sientes en tu casa nueva?}',
					['{Muy bien, ya casi todo acomodado|Bien, todavía hay cajas jaja|Feliz, está bien tranquila la colonia} {😊|😂|}', ['{Qué bueno|Me da gusto} {🙌|😊|}', null]]]
			}
		]
	},
	{
		key: 'dieta', w: 1, dur: [[2, 4], [3, 6], [3, 7]],
		data: (l, h) => ({ kg: h.int(2, 6), ok: Math.random() < 0.6 }),
		states: [
			{
				tell: c => ['{Empecé dieta|Ya empecé la dieta|Me puse a dieta} {😩|🥗|💪}',
					['{¿Y eso?|Uy, suerte|¿Otra vez?} {😂|💪|}', ['{Ya no me queda la ropa|Me lo pidió el doctor|Quiero bajar unos kilos} {😩|😅|}', ['{Ánimo|Tú puedes|Te va a costar en diciembre} {💪|😂|}', ['{Jaja ya sé|Gracias} {😩|🙏|}', null]]]]],
				ask: c => ['{¿Cómo vas con la dieta?|¿Sigues con la dieta?}',
					['{Ahí voy|Sufriendo|Bien, ya llevo unos días} {😩|💪|}', ['{Ánimo|Tú puedes} {💪|}', null]]]
			},
			{
				tell: c => ['{Ya llevo una semana a dieta|Ando a dieta y ya bajé un kilo} {💪|🥗|}',
					['{¡Bien!|Eso|Qué disciplina} {💪|👏|}', ['{Jaja ya me quiero comer unos tacos|Sufriendo pero ahí voy} {😩|😂|}', ['{Aguanta|Tú puedes} {💪|}', null]]]],
				upd: c => ['{Ya bajé un kilo|Ya llevo una semana sin refresco} {💪|}',
					['{¡Bien!|Eso} {👏|💪|}', ['{Me muero por unos tacos|Ya me acostumbré} {😂|}', null]]],
				ask: c => ['{¿Cómo vas con la dieta?|¿Ya bajaste algo?}',
					['{Ya bajé un kilo|Ahí voy, sufriendo|Bien, ya llevo una semana} {💪|😩|}', ['{Bien ahí|Ánimo} {💪|👏|}', null]]]
			},
			{
				tell: c => (c.d.ok ? [`{Ya bajé ${c.d.kg} kilos|Llevo ${c.d.kg} kilos menos} {💪|🙌|}`, ['{¡Qué bien!|Se nota|Eso} {👏|💪|}', ['{Jaja gracias|A seguirle} {😊|💪|}', null]]] : ['{Ya rompí la dieta|Adiós dieta, me comí unos tacos} {😂|🌮|}', ['{Jajaja|Era obvio|Ni modo, el lunes empiezas} {😂|}', ['{Jaja el lunes sí|Ni modo} {😂|}', null]]]),
				ask: c => ['{¿Sigues con la dieta?|¿Cómo vas con la dieta?}',
					[c.d.ok ? `{Sí, ya bajé ${c.d.kg} kilos|Ya llevo ${c.d.kg} kilos menos} {💪|}` : '{Ya la dejé jaja|No, ya rompí la dieta} {😂|}', [c.d.ok ? '{Bien ahí|Se nota} {👏|}' : '{Jaja el lunes empiezas|Ni modo} {😂|}', null]]]
			}
		]
	},
	{
		key: 'enfermo', w: 0.9, dur: [[0.5, 1.5], [1, 2.5], [1.5, 3]],
		data: (l, h) => ({ que: h.pick(['infección de garganta', 'una gripa fuerte', 'infección estomacal', 'bronquitis']) }),
		states: [
			{
				tell: c => ['{Me enfermé|Amanecí con calentura|Me siento fatal} {🤒|😷|😩}',
					['{¿Qué tienes?|Ay no, ¿ya fuiste al doctor?|Cuídate mucho} {🙏|}', ['{Calentura y dolor de cuerpo|Me duele todo|Creo que es infección} {😩|}. {Ahorita voy al doctor|Mañana voy al doctor}', ['{Que te mejores|Descansa mucho|Tómate algo para la calentura} {🙏|❤️|}', ['Gracias {🙏|}', null]]]]],
				ask: c => ['{¿Cómo sigues?|¿Ya te sientes mejor?|¿Cómo amaneciste?}',
					['{Igual, con calentura|Un poco mejor|Mal todavía} {🤒|😩|}', ['{Cuídate|Descansa|Que te mejores} {🙏|}', null]]]
			},
			{
				tell: c => [`{Fui al doctor|Me enfermé y fui al doctor}, es ${c.d.que} {🤒|}`,
					['{¿Y qué te dio?|¿Y qué te mandó?|¿Ya te dio medicina?}', ['{Antibiótico por 5 días|Medicina y reposo|Puro reposo y mucho líquido} {😩|💊|}', ['{Que te mejores pronto|Haz caso y descansa} {🙏|❤️|}', null]]]],
				upd: c => [`{Ya fui al doctor, es ${c.d.que}|Me dijo el doctor que es ${c.d.que}} {🤒|}`,
					['{¿Y qué te dio?|Bueno, al menos ya sabes qué es. ¿Qué te dio?} {🙏|}', ['{Antibiótico|Medicina y reposo} {💊|}', ['{Cuídate mucho|Que te mejores} {🙏|}', null]]]],
				ask: c => ['{¿Cómo sigues?|¿Qué te dijo el doctor?|¿Ya te sientes mejor?}',
					[`{Es ${c.d.que}, ya estoy con medicina|Un poco mejor, ya con antibiótico} {💊|🙏|}`, ['{Qué bueno|Cuídate} {🙏|}', null]]]
			},
			{
				tell: c => ['{Ya me siento mucho mejor|Por fin ya me recuperé} {🙌|😊|}, {estuve enferm@ unos días|me dio una infección horrible}',
					['{Qué bueno|Me da gusto} {🙏|😊|}, {cuídate|no te vayas a recaer}', ['{Gracias|Sí, ya me estoy cuidando} {🙏|}', null]]],
				upd: c => ['{Ya me siento mejor|Ya estoy bien} {🙌|}',
					['{¡Qué bueno!|Me da gusto} {🙏|😊|}', null]],
				ask: c => ['{¿Ya estás mejor?|¿Cómo sigues?}',
					['{Ya muy bien, gracias|Ya casi al cien} {🙌|🙏|}', ['{Qué bueno|Me da gusto} {😊|}', null]]]
			}
		]
	},
	{
		key: 'mascota-nueva', need: l => !l.pet, rel: ['familia', 'amigos', 'trabajo'], w: 0.8, dur: [[1, 3], [2, 4], [3, 6]],
		data: (l, h) => { const dog = Math.random() < 0.65; const [name, g] = h.pick(dog ? [['Toby', 'o'], ['Rocky', 'o'], ['Luna', 'a'], ['Canela', 'a'], ['Bombón', 'o'], ['Nala', 'a']] : [['Michi', 'o'], ['Mía', 'a'], ['Pelusa', 'a'], ['Simba', 'o']]); return { k: (dog ? 'perrit' : 'gatit') + g, un: g === 'a' ? 'una' : 'un', el: g === 'a' ? 'la' : 'el', lo: g === 'a' ? 'la' : 'lo', name, g } },
		states: [
			{
				tell: c => [`{Vamos a adoptar ${c.d.un} ${c.d.k}|Ya decidimos adoptar ${c.d.un} ${c.d.k}} {🥹|🐾|}`,
					['{¡Qué bonito!|¡Ay, qué lindo!|¿Neta?} {😍|🐾|}, ¿{de dónde|cuándo llega}?', [`{De un albergue|Lo regalaban unos vecinos}, ${c.when(c.saga.next)} vamos por ${c.d.g === 'a' ? 'ella' : 'él'} {🐾|}`, [`{Mándame foto cuando llegue|Ya quiero conocer${c.d.lo}} {😍|}`, ['{Claro|Va} {😊|}', null]]]]],
				ask: c => [`¿Ya fueron por ${c.d.el} ${c.d.k}?`, [`{Todavía no, ${c.when(c.saga.next)}|Ya mero, ${c.when(c.saga.next)}} {🐾|}`, [`{Ya quiero ver${c.d.lo}|Qué emoción} {😍|}`, null]]]
			},
			{
				tell: c => [`{Adoptamos ${c.d.un} ${c.d.k}|Ya tenemos ${c.d.k}}, se llama ${c.d.name} {🥹|🐾|}`,
					['{¡Ay, qué lindo!|¡Mándame foto!|Qué bonito nombre} {😍|}', [`{Luego te mando foto|Está chiquit${c.d.g} y bien juguet${c.d.g === 'a' ? 'ona' : 'ón'}} {🥹|}`, ['{Ay, qué ternura|Ya quiero conocer' + c.d.lo + '} {😍|🥹|}', null]]]],
				upd: c => [`{Ya llegó ${c.d.name}|Ya tenemos a ${c.d.name}} {🐾|🥹|}`,
					['{¡Qué lindo!|¿Y cómo se porta?} {😍|}', ['{Bien, nomás llora en la noche|Ya rompió una chancla} {😂|🥹|}', ['{Jaja así son|Ya se acostumbrará} {😂|}', null]]]],
				ask: c => [`¿Cómo está ${c.d.name}?`, [`{Bien, ya se adaptó|Latos${c.d.g}, pero bien bonit${c.d.g}} {😂|🐾|}`, [`{Jaja qué lindo|Ya quiero conocer${c.d.lo}} {😍|}`, null]]]
			},
			{
				tell: c => [`${c.d.name} {ya mordió todos los muebles|ya se adueñó del sillón|ya es el rey de la casa} {😂|🐾|}`,
					[`{Jajaja ¿quién es ${c.d.name}?|Jaja ¿tienes mascota?}`, [`{Es mi ${c.d.k}, ${c.d.lo} adoptamos hace unos días|Mi ${c.d.k} nuev${c.d.g}} {🥹|}`, ['{Ay, qué lindo|Felicidades por el nuevo integrante} {😍|🐾|}', null]]]],
				upd: c => [`${c.d.name} {ya mordió todos los muebles|ya se adueñó del sillón|ya hasta duerme en la cama} {😂|🐾|}`,
					['{Jajaja|Típico|Ya es de la familia} {😂|🐾|}', null]],
				ask: c => [`¿Cómo se porta ${c.d.name}?`, [`{Latos${c.d.g} pero ${c.d.lo} amamos|Ya es ${c.d.el} consentid${c.d.g} de la casa} {😂|❤️|}`, ['{Jaja qué lindo|Así son} {😍|}', null]]]
			}
		]
	},
	{
		key: 'examen', w: 0.8, dur: [[1, 3], [1, 2.5], [2, 4]],
		data: (l, h) => ({ que: l.job.cat === 'uni' ? h.pick(['de cálculo', 'final de estadística', 'de contabilidad', 'de anatomía', 'de derecho civil']) : h.pick(['para la licencia de manejo', 'de inglés', 'de certificación del trabajo', 'para un ascenso']), cal: h.pick(['8', '9', '9.5', '10', '7']), ok: Math.random() < 0.8 }),
		states: [
			{
				tell: c => [`{Tengo examen ${c.d.que} ${c.when(c.saga.next)}|${T(c.when(c.saga.next))} tengo examen ${c.d.que}} {😩|📚|😬}`,
					['{¿Ya estudiaste?|¿Y ya estudiaste?} {📚|}', ['{Ahí voy|No he estudiado nada|Estoy en eso} {😩|😅|}', ['{Échale ganas|Tú puedes} {💪|📚|}', ['Gracias {🙏|}', null]]]],
					['{Suerte|Te va a ir bien} {🍀|💪|}', ['{Gracias|Eso espero} {🙏|😅|}', null]]],
				ask: c => c.pick([['¿Ya estudiaste para tu examen?', ['{Más o menos, ya mero|Ahí voy, me falta un buen} {📚|😩|}', ['{Suerte|Tú puedes} {🍀|💪|}', null]]],
					['¿Cuándo es tu examen?', [`{Es ${c.when(c.saga.next)}, ahí voy|${T(c.when(c.saga.next))} y no he estudiado nada} {📚|😩|}`, ['{Suerte|Tú puedes} {🍀|💪|}', null]]]])
			},
			{
				tell: c => [`{Ya presenté el examen ${c.d.que}|Ya hice el examen ${c.d.que}} {😮‍💨|}`,
					['{¿Y cómo te fue?|¿Qué tal estuvo?|¿Fácil?}', ['{Difícil, pero creo que bien|Más o menos|Bien, creo} {😅|😬|}', [`{Seguro pasaste, ¿cuándo te dan resultados?|¿Cuándo te dan resultados?}`, [`{${T(c.when(c.saga.next))}|Esta semana} {🙏|}`, ['{Crucemos los dedos|Seguro bien} {🤞|}']]]]]],
				upd: c => ['{Ya presenté el examen|Ya pasó el examen} {😮‍💨|}',
					['{¿Y qué tal?|¿Cómo te fue?}', ['{Bien, creo|Estuvo difícil} {😅|}', ['{Seguro pasaste|Crucemos los dedos} {🤞|}', null]]]],
				ask: c => ['{¿Cómo te fue en el examen?|¿Qué tal el examen?}',
					['{Bien, creo|Difícil, pero ahí va|Más o menos} {😅|😬|}', ['{Seguro pasaste|Crucemos los dedos} {🤞|}', null]]]
			},
			{
				tell: c => (c.d.ok ? [`{Pasé el examen ${c.d.que}|Ya salió mi calificación: ${c.d.cal}} {🎉|🙌|}`, ['{¡Felicidades!|¡Bien!|¡Eso!} {🎉|👏|}', ['{Gracias|Valió la pena estudiar} {😊|🙏|}', null]]] : [`{No pasé el examen ${c.d.que}|Reprobé el examen} {😩|}`, ['{Ay, ni modo|La próxima sí|Échale ganas para la otra} {💪|🙏|}', ['{Sí, ni modo|A estudiar más} {😩|📚|}', null]]]),
				ask: c => ['{¿Ya te dieron la calificación?|¿Pasaste el examen?}',
					[c.d.ok ? `{Sí, saqué ${c.d.cal}|Sí, pasé} {🙌|🎉|}` : '{No, reprobé|No pasé} {😩|}', [c.d.ok ? '{¡Felicidades!|Te dije} {🎉|}' : '{La próxima sí|Ánimo} {💪|}', null]]]
			}
		]
	},
	{
		key: 'boda', w: 0.8, dur: [[2, 6], [1, 3]],
		data: (l, h) => ({ ev: h.pick(['la boda de mi prima', 'la boda de un compañero del trabajo', 'la boda de mi mejor amiga', 'los XV de mi sobrina', 'la boda de mi primo', 'los XV de la hija de mi compadre']), ropa: l.g === 'a' ? 'vestido' : 'traje' }),
		states: [
			{
				tell: c => [`{Tengo ${c.d.ev} ${c.when(c.saga.next)}|${T(c.when(c.saga.next))} es ${c.d.ev}} {🎉|💃|}`,
					['{¡Qué bien!|¿Y ya tienes qué ponerte?|Uy, fiesta} {🎉|👀|}', [`{Todavía no tengo ${c.d.ropa}|Ya compré el ${c.d.ropa}|Voy a ir con el ${c.d.ropa} de siempre} {😅|😂|}`, ['{Jaja ya sé cómo es|Vas a ir guapísim@|Diviértete} {😂|💃|}'.replace('guapísim@', 'guapísim#'), ['{Jaja gracias|Eso espero} {😊|}', null]]]]],
				ask: c => [`¿Ya tienes ${c.d.ropa} para la fiesta?`, ['{Ya, por fin|Ya, ayer lo compré} {😅|🙌|}', ['{Vas a ir bien guap' + '#' + '|Mándame foto} {😂|💃|}', null]], ['{Todavía no, ya me urge|Todavía no, voy a rentar uno} {😩|😅|}', ['{Jaja apúrate|Ya es bien pronto} {😂|}', null]]]
			},
			{
				tell: c => [`{Ayer fue ${c.d.ev}|Ya fue ${c.d.ev}}, {estuvo buenísima|bailé toda la noche|terminamos a las 4 de la mañana} {💃|🎉|😂}`,
					['{Jaja qué bien|¿Y qué tal?|Se nota que te divertiste} {😂|🎉|}', ['{Buenísima, la comida riquísima|Ya no siento los pies|Me duele todo de bailar} {😂|💃|}', ['{Jaja así se vale|Qué bien} {😂|🙌|}', null]]]],
				ask: c => [`¿Qué tal estuvo la fiesta?`, ['{Buenísima|Bailé toda la noche|Muy bonita, todo salió bien} {💃|🎉|}', ['{Qué bien|Jaja así se vale} {🙌|😂|}', null]]]
			}
		]
	},
	{
		key: 'celular', w: 0.7, dur: [[0.5, 2], [1.5, 4]],
		data: (l, h) => { const [que, antes] = h.pick([['se me estrelló la pantalla', 'se me había estrellado la pantalla'], ['se me cayó el celular al agua', 'se me había caído al agua'], ['ya no carga el celular', 'ya no cargaba'], ['la pila ya no dura nada', 'la pila ya no duraba nada']]); return { que, antes, costo: h.price(600, 2500, 50) } },
		states: [
			{
				tell: c => [`{${T(c.d.que)}|No manches, ${c.d.que}} {😩|📱|}`,
					['{Uy, ¿y funciona?|¿Y ahora?|Uff, qué mala suerte} {😬|}', ['{Más o menos, apenas veo|Ahí va, todavía sirve|Lo voy a llevar a arreglar} {😩|}', ['{Llévalo a la plaza de celulares|Ojalá tenga arreglo} {🙏|}', null]]]],
				ask: c => ['{¿Ya arreglaste tu celular?|¿Qué pasó con tu cel?}',
					['{Todavía no|Ya lo llevé, me lo dan en unos días} {😩|}', ['{Va, suerte|Ojalá quede} {🙏|}', null]]]
			},
			{
				tell: c => [`{Ya arreglé el celular|Ya quedó mi cel}, {${c.d.antes}|estaba fallando}. Me cobraron ${c.d.costo}`,
					['{Qué bueno que tuvo arreglo|Uff, pero bueno|Está bien de precio} {👍|}', null]],
				upd: c => [`{Ya quedó el celular|Ya arreglé el cel}, me cobraron ${c.d.costo} {🙌|}`, ['{Qué bueno|Está bien} {👍|}', null]],
				ask: c => ['{¿Ya quedó tu celular?|¿Ya arreglaste el cel?}', [`{Sí, ya quedó, ${c.d.costo}|Sí, ya, como nuevo} {🙌|}`, ['{Qué bueno|Bien} {👍|}', null]]]
			}
		]
	},
	{
		key: 'remodelacion', w: 0.7, dur: [[2, 4], [2, 4], [2, 5]],
		data: (l, h) => ({ que: h.pick(['pintando la casa', 'arreglando la cocina', 'cambiando el piso', 'arreglando el baño', 'haciendo un cuarto arriba']) }),
		states: [
			{
				tell: c => [`{Estamos ${c.d.que}|Empezamos a ${c.d.que.replace(/ando/, 'ar').replace(/iendo/, 'er')}} {🏠|🔨|😩}`,
					['{¡Qué bien! ¿Y quién lo hace?|Uy, polvo por todos lados, ¿quién lo hace?|¿Y quién lo hace?} {🔨|😅|}', ['{Un señor que nos recomendaron|Nosotros mismos|Mi cuñado, que sabe} {😅|}', ['{Va a quedar bien|Paciencia} {👌|💪|}', null]]]],
				ask: c => ['{¿Cómo va la obra?|¿Ya terminaron en la casa?}', ['{Ahí va, lento|Ya casi|Todavía falta} {🔨|😩|}', ['{Paciencia|Va a quedar bien} {💪|}', null]]]
			},
			{
				tell: c => [`{Ya casi terminamos en la casa|Ya mero acabamos}, {estábamos ${c.d.que}|solo falta un detalle} {🔨|}`,
					['{¡Qué bien!|Mándame foto cuando quede} {🙌|📸|}', ['{Va|Claro, ya casi} {👍|}', null]]],
				upd: c => ['{Ya casi acabamos en la casa|Ya mero queda la obra} {🔨|🙌|}', ['{¡Qué bien!|Ya era hora} {🙌|}', null]],
				ask: c => ['{¿Ya terminaron la obra?|¿Cómo va lo de la casa?}', ['{Ya casi|Falta poquito} {🔨|}', ['{Va|Ánimo} {💪|}', null]]]
			},
			{
				tell: c => ['{Ya quedó la casa|Por fin terminamos la obra} {🏠|🙌|}, {quedó bien bonita|valió la pena}',
					['{¡Qué bien!|Felicidades} {🙌|🏠|}, {me tienes que invitar|mándame fotos}', ['{Claro|Ven cuando quieras} {😊|🏠|}', null]]],
				ask: c => ['{¿Ya quedó tu casa?|¿Cómo quedó la obra?}', ['{Ya, quedó bien bonita|Muy bien, ya quedó} {🏠|😊|}', ['{Qué bien|Felicidades} {🙌|}', null]]]
			}
		]
	},
	{
		key: 'viaje', w: 0.9, dur: [[2, 6], [2, 4], [2, 5]],
		data: (l, h) => ({ lugar: h.pick(['Oaxaca', 'Guanajuato', 'la playa', 'Puerto Vallarta', 'San Miguel de Allende', 'Mazatlán', 'Mérida', 'Chiapas', 'Querétaro a ver a la familia', 'Huasca']) }),
		states: [
			{
				tell: c => [`{Nos vamos de viaje a ${c.d.lugar} ${c.when(c.saga.next)}|${T(c.when(c.saga.next))} nos vamos a ${c.d.lugar}} {😎|🧳|🙌}`,
					['{¡Qué envidia!|¡Qué bien!|Llévame} {😎|🙌|😂}, ¿{cuántos días|por cuánto tiempo}?', ['{Unos 4 días|Nada más el fin|Una semana} {😎|}', ['{Disfruta mucho|Manda fotos|Tráeme algo} {🙌|📸|😂}', ['{Jaja claro|Va} {😎|}', null]]]]],
				ask: c => [`¿Cuándo te vas a ${c.d.lugar}?`, [`{${T(c.when(c.saga.next))}|Ya mero, ${c.when(c.saga.next)}} {🧳|😎|}`, ['{Qué envidia|Disfruta} {😎|}', null]]]
			},
			{
				tell: c => [`{Estoy en ${c.d.lugar}|Ando de viaje en ${c.d.lugar}} {😎|🌴|}`,
					['{¡Qué envidia!|¿Y qué tal?|Disfruta} {😍|😎|}', ['{Está bien bonito|Muy bonito, comiendo rico|Bien, aunque hace mucho calor} {😎|😋|🥵}', ['{Qué bonito|Disfruta mucho|Envidia} {😍|🙌|}', null]]]],
				upd: c => [`{Ya estamos en ${c.d.lugar}|Ya llegamos a ${c.d.lugar}} {😎|}`,
					['{¿Qué tal?|¡Disfruta!} {😍|}', ['{Bien bonito|Comiendo rico} {😋|😎|}', null]]],
				ask: c => [`¿Qué tal ${c.d.lugar}?`, ['{Bien bonito|Me encantó|Comiendo riquísimo} {😍|😋|}', ['{Qué envidia|Disfruta} {😎|}', null]]]
			},
			{
				tell: c => [`{Ya regresamos de ${c.d.lugar}|Ya estoy de vuelta, fuimos a ${c.d.lugar}} {🧳|😩|}`,
					['{¿Y qué tal?|¿Cómo les fue?} {😊|}', ['{Bien bonito, pero ya cansad@|Muy bien, ya quiero regresar|Bien, comimos riquísimo} {😴|😍|}', ['{Qué bien|A descansar} {🙌|😴|}', null]]]],
				upd: c => ['{Ya regresamos|Ya estoy en casa} {🧳|}', ['{¿Qué tal te fue?|Bienvenid#} {😊|}', ['{Muy bien|Bien, cansad@} {😴|😊|}', null]]],
				ask: c => ['{¿Qué tal el viaje?|¿Cómo te fue en el viaje?}', ['{Muy bien, ya quiero regresar|Bien, comimos rico} {😍|}', ['{Qué bien|Me alegro} {🙌|}', null]]]
			}
		]
	},
	{
		key: 'venta', w: 0.7, dur: [[1, 3], [1, 3], [2, 4]],
		data: (l, h) => { const [cosa, g] = h.pick([['mi bici', 'a'], ['la lavadora vieja', 'a'], ['el sillón', 'o'], ['la tele de la sala', 'a'], ['la carriola', 'a'], ['el comedor', 'o'], ['el refri viejo', 'o']]); return { cosa, lo: g === 'a' ? 'la' : 'lo', precio: h.price(800, 5000, 100) } },
		states: [
			{
				tell: c => [`{Estoy vendiendo ${c.d.cosa}|Voy a vender ${c.d.cosa}}, ¿no sabes de alguien que quiera? {👀|}`,
					['{¿En cuánto?|¿Cuánto pides?}', [`{En ${c.d.precio}|${c.d.precio}, está en buen estado}`, [`{Va, le pregunto a mi cuñado|Pon${c.d.lo} en Marketplace|Si sé de alguien te aviso} {👍|}`, ['{Gracias|Va} {🙏|}', null]]]],
					[`¿Por qué ${c.d.lo} vendes?`, [`Ya no ${c.d.lo} usamos, ${c.d.lo} doy en ${c.d.precio}`, ['{Va, le pregunto a mi cuñado|Si sé de alguien te aviso} {👍|}', ['{Gracias|Va} {🙏|}', null]]]]],
				ask: c => [`¿Ya vendiste ${c.d.cosa}?`, ['{Todavía no|Ya me preguntaron, pero nada} {😕|}', [`{Pon${c.d.lo} en Marketplace|Ya saldrá} {👍|}`, null]]]
			},
			{
				tell: c => [`{Estoy vendiendo ${c.d.cosa} y ya vino alguien a ver${c.d.lo}|Ya hay un interesado en ${c.d.cosa} que estoy vendiendo}, a ver si {se ${c.d.lo} lleva|se anima} {🤞|}`,
					['{Ojalá|Suerte|Crucemos los dedos} {🤞|}', null]],
				ask: c => [`¿Ya vendiste ${c.d.cosa}?`, [`{Todavía no, pero ya vino alguien a ver${c.d.lo}|Hay uno interesado} {🤞|}`, ['{Ojalá se venda|Suerte} {🤞|}', null]]]
			},
			{
				tell: c => [`{Ya vendí ${c.d.cosa}|Por fin vendí ${c.d.cosa}} {🙌|💸|}`, ['{¡Qué bien! ¿En cuánto al final?|¿En cuánto al final?} {🙌|}', [`{En ${c.d.precio}|Me regatearon un poco, pero bien} {😅|💸|}`, ['{Bien|Qué bueno} {👍|}', null]]]],
				ask: c => [`¿Al final vendiste ${c.d.cosa}?`, [`{Sí, en ${c.d.precio}|Sí, ya se la llevaron} {🙌|}`, ['{Qué bien|Bien} {👍|}', null]]]
			}
		]
	},
	{
		key: 'festival', need: l => l.kid && l.kid.age >= 4 && l.kid.age <= 12, rel: ['familia', 'amigos', 'conocidos', 'trabajo'], w: 1, dur: [[1, 3], [1, 3], [1, 3]],
		data: (l, h) => { const s = new Date(Date.now()).getMonth() === 11; return { kid: l.kid.first, g: l.kid.g, ev: s ? 'el festival navideño' : h.pick(['el festival de primavera', 'el festival del Día de las Madres', 'el bailable de la escuela']), traje: s ? h.pick(['pastor', 'borreguito', 'ángel', 'estrella', 'arbolito', 'Santa Claus', 'reno']) : h.pick(['flor', 'mariposa', 'charro', 'conejo', 'abeja']) } },
		states: [
			{
				tell: c => [`{Le pidieron disfraz de ${c.d.traje} a ${c.d.kid} para ${c.d.ev}|${c.d.kid} va a salir de ${c.d.traje} en ${c.d.ev}} {😩|😂|}`,
					['{Jaja qué lindo, ¿y ya tienes el disfraz?|¿Y ya lo tienes?|Uy, a buscar disfraz, ¿ya lo tienes?} {😂|😍|}', ['{Todavía no, no sé de dónde lo voy a sacar|Lo voy a hacer yo|Lo voy a comprar en el mercado} {😩|😅|}', ['{Jaja suerte|Va a quedar bonito|En el mercado hay de todo} {😂|👍|}', null]]]],
				ask: c => [`¿Ya tienes el disfraz de ${c.d.kid}?`, ['{Todavía no|Ya casi, me falta un detalle} {😩|}', ['{Ánimo|Jaja suerte} {😂|💪|}', null]]]
			},
			{
				tell: c => [`{Ya quedó el disfraz de ${c.d.traje} de ${c.d.kid}|Ya tengo el disfraz de ${c.d.kid}}, ${c.d.ev} es ${c.when(c.saga.next)} {😊|}`,
					['{Mándame foto|Qué bonito|Va a salir guapísim' + c.d.g + '} {😍|📸|}', ['{Va, el día del festival te mando|Jaja sí} {😊|}', null]]],
				upd: c => [`{Ya quedó el disfraz de ${c.d.kid}|Ya tengo el disfraz} {🙌|}, es ${c.when(c.saga.next)}`, ['{¡Qué bien!|Mándame foto} {😍|}', null]],
				ask: c => [`¿Cuándo es ${c.d.ev} de ${c.d.kid}?`, [`{${T(c.when(c.saga.next))}|Es ${c.when(c.saga.next)}} {😊|}`, ['{Mándame foto|Qué emoción} {😍|}', null]]]
			},
			{
				tell: c => [`{Ya fue ${c.d.ev} de ${c.d.kid}|${c.d.kid} salió de ${c.d.traje} en ${c.d.ev}}, {salió bien bonit${c.d.g}|lloré de la emoción} {🥹|😍|}`,
					['{¡Qué bonito!|Ay, qué lindo|Mándame foto} {😍|🥹|}', [`{Luego te mando las fotos|Salió hermos${c.d.g}, no se equivocó en nada} {🥹|}`, ['{Ay, qué ternura|Qué orgullo} {😍|}', null]]]],
				ask: c => [`¿Qué tal el festival de ${c.d.kid}?`, [`{Salió bien bonit${c.d.g}|Muy bonito, lloré} {🥹|😍|}`, ['{Ay, qué lindo|Qué bonito} {😍|}', null]]]
			}
		]
	},
	{
		key: 'mama-salud', need: l => l.mom, rel: ['familia', 'amigos'], w: 0.6, dur: [[0.5, 1.5], [1.5, 3], [2, 4]],
		data: (l, h) => ({ que: h.pick(['la presión', 'el azúcar', 'la rodilla', 'unos mareos', 'dolor de espalda']) }),
		states: [
			{
				tell: c => [`{Mi mamá se sintió mal|A mi mamá le dieron ${c.d.que}}, la vamos a llevar al doctor {😟|🙏|}`,
					['{Ay, ¿qué tiene?|¿Está bien?|Que se mejore} {🙏|😟|}', [`{Es por ${c.d.que}|Creo que es ${c.d.que}}, {ya la van a revisar|nada más por si acaso} {🙏|}`, ['{Ojalá no sea nada|Mándale un abrazo} {🙏|❤️|}', ['{Gracias|Yo le digo} {🙏|}', null]]]]],
				ask: c => ['{¿Cómo sigue tu mamá?|¿Ya llevaron a tu mamá al doctor?}', ['{Hoy la llevamos, ahorita te cuento|Hoy la llevamos, ya está un poco mejor} {🙏|}', ['{Salúdamela|Que se mejore} {🙏|❤️|}', null]]]
			},
			{
				tell: c => [`{A mi mamá le hicieron estudios|Llevamos a mi mamá al doctor}, nos dan resultados ${c.when(c.saga.next)} {🙏|}`,
					['{Ojalá salga todo bien, ¿por qué la están revisando?|¿Qué tenía?|Mucha fuerza, ¿qué le están revisando?} {🙏|❤️|}', [`{Por ${c.d.que}|Lo de ${c.d.que}, nada más para descartar} {🙏|}`, ['{Todo va a salir bien|Salúdamela} {🙏|❤️|}', null]]]],
				upd: c => [`{Ya le hicieron estudios a mi mamá|Ya la revisaron}, nos dan resultados ${c.when(c.saga.next)} {🙏|}`, ['{Ojalá salga todo bien|Todo va a salir bien} {🙏|}', null]],
				ask: c => ['{¿Qué le dijeron a tu mamá?|¿Ya tienen los resultados de tu mamá?}', [`{${T(c.when(c.saga.next))} nos los dan|Todavía no} {🙏|}`, ['{Todo va a salir bien|Ojalá} {🙏|}', null]]]
			},
			{
				tell: c => ['{Ya salieron los estudios de mi mamá, todo bien|Mi mamá ya está mejor, todo salió bien} {🙏|❤️|}',
					['{¡Qué bueno!|Gracias a Dios|Me da mucho gusto} {🙏|😊|}', ['{Sí, ya estamos más tranquilos|Gracias} {🙏|}', null]]],
				ask: c => ['{¿Cómo sigue tu mamá?|¿Qué salió en los estudios de tu mamá?}', ['{Todo bien, gracias a Dios|Ya está mejor} {🙏|}', ['{Qué bueno|Me da gusto} {😊|🙏|}', null]]]
			}
		]
	},
	{
		key: 'tramite', w: 0.8, dur: [[1, 3], [1, 3], [2, 5]],
		data: (l, h) => ({ que: h.pick(['el pasaporte', 'la licencia', 'la credencial del INE', 'el acta de nacimiento', 'la visa', 'el RFC']), falta: h.pick(['un comprobante de domicilio', 'una copia del acta', 'la CURP impresa', 'una foto']) }),
		states: [
			{
				tell: c => [`{Tengo que sacar ${c.d.que}|Voy a sacar ${c.d.que}} {😩|📄|}, ${c.when(c.saga.next)} tengo cita`,
					['{Uff, suerte con las filas|Lleva todos tus papeles|Suerte} {😅|📄|}', ['{Jaja sí, ya junté todo|Eso espero} {😅|}', null]]],
				ask: c => [`¿Cuándo vas por ${c.d.que}?`, [`{${T(c.when(c.saga.next))}|Ya tengo cita, ${c.when(c.saga.next)}} {📄|}`, ['{Suerte|Lleva todo} {👍|}', null]]]
			},
			{
				tell: c => [`{Fui a sacar ${c.d.que} y me faltó ${c.d.falta}|Fui por ${c.d.que} y no me lo hicieron, faltaba ${c.d.falta}} {😤|🤦|}`,
					['{Nooo|Siempre pasa|Qué coraje} {😩|🤦|}', ['{Ya ni modo, a regresar|Tengo que volver} {😤|}', ['{Paciencia|A la siguiente sí} {💪|}', null]]]],
				upd: c => [`{Fui por ${c.d.que} y me faltó ${c.d.falta}|No me lo hicieron, me faltó ${c.d.falta}} {😤|}`, ['{Uff, siempre pasa|Qué coraje} {🤦|}', null]],
				ask: c => [`¿Ya sacaste ${c.d.que}?`, [`{No, me faltó ${c.d.falta}|Todavía no, tengo que regresar} {😤|}`, ['{Uff|Paciencia} {😅|}', null]]]
			},
			{
				tell: c => [`{Por fin ya tengo ${c.d.que}|Ya me dieron ${c.d.que}} {🙌|📄|}`, ['{¡Qué bien!|Ya era hora} {🙌|}', null]],
				ask: c => [`¿Ya tienes ${c.d.que}?`, ['{Sí, por fin|Sí, ya me lo dieron} {🙌|}', ['{Qué bueno|Bien} {👍|}', null]]]
			}
		]
	},
	{
		key: 'gym', need: l => !l.hobby.includes('el gym'), w: 0.8, dur: [[1, 2], [1, 3], [3, 6]],
		data: () => ({ ok: Math.random() < 0.55 }),
		states: [
			{
				tell: c => ['{Me inscribí al gym|Ya me metí al gimnasio|Empecé a ir al gym} {💪|😅|}',
					['{¡Bien!|Uy, ¿neta?|Eso} {💪|👏|}', ['{Sí, ya era hora|A ver cuánto me dura} {😂|}', ['{Tú puedes|Jaja ánimo} {💪|}', null]]]],
				ask: c => ['{¿Sí fuiste al gym?|¿Cómo vas en el gym?}', ['{Sí, ya fui dos veces|Ahí voy} {💪|}', ['{Bien ahí|Eso} {👏|}', null]]]
			},
			{
				tell: c => ['{Me duele todo del gym|No puedo ni subir las escaleras, fui al gym} {😩|😂|}',
					['{Jajaja|Es normal al principio|Así es la primera semana} {😂|}', ['{Ya no quiero regresar|Jaja ni modo} {😂|😩|}', ['{Ánimo, luego se quita|Tú puedes} {💪|}', null]]]],
				ask: c => ['{¿Te sigue doliendo todo?|¿Cómo vas en el gym?}', ['{Ya menos|Todavía me duele} {😂|😩|}', ['{Ánimo|Es normal} {💪|}', null]]]
			},
			{
				tell: c => (c.d.ok ? ['{Ya llevo dos semanas yendo al gym|Ya me gustó el gym} {💪|🔥|}', ['{¡Bien!|Eso, constancia} {👏|💪|}', null]] : ['{Ya dejé de ir al gym|Ya no fui al gym, me ganó la flojera} {😂|🙈|}', ['{Jajaja|Era obvio|Ni modo} {😂|}', null]]),
				ask: c => ['{¿Sigues yendo al gym?|¿Qué tal el gym?}', [c.d.ok ? '{Sí, ya me gustó|Sí, diario} {💪|}' : '{Ya no jaja|Ya lo dejé} {😂|}', [c.d.ok ? '{Bien ahí|Eso} {👏|}' : '{Jaja ni modo|Era obvio} {😂|}', null]]]
			}
		]
	},
	{
		key: 'aparato', w: 0.8, dur: [[0.5, 2], [1, 2.5], [1.5, 4]],
		data: (l, h) => { const [cosa, g] = h.pick([['la lavadora', 'a'], ['el refri', 'o'], ['la estufa', 'a'], ['el boiler', 'o'], ['la tele', 'a']]); return { cosa, g, lo: g === 'a' ? 'la' : 'lo', falla: h.pick(['la tarjeta', 'el motor', 'una pieza', 'un sensor']), costo: h.price(500, 3000, 50) } },
		states: [
			{
				tell: c => [`{Se descompuso ${c.d.cosa}|Ya no sirve ${c.d.cosa}|Tronó ${c.d.cosa}} {😩|🤦|}`,
					['{Uy, ¿y ahora?|¿Qué le pasó?|Qué mala suerte} {😬|}', [`{No sé, ya le hablé al técnico|Ni idea, mañana viene a ver${c.d.lo} un señor} {😩|}`, ['{Ojalá no sea caro|Suerte} {🙏|}', null]]]],
				ask: c => [`¿Ya arreglaste ${c.d.cosa}?`, ['{Todavía no, mañana viene el técnico|No, sigo esperando al técnico} {😩|}', ['{Ojalá quede|Suerte} {🙏|}', null]]]
			},
			{
				tell: c => [`{Vino el técnico a ver ${c.d.cosa}|Ya revisaron ${c.d.cosa}}, dice que es ${c.d.falla} {😩|}`,
					['{¿Y cuánto te cobra?|¿Y cuánto?}', [`{Como ${c.d.costo}|${c.d.costo}} {💸|😩|}`, ['{Bueno, sale más barato que uno nuevo|Ni modo} {😅|}', null]]],
					['¿Tiene arreglo?', [`{Sí, pero me cobra ${c.d.costo}|Sí, como ${c.d.costo}} {💸|😩|}`, ['{Bueno, sale más barato que uno nuevo|Ni modo} {😅|}', null]]],
					['{Uff|Qué mala onda} {😬|}', [`{Y me cobra ${c.d.costo}|Y son como ${c.d.costo}} {💸|😩|}`, ['{Ni modo|Bueno, ya sabes qué es} {😅|}', null]]]],
				upd: c => [`{Ya vino el técnico|Ya revisaron ${c.d.cosa}}, es ${c.d.falla} {😩|}`,
					['¿Y cuánto?', [`{${c.d.costo}|Como ${c.d.costo}} {💸|}`, ['{Ni modo|Bueno, ya sabes qué es} {😅|}', null]]],
					['Uff', [`{Y me cobra ${c.d.costo}|Y son ${c.d.costo}} {💸|😩|}`, ['{Ni modo|Bueno, ya sabes qué es} {😅|}', null]]]],
				ask: c => [`¿Qué te dijeron de ${c.d.cosa}?`, [`{Que es ${c.d.falla}, ${c.d.costo}|Es ${c.d.falla}} {😩|}`, ['{Uff|Ni modo} {😅|}', null]]]
			},
			{
				tell: c => [`{Ya quedó ${c.d.cosa}|Ya arreglaron ${c.d.cosa}} {🙌|}, {estaba descompuest${c.d.g}|tenía días sin servir}`, ['{¡Qué bueno!|Ya era hora} {🙌|👍|}', null]],
				ask: c => [`¿Ya quedó ${c.d.cosa}?`, ['{Sí, ya quedó|Sí, ya funciona} {🙌|}', ['{Qué bueno|Bien} {👍|}', null]]]
			}
		]
	},
	{
		key: 'negocio', w: 0.6, dur: [[2, 4], [2, 4], [3, 6]],
		data: (l, h) => ({ x: h.pick(['postres', 'tamales', 'ropa por catálogo', 'uñas acrílicas', 'comida los fines de semana', 'velas aromáticas', 'gelatinas']) }),
		states: [
			{
				tell: c => [`{Voy a empezar a vender ${c.d.x}|Estoy pensando en vender ${c.d.x}} {😅|🙌|}`,
					['{¡Qué bien!|Yo te compro|Échale ganas} {🙌|💪|}', ['{Gracias, a ver qué tal|Ya estoy haciendo las primeras} {😊|}', ['{Me avisas|Suerte} {🙌|🍀|}', null]]]],
				ask: c => [`¿Ya empezaste a vender ${c.d.x}?`, ['{Ya mero|Estoy en eso} {😊|}', ['{Me avisas|Yo te compro} {🙌|}', null]]]
			},
			{
				tell: c => [`{Ya vendí los primeros ${c.d.x}|Ya empecé a vender ${c.d.x}} {🙌|💸|}`, ['{¡Qué bien!|¿Y qué tal?} {🙌|}', ['{Bien, ya me hicieron pedidos|Mejor de lo que pensaba} {😊|}', ['{Qué bueno|Échale ganas} {💪|}', null]]]],
				ask: c => [`¿Qué tal la venta de ${c.d.x}?`, ['{Bien, ya tengo pedidos|Poco a poco} {😊|}', ['{Qué bueno|Échale ganas} {💪|}', null]]]
			},
			{
				tell: c => [`{Me está yendo bien con lo de ${c.d.x}|Ya tengo clientes fijos de ${c.d.x}} {🙌|💸|}`, ['{¡Qué bien!|Felicidades} {👏|🙌|}', null]],
				ask: c => [`¿Cómo vas con lo de ${c.d.x}?`, ['{Bien, ya hay clientes fijos|Muy bien, gracias} {🙌|}', ['{Qué bueno|Me da gusto} {😊|}', null]]]
			}
		]
	},
	{
		key: 'final-fut', need: l => l.hobby.includes('jugar fut'), rel: ['amigos', 'familia', 'trabajo'], w: 0.9, dur: [[2, 5], [2, 4]],
		data: () => ({ win: Math.random() < 0.55 }),
		states: [
			{
				tell: c => [`{Tenemos la final del torneo ${c.when(c.saga.next)}|${T(c.when(c.saga.next))} jugamos la final} {⚽|🔥|}`,
					['{¡Eso!|Suerte|Ganen} {⚽|🍀|🔥}', ['{Gracias, vamos con todo|Vamos a ver} {💪|⚽|}', null]]],
				ask: c => ['{¿Cuándo es la final?|¿Listos para la final?}', [`{${T(c.when(c.saga.next))}, ya estamos listos|Es ${c.when(c.saga.next)}, vamos con todo} {⚽|💪|}`, ['{Suerte|Ganen} {🍀|}', null]]]
			},
			{
				tell: c => (c.d.win ? ['{¡Ganamos la final!|¡Campeones!} {🏆|⚽|🔥}', ['{¡Felicidades!|¡Eso!} {🏆|👏|}', ['{Gracias|A festejar} {🍻|🙌|}', null]]] : ['{Perdimos la final|Nos ganaron la final} {😩|⚽|}', ['{Ni modo|Para la próxima|Lo bueno es que llegaron} {💪|}', null]]),
				ask: c => ['{¿Cómo les fue en la final?|¿Ganaron?}', [c.d.win ? '{¡Ganamos!|Campeones} {🏆|}' : '{Perdimos|No se pudo} {😩|}', [c.d.win ? '{Felicidades|Eso} {🏆|}' : '{Ni modo|La próxima} {💪|}', null]]]
			}
		]
	},
	{
		key: 'sobrino', need: l => l.sib.length > 0, rel: ['familia', 'amigos'], w: 0.5, dur: [[1, 4], [2, 4], [2, 4]],
		data: (l, h) => { const s = l.sib.find(x => x.g === 'a') || null; const bg = Math.random() < 0.5 ? 'o' : 'a'; return { mom: s ? `mi hermana ${s.first}` : `mi cuñada`, bg, name: h.pick(bg === 'o' ? ['Mateo', 'Santiago', 'Leo', 'Emiliano', 'Iker'] : ['Valentina', 'Regina', 'Camila', 'Renata', 'Mía']) } },
		states: [
			{
				tell: c => [`{${T(c.d.mom)} ya está por aliviarse|Ya mero nace el bebé de ${c.d.mom}} {🥹|👶|}`,
					['{¡Qué emoción!|¿Ya mero?|Qué bonito} {😍|👶|}', ['{Sí, cualquier día|Ya, esta semana o la otra} {🥹|}', ['{Me avisas|Que todo salga bien} {🙏|❤️|}', null]]]],
				ask: c => ['{¿Ya nació el bebé?|¿Ya se alivió?}', ['{Todavía no, ya mero|No, cualquier día} {🥹|}', ['{Me avisas|Qué emoción} {😍|}', null]]]
			},
			{
				tell: c => [`{¡Ya nació mi sobrin${c.d.bg}!|¡Ya soy tí@!} Se llama ${c.d.name} {🥹|👶|❤️}`,
					['{¡Felicidades!|¡Qué bonito!|¿Y cómo están?} {🎉|😍|}', ['{Los dos muy bien|Todo salió bien, gracias a Dios} {🙏|❤️|}', ['{Qué bueno|Felicidades a todos} {😍|🎉|}', null]]]],
				upd: c => [`{¡Ya nació!|Ya nació ${c.d.name}} {🥹|👶|}`, ['{¡Felicidades!|¿Todo bien?} {🎉|}', ['{Sí, todo bien|Los dos bien} {🙏|}', null]]],
				ask: c => ['{¿Ya nació el bebé?|¿Cómo está tu sobrino?}', [`{Sí, ya nació, se llama ${c.d.name}|Sí, ${c.d.name}, bien hermos${c.d.bg}} {🥹|}`, ['{Felicidades|Qué bonito} {😍|🎉|}', null]]]
			},
			{
				tell: c => [`{Ya fui a conocer a mi sobrin${c.d.bg}|Ya cargué a ${c.d.name}} {🥹|❤️|}`, ['{¡Qué bonito!|¿A quién se parece?} {😍|}', ['{A mi hermana|Es igualit' + c.d.bg + ' a su papá} {😂|🥹|}', ['{Jaja qué lindo|Felicidades} {😍|}', null]]]],
				ask: c => [`¿Ya fuiste a ver a ${c.d.name}?`, ['{Sí, está hermos' + c.d.bg + '|Sí, ya l' + c.d.bg + ' cargué} {🥹|}', ['{Qué bonito|Felicidades} {😍|}', null]]]
			}
		]
	},
	{
		key: 'aguinaldo', season: ['aguinaldo'], need: l => !['negocio', 'uni'].includes(l.job.cat), w: 1, dur: [[2, 5], [2, 4], [2, 4]],
		data: (l, h) => ({ en: h.pick(['regalos', 'pagar la tarjeta', 'un celular', 'la cena de Navidad', 'ropa para los niños', 'arreglar la casa']) }),
		states: [
			{
				tell: c => [`{Ya nos dijeron cuándo dan el aguinaldo|Por fin dan el aguinaldo}: ${c.when(c.saga.next)} {🤑|🙌|}`,
					['{¡Eso! ¿Y en qué te lo vas a gastar?|Ya era hora, ¿en qué te lo vas a gastar?|¿Y en qué te lo vas a gastar?} {🙌|😂|}', [`{En ${c.d.en}|Ya lo tengo gastado jaja} {😂|💸|}`, ['{Jaja típico|Al menos sirve} {😂|}', null]]]],
				ask: c => ['{¿Cuándo te dan el aguinaldo?|¿Ya te dijeron del aguinaldo?}', [`{${T(c.when(c.saga.next))}|Dicen que ${c.when(c.saga.next)}} {🤑|}`, ['{Ya merito|Eso} {🙌|}', null]]]
			},
			{
				tell: c => ['{Ya me cayó el aguinaldo|Ya me depositaron el aguinaldo} {🤑|💸|🙌}', ['{¡Eso! ¿Y en qué lo vas a gastar?|Invita algo jaja, ¿en qué lo vas a gastar?|¿Y en qué lo vas a gastar?} {🙌|😂|}', [`{En ${c.d.en}|Primero a pagar deudas} {😂|💸|}`, ['{Jaja así es|Bien pensado} {😂|👍|}', null]]]],
				ask: c => ['{¿Ya te cayó el aguinaldo?|¿Ya te dieron el aguinaldo?}', ['{Sí, ya|Sí, ayer} {🤑|}', ['{Invita algo|Eso} {😂|🙌|}', null]]]
			},
			{
				tell: c => [`{Ya se me fue el aguinaldo|Ya no queda nada del aguinaldo}, {todo en ${c.d.en}|ni lo sentí} {😂|💸|}`, ['{Jajaja típico|Igual yo|Así pasa siempre} {😂|}', null]],
				ask: c => ['{¿Todavía te queda aguinaldo?|¿Qué hiciste con el aguinaldo?}', [`{Ya nada jaja|Se fue en ${c.d.en}} {😂|💸|}`, ['{Jaja típico|Igual yo} {😂|}', null]]]
			}
		]
	},
	{
		key: 'posada-org', season: ['navidad'], w: 1, dur: [[2, 4], [1, 3], [1, 2.5]],
		data: (l, h) => ({ de: h.pick(['la posada de la familia', 'la posada de la calle', 'la posada del trabajo', 'la posada de los amigos']) }),
		states: [
			{
				tell: c => [`{Me tocó organizar ${c.d.de}|Este año ${c.d.de} es en mi casa} {😩|🎉|}`,
					['{Uy, suerte, ¿y qué vas a dar?|¿Y qué vas a dar?|Cuenta conmigo, ¿qué vas a dar?} {😂|🎉|}', ['{Tamales, ponche y piñata|Todavía no sé, ayuda|Cada quien va a llevar algo} {🪅|😅|}', ['{Yo llevo algo|Va a quedar bonita} {🙌|}', ['{Gracias|Va} {🙏|}', null]]]]],
				ask: c => [`¿Cómo vas con ${c.d.de}?`, ['{Ahí voy, ya tengo la piñata|Me falta todo jaja} {🪅|😩|}', ['{Ánimo|Si necesitas algo me dices} {💪|}', null]]]
			},
			{
				tell: c => [`{Ya tengo todo para ${c.d.de}|Ya está todo listo para ${c.d.de}}: {piñata, ponche y tamales|la piñata y los aguinaldos} {🪅|🎉|}`, ['{¡Qué bien!|Va a estar buenísima} {🎉|}', null]],
				ask: c => [`¿Ya tienes todo para ${c.d.de}?`, ['{Ya casi|Ya, todo listo} {🪅|}', ['{Va a estar buena|Qué bien} {🎉|}', null]]]
			},
			{
				tell: c => [`{Ya fue ${c.d.de}|Ayer fue ${c.d.de}}, {estuvo buenísima|salió todo bien|rompimos tres piñatas} {🎉|😂|🪅}`, ['{¡Qué bien!|Jaja qué bonito} {🎉|😊|}', null]],
				ask: c => [`¿Qué tal estuvo ${c.d.de}?`, ['{Buenísima|Muy bonita, todo salió bien} {🎉|}', ['{Qué bien|Qué bueno} {🙌|}', null]]]
			}
		]
	}
]
