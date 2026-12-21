# Pestaña «Correos» de MultiWA (guardada)

La pestaña **Correos** se quitó de MultiWA el 21 de diciembre de 2026 porque no se usaba. Su código quedó guardado completo:

- **La app de correos** (MultiMail) es la carpeta `mail/` de este repositorio y no se tocó. Funciona sola: tiene su propio `Dockerfile`, `railway.json` y `README.md` (cómo publicarla aparte en Railway con *Root Directory* `mail`). De ahí se puede sacar una app nueva.
- **Lo que la unía a MultiWA** (pestaña, servidor y Docker) está abajo, tal como estaba.

## Volver a ponerla

La forma más rápida es deshacer el commit que la quitó, `5473eba` («Quitar la pestaña Correos»):

```bash
git revert 5473eba
```

O a mano, pegando cada bloque en su lugar. Los datos de correo (cuentas y caché) siguen en el disco del servidor (`/data`), así que al volver a ponerla aparece como estaba.

### Dockerfile (después de `COPY server/ ./`)

```dockerfile
# La app de correos corre dentro del mismo servidor (pestaña «Correos»)
COPY mail/src ./mail/src
COPY mail/public ./mail/public
```

### server/src/index.js · import (agregar `pathToFileURL`)

```js
import { fileURLToPath, pathToFileURL } from 'node:url'
```

### server/src/index.js · cargar la app de correos (después de `const app = express()`)

```js
// ---- Correos: la app de correos corre dentro de este mismo servidor, en /correo ----
// (misma contraseña y mismo disco; si algo falla al cargarla, WhatsApp sigue funcionando)
let mail = null
try {
	const here = path.dirname(fileURLToPath(import.meta.url))
	const file = [path.join(here, '..', 'mail', 'src', 'index.js'), path.join(here, '..', '..', 'mail', 'src', 'index.js')].find(f => fs.existsSync(f))
	if (file) {
		mail = await import(pathToFileURL(file).href)
		mail.setTokenCheck(t => !!checkToken(t))
		mail.setPushSender(({ title, body }) => sendPush({ title: `✉️ ${title}`, body, url: '/#/mail' }))
		app.use('/correo', mail.mailApp)
	}
} catch (e) { mail = null; console.error('No se pudo cargar la app de correos:', e.message) }
```

### server/src/index.js · dirección de correos (en lugar de la ruta `/api/info` actual)

```js
// Dirección de la app de correos (se muestra en la pestaña «Correos»)
const mailUrl = () => mail ? '/correo/' : (db.prepare("SELECT value FROM app_settings WHERE key = 'mail_url'").get()?.value || process.env.MAIL_URL || '')
app.get('/api/info', route(() => ({ unread: manager.totalUnread(), persistent: persistent(), mailUrl: mailUrl() })))
app.put('/api/settings/mail-url', route(req => {
	let u = String(req.body.url || '').trim()
	if (u && !/^https?:\/\//i.test(u)) u = 'https://' + u
	if (u) { try { u = new URL(u).origin } catch { throw new Error('Esa dirección no es válida') } }
	db.prepare("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('mail_url', ?)").run(u)
	return { mailUrl: u }
}))
```

### server/src/index.js · WebSocket de correos (primera línea dentro de `onUpgrade`, después de `const url = …`)

```js
if (mail && url.pathname === '/correo/ws') return mail.mailUpgrade(req, socket, head)
```

### server/src/index.js · arrancar correos (en `server.listen`, antes de `await manager.startAll()`)

```js
mail?.startMail().catch(e => note(null, 'mail-error', e.message))
```

### server/src/index.js · detener correos (en `shutdown`, después del `for`)

```js
await mail?.stopMail().catch(() => {})
```

### server/public/app.js · ícono (dentro de `const IC = {`)

```js
mail: svg('<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7.5 8 6 8-6"/>'),
```

### server/public/app.js · ruta (en `render()`, junto a las demás pestañas)

```js
else if (r.name === 'mail') { if (fresh) renderMail() }
```

### server/public/app.js · pantalla Correos (antes de `function tabs(active)`)

```js
// ---------- Correos: la app de correos dentro de esta misma app ----------
async function renderMail() {
	const view = $('#view')
	view.innerHTML = '<div class="empty">Cargando…</div>'
	if (S.mailUrl === undefined) { try { S.mailUrl = (await api('GET', '/info')).mailUrl || '' } catch { S.mailUrl = '' } }
	if (route().name !== 'mail') return
	if (S.mailUrl) {
		view.innerHTML = `<iframe class="mail-frame" src="${esc(S.mailUrl)}" title="Correos" allow="clipboard-write"></iframe>`
		view.classList.add('has-frame')
		return
	}
	view.innerHTML = `
		${largeBar('Correos')}
		<div class="settings" style="min-height:100%">
			<p class="hint" style="padding-top:0">Aquí se abre tu app de correos (bandeja, cuentas y envíos con plantilla) sin salir de esta app. Pega una sola vez la liga de tu app de correos.</p>
			<div class="group">
				<div class="item"><input type="text" id="mail-url" placeholder="https://mail-….up.railway.app" autocapitalize="off" autocomplete="off" inputmode="url"></div>
				<button class="btn" data-act="mail-save">Guardar</button>
			</div>
			<p class="hint">La primera vez te pedirá la contraseña de la app de correos (es aparte de la de WhatsApp).</p>
		</div>`
}
```

### server/public/app.js · pestaña (en `tabs()`, en la lista, después de Envíos)

```js
['mail', IC.mail, 'Correos', '#/mail'],
```

### server/public/app.js · guardar dirección (en el `switch` de acciones)

```js
		case 'mail-save': {
			try { S.mailUrl = (await api('PUT', '/settings/mail-url', { url: ($('#mail-url') || $('#st-mail')).value })).mailUrl; toast('Guardado'); if (route().name === 'mail') renderMail() } catch (err) { toast(err.message) }
			return
		}
```

### server/public/styles.css

```css
/* Pestaña Correos: la app de correos ocupa toda la vista */
.view.has-frame { overflow: hidden; padding-top: var(--safe-top); background: var(--bg); }
.mail-frame { width: 100%; height: 100%; border: 0; display: block; }
@media (min-width: 900px) { #app > .view.has-frame { max-width: none; } }
:has(> .tabs) > .view.has-frame { padding-bottom: calc(80px + var(--safe-bottom)); }
```
