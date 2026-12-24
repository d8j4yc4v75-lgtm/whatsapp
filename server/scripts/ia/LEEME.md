# Cómo se entrena la IA de la app

Todo corre en una computadora normal (4 núcleos y 16 GB bastan; unos 40 minutos). Los datos son frases escritas para esta app: no hay mensajes ni datos de clientes.

**Pulir mensajes** (`server/ia/pulir.gguf`)

1. Agregar ejemplos en `server/src/datos/frases-usted.txt` (`como lo escribes | pulido`) o `frases-tu.txt` (`como lo escribes | de tú | de usted`). Las que estén ahí también salen al instante, sin modelo.
2. `python generales.py` arma las frases comunes (antes hay que bajar las frases en español de Tatoeba).
3. `python entrenar.py <modelo> <salida> 3 16 2e-4`, donde `<modelo>` es Gemma 3 1B con el vocabulario recortado a `server/ia/piezas.bin`. `ruido.py` pone las faltas, abreviaturas y teclazos.
   Para enseñarle solo unas frases nuevas: `python desde_gguf.py <modelo> <modelo de modelo.json> <modelo2>` deja los pesos tal como los usa la app, y `NUEVAS=20,5 ADAPTADOR=<salida>-3 python entrenar.py <modelo2> <otra> 1 16 1.2e-4` repasa las últimas 20 de usted y 5 de tú.
4. `python a_gguf.py <salida>-3 ../../ia/pulir.gguf`.
5. `node prueba-pulir.mjs` prueba todo el camino con mensajes que no están en los ejemplos, y `node prueba-revisa.mjs` mide al revisor (`server/src/revisa.js`).

**Entender a los clientes** (`server/src/datos/entender.json`): `python clientes.py && node entrena-entender.mjs`, y se mide con `node prueba-clientes.mjs`.

**Acentos y preguntas sin signos** (`server/src/datos/acentos.json`): `node entrena-acentos.mjs`.

**Ortografía** (`server/src/corrector.js` y `palabras.js`): `python palabras.py` arma la lista de palabras (`server/src/datos/palabras.txt`) y `node prueba-corrector.mjs` revisa `pruebas/corrector.txt`. `node prueba-montos.mjs` revisa que montos, horas, cuentas, correos y enlaces salgan intactos (`IA=0` para probar solo las reglas).
