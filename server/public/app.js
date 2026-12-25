'use strict'

// ---------- Utilidades ----------
const $ = (sel, el = document) => el.querySelector(sel)
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const store = {
	get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } },
	set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} }
}
const sleep = ms => new Promise(r => setTimeout(r, ms))
// Cuando el navegador tenga un respiro (Safari no trae requestIdleCallback)
const idle = (fn, ms = 1200) => window.requestIdleCallback ? requestIdleCallback(fn, { timeout: ms }) : setTimeout(fn, 200)

// Fechas: cada formateador se crea una sola vez y se reutiliza (crear uno por renglón era lo más tardado de la lista)
const FMTS = new Map()
function fmtDate(d, loc, opts) {
	const k = loc + JSON.stringify(opts)
	let f = FMTS.get(k)
	if (!f) FMTS.set(k, f = new Intl.DateTimeFormat(loc, opts))
	return f.format(d)
}
const hhmm = d => fmtDate(d, 'es', { hour: '2-digit', minute: '2-digit' })
const dayStart = d => new Date(d).setHours(0, 0, 0, 0)

// Pone el HTML nuevo tocando solo lo que cambió: no parpadea, no se pierde un toque a medias ni se recargan las fotos
function patch(el, html) {
	if (!el || el._html === html) return
	el._html = html
	const t = document.createElement('template')
	t.innerHTML = html
	patchKids(el, t.content)
}
const sameNode = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName && (a.nodeType !== 1 || (a.id === b.id && a.getAttribute('data-key') === b.getAttribute('data-key')))
const nodeKey = n => n.nodeType === 1 ? n.getAttribute('data-key') || (n.id ? '#' + n.id : '') : ''
function patchKids(el, nu) {
	// Lo que trae llave se reconoce aunque haya cambiado de lugar: se mueve y conserva su foto, en vez de crearse otra vez
	let had = null
	for (let n = el.firstChild; n; n = n.nextSibling) { const k = nodeKey(n); if (k) (had ||= new Map()).set(k, n) }
	const want = new Set()
	if (had) for (let n = nu.firstChild; n; n = n.nextSibling) { const k = nodeKey(n); if (k) want.add(k) }
	let a = el.firstChild
	const next = n => { while (n && had && nodeKey(n) && !want.has(nodeKey(n))) { const x = n.nextSibling; n.remove(); n = x } return n }
	for (let b = nu.firstChild; b;) {
		const nb = b.nextSibling, k = nodeKey(b)
		a = next(a)
		if (k) {
			const old = had?.get(k)
			if (old && old.nodeName === b.nodeName) {
				had.delete(k)
				if (old === a) a = a.nextSibling
				else el.insertBefore(old, a)
				patchNode(old, b)
			} else el.insertBefore(b, a)
		} else {
			let u = a
			while (u && nodeKey(u)) u = u.nextSibling
			if (!u) el.insertBefore(b, a)
			else {
				if (u === a) a = a.nextSibling
				else el.insertBefore(u, a)
				if (sameNode(u, b)) patchNode(u, b)
				else el.replaceChild(b, u)
			}
		}
		b = nb
	}
	while (a) { const n = a.nextSibling; a.remove(); a = n }
}
// Al ponerse al día, lo que cambia de lugar se desliza a su nuevo sitio (no brinca) y lo nuevo aparece suave
function patchFlow(el, html) {
	if (!el || el._html === html) return
	if (!el._html || S.nav || S.still || reduceMotion() || !el.animate || !el.offsetParent || document.visibilityState !== 'visible') return patch(el, html)
	const list = () => el.querySelectorAll('[data-key]'), was = new Map()
	for (const n of list()) was.set(n, n.getBoundingClientRect().top)
	patch(el, html)
	const all = [...list()].map(n => ({ n, r: n.getBoundingClientRect() })), by = new Map(), run = []
	for (const { n, r } of all) {
		const up = by.get(n.parentElement.closest('[data-key]')) || 0
		if (!was.has(n)) { by.set(n, up); if (!up && r.top < innerHeight && r.bottom > 0) run.push([n, 0]); continue }
		const d = was.get(n) - r.top
		by.set(n, d)
		if (Math.abs(d - up) > 1 && Math.min(r.top, was.get(n)) < innerHeight && Math.max(r.top, was.get(n)) + r.height > 0) run.push([n, d - up])
	}
	if (run.length > 60) return
	for (const [n, d] of run) n.animate(d ? [{ transform: `translate3d(0, ${d}px, 0)` }, { transform: 'none' }] : [{ opacity: 0 }, { opacity: 1 }], { duration: 340, easing: NAV.ease })
}
function patchNode(a, b) {
	if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return }
	if (a.isEqualNode(b)) return
	for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value)
	for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && !(name === 'open' && a.nodeName === 'DETAILS')) a.removeAttribute(name)
	if (a.nodeName === 'INPUT' && (a.type === 'checkbox' || a.type === 'radio')) a.checked = b.checked
	patchKids(a, b)
}

const COLORS = ['#25D366', '#007AFF', '#FF9500', '#AF52DE', '#FF2D55', '#00B8D9', '#E6B800', '#8E8E93']
const ICONS = { image: '📷 Foto', video: '🎥 Video', audio: '🎤 Audio', document: '📄 Documento', sticker: '🏷️ Sticker' }
const isStandalone = () => window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent)
// En iPhone los interruptores son los del sistema: se arrastran con el dedo, se ven como los de Ajustes y vibran al tocarlos
const REAL_SWITCH = IOS && 'switch' in HTMLInputElement.prototype
if (REAL_SWITCH) document.documentElement.classList.add('real-sw')
// Toquecito al mantener presionado o llegar al tope de un gesto. El iPhone no deja vibrar a las apps web, pero sus
// interruptores sí vibran: se usa uno que no se ve (donde ya no funcione, simplemente no se siente nada)
function tick(ms = 10) {
	if (navigator.vibrate) return navigator.vibrate(ms)
	if (!REAL_SWITCH) return
	const l = document.createElement('label')
	l.innerHTML = '<input type="checkbox" switch>'
	l.style.display = 'none'
	l.onclick = e => e.stopPropagation()
	document.head.appendChild(l)
	l.click()
	l.remove()
}
// Acercar con dos dedos agrandaría toda la app; las fotos tienen su propio acercamiento
document.addEventListener('gesturestart', e => e.preventDefault())
// App de Android (el servidor corre en el mismo teléfono): notificaciones, batería y descargas nativas
const AND = window.MultiWAAndroid || null
let netPollTimer = null
// Espera a que el túnel entregue el enlace (o falle tras probar sus dos vías) y refresca Ajustes.
function pollNetLink() {
	if (!AND || !AND.netEnabled) return
	clearInterval(netPollTimer)
	let tries = 0
	netPollTimer = setInterval(() => {
		if (route().name !== 'settings' || !AND.netEnabled() || ++tries > 60) { clearInterval(netPollTimer); return }
		if ((AND.netUrl && AND.netUrl()) || (AND.netError && AND.netError())) { clearInterval(netPollTimer); renderSettings() }
	}, 1500)
}
if (AND) document.addEventListener('click', e => {
	const a = e.target.closest?.('a[download]')
	if (!a) return
	e.preventDefault()
	e.stopPropagation()
	AND.download(new URL(a.getAttribute('href'), location.href).href, a.getAttribute('download') || '')
}, true)

// ---------- Lo último que se supo ----------
// Cada pantalla se abre con lo último que llegó (también después de cerrar la app) y se pone al día en su lugar:
// así no hay «cargando» ni cosas que aparecen tarde y empujan lo demás
const LAST = store.get('last', {})
LAST.set ||= {}
LAST.profiles ||= {}
let lastT = 0
const saveLast = () => { clearTimeout(lastT); lastT = setTimeout(() => idle(() => { if (S.token) store.set('last', LAST) }), 1500) }
// «today»: solo sirve si es de hoy (los conteos del día empiezan de cero)
const known = (path, today) => { const x = LAST[path]; return x && (!today || dayStart(x.at) === dayStart(Date.now())) ? x.v : undefined }
function learn(path, v) { LAST[path] = { at: Date.now(), v }; saveLast(); return v }
const fetchLast = async path => learn(path, await api('GET', path))
// Lo que falte por saber se pide con calma al abrir la app, para que hasta la primera vez cada pantalla abra completa
const FIRST = ['/campaigns', '/stats?days=7', '/promises', '/settings/storage', '/devices', '/client-data', '/settings/alerts', '/settings/smart', '/sheet', '/warmup', '/proxies', '/today']
async function learnRest() {
	for (const path of FIRST) {
		if (LAST[path]?.at > Date.now() - 6 * 3600e3) continue
		if (document.visibilityState !== 'visible' || navigator.connection?.saveData || !S.token) return
		await afterNav(() => {})
		await fetchLast(path).catch(() => {})
	}
	S.campOk ||= Boolean(known('/campaigns'))
	if (!S.campaigns.length) S.campaigns = known('/campaigns') || []
	if (!S.filter.archived && !S.lists?.arch) await api('GET', `/conversations?limit=${CONV_PAGE}&archived=1`).then(list => { if (!S.filter.archived) (S.lists ||= {}).arch ||= list }).catch(() => {})
	saveLists()
}
const WAIT = '<div class="wait" role="status" aria-label="Cargando"><i class="spin"></i></div>'

// ---------- Conversaciones guardadas en este dispositivo ----------
// Lo último de tus chats recientes se queda aquí: abren al instante aunque acabes de abrir la app o no haya señal.
// Se borra al cerrar la sesión.
const BOX = { max: 150, db: null, dirty: new Set(), timer: 0 }
function boxDb() {
	return BOX.db ||= new Promise(done => {
		try {
			const r = indexedDB.open('chats', 1)
			r.onupgradeneeded = () => r.result.createObjectStore('msgs').createIndex('at', 'at')
			r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); r.result.onclose = () => { BOX.db = null }; done(r.result) }
			r.onerror = r.onblocked = () => done(null)
		} catch { done(null) }
	})
}
async function boxDo(mode, fn) {
	const db = await boxDb()
	return db && new Promise(done => {
		try {
			const tx = db.transaction('msgs', mode)
			tx.oncomplete = () => done(true)
			tx.onerror = tx.onabort = () => done(false)
			fn(tx.objectStore('msgs'))
		} catch { BOX.db = null; done(false) }
	})
}
function boxSave(key) {
	if (!S.msgsAt[key]) return
	BOX.dirty.add(key)
	BOX.timer ||= setTimeout(() => idle(boxFlush), 2000)
}
function boxFlush() {
	clearTimeout(BOX.timer)
	BOX.timer = 0
	const keys = [...BOX.dirty]
	BOX.dirty.clear()
	if (!keys.length || !S.token) return
	return boxDo('readwrite', st => {
		for (const k of keys) {
			const all = (S.msgs[k] || []).filter(m => !m.pending), list = all.slice(-50)
			if (list.length) st.put({ at: Date.now(), list, more: Boolean(S.more[k]) || all.length > list.length }, k)
		}
		// Se quedan solo los más recientes
		const n = st.count()
		n.onsuccess = () => {
			let extra = n.result - BOX.max
			if (extra > 0) st.index('at').openKeyCursor().onsuccess = e => { const c = e.target.result; if (c && extra-- > 0) { st.delete(c.primaryKey); c.continue() } }
		}
	})
}
// Trae del dispositivo los que falten en la memoria; dice si de ese chat ya hay algo que enseñar
async function boxLoad(...keys) {
	const need = keys.filter(k => !S.msgs[k])
	if (need.length) await boxDo('readonly', st => {
		for (const k of need) st.get(k).onsuccess = e => {
			const it = e.target.result
			if (it?.list?.length && !S.msgs[k]) { S.msgs[k] = it.list; S.more[k] = it.more; S.msgsAt[k] = 0 }
		}
	})
	return Boolean(S.msgs[keys[0]])
}
const boxDrop = keys => boxDo('readwrite', st => st.delete(keys))
const boxDropAccount = id => { for (const k of Object.keys(S.msgs)) if (accOf(k) === id && k !== S.active) { delete S.msgs[k]; delete S.msgsAt[k] } return boxDrop(IDBKeyRange.bound(`${id}:`, `${id}:\uffff`)) }
function boxClear() {
	BOX.dirty.clear()
	const was = BOX.db
	BOX.db = null
	Promise.resolve(was).then(db => { db?.close(); try { indexedDB.deleteDatabase('chats') } catch {} })
}

const S = {
	token: store.get('token', null),
	accounts: [],
	convs: [],
	labels: [],
	msgs: {},
	msgsAt: {},
	more: {},
	scrolls: {},
	campaigns: known('/campaigns') || [],
	campOk: Boolean(known('/campaigns')),
	setVals: LAST.set,
	profiles: LAST.profiles,
	templates: {},
	filter: { account: null, label: null, unread: false, waiting: false, reminders: false, archived: false, q: '' },
	replies: [],
	statsDays: 7,
	restDays: [0],
	wsOk: false,
	ws: null,
	active: null,
	recorder: null,
	ai: { review: true }
}

// ---------- Desplegables ----------
// Las listas largas se enseñan en un solo renglón con lo último; al tocarlo se despliega el resto. Se acuerda de cuáles dejaste abiertos
const foldState = store.get('folds', {})
const foldOpen = (key, def) => foldState[key] ?? Boolean(def)
function fold(key, title, sub, rows, { n = '', icon = '', cls = '', open = false, right = '' } = {}) {
	const on = foldOpen(key, open)
	return `<div class="fold ${cls} ${on ? 'open' : ''}" data-key="f-${key}"><button type="button" class="item fold-head" data-act="fold" data-val="${key}" aria-expanded="${on}">${icon}<span class="grow">${title}${sub ? `<small>${sub}</small>` : ''}</span>${right}${n !== '' ? `<span class="set-val">${n}</span>` : ''}${IC.chevron}</button><div class="fold-body"><div class="rows">${rows}</div></div></div>`
}
function toggleFold(btn, key) {
	const box = btn.closest('.fold'); if (!box) return
	const on = box.classList.toggle('open')
	btn.setAttribute('aria-expanded', on)
	foldState[key] = on
	store.set('folds', foldState)
}
// «ahora», «5 min», «3 h», «2 d»
const agoShort = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'ahora' : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d` }
const logRow = (icon, text, time) => `<div class="log"><i>${icon}</i><span>${text}</span><time>${time}</time></div>`

function toast(text, ms = 3500, action) {
	const t = $('#toast')
	t.textContent = text
	if (action) {
		const b = document.createElement('button')
		b.textContent = action.text
		b.onclick = () => { t.hidden = true; action.run() }
		t.appendChild(b)
	}
	t.classList.toggle('with-act', Boolean(action))
	t.hidden = false
	// Se vuelve a animar aunque ya hubiera otro aviso a la vista
	t.style.animation = 'none'
	void t.offsetWidth
	t.style.animation = ''
	clearTimeout(toast.timer)
	toast.timer = setTimeout(() => { t.hidden = true }, ms)
}
async function api(method, path, body, isForm) {
	const opts = { method, headers: { Authorization: 'Bearer ' + S.token } }
	if (body && !isForm) {
		opts.headers['Content-Type'] = 'application/json'
		opts.body = JSON.stringify(body)
	} else if (body) {
		opts.body = body
	}
	const res = await fetch('/api' + path, opts)
	const data = await res.json().catch(() => ({}))
	if (res.status === 401) { logout(); throw new Error('Sesión expirada') }
	if (!res.ok) throw new Error(data.error || 'Error ' + res.status)
	return data
}

const enc = encodeURIComponent
// Lo que acabas de mandar se muestra desde este dispositivo (sin volver a bajarlo)
const LOCAL = new Map()
// `small`: copia ligera para el chat (o la portada, si es video); la completa se pide al abrirla
const mediaURL = (m, small) => (m.type !== 'document' && LOCAL.get(m.id)) || `/api/media/${m.accountId}/${enc(m.id)}?token=${enc(S.token)}${m.type === 'audio' ? '&format=m4a' : small ? '&s=1' : ''}`
const account = id => S.accounts.find(a => a.id === id)
const label = id => S.labels.find(l => l.id === id)
const conv = key => S.convs.find(c => c.key === key)
const keyOf = m => m.accountId + ':' + m.jid
const accOf = key => Number(String(key).split(':')[0])
const jidOf = key => String(key).slice(String(key).indexOf(':') + 1)
// Número con espacios, como lo muestra WhatsApp: +52 1 664 204 7600
function fmtPhone(p) {
	const d = String(p || '').replace(/\D/g, '')
	if (!d) return ''
	if (/^521\d{10}$/.test(d)) return `+52 1 ${d.slice(3, 6)} ${d.slice(6, 9)} ${d.slice(9)}`
	if (/^52\d{10}$/.test(d)) return `+52 ${d.slice(2, 5)} ${d.slice(5, 8)} ${d.slice(8)}`
	if (/^1\d{10}$/.test(d)) return `+1 ${d.slice(1, 4)} ${d.slice(4, 7)} ${d.slice(7)}`
	return '+' + d
}
// Mostrar el número en lugar del nombre (los grupos sí conservan su nombre)
// WhatsApp a veces oculta el número (LID): se muestra el nombre o «Número oculto»
const convName = c => c?.isGroup ? (c?.name || 'Grupo') : c?.savedName ? c.savedName : c?.lid ? (c?.name || 'Número oculto por WhatsApp') : (c?.phone ? fmtPhone(c.phone) : (c?.name || c?.jid || ''))
// Spintax: {a|b|c} → una opción al azar (para la vista previa; el servidor hace lo mismo al enviar)
const spin = text => {
	let s = String(text || '')
	for (let i = 0; i < 6 && /\{[^{}]*\|[^{}]*\}/.test(s); i++) s = s.replace(/\{([^{}]*\|[^{}]*)\}/g, (m, o) => { const a = o.split('|'); return a[Math.floor(Math.random() * a.length)] })
	return s
}
// La primera variante de cada {una|otra}, para enseñar el texto sin que cambie
const firstSpin = text => {
	let s = String(text || '')
	for (let i = 0; i < 6 && /\{[^{}]*\|[^{}]*\}/.test(s); i++) s = s.replace(/\{([^{}|]*)\|[^{}]*\}/g, '$1')
	return s
}
const avatarURL = c => `/api/avatar/${enc(c.key)}?token=${enc(S.token)}`
// Silueta gris como la de WhatsApp cuando no hay foto
// Foto por defecto como WhatsApp: silueta chica en medio, sobre un tono que depende del número
const PH_PERSON = '<svg class="ph" viewBox="0 0 56 56" aria-hidden="true"><g fill="currentColor"><circle cx="28" cy="22.8" r="4.2"/><path d="M19.3 35.4C19.3 31.9 23.2 29.2 28 29.2S36.7 31.9 36.7 35.4C36.7 36.4 35.9 37.2 34.9 37.2H21.1C20.1 37.2 19.3 36.4 19.3 35.4Z"/></g></svg>'
const PH_GROUP = '<svg class="ph" viewBox="0 0 56 56" aria-hidden="true"><g fill="currentColor"><g opacity=".6"><circle cx="22.4" cy="23.6" r="3.6"/><path d="M15.2 34.6c0-3 3.2-5.3 7.2-5.3 1.5 0 2.9.3 4 .8-1.9 1.4-3 3.2-3 5.3v1.8h-6.7c-.8 0-1.5-.7-1.5-1.5Z"/></g><circle cx="31.6" cy="23.4" r="4.1"/><path d="M23.4 35.4c0-3.4 3.6-6 8.2-6s8.2 2.6 8.2 6c0 .9-.8 1.7-1.7 1.7H25.1c-.9 0-1.7-.8-1.7-1.7Z"/></g></svg>'
const tint = k => { let h = 0; for (const ch of String(k || '').replace(/^\d+:/, '').split('@')[0]) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return 'av' + (h % 7) }
function avatarHtml(c, fresh) {
	const img = c.isGroup || !(c.hasAvatar || fresh) ? '' : `<img src="${avatarURL(c)}${fresh ? '&fresh=1' : ''}" alt="" loading="lazy" onerror="this.remove()">`
	return `<div class="avatar ${tint(c.key)}">${c.isGroup ? PH_GROUP : PH_PERSON}${img}</div>`
}
// La primera vez que llega una foto de perfil aparece suave encima de la silueta
document.addEventListener('load', e => {
	const i = e.target
	if (i.tagName !== 'IMG' || !i.parentElement?.matches('.avatar, .pic, .acc-av')) return
	const src = i.getAttribute('src')
	if (SEEN.has(src)) return
	SEEN.add(src)
	if (performance.now() > 2500 && !reduceMotion()) i.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' })
}, true)
// Chats sin leer (como el globo de WhatsApp), no mensajes sueltos
const totalUnread = () => S.convs.reduce((n, c) => n + (c.unread ? 1 : 0), 0)
const shortCount = n => n > 999 ? '999+' : String(n)

function statusText(a) {
	return { connected: 'Conectado', connecting: 'Conectando…', reconnecting: 'Reconectando…', qr: 'Esperando vinculación', logged_out: 'Sin vincular', blocked: 'Bloqueado por WhatsApp', error: 'Error de conexión' }[a.status] || 'Desconectado'
}
function statusColor(a) {
	return a.status === 'connected' ? 'var(--accent)' : ['qr', 'connecting', 'reconnecting'].includes(a.status) ? '#f5a623' : 'var(--danger)'
}

function initials(name) {
	const letters = String(name).split(/\s+/).slice(0, 2).map(w => [...w].find(ch => /\p{L}/u.test(ch))).filter(Boolean)
	return letters.length ? letters.join('').toUpperCase() : '#'
}
function avatarColor(s) {
	let h = 0
	for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0
	return `hsl(${h % 360} 35% 55%)`
}

function timeLabel(ts) {
	const today = dayStart(Date.now()), day = 864e5
	if (ts >= today) return hhmm(ts)
	if (ts >= today - day) return 'Ayer'
	if (ts >= today - 6 * day) return fmtDate(ts, 'es', { weekday: 'long' })
	return fmtDate(ts, 'es', { day: '2-digit', month: '2-digit', year: '2-digit' })
}

// Enlaces y el formato de WhatsApp: *negritas*, _cursivas_, ~tachado~ y ```letra fija```
function linkify(text) {
	const keep = []
	const hold = h => `\u0001${keep.push(h) - 1}\u0001`
	let t = esc(text)
		.replace(/```([^`]+)```/g, (m, x) => hold(`<code>${x}</code>`))
		.replace(/(https?:\/\/[^\s<]+)/g, u => hold(`<a href="${u}" target="_blank" rel="noopener">${u}</a>`))
	for (const [ch, tag] of [['\\*', 'b'], ['_', 'i'], ['~', 's']]) t = t.replace(new RegExp(`(^|[\\s(¡¿"'.,:;_*~-])${ch}(?=\\S)([^\\n]*?\\S)${ch}(?=$|[\\s).,:;!?"'_*~-])`, 'g'), `$1<${tag}>$2</${tag}>`)
	return t.replace(/\u0001(\d+)\u0001/g, (m, i) => keep[i])
}

// ---------- Revisor de mensaje ----------
const RISKY_WORDS = ['urgente', 'último aviso', 'ultimo aviso', 'última oportunidad', 'ultima oportunidad', 'demanda', 'embargo', 'buró', 'buro de credito', 'jurídico', 'juridico', 'abogado', 'legal', 'cárcel', 'carcel', 'policía', 'policia', 'penal', 'denuncia', 'inmediato', 'inmediatamente', 'hoy mismo', 'sanción', 'sancion', 'consecuencias', 'visita domiciliaria', 'requerimiento', 'gratis', 'gana', 'promoción', 'oferta']

function reviewMessage(text) {
	const t = String(text || '')
	const low = t.toLowerCase()
	const issues = []
	if (!t.trim()) return { level: 'none', issues }
	if (/https?:\/\/|www\.|\.(com|mx|net|link|ly)\b/i.test(t)) issues.push(['alto', 'Tiene un link. En el primer mensaje los links hacen que WhatsApp lo marque como spam; mándalo hasta que te contesten.'])
	const words = RISKY_WORDS.filter(w => low.includes(w))
	if (words.length) issues.push(['alto', `Usa palabras que suenan a amenaza o spam: «${words.slice(0, 4).join('», «')}». La gente reporta más y CONDUSEF prohíbe intimidar. Usa un tono amable.`])
	const letters = t.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g, '')
	const caps = t.replace(/[^A-ZÁÉÍÓÚÑ]/g, '').length
	if (letters.length > 20 && caps / letters.length > 0.3) issues.push(['medio', 'Tiene muchas MAYÚSCULAS; se lee como si gritaras.'])
	if (/!{2,}|\?{2,}/.test(t)) issues.push(['medio', 'Evita «!!» o «??» seguidos.'])
	const emojis = (t.match(/\p{Extended_Pictographic}/gu) || []).length
	if (emojis > 3) issues.push(['medio', 'Tiene muchos emojis; uno o ninguno es mejor.'])
	if (t.length > 400) issues.push(['medio', `Es largo (${t.length} caracteres). Los mensajes cortos (menos de 300) se responden más y se reportan menos.`])
	if (!/\{\{1\}\}|\{nombre\}/i.test(t)) issues.push(['medio', 'No lleva el nombre de la persona ({{1}}). Un mensaje personalizado se reporta mucho menos.'])
	if (!/\?/.test(t)) issues.push(['bajo', 'Termina con una pregunta (por ejemplo «¿Te comparto opciones?») para que contesten; las respuestas cuidan tu número.'])
	const level = issues.some(i => i[0] === 'alto') ? 'alto' : issues.some(i => i[0] === 'medio') ? 'medio' : 'bajo'
	return { level, issues }
}

function reviewHTML(text) {
	const r = reviewMessage(text)
	if (r.level === 'none') return ''
	const head = { alto: ['🔴', 'Riesgo alto'], medio: ['🟡', 'Riesgo medio'], bajo: ['🟢', 'Riesgo bajo'] }[r.level]
	return `<div class="review ${r.level}"><b>${head[0]} ${head[1]} de reportes o restricción</b>${r.issues.map(([sev, msg]) => `<div>${sev === 'alto' ? '⛔' : sev === 'medio' ? '⚠️' : '💡'} ${esc(msg)}</div>`).join('')}${!r.issues.length ? '<div>✅ El mensaje se ve bien.</div>' : ''}</div>`
}

const HEALTH = { green: ['🟢', 'Sano'], yellow: ['🟡', 'Con cuidado'], red: ['🔴', 'Descansar'] }
const healthDot = a => a?.health ? `<i class="hdot ${a.health.level}" title="${HEALTH[a.health.level][1]}"></i>` : ''

// Íconos (trazo fino, estilo iOS)
const svg = (d, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
const IC = {
	pin: svg('<path d="M12 21s-6.5-5.6-6.5-11A6.5 6.5 0 0 1 18.5 10c0 5.4-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.4"/>'),
	clip: svg('<path d="m20.5 11.5-8.4 8.4a5 5 0 0 1-7.1-7.1l8.4-8.4a3.4 3.4 0 0 1 4.8 4.8l-8.4 8.4a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8"/>'),
	chats: svg('<path d="M4.5 12a7.5 7.5 0 1 1 3.1 6.1L4 19.5l1.3-3.4A7.4 7.4 0 0 1 4.5 12Z"/><path d="M8.5 11h7M8.5 14h4.5"/>'),
	sparkle: svg('<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8Z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8Z"/>'),
	send: svg('<path d="M21 3 10.5 13.5"/><path d="M21 3 14.5 21l-4-7.5L3 9.5 21 3Z"/>'),
	phone: svg('<rect x="7" y="2.5" width="10" height="19" rx="2.6"/><path d="M11 18.5h2"/>'),
	gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>'),
	compose: svg('<path d="M11 4H5.5A2.5 2.5 0 0 0 3 6.5v12A2.5 2.5 0 0 0 5.5 21h12a2.5 2.5 0 0 0 2.5-2.5V13"/><path d="M18.4 2.6a2 2 0 0 1 2.9 2.9L12 14.8l-3.8.9.9-3.8Z"/>'),
	plus: svg('<path d="M12 5v14M5 12h14"/>'),
	dots: svg('<circle cx="5.5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.6" fill="currentColor" stroke="none"/>'),
	dotsL: svg('<circle cx="4" cy="12" r="2.26" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="2.26" fill="currentColor" stroke="none"/><circle cx="20" cy="12" r="2.26" fill="currentColor" stroke="none"/>'),
	back: svg('<path d="M15 19 8 12l7-7"/>', 'back-ic'),
	more: svg('<circle cx="12" cy="12" r="9"/><circle cx="8" cy="12" r=".6" fill="currentColor"/><circle cx="12" cy="12" r=".6" fill="currentColor"/><circle cx="16" cy="12" r=".6" fill="currentColor"/>'),
	mic: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>'),
	sendFill: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3.4 20.4 21 12 3.4 3.6V10l12.6 2-12.6 2Z"/></svg>',
	trash: svg('<path d="M4 6.5h16M9 6.5V4.5h6v2M6.5 6.5l1 13h9l1-13M10 10.5v6M14 10.5v6"/>'),
	archive: svg('<rect x="3" y="4" width="18" height="4.5" rx="1.2"/><path d="M5 8.5V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8.5M10 12.5h4"/>'),
	unarchive: svg('<rect x="3" y="4" width="18" height="4.5" rx="1.2"/><path d="M5 8.5V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8.5M12 17.5v-5M9.5 15l2.5-2.5 2.5 2.5"/>'),
	note: svg('<path d="M14.5 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V7.5Z"/><path d="M14.5 3v4.5H19M8.5 12.5h7M8.5 16h5"/>'),
	clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>'),
	tag: svg('<path d="M3.5 12.5V4.5a1 1 0 0 1 1-1h8l8 8a1.4 1.4 0 0 1 0 2l-7 7a1.4 1.4 0 0 1-2 0Z"/><circle cx="8" cy="8" r="1.4"/>'),
	doc: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>'),
	template: svg('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>'),
	chevron: svg('<path d="m9 6 6 6-6 6"/>', 'chev'),
	chevUp: svg('<path d="m6 15 6-6 6 6"/>'),
	chevDown: svg('<path d="m6 9 6 6 6-6"/>'),
	checkS: svg('<path d="m5.5 12.5 4.3 4.3 8.7-9.300"/>'),
	reply: svg('<path d="M9.5 6 4 11.5 9.5 17"/><path d="M4.5 11.5h9a6.5 6.5 0 0 1 6.5 6.5v.5"/>'),
	pushpin: svg('<path d="M9 3.5h6l-.8 6.2 3.3 3.3v1.5h-11V13l3.3-3.3Z"/><path d="M12 14.5V21"/>'),
	pushpinF: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.6 3h6.8l-.8 6.4 3.6 3.6v2.2h-5.3V21l-.9 1-.9-1v-5.8H5.8V13l3.6-3.6Z" fill="currentColor"/></svg>',
	mute: svg('<path d="M6 16V11a6 6 0 0 1 9.4-4.9M18 11v5l1.5 2H8.5"/><path d="M10 20.5a2 2 0 0 0 4 0M4 4l16 16"/>'),
	unread: svg('<path d="M4.5 12a7.5 7.5 0 0 1 9-7.35M19.35 10.5A7.5 7.5 0 0 1 8 18.4L4.5 19.5l1.1-3.6A7.5 7.5 0 0 1 4.5 12"/><circle cx="18" cy="6" r="3" fill="currentColor" stroke="none"/>'),
	read: svg('<path d="M4.5 12a7.5 7.5 0 1 1 3.1 6.1L4 19.5l1.2-3.7A7.4 7.4 0 0 1 4.5 12Z"/><path d="m9 12 2.2 2.2L15.4 10"/>'),
	search: svg('<circle cx="10.8" cy="10.8" r="6.3"/><path d="m15.6 15.6 4.4 4.4"/>'),
	play: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 4.6c0-1 1.1-1.6 2-1.1l10.3 6.6c.8.5.8 1.7 0 2.2L9.5 18.9c-.9.5-2-.1-2-1.1Z" transform="translate(0 .8)" fill="currentColor"/></svg>',
	pause: '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4.5" width="4.2" height="15" rx="1.4" fill="currentColor"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.4" fill="currentColor"/></svg>',
	share: svg('<path d="M12 15V3.5M8 7l4-4 4 4"/><path d="M7 11H5.5v9h13v-9H17"/>'),
	x: svg('<path d="m6 6 12 12M18 6 6 18"/>'),
	select: svg('<circle cx="12" cy="12" r="8.5"/><path d="m8.5 12.2 2.4 2.4 4.6-4.8"/>'),
	copy: svg('<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/>'),
	pencil: svg('<path d="M16.4 3.6a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/><path d="m14.5 5.5 3 3"/>'),
	ban: svg('<circle cx="12" cy="12" r="8.5"/><path d="m6 6 12 12"/>'),
	user: svg('<circle cx="12" cy="8" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>'),
	noSignal: svg('<path d="M4.6 12.2a10.6 10.6 0 0 1 3.6-2.3M19.4 12.2a10.6 10.6 0 0 0-7.2-3M8 15.700a5.8 5.8 0 0 1 3.4-1.600M12 19.200v.1M4.500 4.500l15 15"/>'),
	call: svg('<path d="M5 4h3.5l1.5 4-2 1.5a11 11 0 0 0 6.5 6.5l1.5-2 4 1.5V19a1.5 1.5 0 0 1-1.5 1.5A15.5 15.5 0 0 1 3.5 5.5 1.5 1.5 0 0 1 5 4Z"/>'),
	bell: svg('<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>'),
	bolt: svg('<path d="M13 3 5.5 13.500h5.700L10.3 21 18.5 10.300h-6Z"/>'),
	table: svg('<rect x="3.5" y="4.5" width="17" height="15" rx="2.2"/><path d="M3.5 9.500h17M3.5 14.500h17M10 9.500v10"/>'),
	flame: svg('<path d="M12.3 3c.4 3.2 5.2 5.2 5.2 10.300A5.5 5.5 0 0 1 12 20.500a5.5 5.5 0 0 1-5.5-5.700c0-2.3 1.2-3.6 2.1-5 .5 1.4 1.2 2.1 2 2.3-.3-2.6-.2-6 1.7-9.100Z"/>'),
	moon: svg('<path d="M19.8 14.600A8.3 8.3 0 1 1 9.4 4.200a6.8 6.8 0 0 0 10.4 10.400Z"/>'),
	lock: svg('<rect x="5" y="10.5" width="14" height="10" rx="2.4"/><path d="M8 10.500V8a4 4 0 0 1 8 0v2.5"/>'),
	disk: svg('<ellipse cx="12" cy="6" rx="7.5" ry="2.9"/><path d="M4.5 6v12c0 1.6 3.4 2.9 7.5 2.900s7.5-1.3 7.5-2.900V6M4.5 12c0 1.6 3.4 2.9 7.5 2.900s7.5-1.3 7.5-2.9"/>'),
	monitor: svg('<rect x="3" y="4.5" width="18" height="12" rx="2.2"/><path d="M8.5 20.500h7M12 16.500v4"/>'),
	users: svg('<circle cx="9" cy="8.3" r="3.5"/><path d="M2.7 19.500a6.3 6.3 0 0 1 12.6 0M15.7 5.100a3.5 3.5 0 0 1 0 6.400M17.8 14a6.3 6.3 0 0 1 3.5 5.5"/>'),
	repeat: svg('<path d="M4 11V9.500A3.5 3.5 0 0 1 7.5 6H19M16 3l3 3-3 3M20 13v1.500a3.5 3.5 0 0 1-3.5 3.500H5M8 21l-3-3 3-3"/>'),
	download: svg('<path d="M12 4v11M8 11.300l4 4 4-4M5 19.500h14"/>'),
	money: svg('<path d="M12 3.500v17M16.300 7.600c-.5-1.500-2.200-2.300-4.300-2.300-2.500 0-4.200 1.200-4.200 3.100 0 4.400 8.700 2.300 8.700 6.900 0 2.100-1.900 3.400-4.500 3.400-2.400 0-4.200-1-4.600-2.800"/>'),
	calCheck: svg('<rect x="4" y="5" width="16" height="15.5" rx="2.6"/><path d="M4 9.800h16M8.5 3v4M15.5 3v4M9 14.800l2.2 2.2 4-4.2"/>'),
	globe: svg('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.500c2.5 2.6 3.6 5.5 3.6 8.500s-1.1 5.9-3.6 8.500c-2.5-2.6-3.6-5.5-3.6-8.500S9.5 6.1 12 3.500Z"/>'),
	warnT: svg('<path d="M12 4.2 3.3 19a.8.8 0 0 0 .7 1.200h16a.8.8 0 0 0 .7-1.200Z"/><path d="M12 10v4.200M12 17.200v.1"/>'),
	info: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.1"/>'),
	image: svg('<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m4 18 5-5 4 4 2.5-2.5L20 19"/>'),
	// Cabecera y barra de escribir del chat (dibujos propios, del tamaño de los de WhatsApp)
	phoneH: svg('<path d="M6.6 3.5h2.1c.5 0 .9.3 1 .8l.8 3.4c.1.4 0 .9-.4 1.2L8.4 10.4a12.5 12.5 0 0 0 5.2 5.2l1.5-1.7c.3-.4.8-.5 1.2-.4l3.4.8c.5.1.8.5.8 1v2.1c0 1.1-.9 2-2 2C10.6 19.4 4.6 13.4 4.6 5.5c0-1.1.9-2 2-2Z"/>'),
	cameraW: svg('<path d="M3 8.5A1.5 1.5 0 0 1 4.5 7h2.6l1.4-2h7l1.4 2h2.6A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5Z"/><circle cx="12" cy="12.5" r="3.6"/>'),
	micF: svg('<rect x="9" y="2.5" width="6" height="12" rx="3" fill="currentColor"/><path d="M6 11.5a6 6 0 0 0 12 0M12 17.5V21"/>'),
	camera: svg('<path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.5-2h6l1.5 2h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5Z"/><circle cx="12" cy="12.5" r="3.5"/>')
}
const TICK1 = '<svg class="tick" viewBox="0 0 16 11" aria-hidden="true"><path d="M1.5 5.8 5 9.2l6.5-7.7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
const TICK2 = '<svg class="tick" viewBox="0 0 16 11" aria-hidden="true"><path d="M1.5 5.8 5 9.2l6.5-7.7M7.6 8.4l.8.8 6.1-7.7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
// Encabezado grande estilo iOS ("Chats", "Ajustes"…)
// Título grande como en iPhone: al bajar se esconde y aparece chico y centrado en la barra
const largeBar = (title, right = '', left = '') => `<header class="bar large"><div class="bar-row">${left}<span class="grow"></span><span class="bar-title" aria-hidden="true">${title}</span>${right}</div></header><h1 class="large-title">${title}</h1>`
// Barra de navegación con regreso (‹ Cuentas) y título centrado
const navBar = (title, backHash, backText, right = '') => `<header class="bar nav"><button class="icon-btn back" data-act="nav-back" data-val="${backHash}" aria-label="Atrás">${IC.back}<span>${backText}</span></button><h1 id="nav-title">${title}</h1><span class="nav-right">${right}</span></header>`

function accountTag(id) {
	const a = account(id)
	return `<span class="tag" style="--c:${esc(a?.color || '#8E8E93')}">${esc(a?.name || '?')}</span>`
}

function updateBadge() {
	const n = totalUnread()
	if (navigator.setAppBadge) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {})
	const b = $('#tab-badge')
	if (b) { b.textContent = shortCount(n); b.hidden = !n }
	// En el chat, junto a la flecha de regreso: no leídos de los demás chats (como en iPhone)
	const bb = $('#back-badge')
	if (bb) { const others = n - (conv(S.active)?.unread ? 1 : 0); bb.textContent = shortCount(others); bb.hidden = others <= 0 }
}

// ---------- Acceso ----------
async function showLogin() {
	const { hasPassword } = await fetch('/auth/status').then(r => r.json())
	stopNav()
	coverBase(false)
	$('#app').innerHTML = `
		<form class="login" id="login">
			<img src="/icons/icon-192.png" alt="">
			<h1>MultiWA</h1>
			<p>${hasPassword ? 'Escribe tu contraseña para entrar.' : 'Bienvenido. Crea una contraseña para proteger tu bandeja (mínimo 6 caracteres).'}</p>
			<input type="password" id="pw" placeholder="Contraseña" autocomplete="${hasPassword ? 'current-password' : 'new-password'}" required minlength="6">
			${hasPassword ? '' : '<input type="password" id="pw2" placeholder="Repite la contraseña" autocomplete="new-password" required minlength="6">'}
			<button class="btn primary" type="submit">${hasPassword ? 'Entrar' : 'Crear contraseña'}</button>
		</form>`
	$('#login').onsubmit = async e => {
		e.preventDefault()
		const pw = $('#pw').value
		if (!hasPassword && pw !== $('#pw2').value) return toast('Las contraseñas no coinciden')
		const res = await fetch(hasPassword ? '/auth/login' : '/auth/setup', {
			method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw })
		})
		const data = await res.json().catch(() => ({}))
		if (!res.ok) return toast(data.error || 'Error')
		S.token = data.token
		store.set('token', S.token)
		boot()
	}
}

function logout(tell) {
	if (tell && S.token) fetch('/api/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + S.token }, keepalive: true }).catch(() => {})
	S.token = null
	store.set('token', null)
	try { localStorage.removeItem('snap'); localStorage.removeItem('last') } catch {}
	clearTimeout(lastT)
	for (const k in LAST) if (LAST[k]?.at) delete LAST[k]
	for (const k in LAST.set) delete LAST.set[k]
	for (const k in LAST.profiles) delete LAST.profiles[k]
	S.campaigns = []; S.campOk = false; S.lists = {}; S.listsAt = 0
	INFO.clear()
	boxClear()
	S.ws?.close()
	showLogin()
}

// ---------- Datos y tiempo real ----------
const CONV_PAGE = 500
const convsPath = (offset = 0) => `/conversations?limit=${CONV_PAGE}${offset ? '&offset=' + offset : ''}${S.filter.archived ? '&archived=1' : ''}`
async function loadAll() {
	const arch = Boolean(S.filter.archived)
	const [accounts, convs, labels, replies] = await Promise.all([api('GET', '/accounts'), api('GET', convsPath()), api('GET', '/labels'), api('GET', '/quick-replies')])
	S.accounts = accounts
	if (arch === Boolean(S.filter.archived)) setConvs(convs, arch)
	S.listsAt = Date.now()
	S.labels = labels
	S.replies = replies
	api('GET', '/settings/rest-days').then(d => { S.restDays = d }).catch(() => {})
	api('GET', '/settings/ai').then(d => { S.ai = d }).catch(() => {})
	updateBadge()
	saveSnap()
}
// Los más recientes llegan primero; si ya se tenían los más viejos se conservan mientras se vuelven a traer
function setConvs(list, arch) {
	const have = new Set(list.map(c => c.key)), last = list[list.length - 1]
	const older = list.length === CONV_PAGE && S.convsArch === arch ? S.convs.filter(c => !have.has(c.key) && c.lastTs <= last.lastTs) : []
	S.convs = [...list, ...older]
	S.convsArch = arch
	if (list.length === CONV_PAGE && Date.now() - (S.olderAt || 0) > 5 * 60000) idle(() => loadOlderConvs(arch, have), 3000)
}
// Los chats más viejos se traen después, sin estorbar: así filtros, contadores y búsqueda toman en cuenta todos
async function loadOlderConvs(arch, first) {
	const run = S.convsRun = {}, seen = new Set(first), since = Date.now()
	for (let offset = CONV_PAGE; offset < 20000; offset += CONV_PAGE) {
		let page
		try { page = await api('GET', convsPath(offset)) } catch { return }
		if (S.convsRun !== run || S.convsArch !== arch || Boolean(S.filter.archived) !== arch) return
		const at = new Map(S.convs.map((c, i) => [c.key, i]))
		for (const c of page) {
			seen.add(c.key)
			const i = at.get(c.key)
			if (i === undefined) S.convs.push(c)
			else if (S.convs[i].lastTs <= c.lastTs) S.convs[i] = c
		}
		const done = page.length < CONV_PAGE
		// Ya se vieron todos: fuera los que se borraron o archivaron desde otro dispositivo
		if (done) { S.convs = S.convs.filter(c => seen.has(c.key) || c.lastTs > since - 60000); if (!arch) S.olderAt = Date.now() }
		S.convs.sort(convOrder)
		updateBadge()
		renderSoon()
		if (done) return
		await sleep(400)
	}
}

// ---------- Arranque al instante ----------
// Lo último que viste se guarda en este dispositivo para que la app abra con tus chats de inmediato, mientras
// llega lo nuevo. Al cerrar la sesión se borra.
let snapAt = 0
function saveSnap() {
	if (!S.token || !S.accounts.length || S.convsArch) return
	snapAt = Date.now()
	store.set('snap', { v: 1, at: snapAt, accounts: S.accounts.map(({ qr, ...a }) => a), convs: S.convs.slice(0, 60), labels: S.labels, replies: S.replies, ai: S.ai, restDays: S.restDays })
}
function loadSnap() {
	const d = store.get('snap', null)
	if (!d || d.v !== 1 || !d.accounts?.length) return false
	Object.assign(S, { accounts: d.accounts, convs: d.convs || [], labels: d.labels || [], replies: d.replies || [], convsArch: false })
	if (d.ai) S.ai = d.ai
	if (d.restDays) S.restDays = d.restDays
	return true
}
// Las listas completas (chats y archivados): el arranque solo trae los primeros 60 y el resto se agrega en seguida,
// para que los filtros, los recordatorios y la búsqueda estén completos desde que abres
function saveLists() {
	if (!S.token || !S.listsAt) return
	const main = S.convsArch ? S.lists?.main : S.convs, arch = S.convsArch ? S.convs : S.lists?.arch
	if (main) boxDo('readwrite', st => st.put({ at: 9e15, main: main.slice(0, 4000), arch: arch?.slice(0, 1000) }, '#listas'))
}
async function loadLists() {
	let it
	await boxDo('readonly', st => { st.get('#listas').onsuccess = e => { it = e.target.result } })
	if (!it || !S.token || S.listsAt) return
	if (it.arch) (S.lists ||= {}).arch ||= it.arch
	if (S.convsArch || S.filter.archived) return
	const have = new Set(S.convs.map(c => c.key))
	S.convs = [...S.convs, ...it.main.filter(c => !have.has(c.key))].sort(convOrder)
	renderSoon()
}
document.addEventListener('visibilitychange', () => {
	if (document.visibilityState !== 'hidden') { S.wokeAt = Date.now(); return }
	if (Date.now() - snapAt > 2000) saveSnap()
	boxFlush()
	saveLists()
	if (S.token) store.set('last', LAST)
})

function connectWS() {
	if (S.ws && S.ws.readyState <= 1) return
	const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?token=${enc(S.token)}`)
	S.ws = ws
	ws.onopen = () => { S.wsOk = true; S.wsSeen = Date.now(); refreshStatusDot(); if (S.wsWas) checkUpdate(); S.wsWas = true }
	ws.onclose = () => {
		S.wsOk = false
		refreshStatusDot()
		if (S.ws === ws && S.token) setTimeout(() => { if (S.ws === ws) resync() }, 3000)
	}
	ws.onmessage = e => {
		S.wsSeen = Date.now()
		if (e.data === '{"type":"pong"}') return
		try { handleEvent(JSON.parse(e.data)) } catch (err) { console.error(err) }
	}
}

async function resync() {
	// Primero la conexión en vivo, para no perder nada de lo que llegue mientras se carga la lista
	connectWS()
	try {
		await loadAll()
		if (S.active) await loadMessages(S.active)
		render()
	} catch {}
	connectWS()
}

// La conexión en vivo puede quedarse «abierta» pero muerta (el iPhone la duerme en segundo plano o cambió la red)
// y entonces la lista ya no se actualiza: se pregunta seguido si sigue viva y, si no contesta, se reconecta y se pone al día
function checkWS(timeout = 6000) {
	const ws = S.ws
	if (!S.token) return
	if (!ws || ws.readyState > 1) return resync()
	if (ws.readyState !== 1) return
	const asked = Date.now()
	try { ws.send('ping') } catch { return reconnectWS() }
	setTimeout(() => { if (S.ws === ws && (S.wsSeen || 0) < asked) reconnectWS() }, timeout)
}
function reconnectWS() {
	const old = S.ws
	S.ws = null
	try { old?.close() } catch {}
	resync()
}
setInterval(() => { if (document.visibilityState === 'visible') checkWS() }, 15000)

function refreshStatusDot() {
	const d = $('#ws-dot')
	if (d) d.classList.toggle('on', S.wsOk)
}

const convOrder = (a, b) => Boolean(b.pinned) - Boolean(a.pinned) || b.lastTs - a.lastTs
function upsertConv(c) {
	if (!c) return
	const here = Boolean(c.archived) === Boolean(S.filter.archived), other = S.lists?.[S.filter.archived ? 'main' : 'arch']
	S.convs = S.convs.filter(x => x.key !== c.key)
	const put = list => { const i = list.findIndex(x => convOrder(x, c) > 0); list.splice(i < 0 ? list.length : i, 0, c) }
	if (other) { const i = other.findIndex(x => x.key === c.key); if (i >= 0) other.splice(i, 1); if (!here) put(other) }
	// En la vista actual solo caben las que corresponden (archivadas vs normales)
	if (here) put(S.convs)
}

// Carga la lista según si estamos viendo archivadas o normales
async function loadConvList() {
	const arch = Boolean(S.filter.archived)
	if (Boolean(S.convsArch) !== arch) {
		// Se enseña de inmediato lo último que se supo de esa lista y se pone al día en cuanto llega
		const lists = S.lists ||= {}
		lists[S.convsArch ? 'arch' : 'main'] = S.convs
		S.convs = lists[arch ? 'arch' : 'main'] || []
		S.convsWait = !lists[arch ? 'arch' : 'main']
		S.convsArch = arch
		renderInbox(false)
	}
	try {
		const list = await api('GET', convsPath())
		if (Boolean(S.filter.archived) !== arch) return
		setConvs(list, arch)
	} catch (e) { toast(e.message) }
	S.convsWait = false
	updateBadge()
	renderInbox(false)
}

// Texto del renglón en la lista de chats (igual que el servidor)
function msgPreview(m) {
	if (m.deleted) return '🚫 Mensaje eliminado'
	if (m.type === 'location') return /En tiempo real/.test(m.text || '') ? '📍 Ubicación en tiempo real' : '📍 Ubicación'
	if (m.text) return m.text
	return ICONS[m.type] || m.fileName || ''
}

// Al mandar o llegar un mensaje el chat sube al instante en la lista, sin esperar el aviso del servidor
function bumpConv(m) {
	const c = S.convs.find(x => x.key === keyOf(m))
	if (!c || m.reaction || (m.id !== c.lastId && m.ts <= (c.lastTs || 0))) return
	Object.assign(c, { lastTs: Math.max(m.ts, c.lastTs || 0), lastText: msgPreview(m), lastFromMe: m.fromMe, lastId: m.id, lastStatus: m.fromMe ? m.status : null, reacted: false })
	if (m.fromMe) c.unread = 0
	upsertConv(c)
	renderSoon()
}

function insertMsg(m) {
	bumpConv(m)
	const list = S.msgs[keyOf(m)]
	if (!list) return true
	let i = list.findIndex(x => x.id === m.id && x.accountId === m.accountId)
	// API oficial: el identificador lo pone Meta, así que toma el lugar del que estaba saliendo
	if (i < 0 && m.fromMe && !m.pending) i = list.findIndex(x => x.pending && x.cloud && x.type === m.type && (x.text || '') === (m.text || ''))
	if (i >= 0) { if (list[i].w && !m.w) Object.assign(m, { w: list[i].w, h: list[i].h }); list[i] = m; if (!m.pending) boxSave(keyOf(m)); return false }
	if (m.reaction || (S.more[keyOf(m)] && list.length && m.ts < list[0].ts)) return true
	list.push(m)
	list.sort((a, b) => a.ts - b.ts)
	if (!m.pending) boxSave(keyOf(m))
	return true
}

// Sonido corto de mensaje nuevo (se puede apagar en Ajustes)
let audioCtx
function beep() {
	if (store.get('sound', true) === false) return
	try {
		audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)()
		if (audioCtx.state === 'suspended') audioCtx.resume()
		const t = audioCtx.currentTime
		for (const [f, at] of [[880, 0], [1175, 0.09]]) {
			const o = audioCtx.createOscillator(), g = audioCtx.createGain()
			o.type = 'sine'; o.frequency.value = f
			g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(0.12, t + at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.22)
			o.connect(g).connect(audioCtx.destination); o.start(t + at); o.stop(t + at + 0.25)
		}
	} catch {}
}

function handleEvent({ type, data }) {
	switch (type) {
		case 'hello':
			S.accounts = data.accounts
			break
		case 'account.update': {
			const i = S.accounts.findIndex(a => a.id === data.id)
			if (i >= 0) S.accounts[i] = data
			else S.accounts.push(data)
			if (['campaigns', 'envio'].includes(route().name)) renderCampaignList()
			break
		}
		case 'account.removed':
			S.accounts = S.accounts.filter(a => a.id !== data.id)
			boxDropAccount(data.id)
			break
		case 'qr': {
			const a = account(data.accountId)
			if (a) { a.qr = data.qr; a.status = 'qr' }
			break
		}
		case 'message':
			insertMsg(data)
			// Sonido al llegar un mensaje nuevo de un cliente (con la app abierta)
			if (!data.fromMe && !data.silent && !conv(`${data.accountId}:${data.jid}`)?.archived && Date.now() - data.ts < 60000 && !String(data.jid).endsWith('@g.us')) beep()
			break
		case 'message.status':
			for (const list of Object.values(S.msgs)) {
				const m = list.find(x => x.id === data.id && x.accountId === data.accountId)
				if (m) m.status = data.status === 0 ? 0 : Math.max(m.status, data.status)
			}
			{
				const c = S.convs.find(x => x.lastId === data.id && x.accountId === data.accountId)
				if (c) { c.lastStatus = data.status === 0 ? 0 : Math.max(c.lastStatus ?? 0, data.status); renderSoon() }
			}
			break
		case 'conversation.update':
			if (data.key === S.active && data.unread > 0 && document.visibilityState === 'visible') {
				data.unread = 0
				api('POST', `/conversations/${enc(data.key)}/read`).catch(() => {})
			}
			upsertConv(data)
			updateBadge()
			break
		case 'campaign.removed':
			S.campaigns = S.campaigns.filter(c => c.id !== data.id)
			if (['campaigns', 'envio'].includes(route().name)) renderCampaignList()
			return
		case 'campaign.update': {
			if (!data) return
			const i = S.campaigns.findIndex(c => c.id === data.id)
			if (i >= 0) S.campaigns[i] = data
			else S.campaigns.unshift(data)
			if (['campaigns', 'envio'].includes(route().name)) renderCampaignList()
			return
		}
		case 'reminder':
			toast(`⏰ ${data.name}: ${data.text || 'Recordatorio'}`, 8000)
			loadTodaySoon()
			return
		case 'sheet.update':
			if (route().name === 'sheet') loadSheetSoon()
			if ($('#ci-prom')) refreshCiPromises()
			loadTodaySoon()
			return
		case 'scheduled':
			toast(data.ok ? `📤 Se envió el mensaje programado a ${data.name}` : `⚠️ ${data.name}: no se envió el mensaje programado (${data.result})`, 8000)
			loadTodaySoon()
			return
		case 'conversation.removed':
			S.convs = S.convs.filter(x => x.key !== data.key)
			if (S.active !== data.key) { delete S.msgs[data.key]; delete S.msgsAt[data.key] }
			boxDrop(data.key)
			if (S.active === data.key && route().name === 'chat') go('#/')
			else { updateBadge(); if (route().name === 'inbox') renderInboxList() }
			return
		case 'conversations.changed':
			loadConvList()
			return
	}
	renderSoon(type)
}

// Los avisos que llegan seguidos se juntan (se dibuja como mucho unas 8 veces por segundo), y nunca a media
// animación ni mientras tocas la pantalla: así no hay tirones ni se pierden toques
let renderTimer = 0, renderAt = 0, fingerAt = 0
function renderSoon() {
	if (!renderTimer) renderTimer = setTimeout(flushRender, Math.max(40, 120 - (performance.now() - renderAt)), performance.now())
}
function flushRender(since) {
	const now = performance.now()
	if ((S.nav || Date.now() - fingerAt < 2500) && now - since < 2500) { renderTimer = setTimeout(flushRender, 60, since); return }
	renderTimer = 0
	renderAt = now
	render()
}
document.addEventListener('touchstart', () => { fingerAt = Date.now() }, { capture: true, passive: true })
for (const ev of ['touchend', 'touchcancel']) document.addEventListener(ev, e => { if (!e.touches.length) setTimeout(() => { fingerAt = 0 }, 60) }, { capture: true, passive: true })

// Una sola petición a la vez por chat: si ya se pidió al tocar el renglón, se reutiliza
const msgLoads = new Map()
function loadMessages(jid, older) {
	if (older) return loadMessagePage(jid, true)
	if (!msgLoads.has(jid)) msgLoads.set(jid, loadMessagePage(jid).finally(() => msgLoads.delete(jid)))
	return msgLoads.get(jid)
}
async function loadMessagePage(jid, older) {
	if (older) return addOlder(jid, await olderPage(jid))
	const page = await api('GET', `/conversations/${enc(jid)}/messages?limit=50`)
	const cur = S.msgs[jid] || [], ids = new Set(page.map(m => m.id))
	const first = page[0]?.ts, last = page[page.length - 1]?.ts
	// Se conserva lo que ya habías cargado más arriba (si no queda hueco) y lo que llegó o está saliendo en este momento
	const up = page.length === 50 && cur.length && cur[cur.length - 1].ts >= first ? cur.filter(m => m.ts < first) : []
	const down = cur.filter(m => !ids.has(m.id) && (m.pending || m.ts > last))
	S.msgs[jid] = [...up, ...page, ...down]
	if (!up.length) S.more[jid] = page.length === 50
	S.msgsAt[jid] = Date.now()
	boxSave(jid)
	// En memoria se quedan solo los últimos chats abiertos
	const keys = Object.keys(S.msgs)
	if (keys.length > 70) for (const k of keys.sort((x, y) => (S.msgsAt[x] || 0) - (S.msgsAt[y] || 0)).slice(0, 20)) if (k !== S.active && k !== jid) { delete S.msgs[k]; delete S.msgsAt[k]; delete S.more[k] }
}
const olderPage = key => api('GET', `/conversations/${enc(key)}/messages?limit=50&before=${S.msgs[key][0].ts + 1}`)
function addOlder(key, page) {
	const cur = S.msgs[key] || [], have = new Set(cur.map(m => m.id)), nu = page.filter(m => !have.has(m.id))
	S.msgs[key] = [...nu, ...cur]
	S.more[key] = page.length === 50 && nu.length > 0
}

// Los mensajes de los chats que tienes a la vista se piden desde antes: al tocarlos abren ya con su conversación
let warmTimer = 0
function warmChats() {
	clearTimeout(warmTimer)
	warmTimer = setTimeout(async () => {
		const v = $('#view'), el = $('#convs')
		if (!el?._rows || !v.contains(el) || S.nav || S.sel || S.filter.archived || document.visibilityState !== 'visible' || navigator.connection?.saveData) return
		const h = el._rowH || 96, from = Math.max(0, Math.floor((v.scrollTop - el.offsetTop) / h)), run = S.warmRun = {}
		const n = Math.ceil(v.clientHeight / h) + 1, list = filteredConvs().slice(from, from + n * 2)
		if (list.length) await boxLoad(...list.map(c => c.key))
		for (const c of list.slice(0, n)) {
			if (S.warmRun !== run || document.visibilityState !== 'visible') return
			if (!S.msgs[c.key] || (c.lastId && Date.now() - (S.msgsAt[c.key] || 0) > 60000 && !S.msgs[c.key].some(m => m.id === c.lastId))) await loadMessages(c.key).catch(() => {})
		}
	}, 700)
}

const defaultFrom = key => accOf(key)

// ---------- Navegación ----------
function route(hash = location.hash) {
	const h = hash.replace(/^#\/?/, '')
	const [name, ...rest] = h.split('/')
	return { name: name || 'inbox', arg: rest.length ? decodeURIComponent(rest.join('/')) : null }
}
const routeKey = hash => { const r = route(hash); return r.name + ':' + r.arg }
const go = hash => { location.hash = hash }

let lastRoute = ''
const isWide = () => matchMedia('(min-width: 900px)').matches
matchMedia('(min-width: 900px)').addEventListener?.('change', () => { lastRoute = ''; if (S.token) render() })
// ---------- Teclado del iPhone ----------
// La barra de escribir y los mensajes suben y bajan junto con el teclado y con su misma curva, como en WhatsApp; la
// cabecera nunca se mueve. El iPhone avisa del teclado cuando ya salió, por eso se recuerda su alto: al tocar para
// escribir todo se acomoda desde ese instante y, si al final midió distinto, se corrige. En las demás pantallas (el
// buscador) la app ocupa solo lo que se ve arriba del teclado.
const KB = { h: 0, full: 0, focus: ta => ta?.focus(), hide() {} }
;(() => {
	const vv = window.visualViewport
	if (!vv || !IOS) return
	const root = document.documentElement
	let raf = 0, full = 0, width = 0, trust = 0, saveT = 0, tap = null
	// Solo cuando se escribe en la app; en las hojas que se abren encima iOS se acomoda solo
	const field = () => { const a = document.activeElement; return a && (a.isContentEditable || /^(TEXTAREA|INPUT)$/.test(a.tagName)) && $('#app')?.contains(a) ? a : null }
	const measure = () => {
		// Alto de la pantalla sin teclado: el más grande que se ha visto (en el iPhone el alto de la ventana también se
		// encoge con el teclado, así que no sirve para compararlo). Al girar el teléfono se vuelve a medir.
		if (window.innerWidth !== width) { width = window.innerWidth; full = 0 }
		KB.full = full = Math.max(full, window.innerHeight, vv.height)
	}
	const layout = (h, top) => {
		const chat = $('#chat-page')
		KB.h = h
		root.classList.toggle('kb', h > 0)
		root.classList.toggle('kbc', h > 0 && Boolean(chat))
		root.style.setProperty('--kbh', h + 'px')
		root.style.setProperty('--vvh', full - h + 'px')
		root.style.setProperty('--vfull', full + 'px')
		root.style.setProperty('--vvt', (h ? top : 0) + 'px')
	}
	// Pasa a otro alto deslizando desde donde se ve en este momento. `between` corre ya acomodado y antes de deslizar
	const slide = (h, top, ms, between) => {
		const page = $('#chat-page'), comp = page && $('.composer', page), box = page && $('#msgs', page)
		if (!comp?.offsetHeight) { layout(h, top); between?.(); return }
		const was = comp.getBoundingClientRect().top, had = KB.h, end = box._atEnd !== false, pos = box.scrollTop
		for (const el of [comp, box]) { el._kb?.cancel(); el._kb = null }
		layout(h, top)
		page._insets?.()
		// La caja de mensajes sube completa y lo que quedó arriba de la pantalla se compensa: se sigue viendo lo mismo
		box.scrollTop = end ? box.scrollHeight : pos + h - had
		between?.()
		const dy = was - comp.getBoundingClientRect().top
		if (Math.abs(dy) < 1 || reduceMotion() || !comp.animate) return
		for (const el of [comp, box]) el._kb = el.animate([{ transform: `translate3d(0, ${dy}px, 0)` }, { transform: 'none' }], { duration: ms, easing: 'cubic-bezier(0.38, 0.7, 0.125, 1)' })
	}
	const lastKb = () => store.get('kbh', {})[width] || 0
	const apply = () => {
		raf = 0
		measure()
		const h = Math.round(full - vv.height), open = Boolean(field()) && h > 120
		if (open) {
			trust = 0
			if (h !== KB.h || root.style.getPropertyValue('--vvt') !== vv.offsetTop + 'px') slide(h, vv.offsetTop, KB.h ? 200 : 300)
			clearTimeout(saveT)
			saveT = setTimeout(() => { if (KB.h === h && lastKb() !== h) store.set('kbh', { ...store.get('kbh', {}), [width]: h }) }, 700)
		} else if (KB.h && performance.now() > trust) slide(0, 0, 300)
		// iOS empuja toda la página hacia arriba para enseñar dónde escribes: se regresa a su lugar, la app ya se acomodó
		if ((open || KB.h) && window.scrollY) window.scrollTo(0, 0)
	}
	const later = () => { if (!raf) raf = requestAnimationFrame(apply) }
	// Enfoca ya con todo acomodado: así el iPhone ve que el cuadro quedó arriba del teclado y no empuja la página
	KB.focus = ta => {
		if (!ta || document.activeElement === ta) return
		measure()
		const h = ta.id === 'text' && !KB.h ? lastKb() : 0
		if (!h) return ta.focus()
		// Si el teclado nunca sale (uno físico, o el iPhone no quiso) en un momento regresa a su lugar
		trust = performance.now() + 1100
		slide(h, 0, 480, () => ta.focus({ preventScroll: true }))
		if (document.activeElement !== ta) { trust = 0; slide(0, 0, 200) }
		setTimeout(later, 1150)
	}
	// Lo quita y todo baja con él (al abrir una hoja o un menú)
	KB.hide = between => {
		if (!KB.h) return
		trust = 0
		field()?.blur()
		slide(0, 0, 420, between)
	}
	const sendBtn = e => { const b = e.target.closest?.('#send-btn'); return b?.dataset.mode === 'send' && KB.h ? b : null }
	document.addEventListener('touchstart', e => {
		const t = e.touches[0]
		tap = e.touches.length === 1 && ((e.target.id === 'text' && document.activeElement !== e.target) || sendBtn(e)) ? { x: t.clientX, y: t.clientY, at: e.timeStamp } : null
	}, { capture: true, passive: true })
	document.addEventListener('touchmove', e => {
		const t = e.touches[0]
		if (tap && Math.hypot(t.clientX - tap.x, t.clientY - tap.y) > 10) tap = null
		// Al bajar los mensajes con el dedo hasta el teclado, se quita (como en iPhone)
		if (KB.h && root.classList.contains('kbc') && e.target.closest?.('#msgs') && t.clientY > full - KB.h - 8) field()?.blur()
	}, { capture: true, passive: true })
	document.addEventListener('touchend', e => {
		const t = tap
		tap = null
		if (!t || !e.cancelable) return
		// Mandar no quita el teclado: puedes seguir escribiendo
		const send = sendBtn(e)
		if (send) { e.preventDefault(); send.click(); return }
		if (e.target.id !== 'text' || e.timeStamp - t.at > 350 || !lastKb()) return
		e.preventDefault()
		KB.focus(e.target)
	}, { capture: true, passive: false })
	vv.addEventListener('resize', later)
	vv.addEventListener('scroll', later)
	addEventListener('resize', later)
	addEventListener('scroll', later, { passive: true })
	// Por si el iPhone no avisa cuando termina de salir el teclado
	addEventListener('focusin', () => { later(); for (const ms of [100, 250, 450, 800]) setTimeout(later, ms) })
	// Al dejar de escribir todo baja en ese momento, junto con el teclado
	addEventListener('focusout', () => {
		setTimeout(() => { if (KB.h && !field()) { trust = 0; slide(0, 0, 420) } }, 0)
		for (const ms of [300, 700]) setTimeout(later, ms)
	})
	measure()
	layout(0, 0)
})()
function render() {
	if (!S.token) return
	const r = route()
	const key = r.name + ':' + r.arg
	const prevKey = lastRoute
	const changed = key !== lastRoute
	if (S.leaving) { if (!changed) return; S.leaving = false }
	// A un número se llega desde Cuentas o desde Envíos: «Atrás» regresa a donde estabas
	if (changed && r.name === 'account' && !prevKey.startsWith('chat:')) S.accFrom = prevKey.startsWith('envio:') ? { hash: '#/envio/' + prevKey.slice(6), text: 'Envío', page: 'envio' } : prevKey.startsWith('campaigns:') ? { hash: '#/campaigns', text: 'Envíos', page: 'campaigns' } : null
	lastRoute = key
	// De dónde vienes queda en el historial, para que «‹» regrese ahí en vez de abrirla otra vez
	if (changed && !history.state) history.replaceState({ from: prevKey }, '')
	// Al cambiar de pantalla la lista aparece ya acomodada (solo se desliza cuando la estás viendo)
	S.still = changed
	if (r.name !== 'chat' && S.active) S.active = null

	// En computadora: lista de chats a la izquierda y la conversación a la derecha
	if (isWide() && (r.name === 'chat' || r.name === 'inbox')) {
		const fresh = !$('#pane')
		if (fresh) {
			stopNav()
			const app = $('#app'), html = tabs('inbox'), bar = reuseTabs(html)
			clearBase(null, bar, 'inbox')
			$('#app > .page')?.remove()
			$('#app > .page-dim')?.remove()
			app.insertAdjacentHTML('afterbegin', '<div class="split"><div class="side screen"><main class="view" id="view"></main></div><section class="pane" id="pane"></section></div>')
			if (!bar) app.insertAdjacentHTML('beforeend', html)
			coverBase(false)
			S.baseKey = ''
		}
		let p
		if (r.name === 'chat') p = renderChat(r.arg, changed || fresh)
		else if (changed || fresh) $('#pane').innerHTML = '<div class="empty pane-empty"><div class="big">💬</div>Elige un chat para verlo aquí</div>'
		renderInbox(fresh)
		if (fresh) restoreInboxScroll()
		updateBadge()
		return p
	}
	// En celular el chat entra deslizándose desde la derecha encima de la pantalla de antes,
	// que se queda viva debajo: al regresar ya está ahí, sin volver a dibujarse y donde la dejaste
	if (r.name === 'chat') {
		if (!$('#view') || $('#pane')) {
			// Abriste un chat directo (notificación o recargaste la página): debajo queda la lista de chats
			setBase(tabs('inbox'), 'inbox:null', '#/')
			renderInbox(true)
			restoreInboxScroll()
		}
		let page = $('#chat-page')
		const entering = !page
		if (entering) page = newChatPage()
		const p = renderChat(r.arg, changed || entering)
		if (entering) {
			S.chatFromBase = Boolean(prevKey) && prevKey === S.baseKey
			pushChat(page, !prevKey || sysSwipe())
		} else if (changed) S.chatFromBase = false
		updateBadge()
		return p
	}
	const page = $('#chat-page')
	const view = $('#view')
	// Regresas del chat a la pantalla que quedó debajo: solo se pone al día
	// (o la que dejaste a la vista al deslizar desde la orilla)
	const back = Boolean(view) && !$('#pane') && S.baseKey === key
	const swap = !back && (changed || !view || Boolean($('#pane')))
	let slideIn = null, fresh = false
	if (swap) {
		const dir = !page && view && !$('#pane') ? navDir(prevKey, key) : ''
		if (dir) ({ fresh, slideIn } = swapView(dir, tabs(r.name), key))
		else fresh = setBase(tabs(r.name), key, location.hash || '#/')
	}
	// Volviste a una pantalla que seguía viva: no se dibuja otra vez, solo se pone al día
	const enter = changed && !fresh && !prevKey.startsWith('chat:')
	updateBadge()
	if (r.name === 'campaigns') renderCampaigns(fresh, enter)
	else if (r.name === 'accounts') renderAccounts(fresh, enter)
	else if (r.name === 'envio') renderCampaignPage(Number(r.arg), fresh, enter)
	else if (r.name === 'account') renderAccount(Number(r.arg), fresh)
	else if (r.name === 'settings') { if (fresh || enter) renderSettings() }
	else if (r.name === 'warmup') { if (fresh) renderWarmupPage() }
	else if (r.name === 'proxies') { if (fresh) renderProxiesPage() }
	else if (r.name === 'sheet') { if (fresh) renderSheetPage() }
	else {
		renderInbox(fresh)
		if (fresh) restoreInboxScroll()
	}
	// En la compu las pantallas no se deslizan: al regresar a la lista se queda donde ibas
	if (fresh && isWide() && navUp(navId(prevKey)) === navId(key) && S.scrolls[key]) $('#view').scrollTop = S.scrolls[key]
	slideIn?.(sysSwipe())
	if (page) popChat(page, sysSwipe())
}

// ---------- Pantallas que se deslizan como en iPhone ----------
// Misma curva y paralaje que iOS: la pantalla nueva entra desde la derecha y la de abajo
// se corre un poco a la izquierda y se oscurece. Solo se anima «transform», que va por la GPU.
const NAV = { ease: 'cubic-bezier(0.32, 0.72, 0, 1)', ms: 460, shift: 0.3 }
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches
// En Safari (sin instalar) iOS ya trae su propio gesto de «atrás», y en algunas versiones también en la app instalada:
// ahí no se encima otro ni se repite la animación que el iPhone ya hizo
let edgeTouchAt = 0, uaMoveAt = 0, uaSwipe = store.get('uaSwipe', 0) > Date.now() - 14 * 864e5
const nativeBackSwipe = () => IOS && (!isStandalone() || uaSwipe)
const sysSwipe = () => Date.now() - uaMoveAt < 700 || (nativeBackSwipe() && Date.now() - edgeTouchAt < 1500)
addEventListener('popstate', e => {
	if (!e.hasUAVisualTransition) return
	uaMoveAt = Date.now()
	if (IOS && isStandalone()) { uaSwipe = true; store.set('uaSwipe', uaMoveAt) }
	onRoute()
})
// Ya se deslizó de regreso: solo falta que la dirección cambie (si algo lo impide, se cambia a la fuerza)
function leave(back, hash) {
	S.leaving = true
	back()
	setTimeout(() => { if (S.leaving) location.replace(hash) }, 500)
}
// «‹»: si vienes de esa pantalla se regresa en el historial; si no, se cambia por ella
function navBack(hash) {
	if (history.state?.from === routeKey(hash)) history.back()
	else location.replace(hash)
}
// Pantallas de detalle y la pestaña a la que pertenecen
const NAV_PARENT = { envio: 'campaigns', account: 'accounts', proxies: 'accounts', warmup: 'settings', sheet: 'settings', 'settings/': 'settings' }
// «settings:etiquetas» es una pantalla dentro de Ajustes; «settings:null» es el índice
const navId = k => { const i = k.indexOf(':'), n = i < 0 ? k : k.slice(0, i), a = i < 0 ? '' : k.slice(i + 1); return n === 'settings' && a && a !== 'null' ? 'settings/' : n }
const navUp = id => (id === 'account' && S.accFrom?.page) || NAV_PARENT[id] || ''
function navDir(prev, next) {
	const p = navId(prev), n = navId(next)
	if (reduceMotion() || isWide() || !p) return ''
	if (navUp(n) === p) return 'push'
	if (navUp(p) === n) return 'pop'
	return ''
}
const baseEls = () => [...$('#app').children].filter(el => !el.matches('.page, .page-dim, .kept'))
const coverBase = on => $('#app')?.classList.toggle('covered', on)
function stopNav() { const n = S.nav; S.nav = null; n?.finish() }
// Corre algo cuando termina la animación de pantallas (o luego luego si no hay ninguna)
async function afterNav(fn) {
	await sleep(NAV.ms)
	for (let i = 0; S.nav && i < 40; i++) await sleep(30)
	fn()
}

// Cada pantalla es una caja con su barra de arriba y, aparte, la parte que se desliza (.view): al rebotar la lista
// la barra no se mueve, como en iPhone. Las pestañas se quedan vivas, tal cual las dejaste: al volver aparecen al instante
const isTab = key => key !== 'chat' && ['inbox', 'campaigns', 'accounts', 'settings'].includes(navId(key))
const curScreen = () => $('#view')?.parentElement || null
const liveScreen = key => [...$('#app').children].find(el => el._key === key) || null
function newScreen(key) {
	const el = document.createElement('section')
	el.className = 'screen'
	el._key = key
	el.innerHTML = '<main class="view"></main>'
	if (!isTab(key)) bindViewSwipe(el)
	return el
}
// La pantalla que se ve es la que lleva id="view" en su parte deslizable
function showScreen(el) {
	$('#view')?.removeAttribute('id')
	$('.view', el).id = 'view'
	el.classList.remove('kept')
	el.inert = false
}
function keepScreen(el) {
	el.classList.add('kept')
	el.inert = true
}
// Quita las pantallas que ya no se usan; las pestañas solo se esconden
function clearBase(keep, bar, drop) {
	for (const el of [...$('#app').children]) {
		if (el === keep || el === bar || el.matches('.page, .page-dim')) continue
		if (el._key && isTab(el._key) && navId(el._key) !== drop) { $('#view', el)?.removeAttribute('id'); keepScreen(el) }
		else el.remove()
	}
}
// La pantalla a la que lleva el «‹» de esta (si sigue viva)
const screenUnder = el => { const back = el && $(':scope > .bar.nav .back', el); return back ? liveScreen(routeKey(back.dataset.val)) : null }
// De las pantallas de detalle se conservan solo la que se ve y las que tiene debajo
function pruneScreens() {
	const keep = new Set()
	for (let el = curScreen(); el && !keep.has(el); el = screenUnder(el)) keep.add(el)
	for (const el of [...$('#app').children]) if (el._key && !isTab(el._key) && !keep.has(el)) el.remove()
}
// Dibuja una pantalla completa: la barra de arriba y la de selección van fijas, fuera de lo que se desliza
function drawPage(view, html) {
	const t = document.createElement('template'), scr = view.parentElement
	t.innerHTML = html
	for (const el of [...scr.children]) if (el !== view) el.remove()
	view.replaceChildren(t.content)
	const bar = view.firstElementChild, sel = $('#selbar', view)
	if (bar?.matches('.bar')) scr.prepend(bar)
	if (sel) scr.append(sel)
	scr.classList.toggle('grouped', Boolean($('.settings, .wu-page', view)))
}

// Pone una pantalla sin animación (cambio de pestaña) y sin tocar el chat que esté encima. Dice si hay que dibujarla
function setBase(tabsHtml, key, hash) {
	stopNav()
	const app = $('#app'), was = curScreen(), bar = reuseTabs(tabsHtml)
	if (was) S.scrolls[S.baseKey] = $('#view').scrollTop
	let scr = isTab(key) ? liveScreen(key) : null
	const fresh = !scr
	scr ||= newScreen(key)
	clearBase(scr, bar)
	if (fresh) app.insertBefore(scr, bar || $('#app > .page') || null)
	if (!bar) scr.insertAdjacentHTML('afterend', tabsHtml)
	showScreen(scr)
	// En la compu la pantalla nueva aparece con un desvanecido corto
	if (bar && isWide()) { scr.classList.remove('page-in'); void scr.offsetWidth; scr.classList.add('page-in') }
	S.baseKey = key
	S.baseHash = hash
	return fresh
}

// Anima la pantalla de arriba (top) de la posición «from» a «to»: 0 = fuera, a la derecha; 1 = en su lugar
function animateNav(top, under, dim, from, to, ms, ease, onEnd) {
	const W = top.offsetWidth || innerWidth
	const tx = x => `translate3d(${Math.round(x * 10) / 10}px,0,0)`
	const opt = { duration: ms, easing: ease, fill: 'both' }
	const anims = top.animate ? [
		top.animate([{ transform: tx((1 - from) * W) }, { transform: tx((1 - to) * W) }], opt),
		dim.animate([{ opacity: from }, { opacity: to }], opt),
		...under.map(el => el.animate([{ transform: tx(-NAV.shift * W * from) }, { transform: tx(-NAV.shift * W * to) }], opt))
	] : []
	let over = false
	const nav = {
		top,
		cancel() { if (over) return; over = true; for (const a of anims) a.cancel(); if (S.nav === nav) S.nav = null },
		finish() { if (over) return; nav.cancel(); onEnd() }
	}
	Promise.all(anims.map(a => a.finished)).then(() => nav.finish(), () => {})
	return nav
}
// Qué tanto se ve la pantalla de arriba ahorita (para seguir una animación desde donde iba)
function navProgress(top) {
	const t = getComputedStyle(top).transform
	if (!t || t === 'none') return 1
	try { return Math.min(1, Math.max(0, 1 - new DOMMatrixReadOnly(t).m41 / (top.offsetWidth || innerWidth))) } catch { return 1 }
}
function pageDim() {
	let d = $('#app > .page-dim')
	if (!d) { d = document.createElement('div'); d.className = 'page-dim'; $('#app').appendChild(d) }
	return d
}

function newChatPage() {
	stopNav()
	for (const p of document.querySelectorAll('#app > .page')) p.remove()
	const page = document.createElement('section')
	page.className = 'page chat-page'
	page.id = 'chat-page'
	$('#app').appendChild(page)
	bindEdgeSwipe(page)
	return page
}
function pushChat(page, instant) {
	stopNav()
	if (instant || reduceMotion() || !page.animate) { $('#app > .page-dim')?.remove(); coverBase(true); return }
	coverBase(false)
	S.nav = animateNav(page, baseEls(), pageDim(), 0, 1, NAV.ms, NAV.ease, () => { $('#app > .page-dim')?.remove(); coverBase(true) })
}
function popChat(page, instant) {
	let from = 1
	if (S.nav?.top === page) { from = navProgress(page); S.nav.cancel() } else stopNav()
	page.removeAttribute('id')
	page.classList.add('leaving')
	clearTapped()
	const end = () => dropPage(page)
	if (instant || reduceMotion() || !page.animate || from < 0.01) return end()
	coverBase(false)
	S.nav = animateNav(page, baseEls(), pageDim(), from, 0, Math.max(220, NAV.ms * from), NAV.ease, end)
}
function dropPage(page) {
	page.remove()
	if (!$('#app > .page')) { $('#app > .page-dim')?.remove(); coverBase(false) }
}
// «Atrás» del chat: si llegaste desde la pantalla de abajo se regresa en el historial; si no, se va directo a ella
function chatBack() {
	if (route().name !== 'chat' || isWide()) return history.length > 1 ? history.back() : go('#/')
	if (S.chatFromBase) history.back()
	else location.replace(S.baseHash || '#/')
}

// Deslizar desde la orilla izquierda para regresar, siguiendo el dedo (como en iPhone). Lo usan el chat y las
// pantallas de detalle: «can» dice si se puede, «under» lo que se ve debajo y «done» termina el regreso
function bindBackSwipe(top, { can, under, dim, begin, done, stay }) {
	let g = null
	const clear = s => {
		top.style.transform = ''
		for (const el of s.under) el.style.transform = ''
		s.dim.style.opacity = ''
	}
	top.addEventListener('touchstart', e => {
		if (g?.on) return
		g = null
		const t = e.touches[0]
		if (e.touches.length !== 1 || t.clientX > 30 || nativeBackSwipe() || isWide() || S.nav || $('#sheet') || !can()) return
		g = { x0: t.clientX, y0: t.clientY, on: false, p: 1, pts: [[t.clientX, e.timeStamp]] }
	}, { passive: true })
	top.addEventListener('touchmove', e => {
		if (!g) return
		const t = e.touches[0], dx = t.clientX - g.x0, dy = t.clientY - g.y0
		if (!g.on) {
			if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { g = null; return }
			if (Math.abs(dx) > Math.abs(dy) && e.cancelable) e.preventDefault()
			if (dx < 8) return
			if (!can()) { g = null; return }
			g.on = true
			g.x0 = t.clientX
			g.W = top.offsetWidth
			document.activeElement?.blur?.()
			begin()
			g.under = under()
			g.dim = dim()
		}
		if (e.cancelable) e.preventDefault()
		g.p = 1 - Math.min(1, Math.max(0, t.clientX - g.x0) / g.W)
		top.style.transform = `translate3d(${(1 - g.p) * g.W}px,0,0)`
		for (const el of g.under) el.style.transform = `translate3d(${-NAV.shift * g.W * g.p}px,0,0)`
		g.dim.style.opacity = g.p
		g.pts.push([t.clientX, e.timeStamp])
		if (g.pts.length > 6) g.pts.shift()
	}, { passive: false })
	const end = e => {
		const s = g; g = null
		if (!s?.on) return
		clear(s)
		// Velocidad de las últimas décimas (si el dedo se detuvo antes de soltar, cuenta como quieto)
		const last = s.pts[s.pts.length - 1], first = s.pts.find(p => last[1] - p[1] < 90) || s.pts[0]
		const v = e.timeStamp - last[1] > 80 || last[1] === first[1] ? 0 : (last[0] - first[0]) / (last[1] - first[1])
		const out = v > 0.3 || (s.p < 0.5 && v > -0.2)
		const ms = Math.round(Math.max(180, Math.min(400, (out ? s.p : 1 - s.p) * s.W / Math.max(Math.abs(v), 0.9) * 1.7)))
		const go = { p: s.p, ms, ease: 'cubic-bezier(0.2, 0.75, 0.3, 1)' }
		if (out) done(go); else stay(go)
	}
	top.addEventListener('touchend', end)
	// El iPhone se quedó con el toque (su propio gesto, una llamada…): todo vuelve a su lugar sin regresar
	top.addEventListener('touchcancel', () => {
		const s = g; g = null
		if (!s?.on) return
		clear(s)
		stay(null)
	})
}
function bindEdgeSwipe(page) {
	const settle = () => { $('#app > .page-dim')?.remove(); coverBase(true) }
	bindBackSwipe(page, {
		can: () => !page.classList.contains('leaving'),
		under: baseEls, dim: pageDim, begin: () => coverBase(false),
		done(go) {
			page.removeAttribute('id')
			page.classList.add('leaving')
			clearTapped()
			S.nav = animateNav(page, baseEls(), pageDim(), go.p, 0, go.ms, go.ease, () => dropPage(page))
			leave(chatBack, S.baseHash || '#/')
		},
		stay(go) { if (go) S.nav = animateNav(page, baseEls(), pageDim(), go.p, 1, go.ms, go.ease, settle); else settle() }
	})
}
// Regresar de una pantalla de detalle: debajo se ve la de antes, viva
function bindViewSwipe(scr) {
	let below = null
	const settle = () => { viewDim().remove(); scr.classList.remove('nav-top'); if (below) { below.classList.remove('nav-under'); keepScreen(below) } }
	bindBackSwipe(scr, {
		can: () => scr === curScreen() && !$('#chat-page') && (below = screenUnder(scr)),
		under: () => [below], dim: viewDim,
		begin() { below.classList.remove('kept'); below.classList.add('nav-under'); scr.classList.add('nav-top') },
		done(go) {
			const hash = $(':scope > .bar.nav .back', scr).dataset.val
			S.swiped = go
			swapView('pop', tabs(route(hash).name), routeKey(hash), hash).slideIn()
			leave(() => navBack(hash), hash)
		},
		stay(go) { if (go) S.nav = animateNav(scr, [below], viewDim(), go.p, 1, go.ms, go.ease, settle); else settle() }
	})
}

// Entrar o salir de una pantalla de detalle (Cuenta, Proxies, Calentamiento): la nueva entra encima y la de antes se
// queda viva debajo; al regresar ya está ahí, como la dejaste
function swapView(dir, tabsHtml, key, hash = location.hash || '#/') {
	stopNav()
	const app = $('#app'), old = curScreen(), swipe = S.swiped
	S.swiped = null
	S.scrolls[S.baseKey] = $('#view').scrollTop
	let nv = liveScreen(key)
	const fresh = !nv
	nv ||= newScreen(key)
	if (dir === 'pop') {
		// La que sale ya es solo imagen: sin ids, para que nadie lea ni escriba en ella
		for (const el of old.querySelectorAll('[id]')) el.removeAttribute('id')
		old._key = ''
		if (fresh || nv.compareDocumentPosition(old) & 2) old.before(nv)
	} else if (fresh || nv.compareDocumentPosition(old) & 4) old.after(nv)
	old.inert = true
	showScreen(nv)
	old.classList.add(dir === 'pop' ? 'nav-top' : 'nav-under')
	nv.classList.add(dir === 'pop' ? 'nav-under' : 'nav-top')
	if (!reuseTabs(tabsHtml)) {
		app.querySelector(':scope > .tabs')?.remove()
		app.insertAdjacentHTML('beforeend', tabsHtml)
	}
	S.baseKey = key
	S.baseHash = hash
	const slideIn = instant => {
		if (dir === 'pop' && fresh && S.scrolls[key]) $('.view', nv).scrollTop = S.scrolls[key]
		const dim = viewDim()
		old.style.transform = nv.style.transform = dim.style.opacity = ''
		const end = () => {
			dim.remove()
			for (const el of [old, nv]) el.classList.remove('nav-under', 'nav-top')
			if (dir === 'pop') old.remove(); else keepScreen(old)
			pruneScreens()
		}
		if (instant) return end()
		S.nav = dir === 'pop'
			? animateNav(old, [nv], dim, swipe?.p ?? 1, 0, swipe?.ms ?? NAV.ms, swipe?.ease ?? NAV.ease, end)
			: animateNav(nv, [old], dim, 0, 1, NAV.ms, NAV.ease, end)
	}
	return { fresh, slideIn }
}
function viewDim() {
	let d = $('#app > .view-dim')
	if (!d) { d = document.createElement('div'); d.className = 'view-dim'; $('#app').appendChild(d) }
	return d
}
// El renglón que abriste se queda marcado mientras entra el chat y se desvanece al regresar (como en iPhone)
function clearTapped() { for (const li of document.querySelectorAll('li.tapped')) li.classList.remove('tapped') }

function tabs(active) {
	const list = [['inbox', IC.chats, 'Chats', '#/'], S.accounts.length && ['campaigns', IC.send, 'Envíos', '#/campaigns'], ['accounts', IC.phone, 'Cuentas', '#/accounts'], ['settings', IC.gear, 'Ajustes', '#/settings']].filter(Boolean)
	const on = name => active === name || (active === 'account' && S.accFrom ? 'campaigns' : NAV_PARENT[active]) === name
	const links = list.map(([name, icon, text, href]) => `<a href="${href}" class="${on(name) ? 'active' : ''}">${icon}<span>${text}</span>${name === 'inbox' ? '<i class="badge" id="tab-badge" hidden></i>' : ''}</a>`).join('')
	// La burbuja de vidrio de la pestaña activa se desliza a la nueva (como en iOS 26)
	return `<nav class="tabs" style="--n:${list.length};--i:${list.findIndex(([name]) => on(name))}"><i class="tab-lens" aria-hidden="true"></i>${links}</nav>`
}
// Si la barra de pestañas es la misma, se conserva (y solo se mueve la burbuja) en vez de dibujarla otra vez
function reuseTabs(tabsHtml) {
	const old = $('#app > .tabs')
	if (!old) return null
	const t = document.createElement('template')
	t.innerHTML = tabsHtml
	const nu = t.content.firstElementChild
	const hrefs = el => [...el.querySelectorAll('a')].map(a => a.getAttribute('href')).join()
	if (!nu || hrefs(old) !== hrefs(nu)) return null
	const nl = nu.querySelectorAll('a')
	old.querySelectorAll('a').forEach((a, i) => { a.className = nl[i].className })
	old.style.setProperty('--i', nu.style.getPropertyValue('--i'))
	return old
}

// ---------- Bandeja ----------
// Texto para comparar: sin mayúsculas ni acentos («jose» encuentra a «José»)
const plain = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const plainOf = new WeakMap()
function convText(c) {
	const src = [convName(c), c.name, c.lastText, c.note].join('\n'), have = plainOf.get(c)
	if (have?.src === src) return have.out
	const out = plain(src)
	plainOf.set(c, { src, out })
	return out
}
function filteredConvs() {
	const f = S.filter
	const q = plain(f.q.trim())
	const digits = q.replace(/\D/g, '')
	const list = S.convs.filter(c => {
		if (f.account && c.accountId !== f.account) return false
		if (f.label && !c.labelIds.includes(f.label)) return false
		if (f.unread && !c.unread) return false
		if (f.waiting && (c.lastFromMe || c.isGroup || !c.lastTs)) return false
		if (f.reminders && !c.reminder) return false
		if (q) {
			return convText(c).includes(q) || Boolean(digits && !/[a-z]/.test(q) && (c.phone || '').includes(digits))
		}
		return true
	})
	// «Sin responder»: primero quien lleva más tiempo esperando; «Recordatorios»: el más próximo primero
	if (f.waiting) list.sort((a, b) => a.lastTs - b.lastTs)
	if (f.reminders) list.sort((a, b) => a.reminder.at - b.reminder.at)
	return list
}

function waitingLabel(ts) {
	const min = Math.round((Date.now() - ts) / 60000)
	if (min < 60) return `espera hace ${min} min`
	const h = Math.round(min / 60)
	if (h < 24) return `espera hace ${h} h`
	return `espera hace ${Math.round(h / 24)} día(s)`
}

function reminderLabel(at) {
	const d = new Date(at)
	const today = new Date()
	const sameDay = d.toDateString() === today.toDateString()
	const time = hhmm(d)
	if (sameDay) return `hoy ${time}`
	return `${fmtDate(d, 'es', { weekday: 'short', day: 'numeric', month: 'short' })} ${time}`
}

// ---------- Hoy: cómo van los pagos y los mensajes del día (arriba de «Recordatorios») ----------
// De tu hoja: quién pagó (y cuánto), quién falta y quién no pagó; y los recordatorios de ese día: enviados,
// por salir y los que no salieron (con el porqué). Ayer / Hoy / Mañana. Se actualiza solo.
const TD = { day: null, sel: 'pending', cache: {}, loading: false, again: false, error: null }
const ymdAdd = (ymd, n) => new Date(Date.parse(ymd + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10)
const todayShown = () => Boolean(S.filter.reminders && !S.filter.archived && !S.filter.q.trim())
const tdKey = () => TD.day || 'hoy'
const tdData = () => TD.cache[tdKey()]?.data || (!TD.day && known('/today')?.today === mxDay(Date.now()) ? known('/today') : null)
function syncToday() {
	const el = $('#today'); if (!el) return
	if (!todayShown()) { if (!el.hidden) { el.hidden = true; patch(el, '') } return }
	if (el.hidden || !el.firstChild) { el.hidden = false; renderToday() }
	const c = TD.cache[tdKey()]
	if (!c || Date.now() - c.at > 60000) loadToday()
}
async function loadToday() {
	if (TD.loading) { TD.again = true; return }
	TD.loading = true
	const key = tdKey()
	try {
		const d = TD.day ? await api('GET', `/today?day=${TD.day}`) : await fetchLast('/today')
		TD.cache[key] = { data: d, at: Date.now() }
		TD.error = null
		// Ayer y mañana se traen de una vez: al tocarlos ya están
		if (!TD.day) idle(async () => {
			for (const day of [ymdAdd(d.today, 1), ymdAdd(d.today, -1)]) if (!TD.cache[day]) await api('GET', `/today?day=${day}`).then(data => { TD.cache[day] ||= { data, at: Date.now() } }).catch(() => {})
		})
	} catch (e) { TD.error = e.message }
	TD.loading = false
	if (TD.again || key !== tdKey()) { TD.again = false; return loadToday() }
	renderToday()
}
let todaySoonT
function loadTodaySoon() {
	if (!todayShown() || !$('#today')) { for (const k in TD.cache) TD.cache[k].at = 0; return }
	clearTimeout(todaySoonT)
	todaySoonT = setTimeout(loadToday, 700)
}
setInterval(() => { if (!document.hidden && todayShown() && $('#today') && !$('#today').hidden) loadToday() }, 60000)

const TD_TILES = {
	paid: ['#25D366', n => n === 1 ? 'Pagó' : 'Pagaron'],
	pending: ['#FF9500', (n, past) => past ? 'Sin marcar' : n === 1 ? 'Pendiente' : 'Pendientes'],
	broken: ['#FF3B30', n => n === 1 ? 'No pagó' : 'No pagaron']
}
const mxTime = t => fmtDate(t, 'es-MX', { hour: 'numeric', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Mexico_City' })
function renderToday() {
	const el = $('#today'); if (!el || el.hidden) return
	const d = tdData()
	const today = d?.today || TD.cache.hoy?.data?.today || mxDay(Date.now())
	const day = TD.day || today
	const seg = `<div class="td-seg"><div class="seg" role="tablist" aria-label="Día">${[[ymdAdd(today, -1), 'Ayer'], [today, 'Hoy'], [ymdAdd(today, 1), 'Mañana']]
		.map(([v, t]) => `<button class="seg-btn${v === day ? ' on' : ''}" role="tab" aria-selected="${v === day}" data-act="td-day" data-val="${v === today ? '' : v}">${t}</button>`).join('')}</div></div>`
	// Si de ese día no se sabe nada todavía, se queda lo anterior tenue en lo que llega
	el.classList.toggle('busy', !d && !TD.error && Boolean(el._rest))
	if (!d) return patch(el, seg + (!TD.error && el._rest || `<div class="td-card">${TD.error ? `<p class="td-wait">${esc(TD.error)}</p>` : WAIT}</div>`))
	// Con un número elegido arriba, solo lo de ese número
	const acc = S.filter.account
	const pays = acc ? d.pays.filter(p => p.accountId === acc) : d.pays
	const rems = acc ? d.reminders.filter(r => r.accountId === acc) : d.reminders
	const by = st => pays.filter(p => p.state === st)
	const sum = (l, f) => l.reduce((n, x) => n + (Number(f(x)) || 0), 0)
	const paid = by('paid'), pending = by('pending'), broken = by('broken')
	const got = sum(paid, p => p.paidAmount ?? p.amount), promised = sum(pays, p => p.amount)
	const past = day < today
	const dateLabel = new Date(day + 'T12:00:00Z').toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
	// Barra: lo cobrado (verde) y lo que no pagaron (rojo), sobre lo prometido (o sobre cuántos, si no hay montos)
	const base = promised || pays.length
	const share = v => base ? Math.min(100, v / base * 100) : 0
	const greenW = share(promised ? got : paid.length), redW = Math.min(100 - greenW, share(promised ? sum(broken, p => p.amount) : broken.length))
	const pct = base ? Math.round(greenW) : 0
	const head = !pays.length ? `<b>${d.connected || d.pays.length ? 'Nadie tiene pago este día' : 'Sin pagos para este día'}</b>`
		: promised ? `<b>${pesos(got)}</b><span>de ${pesos(promised)} · ${pct}%</span>` : `<b>${paid.length} de ${pays.length}</b><span>pagaron · ${pct}%</span>`
	const tile = (st, list, amount) => {
		const [color, label] = TD_TILES[st]
		return `<button class="td-tile${TD.sel === st ? ' on' : ''}" style="--c:${color}" data-act="td-sel" data-val="${st}" aria-pressed="${TD.sel === st}"><b>${list.length}</b><span>${label(list.length, past)}</span><small>${amount ? pesos(amount) : '&nbsp;'}</small></button>`
	}
	// Los mensajes del día
	const sends = rems.filter(r => r.kind === 'send')
	const wait = r => r.state === 'sending' || (r.state === 'pending' && !r.duda)
	const nSent = sends.filter(r => r.state === 'sent').length, nWait = sends.filter(wait).length, nHold = sends.filter(r => r.state === 'pending' && r.duda).length, nFail = sends.filter(r => r.state === 'failed').length
	const mine = rems.filter(r => r.kind === 'me').length
	const next = sends.filter(wait).sort((a, b) => a.at - b.at)[0]
	const remParts = [nSent ? `✓ ${nSent} enviado${nSent === 1 ? '' : 's'}` : '', nWait ? `⏳ ${nWait} por salir${next ? ` (${mxTime(next.at)})` : ''}` : '', nHold ? `<span class="sh-bad">⚠️ ${plural(nHold, 'detenido', 'detenidos')}</span>` : '', nFail ? `<span class="sh-bad">⚠️ ${nFail} no ${nFail === 1 ? 'salió' : 'salieron'}</span>` : '', mine ? `⏰ ${mine} para ti` : ''].filter(Boolean)
	const remRow = `<button class="td-rem${TD.sel === 'rem' ? ' on' : ''}" data-act="td-sel" data-val="rem" aria-pressed="${TD.sel === 'rem'}"><span class="grow"><b>Mensajes del día</b><small>${remParts.length ? remParts.join(' · ') : 'Ninguno programado'}</small></span>${IC.chevron}</button>`
	const check = d.revisar && day >= today ? `<a class="td-rem" href="#/sheet"><span class="grow"><b class="sh-bad">⚠️ ${plural(d.revisar, 'celular', 'celulares')} por revisar</b><small>${d.revisar === 1 ? 'Parece de otra persona: no se le manda' : 'Parecen de otra persona: no se les manda'}</small></span>${IC.chevron}</a>` : ''
	el._rest = `<div class="td-card">
			<div class="td-date">${esc(dateLabel)}${acc ? ` · ${esc(account(acc)?.name || '')}` : ''}${d.connected ? '' : ' · promesas de los chats'}</div>
			<div class="td-head">${head}</div>
			${pays.length ? `<div class="td-bar" role="img" aria-label="${pct}% cobrado"><i style="width:${greenW}%;background:#25D366"></i><i style="width:${redW}%;background:#FF3B30"></i></div>` : ''}
			<div class="td-tiles">${tile('paid', paid, got)}${tile('pending', pending, sum(pending, p => p.amount))}${tile('broken', broken, sum(broken, p => p.amount))}</div>
			${remRow}${check}
		</div>` + tdList(TD.sel, { paid, pending, broken }, rems, past) + `<div class="section td-next">Próximos recordatorios</div>`
	patch(el, seg + el._rest)
}
function tdList(sel, groups, rems, past) {
	if (sel === 'rem') {
		const by = f => rems.filter(f).sort((a, b) => a.at - b.at)
		const parts = [
			['No salieron', by(r => r.kind === 'send' && r.state === 'failed')],
			['Detenidos', by(r => r.kind === 'send' && r.state === 'pending' && r.duda)],
			['Por salir', by(r => r.kind === 'send' && (r.state === 'sending' || (r.state === 'pending' && !r.duda)))],
			['Enviados', by(r => r.kind === 'send' && r.state === 'sent')],
			['Para ti', by(r => r.kind === 'me')]
		].filter(([, l]) => l.length)
		return parts.length ? parts.map(([t, l]) => `<div class="section">${t} (${l.length})</div><div class="group">${l.map(tdRemRow).join('')}</div>`).join('')
			: '<p class="hint td-none">No hay mensajes programados para este día.</p>'
	}
	const list = groups[sel] || []
	const title = { paid: 'Pagaron', pending: past ? 'Sin marcar' : 'Pendientes', broken: 'No pagaron' }[sel]
	const none = { paid: past ? 'Nadie pagó este día.' : 'Todavía nadie ha pagado.', pending: past ? 'Todos quedaron marcados.' : 'No falta nadie por pagar.', broken: 'Nadie quedó como no pagado.' }[sel]
	return list.length ? `<div class="section">${title} (${list.length})</div><div class="group">${list.map(tdPayRow).join('')}</div>` : `<p class="hint td-none">${none}</p>`
}
function tdPayRow(p) {
	const name = titleName(p.name) || p.chatName || '+52 ' + p.phone
	const amount = p.state === 'paid' && p.paidAmount != null && p.amount && p.paidAmount !== p.amount ? `${pesos(p.paidAmount)}<small>de ${pesos(p.amount)}</small>` : p.amount ? pesos(p.amount) : ''
	const sends = (p.sends || []).filter(s => !s.removed && s.at).map(s => {
		const when = esc(sendWhen(s.at, p.zone))
		return !s.done ? p.duda ? when : `⏳ ${when}` : s.result === 'Enviado' ? `✓ ${when}` : s.result === 'Enviando…' ? `… ${when}` : `<span class="sh-bad">⚠️ ${when} no salió</span>`
	})
	const bits = [
		p.accountId ? accountTag(p.accountId) + (BAD_ACC[p.accountStatus] ? ` <span class="sh-bad">${BAD_ACC[p.accountStatus]}</span>` : '') : p.source === 'sheet' ? '<span class="sh-bad">⚠️ sin chat</span>' : '',
		sends.length ? `${p.duda && canSend(p) ? 'Detenido:' : '📤'} ${sends.join(' · ')}` : '',
		p.status === 'skip' ? '🚫 sin mensajes' : '',
		p.pendingEdit ? '⏳ anotándolo en tu hoja' : '',
		p.source === 'chat' && p.text ? `💬 ${esc(p.text)}` : ''
	].filter(Boolean).join(' ')
	return `<button class="item td-row" data-act="td-pay" data-val="${esc(p.key)}"><span class="grow">${esc(name)}${bits ? `<small>${bits}</small>` : ''}${dudaHtml(p)}</span>${amount ? `<b class="td-amt">${amount}</b>` : ''}</button>`
}
function tdRemRow(r) {
	const name = titleName(r.name) || r.chatName || 'Chat'
	const what = r.kind === 'me' ? '⏰ Para ti' : r.slot === 'd1' ? '📤 Un día antes del pago' : r.slot === 'd0' ? '📤 El día del pago' : '📤 Mensaje programado'
	const st = r.kind === 'me' ? (r.state === 'done' ? ' · ✓ ya te avisó' : '')
		: r.state === 'failed' ? ` · <span class="sh-bad">no salió: ${esc(r.result || '')}</span>` : r.state === 'sent' ? ' · ✓ enviado' : r.state === 'sending' ? ' · enviando…' : r.duda ? ' · <span class="sh-bad">detenido</span>' : ''
	// A qué celular va (o fue); si parece de otra persona, se dice por qué
	const tel = r.kind === 'send' && r.phone ? ` · al <span class="nw">${esc(tel10(r.phone))}</span>` : ''
	const stop = r.duda && r.promiseKey && r.state !== 'sent' && r.state !== 'sending'
	return `<button class="item td-row" data-act="${stop ? 'td-duda' : 'td-open'}" data-val="${esc(stop ? r.promiseKey : r.key)}"><span class="grow">${esc(name)}<small>${what}${tel}${st}</small>${r.duda && !r.hold ? `<small><span class="sh-bad">⚠️ ${esc(upFirst(r.duda))}</span></small>` : ''}<small class="td-txt">${esc(r.text)}</small></span><span class="td-time">${mxTime(r.at)}</span></button>`
}
function tdPayMenu(key) {
	const p = tdData()?.pays.find(x => x.key === key); if (!p) return
	const actions = []
	if (p.duda && canSend(p)) actions.push(okAction(key, heldToday(p)))
	if (p.convKey) actions.push({ text: 'Abrir chat', act: 'sh-open', val: p.convKey })
	if (p.source === 'sheet') {
		actions.push({ text: p.state === 'paid' ? '✅ Cambiar cuánto pagó' : '✅ Ya pagó', act: 'sp-paid-ask', val: key })
		if (p.state !== 'broken') actions.push({ text: '❌ No pagó', act: 'sp-set', val: `broken@@${key}` })
		if (p.state !== 'pending') actions.push({ text: 'Quitar la marca (pendiente)', act: 'sp-set', val: `pending@@${key}` })
	}
	if (!actions.length) return
	actionSheet(`${titleName(p.name) || p.chatName || '+52 ' + p.phone}${p.amount ? ' · ' + pesos(p.amount) : ''}`, actions)
}

function renderInbox(full) {
	const view = $('#view')
	if (full) {
		drawPage(view, `
			${largeBar('Chats', `<button class="icon-btn fab" data-act="new-chat" aria-label="Nuevo chat">${IC.plus}</button>`, `<button class="icon-btn" data-act="inbox-menu" aria-label="Más opciones">${IC.dotsL}<i class="dot ${S.wsOk ? 'on' : ''}" id="ws-dot" title="Conexión con el servidor"></i></button>`)}
			${!isStandalone() && /iPhone|iPad/.test(navigator.userAgent) ? `<div class="install"><b>Instala la app</b>Toca <b style="display:inline">Compartir ⬆︎</b> y luego <b style="display:inline">«Añadir a pantalla de inicio»</b>. Así se abre como app y recibe notificaciones.</div>` : ''}
			<div class="search"><input id="q" type="search" placeholder="Buscar" value="${esc(S.filter.q)}"></div>
			<div class="chips" id="chips"></div>
			<div id="today" class="today" hidden></div>
			<button class="arch-row" id="arch-row" data-act="f-archived">${IC.archive}<span>Archivados</span></button>
			<ul class="list" id="convs"></ul>
			<div id="msg-results"></div>
			<div id="selbar" class="selbar" hidden></div>`)
		$('#q').oninput = e => { S.filter.q = e.target.value; renderInboxList(); searchMessages() }
		bindRows($('#convs'))
		searchMessages()
	}
	renderChips()
	renderInboxList()
}
function restoreInboxScroll() {
	if (!S.inboxScroll) return
	$('#view').scrollTop = S.inboxScroll
	growRows()
}

function renderChips() {
	const f = S.filter
	const chip = (act, val, text, on, color) =>
		`<button class="chip ${on ? 'on' : ''}" data-key="${act}${esc(val)}" data-act="${act}" data-val="${esc(val)}" ${color ? `style="--c:${esc(color)}"` : ''}>${esc(text)}</button>`
	let waiting = 0, reminders = 0
	for (const c of S.convs) { if (!c.lastFromMe && !c.isGroup && c.lastTs) waiting++; if (c.reminder) reminders++ }
	patch($('#chips'), [
		chip('f-all', '', 'Todos', !f.account && !f.label && !f.unread && !f.waiting && !f.reminders),
		S.sel ? chip('sel-toggle', '', 'Cancelar selección', true, '#8E8E93') : '',
		f.archived ? chip('f-archived', '', 'Archivados ✕', true) : '',
		chip('f-unread', '', 'No leídos', f.unread),
		chip('f-waiting', '', `Sin responder${waiting ? ` (${waiting})` : ''}`, f.waiting, '#E5484D'),
		chip('f-reminders', '', `Recordatorios${reminders ? ` (${reminders})` : ''}`, f.reminders, '#7C5CFF'),
		...S.accounts.map(a => chip('f-account', a.id, a.name, f.account === a.id, a.color)),
		...S.labels.map(l => chip('f-label', l.id, '# ' + l.name, f.label === l.id, l.color))
	].join(''))
}

// Busca el texto dentro de todos los mensajes (además de nombres y números)
let searchTimer
function searchMessages() {
	clearTimeout(searchTimer)
	const q = S.filter.q.trim()
	const el = $('#msg-results')
	if (!el) return
	if (q.length < 3) { el.innerHTML = ''; return }
	searchTimer = setTimeout(async () => {
		let rows = [], contacts = []
		try { [rows, contacts] = await Promise.all([api('GET', `/search?q=${enc(q)}`), api('GET', `/contacts?q=${enc(q)}`)]) } catch {}
		const box = $('#msg-results')
		if (!box || S.filter.q.trim() !== q) return
		// Contactos guardados en tus teléfonos que todavía no tienen chat aquí
		const shown = new Set(filteredConvs().map(c => (c.phone || '').slice(-10)))
		contacts = contacts.filter(c => !shown.has(c.phone.slice(-10)))
		const contactsHtml = contacts.length ? `<div class="section">Contactos de tus teléfonos (${contacts.length})</div><div class="group">${contacts.map(c => `<button class="btn" data-act="new-chat" data-val="${esc(c.phone)}"><b style="color:var(--text)">${esc(c.name || fmtPhone(c.phone))}</b><small style="display:block;color:var(--muted)">${esc(fmtPhone(c.phone))} · toca para escribirle</small></button>`).join('')}</div>` : ''
		const mark = t => { const i = t.toLowerCase().indexOf(q.toLowerCase()); if (i < 0) return esc(t.slice(0, 120)); const a = Math.max(0, i - 40); return (a ? '…' : '') + esc(t.slice(a, i)) + '<mark>' + esc(t.slice(i, i + q.length)) + '</mark>' + esc(t.slice(i + q.length, i + q.length + 80)) }
		box.innerHTML = contactsHtml + `<div class="section">Mensajes${rows.length ? ` (${rows.length})` : ''}</div>` + (rows.length
			? `<ul class="list">${rows.map(r => `<li><a class="row" data-key="${esc(r.key)}" data-m="${esc(r.id)}" href="#/chat/${enc(r.key)}"><div class="body" style="padding-left:0"><div class="top"><span class="name">${esc(fmtPhone(r.phone))}${r.name ? ` · ${esc(r.name)}` : ''}</span><span class="time">${timeLabel(r.ts)}</span></div><div class="bottom"><span class="preview">${r.fromMe ? 'Tú: ' : ''}${mark(r.text || '')}</span></div><div class="tags">${accountTag(r.accountId)}</div></div></a></li>`).join('')}</ul>`
			: '<p class="hint">Ningún mensaje contiene ese texto.</p>')
	}, 350)
}

// Solo se dibujan los renglones que caben y unos más abajo (los demás aparecen al ir bajando), y de esos solo se toca
// lo que cambió: la lista responde igual con 100 chats que con 5,000
const ROWS = 30
function renderInboxList(grow) {
	const el = $('#convs')
	if (!el) return
	const all = filteredConvs()
	const f = S.filter, ar = $('#arch-row')
	if (ar) ar.hidden = Boolean(f.archived || f.q.trim() || f.reminders)
	syncToday()
	if (!all.length) {
		patch(el, S.convsWait ? `<li>${WAIT}</li>` : todayShown() ? '<li class="empty td-empty">No hay recordatorios por salir.</li>' : `<li class="empty"><div class="big">${S.accounts.length ? '📭' : '📱'}</div>
			${S.accounts.length ? 'Sin conversaciones.' : 'Aún no hay cuentas. Ve a <a href="#/accounts">Cuentas</a> y vincula tu primer WhatsApp.'}</li>`)
		el._rows = null
		el._total = 0
		el.style.paddingBottom = ''
		return
	}
	// Con otro filtro u otra búsqueda se empieza desde arriba
	const sig = JSON.stringify(f)
	const same = el._sig === sig
	if (!same) { el._sig = sig; el._max = ROWS }
	const list = all.slice(0, el._max)
	if (!el._rows) { el.textContent = ''; el._html = null }
	const prev = el._rows || new Map(), next = new Map(), d = drafts()
	const from = same && !grow ? rowTops(el, list) : null
	const keys = new Set(list.map(c => c.key))
	for (const [k, it] of prev) if (!keys.has(k)) it.node.remove()
	let at = el.firstElementChild
	for (const c of list) {
		let it = prev.get(c.key)
		if (!it) it = newRow(convRow(c, d))
		else if (!grow) updateRow(it, convRow(c, d))
		next.set(c.key, it)
		if (at === it.node) at = at.nextElementSibling
		else el.insertBefore(it.node, at)
	}
	el._rows = next
	el._total = all.length
	// Lo que falta por dibujar ya cuenta en el alto, para que la barra de desplazamiento no brinque
	const rest = all.length - list.length
	el.style.paddingBottom = rest > 0 ? rest * (el._rowH ||= el.firstElementChild.offsetHeight || 96) + 'px' : ''
	if (from) slideRows(next, from)
	renderSelBar()
	if (!grow) warmChats()
}
// Al ir bajando se dibujan más renglones antes de llegar a ellos
function growRows() {
	const el = $('#convs'), v = $('#view')
	if (!el?._rows || !v?.contains(el) || el._max >= el._total) return
	const need = Math.ceil((v.scrollTop + v.clientHeight * 3) / (el._rowH || 96))
	if (need <= el._max) return
	el._max = need + ROWS
	renderInboxList(true)
}
// El renglón de siempre: si cambia algo se actualiza en su lugar (sin volver a cargar la foto ni perder el toque)
function newRow(p) {
	const node = document.createElement('li')
	node.innerHTML = `<a class="${p.cls}" data-key="${p.key}" href="${p.href}">${p.side}<div class="body">${p.body}</div></a>`
	return { ...p, node }
}
function updateRow(it, p) {
	const a = it.node.querySelector('a.row')
	if (it.cls !== p.cls) a.className = p.cls
	if (it.side !== p.side) a.innerHTML = `${p.side}<div class="body">${p.body}</div>`
	else if (it.body !== p.body) a.lastElementChild.innerHTML = p.body
	Object.assign(it, p)
}
// Cuando un chat sube (mandaste o llegó un mensaje) los demás bajan deslizándose, como en iPhone
function rowTops(el, list) {
	if (!el._rows || S.sel || S.nav || S.still || reduceMotion() || document.visibilityState !== 'visible') return null
	const order = [...el._rows.keys()]
	if (list.every((c, i) => c.key === order[i])) return null
	// Al volver a la app (o si cambió casi todo) la lista solo aparece ya en orden: nada de renglones volando
	if (Date.now() - (S.wokeAt || 0) < 3000 || list.filter(c => !el._rows.has(c.key)).length > 3) return null
	const v = $('#view'), top = v.scrollTop, bottom = top + v.clientHeight, tops = new Map()
	if (!v.clientHeight || $('#app').classList.contains('covered')) return null
	for (const [k, it] of el._rows) {
		const y = it.node.offsetTop
		if (y > bottom) break
		if (y + it.node.offsetHeight > top) tops.set(k, y)
	}
	return tops.size ? { tops, top, bottom } : null
}
function slideRows(rows, { tops, top, bottom }) {
	const opt = { duration: 340, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' }
	for (const [k, it] of rows) {
		const y = it.node.offsetTop
		if (y > bottom) break
		if (y + it.node.offsetHeight < top) continue
		const was = tops.get(k)
		if (was === y) continue
		if (was !== undefined && was < y) it.node.animate([{ transform: `translateY(${was - y}px)` }, { transform: 'none' }], opt)
		else it.node.animate([{ opacity: 0, transform: 'translateY(-14px)' }, { opacity: 1, transform: 'none' }], opt)
	}
}
// Selección de varios chats para archivar, etiquetar, marcar leídos o eliminar de una vez
function renderSelBar() {
	const el = $('#selbar'); if (!el) return
	el.hidden = !S.sel
	if (!S.sel) return
	const n = S.sel.size
	el.innerHTML = `<b>${n} seleccionado${n === 1 ? '' : 's'}</b><span class="grow"></span>
		<button class="chip" data-act="sel-all">Todos</button>
		<button class="chip" data-act="sel-do" data-val="read" ${n ? '' : 'disabled'}>Leídos</button>
		<button class="chip" data-act="sel-do" data-val="label" ${n ? '' : 'disabled'}>Etiquetar</button>
		<button class="chip" data-act="sel-do" data-val="archive" ${n ? '' : 'disabled'}>${S.filter.archived ? 'Desarchivar' : 'Archivar'}</button>
		<button class="chip" style="--c:var(--danger)" data-act="sel-do" data-val="delete" ${n ? '' : 'disabled'}>Eliminar</button>`
}
// Deslizar un chat: a la izquierda «Más» y «Archivar»; a la derecha «No leído» y «Fijar». Mantener presionado abre su menú
const SWIPE_W = 82
function bindRows(ul) {
	let timer = null, g = null
	const stop = () => { clearTimeout(timer); timer = null }
	const cOf = li => conv(li?.querySelector('a.row')?.dataset.key)
	ul.addEventListener('touchstart', e => {
		stop(); g = null
		const li = e.target.closest('#convs > li'), row = li?.querySelector('a.row')
		if (S.swiped && S.swiped !== li) { S.pressAt = Date.now(); closeSwipe(); return }
		if (!row || S.sel || e.touches.length > 1 || e.target.closest('.sw')) return
		const t = e.touches[0]
		g = { li, row, x: t.clientX, y: t.clientY, on: false, base: li === S.swiped ? li._sw : 0, dx: 0, v: 0, lx: t.clientX, t: e.timeStamp }
		if (li !== S.swiped) timer = setTimeout(() => { timer = null; g = null; tick(10); S.pressAt = Date.now(); openRowMenu(cOf(li), row, null, true) }, 430)
	}, { passive: true })
	ul.addEventListener('touchmove', e => {
		if (!g) return
		const t = e.touches[0], dx = t.clientX - g.x, dy = t.clientY - g.y
		if (Math.abs(dx) > 7 || Math.abs(dy) > 7) stop()
		if (!g.on) {
			if (Math.abs(dy) > 9 && Math.abs(dy) > Math.abs(dx)) { g = null; return }
			if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.4 || (nativeBackSwipe() && g.x < 30)) return
			const c = cOf(g.li)
			if (!c) { g = null; return }
			g.on = true; g.x = t.clientX
			swipeActs(g.li, c)
			S.swiped = g.li
		}
		if (e.cancelable) e.preventDefault()
		const W = g.li.offsetWidth, max = SWIPE_W * 2
		let x = g.base + t.clientX - g.x
		g.raw = x
		const full = Math.abs(x) > W * 0.6
		if (full !== g.full) { g.full = full; tick(8); g.li.classList.toggle('sw-full', full) }
		if (!full && Math.abs(x) > max) x = Math.sign(x) * (max + (Math.abs(x) - max) * 0.55)
		const dt = e.timeStamp - g.t
		if (dt > 0) { g.v = 0.7 * ((t.clientX - g.lx) / dt) + 0.3 * g.v; g.lx = t.clientX; g.t = e.timeStamp }
		moveSwipe(g.li, x)
	}, { passive: false })
	const end = () => {
		stop()
		const w = g; g = null
		if (!w?.on) return
		const x = w.li._sw || 0, max = SWIPE_W * 2
		if (w.full) { const b = w.li.querySelector(x < 0 ? '.sw.r button:last-child' : '.sw.l button:first-child'); return b ? swipeRun(w.li, b.dataset.do) : closeSwipe() }
		const open = Math.abs(x) > SWIPE_W * 0.7 ? Math.sign(x) !== Math.sign(w.v) ? Math.abs(w.v) < 0.25 : true : Math.abs(w.v) > 0.4 && Math.sign(w.v) === Math.sign(x) && Math.abs(x) > 24
		slideSwipe(w.li, open ? Math.sign(x) * max : 0)
		if (!open) S.swiped = null
	}
	ul.addEventListener('touchend', end)
	ul.addEventListener('touchcancel', end)
	ul.addEventListener('click', e => {
		const b = e.target.closest('.sw button')
		if (b) { e.preventDefault(); e.stopPropagation(); return swipeRun(b.closest('li'), b.dataset.do) }
		// Con las acciones abiertas (o recién abierto el menú) un toque solo las cierra
		if ((S.swiped && e.target.closest('li') === S.swiped) || Date.now() - (S.pressAt || 0) < 700) { e.preventDefault(); e.stopPropagation(); closeSwipe() }
	}, true)
	ul.addEventListener('contextmenu', e => {
		const row = e.target.closest('a.row'), c = cOf(row?.parentElement)
		if (!c || S.sel) return
		e.preventDefault()
		if (canHover()) openRowMenu(c, row, { x: e.clientX, y: e.clientY })
	})
}
function swipeActs(li, c) {
	li.querySelectorAll('.sw').forEach(x => x.remove())
	const b = (act, icon, text, cls) => `<button data-do="${act}" class="${cls}"><span>${icon}<small>${text}</small></span></button>`
	// Van después del renglón: la lista actualiza el primer elemento
	li.insertAdjacentHTML('beforeend', `<div class="sw l">${c.unread ? b('read', IC.read, 'Leído', 'blue') : b('unread', IC.unread, 'No leído', 'blue')}${b('pin', IC.pushpin, c.pinned ? 'Desfijar' : 'Fijar', 'gray')}</div><div class="sw r">${b('more', IC.dots, 'Más', 'gray')}${b('archive', c.archived ? IC.unarchive : IC.archive, c.archived ? 'Desarchivar' : 'Archivar', 'green')}</div>`)
	li.classList.add('swiping')
}
function moveSwipe(li, x) {
	li._sw = x
	li.querySelector('a.row').style.transform = x ? `translate3d(${x}px,0,0)` : ''
	const l = li.querySelector('.sw.l'), r = li.querySelector('.sw.r')
	if (l) l.style.width = Math.max(0, x) + 'px'
	if (r) r.style.width = Math.max(0, -x) + 'px'
}
function slideSwipe(li, to, then) {
	const row = li.querySelector('a.row'), from = li._sw || 0, ease = 'cubic-bezier(0.32, 0.72, 0, 1)', ms = 300
	const done = () => { if (!to) { li.classList.remove('swiping', 'sw-full'); li.querySelectorAll('.sw').forEach(x => x.remove()) } then?.() }
	const l = li.querySelector('.sw.l'), r = li.querySelector('.sw.r')
	moveSwipe(li, to)
	li.classList.remove('sw-full')
	if (reduceMotion() || !row?.animate) return done()
	row.animate([{ transform: `translate3d(${from}px,0,0)` }, { transform: `translate3d(${to}px,0,0)` }], { duration: ms, easing: ease })
	l?.animate([{ width: Math.max(0, from) + 'px' }, { width: Math.max(0, to) + 'px' }], { duration: ms, easing: ease })
	r?.animate([{ width: Math.max(0, -from) + 'px' }, { width: Math.max(0, -to) + 'px' }], { duration: ms, easing: ease })
	setTimeout(() => { if (li._sw === to) done() }, ms)
}
function closeSwipe() { const li = S.swiped; S.swiped = null; if (li?.isConnected) slideSwipe(li, 0) }
async function swipeRun(li, act) {
	const c = conv(li.querySelector('a.row')?.dataset.key)
	if (!c) return closeSwipe()
	if (act === 'more') { closeSwipe(); return openRowMenu(c, li.querySelector('a.row')) }
	if (act !== 'archive') { closeSwipe(); return rowAct(c, act) }
	// Archivar: el renglón sale por la orilla y la lista se cierra
	S.swiped = null
	slideSwipe(li, (li._sw || -1) < 0 ? -li.offsetWidth : li.offsetWidth, () => {
		const h = li.offsetHeight
		li.style.overflow = 'hidden'
		const a = !reduceMotion() && li.animate?.([{ height: h + 'px' }, { height: 0 }], { duration: 220, easing: 'ease-out', fill: 'forwards' })
		const end = () => rowAct(c, 'archive')
		if (a) a.finished.then(end, end); else end()
	})
}
function openRowMenu(c, row, at, hold) {
	if (!c || !row) return
	S.menuConv = c.key
	const key = c.key
	ctxMenu(row, [
		c.unread ? { act: 'row', val: 'read', text: 'Marcar como leído', icon: IC.read } : { act: 'row', val: 'unread', text: 'Marcar como no leído', icon: IC.unread },
		{ act: 'row', val: 'pin', text: c.pinned ? 'Desfijar' : 'Fijar', icon: IC.pushpin },
		{ act: 'row', val: 'mute', text: c.muted ? 'Activar notificaciones' : 'Silenciar', icon: c.muted ? IC.bell : IC.mute },
		{ act: 'row', val: 'archive', text: c.archived ? 'Desarchivar' : 'Archivar', icon: c.archived ? IC.unarchive : IC.archive },
		{ act: 'row', val: 'labels', text: 'Etiquetas', icon: IC.tag },
		{ act: 'row', val: 'note', text: c.note ? 'Editar nota' : 'Agregar nota', icon: IC.note },
		{ act: 'row', val: 'reminder', text: 'Recordatorio', icon: IC.clock },
		{ act: 'row', val: 'select', text: 'Seleccionar', icon: IC.select },
		{ act: 'row', val: 'delete', text: 'Eliminar chat', icon: IC.trash, danger: true }
	], { at, hold, cls: 'ctx-row' })
}
// Se ve el cambio al instante; si el servidor falla, regresa como estaba
async function rowAct(c, act) {
	const key = c.key, put = d => { const x = conv(key); if (!x) return; upsertConv({ ...x, ...d }); updateBadge(); if (route().name === 'inbox' || $('#pane')) { renderChips(); renderInboxList() } }
	const call = async (d, back, fn) => { put(d); try { const r = await fn(); if (r?.key) { upsertConv(r); renderSoon() } } catch (e) { put(back); toast(e.message) } }
	switch (act) {
		case 'read': return call({ unread: 0 }, { unread: c.unread }, async () => { await api('POST', `/conversations/${enc(key)}/read`) })
		case 'unread': return call({ unread: Math.max(1, c.unread) }, { unread: c.unread }, () => api('POST', `/conversations/${enc(key)}/unread`))
		case 'pin': return call({ pinned: c.pinned ? null : Date.now() }, { pinned: c.pinned }, () => api('PUT', `/conversations/${enc(key)}/pin`, { pinned: !c.pinned }))
		case 'mute': toast(c.muted ? 'Notificaciones activadas 🔔' : 'Notificaciones silenciadas 🔕'); return call({ muted: !c.muted }, { muted: c.muted }, () => api('PUT', `/conversations/${enc(key)}/mute`, { muted: !c.muted }))
		case 'archive': {
			const to = !c.archived, set = async v => { const r = await api('POST', `/conversations/${enc(key)}/archive`, { archived: v }); upsertConv(r); updateBadge(); renderSoon() }
			S.convs = S.convs.filter(x => x.key !== key)
			updateBadge()
			renderInboxList()
			try { await set(to); toast(to ? 'Chat archivado' : 'Chat desarchivado', 4500, { text: 'Deshacer', run: () => set(!to).catch(e => toast(e.message)) }) } catch (e) { upsertConv(c); renderInboxList(); toast(e.message) }
			return
		}
		case 'labels': return openLabelsSheet(key)
		case 'note': return openNote(key)
		case 'reminder': return openReminder(key)
		case 'select': S.sel = new Set([key]); return renderInbox(false)
		case 'delete':
			if (!await ask('¿Eliminar esta conversación y sus mensajes? No se puede deshacer.')) return
			return dropConv(c)
	}
}
// Se quita de inmediato; si el servidor no pudo, regresa
async function dropConv(c) {
	if (S.active === c.key) go('#/')
	S.convs = S.convs.filter(x => x.key !== c.key)
	updateBadge()
	renderInboxList()
	try { await api('DELETE', `/conversations/${enc(c.key)}`); toast('Conversación eliminada') } catch (e) { upsertConv(c); updateBadge(); renderSoon(); toast(e.message) }
}

async function selDo(kind, labelId) {
	const keys = [...S.sel]
	if (!keys.length) return
	if (kind === 'delete' && !await ask(`¿Eliminar ${keys.length} chat(s) con sus mensajes? No se puede deshacer.`)) return
	if (kind === 'label' && !labelId) {
		if (!S.labels.length) return toast('Primero crea etiquetas en Ajustes')
		return sheet('Etiquetar seleccionados', `<div class="group" style="margin-top:12px">${S.labels.map(l => `<button class="btn" data-act="sel-label" data-val="${l.id}"><span class="tag solid" style="--c:${esc(l.color)}">${esc(l.name)}</span></button>`).join('')}</div>`)
	}
	// Se ve hecho al momento; lo que el servidor no pueda, regresa como estaba
	const was = new Map(keys.map(k => [k, conv(k)]).filter(([, c]) => c)), gone = kind === 'archive' || kind === 'delete'
	const ids = k => [...new Set([...(was.get(k)?.labelIds || []), labelId])]
	S.sel = null
	if (gone) S.convs = S.convs.filter(c => !was.has(c.key))
	else S.convs = S.convs.map(c => was.has(c.key) ? { ...c, ...(kind === 'read' ? { unread: 0 } : { labelIds: ids(c.key) }) } : c)
	updateBadge()
	renderInbox(false)
	let fail = 0
	const left = [...keys], one = async () => {
		for (let key; (key = left.shift());) {
			try {
				if (kind === 'read') await api('POST', `/conversations/${enc(key)}/read`)
				else if (kind === 'archive') await api('POST', `/conversations/${enc(key)}/archive`, { archived: !S.filter.archived })
				else if (kind === 'delete') await api('DELETE', `/conversations/${enc(key)}`)
				else if (kind === 'label') await api('PUT', `/conversations/${enc(key)}/labels`, { labelIds: ids(key) })
			} catch { fail++; if (was.get(key)) upsertConv(was.get(key)) }
		}
	}
	await Promise.all([one(), one(), one()])
	const n = keys.length - fail, what = { read: ['marcado como leído', 'marcados como leídos'], archive: S.filter.archived ? ['desarchivado', 'desarchivados'] : ['archivado', 'archivados'], delete: ['eliminado', 'eliminados'], label: ['etiquetado', 'etiquetados'] }[kind]
	toast(`${plural(n, 'chat', 'chats')} ${n === 1 ? what[0] : what[1]}${fail ? ` · ${fail} no se ${fail === 1 ? 'pudo' : 'pudieron'}` : ''}`)
	loadConvList()
}

function convRow(c, d) {
	return {
		key: esc(c.key),
		href: `#/chat/${enc(c.key)}`,
		cls: `row${c.key === S.active ? ' active' : ''}${S.sel?.has(c.key) ? ' picked' : ''}`,
		side: `${S.sel ? `<span class="pick ${S.sel.has(c.key) ? 'on' : ''}"></span>` : ''}${avatarHtml(c)}`,
		body: `<div class="top"><span class="name">${esc(convName(c))}${c.name && !c.isGroup && !c.savedName ? ` <span class="cname">${esc(c.name)}</span>` : ''}</span><span class="time ${c.unread ? 'unread' : ''}">${c.lastTs ? timeLabel(c.lastTs) : ''}</span></div>
				<div class="bottom"><span class="preview">${d[c.key] && c.key !== S.active ? `<b class="draft">Borrador:</b> ${esc(d[c.key])}</span><span hidden>` : ''}${c.lastFromMe && !c.reacted ? (c.lastStatus != null ? `<span class="ptick">${ticks(c.lastStatus)}</span>` : 'Tú: ') : ''}${esc(c.lastText)}</span>${c.muted ? `<span class="r-ic">${IC.mute}</span>` : ''}${c.pinned ? `<span class="r-ic">${IC.pushpinF}</span>` : ''}${c.unread ? `<span class="badge">${c.unread}</span>` : ''}</div>
				<div class="tags">${accountTag(c.accountId)}${c.labelIds.map(label).filter(Boolean).map(l => `<span class="tag solid" style="--c:${esc(l.color)}">${esc(l.name)}</span>`).join('')}${c.reminder ? `<span class="tag" style="--c:${c.reminder.hold ? '#FF9500' : '#7C5CFF'}">${c.reminder.hold ? '⚠️ ' : c.reminder.kind === 'send' ? '📤 ' : ''}${esc(reminderLabel(c.reminder.at))}</span>` : ''}${c.note ? '<span class="tag" style="--c:#B7791F">Nota</span>' : ''}${S.filter.waiting ? `<span class="tag" style="--c:#E5484D">${waitingLabel(c.lastTs)}</span>` : ''}</div>`
	}
}

// ---------- Chat ----------
// Fondo del chat en el celular: el dibujo ya viene pintado en una imagen. Safari volvía a trazar los dibujitos completos
// cada vez que se abría un chat y por eso se trababa; «sync» es para que salga junto con el chat y no después
const wallHtml = () => `<div class="wall" aria-hidden="true">${'<picture><source srcset="/wall-phone-dark.png" media="(prefers-color-scheme: dark)"><img src="/wall-phone-light.png" decoding="sync" alt=""></picture>'.repeat(2)}</div>`
async function renderChat(jid, full) {
	if (full) {
		S.active = jid
		;(isWide() && $('#pane') || $('#chat-page') || $('#app')).innerHTML = `${isWide() ? '' : wallHtml()}
			<div class="chat-top">
				<header class="bar chat-bar">
					<button class="icon-btn back" data-act="back" aria-label="Atrás">${IC.back}<i class="badge" id="back-badge" hidden></i></button>
					<div class="c-pill" data-act="contact-info"><span id="c-avatar" class="c-avatar"></span><div class="title"><b id="c-title"></b><small id="c-sub"></small></div></div>
					<div class="c-acts"><a class="icon-btn" id="c-call" aria-label="Llamar" hidden>${IC.phoneH}</a><button class="icon-btn" data-act="chat-menu" aria-label="Más opciones">${IC.dotsL}</button></div>
				</header>
				<div id="c-banners"></div>
			</div>
			<div class="msgs" id="msgs"></div>
			<footer class="composer">
				<button class="to-end" id="to-end" data-act="to-end" aria-label="Ir al último mensaje">${IC.chevDown}<i class="badge" hidden></i></button>
				<div class="qr-pop" id="qr-pop" hidden></div>
				<div class="from" data-act="from-min"><span class="from-t">Enviando desde <span id="from"></span></span><span class="from-x">${IC.chevron}</span></div>
				<div class="suggest" id="suggest" hidden></div>
				<div class="hint24" id="hint24" hidden>Pasaron más de 24 h desde el último mensaje del cliente: solo puedes enviar una <a href="#" data-act="tpl-chat">plantilla 📋</a>.</div>
				<div class="reply-bar" id="reply-bar" hidden></div>
				<div class="compose-row" id="compose-row"></div>
				<input type="file" id="file" multiple hidden>
				<input type="file" id="cam" accept="image/*" capture="environment" hidden>
			</footer>`
		const box = $('#msgs')
		box._part = !isWide() && !reduceMotion() && Boolean(S.msgs[jid])
		if (box._part) afterNav(() => {
			box._part = false
			if (!box.isConnected || S.active !== jid) return
			renderMessages.keepOffset = Boolean(box._items)
			renderMessages(false)
		})
		// Si te quedaste muy arriba la vez pasada, se abre con lo último (lo demás se vuelve a cargar al subir)
		if (S.msgs[jid]?.length > 90) { S.msgs[jid] = S.msgs[jid].slice(-50); S.more[jid] = true }
		renderComposer()
		renderReply()
		S.find = null
		const unread = conv(jid)?.unread || 0
		S.unreadAt = null
		// En el celular «Enviando desde» puede estar escondido a la derecha (se recuerda)
		$('#chat-page')?.classList.toggle('from-min', store.get('fromMin', false))
		bindMsgPress(box)
		$('#file').onchange = $('#cam').onchange = e => {
			const files = [...e.target.files]
			e.target.value = ''
			if (files.length) previewFiles(files)
		}
		renderChatHeader()
		watchChatInsets()
		watchEnd(box)
		// Si ya se tienen sus mensajes se muestran de inmediato (mientras entra el chat) y luego se ponen al día
		let cached = Boolean(S.msgs[jid])
		const net = cached && Date.now() - (S.msgsAt[jid] || 0) < 4000 ? null : loadMessages(jid)
		net?.catch(() => {})
		if (!cached) { cached = await boxLoad(jid); if (S.active !== jid || !box.isConnected) return }
		if (cached) { unreadLine(jid, unread); renderMessages(true); markRead(jid) }
		else box.innerHTML = WAIT
		try {
			await net
			if (S.active !== jid) return
			unreadLine(jid, unread)
			renderMessages(!cached)
			if (!cached) showUnreadLine(box)
			markRead(jid)
			warmInfo(jid)
			if (S.jump?.key === jid) { const j = S.jump; S.jump = null; jumpTo(j.id, j.q) }
		} catch (e) { if (!cached) toast(e.message) }
		return
	}
	renderChatHeader()
	renderMessages(false)
}

// «3 mensajes no leídos»: marca desde dónde no habías leído
function unreadLine(key, n) {
	const list = S.msgs[key] || []
	if (!n || S.unreadAt) return
	let left = n, at = null
	for (let i = list.length - 1; i >= 0 && left > 0; i--) { if (list[i].fromMe) break; at = list[i]; left-- }
	if (at && !left) S.unreadAt = { key, id: at.id, n }
}
// Si no caben en la pantalla, se empieza a leer desde la línea
function showUnreadLine(box) {
	const l = box.querySelector('.unread-line')
	const top = $('.chat-page .chat-top') ? $('.chat-top').offsetHeight : 0
	if (l && l.offsetTop - top - 8 < box.scrollTop) { box.scrollTop = l.offsetTop - top - 8; box._atEnd = fromEnd(box) < 60; toEndBtn(box) }
}

// En celular los mensajes corren por debajo de la barra de arriba y de la de escribir (de vidrio):
// se les deja ese espacio arriba y abajo, y si estabas hasta abajo te mantiene ahí cuando cambian de alto
function watchChatInsets() {
	const page = $('#chat-page')
	if (!page || !window.ResizeObserver) return
	page._ro?.disconnect()
	const top = $('.chat-top', page), comp = $('.composer', page), box = $('#msgs', page)
	let was = ''
	const apply = () => {
		const t = top.offsetHeight, c = comp.offsetHeight, now = `${t}|${c}|${box.clientHeight}`
		if (now === was) return
		was = now
		const atEnd = box._atEnd ?? true
		page.style.setProperty('--chat-top', t + 'px')
		page.style.setProperty('--chat-bottom', c + 'px')
		if (atEnd && box._items) box.scrollTop = box.scrollHeight
	}
	apply()
	page._insets = apply
	page._ro = new ResizeObserver(apply)
	page._ro.observe(top)
	page._ro.observe(comp)
	page._ro.observe(box)
}

// Vigila si estás hasta abajo del chat: botón para bajar, mensajes nuevos que no has visto y carga sola de los anteriores
const fromEnd = box => box.scrollHeight - box.scrollTop - box.clientHeight
function watchEnd(box) {
	box._atEnd = true
	box._new = 0
	box.addEventListener('scroll', () => {
		const left = fromEnd(box), up = box.scrollTop < box._lastTop
		// Si lo que creció fue el chat (una foto que cargó) y no subiste tú, sigues hasta abajo
		box._atEnd = left < 60 || (box._atEnd && !up)
		box._scrollAt = Date.now()
		if (box._atEnd) box._new = 0
		toEndBtn(box, box._atEnd ? 0 : left)
		box._lastTop = box.scrollTop
		if (up && box.scrollTop < 1400 && !box._part) autoOlder(box)
	}, { passive: true })
	// Una foto que termina de cargar no te saca del final del chat
	for (const ev of ['load', 'loadedmetadata', 'error']) box.addEventListener(ev, e => { (ev === 'error' ? photoMiss : photoIn)(box, e.target); if (box._atEnd) box.scrollTop = box.scrollHeight }, true)
	// Las fotos se piden una pantalla y media antes de llegar a ellas: al subir ya están
	box._near = window.IntersectionObserver ? new IntersectionObserver(list => { for (const e of list) if (e.isIntersecting) { box._near.unobserve(e.target); e.target.loading = 'eager' } }, { root: box, rootMargin: '1400px 0px' }) : null
}
// Fotos que ya se vieron en esta sesión: salen de inmediato, sin aparecer otra vez
const SEEN = new Set()
function photoIn(box, img) {
	if (img.tagName !== 'IMG' || !img.naturalWidth) return
	const src = img.getAttribute('src'), el = img.closest('.msg'), pic = img.closest('.vid') || img
	if (!SEEN.has(src)) {
		if (SEEN.size > 1500) SEEN.clear()
		SEEN.add(src)
		if (!reduceMotion() && !src.startsWith('blob:')) img.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' })
	}
	// Sin medidas guardadas: se anotan, para que la próxima vez ya tenga apartado su lugar
	if (!el || !pic.classList.contains('guess')) return
	const m = (S.msgs[S.active] || []).find(x => x.id === el.dataset.mid && String(x.accountId) === el.dataset.acc), it = box._items?.find(x => x.node === el)
	if (!m || !it) return
	m.w = img.naturalWidth; m.h = img.naturalHeight
	const now = messageItems().find(x => x.key === it.key)
	if (!now) return
	it.html = now.html
	pic.classList.remove('guess')
	pic.style.setProperty('--ar', (m.w / m.h).toFixed(4))
	boxSave(S.active)
}
// Una foto que ya no está en WhatsApp (o que no bajó) deja su recuadro, del mismo tamaño; al tocarlo se intenta otra vez
function photoMiss(box, img) {
	if (img.tagName !== 'IMG' || img.dataset.act !== 'view-media') return
	const b = document.createElement('button')
	b.className = img.className + ' miss'
	b.style.cssText = img.style.cssText
	b.dataset.act = 'media-retry'
	b.innerHTML = `${IC.image}<span>Foto no disponible</span>`
	img.replaceWith(b)
}
function toEndBtn(box, left = fromEnd(box)) {
	const b = $('#to-end')
	if (!b) return
	b.classList.toggle('on', left > 320 || box._new > 0)
	const n = b.querySelector('.badge')
	n.textContent = box._new || ''
	n.hidden = !box._new
}
function scrollToEnd() {
	const box = $('#msgs')
	if (!box) return
	// Si estás muy lejos se acerca de golpe y solo el último tramo se desliza
	if (fromEnd(box) > box.clientHeight * 3) box.scrollTop = box.scrollHeight - box.clientHeight * 2.5
	box.scrollTo({ top: box.scrollHeight, behavior: reduceMotion() ? 'auto' : 'smooth' })
}
// Al acercarte al principio se traen solos los mensajes anteriores, y se acomodan cuando dejas de mover: así no
// brinca lo que estás leyendo
async function autoOlder(box) {
	const key = S.active
	if (box._older || !S.more[key] || !S.msgs[key]?.length) return
	box._older = true
	box.classList.add('older')
	try {
		const page = await olderPage(key)
		while (box.isConnected && S.active === key && box.scrollTop > 60 && Date.now() - box._scrollAt < 140) await sleep(50)
		if (!box.isConnected || S.active !== key) return
		addOlder(key, page)
		renderMessages.keepOffset = true
		renderMessages(false)
	} catch {} finally { box._older = false; box.classList.remove('older') }
}

function renderChatHeader() {
	const c = conv(S.active)
	$('#c-title').textContent = c ? convName(c) : /@lid$/.test(jidOf(S.active)) ? 'Número oculto por WhatsApp' : fmtPhone(jidOf(S.active).split('@')[0])
	const av = $('#c-avatar'); if (av && c && av.dataset.key !== c.key) { av.dataset.key = c.key; av.innerHTML = avatarHtml(c, true) }
	updateBadge()
	const parts = []
	// Guardado en tu teléfono: arriba va su nombre (como en WhatsApp). Si no, el número y su nombre de WhatsApp abajo
	if (c?.name && !c.savedName) parts.push(c.name)
	// Desde qué cuenta se le escribe y sus etiquetas van abajo, arriba de la barra de escribir (renderFrom)
	renderFrom()
	$('#c-sub').textContent = parts.join(' · ')
	// Llamar desde el teléfono (como el botón de WhatsApp); no aplica a grupos ni a números ocultos
	const call = $('#c-call'), num = !c?.isGroup && !/@lid$/.test(jidOf(S.active)) ? jidOf(S.active).split('@')[0].replace(/^521(\d{10})$/, '52$1') : ''
	if (call) { call.hidden = !num; if (num) call.href = 'tel:+' + num }
	const banners = $('#c-banners')
	if (banners) {
		// Nota y recordatorio: completos o minimizados en una fila chica (se recuerda para todos los chats)
		const min = store.get('bannersMin', false)
		const toggle = `<button class="banner-min" data-act="banners-toggle" aria-label="Minimizar">${IC.chevUp}</button>`
		// Minimizado: fecha corta («hoy 16:56», «23 dic 10:00») para que quepa a la derecha
		const when = c?.reminder ? (() => { const d = new Date(c.reminder.at), t = d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === new Date().toDateString() ? `hoy ${t}` : `${d.toLocaleDateString('es', { day: 'numeric', month: 'short' })} ${t}` })() : ''
		const html = (min && (c?.note || c?.reminder)
			? `<div class="banner-pills">${c.note ? `<button class="bpill note" data-act="note">${IC.note}<span>${esc(c.note.split('\n')[0])}</span></button>` : ''}${c.reminder ? `<button class="bpill reminder" data-act="reminder">${c.reminder.kind === 'send' ? `<span>${c.reminder.hold ? '⚠️' : '📤'}</span>` : IC.clock}<span>${esc(when)}</span></button>` : ''}<button class="bpill exp" data-act="banners-toggle" aria-label="Mostrar completo">${IC.chevDown}</button></div>`
			: (c?.note ? `<div class="banner note" data-act="note">${IC.note}<span>${esc(c.note)}</span>${toggle}</div>` : '')
			+ (c?.reminder ? `<div class="banner reminder" data-act="reminder">${IC.clock}<span>${c.reminder.hold ? `⚠️ Detenido, revisa su celular · ${esc(reminderLabel(c.reminder.at))}` : c.reminder.kind === 'send' ? `📤 Se le enviará ${esc(reminderLabel(c.reminder.at))}` : esc(reminderLabel(c.reminder.at))}${c.reminder.text ? ' · ' + esc(c.reminder.text) : ''}</span>${c.note ? '' : toggle}</div>` : ''))
			+ liveActive().filter(l => l.key === S.active).map(l => `<div class="banner live" data-act="live-stop" data-val="${esc(l.token)}">${IC.pin}<span>Compartiendo tu ubicación en tiempo real · ${liveLeft(l.expiresAt)}${liveWatch == null ? ' · abre la app para que se actualice' : ''}</span><b>Detener</b></div>`).join('')
		if (banners.innerHTML !== html) banners.innerHTML = html
	}
}

// ---------- Proxies automáticos ----------
const FLAG = cc => cc && /^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map(c => 0x1F1E6 + c.charCodeAt(0) - 65)) : ''
function renderProxiesPage() {
	drawPage($('#view'), `${navBar('Proxies', '#/accounts', 'Cuentas')}<div class="settings" id="px-page">${known('/proxies') ? '' : WAIT}</div>`)
	if (known('/proxies')) renderProxies(known('/proxies'))
	loadProxies()
}
async function loadProxies() {
	const el = $('#px-page'); if (!el) return
	let st
	try { st = await fetchLast('/proxies') } catch (e) { if (!S.proxies) el.innerHTML = `<p class="hint">${esc(e.message)}</p>`; return }
	renderProxies(st)
}
function renderProxies(st) {
	const el = $('#px-page'); if (!el) return
	S.proxies = st
	const mode = S.pxMode || st.mode
	const chip = (k, t) => `<button class="chip ${mode === k ? 'on' : ''}" style="--c:#25D366" data-act="px-mode" data-val="${k}">${t}</button>`
	const state = c => !c ? '<span class="muted">sin probar</span>' : c.ok ? `✅ ${c.ms != null ? `${c.ms} ms` : ''}` : `❌ ${esc(c.error || 'falla')}`
	const where = c => c?.ip ? `${FLAG(c.country)} ${esc(c.ip)}${c.city ? ` · ${esc(c.city)}` : ''}` : ''
	patch(el, `
		<div class="group" style="margin-top:12px"><div class="item" style="display:block"><span class="grow">Modo</span>
			<div class="chips" style="padding:8px 0 0;flex-wrap:wrap;overflow:visible">${chip('off', 'Apagado')}${chip('list', 'Lista de proxies')}${chip('gateway', 'Dirección con sesiones')}</div></div></div>
		<p class="hint">${mode === 'off' ? 'Todos tus números salen a internet por la misma IP (la del servidor). Para WhatsApp eso parece una granja de números.'
			: mode === 'list' ? 'Pega los proxies que te dio tu proveedor, uno por línea. La app le da uno distinto a cada número (también a los nuevos antes de vincularse), los prueba cada 30 minutos y si uno falla cambia al número a otro solo.'
				: 'Pega la dirección de tu proxy residencial con <b>{sesion}</b> donde va el número de sesión. Cada número recibe su propia sesión = su propia IP fija; si falla, la app le da otra sola.'}</p>
		${mode === 'list' ? `<div class="group"><div class="item"><textarea id="px-list" rows="7" spellcheck="false" autocapitalize="off" placeholder="http://usuario:contraseña@host:puerto&#10;host:puerto:usuario:contraseña&#10;socks5://usuario:contraseña@host:puerto"></textarea></div></div>` : ''}
		${mode === 'gateway' ? `<div class="group"><div class="item"><input type="text" id="px-gw" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="http://usuario-session-{sesion}:contraseña@gate.proveedor.com:7000"></div></div>
			<p class="hint">Ejemplos (cambia usuario y contraseña por los tuyos):<br>Decodo/Smartproxy: <code>http://user-USUARIO-country-mx-session-{sesion}-sessionduration-1440:CLAVE@gate.decodo.com:7000</code><br>Bright Data: <code>http://brd-customer-ID-zone-ZONA-country-mx-session-{sesion}:CLAVE@brd.superproxy.io:33335</code><br>IPRoyal: <code>http://USUARIO:CLAVE_country-mx_session-{sesion}_lifetime-24h@geo.iproyal.com:12321</code></p>` : ''}
		${mode !== 'off' ? `<div class="group"><div class="item"><span class="grow">Si ningún proxy funciona, conectar sin proxy<small>Así el número no se queda desconectado mientras se arregla</small></span><label class="switch"><input type="checkbox" switch id="px-fallback" ${st.fallback ? 'checked' : ''}><i></i></label></div></div>` : ''}
		<div class="pad"><button class="btn primary" data-act="px-save">${mode === 'off' ? 'Guardar' : 'Guardar y probar'}</button></div>
		${st.warnings.length ? `<div class="wu-caution" style="margin-top:4px">${st.warnings.map(w => `⚠️ ${esc(w)}`).join('<br>')}</div>` : ''}
		${st.mode === 'list' && st.list.length ? `<div class="section">Tus proxies (${st.list.length})${st.checking ? ' · probando…' : ''}</div>
			<div class="group">${st.list.map(p => `<div class="item" style="align-items:flex-start"><span class="grow">${esc(p.label)}<small>${state(p.check)}${where(p.check) ? ` · ${where(p.check)}` : ''}</small>${p.used.length ? `<small>Lo usa: ${p.used.map(esc).join(', ')}</small>` : '<small>Libre</small>'}</span></div>`).join('')}
			<button class="btn" data-act="px-check" ${st.checking ? 'disabled' : ''}>🔄 Probar ahora</button></div>` : ''}
		${st.mode !== 'off' ? `<div class="section">Tus números</div>
			<div class="group">${st.accounts.map(a => `<a class="item" href="#/account/${a.id}"><span class="grow">${esc(a.name)}<small>${a.mode === 'manual' ? `A mano · ${esc(a.proxy || '')}` : a.mode === 'none' ? 'Sin proxy (lo sacaste del automático)' : a.proxy ? `Automático · ${esc(a.proxy)}${where(a.check) ? ` · ${where(a.check)}` : ''}` : 'Automático · esperando proxy'}</small></span>${a.check ? (a.check.ok ? '✅' : '❌') : ''}${IC.chevron}</a>`).join('')}</div>
			<p class="hint">Un número con proxy puesto a mano no se toca. Al activar el modo automático los números se reconectan uno por uno (20–40 s entre cada uno) para no moverlos todos al mismo tiempo. Una conexión que ya funciona por su proxy no se corta.</p>` : ''}
		<p class="hint">Lo ideal: un proxy <b>residencial o móvil de México</b> por número. No uses proxies gratuitos: sus IPs ya están quemadas y dañan a tus números.</p>`)
	const ta = $('#px-list'); if (ta) ta.value = S.pxDraftList ?? st.listText
	const gw = $('#px-gw'); if (gw) gw.value = S.pxDraftGw ?? st.gateway
	if (ta) ta.oninput = () => { S.pxDraftList = ta.value }
	if (gw) gw.oninput = () => { S.pxDraftGw = gw.value }
	clearTimeout(S.pxTimer)
	if (st.checking) S.pxTimer = setTimeout(() => { if ($('#px-page')) loadProxies() }, 3000)
}

// ---------- Proxy de un número ----------
function openProxy(id) {
	const a = account(id)
	sheet(`Proxy de ${a?.name || '#' + id}`, `
		<p class="hint" style="padding-top:12px">Con un proxy, este número se conecta a WhatsApp desde otra IP y no desde la del servidor que comparten todos tus números. Lo ideal es un proxy <b>residencial o móvil de México</b>, uno distinto para cada número. ${a?.proxy ? `Ahora sale por <b>${esc(a.proxy)}</b>.` : ''}</p>
		<div class="group" style="margin-top:10px"><div class="item"><input type="text" id="px-url" placeholder="http://usuario:contraseña@host:puerto" autocomplete="off" autocapitalize="off" spellcheck="false"></div></div>
		<p class="hint">También acepta https:// y socks5://. Al guardar, el número se reconecta por el proxy. Si el proxy falla, el número se queda desconectado hasta que lo corrijas o lo quites.</p>
		<div class="pad"><button class="btn primary" id="px-save">Guardar a mano</button>
			<button class="btn" id="px-auto" style="margin-top:8px">🌐 Usar proxies automáticos</button>
			<button class="btn danger" id="px-clear" style="margin-top:8px">Sin proxy</button></div>`, el => {
		const save = async proxy => {
			try {
				const info = await api('PATCH', `/accounts/${id}`, { proxy })
				S.accounts = S.accounts.map(x => (x.id === id ? { ...x, ...info } : x))
				closeSheet(); toast(proxy === 'auto' ? 'Proxies automáticos: reconectando…' : proxy ? 'Proxy guardado: reconectando…' : 'Sin proxy: reconectando…'); render()
			} catch (e) { toast(e.message) }
		}
		$('#px-save', el).onclick = () => { const v = $('#px-url', el).value.trim(); if (!v) return toast('Escribe el proxy'); save(v) }
		$('#px-auto', el).onclick = () => save('auto')
		$('#px-clear', el).onclick = () => save('')
	})
}

// ---------- Ficha de un número en el calentamiento ----------
async function openWarmupDetail(id) {
	const have = known(`/warmup/number/${id}`)
	sheet(have?.name || account(id)?.name || 'Ficha', have ? '' : WAIT)
	$('#sheet .sheet').classList.add('full')
	if (have) drawWarmupDetail(id, have, $('#sheet .sheet-body'))
	await loadWarmupDetail(id, !have)
}
async function loadWarmupDetail(id, first) {
	const body = $('#sheet .sheet-body')
	try { const d = await fetchLast(`/warmup/number/${id}`); if (body?.isConnected) drawWarmupDetail(id, d, body) } catch (e) { if (first && body) body.innerHTML = `<p class="hint">${esc(e.message)}</p>` }
}
function drawWarmupDetail(id, d, body) {
	const title = $('#sheet .sheet-bar h1'); if (title) title.textContent = d.name
	const rels = S.warmup?.rels || {}
	const m = d.maturity || { score: 0, label: '—' }
	const max = Math.max(1, ...d.days.map(x => Math.max(x.sent + x.received, x.campaign)))
	const dayL = t => new Date(t).toLocaleDateString('es-MX', { weekday: 'narrow' })
	const chart = `<div class="wu-days">${d.days.map(x => `<div title="${new Date(x.day).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric' })}: ${x.sent} enviados, ${x.received} recibidos, ${x.campaign} de masivos">
		<div class="bars"><i class="s" style="height:${Math.round(x.sent / max * 70)}px"></i><i class="r" style="height:${Math.round(x.received / max * 70)}px"></i><i class="c" style="height:${Math.round(x.campaign / max * 70)}px"></i></div><span>${dayL(x.day)}</span></div>`).join('')}</div>
		<div class="wu-legend"><span><i style="background:var(--accent)"></i>Charla enviada</span><span><i style="background:color-mix(in srgb, var(--accent) 40%, transparent)"></i>Recibida</span><span><i style="background:#0A84FF"></i>Masivos</span></div>`
	const pMax = Math.max(1, ...d.plan.map(x => x.target))
	const plan = d.plan.length ? `<div class="wu-days plan">${d.plan.map(x => `<div title="${x.target} mensajes"><div class="bars"><i class="s" style="height:${Math.round(x.target / pMax * 50)}px;opacity:.65"></i></div><b>${x.target}</b><span>${dayL(x.day)}</span></div>`).join('')}</div>` : '<p class="hint">El plan aparece con el modo automático.</p>'
	const q = d.quality.slice(-10).map(x => ({ ok: '✅', slow: '🐢', fail: '❌' })[x] || '•').join(' ')
	const nm = id2 => esc(account(id2)?.name || '#' + id2)
	const sea = d.seasoned || {}
	const seaVal = sea.value === 1 ? '1' : sea.value === 0 ? '0' : ''
	const sagas = (d.sagas || []).map(x => `<div class="item"><span class="grow" style="font-size:15px">${esc(x.label)}<small>Desde ${new Date(x.since).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric' })}${x.knownBy ? ` · ya lo sabe${x.knownBy > 1 ? 'n' : ''} ${x.knownBy} de tus números` : ' · aún no se lo cuenta a nadie'}</small></span></div>`).join('')
	patch(body, `
		<div class="ci-head" style="padding-bottom:8px">
			${d.express?.on && account(id) ? `<span class="xp-face big">${ring(xpPct(d.express))}${face(account(id))}</span>` : `<span class="wu-ph" style="width:56px;height:56px;font-size:24px;background:${PHASE_COLOR[d.phase]}">${d.phase + 1}</span>`}
			<h2 style="margin-top:10px">${esc(d.name)}</h2>
			<div class="ci-push">Fase ${d.phase + 1} de 5 · ${esc(d.phaseLabel || '')}${d.persona ? ` · se presenta como ${esc(d.persona.first)}` : ''}</div>
			<div class="ci-push" style="margin-top:6px">Madurez <b>${m.score}/100</b> · ${d.express?.on ? `listo para masivos ${xpEta(d.express)}` : d.etaDays ? `listo para masivos en ~${plural(d.etaDays, 'día', 'días')}` : '✅ listo para masivos'}</div>
		</div>
		${d.express?.on ? `<div class="section">Arranque exprés</div><div class="group">${xpGoals(d.express)}<button class="btn danger" data-act="warmup-xp" data-val="${id}:0">Detener</button></div>`
			: d.canExpress ? `<div class="group"><button class="btn" data-act="warmup-xp" data-val="${id}:1">⚡ Calentar ya</button></div><p class="hint">Platica con todos tus números a la vez hasta quedar listo, en cerca de una hora.</p>`
			: d.express?.why ? `<div class="group"><div class="item"><span class="grow" style="font-size:15px">Arranque exprés en pausa<small>${esc(d.express.why)}</small></span></div></div>` : ''}
		<div class="group">
			<div class="item kv"><span class="grow">Hoy</span><span class="muted">${d.sentToday} de ${d.target} mensajes</span></div>
			${d.peersToday != null ? `<div class="item kv"><span class="grow">Hoy ha platicado con</span><span class="muted">${d.peersToday} de tus números</span></div>` : ''}
			<div class="item kv"><span class="grow">Días vinculado</span><span class="muted">${sea.on && d.linkedDays != null ? `${d.linkedDays} · cuenta como ${d.ageDays}+ por su historia` : d.ageDays}</span></div>
			<label class="item"><span class="grow">Número con historia<small>${sea.on ? 'Ya se usaba antes de vincularlo: se trata como maduro desde el principio' : 'Número nuevo: madura poco a poco'}</small></span>
				<select id="wd-seasoned"><option value=""${seaVal === '' ? ' selected' : ''}>Automático (${sea.detected ? 'sí' : 'no'})</option><option value="1"${seaVal === '1' ? ' selected' : ''}>Sí</option><option value="0"${seaVal === '0' ? ' selected' : ''}>No</option></select>
			</label>
			${d.streak ? `<div class="item kv"><span class="grow">Racha sana</span><span class="muted">🔥 ${d.streak} día(s)</span></div>` : ''}
			${d.zoneShift ? `<div class="item kv"><span class="grow">Horario por su lada</span><span class="muted">${d.zoneShift > 0 ? '+' : ''}${d.zoneShift} h que la Ciudad de México</span></div>` : ''}
			${d.phaseNext ? `<div class="item kv"><span class="grow">Siguiente fase</span><span class="muted">${esc(d.phaseNext)}</span></div>` : ''}
		</div>
		${d.fast ? `<div class="section">Arranque rápido</div><div class="group">
			<div class="item"><span class="grow" style="font-size:15px">${d.fast.on ? '🚀 Activo: tus números le escriben seguido y él contesta. Adelanta fases (día 2 y día 5) y queda listo para masivos desde el día 10.' : `🐢 Va a ritmo normal: ${esc(d.fast.why || 'aún no cumple')}. Pasa de fase los días 3 y 7, y queda listo el día 14.`}</span></div>
			${d.fast.checks.map(c => `<div class="item"><span style="width:22px;text-align:center">${c.ok ? '✅' : '⬜️'}</span><span class="grow" style="font-size:15px">${esc(c.text)}</span></div>`).join('')}
		</div>` : ''}
		${d.constancy ? `<div class="section">Constancia (últimos 7 días)</div><div class="group">
			<div class="item kv"><span class="grow">Horas del día en que escribe</span><span class="muted" style="color:${constColor(d.constancy.activePct)}">${d.constancy.activeHours} de ${d.constancy.hours} (${d.constancy.activePct}%)</span></div>
			<div class="item kv"><span class="grow">Chats distintos por hora</span><span class="muted">${d.constancy.chatsPerHour}</span></div>
			<div class="item kv"><span class="grow">Su hueco más largo sin escribir</span><span class="muted">${fmtGap(d.constancy.gapMin)}</span></div>
			<div class="item kv"><span class="grow">Al día</span><span class="muted">${d.constancy.perDay} mensajes · ${d.constancy.chatsPerDay} chats${d.constancy.campPerDay ? ` · ${d.constancy.campPerDay} masivos` : ''}</span></div>
		</div>` : ''}
		${d.life ? `<div class="section">Su vida (de eso platica)</div><div class="group"><div class="item"><span class="grow" style="font-size:15px">${esc(d.life)}</span></div>${sagas}</div>` : ''}
		<div class="section">Últimos 14 días</div>
		<div class="group"><div class="item" style="display:block">${chart}</div></div>
		<div class="section">Plan de los próximos 7 días (si sigue sano)</div>
		<div class="group"><div class="item" style="display:block">${plan}</div></div>
		<div class="section">Con quién platica (7 días)</div>
		<div class="group">${d.partners.length ? d.partners.slice(0, 12).map(p => `<div class="item"><i class="dot" style="width:10px;height:10px;border-radius:50%;background:${rels[p.rel]?.color || '#999'}"></i><span class="grow">${esc(p.name)}<small>${rels[p.rel]?.label || ''}</small></span><span class="muted">${p.n}</span></div>`).join('') : '<div class="item"><span class="grow muted">Aún no platica con nadie</span></div>'}</div>
		${d.mentors.length || d.autoMentors.length ? `<div class="section">Padrinos</div><div class="group"><div class="item"><span class="grow">${(d.mentors.length ? d.mentors : d.autoMentors).map(nm).join(', ')}<small>${d.mentors.length ? 'Elegidos por ti' : 'Automáticos mientras es nuevo'}</small></span></div></div>` : ''}
		${d.groups.length ? `<div class="section">Grupos</div><div class="group">${d.groups.map(g => `<div class="item"><span class="grow">${({ familia: '🏡', trabajo: '💼', amigos: '🍻' })[g.kind] || '👥'} ${esc(g.subject)}</span><span class="muted">${g.members}</span></div>`).join('')}</div>` : ''}
		<div class="section">Pruebas de entrega recientes</div>
		<div class="group"><div class="item"><span class="grow" style="letter-spacing:2px">${q || '<span class="muted" style="letter-spacing:0">Aún no hay</span>'}</span></div></div>
		${d.events.length ? `<div class="group">${fold('wd-log', 'Bitácora del número', `${d.events[0].icon} ${esc(d.events[0].text)}`, d.events.map(e => logRow(e.icon, esc(e.text), esc(timeLabel(e.at)))).join(''), { n: d.events.length, cls: 'one' })}</div>` : ''}`)
	const se = $('#wd-seasoned', body)
	if (se) se.onchange = async () => {
		try {
			await api('POST', `/warmup/number/${id}/seasoned`, { value: se.value === '' ? null : se.value === '1' })
			toast(se.value === '1' ? 'Se trata como número con historia 📱' : se.value === '0' ? 'Se trata como número nuevo' : 'En automático')
			loadWarmupDetail(id)
		} catch (e) { toast(e.message) }
	}
}

// ---------- Padrinos del calentamiento ----------
function openMentors(id) {
	const st = S.warmup || {}
	const me = account(id)
	const current = new Set(((st.mentors || {})[id] || []).map(Number))
	const mat = n => (st.numbers || []).find(x => x.id === n)?.maturity
	const others = S.accounts.filter(a => a.id !== id && a.kind !== 'cloud' && a.phone)
		.sort((a, b) => (mat(b.id)?.score ?? -1) - (mat(a.id)?.score ?? -1))
	sheet(`Padrinos de ${me?.name || '#' + id}`, `
		<p class="hint" style="padding-top:12px">Elige qué números (de preferencia maduros) platican con <b>${esc(me?.name || '')}</b>. Platica con sus padrinos bastante más seguido, pero también con todos tus demás números, todos los días. Los padrinos siguen platicando con todos.</p>
		<div class="group" style="margin-top:10px">${others.map(a => {
			const m = mat(a.id)
			return `<label class="item"><input type="checkbox" class="mt-cb" value="${a.id}"${current.has(a.id) ? ' checked' : ''}><span class="grow">${esc(a.name)}<small>${m ? `Madurez ${m.score}/100 · ${m.label}` : 'Sin conexión ahora'}</small></span></label>`
		}).join('') || '<div class="item"><span class="grow muted">No hay otros números</span></div>'}</div>
		<div class="pad"><button class="btn primary" id="mt-save">Guardar</button>${current.size ? '<button class="btn danger" id="mt-clear" style="margin-top:8px">Quitar padrinos</button>' : ''}</div>`, el => {
		const save = async list => {
			try {
				const mentors = { ...(st.mentors || {}), [id]: list }
				renderWarmupBox(await api('POST', '/warmup', { mentors }))
				closeSheet()
				toast(list.length ? 'Padrinos guardados 🤝' : 'Padrinos quitados')
			} catch (e) { toast(e.message) }
		}
		$('#mt-save', el).onclick = () => save([...el.querySelectorAll('.mt-cb:checked')].map(c => Number(c.value)))
		const clr = $('#mt-clear', el); if (clr) clr.onclick = () => save([])
	})
}

// ---------- Preparar un número para un masivo ----------
function openPrep(id) {
	const st = S.warmup || {}
	const cur = (st.prep || {})[id]
	const d = new Date(cur || Date.now() + 4 * 864e5)
	const val = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
	sheet(`Preparar ${account(id)?.name || '#' + id}`, `
		<p class="hint" style="padding-top:12px">Elige el día en que vas a usar este número en un masivo. Los 5 días previos el calentamiento sube su actividad poco a poco (hasta casi el doble) y los 2 días siguientes le da charla extra para recuperarse.</p>
		<div class="group" style="margin-top:10px"><div class="item"><span class="grow">Fecha del masivo</span><input type="date" id="pp-date" value="${val}"></div></div>
		<div class="pad"><button class="btn primary" id="pp-save">Guardar</button>${cur ? '<button class="btn danger" id="pp-clear" style="margin-top:8px">Quitar fecha</button>' : ''}</div>`, el => {
		const save = async at => {
			try {
				const prep = { ...(st.prep || {}) }
				if (at) prep[id] = at; else delete prep[id]
				renderWarmupBox(await api('POST', '/warmup', { prep }))
				closeSheet()
				toast(at ? 'Fecha guardada 📅' : 'Fecha quitada')
			} catch (e) { toast(e.message) }
		}
		$('#pp-save', el).onclick = () => {
			const v = $('#pp-date', el).value
			if (!v) return toast('Elige la fecha')
			const [y, m, dd] = v.split('-').map(Number)
			const at = new Date(y, m - 1, dd, 10).getTime()
			if (at < Date.now() - 864e5) return toast('Elige una fecha de hoy en adelante')
			save(at)
		}
		const clr = $('#pp-clear', el); if (clr) clr.onclick = () => save(null)
	})
}

// ---------- Info. del contacto ----------
// Promesas de pago: las de la hoja de pagos (se marcan aquí y se anotan en la hoja) y las que la app detectó en el chat
const PROMISE_TAG = { pending: ['Pendiente', '#FF9500'], kept: ['Cumplida', '#25D366'], broken: ['Incumplida', '#D9480F'], replaced: ['Reprogramada', '#8E8E93'], late: ['Sin marcar', '#8E8E93'] }
const mxDay = ts => fmtDate(ts, 'en-CA', { timeZone: 'America/Mexico_City' })
const dayGap = (a, b) => Math.abs(Date.parse(a + 'T12:00:00Z') - Date.parse(b + 'T12:00:00Z')) / 864e5
const pesos = n => '$' + Number(n).toLocaleString('es-MX', { maximumFractionDigits: 2 })
function ciPromisesHTML(chatList, sh) {
	const list = sh?.promises || []
	const today = mxDay(Date.now())
	const stateOf = p => p.state === 'paid' ? 'kept' : p.state === 'broken' ? 'broken' : p.date < today ? 'late' : 'pending'
	// Las que la app detectó en el chat y ya están en tu hoja (misma fecha ±1 día) no se repiten
	const chat = chatList.filter(p => !list.some(s => dayGap(s.date, mxDay(p.at)) <= 1))
	const all = [...list.map(stateOf), ...chat.map(p => p.status)]
	const kept = all.filter(s => s === 'kept').length, broken = all.filter(s => s === 'broken').length, pending = all.filter(s => s === 'pending' || s === 'late').length
	const day = ymd => new Date(ymd + 'T12:00:00Z').toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
	const tag = st => `<span class="tag solid" style="--c:${PROMISE_TAG[st]?.[1] || '#8E8E93'}">${PROMISE_TAG[st]?.[0] || esc(st)}</span>`
	const SEG = [['paid', 'Pagó'], ['broken', 'No pagó'], ['pending', 'Pendiente']]
	const sheetRows = list.map(p => {
		const next = p.sends.filter(s => s.at && !s.done).map(s => sendWhen(s.at, p.zone))
		const paid = p.paidAmount != null && p.paidAmount !== p.amount ? `💵 Pagó ${pesos(p.paidAmount)}${p.amount ? ' de ' + pesos(p.amount) : ''}` : ''
		const sub = ['📊 De tu hoja', paid, p.pendingEdit ? '⏳ anotándolo en tu hoja' : '', next.length ? `${p.duda ? 'detenido:' : '📤'} ${next.join(' · ')}` : ''].filter(Boolean).join(' · ')
		return `<div class="sp-cell"><div class="item"><span class="grow">${p.amount ? `<b>${pesos(p.amount)}</b> · ` : ''}${day(p.date)}<small>${esc(sub)}</small>${p.duda ? `<small>Es de ${esc(titleName(p.name))}</small>${dudaHtml(p)}` : ''}</span>${tag(stateOf(p))}</div>${p.duda && canSend(p) ? `
			<button class="sp-ok" data-act="sh-ok" data-val="${esc(p.key)}">Sí es su celular</button>` : ''}
			<div class="sp-seg"><div class="seg" role="group" aria-label="¿Pagó?">${SEG.map(([st, t]) => `<button class="seg-btn${p.state === st ? ' on' : ''}" data-act="${st === 'paid' ? 'sp-paid' : 'sp-set'}" data-val="${st === 'paid' ? '' : st + '@@'}${esc(p.key)}"${p.state === st ? ' aria-pressed="true"' : ''}>${t}</button>`).join('')}</div></div>
			${paidEditor(p, true)}</div>`
	}).join('')
	const chatRows = chat.slice(0, 6).map(p => `<div class="item"><span class="grow">${p.amount ? `<b>${pesos(p.amount)}</b> · ` : ''}${esc(new Date(p.at).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }))}<small>💬 ${esc((p.text || '').slice(0, 90))}</small></span>${tag(p.status)}</div>`).join('')
	return `<div class="section">Promesas de pago</div>
		<div class="group">${all.length ? `<div class="item"><span class="grow ci-stats"><b style="color:#25D366">${kept}</b> cumplida${kept === 1 ? '' : 's'} · <b style="color:#D9480F">${broken}</b> incumplida${broken === 1 ? '' : 's'} · <b style="color:#FF9500">${pending}</b> pendiente${pending === 1 ? '' : 's'}</span></div>${sheetRows}${chatRows}`
			: '<div class="item"><span class="grow muted">Sin promesas registradas</span></div>'}</div>
		${list.length ? (sh.version >= 3 ? '<p class="hint">Marca si pagó (y cuánto) y se anota solo en tu hoja de Google, en menos de un minuto.</p>'
			: '<p class="hint">⚠️ Lo que marques aquí cambia en la app, pero para que también se anote en tu hoja, actualiza su código: Ajustes › Hoja de pagos › Copiar código, pégalo en Apps Script y vuelve a ejecutar «conectar».</p>') : ''}`
}
// «¿Cuánto pagó?»: lo prometido ya escrito; si pagó otra cantidad, se cambia
function paidEditor(p, hidden) {
	const v = p.paidAmount ?? p.amount
	return `<div class="sp-pay"${hidden ? ' hidden' : ''}>${hidden ? '<span class="sp-pay-q">¿Cuánto pagó?</span>' : ''}<span class="sp-amt-wrap">$<input class="sp-amt" type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" aria-label="Cuánto pagó" value="${v ? esc(String(v)) : ''}" placeholder="0"></span><button class="sp-save" data-act="sp-paid-save" data-val="${esc(p.key)}">Guardar</button></div>`
}
async function savePaid(box, key) {
	const raw = box?.querySelector('.sp-amt')?.value || ''
	const amount = Number(raw.replace(/[$,\s]/g, ''))
	if (!(amount > 0)) { toast('Escribe cuánto pagó'); box?.querySelector('.sp-amt')?.focus(); return }
	try {
		const r = await api('POST', `/sheet/promises/${enc(key)}/status`, { status: 'paid', amount })
		const p = r.promise
		const old = r.version < 3 && p.paidAmount != null && p.paidAmount !== p.amount
		toast(old ? `Pagó ${pesos(amount)}: guardado en la app. Para que se anote en tu hoja, actualiza su código (Ajustes › Hoja de pagos)`
			: `Pagó ${pesos(amount)}${p.pendingEdit ? ': se anota en tu hoja en menos de un minuto' : ''}`, 6000)
		if (box?.closest('#sheet') && !$('#ci-prom')) closeSheet()
		refreshCiPromises()
		if (route().name === 'sheet') loadSheet()
		loadTodaySoon()
	} catch (err) { toast(err.message) }
}
async function refreshCiPromises() {
	const key = S.active
	if (!key || !$('#ci-prom')) return
	try {
		const sh = await api('GET', `/sheet/for/${enc(key)}`)
		const box = $('#ci-prom')
		if (!box || S.active !== key) return
		S.ciSheet = sh
		if (INFO.has(key)) INFO.get(key).sh = sh
		patch(box, ciPromisesHTML(sh.chat || [], sh))
	} catch {}
}

// Lo de cada cliente se trae al abrir su chat (solo lo ya guardado en el servidor, sin preguntarle a WhatsApp): al tocar
// su nombre la ficha abre completa
const INFO = new Map()
async function loadInfo(key, quick) {
	const [info, sh] = await Promise.all([api('GET', `/conversations/${enc(key)}/info${quick ? '?quick=1' : ''}`), api('GET', `/sheet/for/${enc(key)}`).catch(() => null)])
	INFO.delete(key)
	INFO.set(key, { info, sh })
	if (INFO.size > 60) INFO.delete(INFO.keys().next().value)
	return INFO.get(key)
}
function warmInfo(key) {
	setTimeout(() => { if (S.active === key && !INFO.has(key) && document.visibilityState === 'visible' && !S.nav) loadInfo(key, true).catch(() => {}) }, 1200)
}
async function openContactInfo() {
	const key = S.active
	if (!key) return
	const have = INFO.get(key)
	sheet('Info. del contacto', '')
	const body = $('#sheet .sheet-body')
	$('#sheet .sheet').classList.add('full')
	drawContactInfo(key, have, body)
	try {
		const got = await loadInfo(key)
		if (body.isConnected && S.active === key) drawContactInfo(key, got, body)
	} catch (e) { if (!have && body.isConnected) $('#ci-rest', body).innerHTML = `<p class="hint">${esc(e.message)}</p>` }
}
function drawContactInfo(key, have, body) {
	const cc = conv(key) || {}, { sh } = have || {}
	const info = have?.info || { accountId: accOf(key), phone: jidOf(key).split('@')[0] }
	if (have) S.ciSheet = sh
	const title = cc.name || info.name || fmtPhone(info.phone)
	const btn = (act, icon, text, val = '', href = '') => href
		? `<a class="ci-btn" href="${href}">${icon}<span>${text}</span></a>`
		: `<button class="ci-btn" data-act="${act}"${val ? ` data-val="${esc(val)}"` : ''}>${icon}<span>${text}</span></button>`
	patch(body, `
		<div class="ci-head">
			<div class="avatar ci-avatar ${tint(key)}">${cc.isGroup ? PH_GROUP : PH_PERSON}${cc.hasAvatar || info.picture ? `<img src="${avatarURL({ key })}" alt="" data-act="view-img" onerror="this.remove()">` : ''}</div>
			<h2>${esc(title)}</h2>
			${title !== fmtPhone(info.phone) ? `<div class="ci-phone">${esc(fmtPhone(info.phone))}</div>` : ''}
			${info.pushName && info.pushName !== title ? `<div class="ci-push">~${esc(info.pushName)}</div>` : ''}
			<div class="ci-btns">
				${btn('', IC.call, 'Llamar', '', 'tel:+' + info.phone)}
				${btn('ci-copy', IC.copy, 'Copiar', info.phone)}
				${btn('labels', IC.tag, 'Etiquetas')}
				${btn('note', IC.note, 'Nota')}
				${btn('reminder', IC.clock, 'Recordar')}
			</div>
		</div>
		<div id="ci-rest">${have ? ciRest(key, cc, info, sh) : WAIT}</div>`)
}
function ciRest(key, cc, info, sh) {
	const date = ts => ts ? new Date(ts).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
	const ago = ts => { if (!ts) return '—'; const d = Math.floor((Date.now() - ts) / 864e5); return d <= 0 ? 'hoy' : d === 1 ? 'ayer' : `hace ${d} días` }
	const labels = (cc.labelIds || []).map(label).filter(Boolean)
	const media = info.media || []
	const thumbs = media.filter(m => m.type === 'image' || m.type === 'video').slice(0, 8)
	const docs = media.filter(m => m.type === 'document')
	const others = (info.otherAccounts || []).map(id => accountTag(id)).join(' ')
	return `
		${info.about || info.business ? `<div class="group">
			${info.about ? `<div class="item"><span class="grow"><small>Info.</small>${esc(info.about)}</span></div>` : ''}
			${info.business?.category ? `<div class="item"><span class="grow"><small>Empresa</small>${esc(info.business.category)}${info.business.description ? ' · ' + esc(info.business.description) : ''}</span></div>` : ''}
			${info.business?.email ? `<div class="item"><span class="grow"><small>Correo</small>${esc(info.business.email)}</span></div>` : ''}
			${info.business?.address ? `<div class="item"><span class="grow"><small>Dirección</small>${esc(info.business.address)}</span></div>` : ''}
		</div>` : ''}

		<div class="section">Datos del cliente</div>
		<div class="group">${info.clientData
			? info.clientData.data.map(x => `<div class="item"><span class="grow"><small>${esc(x.k)}</small>${esc(fmtClientValue(x.k, x.v))}</span></div>`).join('')
				+ `<button class="btn" data-act="client-excel">Actualizar con otro Excel</button>`
			: `<div class="item"><span class="grow muted">Sin datos de este cliente</span></div><button class="btn" data-act="client-excel">Cargar Excel de clientes</button>`}</div>
		${info.clientData ? `<p class="hint">De «${esc(info.clientData.source || 'Excel')}» · ${date(info.clientData.updatedAt)}</p>` : '<p class="hint">Sube un Excel con una columna de teléfono y las que quieras (nombre completo, saldo, folio…). Aquí aparecen los datos del cliente que coincida con este número.</p>'}

		<div class="group">
			<div class="item ci-link"><span class="ci-ic">${IC.image}</span><span class="grow">Archivos, enlaces y documentos</span><span class="muted">${media.length + (info.stats.links || 0)}</span></div>
			${thumbs.length ? `<div class="ci-grid">${thumbs.map(m => `<button class="ci-thumb" data-act="ci-media" data-val="${esc(m.id)}|${m.type}">${m.type === 'image' ? `<img src="${mediaURL({ accountId: info.accountId, id: m.id, type: m.type }, true)}" loading="lazy" alt="" onerror="this.remove()">` : `<img src="${mediaURL({ accountId: info.accountId, id: m.id, type: m.type }, true)}" loading="lazy" alt="" onerror="this.remove()"><i>${IC.play}</i>`}</button>`).join('')}</div>` : ''}
			${docs.slice(0, 5).map(m => `<button class="item ci-doc" data-act="ci-media" data-val="${esc(m.id)}|document"><span class="ci-ic">${IC.doc}</span><span class="grow">${esc(m.fileName || 'Documento')}<small>${date(m.ts)}</small></span></button>`).join('')}
		</div>

		<div class="section">Etiquetas</div>
		<div class="group"><button class="item" data-act="labels"><span class="grow ci-tags">${labels.length ? labels.map(l => `<span class="tag solid" style="--c:${esc(l.color)}">${esc(l.name)}</span>`).join('') : '<span class="muted">Sin etiquetas</span>'}</span>${IC.chevron}</button></div>

		<div class="section">Nota</div>
		<div class="group"><button class="item" data-act="note"><span class="grow ci-note">${cc.note ? esc(cc.note) : '<span class="muted">Agregar nota</span>'}</span>${IC.chevron}</button></div>

		<div id="ci-prom">${ciPromisesHTML(sh?.chat ?? info.promises ?? [], sh)}</div>

		${info.reminders.length ? `<div class="section">Recordatorios</div><div class="group">${info.reminders.map(r => `<button class="item" data-act="reminder"><span class="grow">${r.hold ? '⚠️' : r.kind === 'send' ? '📤' : '⏰'} ${esc(reminderLabel(r.at))}${r.hold ? ' · detenido, revisa su celular' : r.kind === 'send' ? ' · se le enviará' : ''}<small>${esc(r.text || '')}</small></span></button>`).join('')}</div>` : ''}

		<div class="section">Actividad</div>
		<div class="group">
			<div class="item kv"><span class="grow">Primer mensaje</span><span class="muted">${date(info.stats.first)}</span></div>
			<div class="item kv"><span class="grow">Última respuesta del cliente</span><span class="muted">${ago(info.stats.lastIn)}</span></div>
			<div class="item"><span class="grow">Mensajes</span><span class="muted">${info.stats.sent} enviados · ${info.stats.received} recibidos</span></div>
			<div class="item"><span class="grow">Atendido desde</span><span>${accountTag(info.accountId)}</span></div>
			${others ? `<div class="item"><span class="grow">También escribe a</span><span>${others}</span></div>` : ''}
			${info.campaigns.length ? `<div class="item"><span class="grow">Envíos masivos recibidos<small>${info.campaigns.slice(0, 3).map(x => esc(x.name)).join(', ')}</small></span><span class="muted">${info.campaigns.length}</span></div>` : ''}
		</div>

		<div class="group" style="margin-top:22px">
			<div class="item"><span class="ci-ic">${IC.bell}</span><span class="grow">Silenciar notificaciones</span><label class="switch"><input type="checkbox" switch data-act="ci-mute"${cc.muted ? ' checked' : ''}><i></i></label></div>
			<div class="item"><span class="ci-ic">${IC.ban}</span><span class="grow">BAJA (no enviarle masivos)</span><label class="switch"><input type="checkbox" switch data-act="ci-optout"${info.optedOut ? ' checked' : ''}><i></i></label></div>
		</div>

		<div class="group" style="margin-top:22px">
			<button class="item" data-act="archive-conv"><span class="ci-ic">${cc.archived ? IC.unarchive : IC.archive}</span><span class="grow">${cc.archived ? 'Desarchivar chat' : 'Archivar chat'}</span></button>
			<button class="item danger" data-act="delete-conv"><span class="ci-ic">${IC.trash}</span><span class="grow">Eliminar chat</span></button>
		</div>`
}

// ---------- Notas y recordatorios ----------
function openNote(key = S.active, draft) {
	const c = conv(key)
	sheet('Nota del cliente', `
		<div class="group"><div class="item"><textarea id="nt-text" rows="6" placeholder="Ej. Prometió pagar $500 el viernes. Prefiere que le escriban por la tarde."></textarea></div></div>
		<p class="hint">Solo tú la ves. Aparece arriba del chat y puedes buscarla desde la bandeja.</p>
		<div class="pad"><button class="btn primary" id="nt-save">Guardar nota</button></div>`, el => {
		$('#nt-text', el).value = draft ?? (c?.note || '')
		$('#nt-save', el).onclick = async () => {
			const text = $('#nt-text', el).value, put = x => { if (x) upsertConv(x); if (S.active === key) renderChatHeader(); renderSoon() }
			closeSheet()
			if (c) put({ ...conv(key), note: text.trim() || null })
			// Si no se pudo guardar, se abre otra vez con lo que escribiste
			try { put(await api('PUT', `/conversations/${enc(key)}/note`, { text })) } catch (e) { if (conv(key)) put({ ...conv(key), note: c?.note || null }); toast(e.message); openNote(key, text) }
		}
	})
}

function localInputValue(d) {
	const p = n => String(n).padStart(2, '0')
	return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

async function openReminder(key = S.active) {
	const c = conv(key)
	// Con mala señal se abre sin esperar la lista; lo programado se agrega al llegar
	const asked = api('GET', `/conversations/${enc(key)}/reminders`).catch(() => [])
	const list = await Promise.race([asked, sleep(350)])
	const tomorrow = new Date(Date.now() + 864e5)
	tomorrow.setHours(10, 0, 0, 0)
	const quick = [
		['En 1 hora', Date.now() + 3600000],
		['Mañana 10:00', tomorrow.getTime()],
		['En 3 días', (() => { const d = new Date(tomorrow); d.setDate(d.getDate() + 2); return d.getTime() })()],
		['En 1 semana', (() => { const d = new Date(tomorrow); d.setDate(d.getDate() + 6); return d.getTime() })()]
	]
	// Recordarme a mí, o dejar programado un mensaje que sale solo desde el número de este chat
	let mode = store.get('remMode', 'me') === 'send' ? 'send' : 'me'
	const remRow = r => `<div class="item"><span class="grow">${r.hold ? `⚠️ ${esc(reminderLabel(r.at))} · detenido, revisa su celular` : r.kind === 'send' ? `📤 ${esc(reminderLabel(r.at))} · se le enviará` : `⏰ ${esc(reminderLabel(r.at))}`}${r.source === 'sheet' ? '<small>📊 De tu hoja de pagos (si lo quitas, no se vuelve a poner)</small>' : ''}<small>${esc(r.text || '')}</small></span><button class="icon-btn" data-act="rem-del" data-val="${r.id}" aria-label="${r.kind === 'send' ? 'Cancelar envío' : 'Borrar'}">${IC.trash}</button></div>`
	const pastRow = r => {
		const ok = r.result === 'Enviado', wip = r.result === 'Enviando…'
		const why = String(r.result || '')
		return `<div class="item"><span class="grow">${ok ? '✅' : wip ? '📤' : '⚠️'} ${esc(reminderLabel(r.at))} · ${ok ? 'Enviado' : wip ? 'Enviando…' : 'No se envió'}<small>${esc(ok || wip ? r.text : why.charAt(0).toUpperCase() + why.slice(1))}</small></span></div>`
	}
	const pendingHtml = l => l.some(r => !r.done) ? `<div class="section">Pendientes</div><div class="group">${l.filter(r => !r.done).map(remRow).join('')}</div>` : ''
	const pastHtml = l => l.some(r => r.done) ? `<div class="section">Últimos mensajes programados</div><div class="group">${l.filter(r => r.done).map(pastRow).join('')}</div>` : ''
	// Para quién es: siempre a la vista, para no programárselo a otra persona
	const tel = c?.phone && !c.isGroup ? fmtPhone(c.phone) : '', who = c ? c.isGroup ? convName(c) : personName(c, key) : fmtPhone(jidOf(key).split('@')[0])
	sheet('Recordatorio', `
		<div class="group rm-who"><div class="item">${c ? avatarHtml(c) : ''}<span class="grow">${esc(who)}<small>${tel && tel !== who ? `<span class="nw">${esc(tel)}</span> · ` : ''}desde ${accountTag(accOf(key))}</small></span></div></div>
		${list ? pendingHtml(list) : ''}
		<div class="seg" style="margin:12px 16px 0">
			<button class="seg-btn ${mode === 'me' ? 'on' : ''}" data-rm-mode="me">⏰ Recordarme</button>
			<button class="seg-btn ${mode === 'send' ? 'on' : ''}" data-rm-mode="send">📤 Enviar al cliente</button>
		</div>
		<div class="chips" style="padding:8px 16px">${quick.map(([t, at]) => `<button class="chip" data-rem-at="${at}">${t}</button>`).join('')}</div>
		<div class="group">
			<div class="item"><span class="grow">Fecha y hora</span><input type="datetime-local" id="rm-at" value="${localInputValue(tomorrow)}"></div>
			<div class="item rm-me"><input type="text" id="rm-text" placeholder="Qué hacer (ej. Confirmar pago de $500)"></div>
			<div class="item rm-send"><textarea id="rm-msg" rows="4" placeholder="Mensaje para el cliente (ej. Hola {nombre}, te recuerdo tu pago de hoy)"></textarea></div>
		</div>
		<p class="hint rm-me">Te llega una notificación a la hora elegida, aunque la app esté cerrada.</p>
		<p class="hint rm-send">Sale solo desde ${c ? accountTag(c.accountId) : 'el número de este chat'} a esa hora (de 7:00 a 22:00, hora del cliente). Si en ese momento el número está bloqueado, desvinculado, desconectado o restringido, no se manda, ni después cuando vuelva; te avisa.</p>
		<div class="pad"><button class="btn primary" id="rm-save"></button></div>
		<div id="rm-list">${list ? pastHtml(list) : ''}</div>`, el => {
		if (!list) asked.then(l => { const box = $('#rm-list', el); if (box) box.innerHTML = pendingHtml(l) + pastHtml(l) })
		const setMode = m => {
			mode = m
			store.set('remMode', m)
			el.querySelectorAll('[data-rm-mode]').forEach(b => b.classList.toggle('on', b.dataset.rmMode === m))
			el.querySelectorAll('.rm-me').forEach(x => { x.hidden = m !== 'me' })
			el.querySelectorAll('.rm-send').forEach(x => { x.hidden = m !== 'send' })
			$('#rm-save', el).textContent = m === 'send' ? 'Programar mensaje' : 'Guardar recordatorio'
		}
		el.querySelectorAll('[data-rm-mode]').forEach(b => { b.onclick = () => setMode(b.dataset.rmMode) })
		setMode(mode)
		el.querySelectorAll('[data-rem-at]').forEach(b => {
			b.onclick = () => {
				$('#rm-at', el).value = localInputValue(new Date(Number(b.dataset.remAt)))
				el.querySelectorAll('[data-rem-at]').forEach(x => x.classList.toggle('on', x === b))
			}
		})
		$('#rm-save', el).onclick = async () => {
			const at = new Date($('#rm-at', el).value).getTime()
			if (!at) return toast('Elige la fecha y hora')
			const send = mode === 'send'
			const text = send ? fillReply($('#rm-msg', el).value.trim(), key) : $('#rm-text', el).value
			if (send && !text) return toast('Escribe el mensaje que se le enviará')
			const btn = $('#rm-save', el)
			btn.disabled = true
			try {
				const path = `/conversations/${enc(key)}/reminders`
				let updated = await api('POST', path, { at, text, send })
				if (updated?.ask) {
					// Saluda a alguien que no es el de este chat
					if (!await ask(`¿Programarlo así? ${updated.ask}`, { ok: 'Programar' })) return
					updated = await api('POST', path, { at, text, send, sure: true })
				}
				if (updated) upsertConv(updated)
				closeSheet()
				renderChatHeader()
				toast(send ? `Mensaje programado para ${reminderLabel(at)} 📤` : 'Recordatorio guardado ⏰')
			} catch (e) { toast(e.message, 6000) } finally { btn.disabled = false }
		}
	})
}

// ---------- Respuestas rápidas ----------
function fillReply(text, key = S.active) {
	const c = conv(key)
	const first = (c?.name || '').trim().split(/\s+/)[0] || ''
	return text.replace(/\{nombre\}/gi, first).replace(/\s+([,.!?])/g, '$1').replace(/Hola\s*,/i, 'Hola,')
}

function renderQuickReplies() {
	const pop = $('#qr-pop')
	const ta = $('#text')
	if (!pop || !ta) return
	const v = ta.value
	if (!v.startsWith('/')) { pop.hidden = true; return }
	const q = v.slice(1).toLowerCase()
	const list = S.replies.filter(r => r.title.toLowerCase().includes(q) || r.text.toLowerCase().includes(q)).slice(0, 8)
	pop.innerHTML = list.length
		? list.map(r => `<button class="qr-item" data-act="qr-pick" data-val="${r.id}"><b>${esc(r.title)}</b><small>${esc(fillReply(r.text))}</small></button>`).join('')
		: '<div class="hint">No hay respuestas con ese nombre. Créalas en Ajustes › Respuestas rápidas.</div>'
	pop.hidden = false
}

// Celular: donde iba el micrófono va la bolita de la cuenta (inicial sin «Lic.», «Ing.»…, en su color, y punto rojo si está sin vincular)
function accBtn() {
	const btn = $('#send-btn')
	if (!btn || btn.dataset.mode !== 'acc') return
	const a = account(accOf(S.active))
	btn.textContent = ([...(a?.name || '?').replace(/^(lic|ing|dr|dra|sr|sra|srta|mtro|mtra)\.?\s+/i, '').trim()][0] || '?').toUpperCase()
	btn.style.setProperty('--c', a?.color || '#8E8E93')
	btn.classList.toggle('off', Boolean(a && a.status !== 'connected'))
	btn.setAttribute('aria-label', `Enviando desde ${a?.name || '?'}`)
}

// «Enviando desde» (solo celular): se esconde metiéndose en la bolita de la cuenta y sale de ella (se recuerda)
function toggleFrom(hide) {
	const page = $('#chat-page'), pill = page && $('.composer .from', page)
	if (!pill || isWide()) return
	const min = hide ?? !page.classList.contains('from-min')
	store.set('fromMin', min)
	const btn = $('#send-btn')
	const bump = () => { if (!reduceMotion() && btn?.dataset.mode === 'acc') btn.animate?.([{ transform: 'scale(1)' }, { transform: 'scale(1.14)' }, { transform: 'scale(1)' }], { duration: 280, easing: 'ease-out' }) }
	if (min) {
		if (reduceMotion() || !pill.animate) return page.classList.add('from-min')
		const a = pill.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateX(70px) scale(0.85)', opacity: 0 }], { duration: 190, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' })
		a.onfinish = () => { page.classList.add('from-min'); a.cancel(); bump() }
		return
	}
	page.classList.remove('from-min')
	bump()
	if (pill.animate && !reduceMotion()) pill.animate([{ transform: 'translateX(70px) scale(0.85)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.12)' })
}

function renderFrom() {
	const el = $('#from')
	if (!el) return
	const a = account(accOf(S.active))
	const c = conv(S.active)
	const labels = (c?.labelIds || []).map(label).filter(Boolean).map(l => ` · <span class="sub-lab" style="--c:${esc(l.color)}">${esc(l.name)}</span>`).join('')
	// Desde qué número se le escribe (con el color de la cuenta) y sus etiquetas: abajo, arriba de la barra de escribir
	el.innerHTML = `<span class="sub-acc" style="--c:${esc(a?.color || '#8E8E93')}">${esc(a?.name || '?')}</span>${a && a.status !== 'connected' ? ` <span class="sub-off">· ${statusText(a)}</span>` : ''}${labels}`
	accBtn()
	const hint = $('#hint24')
	if (hint) {
		const closed = a?.kind === 'cloud' && !windowOpen(S.active)
		hint.hidden = !closed
	}
}

// Borradores: lo que escribiste y no enviaste se guarda por chat (en este dispositivo)
const drafts = () => store.get('drafts', {})
function saveDraft(key, text) {
	if (!key) return
	const d = drafts()
	if (text.trim()) d[key] = text.slice(0, 2000); else delete d[key]
	store.set('drafts', d)
}

function renderComposer() {
	const row = $('#compose-row')
	if (S.recorder) {
		row.innerHTML = `
			<button class="round ghost cbtn" data-act="rec-cancel" aria-label="Cancelar">${IC.trash}</button>
			<div class="recording"><span class="rec-dot"></span><span id="rec-time">0:00</span></div>
			<button class="round rec" data-act="rec-send" aria-label="Enviar nota de voz">${IC.sendFill}</button>`
		return
	}
	const prev = $('#text')?.value || drafts()[S.active] || ''
	const isCloud = account(accOf(S.active))?.kind === 'cloud'
	row.innerHTML = `
		<button class="round ghost cbtn" data-act="attach" aria-label="Adjuntar">${IC.plus}</button>
		${isCloud ? `<button class="round ghost cbtn" data-act="tpl-chat" aria-label="Plantilla">${IC.template}</button>` : ''}
		<div class="cap"><textarea id="text" rows="1" aria-label="Mensaje"></textarea><button type="button" class="ai-btn" data-act="ai-assist" aria-label="Pulir mensaje o ver qué contestar" aria-haspopup="dialog" title="Pulir mensaje o ver qué contestar">${IC.sparkle}</button></div>
		<button class="round ghost cbtn cam" id="cam-btn" data-act="camera" aria-label="Cámara">${IC.cameraW}</button>
		<button class="round mic" id="send-btn" data-act="send" aria-label="Enviar">${IC.micF}</button>`
	const ta = $('#text')
	ta.value = prev
	const sync = () => {
		ta.style.height = ta.value ? 'auto' : ''
		if (ta.value) ta.style.height = Math.min(ta.scrollHeight, 140) + 'px'
		const btn = $('#send-btn')
		const has = Boolean(ta.value.trim())
		// Sin texto: micrófono en la PC; en el celular la bolita de la cuenta. Con texto: enviar
		const mode = has ? 'send' : isWide() ? 'mic' : 'acc'
		if (btn.dataset.mode !== mode) {
			btn.dataset.mode = mode
			btn.classList.toggle('mic', mode === 'mic')
			btn.classList.toggle('acc', mode === 'acc')
			btn.innerHTML = mode === 'send' ? IC.sendFill : mode === 'mic' ? IC.micF : ''
			if (mode === 'acc') accBtn()
			else { btn.classList.remove('off'); btn.setAttribute('aria-label', mode === 'send' ? 'Enviar' : 'Grabar nota de voz') }
		}
		// Como WhatsApp: al escribir se esconde la cámara
		const cam = $('#cam-btn'); if (cam) cam.hidden = has
	}
	ta.oninput = () => { sync(); renderQuickReplies(); saveDraft(S.active, ta.value); iaCalienta(ta.value) }
	sync()
}

// Mensaje citado (al que se responde): barra de color, quién lo escribió y qué decía
const KIND = { image: '📷 Foto', video: '🎥 Video', audio: '🎤 Nota de voz', document: '📄 Documento', sticker: '🏷️ Sticker', location: '📍 Ubicación' }
const quoteText = q => q.type === 'location' ? KIND.location : (q.type !== 'text' && KIND[q.type] ? KIND[q.type].split(' ')[0] + ' ' : '') + (q.text || (q.type === 'document' && q.file) || (KIND[q.type] || '').replace(/^\S+ /, '') || 'Mensaje')
function quoteWho(q, key) {
	if (q.me) return 'Tú'
	const c = conv(key)
	return c?.isGroup ? q.name || (q.who ? fmtPhone(q.who.split('@')[0]) : 'Mensaje') : personName(c, key)
}
// Cómo se llama el cliente: el nombre guardado, el de su WhatsApp o su número
const personName = (c, key) => c?.savedName || c?.name || (c ? convName(c) : fmtPhone(jidOf(key).split('@')[0]))
const quoteHtml = (q, m) => q ? `<div class="quote ${q.me ? 'mine' : ''}" data-act="jump" data-val="${esc(q.id)}"><span class="q-body"><b>${esc(quoteWho(q, keyOf(m)))}</b><span>${esc(quoteText(q))}</span></span>${q.type === 'image' || q.type === 'sticker' || q.type === 'video' ? `<img src="${mediaURL({ accountId: m.accountId, id: q.id, type: q.type }, true)}" alt="" loading="lazy" onerror="this.remove()">` : ''}</div>` : ''
// Con las medidas de la foto se aparta su lugar desde antes: al cargar no se mueve la conversación
const sized = m => ` style="--ar:${m.w && m.h ? (m.w / m.h).toFixed(4) : 0.75}"`
const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
// Si no hay portada del video (servidor sin ffmpeg), se usa el propio video en pausa
const vidTag = url => `<video src="${esc(url)}#t=0.1" muted playsinline preload="metadata" tabindex="-1"></video>`
function msgContent(m) {
	if (m.deleted) return `<div class="text deleted">${IC.ban}<span>${m.fromMe ? 'Eliminaste este mensaje' : 'Se eliminó este mensaje'}</span></div>`
	const cap = m.text ? `<div class="text">${linkify(m.text)}</div>` : ''
	switch (m.type) {
		case 'image':
			return `<img class="sized${m.w ? '' : ' guess'}"${sized(m)} src="${mediaURL(m, true)}" loading="lazy" decoding="async" data-act="view-media" data-val="${esc(m.id)}" alt="Foto">${cap}`
		case 'sticker':
			return `<img class="sticker" src="${mediaURL(m)}" loading="lazy" alt="Sticker" onerror="this.outerHTML='<span class=&quot;sticker-miss&quot;>🏷️ Sticker</span>'">`
		case 'video':
			return `<div class="vid sized${m.w ? '' : ' guess'}"${sized(m)} data-act="view-media" data-val="${esc(m.id)}">${LOCAL.has(m.id) ? vidTag(mediaURL(m)) : `<img src="${mediaURL(m, true)}" loading="lazy" decoding="async" alt="Video" data-vid="${esc(mediaURL(m))}" onerror="this.outerHTML=vidTag(this.dataset.vid)">`}<span class="vid-play">${IC.play}</span>${m.secs ? `<small>${mmss(m.secs)}</small>` : ''}</div>${cap}`
		case 'audio':
			return voiceHtml(m)
		case 'document':
			return `<a class="doc" href="${mediaURL(m)}" target="_blank" rel="noopener">${IC.doc}<span>${esc(m.fileName || 'Documento')}</span></a>${cap}`
		case 'location': {
			const g = parseLoc(m.text)
			if (!g) return `<div class="text">${linkify(m.text || '')}</div>`
			return `<a class="loc" href="https://www.google.com/maps/search/?api=1&query=${g.lat},${g.lng}" target="_blank" rel="noopener">${mapTiles(g.lat, g.lng, 250, 135)}
				<div class="loc-info">${g.live ? `<b>Ubicación en tiempo real</b><small>${m.fromMe ? 'El punto que mandaste (desde aquí no se actualiza)' : 'Se ve la posición con la que empezó; lo demás solo en su teléfono'}</small>${g.name ? `<small>${esc(g.name)}</small>` : ''}` : `<b>${esc(g.name || 'Ubicación')}</b>${g.address ? `<small>${esc(g.address)}</small>` : ''}`}</div></a>`
		}
		default:
			return `<div class="text">${linkify(m.text || '')}</div>`
	}
}

function dayLabel(d) {
	const start = t => new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime()
	const diff = Math.round((start(new Date()) - start(d)) / 864e5)
	if (diff === 0) return 'Hoy'
	if (diff === 1) return 'Ayer'
	if (diff < 7) return fmtDate(d, 'es', { weekday: 'long' })
	return fmtDate(d, 'es', { weekday: 'short', day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
}

function ticks(status) {
	if (status === 0) return '<span class="fail">No enviado</span>'
	if (status === 1) return `<span class="pend">${IC.clock}</span>`
	if (status === 2) return TICK1
	if (status === 3) return TICK2
	return `<span class="read">${TICK2}</span>`
}

function messageItems() {
	const list = S.msgs[S.active]
	const isGroup = conv(S.active)?.isGroup
	const items = []
	if (S.more[S.active]) items.push({ key: 'older', html: '<button class="more" data-act="older" aria-label="Cargar mensajes anteriores"><i class="spin"></i></button>' })
	if (!list.length) items.push({ key: 'empty', html: '<div class="empty">Escribe el primer mensaje 👋</div>' })
	let lastDay = 0
	const days = list.map(m => dayStart(m.ts))
	for (let i = 0; i < list.length; i++) {
		const m = list[i], prev = list[i - 1], next = list[i + 1], day = days[i]
		// Primera burbuja de un grupo (cambia quién escribe, el número o el día): lleva colita y etiqueta
		const first = !prev || prev.fromMe !== m.fromMe || prev.accountId !== m.accountId || day !== lastDay || (isGroup && !m.fromMe && prev.sender !== m.sender)
		const last = !next || next.fromMe !== m.fromMe || next.accountId !== m.accountId || days[i + 1] !== day || (isGroup && !m.fromMe && next.sender !== m.sender)
		if (day !== lastDay) {
			lastDay = day
			items.push({ key: 'day:' + day, html: `<div class="day">${dayLabel(new Date(m.ts))}</div>` })
		}
		const a = account(m.accountId)
		const time = hhmm(m.ts)
		if (S.unreadAt?.key === S.active && S.unreadAt.id === m.id) items.push({ key: 'unread', html: `<div class="day unread-line">${S.unreadAt.n} ${S.unreadAt.n === 1 ? 'mensaje no leído' : 'mensajes no leídos'}</div>` })
		items.push({
			key: m.accountId + ':' + m.id,
			meta: `${m.edited && !m.deleted ? '<span class="edited">Editado</span>' : ''}${time} ${m.fromMe ? ticks(m.status) : ''}`,
			last,
			incoming: !m.fromMe,
			reacts: reactsHtml(m),
			sending: m.pending && m.type !== 'text',
			html: `<div data-mid="${esc(m.id)}" data-acc="${m.accountId}" class="msg ${m.fromMe ? 'me' : ''} ${first ? 'first' : ''} ${['image', 'video', 'sticker'].includes(m.type) && !m.text ? 'media' : ''}${m.text && ['image', 'video'].includes(m.type) && !m.deleted ? 'media-cap fit' : ''}${m.edited && !m.deleted ? ' was-edited' : ''}" style="--c:${esc(a?.color || '#8E8E93')}">
				${first && isGroup && !m.fromMe ? `<div class="head"><span class="sender">${esc(m.senderName || fmtPhone((m.sender || '').split('@')[0]))}</span></div>` : ''}
				${m.deleted ? '' : quoteHtml(m.quoted, m)}${msgContent(m)}
				${m.fromMe && m.error ? `<div class="err">⚠︎ ${esc(m.error)}</div>` : ''}
				<div class="meta"></div>
			</div>`
		})
	}
	return items
}

// ---------- Asistente: qué pidió el cliente y respuesta sugerida ----------
const INTENT_UI = {
	queja: { tag: '⚠️ Queja', note: 'Responde con cuidado.' },
	baja: { tag: '🚫 Pidió baja', note: 'Sigue en los envíos (la BAJA se pone a mano en su info).' },
	equivocado: { tag: '❓ Número equivocado', note: 'Sigue en los envíos (la BAJA se pone a mano en su info).', reply: /equivocad/i },
	pagado: { tag: '💰 Dice que ya pagó', reply: /comprobante/i, replyIfProof: /gracias/i },
	promesa: { tag: '🤝 Prometió pagar', note: 'Se creó un recordatorio para ese día.', reply: /promesa|compromiso/i },
	seguimiento_pago: { tag: '📅 Seguimiento de pago', note: 'Se creó un recordatorio interno para el mes indicado.' },
	datos_pago: { tag: '🏦 Pide datos de pago', reply: /datos|cuenta|pagar/i },
	negociar: { tag: '💬 Quiere negociar', reply: /opciones|convenio|plan/i },
	se_niega: { tag: '✋ Se niega a pagar', note: 'Explícale el adeudo con calma.' },
	sin_dinero: { tag: '🪙 Dice que no tiene dinero', note: 'Ofrécele pagos en partes.' },
	saldo: { tag: '🧾 Pregunta su saldo', reply: /saldo|adeudo/i },
	molesto: { tag: '😠 Está molesto', note: 'Responde con calma; evita insistir hoy.' }
}
function updateSuggestion() {
	const el = $('#suggest')
	if (!el) return
	const list = S.msgs[S.active] || []
	const last = list[list.length - 1]
	const ui = last && !last.fromMe && last.intent ? INTENT_UI[last.intent] : null
	if (!ui) { el.hidden = true; el.innerHTML = ''; return }
	const re = last.intent === 'pagado' && /comprobante/i.test(last.text || '') ? ui.replyIfProof : ui.reply
	const r = re ? (S.replies || []).find(x => re.test(x.title) || re.test(x.text)) : null
	const html = `<span class="sg-tag">${ui.tag}</span>${ui.note ? `<small>${esc(ui.note)}</small>` : ''}${r ? `<button class="chip" data-act="qr-pick" data-val="${r.id}">💡 ${esc(r.title)}</button>` : ''}<button class="chip" data-act="sg-use">✍️ Qué contestar</button>`
	if (el.innerHTML !== html) el.innerHTML = html
	el.hidden = false
}

// ---------- Menú al mantener presionado (mensajes y chats), como en iPhone ----------
// Lo que presionas se levanta y lo demás se difumina; en computadora sale junto al puntero
const canHover = () => matchMedia('(hover: hover) and (pointer: fine)').matches
function ctxMenu(el, acts, opt = {}) {
	closeSheet(true)
	const pc = Boolean(opt.at) && canHover()
	const bg = document.createElement('div')
	bg.className = `sheet-bg ctx${pc ? ' pc' : ''}`
	bg.id = 'sheet'
	bg.innerHTML = `<div class="ctx-bg"></div>${opt.emojis ? `<div class="ctx-emojis">${opt.emojis.map(e => `<button data-act="react" data-val="${e}" class="${opt.mine === e ? 'on' : ''}">${e}</button>`).join('')}<button class="more" data-act="react-more" aria-label="Más emojis">${IC.plus}</button></div>` : ''}
		<div class="ctx-menu">${opt.note ? `<p>${esc(opt.note)}</p>` : ''}${acts.map(a => `<button class="as-btn ${a.danger ? 'danger' : ''}" data-act="${a.act}"${a.val != null ? ` data-val="${esc(a.val)}"` : ''}><span>${esc(a.text)}</span>${a.icon || ''}</button>`).join('')}</div>`
	// Mientras no levantes el dedo con el que lo abriste, nada se toca por accidente
	let free = !opt.hold
	if (opt.hold) {
		const up = () => setTimeout(() => { free = true }, 90)
		for (const ev of ['touchend', 'touchcancel']) document.addEventListener(ev, up, { once: true, capture: true })
		setTimeout(() => { free = true }, 2500)
	}
	bg.addEventListener('click', e => { if (!free) { e.stopPropagation(); e.preventDefault() } }, true)
	bg.addEventListener('click', e => { if (e.target === bg || e.target.closest('.ctx-bg, .ctx-item')) { e.preventDefault(); e.stopPropagation(); closeSheet() } })
	bg.addEventListener('contextmenu', e => e.preventDefault())
	// Con el teclado abierto el mensaje se toma de donde está y se acomoda ya con toda la pantalla libre
	const was = el.getBoundingClientRect(), W = innerWidth, H = KB.h ? KB.full : window.visualViewport?.height || innerHeight
	let r = was, copy = null
	KB.hide(() => { r = el.getBoundingClientRect() })
	if (!pc) {
		copy = document.createElement('div')
		copy.className = `ctx-item ${opt.cls || ''}`
		copy.appendChild(el.cloneNode(true))
		bg.insertBefore(copy, bg.children[1])
	}
	document.body.appendChild(bg)
	const menu = $('.ctx-menu', bg), emo = $('.ctx-emojis', bg)
	const mh = menu.offsetHeight, mw = menu.offsetWidth, eh = emo ? emo.offsetHeight + 8 : 0, ew = emo?.offsetWidth || 0
	const clampX = (x, w) => Math.max(10, Math.min(W - w - 10, x))
	if (pc) {
		const x = clampX(opt.at.x, Math.max(mw, ew)), y = Math.max(10, Math.min(H - mh - eh - 10, opt.at.y))
		if (emo) Object.assign(emo.style, { left: x + 'px', top: y + 'px' })
		Object.assign(menu.style, { left: x + 'px', top: y + eh + 'px' })
		return bg
	}
	const safeT = 54, safeB = 26, room = H - safeT - safeB - mh - eh - 10
	const h = Math.min(r.height, Math.max(80, room)), right = opt.side === 'right', gap = el.classList.contains('has-react') && h === r.height ? 24 : 10
	const top = Math.max(safeT + eh, Math.min(r.top, H - safeB - mh - gap - h))
	Object.assign(copy.style, { left: r.left + 'px', top: top + 'px', width: r.width + 'px', height: h + 'px' })
	copy.classList.toggle('cut', h < r.height)
	const x = w => clampX(right ? r.right - w : r.left, w) + 'px'
	if (emo) Object.assign(emo.style, { left: x(ew), top: top - eh + 'px', transformOrigin: right ? '100% 100%' : '0 100%' })
	Object.assign(menu.style, { left: x(mw), top: top + h + gap + 'px', transformOrigin: right ? '100% 0' : '0 0' })
	el.style.visibility = 'hidden'
	const move = `translateY(${r.top - top}px)`
	if (!reduceMotion()) copy.animate?.([{ transform: `translateY(${was.top - top}px)` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(0.3, 1.2, 0.4, 1)' })
	bg._closing = () => { if (!reduceMotion()) copy.animate?.([{ transform: 'none' }, { transform: move }], { duration: 230, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' }) }
	bg._closed = () => { el.style.visibility = '' }
	return bg
}

// Mantener presionado un mensaje abre su menú; deslizarlo a la derecha es para responderlo
function bindMsgPress(box) {
	let timer = null, g = null
	const msgOf = el => (S.msgs[S.active] || []).find(x => x.id === el.dataset.mid && String(x.accountId) === el.dataset.acc)
	const open = (el, at, hold) => { const m = msgOf(el); if (m && !m.pending) openMsgMenu(m, el, at, hold) }
	const stop = () => { clearTimeout(timer); timer = null }
	box.addEventListener('touchstart', e => {
		stop(); g = null
		const el = e.target.closest('.msg')
		if (!el || e.touches.length > 1 || e.target.closest('.v-wave')) return
		const t = e.touches[0]
		g = { el, x: t.clientX, y: t.clientY, on: false, dx: 0 }
		if (!e.target.closest('a')) timer = setTimeout(() => { timer = null; g = null; tick(10); open(el, null, true) }, 420)
	}, { passive: true })
	box.addEventListener('touchmove', e => {
		if (!g) return
		const t = e.touches[0], dx = t.clientX - g.x, dy = t.clientY - g.y
		if (Math.abs(dx) > 8 || Math.abs(dy) > 8) stop()
		if (!g.on) {
			if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { g = null; return }
			const m = msgOf(g.el)
			if (dx < 12 || dx < Math.abs(dy) * 1.5 || g.x < 30 || !m || m.deleted || m.pending) return
			g.on = true; g.x = t.clientX; g.m = m
			g.ic = document.createElement('span'); g.ic.className = 'swipe-reply'; g.ic.innerHTML = IC.reply
			g.ic.style.top = g.el.offsetTop + g.el.offsetHeight / 2 - 17 + 'px'
			box.appendChild(g.ic)
		}
		if (e.cancelable) e.preventDefault()
		const d = Math.max(0, t.clientX - g.x), x = d < 72 ? d : 72 + (d - 72) * 0.2, hit = d > 54
		if (hit && !g.hit) tick(8)
		g.hit = hit
		g.dx = x
		g.el.style.transform = `translate3d(${x}px,0,0)`
		g.ic.style.opacity = Math.min(1, x / 50)
		g.ic.style.transform = `translateX(${Math.min(0, x / 2 - 30)}px) scale(${hit ? 1.12 : 0.6 + Math.min(1, x / 54) * 0.4})`
	}, { passive: false })
	const end = () => {
		stop()
		const s = g; g = null
		if (!s?.on) return
		s.el.style.transform = ''
		s.ic.remove()
		if (!reduceMotion()) s.el.animate?.([{ transform: `translate3d(${s.dx}px,0,0)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' })
		if (s.hit) setReply(s.m)
	}
	box.addEventListener('touchend', end)
	box.addEventListener('touchcancel', () => { if (g) g.hit = false; end() })
	box.addEventListener('contextmenu', e => {
		const el = e.target.closest('.msg')
		// Con texto seleccionado (en computadora) se deja el menú normal del navegador para copiar
		if (el && !String(window.getSelection?.() || '').trim()) { e.preventDefault(); if (canHover()) open(el, { x: e.clientX, y: e.clientY }) }
	})
	// En computadora: doble clic en un mensaje para responderlo
	box.addEventListener('dblclick', e => {
		const el = canHover() && e.target.closest('.msg'), m = el && msgOf(el)
		if (m && !m.deleted && !m.pending && !e.target.closest('a, button, img, .vid, .voice')) { window.getSelection?.()?.removeAllRanges(); setReply(m) }
	})
}
function openMsgMenu(m, el, at, hold) {
	S.menuMsg = m
	const age = Date.now() - m.ts, a = account(m.accountId), on = a?.status === 'connected'
	const canChange = m.fromMe && !m.deleted && a?.kind !== 'cloud'
	const acts = []
	if (m.fromMe && m.status === 0 && m.type === 'text' && m.text) acts.push({ act: 'msg-resend', text: 'Reenviar', icon: IC.send })
	// Se quedó con el reloj: se manda otra vez con el mismo identificador (si ya le había llegado, no lo ve repetido)
	if (canChange && m.status === 1 && age > 2 * 60000) acts.push({ act: 'msg-resend-same', text: 'Volver a enviar', icon: IC.send })
	if (!m.deleted && !(m.fromMe && m.status === 0)) acts.push({ act: 'msg-reply', text: 'Responder', icon: IC.reply })
	if (m.text && !m.deleted) acts.push({ act: 'msg-copy', text: 'Copiar', icon: IC.copy })
	if (['image', 'video', 'document', 'audio'].includes(m.type) && !m.deleted) acts.push({ act: 'msg-share', text: canHover() ? 'Descargar' : 'Compartir o guardar', icon: IC.share })
	if (canChange && m.type === 'text' && age < 15 * 60000) acts.push({ act: 'msg-edit', text: 'Editar', icon: IC.pencil })
	if (canChange && age < 2 * 864e5) acts.push({ act: 'msg-delete', text: 'Eliminar para todos', icon: IC.trash, danger: true })
	if (!acts.length) return
	ctxMenu(el, acts, { at, hold, side: m.fromMe ? 'right' : 'left', cls: 'chat-page', emojis: on && !m.deleted && (!m.fromMe || m.status !== 0) ? QUICK_EMOJI : null, mine: m.reactions?.find(r => r.me)?.e })
}

// ---------- Responder un mensaje ----------
const replyOf = key => S.reply?.[key]
function setReply(m) {
	S.reply = { ...S.reply, [keyOf(m)]: m }
	renderReply()
	KB.focus($('#text'))
}
function clearReply(key = S.active) { if (S.reply?.[key]) { delete S.reply[key]; if (key === S.active) renderReply() } }
const asQuote = m => ({ id: m.id, me: m.fromMe, name: m.senderName || undefined, who: m.sender || undefined, type: m.type, text: m.text ? m.text.slice(0, 300) : null, file: m.fileName || undefined })
function renderReply() {
	const el = $('#reply-bar'), m = replyOf(S.active)
	if (!el) return
	const was = !el.hidden
	el.hidden = !m
	if (!m) { el.innerHTML = ''; return }
	el.innerHTML = quoteHtml(asQuote(m), m) + `<button class="icon-btn" data-act="reply-x" aria-label="Cancelar respuesta">${IC.x}</button>`
	if (!was && !reduceMotion()) el.animate?.([{ transform: 'translateY(14px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 240, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' })
}

// ---------- Ir a un mensaje (citado o encontrado) ----------
async function jumpTo(id, mark) {
	const key = S.active
	if (!msgById(id)) {
		const first = S.msgs[key]?.[0]
		const page = await api('GET', `/conversations/${enc(key)}/messages?from=${enc(id)}${first ? `&before=${first.ts + 1}` : ''}`).catch(() => [])
		if (S.active !== key) return
		if (!page.some(m => m.id === id)) return toast('Ese mensaje ya no está en este dispositivo')
		addOlder(key, page)
		S.more[key] = true
		renderMessages.keepOffset = true
		renderMessages(false)
	}
	const box = $('#msgs'), el = box?.querySelector(`[data-mid="${CSS.escape(id)}"]`)
	if (!el) return
	const to = el.offsetTop - KB.h - Math.max(90, (box.clientHeight - KB.h - el.offsetHeight) / 2), far = Math.abs(to - box.scrollTop) > box.clientHeight * 2.5
	if (far) box.scrollTop = to + (to > box.scrollTop ? -1 : 1) * box.clientHeight
	box.scrollTo({ top: to, behavior: reduceMotion() ? 'auto' : 'smooth' })
	for (const x of box.querySelectorAll('.flash')) x.classList.remove('flash')
	void el.offsetWidth
	el.classList.add('flash')
	setTimeout(() => el.classList.remove('flash'), 1900)
	if (mark) markWords(el, mark)
}
// Pinta la palabra encontrada (sin tocar el mensaje)
function markWords(el, q) {
	if (!window.Highlight || !CSS.highlights) return
	const want = plain(q.trim()), ranges = []
	const walk = document.createTreeWalker(el.querySelector('.text') || el, NodeFilter.SHOW_TEXT)
	for (let n; (n = walk.nextNode());) {
		const t = n.data, map = [], flat = []
		for (let i = 0; i < t.length; i++) for (const ch of plain(t[i])) { flat.push(ch); map.push(i) }
		for (let i = flat.join('').indexOf(want); i >= 0 && want; i = flat.join('').indexOf(want, i + want.length)) { const r = new Range(); r.setStart(n, map[i]); r.setEnd(n, map[i + want.length - 1] + 1); ranges.push(r) }
	}
	CSS.highlights.set('found', new Highlight(...ranges))
}

// ---------- Buscar dentro del chat ----------
function openFind() {
	const bar = $('.chat-bar')
	if (!bar || $('#find')) return
	const el = document.createElement('div')
	el.id = 'find'
	el.className = 'find'
	el.innerHTML = `<label class="find-in">${IC.search}<input id="find-q" type="search" placeholder="Buscar en el chat" enterkeyhint="search" autocomplete="off"></label><span id="find-n"></span>
		<button class="icon-btn" data-act="find-up" aria-label="Anterior">${IC.chevUp}</button><button class="icon-btn" data-act="find-down" aria-label="Siguiente">${IC.chevDown}</button><button class="link" data-act="find-x">Listo</button>`
	bar.classList.add('finding')
	bar.appendChild(el)
	S.find = { list: [], at: -1, q: '' }
	const inp = $('#find-q')
	let t = null
	inp.oninput = () => { clearTimeout(t); t = setTimeout(findNow, 220) }
	inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); if (S.find.q === inp.value.trim()) findStep(e.shiftKey ? -1 : 1); else { clearTimeout(t); findNow() } } else if (e.key === 'Escape') { e.stopPropagation(); closeFind() } }
	inp.focus()
}
async function findNow() {
	const q = $('#find-q')?.value.trim() || '', key = S.active, f = S.find
	if (!f) return
	f.q = q; f.list = []; f.at = -1
	CSS.highlights?.delete('found')
	if (q.length < 2) { $('#find-n').textContent = ''; return }
	const list = await api('GET', `/conversations/${enc(key)}/search?q=${enc(q)}`).catch(() => [])
	if (S.find !== f || f.q !== q || S.active !== key) return
	f.list = list
	if (!list.length) { $('#find-n').textContent = 'Sin resultados'; return }
	findStep(1)
}
function findStep(d) {
	const f = S.find
	if (!f?.list.length) return
	f.at = (f.at + d + f.list.length) % f.list.length
	$('#find-n').textContent = `${f.at + 1} de ${f.list.length}`
	jumpTo(f.list[f.at].id, f.q)
}
function closeFind() {
	S.find = null
	CSS.highlights?.delete('found')
	$('#find')?.remove()
	$('.chat-bar.finding')?.classList.remove('finding')
}

// ---------- Notas de voz ----------
// Un solo reproductor para todas: sigue sonando aunque se redibuje el chat y, al terminar una, sigue con la siguiente
const VOICE = { el: null, id: null, key: null, rate: store.get('voiceRate', 1) }
const waveOf = (() => {
	const cache = new Map()
	return m => {
		if (cache.has(m.id)) return cache.get(m.id)
		let v = []
		try { if (m.wave) v = [...atob(m.wave)].map(c => c.charCodeAt(0)) } catch {}
		// Sin onda (audio reenviado o de otra app): una suave que siempre sale igual para el mismo mensaje
		if (v.length < 16 || !v.some(x => x > 4)) { let h = 7; for (const c of m.id) h = (h * 31 + c.charCodeAt(0)) >>> 0; v = Array.from({ length: 64 }, (x, i) => { h = (h * 1103515245 + 12345) >>> 0; return 18 + (h >>> 16) % 48 * Math.sin((i + 2) / 66 * Math.PI) }) }
		const N = 38, top = Math.max(40, ...v)
		let d = ''
		for (let i = 0; i < N; i++) {
			const part = v.slice(Math.floor(i * v.length / N), Math.max(Math.floor(i * v.length / N) + 1, Math.floor((i + 1) * v.length / N))), k = Math.max(...part) / top
			const h = Math.max(1.5, k * 24)
			d += `M${2 + i * 5} ${(14 - h / 2).toFixed(1)}v${h.toFixed(1)}`
		}
		if (cache.size > 400) cache.clear()
		cache.set(m.id, d)
		return d
	}
})()
function voiceHtml(m) {
	const d = waveOf(m), svg = `<svg viewBox="0 0 189 28" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>`
	return `<div class="voice" data-vid="${esc(m.id)}" data-secs="${m.secs || ''}"><button class="v-play" data-act="voice" data-val="${esc(m.id)}" aria-label="Reproducir nota de voz">${IC.play}</button>
		<div class="v-mid"><div class="v-wave">${svg}<div class="v-on">${svg}</div><i></i></div><small class="v-time">${m.secs ? mmss(m.secs) : '0:00'}</small></div>
		<button class="v-rate" data-act="voice-rate" aria-label="Velocidad">${VOICE.rate}×</button></div>`
}
function voiceUI() {
	const a = VOICE.el
	for (const n of document.querySelectorAll('.voice.active')) if (n.dataset.vid !== VOICE.id) { n.classList.remove('active', 'playing'); n.querySelector('.v-play').innerHTML = IC.play; n.style.setProperty('--p', 0); if (n.dataset.secs) n.querySelector('.v-time').textContent = mmss(n.dataset.secs) }
	if (!a || !VOICE.id) return
	const dur = Number.isFinite(a.duration) && a.duration ? a.duration : 0
	for (const n of document.querySelectorAll(`.voice[data-vid="${CSS.escape(VOICE.id)}"]`)) {
		const on = !a.paused
		if (n.classList.contains('playing') !== on || !n.classList.contains('active')) { n.classList.add('active'); n.classList.toggle('playing', on); n.querySelector('.v-play').innerHTML = on ? IC.pause : IC.play }
		n.style.setProperty('--p', dur ? Math.min(1, a.currentTime / dur) : 0)
		n.querySelector('.v-time').textContent = mmss(a.currentTime)
	}
	cancelAnimationFrame(VOICE.raf)
	if (!a.paused) VOICE.raf = requestAnimationFrame(voiceUI)
}
function playVoice(id, from) {
	const m = msgById(id) || (S.msgs[VOICE.key] || []).find(x => x.id === id)
	if (!m) return
	let a = VOICE.el
	if (!a) {
		a = VOICE.el = new Audio()
		a.addEventListener('ended', () => {
			const list = S.msgs[VOICE.key] || [], i = list.findIndex(x => x.id === VOICE.id), n = list[i + 1]
			if (n?.type === 'audio' && !n.fromMe && !n.deleted) return playVoice(n.id)
			VOICE.id = null
			voiceUI()
		})
		a.addEventListener('pause', voiceUI)
		a.addEventListener('playing', voiceUI)
		a.addEventListener('error', () => { if (VOICE.id) { VOICE.id = null; voiceUI(); toast('No se pudo abrir el audio') } })
	}
	if (VOICE.id === id) {
		if (from != null && Number.isFinite(a.duration)) { a.currentTime = from * a.duration; return voiceUI() }
		return a.paused ? a.play().catch(() => {}) : a.pause()
	}
	VOICE.id = id
	VOICE.key = keyOf(m)
	a.src = mediaURL(m)
	a.playbackRate = a.defaultPlaybackRate = VOICE.rate
	if (from) a.addEventListener('loadedmetadata', () => { if (VOICE.id === id && Number.isFinite(a.duration)) a.currentTime = from * a.duration }, { once: true })
	a.play().catch(() => {})
	voiceUI()
}
// Tocar o arrastrar sobre la onda para moverse dentro del audio
document.addEventListener('pointerdown', e => {
	const w = e.target.closest?.('.v-wave')
	if (!w) return
	const id = w.closest('.voice').dataset.vid, r = w.getBoundingClientRect()
	const at = ev => Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width))
	let x0 = e.clientX, moved = false
	const move = ev => { if (Math.abs(ev.clientX - x0) > 4) moved = true; if (moved && VOICE.id === id) playVoice(id, at(ev)) }
	const up = ev => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up); if (ev.type === 'pointerup') playVoice(id, at(ev)) }
	document.addEventListener('pointermove', move)
	document.addEventListener('pointerup', up)
	document.addEventListener('pointercancel', up)
})

function openEditMsg(m) {
	sheet('Editar mensaje', `
		<div class="group" style="margin-top:12px"><div class="item"><textarea id="em-text" rows="5"></textarea></div></div>
		<p class="hint">El cliente verá el mensaje corregido con la marca «Editado». Solo se puede durante 15 minutos después de enviarlo.</p>
		<div class="pad"><button class="btn primary" id="em-save">Guardar</button></div>`, el => {
		const ta = $('#em-text', el)
		ta.value = m.text || ''
		setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length) }, 300)
		$('#em-save', el).onclick = async () => {
			const text = ta.value.trim()
			if (!text) return toast('Escribe el mensaje')
			if (text === m.text) return closeSheet()
			const btn = $('#em-save', el); btn.disabled = true
			try {
				insertMsg(await api('POST', `/messages/${m.accountId}/${enc(m.id)}/edit`, { text }))
				closeSheet(); renderMessages(false); toast('Mensaje editado')
			} catch (e) { toast(e.message, 6000) } finally { btn.disabled = false }
		}
	})
}

// Reacciones en la orilla de abajo de la burbuja
function reactsHtml(m) {
	if (!m.reactions?.length) return ''
	const kinds = [...new Set(m.reactions.map(r => r.e))]
	return kinds.slice(0, 4).map(e => `<i>${esc(e)}</i>`).join('') + (m.reactions.length > 1 ? `<small>${m.reactions.length}</small>` : '')
}
function setReacts(node, html, live) {
	let r = node.querySelector(':scope > .reacts')
	node.classList.toggle('has-react', Boolean(html))
	if (!html) return r?.remove()
	if (!r) { r = document.createElement('button'); r.className = 'reacts'; r.dataset.act = 'react-menu'; node.appendChild(r) }
	r.innerHTML = html
	if (live && !reduceMotion()) r.animate?.([{ transform: 'scale(0.3)', opacity: 0 }, { transform: 'scale(1.18)', opacity: 1, offset: 0.6 }, { transform: 'none' }], { duration: 320, easing: 'ease-out' })
}
const msgById = id => (S.msgs[S.active] || []).find(x => x.id === id)
const QUICK_EMOJI = ['👍', '❤️', '😂', '😮', '😢', '🙏']
const MORE_EMOJI = ['👍', '👎', '👌', '✅', '❌', '🙏', '👏', '💪', '🤝', '🙌', '👋', '✌️', '❤️', '🧡', '💛', '💚', '💙', '💜', '😂', '🤣', '😊', '😍', '😘', '😉', '😎', '🤔', '😅', '😬', '🙄', '😐', '😕', '😟', '😢', '😭', '😡', '😱', '😮', '😴', '🤷', '🎉', '🔥', '⭐', '💯', '💰', '💵', '🧾', '📅', '⏰', '📌', '📞', '👀', '⚠️']
async function react(m, emoji) {
	const mine = m.reactions?.find(r => r.me)?.e, next = mine === emoji ? '' : emoji, was = m.reactions
	const put = list => { const x = S.msgs[keyOf(m)]?.find(y => y.id === m.id); if (x) x.reactions = list; if (S.active === keyOf(m)) renderMessages(false) }
	put([...(was || []).filter(r => !r.me), ...(next ? [{ e: next, me: true }] : [])])
	try { insertMsg({ ...await api('POST', `/messages/${m.accountId}/${enc(m.id)}/react`, { emoji: next }), reaction: true }) } catch (e) { put(was); toast(e.message) }
}

function makeNode(item) {
	const t = document.createElement('template')
	t.innerHTML = item.html.trim()
	const node = t.content.firstElementChild
	if (item.meta !== undefined) {
		node.querySelector('.meta').innerHTML = item.meta
		if (!node.querySelector('.text')) node.classList.add('no-text')
		setReacts(node, item.reacts)
	}
	for (const img of node.querySelectorAll('img[loading=lazy]')) {
		if (SEEN.has(img.getAttribute('src'))) { img.loading = 'eager'; if ($('#msgs')?._items) img.decoding = 'sync' }
		else $('#msgs')?._near?.observe(img)
	}
	return node
}

// Actualiza solo lo que cambió (no se cortan audios ni videos) y lo nuevo entra deslizándose
function renderMessages(toEnd) {
	const box = $('#msgs')
	if (!box || !S.msgs[S.active]) return
	const keep = renderMessages.keepOffset
	renderMessages.keepOffset = false
	let items = messageItems()
	const first = !box._items
	// Mientras el chat entra deslizándose solo se dibuja lo que cabe en la pantalla; lo demás se agrega al terminar
	if (box._part && items.length > 26) items = items.slice(-22)
	const atEnd = first || box._atEnd || fromEnd(box) < 120
	const wasTop = box.scrollTop, wasHeight = keep ? box.scrollHeight : 0
	const lastKey = first ? null : box._items[box._items.length - 1]?.key
	if (first) box.textContent = ''
	const prev = new Map((box._items || []).map(p => [p.key, p]))
	const keys = new Set(items.map(i => i.key))
	for (const [k, p] of prev) if (!keys.has(k)) { p.node.remove(); prev.delete(k) }
	const into = first ? document.createDocumentFragment() : box
	const fresh = []
	let at = into.firstChild
	for (const item of items) {
		const old = prev.get(item.key)
		if (old && old.html === item.html) {
			item.node = old.node
			if (old.meta !== item.meta) item.node.querySelector('.meta').innerHTML = item.meta
			if (old.reacts !== item.reacts) setReacts(item.node, item.reacts, true)
		} else {
			item.node = makeNode(item)
			if (!old) fresh.push(item)
			else { if (at === old.node) at = item.node; old.node.replaceWith(item.node) }
		}
		if (at === item.node) at = at.nextSibling
		else into.insertBefore(item.node, at)
		// La colita va en la última burbuja de cada grupo (como en iPhone); lo que va saliendo lleva su aro de espera
		if (item.last !== undefined) { item.node.classList.toggle('tail', item.last); item.node.classList.toggle('sending', Boolean(item.sending)) }
	}
	if (first) box.appendChild(into)
	box._items = items
	updateSuggestion()
	if (keep) { box.scrollTop = box.scrollHeight - wasHeight + wasTop; return }
	// Lo nuevo es lo que quedó después del último que ya se veía
	const after = lastKey && keys.has(lastKey) ? items.slice(items.findIndex(i => i.key === lastKey) + 1).filter(i => fresh.includes(i)) : []
	if (toEnd || atEnd) {
		box.scrollTop = box.scrollHeight
		box._atEnd = true
		box._new = 0
		const moved = box.scrollTop - wasTop
		if (after.length && moved > 0 && moved < box.clientHeight && !reduceMotion() && !S.nav) {
			const opt = { duration: 300, easing: 'cubic-bezier(0.22, 0.9, 0.3, 1)' }, top = box.scrollTop - moved
			for (let n = box.lastElementChild; n && n.offsetTop + n.offsetHeight > top; n = n.previousElementSibling) n.animate([{ transform: `translateY(${moved}px)` }, { transform: 'none' }], opt)
		}
	} else if (after.length) {
		box._new += after.filter(i => i.incoming).length
		toEndBtn(box)
	}
}

async function markRead(jid) {
	const c = conv(jid)
	if (!c?.unread) return
	c.unread = 0
	updateBadge()
	api('POST', `/conversations/${enc(jid)}/read`).catch(() => {})
}

// El mensaje aparece al instante con su reloj (como en WhatsApp) mientras el servidor lo manda. Su identificador se
// elige aquí: si se corta el internet y se reintenta, nunca sale dos veces
const newMsgId = () => '3EB0' + [...crypto.getRandomValues(new Uint8Array(9))].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase()
function pendingMsg(key, data, url) {
	const list = S.msgs[key] || [], last = list[list.length - 1]
	const m = { id: newMsgId(), accountId: accOf(key), jid: jidOf(key), fromMe: true, ts: Math.max(Date.now(), (last?.ts || 0) + 1), status: 1, text: null, ...data, pending: true, cloud: account(accOf(key))?.kind === 'cloud' }
	if (url) {
		LOCAL.set(m.id, url)
		if (LOCAL.size > 30) { const [k, u] = LOCAL.entries().next().value; LOCAL.delete(k); URL.revokeObjectURL(u) }
	}
	insertMsg(m)
	if (S.active === key) renderMessages(true)
	return m
}
// Uno por uno en cada chat (para que lleguen en orden); si falla la red se reintenta solo
const sendQueue = new Map()
function queueSend(key, run) {
	const p = (sendQueue.get(key) || Promise.resolve()).then(async () => {
		for (let i = 0; ; i++) {
			try { return await run() } catch (e) {
				const network = e instanceof TypeError || /^Error 50[234]$/.test(e.message)
				if (!network || i >= 3) throw network ? new Error('No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.') : e
				await sleep(1500 * (i + 1))
			}
		}
	})
	const tail = p.catch(() => {}).then(() => { if (sendQueue.get(key) === tail) sendQueue.delete(key) })
	sendQueue.set(key, tail)
	return p
}
function settlePending(key, tmp, m) {
	if (m.id !== tmp.id) {
		const url = LOCAL.get(tmp.id)
		if (url) { LOCAL.delete(tmp.id); LOCAL.set(m.id, url) }
		if (S.msgs[key]) S.msgs[key] = S.msgs[key].filter(x => x.id !== tmp.id)
	}
	if (tmp.w && !m.w) Object.assign(m, { w: tmp.w, h: tmp.h })
	// Si ya llegó por la conexión en vivo con palomitas más nuevas, se queda ese
	const have = S.msgs[key]?.find(x => x.id === m.id)
	if (!have || have.pending || have.status <= m.status) insertMsg(m)
	if (S.active === key) renderMessages(false)
}
function dropPending(key, tmp) {
	if (S.msgs[key]) S.msgs[key] = S.msgs[key].filter(x => x.id !== tmp.id)
	if (S.active === key) renderMessages(false)
	api('GET', `/conversations/${enc(key)}`).then(c => { upsertConv(c); renderSoon() }).catch(() => {})
}

async function sendText(override, skipReview) {
	const ta = $('#text')
	const text = (override ?? ta.value).trim()
	const key = S.active, from = defaultFrom(key)
	if (!text || !from) return
	if (!skipReview && S.ai.review && !SIN_PULIR.test(text)) return openAi(text)
	ta.value = ''
	ta.dispatchEvent(new Event('input'))
	const re = replyOf(key)
	clearReply(key)
	const tmp = pendingMsg(key, { type: 'text', text, ...(re ? { quoted: asQuote(re) } : {}) })
	try {
		settlePending(key, tmp, await queueSend(key, () => api('POST', '/send', { accountId: from, jid: jidOf(key), text, id: tmp.id, quote: re?.id })))
	} catch (e) {
		dropPending(key, tmp)
		if (re) { S.reply = { ...S.reply, [key]: re }; renderReply() }
		// Lo que escribiste no se pierde: regresa a la barra (o queda como borrador de ese chat)
		const now = $('#text')
		if (S.active === key && now && !now.value.trim()) { now.value = text; now.dispatchEvent(new Event('input')) }
		else if (S.active !== key && !drafts()[key]) saveDraft(key, text)
		toast(e.message, 6000)
	}
}

async function sendFile(file, extra = {}) {
	const key = extra.key || S.active, from = defaultFrom(key)
	if (!from) return toast('No hay cuentas conectadas')
	const type = file.type || 'application/octet-stream'
	const kind = extra.kind || (type.startsWith('image/') && !/heic|heif/.test(type) ? 'image' : type.startsWith('video/') ? 'video' : 'document')
	const caption = extra.caption ?? $('#text')?.value.trim()
	let blob = file
	let name = file.name || 'archivo'
	// Las fotos HEIC del iPhone se convierten a JPEG para que WhatsApp las muestre
	if (/heic|heif/i.test(type) || (kind === 'image' && file.size > 4e6)) {
		try {
			blob = await toJpeg(file)
			name = name.replace(/\.\w+$/, '') + '.jpg'
		} catch {}
	}
	const finalKind = blob.type === 'image/jpeg' ? 'image' : kind
	const withCaption = caption && finalKind !== 'audio'
	const ta = $('#text')
	if (withCaption && extra.caption == null && ta && S.active === key) { ta.value = ''; ta.dispatchEvent(new Event('input')) }
	const re = replyOf(key), dims = await mediaSize(blob, finalKind)
	clearReply(key)
	const tmp = pendingMsg(key, { type: finalKind, text: withCaption ? caption : null, fileName: name, mime: blob.type, hasMedia: true, ...dims, ...(re ? { quoted: asQuote(re) } : {}) }, URL.createObjectURL(blob))
	const fd = new FormData()
	fd.append('accountId', from)
	fd.append('jid', jidOf(key))
	fd.append('kind', finalKind)
	fd.append('ptt', extra.ptt ? 'true' : 'false')
	fd.append('id', tmp.id)
	if (re) fd.append('quote', re.id)
	if (withCaption) fd.append('caption', caption)
	fd.append('file', blob, name)
	try {
		settlePending(key, tmp, await queueSend(key, () => api('POST', '/send-media', fd, true)))
	} catch (e) {
		dropPending(key, tmp)
		const now = $('#text')
		if (withCaption && S.active === key && now && !now.value.trim()) { now.value = caption; now.dispatchEvent(new Event('input')) }
		toast(e.message, 6000)
	}
}

// Medidas de una foto antes de mandarla (así su burbuja nace ya del tamaño correcto)
async function mediaSize(blob, kind) {
	if (kind !== 'image') return {}
	const url = URL.createObjectURL(blob), img = new Image()
	try { img.src = url; await Promise.race([img.decode(), sleep(1200)]); return img.naturalWidth ? { w: img.naturalWidth, h: img.naturalHeight } : {} } catch { return {} } finally { URL.revokeObjectURL(url) }
}
async function toJpeg(file) {
	const bmp = await createImageBitmap(file)
	const scale = Math.min(1, 2048 / Math.max(bmp.width, bmp.height))
	const canvas = document.createElement('canvas')
	canvas.width = Math.round(bmp.width * scale)
	canvas.height = Math.round(bmp.height * scale)
	canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height)
	return new Promise((res, rej) => canvas.toBlob(b => (b ? res(b) : rej(new Error('jpeg'))), 'image/jpeg', 0.85))
}

async function startRecording() {
	try {
		const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
		const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(t => window.MediaRecorder?.isTypeSupported?.(t)) || ''
		const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
		const chunks = []
		rec.ondataavailable = e => e.data.size && chunks.push(e.data)
		rec.start(250)
		const started = Date.now()
		S.recorder = { rec, stream, chunks, mime: rec.mimeType || mime || 'audio/mp4' }
		S.recorder.timer = setInterval(() => {
			const s = Math.floor((Date.now() - started) / 1000)
			const t = $('#rec-time')
			if (t) t.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
		}, 500)
		renderComposer()
	} catch {
		toast('Permite el acceso al micrófono para grabar notas de voz')
	}
}

function stopRecording(send) {
	const r = S.recorder
	if (!r) return
	S.recorder = null
	clearInterval(r.timer)
	r.rec.onstop = () => {
		r.stream.getTracks().forEach(t => t.stop())
		if (send && r.chunks.length) {
			const type = r.mime.split(';')[0]
			const blob = new Blob(r.chunks, { type })
			const file = new File([blob], 'nota.' + (type.includes('webm') ? 'webm' : 'm4a'), { type })
			sendFile(file, { kind: 'audio', ptt: true })
		}
	}
	r.rec.stop()
	renderComposer()
}

function openLabelsSheet(key = S.active) {
	const c = conv(key)
	if (!S.labels.length) return toast('Primero crea etiquetas en Ajustes')
	if (!c) return toast('Envía o recibe un mensaje antes de etiquetar')
	sheet('Etiquetas', `<div class="group">${S.labels.map(l => `
		<label class="item"><span class="tag solid" style="--c:${esc(l.color)}">${esc(l.name)}</span><span class="grow"></span>
		<input type="checkbox" data-label="${l.id}" ${c.labelIds.includes(l.id) ? 'checked' : ''}></label>`).join('')}</div>`, el => {
		el.querySelectorAll('input[data-label]').forEach(cb => {
			cb.onchange = async () => {
				const ids = [...el.querySelectorAll('input[data-label]:checked')].map(x => Number(x.dataset.label)), was = conv(key)?.labelIds || []
				const put = x => { if (x) upsertConv(x); if (S.active === key) renderChatHeader(); renderSoon() }
				put({ ...conv(key), labelIds: ids })
				try { put(await api('PUT', `/conversations/${enc(key)}/labels`, { labelIds: ids })) } catch (e) { cb.checked = !cb.checked; put({ ...conv(key), labelIds: was }); toast(e.message) }
			}
		})
	})
}

// ---------- Nuevo chat ----------
function openNewChat(prefill) {
	const connected = bySafe(S.accounts.filter(a => a.status === 'connected'))
	if (!connected.length) return toast('No hay cuentas conectadas')
	const one = (a, i) => `<label class="fc"><input type="radio" name="nc-from" value="${a.id}"${i ? '' : ' checked'}><span class="face${accOut(a) ? ' off' : ''}" style="--c:${esc(a.color)}">${ring(100)}<span class="pic">${esc(accInitials(a.name))}${accPhoto(a)}</span><i class="why sel">${IC.checkS}</i></span><small>${esc(a.name)}</small><em style="color:${riskTone(a)}">${riskText(a)}</em></label>`
	sheet('Nuevo chat', `
		<div class="section">Enviar desde</div>
		<div class="group nc-from"><div class="faces fpick">${connected.map(one).join('')}</div><p id="nc-who"></p></div>
		<div class="section">Número (10 dígitos o con código de país)</div>
		<div class="group"><div class="item"><input type="tel" id="nc-phone" placeholder="Ej. 8112345678" inputmode="tel" value="${esc(prefill || '')}"></div></div>
		<div id="nc-body"></div>
		<div class="pad"><button class="btn primary" id="nc-go">Enviar</button></div>`, el => {
		const accId = () => Number($('[name=nc-from]:checked', el).value)
		let kind = null
		const body = async () => {
			const a = account(accId())
			const out = accOut(a)
			$('#nc-who', el).textContent = [a.phone ? fmtPhone(a.phone) : '', out ? out.text : a.kind === 'cloud' ? 'API oficial' : a.id === connected[0].id && connected.length > 1 ? 'el más maduro y seguro' : `madurez ${accMature(a)} de 100`].filter(Boolean).join(' · ')
			// Al cambiar de número se conserva lo que ya escribiste
			if (a?.kind !== 'cloud' && kind === 'normal') return
			kind = a?.kind === 'cloud' ? 'cloud' : 'normal'
			if (kind === 'cloud') {
				$('#nc-body', el).innerHTML = WAIT
				const html = await templateForm(a.id)
				if (accId() !== a.id) return
				$('#nc-body', el).innerHTML = html
			} else {
				$('#nc-body', el).innerHTML = `<div class="section">Mensaje (opcional)</div>
					<div class="group"><div class="item"><textarea id="nc-text" rows="3" placeholder="Escribe un mensaje"></textarea></div></div>`
			}
			bindTemplateForm(el)
		}
		for (const r of el.querySelectorAll('[name=nc-from]')) r.onchange = body
		body()
		$('#nc-go', el).onclick = async () => {
			const accountId = accId()
			const phone = $('#nc-phone', el).value
			if (phone.replace(/\D/g, '').length < 10) return toast('Escribe el número completo (10 dígitos)')
			const btn = $('#nc-go', el)
			btn.disabled = true
			try {
				let jid
				if (account(accountId)?.kind === 'cloud') {
					const t = readTemplateForm(el)
					if (!t) return
					const m = await api('POST', '/send-template', { accountId, phone, ...t })
					jid = m.jid
				} else {
					jid = (await api('POST', '/resolve', { accountId, phone })).jid
					const text = $('#nc-text', el)?.value.trim()
					if (text) await api('POST', '/send', { accountId, jid, text })
				}
				closeSheet()
				setConvs(await api('GET', convsPath()), Boolean(S.filter.archived))
				go('#/chat/' + enc(accountId + ':' + jid))
			} catch (e) { toast(e.message) } finally { btn.disabled = false }
		}
	})
}

// ---------- Plantillas (API oficial) ----------
function windowOpen(key) {
	const last = [...(S.msgs[key] || [])].reverse().find(m => !m.fromMe)
	return Boolean(last && Date.now() - last.ts < 24 * 3600 * 1000)
}

async function loadTemplates(accountId, refresh) {
	if (!refresh && S.templates[accountId]) return S.templates[accountId]
	S.templates[accountId] = await api('GET', `/accounts/${accountId}/templates${refresh ? '?refresh=1' : ''}`)
	return S.templates[accountId]
}

const TPL_STATUS = { APPROVED: ['Aprobada', 'var(--accent)'], PENDING: ['En revisión', '#f5a623'], REJECTED: ['Rechazada', 'var(--danger)'], PAUSED: ['Pausada', '#f5a623'], DISABLED: ['Desactivada', 'var(--danger)'] }

async function templateForm(accountId) {
	let list
	try { list = (await loadTemplates(accountId)).filter(t => t.status === 'APPROVED') } catch (e) { return `<p class="hint" style="color:var(--danger)">${esc(e.message)}</p>` }
	if (!list.length) return `<p class="hint">No tienes plantillas aprobadas todavía. Créalas en <a href="#/account/${accountId}">Cuentas › esta cuenta › Plantillas</a>. Meta tarda de minutos a horas en aprobarlas.</p>`
	return `<div class="section">Plantilla</div>
		<div class="group"><div class="item"><select id="tpl-name">${list.map((t, i) => `<option value="${i}">${esc(t.name)} (${esc(t.language)})</option>`).join('')}</select></div></div>
		<div id="tpl-fields"></div>
		<textarea hidden id="tpl-data">${esc(JSON.stringify(list))}</textarea>`
}

function bindTemplateForm(el) {
	const sel = $('#tpl-name', el)
	if (!sel) return
	const list = JSON.parse($('#tpl-data', el).textContent)
	const draw = () => {
		const t = list[Number(sel.value)]
		const fields = Array.from({ length: t.params }, (_, i) =>
			`<div class="item"><span style="min-width:44px;color:var(--muted)">{{${i + 1}}}</span><input type="text" class="tpl-p" data-i="${i}" placeholder="Valor ${i + 1}"></div>`).join('')
		$('#tpl-fields', el).innerHTML = `<p class="hint" style="white-space:pre-wrap">${esc(t.body)}</p>${t.params ? `<div class="group">${fields}</div>` : ''}`
	}
	sel.onchange = draw
	draw()
}

function readTemplateForm(el) {
	const sel = $('#tpl-name', el)
	if (!sel) { toast('Necesitas una plantilla aprobada'); return null }
	const t = JSON.parse($('#tpl-data', el).textContent)[Number(sel.value)]
	const params = [...el.querySelectorAll('.tpl-p')].map(i => i.value.trim())
	if (params.some(p => !p)) { toast('Llena todos los valores de la plantilla'); return null }
	return { template: t.name, language: t.language, params }
}

async function openTemplateChat() {
	const key = S.active
	const accountId = accOf(key)
	sheet('Enviar plantilla', '<div id="tc-body">${WAIT}</div><div class="pad"><button class="btn primary" id="tc-go">Enviar</button></div>', async el => {
		$('#tc-body', el).innerHTML = await templateForm(accountId)
		bindTemplateForm(el)
		$('#tc-go', el).onclick = async () => {
			const t = readTemplateForm(el)
			if (!t) return
			try {
				const m = await api('POST', '/send-template', { accountId, jid: jidOf(key), ...t })
				insertMsg(m)
				closeSheet()
				renderMessages(true)
			} catch (e) { toast(e.message) }
		}
	})
}

// ---------- Envíos masivos ----------

async function renderCampaigns(full, enter) {
	if (!full && !enter) return renderCampaignList()
	if (full) drawPage($('#view'), `
		${largeBar('Envíos', `<button class="icon-btn" data-act="new-campaign" aria-label="Nuevo envío">${IC.plus}</button>`)}
		<div class="settings${S.campOk ? '' : ' first-time'}">
			<div id="camp-list"></div>
			<div class="group cmp-tools">
				<button class="item set-row" data-act="promises"><span class="set-ic" style="--c:#FF9500">${IC.calCheck}</span><span class="grow">Promesas de pago<small id="prom-sum">${esc(S.setVals?.prom || 'Las de hoy, vencidas, próximas y cumplidas')}</small></span>${IC.chevron}</button>
				<button class="item set-row" data-act="payment-excel"><span class="set-ic" style="--c:#1D8F4E">${IC.table}</span><span class="grow">Revisar Excel de pagos<small>Compara tu archivo con tus chats</small></span>${IC.chevron}</button>
			</div>
			<h2 class="sec-big">Resultados</h2>
			<div class="seg seg3">${[[1, 'Hoy'], [7, '7 días'], [30, '30 días']].map(([d, t]) => `<button class="seg-btn ${S.statsDays === d ? 'on' : ''}" data-act="stats-days" data-val="${d}">${t}</button>`).join('')}</div>
			<div id="stats"></div>
			<p class="hint">Los envíos terminados o cancelados se borran solos, con su lista, un día después. Si quieres conservar el resultado, descarga antes su Excel.</p>
		</div>`)
	drawStats()
	renderCampaignList()
	loadStats()
	fetchLast('/promises').then(rows => {
		const d0 = dayStart(Date.now()), d1 = d0 + 864e5, pend = rows.filter(p => p.status === 'pending')
		const today = pend.filter(p => p.at >= d0 && p.at < d1).length, late = pend.filter(p => p.at < d0).length, next = pend.length - today - late
		const text = [today && `${num(today)} para hoy`, late && plural(late, 'vencida', 'vencidas'), next && plural(next, 'próxima', 'próximas')].filter(Boolean).join(' · ') || 'Sin promesas pendientes'
		S.setVals.prom = text
		saveLast()
		const el = $('#prom-sum'); if (el) el.textContent = text
	}).catch(() => {})
	try { S.campaigns = await fetchLast('/campaigns'); S.campOk = true } catch (e) { toast(e.message) }
	renderCampaignList()
}

function openPaymentExcel() {
	sheet('Excel de pagos', `
		<p class="hint">Vista previa de la primera hoja. Usa los encabezados NOMBRE, MONTO, TELEFONO y FECHA. En FECHA indica el vencimiento.</p>
		<form id="payment-excel-form" class="pad">
			<label for="payment-excel-file">Archivo de Excel (.xlsx)</label>
			<input id="payment-excel-file" name="file" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required style="display:block;max-width:100%;margin:8px 0 12px">
			<button type="submit" class="btn primary">Revisar archivo</button>
		</form>
		<p id="payment-excel-status" class="hint" role="status"></p>
		<div id="payment-excel-result"></div>`, el => {
		const form = $('#payment-excel-form', el)
		const input = $('#payment-excel-file', el)
		const button = $('button[type="submit"]', form)
		const status = $('#payment-excel-status', el)
		const result = $('#payment-excel-result', el)
		input.onchange = () => {
			result.textContent = ''
			status.textContent = ''
		}
		form.onsubmit = async event => {
			event.preventDefault()
			if (button.disabled || !input.files.length) return
			const body = new FormData(form)
			input.disabled = true
			button.disabled = true
			result.textContent = ''
			status.textContent = 'Revisando el archivo…'
			try {
				const preview = await api('POST', '/payment-excel', body, true)
				if (!el.isConnected) return
				status.textContent = preview.rows.length
					? `Mostrando ${preview.rows.length} de ${preview.total - preview.invalid} filas válidas.`
					: 'El archivo no contiene filas válidas para mostrar.'
				renderPaymentExcel(result, preview)
			} catch (error) {
				status.textContent = error.message
			} finally {
				input.disabled = false
				button.disabled = false
			}
		}
	})
}

function renderPaymentExcel(el, data) {
	const card = (value, label) => `<div class="stat"><b>${esc(value)}</b><small>${label}</small></div>`
	const formatDate = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: 'UTC' })
	const formatAmount = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 })
	el.innerHTML = `
		<div class="stats-grid">
			${card(data.total, 'Filas del archivo')}
			${card(data.matched, 'Con chat')}
			${card(data.invalid, 'Filas inválidas')}
			${card(data.replied, 'Con mensaje recibido')}
			${card(data.followups, 'Con recordatorio')}
		</div>
		${data.dates ? `<div class="stats-grid">
			${card(data.dates.past, 'Fecha pasada')}
			${card(data.dates.today, 'Fecha de hoy')}
			${card(data.dates.next7, 'Próximos 7 días')}
		</div>` : ''}
		${data.rows.length ? `<div class="group">${data.rows.map(row => {
			const phone = fmtPhone(row.phone)
			const details = [
				row.name ? phone : '',
				row.due ? formatDate.format(new Date(row.due)) : 'Sin fecha',
				row.amount != null ? `Monto ${formatAmount.format(row.amount)}` : '',
				row.followup ? 'Con recordatorio' : '',
				row.replied ? 'Con mensaje recibido' : ''
			].filter(Boolean)
			if (!row.chatKey) details.push('Sin chat')
			const item = `<span class="grow"><b>${esc(row.name || phone)}</b><small>${esc(details.join(' · '))}</small></span>`
			return row.chatKey
				? `<a class="item" href="#/chat/${enc(row.chatKey)}">${item}${IC.chevron}</a>`
				: `<div class="item">${item}</div>`
		}).join('')}</div>` : ''}`
}

const statsOf = days => known('/stats?days=' + days, days === 1)
async function loadStats() {
	const days = S.statsDays, el = $('#stats')
	// Si de ese periodo no se sabe nada, lo de antes se queda tenue mientras llega
	if (!statsOf(days)) el?.classList.add('busy')
	try { await fetchLast('/stats?days=' + days) } catch (e) { if (el) { el.classList.remove('busy'); if (!statsOf(days)) el.innerHTML = `<p class="hint">${esc(e.message)}</p>` } return }
	if (days === S.statsDays) drawStats()
}
// Lo último que llegó se queda a la vista mientras se pide lo nuevo
function drawStats() {
	const el = $('#stats'), st = statsOf(S.statsDays)
	if (!el) return
	if (!st) { if (!el.firstChild) el.innerHTML = `<div class="res-tiles">${'<div class="res-tile ghost"></div>'.repeat(6)}</div>`; return }
	el.classList.remove('busy')
	const t = st.total, pay = st.pay || { promises: 0, paid: 0, money: 0 }
	const rate = t.campaignSent ? Math.round(t.campaignReplied / t.campaignSent * 100) : null
	const tile = (color, icon, n, text, sub = '') => `<div class="res-tile" style="--c:${color}"><span class="res-ic">${icon}</span><b>${n}</b><small>${text}${sub ? `<em>${sub}</em>` : ''}</small></div>`
	const rows = st.perAccount.filter(a => a.sent || a.received).sort((a, b) => b.sent - a.sent)
	const top = Math.max(1, ...rows.map(a => a.sent)), shown = S.statsAll || rows.length <= 7 ? rows : rows.slice(0, 6)
	patch(el, `
		<div class="res-tiles">
			${tile('#0A84FF', IC.send, num(t.sent), 'Enviados')}
			${tile('#30B455', IC.chats, num(t.people), 'Te escribieron')}
			${tile('#AF52DE', IC.reply, rate == null ? '—' : `${rate}%`, 'Contestan', t.campaignSent ? `${num(t.campaignReplied)} de ${num(t.campaignSent)}` : '')}
			${tile('#FF9500', IC.calCheck, num(pay.promises), 'Promesas', pay.from === 'sheet' ? 'de tu hoja' : '')}
			${tile('#1D8F4E', IC.money, num(pay.paid), 'Pagaron', pay.money ? `$${num(pay.money)}` : '')}
			${tile(t.rejected ? '#FF3B30' : '#8E8E93', IC.warnT, num(t.rejected), 'Rechazados', t.rejected ? 'por WhatsApp' : '')}
		</div>
		${st.series.length > 1 ? chartHtml(st.series) : ''}
		${rows.length ? `<div class="section">Por número</div><div class="group use">
			${shown.map(a => { const x = account(a.accountId); return `<a class="item use-row" data-key="s${a.accountId}" href="#/account/${a.accountId}">${x ? accAvatar(x, 'sm') : ''}<span class="grow"><b>${esc(x?.name || '?')}</b><i class="use-bar"><u style="width:${(a.sent / top * 100).toFixed(1)}%"></u></i><small>${a.people ? `${num(a.people)} ${a.people === 1 ? 'escribió' : 'escribieron'}` : 'nadie escribió'}${a.campaignSent ? ` · contestan ${share(a.campaignReplied, a.campaignSent)}` : ''}${a.rejected ? ` · <span class="bad">${plural(a.rejected, 'rechazado', 'rechazados')}</span>` : ''}</small></span><span class="use-n">${num(a.sent)}</span></a>` }).join('')}
			${shown.length < rows.length ? `<button class="btn" data-act="stats-all">Ver los otros ${rows.length - shown.length}</button>` : ''}
		</div>` : '<p class="hint">Sin actividad en este periodo.</p>'}`)
}
// Enviados y recibidos por día. Al tocar (o pasar el cursor por) un día, arriba se leen sus números
const dayText = (ymd, opt) => fmtDate(new Date(ymd + 'T12:00:00'), 'es-MX', opt)
function chartHtml(series) {
	const max = Math.max(1, ...series.map(d => Math.max(d.sent, d.received)))
	const sel = series.find(d => d.day === S.chartDay) || series[series.length - 1]
	const h = n => n ? Math.max(1.5, n / max * 100).toFixed(1) : 0
	const step = series.length > 10 ? Math.ceil(series.length / 6) : 1
	return `<div class="group chart-card">
		<div class="chart-read"><b>${esc(dayText(sel.day, { weekday: 'long', day: 'numeric', month: 'short' }))}</b><span><i class="k sent"></i><b>${num(sel.sent)}</b> enviados</span><span><i class="k recv"></i><b>${num(sel.received)}</b> recibidos</span></div>
		<div class="chart ${series.length > 10 ? 'dense' : ''}"><small class="chart-max">${num(max)}</small>${series.map((d, i) => `<button class="col ${d === sel ? 'on' : ''}" data-act="chart-day" data-val="${d.day}" aria-label="${esc(dayText(d.day, { weekday: 'long', day: 'numeric', month: 'long' }))}: ${num(d.sent)} enviados, ${num(d.received)} recibidos"><span class="bars"><i class="b sent" style="height:${h(d.sent)}%"></i><i class="b recv" style="height:${h(d.received)}%"></i></span><small>${(series.length - 1 - i) % step ? '' : step === 1 ? esc(dayText(d.day, { weekday: 'short' }).slice(0, 3)) : Number(d.day.slice(8))}</small></button>`).join('')}</div>
	</div>`
}
document.addEventListener('pointerover', e => {
	const col = e.pointerType === 'mouse' && e.target.closest?.('.chart .col')
	if (col && S.chartDay !== col.dataset.val) { S.chartDay = col.dataset.val; drawStats() }
})

// «Siguiente mensaje en 3 min 20 s» / «a las 9:00» / «mañana a las 9:00»
function nextWhen(at, sending) {
	const ms = at - Date.now()
	if (sending) return 'saliendo ahora'
	if (ms <= 5000) return 'en unos segundos'
	if (ms < 60000) return `en ${Math.ceil(ms / 1000)} s`
	if (ms < 3600000) { const m = Math.floor(ms / 60000), s = Math.floor(ms % 60000 / 1000); return `en ${m} min ${String(s).padStart(2, '0')} s` }
	const d = new Date(at), today = new Date()
	const time = d.toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })
	const days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(today.getFullYear(), today.getMonth(), today.getDate())) / 864e5)
	return days === 0 ? `a las ${time}` : days === 1 ? `mañana a las ${time}` : `el ${d.toLocaleDateString('es-MX', { weekday: 'long' })} a las ${time}`
}
// Cuenta regresiva en las tarjetas de envíos (y si ya pasó la hora, se piden los datos nuevos)
setInterval(() => {
	const els = document.querySelectorAll('.next-send[data-at]')
	if (!els.length) return
	let stale = false
	for (const el of els) {
		const at = Number(el.dataset.at)
		const cd = el.querySelector('.cd'); if (cd) cd.textContent = nextWhen(at, el.dataset.sending === '1')
		if (Date.now() - at > 45000) stale = true
	}
	if (stale && Date.now() - (S.campRefreshAt || 0) > 30000) {
		S.campRefreshAt = Date.now()
		api('GET', '/campaigns').then(list => { S.campaigns = list; renderCampaignList() }).catch(() => {})
	}
}, 1000)

// ¿Por qué un número no puede mandar ahorita? (null = sí puede). El dibujo se pone sobre su foto
function accOut(a) {
	const h = a.health
	if (a.status === 'blocked') return { text: 'Bloqueado por WhatsApp', icon: IC.ban }
	if (a.status === 'logged_out') return { text: 'Sin vincular', icon: IC.noSignal }
	if (['connecting', 'reconnecting'].includes(a.status)) return { text: 'Reconectando…', icon: '', soft: true }
	if (a.status !== 'connected') return { text: statusText(a), icon: IC.noSignal }
	if (h?.restrictedUntil) return { text: `Restringido por WhatsApp hasta ${shortWhen(h.restrictedUntil)}`, icon: IC.lock }
	if (h?.restUntil && !(a.restAllow > 0)) return { text: `Descansa hasta ${shortWhen(h.restUntil)}`, icon: IC.moon }
	if (h?.level === 'red') return { text: h.reason || 'No se entregan sus mensajes', icon: IC.warnT }
	return null
}
// En qué orden salen los números: los que mandan, los que descansan, los que hay que vincular y hasta abajo los bloqueados
function accRank(a) {
	const out = accOut(a)
	return a.status === 'blocked' ? 3 : !out || out.soft ? 0 : a.status === 'connected' ? 1 : 2
}
const byState = list => [...list].sort((a, b) => accRank(a) - accRank(b))
// Para mandar uno individual: primero el más maduro y con menor riesgo de bloqueo (0 a 100 cada cosa)
const accMature = a => a.health?.warmup?.score ?? Math.min(100, Math.round((a.health?.ageDays || 0) / 30 * 100))
const accSafe = a => accMature(a) - (a.health?.risk?.score ?? 50)
const bySafe = list => [...list].sort((a, b) => accRank(a) - accRank(b) || (a.kind === 'cloud') - (b.kind === 'cloud') || accSafe(b) - accSafe(a))
const riskText = a => a.kind === 'cloud' ? 'API oficial' : accOut(a) ? 'en pausa' : a.health?.risk ? `riesgo ${a.health.risk.label.toLowerCase()}` : ''
const riskTone = a => a.kind === 'cloud' || accOut(a) ? 'var(--muted)' : RISK_COLOR[a.health?.risk?.level] || 'var(--muted)'
const campAccOut = (id, c) => {
	const a = account(id)
	return !a ? { text: 'Ya no existe', icon: IC.x } : c.disabledIds.includes(id) ? { text: 'Apartado de este envío', icon: IC.pause } : accOut(a)
}
// A qué hora o qué día: «5:40 p.m.», «mañana 11:00 a.m.», «el viernes», «el 2 ene»
function whenText(ts, time = true) {
	const d = new Date(ts), days = Math.round((dayStart(d) - dayStart(Date.now())) / 864e5), t = fmtDate(d, 'es-MX', { hour: 'numeric', minute: '2-digit' })
	if (days < 1) return `las ${t}`
	if (days === 1) return `mañana ${t}`
	return (days < 7 ? `el ${fmtDate(d, 'es-MX', { weekday: 'long' })}` : `el ${plainDate(d, { day: 'numeric', month: 'short' })}`) + (time ? ` ${t}` : '')
}
const minText = (a, b) => { const x = Math.round(a / 60), y = Math.round(b / 60); return x === y ? `${x} min` : `${x} a ${y} min` }
const campOf = id => S.campaigns.find(x => x.id === Number(id))
const campIds = c => c.kind === 'safe' ? c.accountIds : [c.accountId]
const campLive = c => c.status === 'running' || c.status === 'paused'
const campPct = c => { const n = c.counts, goal = n.pending + n.sent + n.failed; return goal ? Math.round((n.sent + n.failed) / goal * 100) : 0 }
const share = (v, of) => of ? `${Math.round(v / of * 100)}%` : ''
// Cómo sale un envío (se lee en su menú ⋯)
function campInfo(c) {
	if (c.kind !== 'safe') return `Plantilla ${c.template} · ${c.perHour} por hora · de ${c.startHour}:00 a ${c.endHour}:00`
	if (c.forced) return `Urgente: sin topes ni horario del envío · pausas de ${minText(c.minDelay, c.maxDelay)} · solo de 7:00 a 22:00 (hora de cada cliente)`
	return `Modo seguro: ${c.autoRamp ? 'sube poco a poco hasta ' : ''}${c.dailyPerNumber} al día por número · ${c.hourlyPerNumber || 8} por hora · pausas de ${minText(c.minDelay, c.maxDelay)} · de ${c.startHour}:00 a ${c.endHour}:00`
}
// En qué va: una palabra con su color, un renglón y, si hace falta, el porqué
function campState(c) {
	const later = c.startAt && c.status === 'running', waiting = c.status === 'running' && (c.note === 'limit' || c.note === 'limit-safe' || /^Esperando/.test(c.note || ''))
	const [word, tone] = later ? ['Programado', 'blue'] : waiting ? ['En espera', 'orange'] : { running: [c.forced ? 'Urgente' : 'Enviando', 'green'], paused: ['En pausa', 'orange'], done: ['Terminado', 'gray'], cancelled: ['Cancelado', 'gray'] }[c.status]
	const end = c.eta && c.status === 'running' ? whenText(Math.ceil(c.eta / 600000) * 600000, false) : ''
	const more = later ? `empieza ${whenText(c.startAt).replace(/^las/, 'a las')}` : !end ? '' : waiting ? `termina ${end.replace(/^las/, 'a las')}` : `hasta ${end}`
	const why = later || !campLive(c) ? ''
		: c.note === 'limit' ? 'Se alcanzó el límite diario de Meta. Sigue solo.'
		: c.note === 'limit-safe' ? 'Esperando a que alguno de sus números pueda mandar.'
		: c.next?.night ? 'Ya es tarde para cobrar: por ley solo se escribe de 7:00 a 22:00 en la hora de cada cliente.' : c.note || ''
	return { word: c.forced && campLive(c) && !later ? IC.bolt + word : word, tone, more, why, later, waiting, bad: !waiting && /rechaz|error|pausó|bloque|restring|no se pudo|ningún/i.test(why) }
}

// Aro de avance, como los de Actividad (p de 0 a 100)
const ring = p => `<svg class="ring" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="45"/><circle cx="50" cy="50" r="45" pathLength="100" style="stroke-dasharray:${p > 0 ? Math.max(1, p) : 0} 100${p > 0 ? '' : ';opacity:0'}"/></svg>`
// Un número dentro de un envío: su foto a color; si no está mandando, en gris
const face = (a, out) => `<span class="face${out && !out.soft ? ' off' : ''}" style="--c:${esc(a.color)}"><span class="pic">${esc(accInitials(a.name))}${accPhoto(a)}</span></span>`
// Los números del envío, en el mismo orden (los apartados de este envío van con los que no mandan)
const campFaces = c => campIds(c).map(id => ({ a: account(id), out: c.kind === 'safe' ? campAccOut(id, c) : null })).filter(x => x.a).map(x => ({ ...x, n: Math.max(accRank(x.a), x.out && !x.out.soft ? 1 : 0) })).sort((x, y) => x.n - y.n)
function facesHtml(c) {
	// Cuántas por renglón: los menos renglones posibles, y con el mayor ancho para que se lean los nombres
	const list = campFaces(c), n = list.length, cols = [4, 5, 6].find(k => Math.ceil(n / k) === Math.ceil(n / 6)) || 4
	return `<a class="faces" style="--cols:${cols}" href="#/envio/${c.id}" aria-label="Ver los ${n} números">${list.map(({ a, out }) => `<span class="fc" data-key="n${a.id}" title="${esc(a.name)}${out ? ' · ' + esc(out.text) : ''}">${face(a, out)}<small>${esc(a.name)}</small></span>`).join('')}</a>`
}
// Fotos encimadas, para los renglones chicos
function facePile(ids) {
	const list = ids.map(account).filter(Boolean), more = list.length > 3 ? list.length - 2 : 0
	return `<span class="pile n${Math.min(3, list.length)}">${list.slice(0, more ? 2 : 3).map(a => accAvatar(a, 'xs')).join('')}${more ? `<span class="acc-av xs plus">+${more}</span>` : ''}</span>`
}
// Cuándo sale el que sigue y desde qué número
function campNext(c, st) {
	if (!c.next || c.status !== 'running' || st.later) return ''
	const a = account(c.next.accountId); if (!a) return ''
	return `<div class="cmp-next next-send" data-key="next" data-at="${c.next.at}" data-sending="${c.next.sending ? 1 : 0}">${accAvatar(a, 'sm')}<span class="grow"><small>${c.next.sending ? 'Escribiendo ahora' : 'Sigue'}</small><b>${esc(a.name)}${c.next.typing > 1 ? ` y ${c.next.typing - 1} más` : ''}</b></span>${c.next.sending ? '<i class="typing"><u></u><u></u><u></u></i>' : `<span class="cd">${esc(nextWhen(c.next.at))}</span>`}</div>`
}
// Botones con su dibujo arriba, como los de un contacto en el iPhone
const actTile = (act, val, icon, text, cls = '') => `<button class="act ${cls}" data-act="${act}" data-val="${val}">${icon}<span>${text}</span></button>`
function campActs(c, all) {
	const n = c.counts, live = campLive(c), safe = c.kind === 'safe', quiet = safe && !live && n.sent > n.replied
	return [
		c.status === 'running' && actTile('camp', `${c.id}:pause`, IC.pause, 'Pausar'),
		c.status === 'paused' && actTile('camp', `${c.id}:resume`, IC.play, 'Reanudar', 'main'),
		safe && live && n.pending && actTile('camp-force', c.id, IC.bolt, c.forced ? 'Quitar urgente' : 'Enviar ya', c.forced ? 'on' : ''),
		safe && live && n.pending && !c.forced && actTile('camp-extra', c.id, IC.plus, c.extraToday ? `+${c.extraToday} hoy` : 'Más hoy'),
		(all || !live) && quiet && `<button class="act" data-act="camp-repeat" data-who="noreply" data-val="${c.id}">${IC.reply}<span>Seguimiento</span></button>`,
		all && safe && !live && actTile('camp-repeat', c.id, IC.repeat, 'Repetir'),
		all && `<a class="act" href="/api/campaigns/${c.id}/export?token=${enc(S.token)}" download>${IC.download}<span>Excel</span></a>`
	].filter(Boolean).join('')
}
function campCard(c) {
	const n = c.counts, st = campState(c), pct = campPct(c), acts = campActs(c)
	const cell = (label, v, sub) => `<div><small>${label}</small><b>${num(v)}</b><em>${sub || '&nbsp;'}</em></div>`
	return `<article class="group cmp ${st.tone}" data-key="c${c.id}">
		<header><a class="cmp-top" href="#/envio/${c.id}"><span class="cmp-ring">${ring(pct)}<b>${pct}<i>%</i></b></span><span class="grow"><b>${esc(c.name)}</b><small><em>${st.word}</em>${st.more ? ` · ${esc(st.more)}` : ''}</small></span></a><button class="icon-btn" data-act="camp-menu" data-val="${c.id}" aria-label="Más opciones">${IC.dots}</button></header>
		${facesHtml(c)}
		<div class="cmp-nums">${cell('Enviados', n.sent, `de ${num(n.pending + n.sent + n.failed)}`)}${cell('Leídos', n.read, share(n.read, n.sent))}${cell('Contestaron', n.replied, share(n.replied, n.sent))}${cell('Faltan', n.pending, n.failed ? `<span class="bad">${plural(n.failed, 'fallido', 'fallidos')}</span>` : '')}</div>
		${st.why ? `<p class="cmp-why ${st.bad ? 'bad' : ''}">${st.bad ? IC.warnT : IC.info}<span>${esc(st.why)}</span></p>` : ''}
		${campNext(c, st)}
		${acts ? `<div class="acts">${acts}</div>` : ''}
	</article>`
}
// Los que ya terminaron ocupan un renglón
function campRow(c) {
	const n = c.counts
	return `<a class="item cmp-row" data-key="c${c.id}" href="#/envio/${c.id}">${facePile(campIds(c))}<span class="grow"><b>${esc(c.name)}</b><small>${[c.status === 'cancelled' ? 'Cancelado' : '', plural(n.sent, 'enviado', 'enviados'), n.sent ? n.replied ? `${share(n.replied, n.sent)} contestó` : 'sin respuestas' : '', n.failed ? `<span class="bad">${plural(n.failed, 'fallido', 'fallidos')}</span>` : ''].filter(Boolean).join(' · ')}</small></span>${IC.chevron}</a>`
}
// Pone al día lo que esté a la vista: la lista de envíos o la página de uno
function renderCampaignList() {
	const r = route()
	if (r.name === 'envio') return renderCampaignPage(Number(r.arg))
	const el = $('#camp-list')
	if (!el) return
	if (S.campOk) el.parentElement.classList.remove('first-time')
	if (!S.campaigns.length) {
		patch(el, S.campOk ? `<div class="cmp-empty"><span>${IC.send}</span><b>Sin envíos</b><p>Manda recordatorios a una lista: se reparten entre tus números, poco a poco y en horario.</p><button class="btn-soft main" data-act="new-campaign">Nuevo envío</button></div>` : '<div class="group cmp ghost"></div>')
		return
	}
	// Primero los que están saliendo, luego los que esperan, los programados y los pausados; los que ya terminaron van juntos abajo
	const turn = c => { const st = campState(c); return c.status === 'paused' ? 3 : st.later ? 2 : st.waiting ? 1 : 0 }
	const live = S.campaigns.filter(campLive).sort((a, b) => turn(a) - turn(b) || b.id - a.id)
	const old = S.campaigns.filter(c => !campLive(c)).sort((a, b) => b.id - a.id)
	const shown = S.campAll || old.length <= 5 ? old : old.slice(0, 4)
	patchFlow(el, `${live.length ? `<div class="cmp-live" data-key="live">${live.map(campCard).join('')}</div>` : ''}
		${old.length ? `<div class="section" data-key="ot">Terminados</div><div class="group" data-key="old">${shown.map(campRow).join('')}${shown.length < old.length ? `<button class="btn" data-key="more" data-act="camp-all">Ver los otros ${old.length - shown.length}</button>` : ''}</div>` : ''}`)
}

// ---------- Página de un envío ----------
function renderCampaignPage(id, fresh, enter) {
	const view = $('#view')
	if (fresh || enter || !$('#cmp-page')) {
		if (!enter) drawPage(view, `${navBar('', '#/campaigns', 'Envíos', `<button class="icon-btn" data-act="camp-menu" data-val="${id}" aria-label="Más opciones">${IC.dots}</button>`)}<div class="settings cmp-page" id="cmp-page"></div>`)
		if (fresh || enter) fetchLast('/campaigns').then(list => { S.campaigns = list; S.campOk = true; if (route().name === 'envio') renderCampaignPage(Number(route().arg)) }).catch(e => toast(e.message))
	}
	const c = campOf(id), el = $('#cmp-page')
	if (!c) return patch(el, S.campOk ? '<div class="cmp-empty"><b>Este envío ya no existe</b><p>Los terminados se borran solos un día después.</p></div>' : '<div class="group cmp ghost"></div>')
	const n = c.counts, st = campState(c), pct = campPct(c), safe = c.kind === 'safe', live = campLive(c)
	const baja = n.optout ?? Math.max(0, n.skipped - (n.withChat || 0))
	const row = (text, v, sub = '', act = '') => `<${act ? 'button' : 'div'} class="item kv"${act ? ` data-act="${act}" data-val="${c.id}"` : ''}><span class="grow">${text}</span>${sub ? `<span class="muted">${sub}</span>` : ''}<b>${num(v)}</b>${act ? IC.chevron : ''}</${act ? 'button' : 'div'}>`
	const mine = ({ a, out }) => {
		const b = c.byAccount?.[a.id] || { sent: 0, replied: 0 }, t = live && c.turns?.[a.id]
		// Lo que lleva hoy (entre todos los envíos) contra su tope y, si ya lo completó, cuándo sigue
		const today = !t ? '' : t.limit ? `${t.today} de ${Math.max(t.limit, t.today)} hoy` : t.today ? `${t.today} hoy` : ''
		const wait = !t?.why ? '' : t.why === 'stuck' ? '<span class="bad">no ha podido mandar</span>' : t.at ? `sigue ${whenText(t.at, false).replace(/^las /, '').replace(/^mañana .*/, 'mañana')}` : ''
		const sub = live && out ? `<small class="acc-h${out.soft ? '' : ' red'}">${esc(out.text)}</small>` : `<small>${[today, wait || (b.replied ? `contestan ${share(b.replied, b.sent)}` : b.sent ? 'sin respuestas' : '')].filter(Boolean).join(' · ') || (live ? 'Todavía no manda' : 'No mandó')}</small>`
		return `<a class="item acc-row" data-key="n${a.id}" href="#/account/${a.id}">${accAvatar(a, '', live ? out : accOut(a))}<span class="grow"><b>${esc(a.name)}</b>${sub}</span><span class="cmp-mine"><b>${num(b.sent)}</b><small>envió</small></span>${IC.chevron}</a>`
	}
	const faces = campFaces(c), free = safe && live && S.accounts.some(a => a.kind !== 'cloud' && !c.accountIds.includes(a.id))
	const shown = S.campNums || faces.length <= 7 ? faces : faces.slice(0, 6)
	const extra = [
		n.failed && c.status !== 'cancelled' && `<button class="item" data-act="camp-retry" data-val="${c.id}"><span class="set-ic" style="--c:#FF9500">${IC.repeat}</span><span class="grow">Reintentar ${plural(n.failed, 'fallido', 'fallidos')}</span>${IC.chevron}</button>`,
		baja && c.status !== 'cancelled' && `<button class="item" data-act="camp-optouts" data-val="${c.id}"><span class="set-ic" style="--c:#8E8E93">${IC.ban}</span><span class="grow">Enviar también a ${num(baja)} con BAJA</span>${IC.chevron}</button>`,
		safe && live && `<button class="item" data-act="camp-repeat" data-val="${c.id}"><span class="set-ic" style="--c:#5856D6">${IC.repeat}</span><span class="grow">Repetir este envío</span>${IC.chevron}</button>`
	].filter(Boolean)
	const text = c.kind === 'safe' ? c.message === '{{1}}' ? '' : c.message : ''
	patchFlow(el, `
		<div class="cmp-hero ${st.tone}" data-key="hero">
			<span class="cmp-ring big">${ring(pct)}<b>${pct}<i>%</i></b></span>
			<h2>${esc(c.name)}</h2>
			<p><em>${st.word}</em>${st.more ? ` · ${esc(st.more)}` : ''}</p>
		</div>
		<div class="acts wide" data-key="acts">${campActs(c, true)}</div>
		${st.why ? `<p class="cmp-why out ${st.bad ? 'bad' : ''}" data-key="why">${st.bad ? IC.warnT : IC.info}<span>${esc(st.why)}</span></p>` : ''}
		${campNext(c, st)}
		<div class="section" data-key="t1">Resultados</div>
		<div class="group" data-key="g1">
			${row('Enviados', n.sent, `de ${num(n.pending + n.sent + n.failed)}`)}
			${row('Leídos', n.read, share(n.read, n.sent))}
			${row('Contestaron', n.replied, share(n.replied, n.sent))}
			${live ? row('Faltan', n.pending) : ''}
			${n.failed ? row('Fallidos', n.failed, '', 'camp-failed') : ''}
			${baja ? row('Con BAJA (no se les mandó)', baja) : ''}
			${n.withChat ? row('Ya tenían chat con tus números', n.withChat) : ''}
		</div>
		${extra.length ? `<div class="group" style="margin-top:20px" data-key="g2">${extra.join('')}</div>` : ''}
		<div class="section" data-key="t3">${faces.length === 1 ? 'Número' : `${faces.length} números`}</div>
		<div class="group" data-key="g3">${shown.map(mine).join('')}${shown.length < faces.length ? `<button class="btn" data-act="camp-nums">Ver los otros ${faces.length - shown.length}</button>` : ''}${free ? `<button class="btn" data-act="camp-add-acc" data-val="${c.id}">Agregar números</button>` : ''}</div>
		${c.allSenders ? `<p class="hint" data-key="h3">Cada contacto recibe un mensaje de cada número.</p>` : ''}
		${text ? `<div class="section" data-key="t4">Mensaje</div><div class="sf-bubble" data-key="g4"><div>${esc(firstSpin(text)).replace(/\{\{(\d+)\}\}/g, '<i class="var">dato $1</i>')}</div></div>` : ''}
		<p class="hint" data-key="h4">${esc(campInfo(c))}</p>
		<div class="group" style="margin-top:20px" data-key="g5">${live ? `<button class="btn danger" data-act="camp" data-val="${c.id}:cancel">Cancelar envío</button>` : `<button class="btn danger" data-act="camp-del" data-val="${c.id}">Eliminar</button>`}</div>`)
}
function campMenu(id) {
	const c = campOf(id); if (!c) return
	const n = c.counts, live = campLive(c), safe = c.kind === 'safe'
	actionSheet(campInfo(c), [
		safe && live && n.pending && S.accounts.some(a => a.kind !== 'cloud' && !c.accountIds.includes(a.id)) && { act: 'camp-add-acc', val: id, text: 'Agregar números', icon: IC.plus },
		safe && { act: 'camp-repeat', val: id, text: 'Repetir este envío', icon: IC.repeat },
		n.failed && { act: 'camp-failed', val: id, text: `Ver ${plural(n.failed, 'fallido', 'fallidos')}`, icon: IC.warnT },
		{ href: `/api/campaigns/${id}/export?token=${enc(S.token)}`, text: 'Descargar Excel', icon: IC.download },
		live ? { act: 'camp', val: `${id}:cancel`, text: 'Cancelar envío', icon: IC.x, danger: true } : { act: 'camp-del', val: id, text: 'Eliminar', icon: IC.trash, danger: true }
	].filter(Boolean))
}
// Volver a mandar un envío: a todos, a los que no han contestado o a los que se quedaron sin mensaje
async function repeatCampaign(id, who) {
	const c = S.campaigns.find(x => x.id === id); if (!c) return
	const n = c.counts, all = c.contacts || n.pending + n.sent + n.failed + n.skipped
	if (!who) {
		const quiet = Math.max(0, n.sent - n.replied), left = c.status === 'running' ? 0 : n.pending + n.failed + n.skipped
		return actionSheet('¿A quién se lo mandas? Se abre el envío listo para que lo revises antes de iniciar.', [
			quiet && { act: 'camp-repeat-go', val: `${id}:noreply`, text: c.allSenders ? 'A los que no han contestado' : `A los que no han contestado (${num(quiet)})` },
			left && !c.allSenders && { act: 'camp-repeat-go', val: `${id}:left`, text: `A los que se quedaron sin mensaje (${num(left)})` },
			{ act: 'camp-repeat-go', val: `${id}:all`, text: `A toda la lista (${num(all)})` }
		].filter(Boolean))
	}
	try {
		const d = await api('GET', `/campaigns/${id}/repeat?who=${who}`)
		if (!d.rows.length) return toast('No hay contactos para ese envío')
		openNewSafeCampaign({ ...d, name: who === 'noreply' ? `${d.name.replace(/ · seguimiento$/, '')} · seguimiento` : d.name })
	} catch (e) { toast(e.message) }
}

function parseList(text) {
	return text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
		const parts = l.split(l.includes('\t') ? '\t' : l.includes(';') ? ';' : ',').map(x => x.trim().replace(/^"|"$/g, ''))
		return { phone: parts[0], params: parts.slice(1) }
	}).filter(r => r.phone.replace(/\D/g, '').length >= 10)
}

// "Número + mensaje por línea": el teléfono al inicio y TODO lo demás es su mensaje
function parseNumMsg(text) {
	return text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
		const m = l.match(/^["']?\s*(\+?[\d][\d\s\-().]{8,})[\s,:\-–—]+(.+)$/s)
		if (!m) return null
		const phone = m[1].replace(/\D/g, '')
		const msg = m[2].trim()
		return phone.length >= 10 && msg ? { phone, params: [msg] } : null
	}).filter(Boolean)
}

function openNewCampaign() {
	const normal = S.accounts.filter(a => a.kind !== 'cloud')
	const cloud = S.accounts.filter(a => a.kind === 'cloud')
	if (!cloud.length) return openNewSafeCampaign()
	if (!normal.length) return openNewCloudCampaign()
	sheet('Nuevo envío', `
		<div class="group">
			<button class="btn" data-act="new-safe"><b>🛡️ Modo seguro</b><small style="display:block;color:var(--muted)">Con tus números de WhatsApp normal, gratis, poco a poco.</small></button>
			<button class="btn" data-act="new-cloud"><b>✅ API oficial</b><small style="display:block;color:var(--muted)">Con plantillas aprobadas por Meta.</small></button>
		</div>`)
}

// Manda un Excel o CSV al servidor y regresa las filas con el teléfono primero
async function readListFile(file) {
	const fd = new FormData()
	fd.append('file', file)
	return api('POST', '/list-file', fd, true)
}
const hourOpts = (from, to, sel) => Array.from({ length: to - from + 1 }, (_, i) => from + i).map(h => `<option value="${h}"${h === sel ? ' selected' : ''}>${h === 24 ? '12:00 a.m.' : fmtDate(new Date(2024, 0, 1, h), 'es-MX', { hour: 'numeric', minute: '2-digit' })}</option>`).join('')

// Envío con tus números (modo seguro). «pre» trae un envío anterior para repetirlo
function openNewSafeCampaign(pre) {
	const normal = byState(S.accounts.filter(a => a.kind !== 'cloud' && !['logged_out', 'blocked'].includes(a.status)))
	if (!normal.length) return toast('Primero vincula un número de WhatsApp en Cuentas')
	const d = pre || S.campDraft || {}
	const own = pre ? pre.message === '{{1}}' && pre.rows.every(r => r.params.length === 1) : Boolean(d.perline)
	const list = pre ? pre.rows.map(r => own ? `${r.phone} ${r.params[0]}` : [r.phone, ...r.params].join('\t')).join('\n') : d.list || ''
	const picked = d.accountIds && new Set(d.accountIds)
	const usable = a => a.status === 'connected'
	const checked = a => usable(a) && (picked ? picked.has(a.id) : !a.reserve)
	const sw = (id, text, sub, on) => swRow(text, sub, `id="${id}"`, on)
	const accRow = a => { const h = shortHealth(a); return `<label class="item sf-num"><input type="checkbox" class="sf-acc" value="${a.id}"${usable(a) ? '' : ' disabled'}${checked(a) ? ' checked' : ''}>${accAvatar(a, 'sm')}<span class="grow">${esc(a.name)}${a.reserve ? ' <em>Reserva</em>' : ''}${h ? `<small class="acc-h ${h[0]}">${esc(h[1])}</small>` : ''}</span><span class="set-val" data-cap="${a.id}">${usable(a) ? '' : statusText(a)}</span></label>` }
	sheet(pre ? 'Repetir envío' : 'Nuevo envío', `
		${!pre && d.list ? '<p class="hint sf-back">Seguiste donde te quedaste. <button type="button" class="link" id="sf-clean">Empezar de cero</button></p>' : ''}
		<div class="group" style="margin-top:10px"><div class="item"><input type="text" id="sf-name" maxlength="80" placeholder="Nombre del envío, ej. Recordatorios lunes" value="${esc(d.name || '')}"></div></div>
		<div class="section">Contactos</div>
		<div class="group">
			<div class="item"><textarea id="sf-list" rows="4" spellcheck="false"></textarea></div>
			<div class="sf-tools"><label class="btn-soft">${IC.table}Cargar Excel o CSV<input type="file" id="sf-file" accept=".xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden></label><button type="button" class="btn-soft" id="sf-validate">Quitar los que no tienen WhatsApp</button></div>
			${sw('sf-perline', 'Cada línea trae su propio mensaje', 'El número y a un lado lo que se le manda', own)}
		</div>
		<p class="hint" id="sf-count"></p>
		<div class="hint" id="sf-invalid"></div>
		<div id="sf-msg-wrap"${own ? ' hidden' : ''}>
			<div class="section">Mensaje</div>
			<div class="group">
				<div class="item"><textarea id="sf-msg" class="grows" rows="4" placeholder="Hola {{1}}, te escribo por tu saldo pendiente de \${{2}}. ¿Te puedo compartir opciones para ponerte al corriente?">${esc(own ? '' : d.message || '')}</textarea></div>
				<div class="sf-tools" id="sf-cols" hidden></div>
			</div>
		</div>
		<div id="sf-prev"></div>
		<div id="sf-review"></div>
		<p class="hint" id="sf-tip">Para que no salga igual siempre, escribe variantes: <i>{Hola|Qué tal|Buen día} {{1}}</i> manda una al azar en cada envío.</p>
		<div class="section">Quién lo manda</div>
		<div class="group">${fold('sf-accs', '<span id="sf-accs-t">Tus números</span>', '<span id="sf-accs-s">…</span>', `${normal.length > 3 ? '<div class="sf-tools"><button type="button" class="btn-soft" data-all="1">Marcar todos</button><button type="button" class="btn-soft" data-all="">Ninguno</button></div>' : ''}${normal.map(accRow).join('')}`, { open: normal.length < 5 })}</div>
		<div class="section">Cuándo y a qué ritmo</div>
		<div class="group">
			<label class="item"><span class="grow">Empezar<small id="sf-at-t">En cuanto lo inicies</small></span><input type="datetime-local" id="sf-at" value="${esc(d.at || '')}"></label>
			${fold('sf-pace', 'Ritmo', '<span id="sf-pace-t">…</span>', `
				<label class="item"><span class="grow">Máximo al día por número</span><input type="number" class="num" id="sf-daily" value="${d.dailyPerNumber || 30}" min="1" max="200" inputmode="numeric"></label>
				<label class="item"><span class="grow">Máximo por hora por número</span><input type="number" class="num" id="sf-hourly" value="${d.hourlyPerNumber || 8}" min="1" max="60" inputmode="numeric"></label>
				<div class="item"><span class="grow">Pausa entre mensajes (min)</span><input type="number" class="num" id="sf-min" value="${Math.round((d.minDelay || 120) / 60)}" min="1" max="60" inputmode="numeric" aria-label="Pausa mínima en minutos"><span class="muted">a</span><input type="number" class="num" id="sf-max" value="${Math.round((d.maxDelay || 300) / 60)}" min="1" max="120" inputmode="numeric" aria-label="Pausa máxima en minutos"></div>
				<div class="item"><span class="grow">Horario</span><select id="sf-start" class="pick-val" aria-label="Desde">${hourOpts(0, 23, d.startHour ?? 9)}</select><span class="muted">a</span><select id="sf-end" class="pick-val" aria-label="Hasta">${hourOpts(1, 24, d.endHour ?? 19)}</select></div>
				${sw('sf-ramp', 'Subir poco a poco', 'Cada número manda según su salud: empieza con 10 al día y sube cuando ya está sano', d.autoRamp !== false)}`)}
			${sw('sf-skipchats', 'Desde un número sin chat', 'Si un número ya tiene chat con ese cliente, se lo manda otro. Si todos ya lo tienen, se brinca', pre ? false : d.skipChats !== false)}
			${sw('sf-optouts', 'Incluir a quienes tienen BAJA', '', d.optouts ?? store.get('optoutsIn', false))}
			${sw('sf-forced', 'Urgente: ignorar los límites', 'Sale ya, sin topes ni horario del envío. Solo respeta las pausas y el horario legal (7:00 a 22:00). Sube el riesgo de restricción', Boolean(d.forced))}
		</div>
		<div class="sf-go"><button type="button" class="btn primary" id="sf-go">Iniciar envío</button></div>`, el => {
		const q = id => $('#' + id, el)
		const listEl = q('sf-list'), msgEl = q('sf-msg'), goBtn = q('sf-go')
		let cols = d.cols || [], cacheKey = null, cached = [], sent = false
		listEl.value = list
		const perlineOn = () => q('sf-perline').checked
		// La lista solo se vuelve a leer cuando cambia (con miles de renglones se sentiría al escribir el mensaje)
		const rowsNow = () => {
			const key = perlineOn() + listEl.value
			if (key !== cacheKey) { cacheKey = key; cached = perlineOn() ? parseNumMsg(listEl.value) : parseList(listEl.value) }
			return cached
		}
		const phoneOfLine = l => (perlineOn() ? parseNumMsg(l) : parseList(l))[0]?.phone
		const linesNow = () => listEl.value.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
		const val = id => Number(q(id).value)
		const chosen = () => [...el.querySelectorAll('.sf-acc:checked')].map(i => account(Number(i.value))).filter(Boolean)
		const fill = r => msgEl.value.replace(/\{\{(\d+)\}\}/g, (m, n) => r.params[n - 1] || '')
		const count = () => {
			const perline = perlineOn(), rows = rowsNow(), accs = chosen(), forced = q('sf-forced').checked, ramp = q('sf-ramp').checked
			const daily = val('sf-daily') || 30, hours = Math.max(1, val('sf-end') - val('sf-start'))
			// Lo que de verdad puede mandar hoy cada número marcado: su salud, sus topes y lo que ya mandó
			let today = 0, perDay = 0, able = 0
			for (const a of normal.filter(usable)) {
				const h = a.health, max = Math.max(1, Math.round(daily * (h?.dayFactor ?? 1)))
				const cap = h?.restUntil ? (a.restAllow || 0) : h?.restrictedUntil || h?.level === 'red' ? 0 : h?.manual || (ramp && h ? Math.min(max, h.suggestedDaily) : max)
				const free = Math.max(0, cap - (a.sentToday || 0))
				$(`[data-cap="${a.id}"]`, el).textContent = forced ? '' : cap ? `${free} hoy` : 'En pausa'
				if (accs.includes(a)) { today += free; able += cap; perDay += Math.min(cap, (val('sf-hourly') || 8) * hours) }
			}
			const n = rows.length, people = new Set(rows.map(r => r.phone.replace(/\D/g, '').slice(-10))).size
			const total = perline ? n : people, bad = linesNow().length - n
			const days = !perDay ? 0 : total <= today ? 1 : 1 + Math.ceil((total - today) / perDay)
			q('sf-count').innerHTML = !n ? (perline ? 'Pega una línea por contacto: el número y a un lado su mensaje.' : 'Pega la lista o carga tu archivo. Primero va el teléfono (10 dígitos) y después lo que quieras usar en el mensaje: nombre, monto, fecha…')
				: `<b>${perline && people < n ? `${num(n)} mensajes para ${plural(people, 'número', 'números')}` : plural(total, 'contacto', 'contactos')}</b>${!perline && people < n ? ` · ${plural(n - people, 'repetido', 'repetidos')} (reciben uno solo)` : ''}${bad > 0 ? ` · <span class="bad">${plural(bad, 'línea', 'líneas')} sin teléfono válido</span>` : ''}${perline && people < n ? '<br>Si un número viene en varias líneas, cada una le llega de un número tuyo distinto.' : ''}`
			q('sf-accs-t').textContent = accs.length === normal.length && accs.length > 1 ? `Todos tus números (${accs.length})` : accs.length === 1 ? accs[0].name : `${accs.length} de ${normal.length} números`
			q('sf-accs-s').innerHTML = !accs.length ? '<span class="bad">Marca al menos uno</span>'
				: forced ? 'Sin topes: sale en cuanto se pueda, con pausas'
				: !today ? `<span class="bad">${able ? 'Ya mandaron su máximo de hoy' : 'Ahorita ninguno puede mandar'}</span>`
				: total ? (total <= today ? 'Alcanza para mandar todo hoy' : `Hoy salen ${num(today)} · termina en unos ${days} días`) : `Hoy pueden mandar ${num(today)}`
			q('sf-pace-t').textContent = `${daily} al día por número · ${val('sf-hourly') || 8} por hora · pausas de ${val('sf-min') || 2} a ${val('sf-max') || 5} min · de ${q('sf-start').selectedOptions[0].textContent} a ${q('sf-end').selectedOptions[0].textContent}`
			q('sf-at-t').textContent = q('sf-at').value ? 'Programado' : 'En cuanto lo inicies'
			// Así se ve el del primer contacto
			const text = perline ? rows[0]?.params[0] || '' : msgEl.value.trim() ? spin(rows[0] ? fill(rows[0]) : msgEl.value) : ''
			q('sf-prev').innerHTML = text ? `<div class="sf-bubble"><div>${esc(text)}</div><small>${rows[0] ? `Así le llega a ${esc(fmtPhone(rows[0].phone.replace(/\D/g, '').replace(/^(\d{10})$/, '521$1')))}` : 'Así se ve'}</small></div>` : ''
			q('sf-review').innerHTML = perline ? '' : reviewHTML(msgEl.value)
			q('sf-tip').hidden = perline
			// Columnas de la lista para meterlas en el mensaje con un toque
			const first = rows[0]?.params || []
			q('sf-cols').hidden = perline || !first.length
			patch(q('sf-cols'), first.slice(0, 8).map((v, i) => `<button type="button" class="btn-soft" data-col="${i + 1}">${IC.plus}${esc(cols[i] || v || `Columna ${i + 2}`).slice(0, 24)}</button>`).join(''))
			goBtn.textContent = n ? (q('sf-at').value ? 'Programar' : 'Enviar') + ` a ${plural(perline ? people : total, 'contacto', 'contactos')}` : 'Iniciar envío'
		}
		const place = () => {
			q('sf-msg-wrap').hidden = perlineOn()
			listEl.placeholder = perlineOn()
				? '6642047600 Hola Luis, te recuerdo tu pago de hoy\n5562096467 Buenas tardes Liliana, no olvides tu compromiso'
				: '8112345678, Juan, 1500\n8187654321, Laura, 900'
		}
		q('sf-perline').addEventListener('change', place)
		// Si pegas números con su mensaje a un lado, se detecta solo
		listEl.addEventListener('input', () => {
			if (perlineOn() || msgEl.value.trim()) return
			const lines = linesNow()
			const mine = lines.filter(l => !/[,;\t]/.test(l) && /^\+?\d[\d\s\-().]{8,}\s+.*\p{L}/u.test(l))
			if (mine.length && mine.length >= lines.length / 2) { q('sf-perline').checked = true; place() }
		})
		let timer
		const soon = () => { clearTimeout(timer); timer = setTimeout(count, listEl.value.length > 20000 ? 250 : 60) }
		el.querySelectorAll('input, textarea, select').forEach(i => { i.addEventListener('input', soon); i.addEventListener('change', soon) })
		q('sf-cols').onclick = e => {
			const b = e.target.closest('[data-col]'); if (!b) return
			msgEl.setRangeText(`{{${b.dataset.col}}}`, msgEl.selectionStart, msgEl.selectionEnd, 'end')
			msgEl.focus()
			count()
		}
		el.querySelectorAll('[data-all]').forEach(b => { b.onclick = () => { el.querySelectorAll('.sf-acc:not(:disabled)').forEach(i => { i.checked = Boolean(b.dataset.all) }); count() } })
		if (q('sf-clean')) q('sf-clean').onclick = () => { sent = true; S.campDraft = null; openNewSafeCampaign() }
		q('sf-validate').onclick = async () => {
			const lines = linesNow(), rows = rowsNow(), btn = q('sf-validate'), label = btn.textContent
			if (!rows.length) return toast('Primero pega o carga la lista')
			btn.disabled = true
			btn.textContent = `Revisando ${num(rows.length)} números… (unos ${Math.max(1, Math.ceil(rows.length / 20 * 1.3 / 60))} min)`
			try {
				const { valid, invalid, unchecked } = await api('POST', '/validate-list', { phones: rows.map(r => r.phone), accountIds: chosen().map(a => a.id) })
				if (unchecked) setTimeout(() => toast(`${unchecked} números quedaron sin revisar (límite de consultas por número). Se dejaron en la lista.`, 8000), 3600)
				const ok = new Set(valid)
				// Se conservan solo las filas con WhatsApp (y las que no parecen teléfono, como encabezados, se quitan)
				listEl.value = lines.filter(l => ok.has(phoneOfLine(l))).join('\n')
				count()
				q('sf-invalid').innerHTML = invalid.length
					? `<details><summary>Se quitaron ${invalid.length} sin WhatsApp</summary><div style="white-space:pre-wrap">${esc(invalid.join('\n'))}</div></details>`
					: 'Todos los números tienen WhatsApp.'
				toast(`${valid.length} con WhatsApp · ${invalid.length} quitados`)
			} catch (e) { toast(e.message, 6000) } finally {
				btn.disabled = false
				btn.textContent = label
			}
		}
		q('sf-file').onchange = async e => {
			const f = e.target.files[0], before = listEl.value, was = perlineOn()
			e.target.value = ''
			if (!f) return
			try {
				const r = await readListFile(f)
				if (!r.rows.length) return toast('El archivo no trae ningún teléfono válido', 5000)
				// Una sola columna con textos largos = cada quien trae ya su mensaje
				const only = r.columns.length === 1 && r.rows.reduce((n, x) => n + x[1].length, 0) / r.rows.length > 40
				if (only !== was) { q('sf-perline').checked = only; place() }
				cols = only ? [] : r.columns
				listEl.value = r.rows.map(x => only ? `${x[0]} ${x[1]}` : x.join('\t')).join('\n')
				count()
				q('sf-invalid').innerHTML = r.bad.length ? `<details><summary>${plural(r.bad.length, 'fila', 'filas')} del archivo sin teléfono válido</summary><div style="white-space:pre-wrap">${esc(r.bad.join('\n'))}</div></details>` : ''
				toast(`${plural(r.rows.length, 'contacto cargado', 'contactos cargados')}`, 6000, before.trim() ? { text: 'Deshacer', run: () => { listEl.value = before; q('sf-perline').checked = was; place(); count() } } : undefined)
			} catch (err) { toast(err.message, 6000) }
		}
		// Si cierras la hoja sin mandar, lo que llevabas se queda guardado
		el._closing = el._closed = () => {
			if (sent || pre) return
			S.campDraft = listEl.value.trim() || msgEl.value.trim() ? {
				name: q('sf-name').value, list: listEl.value, message: msgEl.value, perline: perlineOn(), cols, accountIds: chosen().map(a => a.id), at: q('sf-at').value,
				dailyPerNumber: val('sf-daily'), hourlyPerNumber: val('sf-hourly'), minDelay: val('sf-min') * 60, maxDelay: val('sf-max') * 60, startHour: val('sf-start'), endHour: val('sf-end'),
				autoRamp: q('sf-ramp').checked, skipChats: q('sf-skipchats').checked, optouts: q('sf-optouts').checked, forced: q('sf-forced').checked
			} : null
		}
		place()
		count()
		goBtn.onclick = async () => {
			const perline = perlineOn(), rows = rowsNow(), accountIds = chosen().map(a => a.id)
			const message = perline ? '{{1}}' : msgEl.value.trim()
			if (!rows.length) return toast(perline ? 'Pega los números con su mensaje' : 'Falta la lista de contactos')
			if (!perline && !message) return toast('Escribe el mensaje')
			if (!accountIds.length) return toast('Marca al menos un número conectado')
			if (val('sf-end') <= val('sf-start')) return toast('El horario termina antes de empezar')
			const sample = perline ? (rows[0]?.params[0] || '') : message
			if (reviewMessage(sample).level === 'alto' && !await ask('El revisor marcó el mensaje con riesgo ALTO de reportes o restricción. ¿Enviar de todos modos?')) return
			const daily = val('sf-daily') || 30, forced = q('sf-forced').checked
			if (daily > 50 && !forced && !await ask(`${daily} mensajes por número al día es mucho y aumenta el riesgo de restricción. ¿Continuar?`)) return
			const people = new Set(rows.map(r => r.phone.replace(/\D/g, '').slice(-10))).size, from = plural(accountIds.length, 'número', 'números')
			const when = q('sf-at').value ? ` Empieza ${shortWhen(new Date(q('sf-at').value).getTime())}.` : ''
			if (!await ask((perline && people < rows.length ? `${num(rows.length)} mensajes (cada línea por separado) desde ${from}.` : `Sale desde ${from}, poco a poco.`) + when
				+ (forced ? ' Va como urgente: ignora los topes de tus números y el horario del envío, y sube el riesgo de restricción.' : ''), { title: `¿Enviar a ${plural(people, 'contacto', 'contactos')}?`, ok: when ? 'Programar' : 'Enviar' })) return
			store.set('optoutsIn', q('sf-optouts').checked)
			goBtn.disabled = true
			try {
				const res = await api('POST', '/campaigns', {
					kind: 'safe', accountIds, message, rows, forced,
					name: q('sf-name').value.trim() || `Envío del ${fmtDate(new Date(), 'es-MX', { day: 'numeric', month: 'short' })}`,
					dailyPerNumber: daily, hourlyPerNumber: val('sf-hourly') || 8,
					autoRamp: q('sf-ramp').checked, skipChats: q('sf-skipchats').checked, perLine: perline, includeOptouts: q('sf-optouts').checked,
					minDelay: val('sf-min') * 60, maxDelay: val('sf-max') * 60, startHour: val('sf-start'), endHour: val('sf-end'),
					startAt: q('sf-at').value ? new Date(q('sf-at').value).getTime() : undefined
				})
				sent = true
				S.campDraft = null
				closeSheet()
				if (res.invalid?.length) toast(`${res.invalid.length} números no válidos se omitieron`, 5000)
				S.campaigns = [res.campaign, ...S.campaigns.filter(c => c.id !== res.campaign.id)]
				renderCampaignList()
			} catch (e) { toast(e.message); goBtn.disabled = false }
		}
	})
}

function openNewCloudCampaign() {
	const cloud = S.accounts.filter(a => a.kind === 'cloud' && a.status === 'connected')
	if (!cloud.length) return toast('Primero conecta una cuenta con la API oficial')
	sheet('Nuevo envío', `
		<div class="section">Nombre del envío</div>
		<div class="group"><div class="item"><input type="text" id="cp-name" placeholder="Ej. Recordatorios lunes"></div></div>
		<div class="section">Enviar desde</div>
		<div class="group"><div class="item"><select id="cp-from">${cloud.map(a => `<option value="${a.id}">${esc(a.name)} (+${esc(a.phone || '')})</option>`).join('')}</select></div></div>
		<div id="cp-tpl"></div>
		<div class="section">Lista de contactos</div>
		<div class="group">
			<div class="item"><textarea id="cp-list" rows="6" placeholder="Un contacto por línea:\nteléfono, valor1, valor2\n8112345678, Juan, 1500"></textarea></div>
			<label class="btn">Cargar Excel o CSV<input type="file" id="cp-file" accept=".xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden></label>
		</div>
		<p class="hint" id="cp-count">Pega la lista o carga un archivo. La primera columna es el teléfono y las siguientes son los valores {{1}}, {{2}}… de la plantilla.</p>
		<div class="section">Ritmo y horario</div>
		<div class="group">
			<div class="item"><span class="grow">Mensajes por hora</span><input type="number" class="num" inputmode="numeric" id="cp-rate" value="50" min="1" max="600"></div>
			<label class="item"><span class="grow">Desde</span><select class="pick-val" id="cp-start">${hourOpts(0, 23, 9)}</select></label>
			<label class="item"><span class="grow">Hasta</span><select class="pick-val" id="cp-end">${hourOpts(1, 24, 19)}</select></label>
			<div class="item"><span class="grow">Programar inicio<small>Opcional: déjalo vacío para empezar ahora</small></span><input type="datetime-local" id="cp-at"></div>
			<label class="item"><input type="checkbox" id="cp-skipchats" checked><span class="grow"><b>Brincar si ya tiene chat</b><small>Si este número ya tiene chat con ese cliente, no se le manda la plantilla.</small></span></label>
			<label class="item"><input type="checkbox" id="cp-optouts"${store.get('optoutsIn', false) ? ' checked' : ''}><span class="grow"><b>🚫 Enviar también a quienes tienen BAJA</b><small>Si no lo marcas, se brincan los contactos con BAJA.</small></span></label>
		</div>
		<div class="pad"><button class="btn primary" id="cp-go">Iniciar envío</button></div>`, el => {
		const loadTpl = async () => {
			$('#cp-tpl', el).innerHTML = WAIT
			$('#cp-tpl', el).innerHTML = await templateForm(Number($('#cp-from', el).value))
			const sel = $('#tpl-name', el)
			if (sel) {
				const list = JSON.parse($('#tpl-data', el).textContent)
				const show = () => { $('#tpl-fields', el).innerHTML = `<p class="hint" style="white-space:pre-wrap">${esc(list[Number(sel.value)].body)}</p>`; count() }
				sel.onchange = show
				show()
			}
		}
		const count = () => {
			const rows = parseList($('#cp-list', el).value)
			const sel = $('#tpl-name', el)
			const t = sel ? JSON.parse($('#tpl-data', el).textContent)[Number(sel.value)] : null
			const missing = t ? rows.filter(r => r.params.length < t.params).length : 0
			$('#cp-count', el).innerHTML = rows.length
				? `<b>${num(rows.length)}</b> contactos.${t && rows[0] ? `<br>Ejemplo del primero: <i>${esc(t.body.replace(/\{\{(\d+)\}\}/g, (m, n) => rows[0].params[n - 1] || m))}</i>` : ''}${missing ? `<br><span style="color:var(--danger)">${missing} filas no tienen todos los valores de la plantilla.</span>` : ''}`
				: 'Pega la lista o carga un archivo. La primera columna es el teléfono y las siguientes son los valores {{1}}, {{2}}… de la plantilla.'
		}
		$('#cp-from', el).onchange = loadTpl
		$('#cp-list', el).oninput = count
		$('#cp-file', el).onchange = async e => {
			const f = e.target.files[0]
			e.target.value = ''
			if (!f) return
			try {
				const r = await readListFile(f)
				$('#cp-list', el).value = r.rows.map(x => x.join('\t')).join('\n')
				count()
				toast(`${num(r.rows.length)} contactos de «${f.name}»${r.bad.length ? ` · ${num(r.bad.length)} sin teléfono válido` : ''}`, 4000)
			} catch (err) { toast(err.message, 5000) }
		}
		loadTpl()
		$('#cp-go', el).onclick = async () => {
			const rows = parseList($('#cp-list', el).value)
			const sel = $('#tpl-name', el)
			if (!sel) return toast('Necesitas una plantilla aprobada')
			if (!rows.length) return toast('La lista está vacía')
			const t = JSON.parse($('#tpl-data', el).textContent)[Number(sel.value)]
			if (rows.some(r => r.params.length < t.params) && !await ask('Algunas filas no tienen todos los valores. Se enviará «-» en los que falten. ¿Continuar?')) return
			if (!await ask(`Se enviará la plantilla «${t.name}» a ${num(rows.length)} contactos. ¿Iniciar?`)) return
			store.set('optoutsIn', $('#cp-optouts', el).checked)
			try {
				const res = await api('POST', '/campaigns', {
					accountId: Number($('#cp-from', el).value),
					name: $('#cp-name', el).value.trim() || t.name,
					template: t.name,
					language: t.language,
					perHour: Number($('#cp-rate', el).value),
					startHour: Number($('#cp-start', el).value),
					endHour: Number($('#cp-end', el).value),
					startAt: $('#cp-at', el).value ? new Date($('#cp-at', el).value).getTime() : undefined,
					skipChats: $('#cp-skipchats', el).checked,
					includeOptouts: $('#cp-optouts', el).checked,
					rows
				})
				closeSheet()
				if (res.invalid?.length) toast(`${res.invalid.length} números no válidos se omitieron`, 5000)
				S.campaigns = [res.campaign, ...S.campaigns.filter(c => c.id !== res.campaign.id)]
				renderCampaignList()
			} catch (e) { toast(e.message) }
		}
	})
}

async function showFailed(id) {
	try {
		const items = await api('GET', `/campaigns/${id}/items?status=failed`)
		sheet('Envíos fallidos', `<div class="group">${items.map(i => `<div class="item" style="display:block"><b>+${esc(i.phone)}</b><small>${esc(i.error || '')}</small></div>`).join('') || '<p class="hint">Sin fallidos</p>'}</div>`)
	} catch (e) { toast(e.message) }
}

// ---------- Cuentas ----------
// Aviso de números que necesitan atención
function accountsBanner() {
	const off = S.accounts.filter(a => a.kind !== 'cloud' && ['logged_out', 'disconnected'].includes(a.status))
	const blocked = S.accounts.filter(a => a.status === 'blocked')
	const names = list => list.map(a => esc(a.name)).join(', ')
	const out = []
	if (blocked.length) out.push(`<div class="notice danger"><b>${blocked.length === 1 ? '1 número bloqueado' : blocked.length + ' números bloqueados'} por WhatsApp</b>${names(blocked)}. Se revisan solos y te aviso si vuelven.</div>`)
	if (off.length) out.push(`<div class="notice"><b>${off.length === 1 ? '1 número por vincular' : off.length + ' números por vincular'}</b>${names(off)}. Toca cada uno para vincularlo.</div>`)
	return out.join('')
}

function loadProxySummary() {
	fetchLast('/proxies').then(st => {
		const ok = st.list.filter(p => p.check?.ok).length
		S.proxySum = st.mode === 'off' ? 'Apagado: todos tus números salen por la IP del servidor'
			: st.mode === 'gateway' ? `Con sesiones: ${st.accounts.filter(a => a.mode === 'auto' && a.proxy).length} número(s) con su propia IP`
				: `${st.list.length} proxies · ${ok} funcionan · ${st.accounts.filter(a => a.mode === 'auto' && a.proxy).length} número(s) asignados`
		const el = $('#px-sum'); if (el) el.textContent = S.proxySum
	}).catch(() => {})
}
// Iniciales de la cuenta: «Lic. Sofía» → S, «Cobranza 2» → C2, «Falabella iPhone 12» → F12
function accInitials(name) {
	const words = String(name || '').replace(/^(lic|ing|dr|dra|sr|sra|srta|mtro|mtra)\.?\s+/i, '').trim().split(/\s+/)
	const first = [...(words[0] || '')].find(ch => /[\p{L}\d]/u.test(ch)) || '#'
	const last = words[words.length - 1]
	const tail = words.length < 2 ? '' : /^\d{1,2}$/.test(last) ? last : /^\d{1,2}/.exec(words[1])?.[0] || [...words[1]].find(ch => /[\p{L}\d]/u.test(ch)) || ''
	return (first + tail).toUpperCase()
}
const accState = a => a.status === 'connected' ? 'on' : ['qr', 'connecting', 'reconnecting'].includes(a.status) ? 'wait' : 'off'
// Foto de perfil del número; si no tiene (o no carga) se ven sus iniciales. En gris cuando no puede mandar
const accPhoto = a => a.photo ? `<img src="/api/accounts/${a.id}/photo?v=${a.photo}&token=${enc(S.token)}" alt="" decoding="async" onerror="this.remove()">` : ''
const accAvatar = (a, cls = '', out = accOut(a)) => `<span class="acc-av ${cls}${out && !out.soft ? ' off' : ''}" style="--c:${esc(a.color)}"><span class="pic">${esc(accInitials(a.name))}${accPhoto(a)}</span>${/\b(xs|sm)\b/.test(cls) ? '' : `<i class="acc-dot ${accState(a)}"></i>`}</span>`
// «hoy 5:00 p.m.», «mañana 9:00 a.m.», «sáb 27 dic»
// Fecha corta sin comas ni «de»: «vie 25 dic» (cada navegador las escribe distinto)
const plainDate = (d, o) => fmtDate(d, 'es-MX', o).replace(/ de |, /g, ' ').replace(/\./g, '')
function shortWhen(ts) {
	const d = new Date(ts), days = Math.round((dayStart(d) - dayStart(Date.now())) / 864e5)
	const time = fmtDate(d, 'es-MX', { hour: 'numeric', minute: '2-digit' })
	return days === 0 ? `hoy ${time}` : days === 1 ? `mañana ${time}` : plainDate(d, { weekday: 'short', day: 'numeric', month: 'short' })
}
// La salud del número en pocas palabras (todo el detalle está al abrirlo)
function shortHealth(a) {
	const h = a.health
	if (a.status === 'blocked') return ['red', a.blocked?.checking ? 'Revisando…' : a.blocked?.next ? `Se revisa solo: ${shortWhen(a.blocked.next)}` : 'Ya no se revisa solo']
	if (a.status !== 'connected' || !h) return null
	const risk = h.risk?.score >= 30 ? ` · riesgo ${h.risk.label.toLowerCase()}` : ''
	if (h.restrictedUntil) return ['red', `Restringido hasta ${shortWhen(h.restrictedUntil)}`]
	if (h.restUntil) return ['red', `Descansa hasta ${shortWhen(h.restUntil)}`]
	if (h.rejections24h >= 2) return ['red', `WhatsApp rechazó ${h.rejections24h} mensajes`]
	if (h.level === 'red') return ['red', 'No se entregan sus mensajes']
	if (h.rejections72h) return ['yellow', 'Tuvo rechazos hace poco' + risk]
	if (h.readyNew) return ['green', `Listo · ${h.ageDays < 1 ? 'vinculado hoy' : `${plural(h.ageDays, 'día', 'días')} vinculado`}${risk}`]
	if (h.ageDays < 3) return ['yellow', `Nuevo: vinculado ${['hoy', 'ayer', 'antier'][h.ageDays]}${risk}`]
	if (h.level === 'yellow') return ['yellow', (h.replyRate != null && /contesta/.test(h.reason) ? `Le contestan poco (${h.replyRate}%)` : 'Con cuidado') + risk]
	return [risk ? 'yellow' : 'green', 'Sano' + (h.replyRate != null ? ` · le contestan ${h.replyRate}%` : '') + risk]
}
// Lo que ya mandó hoy en envíos masivos contra lo que puede
function accQuota(a) {
	const h = a.health
	if (!h || a.status !== 'connected') return null
	const cap = h.restUntil ? (a.restAllow || 0) : h.restrictedUntil || h.level === 'red' ? 0 : h.suggestedDaily
	return { cap, sent: a.sentToday || 0, free: Math.max(0, cap - (a.sentToday || 0)) }
}

function renderAccounts(fresh, enter) {
	const view = $('#view')
	if (fresh || enter || !$('#acc-page')) {
		loadProxySummary()
		if (!enter) drawPage(view, `
			${largeBar('Cuentas', `<button class="icon-btn" data-act="add-account" aria-label="Agregar">${IC.plus}</button>`)}
			<div class="settings" id="acc-page"></div>`)
		// Al entrar se piden los números al día (cuántos lleva cada uno hoy)
		api('GET', '/accounts').then(list => { S.accounts = list; if (route().name === 'accounts') renderAccounts() }).catch(() => {})
	}
	const list = byState(S.accounts), on = list.filter(a => a.status === 'connected')
	const quotas = list.map(accQuota).filter(Boolean)
	const care = list.filter(a => a.status !== 'connected' || a.health?.level === 'red' || a.health?.risk?.score >= 60).length
	const row = a => {
		const q = accQuota(a), on = a.status === 'connected', soft = ['qr', 'connecting', 'reconnecting'].includes(a.status)
		let h = shortHealth(a)
		if (!on) h = [soft ? 'yellow' : 'red', statusText(a) + (h ? ` · ${h[1][0].toLowerCase()}${h[1].slice(1)}` : '')]
		const right = !on || !q ? ''
			: q.cap ? `<span class="acc-cap" title="Envíos masivos de hoy"><span><b>${q.sent}</b> de ${Math.max(q.cap, q.sent)}</span><i><u style="width:${Math.min(100, Math.round(q.sent / Math.max(1, q.cap, q.sent) * 100))}%"></u></i></span>`
				: '<span class="acc-st muted">En pausa</span>'
		return `<a class="item acc-row" data-key="a${a.id}" href="#/account/${a.id}">${accAvatar(a)}<span class="grow"><b>${esc(a.name)}</b>${a.phone || a.reserve ? `<small>${[a.phone ? esc(fmtPhone(a.phone)) : '', a.reserve ? '<em>Reserva</em>' : ''].filter(Boolean).join(' · ')}</small>` : ''}${h ? `<small class="acc-h ${h[0]}">${esc(h[1])}</small>` : ''}</span>${right}${IC.chevron}</a>`
	}
	patchFlow($('#acc-page'), `
		${accountsBanner()}
		${list.length > 1 ? `<div class="stats-grid acc-sum">
			<div class="stat"><b class="ok">${on.length}<small class="of"> de ${list.length}</small></b><small>conectados</small></div>
			<div class="stat"><b>${num(quotas.reduce((n, q) => n + q.free, 0))}</b><small>envíos libres hoy</small></div>
			<div class="stat"><b class="${care ? 'bad' : ''}">${care}</b><small>${care === 1 ? 'necesita' : 'necesitan'} atención</small></div>
		</div>` : ''}
		${list.length ? `<div class="group">${list.map(row).join('')}</div>` : `<div class="empty"><div class="big">📱</div><b>Agrega tu primer WhatsApp</b><br>Se vincula como en WhatsApp Web, con un código o un QR.<br><button class="btn-soft main" data-act="add-account">Agregar WhatsApp</button></div>`}
		<div class="group"><a class="item set-row" href="#/proxies"><span class="set-ic" style="--c:#0A84FF">${IC.globe}</span><span class="grow">Proxies automáticos<small id="px-sum">${esc(S.proxySum || 'Cada número sale a internet por su propia IP')}</small></span>${IC.chevron}</a></div>
		<p class="hint">El teléfono de cada cuenta no necesita estar encendido, pero debe abrir WhatsApp al menos una vez cada 14 días.</p>`)
}

function colorPicker(selected) {
	return `<div class="swatches">${COLORS.map(c => `<button type="button" class="swatch ${c === selected ? 'on' : ''}" style="--c:${c}" data-color="${c}" aria-label="${c}"></button>`).join('')}</div>`
}
function bindColorPicker(el, onPick) {
	el.querySelectorAll('[data-color]').forEach(b => {
		b.onclick = () => {
			el.querySelectorAll('[data-color]').forEach(x => x.classList.toggle('on', x === b))
			onPick(b.dataset.color)
		}
	})
}

function openAddAccount() {
	let color = COLORS[S.accounts.length % COLORS.length]
	let kind = 'cloud'
	sheet('Nueva cuenta', `
		<div class="section">Tipo de conexión</div>
		<div class="group">
			<label class="item"><input type="radio" name="na-kind" value="cloud" checked><span class="grow"><b>API oficial de WhatsApp</b><small>Recomendado. Sin riesgo de bloqueo por la app. Necesitas los datos de Meta.</small></span></label>
			<label class="item"><input type="radio" name="na-kind" value="baileys"><span class="grow"><b>WhatsApp normal (código o QR)</b><small>Gratis, pero WhatsApp puede restringir el número.</small></span></label>
		</div>
		<div class="section">Nombre</div>
		<div class="group"><div class="item"><input type="text" id="na-name" placeholder="Ej. Cobranza, Ventas"></div></div>
		<div class="section">Color</div>
		<div class="group">${colorPicker(color)}</div>
		<div id="na-cloud">
			<div class="section">Datos de Meta</div>
			<div class="group">
				<div class="item"><input type="text" id="na-pnid" inputmode="numeric" placeholder="Identificador del número de teléfono"></div>
				<div class="item"><input type="text" id="na-waba" inputmode="numeric" placeholder="Identificador de la cuenta de WhatsApp Business"></div>
				<div class="item"><input type="password" id="na-token" placeholder="Token permanente" autocomplete="off"></div>
				<div class="item"><input type="password" id="na-secret" placeholder="Clave secreta de la app (opcional)" autocomplete="off"></div>
			</div>
			<p class="hint">Los dos identificadores están en developers.facebook.com › tu app › WhatsApp › Configuración de la API. La clave secreta está en Configuración de la app › Básica.</p>
		</div>
		<div class="pad"><button class="btn primary" id="na-go">Crear cuenta</button></div>`, el => {
		bindColorPicker(el, c => { color = c })
		el.querySelectorAll('input[name=na-kind]').forEach(r => {
			r.onchange = () => { kind = r.value; $('#na-cloud', el).hidden = kind !== 'cloud' }
		})
		$('#na-go', el).onclick = async () => {
			const name = $('#na-name', el).value.trim() || `WhatsApp ${S.accounts.length + 1}`
			const body = { name, color, kind }
			if (kind === 'cloud') {
				Object.assign(body, {
					phoneNumberId: $('#na-pnid', el).value.trim(),
					wabaId: $('#na-waba', el).value.trim(),
					token: $('#na-token', el).value.trim(),
					appSecret: $('#na-secret', el).value.trim()
				})
				if (!body.phoneNumberId || !body.wabaId || !body.token) return toast('Llena los dos identificadores y el token')
			}
			const btn = $('#na-go', el)
			btn.disabled = true
			try {
				const a = await api('POST', '/accounts', body)
				if (!account(a.id)) S.accounts.push(a)
				closeSheet()
				go('#/account/' + a.id)
			} catch (e) { toast(e.message) } finally { btn.disabled = false }
		}
	})
}

async function renderCloudAccount(a) {
	const link = $('#ac-link')
	const sig = JSON.stringify([a.status, a.error, a.cloud])
	if (link.dataset.sig === sig) return
	link.dataset.sig = sig
	const c = a.cloud || {}
	const quality = { GREEN: ['Alta', 'var(--accent)'], YELLOW: ['Media', '#f5a623'], RED: ['Baja', 'var(--danger)'] }[c.quality] || null
	let setup = { callbackUrl: '…', verifyToken: '…', privacyUrl: '…' }
	try { setup = await api('GET', '/cloud/setup') } catch {}
	link.innerHTML = `
		${a.error ? `<p class="hint" style="color:var(--danger)">⚠︎ ${esc(a.error)}</p>` : ''}
		<div class="section">API oficial</div>
		<div class="group">
			${c.displayName ? `<div class="item"><span class="grow">Nombre visible</span><span>${esc(c.displayName)}${c.nameStatus && c.nameStatus !== 'APPROVED' ? ` <small style="display:inline;color:#f5a623">(${esc(c.nameStatus)})</small>` : ''}</span></div>` : ''}
			${quality ? `<div class="item"><span class="grow">Calidad del número</span><span style="color:${quality[1]}">${quality[0]}</span></div>` : ''}
			<div class="item"><span class="grow">Límite diario de envíos</span><input type="number" id="cl-limit" value="${c.dailyLimit || 250}" min="1" style="text-align:right;max-width:90px"></div>
			<div class="item"><input type="password" id="cl-token" placeholder="Nuevo token (déjalo vacío para no cambiarlo)" autocomplete="off"></div>
			<div class="item"><input type="password" id="cl-secret" placeholder="${c.hasSecret ? 'Clave secreta guardada ✓ (escribe otra para cambiarla)' : 'Clave secreta de la app (opcional)'}" autocomplete="off"></div>
			<button class="btn" data-act="cl-save">Guardar y reconectar</button>
		</div>

		<div class="section">Conectar los mensajes entrantes (una sola vez)</div>
		<div class="group">
			<div class="item" style="display:block"><small>URL de devolución de llamada</small><code style="user-select:all;word-break:break-all">${esc(setup.callbackUrl)}</code></div>
			<div class="item" style="display:block"><small>Token de verificación</small><code style="user-select:all">${esc(setup.verifyToken)}</code></div>
		</div>
		<p class="hint">En developers.facebook.com › tu app › WhatsApp › <b>Configuración</b> › Webhook › <b>Editar</b>, pega estos dos datos y toca «Verificar y guardar». Luego, en «Campos del webhook», activa <b>messages</b>. Para recibir mensajes reales, la app de Meta debe estar <b>Publicada</b>: usa como política de privacidad <code style="user-select:all;word-break:break-all">${esc(setup.privacyUrl)}</code></p>

		<div class="section">Plantillas <a href="#" data-act="tpl-refresh" style="float:right;text-transform:none">Actualizar</a></div>
		<div class="group" id="tpl-list">${WAIT}</div>
		<div class="section">Nueva plantilla</div>
		<div class="group">
			<div class="item"><input type="text" id="nt-name" placeholder="Nombre (ej. recordatorio_pago)"></div>
			<div class="item"><select id="nt-cat"><option value="UTILITY">Utilidad (recordatorios, avisos) · más barata</option><option value="MARKETING">Marketing (promociones, descuentos)</option></select></div>
			<div class="item"><textarea id="nt-body" oninput="document.getElementById('nt-review').innerHTML = reviewHTML(this.value)" rows="5" placeholder="Hola {{1}}, te recordamos que tienes un saldo pendiente de \${{2}}. Responde a este mensaje para revisar opciones de pago."></textarea></div>
			<div class="item"><input type="text" id="nt-ex" placeholder="Ejemplos separados por coma: Juan, 1500"></div>
			<button class="btn" data-act="tpl-create">Enviar a revisión de Meta</button>
		</div>
		<div id="nt-review"></div>
		<p class="hint">Usa {{1}}, {{2}}… donde va el dato de cada persona (nombre, monto, fecha). Meta revisa la plantilla en minutos u horas. Si el texto ofrece descuentos u ofertas, Meta la cobra como marketing.</p>`
	renderTemplateList(a.id)
}

async function renderTemplateList(accountId, refresh) {
	const el = $('#tpl-list')
	if (!el) return
	try {
		const list = await loadTemplates(accountId, refresh)
		el.innerHTML = list.length ? list.map(t => {
			const [st, color] = TPL_STATUS[t.status] || [t.status, 'var(--muted)']
			return `<div class="item" style="display:block"><div style="display:flex;gap:8px"><b class="grow">${esc(t.name)}</b><small style="display:inline;color:var(--muted)">${t.category === 'MARKETING' ? 'Marketing' : t.category === 'UTILITY' ? 'Utilidad' : esc(t.category)}</small><span class="status" style="color:${color}">${st}</span></div>
				<small style="white-space:pre-wrap">${esc(t.body)}</small>${t.rejectedReason ? `<small style="color:var(--danger)">Motivo: ${esc(t.rejectedReason)}</small>` : ''}</div>`
		}).join('') : '<p class="hint">Aún no tienes plantillas.</p>'
	} catch (e) {
		el.innerHTML = `<p class="hint" style="color:var(--danger)">${esc(e.message)}</p>`
	}
}

// ---------- Historial del número ----------
const HIST = {
	open: () => '🟢 Se conectó',
	close: d => /^403/.test(d || '') ? '⛔ WhatsApp rechazó la conexión (403)' : /device_removed/.test(d || '') ? '🔒 WhatsApp quitó el dispositivo (device_removed)' : /^401/.test(d || '') ? '🔒 WhatsApp cerró la sesión' : '⚪ Se desconectó' + (d ? ` (${String(d).split(' ')[0]})` : ''),
	alert: d => d || 'Aviso',
	status: () => '⚠️ WhatsApp rechazó un mensaje',
	optout: () => '🚫 Un cliente pidió baja',
	'reserve-in': () => '🔁 Entró como reserva en un envío',
	'safe-disabled': () => '⏸️ Se apartó de un envío por rechazos',
	validate: d => `🔎 Validó números de una lista (${d || ''})`,
	removed: d => `❌ ${d || 'WhatsApp quitó el dispositivo vinculado'}`,
	'campaign-paused': d => `⏸️ Se pausó el envío «${d || ''}» por esto`,
	restricted: d => `🚫 WhatsApp lo restringió hasta ${d || '…'} (no puede iniciar chats nuevos)`,
	unrestricted: () => '✅ WhatsApp le quitó la restricción',
	rest: () => '😴 Entró en descanso'
}
async function loadHistory(id) {
	const path = `/accounts/${id}/history`
	drawHistory(known(path))
	try { drawHistory(await fetchLast(path)) } catch {}
}
function drawHistory(rows) {
	const el = $('#ac-history'); if (!el || !rows?.length) return
	const list = rows.slice(0, 40).map(r => {
		const text = String((HIST[r.event] || (() => r.event))(r.detail)), m = text.match(/^(\p{Extended_Pictographic}\uFE0F?)\s+(.*)$/su)
		return { icon: m ? m[1] : '•', text: m ? m[2] : text, at: r.at }
	})
	el.hidden = false
	patch(el, fold('hist', 'Historial', `${esc(list[0].text)} · hace ${agoShort(list[0].at)}`.replace('hace ahora', 'ahora'), list.map(r => logRow(r.icon, esc(r.text), esc(timeLabel(r.at)))).join(''), { n: rows.length }))
}

// ---------- Perfil de WhatsApp (foto, nombre, info) ----------
async function loadProfile(id) {
	const el = $('#ac-profile'); if (!el) return
	const have = S.profiles[id]
	// Sin saber aún su perfil, el lugar ya queda apartado: al llegar solo se llena
	renderProfile(id, have, true)
	try { renderProfile(id, await api('GET', `/accounts/${id}/profile`)) }
	catch (e) { if (!have && el.isConnected) el.innerHTML = `<div class="section">Perfil de WhatsApp</div><p class="hint">No se pudo leer el perfil: ${esc(e.message)}</p>` }
}
function renderProfile(id, p, old) {
	if (p && !old) { S.profiles[id] = p; saveLast() }
	const el = $('#ac-profile'); if (!el || Number(route().arg) !== id) return
	renderAccHead(account(id))
	// Si estás escribiendo, no se pisa lo que llevas
	if (el.contains(document.activeElement) && !$('#pf-save')?.hidden) return
	patch(el, `
		<div class="section">Perfil de WhatsApp</div>
		<div class="group">
			<label class="item"><span>Nombre</span><input type="text" id="pf-name" class="right" maxlength="25" placeholder="Tu nombre"></label>
			<label class="item"><span>Info</span><input type="text" id="pf-status" class="right" maxlength="139" placeholder="Disponible"></label>
			<button class="btn center" id="pf-save" data-act="pf-save" data-val="${id}" hidden>Guardar</button>
		</div>
		<input type="file" id="pf-file" accept="image/*" hidden>
		<p class="hint">Así te ven tus clientes. Con foto, nombre e info se ve más confiable y lo reportan menos.</p>`)
	const name = $('#pf-name'), status = $('#pf-status')
	name.disabled = status.disabled = !p
	if (!p) { name.placeholder = status.placeholder = '…'; return }
	name.placeholder = 'Tu nombre'
	status.placeholder = 'Disponible'
	name.value = p.name || ''
	status.value = p.status || ''
	name.oninput = status.oninput = () => { $('#pf-save').hidden = name.value === (p.name || '') && status.value === (p.status || '') }
	$('#pf-file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) uploadProfilePhoto(id, f) }
}
// Recorta la foto en cuadro de 640×640 y la convierte a JPG (lo que pide WhatsApp)
function squareJpeg(file, size = 640) {
	return new Promise((resolve, reject) => {
		const img = new Image()
		const url = URL.createObjectURL(file)
		img.onload = () => {
			const side = Math.min(img.naturalWidth, img.naturalHeight)
			const c = document.createElement('canvas')
			c.width = c.height = size
			const ctx = c.getContext('2d')
			ctx.fillStyle = '#fff'
			ctx.fillRect(0, 0, size, size)
			ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size)
			URL.revokeObjectURL(url)
			c.toBlob(b => b ? resolve(b) : reject(new Error('No se pudo procesar la foto')), 'image/jpeg', 0.88)
		}
		img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo abrir la foto')) }
		img.src = url
	})
}
async function uploadProfilePhoto(id, file) {
	try {
		toast('Subiendo foto…', 20000)
		const fd = new FormData()
		fd.append('file', await squareJpeg(file), 'perfil.jpg')
		const res = await fetch(`/api/accounts/${id}/profile/photo`, { method: 'POST', headers: { Authorization: 'Bearer ' + S.token }, body: fd })
		const data = await res.json().catch(() => ({}))
		if (!res.ok) throw new Error(data.error || 'Error ' + res.status)
		renderProfile(id, data)
		toast('Foto actualizada ✅')
	} catch (e) { toast(e.message, 6000) }
}

// Foto (o iniciales), nombre, número y estado, como la info de un contacto
function renderAccHead(a) {
	const pic = S.profiles[a.id]?.picture, live = a.kind !== 'cloud' && a.status === 'connected', st = accState(a)
	patch($('#ac-head'), `<div class="acc-head">
		<button class="acc-photo${accOut(a) && !accOut(a).soft ? ' off' : ''}" ${live ? `data-act="pf-menu" data-val="${a.id}" aria-label="Cambiar foto"` : 'disabled'} style="--c:${esc(a.color)}">${esc(accInitials(a.name))}${accPhoto(a)}${pic && live ? `<img src="${esc(pic)}" alt="" onerror="this.remove()">` : ''}${live ? `<span class="cam">${IC.camera}</span>` : ''}</button>
		<h2>${esc(a.name)}</h2>
		<p>${a.phone ? esc(fmtPhone(a.phone)) : 'Sin vincular'}</p>
		<div><span class="pill ${st === 'on' ? 'ok' : st === 'wait' ? 'warn' : 'bad'}">${statusText(a)}</span>${a.reserve ? '<span class="pill">Reserva</span>' : ''}</div>
	</div>`)
}
// Lo que puede mandar hoy, su descanso y su salud
function accHealthHtml(a) {
	const h = a.health, q = accQuota(a)
	if (!h || a.status !== 'connected') return ''
	const why = h.manual ? 'Fijado a mano' : [h.warmup ? `Calentamiento ×${h.warmup.factor}` : '', ...(h.brakes || [])].filter(Boolean).map(esc).join(' · ')
	const [level, text] = shortHealth(a)
	const phase = h.warmup ? ['Recién vinculado', 'Primeros pasos', 'Socializando', 'Activo', 'Listo para masivos'][h.warmup.phase] || '' : ''
	return `
		<div class="section">Envíos masivos</div>
		<div class="group">
			<div class="item quota"><span class="grow"><span class="quota-t"><b>${q.sent}</b> ${q.cap ? `de ${Math.max(q.cap, q.sent)} hoy` : 'hoy'}<em>${q.free ? `quedan ${q.free}` : q.cap ? 'ya completó hoy' : 'en pausa'}</em></span><i class="quota-bar"><u style="width:${Math.min(100, Math.round(q.sent / Math.max(1, q.cap, q.sent) * 100))}%"></u></i>${why ? `<small>${why}</small>` : ''}</span></div>
			<label class="item"><span class="grow">Fijar cuántos al día<small>0 = automático, según su salud</small></span><input type="number" id="ac-daily-manual" min="0" max="200" value="${a.dailyManual || 0}" class="num" inputmode="numeric" data-save="daily-manual" data-val="${a.id}"></label>
			${h.restUntil ? `
			<div class="item"><span class="grow">Descansando<small>Hasta ${esc(shortWhen(h.restUntil))}</small></span><span class="mini-pills"><button data-act="rest" data-val="0">Terminar</button></span></div>
			<label class="item"><span class="grow">Permitir mientras descansa<small>Mensajes al día (0 = ninguno)</small></span><input type="number" id="ac-rest-allow" min="0" max="50" value="${a.restAllow || 0}" class="num" inputmode="numeric" data-save="rest-allow" data-val="${a.id}"></label>`
			: `<div class="item"><span class="grow">Descansar</span><span class="mini-pills">${[3, 5, 7].map(d => `<button data-act="rest" data-val="${d}">${d} días</button>`).join('')}</span></div>`}
			<label class="item"><span class="grow">Número de reserva<small>Entra solo cuando otro se restrinja, descanse o se desconecte</small></span><span class="switch"><input type="checkbox" switch data-act="ac-reserve" data-val="${a.id}"${a.reserve ? ' checked' : ''}><i></i></span></label>
		</div>
		<div class="section">Salud</div>
		<div class="group">
			<div class="item"><i class="lab-dot" style="--c:${{ green: '#34C759', yellow: '#FFB800', red: '#FF3B30' }[level]}"></i><span class="grow">${esc(text)}<small>${esc(h.reason)}</small></span></div>
			${h.risk ? fold('ac-risk', `Riesgo de bloqueo`, `<span class="wu-risk"><i style="width:${Math.max(2, h.risk.score)}%;background:${RISK_COLOR[h.risk.level]}"></i></span>`, `
				${[...h.risk.reasons.map(r => logRow('•', esc(r), '')), ...(h.risk.good || []).map(g => logRow('✓', esc(g), ''))].join('') || logRow('✓', 'Sin señales de riesgo', '')}
				<button class="btn" data-act="wu-open-prot">Ver protección</button>`, { n: `${h.risk.score} · ${esc(h.risk.label)}` }) : ''}
			${h.warmup ? `<a class="item" href="#/warmup"><span class="grow">Calentamiento<small>Fase ${h.warmup.phase + 1} de 5 · ${phase}</small></span>${h.warmup.score != null ? `<span class="set-val">${h.warmup.score}/100</span>` : ''}${IC.chevron}</a>` : ''}
			<div class="item kv"><span class="grow">Rechazos</span><span class="muted">${h.rejections24h} hoy · ${h.rejections72h} en 3 días</span></div>
			<div class="item kv"><span class="grow">Vinculado</span><span class="muted">${h.ageDays ? `hace ${plural(h.ageDays, 'día', 'días')}` : 'hoy'}</span></div>
		</div>
		<p class="hint">Si WhatsApp le rechaza 2 mensajes en un día, descansa 5 días solo. Al volver, su límite sube otra vez poco a poco.</p>`
}
// Cómo se vincula: código (recomendado en iPhone) o QR
const LINK_QR = `
	<div class="section">Con código (recomendado en iPhone)</div>
	<div class="group">
		<div class="item"><input type="tel" id="ac-pair-phone" inputmode="tel" placeholder="Número de esta cuenta, ej. 5215512345678"></div>
		<button class="btn" data-act="ac-pair">Obtener código</button>
		<div class="code" id="ac-code" hidden></div>
	</div>
	<p class="hint">En ese teléfono abre WhatsApp › Ajustes › Dispositivos vinculados › Vincular un dispositivo › <b>Vincular con número de teléfono</b> y escribe el código.</p>
	<div class="section">Con QR</div>
	<div class="group"><img class="qr" id="ac-qr" alt="Código QR"></div>
	<p class="hint">Escanéalo desde ese teléfono en WhatsApp › Dispositivos vinculados › Vincular un dispositivo. Se renueva solo.</p>`

function renderAccount(id, full) {
	const a = account(id)
	const view = $('#view')
	if (!a) {
		drawPage(view, `${navBar('Cuenta', '#/accounts', 'Cuentas')}<div class="empty">Cuenta no encontrada</div>`)
		return
	}
	const cloud = a.kind === 'cloud'
	if (full || !$('#ac-head')) {
		drawPage(view, `
			${navBar('', S.accFrom?.hash || '#/accounts', S.accFrom?.text || 'Cuentas').replace('id="nav-title"', 'id="ac-title"')}
			<div class="settings acc-page">
				<div id="ac-head"></div>
				<div id="ac-link"></div>
				<div id="ac-health"></div>
				<div id="ac-profile"></div>
				<div class="section">En la app</div>
				<div class="group">
					<label class="item"><span>Nombre</span><input type="text" id="ac-name" class="right" maxlength="40" data-save="ac-look" data-val="${a.id}"></label>
					${colorPicker(a.color)}
				</div>
				<div id="ac-ident"></div>
				<div class="group" id="ac-history" hidden></div>
				<div class="group" id="ac-actions"></div>
			</div>`)
		$('#ac-name').value = a.name
		loadHistory(a.id)
		view.dataset.color = a.color
		bindColorPicker(view, c => { view.dataset.color = c; saveAccLook(a.id) })
	}
	$('#ac-title').textContent = a.name
	renderAccHead(a)

	if (cloud) {
		renderCloudAccount(a)
		patch($('#ac-actions'), '<button class="btn" data-act="ac-connect">Reconectar</button><button class="btn danger" data-act="ac-delete">Eliminar cuenta</button>')
		return
	}
	const link = $('#ac-link')
	const mode = a.status === 'qr' ? 'qr' : a.status === 'connecting' || a.status === 'reconnecting' ? 'wait' : 'none'
	if (link.dataset.mode !== mode) {
		link.dataset.mode = mode
		link.innerHTML = mode === 'qr' ? LINK_QR : mode === 'wait' ? '<p class="hint center">Conectando con WhatsApp…</p>' : ''
	}
	const qr = $('#ac-qr')
	if (qr && a.qr && qr.getAttribute('src') !== a.qr) qr.src = a.qr

	const pEl = $('#ac-profile'), sig = a.status === 'connected' ? 'on' : 'off'
	if (pEl.dataset.sig !== sig) {
		pEl.dataset.sig = sig
		if (sig === 'on') loadProfile(a.id)
		else pEl.innerHTML = ''
	}
	patch($('#ac-health'), accHealthHtml(a))
	// Identidad ante WhatsApp (siempre visible, también si el número está desconectado por un proxy que falló)
	patch($('#ac-ident'), `
		<div class="section">Identidad ante WhatsApp</div>
		<div class="group">
			<div class="item kv"><span class="grow">Se vinculó como</span><span class="muted">${esc(a.device || '—')}</span></div>
			<button class="item" data-act="ac-proxy" data-val="${a.id}"><span class="grow">Proxy<small${a.proxyError ? ' style="color:var(--danger)"' : ''}>${a.proxyError ? esc(a.proxyError) : a.proxyMode === 'manual' ? `A mano: sale por ${esc(a.proxy)}` : a.proxyMode === 'none' ? 'Sin proxy (fuera del automático)' : a.proxy ? `Automático: sale por ${esc(a.proxy)}` : 'Automático: sin proxy asignado'}</small></span>${IC.chevron}</button>
		</div>`)

	const acts = [], b = a.blocked
	if (a.status === 'logged_out' && a.canRestore) acts.push(`<button class="btn" data-act="ac-restore">Recuperar la sesión anterior (sin QR)</button><p class="hint">Se guardó cuando WhatsApp la cerró (${fmtDate(a.canRestore, 'es-MX', { dateStyle: 'medium', timeStyle: 'short' })}). Si fue un error, vuelve a conectar sin escanear nada; si de verdad se desvinculó, tendrás que vincularlo otra vez.</p>`)
	if (a.status === 'logged_out' || a.status === 'disconnected') acts.push('<button class="btn" data-act="ac-connect">Vincular este WhatsApp</button>')
	if (a.status === 'blocked') acts.push(`<button class="btn" data-act="ac-connect">Revisar ahora (un intento)</button>${b ? `<p class="hint">Bloqueado desde ${fmtDate(b.since, 'es-MX', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} · revisado ${plural(b.checks, 'vez', 'veces')}${b.next ? ` · se revisa solo: ${shortWhen(b.next)}` : ' · ya no se revisa solo'}</p>` : ''}`)
	if (['logged_out', 'disconnected', 'blocked'].includes(a.status)) acts.push('<button class="btn danger" data-act="ac-clear">Borrar los chats y archivos de este número</button>')
	if (a.status === 'connected') acts.push('<button class="btn danger" data-act="ac-logout">Cerrar sesión</button>')
	acts.push('<button class="btn danger" data-act="ac-delete">Eliminar cuenta</button>')
	patch($('#ac-actions'), acts.join(''))
}
// Nombre y color de la cuenta en la app: se guardan al cambiarlos
async function saveAccLook(id) {
	const name = $('#ac-name')?.value.trim() || account(id)?.name
	try {
		Object.assign(account(id), await api('PATCH', `/accounts/${id}`, { name, color: $('#view').dataset.color }))
		if (route().name === 'account') renderAccount(id)
		toast('Guardado', 1500)
	} catch (e) { toast(e.message) }
}

async function accountAction(act) {
	const id = Number(route().arg)
	try {
		if (act === 'ac-save') {
			const name = $('#ac-name').value.trim()
			const updated = await api('PATCH', `/accounts/${id}`, { name, color: $('#view').dataset.color })
			Object.assign(account(id), updated)
			toast('Guardado')
			render()
		} else if (act === 'ac-connect') {
			Object.assign(account(id), await api('POST', `/accounts/${id}/connect`))
			render()
		} else if (act === 'ac-restore') {
			const acc = Object.assign(account(id), await api('POST', `/accounts/${id}/restore-session`))
			delete acc.canRestore
			toast('Conectando con la sesión anterior…')
			render()
		} else if (act === 'ac-logout') {
			if (!await ask('¿Cerrar la sesión de este WhatsApp?')) return
			Object.assign(account(id), await api('POST', `/accounts/${id}/logout`))
			render()
		} else if (act === 'ac-delete') {
			if (!await ask('Se borrará la cuenta y sus mensajes guardados. ¿Continuar?')) return
			await api('DELETE', `/accounts/${id}`)
			S.accounts = S.accounts.filter(a => a.id !== id)
			setConvs(await api('GET', convsPath()), Boolean(S.filter.archived))
			go('#/accounts')
		} else if (act === 'cl-save') {
			const body = { dailyLimit: Number($('#cl-limit').value) || 250 }
			const token = $('#cl-token').value.trim()
			const secret = $('#cl-secret').value.trim()
			if (token) body.token = token
			if (secret) body.appSecret = secret
			Object.assign(account(id), await api('PUT', `/accounts/${id}/cloud`, body))
			toast(account(id).status === 'connected' ? 'Conectado ✅' : 'Guardado')
			render()
		} else if (act === 'tpl-refresh') {
			renderTemplateList(id, true)
		} else if (act === 'tpl-create') {
			const examples = $('#nt-ex').value.split(',').map(x => x.trim()).filter(Boolean)
			const res = await api('POST', `/accounts/${id}/templates`, {
				name: $('#nt-name').value, category: $('#nt-cat').value, body: $('#nt-body').value, examples, language: 'es_MX'
			})
			toast(`Plantilla «${res.name}» enviada a revisión`)
			$('#nt-name').value = ''; $('#nt-body').value = ''; $('#nt-ex').value = ''
			renderTemplateList(id, true)
		} else if (act === 'ac-pair') {
			const phone = $('#ac-pair-phone').value
			if (phone.replace(/\D/g, '').length < 8) return toast('Escribe el número completo con código de país')
			const { code } = await api('POST', `/accounts/${id}/pairing-code`, { phone })
			const el = $('#ac-code')
			el.textContent = code.length === 8 ? code.slice(0, 4) + '-' + code.slice(4) : code
			el.hidden = false
		}
	} catch (e) { toast(e.message) }
}

// ---------- Ajustes ----------
// ---------- Dispositivos con la sesión abierta ----------
function seenAgo(ts) {
	const m = Math.floor((Date.now() - ts) / 60000)
	if (m < 1) return 'hace un momento'
	if (m < 60) return `hace ${m} min`
	const h = Math.floor(m / 60)
	if (h < 24) return `hace ${h} h`
	const d = Math.floor(h / 24)
	return d === 1 ? 'ayer' : `hace ${d} días`
}
async function loadDevices(all) {
	if (!$('#devices-box')) return
	if (known('/devices')) drawDevices(known('/devices'), all)
	try { drawDevices(await fetchLast('/devices'), all) } catch {}
}
function drawDevices(r, all) {
	const el = $('#devices-box'); if (!el) return
	// Primero este, luego los que están en línea y después los que se vieron más recientemente
	const list = [...r.devices].sort((a, b) => (b.current ? 1 : 0) - (a.current ? 1 : 0) || (b.online ? 1 : 0) - (a.online ? 1 : 0) || (b.lastSeen || 0) - (a.lastSeen || 0))
	const others = list.filter(d => !d.current), shown = all || list.length <= 7 ? list : list.slice(0, 6)
	const phone = d => /iphone|android|celular|m[oó]vil/i.test(d.name || '')
	patch(el, shown.map(d => `
		<div class="item" data-key="d${d.id}">
			<span class="dev-ic ${d.online ? 'on' : ''}">${phone(d) ? IC.phone : IC.monitor}</span>
			<span class="grow">${esc(d.name || 'Dispositivo')}<small>${d.current ? 'Este dispositivo' : d.online ? 'En línea ahora' : 'Visto ' + seenAgo(d.lastSeen)}${d.ip ? ' · ' + esc(d.ip) : ''}</small></span>
			${d.current ? '' : `<button class="chip" style="--c:var(--danger)" data-act="dev-close" data-val="${d.id}">Cerrar</button>`}
		</div>`).join('')
		+ (shown.length < list.length ? `<button class="btn" data-act="dev-all">Ver los otros ${list.length - shown.length}</button>` : '')
		+ (others.length || r.legacy ? '<button class="btn danger" data-act="dev-close-others">Cerrar sesión en los demás dispositivos</button>' : ''))
	$('#devices-hint').textContent = r.legacy
		? 'Los dispositivos que entraron antes y no han vuelto a abrir la app aún no salen en la lista; «Cerrar sesión en los demás» también los saca. Para volver a entrar se necesita la contraseña.'
		: 'Al cerrar una sesión, ese dispositivo vuelve a pedir la contraseña.'
}
// Llave propia para este dispositivo (los que entraron antes compartían una sola)
async function upgradeDevice() {
	try {
		const r = await api('POST', '/devices/upgrade')
		if (r.token) { S.token = r.token; store.set('token', S.token); return true }
	} catch {}
	return false
}

// ---------- Ajustes ----------
// Un índice corto, como en el iPhone: cada tema abre su propia pantalla (#/settings/<tema>)
const SET_PAGES = { avisos: 'Notificaciones', etiquetas: 'Etiquetas', respuestas: 'Respuestas rápidas', asistente: 'Asistente', descanso: 'Días sin envíos', datos: 'Datos de clientes', espacio: 'Almacenamiento', seguridad: 'Seguridad', pc: 'Conectar a una PC' }
const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
const num = n => Number(n || 0).toLocaleString('es-MX')
const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`
const swRow = (text, sub, attrs, on) => `<label class="item"><span class="grow">${text}${sub ? `<small>${sub}</small>` : ''}</span><span class="switch"><input type="checkbox" switch ${attrs}${on ? ' checked' : ''}><i></i></span></label>`
const sizeText = mb => mb >= 1024 ? (mb / 1024).toFixed(1) + ' GB' : Math.round(mb || 0) + ' MB'
const pushPerm = () => AND ? (AND.notificationsAllowed() ? 'granted' : 'default') : 'Notification' in window ? Notification.permission : 'unsupported'
const restText = () => !S.restDays.length ? 'Ninguno' : S.restDays.length === 7 ? 'Todos' : [1, 2, 3, 4, 5, 6, 0].filter(d => S.restDays.includes(d)).map(d => DAY_NAMES[d].slice(0, 3)).join(', ')

function renderSettings() {
	const r = route()
	if (r.name !== 'settings') return
	const view = $('#view')
	if (SET_PAGES[r.arg]) return SET_DRAW[r.arg](view, `${navBar(SET_PAGES[r.arg], '#/settings', 'Ajustes')}<div class="settings set-page">`)
	// Lo último que se supo se enseña de una vez y se pone al día cuando llega lo nuevo
	const v = S.setVals
	const row = (page, color, icon, text, val = '', id = '') => `<a class="item set-row" href="#/${page}"><span class="set-ic" style="--c:${color}">${icon}</span><span class="grow">${text}</span><span class="set-val"${id ? ` id="${id}"` : ''}>${esc(val)}</span>${IC.chevron}</a>`
	const rowSub = (page, color, icon, text, id, val) => `<a class="item set-row" href="#/${page}"><span class="set-ic" style="--c:${color}">${icon}</span><span class="grow">${text}<small id="${id}">${esc(val || '…')}</small></span>${IC.chevron}</a>`
	if (!$('#set-index')) drawPage(view, `${largeBar('Ajustes')}<div class="settings set-index" id="set-index"></div>`)
	patch($('#set-index'), `
			<div class="group">
				${row('settings/avisos', '#FF3B30', IC.bell, 'Notificaciones', pushPerm() === 'granted' ? 'Activadas' : 'Desactivadas')}
				${row('settings/etiquetas', '#0A84FF', IC.tag, 'Etiquetas', S.labels.length || '')}
				${row('settings/respuestas', '#FF9500', IC.bolt, 'Respuestas rápidas', S.replies.length || '')}
				${row('settings/asistente', '#AF52DE', IC.sparkle, 'Asistente')}
			</div>
			<div class="group">
				${rowSub('sheet', '#1D8F4E', IC.table, 'Hoja de pagos', 'sh-sum', v.sheet)}
				${rowSub('warmup', '#FF6B00', IC.flame, 'Calentamiento', 'wu-sum', v.warmup)}
				${row('settings/descanso', '#5856D6', IC.moon, 'Días sin envíos masivos', restText())}
			</div>
			<div class="group">
				${row('settings/datos', '#00A3B4', IC.users, 'Datos de clientes', v.clients ?? '', 'set-clients')}
				${row('settings/espacio', '#8E8E93', IC.disk, 'Almacenamiento', v.space ?? '', 'set-space')}
				${row('settings/seguridad', '#34C759', IC.lock, 'Seguridad', v.devices ?? '', 'set-devices')}
				${AND?.lanEnabled ? row('settings/pc', '#48484A', IC.monitor, 'Conectar a una PC', AND.lanEnabled() ? 'Activado' : '') : ''}
			</div>
			<div class="group"><button class="btn danger center" data-act="logout">Salir en este dispositivo</button></div>`)
	const put = (k, id, text) => { v[k] = text; saveLast(); const el = $('#' + id); if (el) el.textContent = text }
	loadSheetSum()
	loadWarmupSum()
	fetchLast('/client-data').then(st => put('clients', 'set-clients', st.count ? num(st.count) : 'Sin datos')).catch(() => {})
	fetchLast('/settings/storage').then(st => put('space', 'set-space', sizeText((st.mediaMb || 0) + (st.dbMb || 0)))).catch(() => {})
	fetchLast('/devices').then(r => put('devices', 'set-devices', plural(r.devices.length, 'dispositivo', 'dispositivos'))).catch(() => {})
}

const SET_DRAW = {
	avisos(view, top) {
		const ok = pushPerm() === 'granted'
		drawPage(view, `${top}
			<div class="group">
				${ok ? '<div class="item"><span class="grow">Notificaciones en este dispositivo</span><span class="set-val ok">Activadas</span></div>' : '<button class="btn" data-act="push">Activar notificaciones</button>'}
				${AND ? (AND.batteryUnrestricted() ? '<div class="item"><span class="grow">Batería</span><span class="set-val ok">Sin restricciones</span></div>' : '<button class="btn" data-act="android-battery">Permitir que funcione con la pantalla apagada</button>')
				: ok ? '<button class="btn" data-act="push">Volver a registrar este dispositivo</button>' : ''}
				${swRow('Sonido de mensaje nuevo', 'Con la app abierta', 'data-act="sound-toggle"', store.get('sound', true) !== false)}
			</div>
			<p class="hint">${AND ? 'Tus números siguen conectados y recibes avisos aunque cierres la app. Deja el teléfono con internet y la batería sin restricciones para MultiWA.' : isStandalone() ? 'Recibirás avisos aunque la app esté cerrada.' : 'En iPhone, primero añade la app a la pantalla de inicio (Compartir › Añadir a pantalla de inicio) y ábrela desde ese ícono.'}</p>
			<div class="section">Avisos</div>
			<div class="group">
				<div class="item"><span class="grow">Cliente esperando respuesta<small id="al-wait-t">Apagado</small></span><select id="al-wait" class="pick-val">${[[0, 'Nunca'], [10, '10 min'], [15, '15 min'], [30, '30 min'], [45, '45 min'], [60, '1 hora'], [120, '2 horas'], [180, '3 horas'], [240, '4 horas'], [480, '8 horas']].map(([m, t]) => `<option value="${m}">${t}</option>`).join('')}</select></div>
				${swRow('Resumen de números a las 9 am', 'Cuántos están listos, descansando, bloqueados o por vincular', 'id="al-daily"', true)}
			</div>
			<p class="hint">Te avisa si un cliente lleva ese tiempo sin que le contesten, de 8:00 a 22:00.</p>
		</div>`)
		const wait = $('#al-wait'), daily = $('#al-daily')
		const text = () => { $('#al-wait-t').textContent = Number(wait.value) ? `Avisar después de ${wait.selectedOptions[0].textContent}` : 'Apagado' }
		const save = async () => {
			text()
			const v = { waitingMinutes: Number(wait.value) || 0, dailySummary: daily.checked }
			try { await api('PUT', '/settings/alerts', v); learn('/settings/alerts', v); toast('Guardado') } catch (err) { toast(err.message) }
		}
		const put = r => {
			if (!r || !wait.isConnected) return
			const m = String(r.waitingMinutes || 0)
			if (![...wait.options].some(o => o.value === m)) wait.add(new Option(`${m} min`, m))
			wait.value = m
			daily.checked = r.dailySummary
			text()
		}
		put(known('/settings/alerts'))
		fetchLast('/settings/alerts').then(put).catch(() => {})
		wait.onchange = daily.onchange = save
	},

	etiquetas(view, top) {
		const used = new Map()
		for (const c of S.convs) for (const id of c.labelIds || []) used.set(id, (used.get(id) || 0) + 1)
		drawPage(view, `${top}
			<div class="group lab-cloud">${S.labels.map(l => `<button class="lab-chip" style="--c:${esc(l.color)}" data-act="label-edit" data-val="${l.id}">${esc(l.name)}${used.get(l.id) ? `<b>${num(used.get(l.id))}</b>` : ''}</button>`).join('')}<button class="lab-chip add" data-act="label-edit" data-val="">${IC.plus}Nueva</button></div>
			<p class="hint">Toca una para cambiarle el nombre o el color, o para borrarla. Solo las pones tú: mantén presionado un chat › Etiqueta, o desde su info.</p>
		</div>`)
	},

	respuestas(view, top) {
		drawPage(view, `${top}
			${S.replies.length ? `<div class="group tight">${S.replies.map(r => `<button class="item" data-act="reply-edit" data-val="${r.id}"><span class="grow"><b>${esc(r.title)}</b><small class="clamp1">${esc(r.text)}</small></span>${IC.chevron}</button>`).join('')}</div>` : ''}
			<div class="group"><button class="btn" data-act="reply-edit" data-val="">Nueva respuesta rápida</button></div>
			<p class="hint">En cualquier chat escribe <b>/</b> y elige una. <b>{nombre}</b> se cambia por el nombre del cliente.</p>
		</div>`)
	},

	asistente(view, top) {
		drawPage(view, `${top}
			<div class="group">${swRow('Entender respuestas de clientes', 'Detecta pagos y promesas y sugiere qué contestar', 'data-act="smart-toggle" id="smart-cb"', S.setVals?.smart ?? true)}</div>
			<p class="hint">«Ya pagué» o «mañana le deposito» quedan en la nota del chat y en sus promesas. Si pregunta a qué cuenta deposita, su saldo, dice que no tiene dinero, se niega o está molesto, te deja lista una respuesta. Si pasa un día de la fecha sin que diga que pagó, te avisa. Las etiquetas no se ponen solas.</p>
			<div class="section">Tus mensajes</div>
			<div class="group">${swRow('Revisar antes de enviar', 'Te enseña tu mensaje pulido antes de mandarlo', 'data-act="ai-review-toggle" id="ai-review-cb"', S.ai.review)}
				<label class="item"><span class="grow">Cómo les hablas</span><select id="ai-trato" class="pick-val">${[['auto', 'Automático'], ['usted', 'De usted'], ['tu', 'De tú']].map(([v, t]) => `<option value="${v}"${(S.ai.trato || 'auto') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label></div>
			<p class="hint">Mejora cómo está dicho sin cambiar montos, fechas ni el sentido. También está en el botón ✨ junto al mensaje; si no has escrito nada, te dice qué contestar. En automático sigue el trato que ya usas en ese chat. Es la IA de tu app: trabaja en tu servidor y nada sale de ahí.</p>
			<div class="section">Pruébala</div>
			<div class="group ia-prueba"><div><textarea id="ia-prueba" rows="2" maxlength="600" aria-label="Mensaje de prueba" placeholder="Podríamos divurlo en dos pagos de 2000"></textarea><button type="button" class="btn-soft" data-act="ai-try">${IC.sparkle}Pulir</button></div></div>
			<div id="ia-res" class="ia-cartas"></div>
		</div>`)
		fetchLast('/settings/smart').then(r => { S.setVals.smart = r.enabled; const cb = $('#smart-cb'); if (cb) cb.checked = r.enabled }).catch(() => {})
		api('GET', '/settings/ai').then(r => { S.ai = r; const cb = $('#ai-review-cb'), t = $('#ai-trato'); if (cb) cb.checked = r.review; if (t) t.value = r.trato || 'auto' }).catch(() => {})
		const t = $('#ai-trato', view)
		if (t) t.onchange = async () => { try { S.ai = await api('PUT', '/settings/ai', { trato: t.value }) } catch (e) { toast(e.message); t.value = S.ai.trato || 'auto' } }
	},

	descanso(view, top) {
		drawPage(view, `${top}
			<div class="group">${[1, 2, 3, 4, 5, 6, 0].map(d => `<button class="item check-row ${S.restDays.includes(d) ? 'on' : ''}" data-act="rest-day" data-val="${d}"><span class="grow">${DAY_NAMES[d]}</span><i class="tick-on"></i></button>`).join('')}</div>
			<p class="hint">Los días marcados no sale ningún envío masivo (los chats normales sí funcionan). Descansar los domingos ayuda a que los números se vean como de una persona real.</p>
		</div>`)
	},

	datos(view, top) {
		drawPage(view, `${top}
			<div class="group">
				<div class="item"><span class="grow">Clientes cargados<small id="client-data-status">${esc(clientDataText(known('/client-data')))}</small></span></div>
				<button class="btn" data-act="client-excel" data-val="merge">Cargar Excel (agrega y actualiza)</button>
				<button class="btn" data-act="client-excel" data-val="replace">Reemplazar todo con un Excel nuevo</button>
				<button class="btn danger" data-act="client-excel-clear">Borrar datos de clientes</button>
			</div>
			<p class="hint">El Excel necesita una columna de teléfono. Las demás (nombre completo, saldo, folio, fecha…) se guardan tal cual y se ven en la info de cada cliente.</p>
		</div>`)
		loadClientDataStatus()
	},

	espacio(view, top) {
		drawPage(view, `${top}<div id="storage-box">${known('/settings/storage') ? '' : WAIT}</div></div>`)
		if (known('/settings/storage')) renderStorage(known('/settings/storage'))
		fetchLast('/settings/storage').then(renderStorage).catch(e => { const b = $('#storage-box'); if (b) b.innerHTML = `<p class="hint">${esc(e.message)}</p>` })
	},

	seguridad(view, top) {
		drawPage(view, `${top}
			<div class="group"><button class="btn" data-act="change-pw">Cambiar contraseña</button></div>
			<div class="section">Dispositivos con la sesión abierta</div>
			<div class="group" id="devices-box">${known('/devices') ? '' : WAIT}</div>
			<p class="hint" id="devices-hint"></p>
			<div class="group"><button class="btn danger" data-act="logout">Salir en este dispositivo</button></div>
		</div>`)
		loadDevices()
	},

	pc(view, top) {
		if (!AND?.lanEnabled) { drawPage(view, `${top}<p class="hint">Solo en la app de Android.</p></div>`); return }
		const lanOn = AND.lanEnabled()
		const url = lanOn ? (AND.lanUrl() || '') : ''
		const netSupported = AND.netSupported ? AND.netSupported() : false
		const netOn = netSupported && AND.netEnabled ? AND.netEnabled() : false
		const netUrl = netOn ? (AND.netUrl() || '') : ''
		const netErr = netOn && !netUrl && AND.netError ? (AND.netError() || '') : ''
		const netRow = !netSupported ? '' : `
			${swRow('Desde internet (datos u otra red)', 'La PC entra desde cualquier lugar, aunque no estén en el mismo WiFi', 'data-act="android-net"', netOn)}
			${netOn ? (netUrl
				? `<div class="item"><span class="grow">Enlace de internet</span><button class="chip" data-act="android-net-copy" data-val="${esc(netUrl)}">Copiar</button></div>
				   <div class="item"><span class="muted" style="user-select:all;-webkit-user-select:all;word-break:break-all">${esc(netUrl)}</span></div>`
				: netErr
					? '<div class="item"><span class="grow" style="color:var(--danger)">No se pudo crear el enlace</span><button class="chip" data-act="android-net-refresh">Reintentar</button></div>'
					: '<div class="item"><span class="grow muted">Generando enlace… (puede tardar hasta 1 min con datos)</span><button class="chip" data-act="android-net-refresh">Actualizar</button></div>') : ''}`
		drawPage(view, `${top}
			<div class="group">
				${swRow('Abrir también en la computadora', 'Entra desde el navegador de una PC en el mismo WiFi', 'data-act="android-lan"', lanOn)}
				${lanOn ? `<div class="item"><span class="grow">Dirección para la PC</span><span class="muted" style="user-select:all;-webkit-user-select:all">${url ? esc(url.replace('http://', '')) : 'Conéctate al WiFi'}</span></div>` : ''}
				${netRow}
			</div>
			<p class="hint">${lanOn ? 'En tu computadora (en el mismo WiFi) abre esa dirección en el navegador e inicia sesión con tu contraseña. Se verá en modo computadora, como WhatsApp Web. Déjalo apagado cuando no lo uses: mientras esté activo, quien esté en tu WiFi y tenga la contraseña puede entrar.' : 'Actívalo para abrir MultiWA en una computadora como WhatsApp Web, por WiFi y sin nube. El servidor se reinicia unos segundos al activarlo.'}${netSupported ? ' «Desde internet» crea un enlace https que funciona aunque el celular y la PC estén en redes distintas (datos y WiFi). El enlace cambia cada vez que lo activas; el tráfico pasa por Cloudflare. Protégelo siempre con tu contraseña y apágalo cuando no lo uses.' : ''}</p>
		</div>`)
	}
}

// Crear o cambiar una etiqueta
function openLabel(id) {
	const l = S.labels.find(x => x.id === id)
	let color = l?.color || COLORS[S.labels.length % COLORS.length]
	const colors = COLORS.some(c => c.toLowerCase() === color.toLowerCase()) ? COLORS : [color, ...COLORS]
	sheet(l ? 'Etiqueta' : 'Nueva etiqueta', `
		<div class="lab-prev"><span class="tag solid" id="lb-prev" style="--c:${esc(color)}">${esc(l?.name || 'Etiqueta')}</span></div>
		<div class="group"><div class="item"><input type="text" id="lb-name" maxlength="30" placeholder="Nombre (ej. Cliente, Pendiente)" value="${esc(l?.name || '')}"></div>
		<div class="swatches">${colors.map(c => `<button type="button" class="swatch ${c.toLowerCase() === color.toLowerCase() ? 'on' : ''}" style="--c:${esc(c)}" data-color="${esc(c)}" aria-label="${esc(c)}"></button>`).join('')}</div></div>
		<div class="pad"><button class="btn primary" id="lb-save">${l ? 'Guardar' : 'Crear etiqueta'}</button></div>
		${l ? `<div class="group"><button class="btn danger center" data-act="del-label" data-val="${l.id}">Borrar etiqueta</button></div>` : ''}`, el => {
		const name = $('#lb-name', el), prev = $('#lb-prev', el)
		name.oninput = () => { prev.textContent = name.value.trim() || 'Etiqueta' }
		bindColorPicker(el, c => { color = c; prev.style.setProperty('--c', c) })
		const save = async () => {
			const text = name.value.trim()
			if (!text) return toast('Escribe un nombre para la etiqueta')
			try {
				const r = await api(l ? 'PATCH' : 'POST', l ? `/labels/${l.id}` : '/labels', { name: text, color })
				S.labels = [...S.labels.filter(x => x.id !== r.id), r].sort((a, b) => a.name.localeCompare(b.name))
				closeSheet()
				renderSettings()
			} catch (err) { toast(err.message) }
		}
		$('#lb-save', el).onclick = save
		name.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) save() }
		if (!l && canHover()) name.focus()
	})
}

// Crear o cambiar una respuesta rápida
function openQuickReply(id) {
	const r = S.replies.find(x => x.id === id)
	sheet(r ? 'Respuesta rápida' : 'Nueva respuesta', `
		<div class="section">Nombre</div>
		<div class="group"><div class="item"><input type="text" id="qr-title" maxlength="60" placeholder="Ej. Datos de pago" value="${esc(r?.title || '')}"></div></div>
		<div class="section">Texto</div>
		<div class="group"><div class="item"><textarea id="qr-text" class="grows" rows="4" maxlength="2000" placeholder="Hola {nombre}, te comparto los datos para tu pago…">${esc(r?.text || '')}</textarea></div>
		<button class="btn" id="qr-name">Insertar {nombre}</button></div>
		<p class="hint">{nombre} se cambia por el nombre del cliente al mandarla.</p>
		<div class="pad"><button class="btn primary" id="qr-save">${r ? 'Guardar' : 'Crear respuesta'}</button></div>
		${r ? `<div class="group"><button class="btn danger center" data-act="del-reply" data-val="${r.id}">Borrar respuesta</button></div>` : ''}`, el => {
		const text = $('#qr-text', el)
		$('#qr-name', el).onclick = () => { text.setRangeText('{nombre}', text.selectionStart, text.selectionEnd, 'end'); text.focus() }
		$('#qr-save', el).onclick = async () => {
			const body = { title: $('#qr-title', el).value.trim(), text: text.value.trim() }
			if (!body.title || !body.text) return toast('Escribe el nombre y el texto')
			try {
				const n = await api(r ? 'PUT' : 'POST', r ? `/quick-replies/${r.id}` : '/quick-replies', body)
				S.replies = [...S.replies.filter(x => x.id !== n.id), n].sort((a, b) => a.title.localeCompare(b.title))
				closeSheet()
				renderSettings()
			} catch (err) { toast(err.message) }
		}
	})
}

function openPassword() {
	sheet('Cambiar contraseña', `
		<div class="group" style="margin-top:12px">
			<div class="item"><input type="password" id="pw-1" autocomplete="new-password" placeholder="Contraseña nueva"></div>
			<div class="item"><input type="password" id="pw-2" autocomplete="new-password" placeholder="Escríbela otra vez"></div>
		</div>
		<p class="hint" id="pw-hint">Mínimo 6 caracteres.</p>
		<div class="pad"><button class="btn primary" id="pw-save" disabled>Cambiar contraseña</button></div>`, el => {
		const a = $('#pw-1', el), b = $('#pw-2', el), btn = $('#pw-save', el), hint = $('#pw-hint', el)
		const check = () => {
			const short = a.value.length < 6, diff = b.value && a.value !== b.value
			hint.textContent = diff ? 'Las dos no son iguales.' : short ? 'Mínimo 6 caracteres.' : b.value ? 'Lista.' : 'Escríbela otra vez para confirmar.'
			hint.style.color = diff ? 'var(--danger)' : ''
			btn.disabled = short || a.value !== b.value
		}
		a.oninput = b.oninput = check
		btn.onclick = async () => {
			btn.disabled = true
			try { await api('POST', '/password', { password: a.value }); closeSheet(); toast('Contraseña cambiada') } catch (err) { toast(err.message); btn.disabled = false }
		}
		b.onkeydown = e => { if (e.key === 'Enter' && !btn.disabled) btn.click() }
		if (canHover()) a.focus()
	})
}

function renderStorage(st) {
	const el = $('#storage-box'); if (!el) return
	S.chatMonths = st.chatMonths || 0
	const total = st.totalMb || 0, media = st.mediaMb || 0, chats = st.dbMb || 0
	const other = total ? Math.max(0, total - (st.freeMb || 0) - media - chats) : 0
	const used = total ? Math.round((1 - (st.freeMb || 0) / total) * 100) : null
	const pct = mb => total ? Math.max(mb > 0 ? 0.8 : 0, mb / total * 100) : 0
	patch(el, `
		${used != null ? `<div class="group space">
			<div class="space-top"><b>${used}% usado</b><span class="${used >= 80 ? 'bad' : ''}">${sizeText(st.freeMb)} libres de ${sizeText(total)}</span></div>
			<div class="space-bar"><i style="width:${pct(media)}%;background:#0A84FF"></i><i style="width:${pct(chats)}%;background:var(--accent)"></i><i style="width:${pct(other)}%;background:#8E8E93"></i></div>
			<div class="space-key"><span><i style="background:#0A84FF"></i>Archivos ${sizeText(media)}</span><span><i style="background:var(--accent)"></i>Chats ${sizeText(chats)}</span><span><i style="background:#8E8E93"></i>Otros ${sizeText(other)}</span></div>
		</div>` : `<div class="group"><div class="item"><span class="grow">Fotos, audios y documentos</span><span class="set-val">${sizeText(media)}</span></div><div class="item"><span class="grow">Mensajes y chats</span><span class="set-val">${sizeText(chats)}</span></div></div>`}
		<div class="section">Borrar solo</div>
		<div class="group">
			<div class="item"><span class="grow">Fotos, audios y documentos<small>Días que se guardan</small></span><input type="number" id="st-days" min="1" max="365" value="${st.days}" class="num" inputmode="numeric"></div>
			<div class="item"><span class="grow">Chats sin actividad<small>Meses (0 = nunca)</small></span><input type="number" id="st-months" min="0" max="60" value="${st.chatMonths || 0}" class="num" inputmode="numeric"></div>
			<button class="btn" data-act="storage-save">Guardar</button>
		</div>
		<p class="hint">Los mensajes de texto no se borran con los archivos. Un archivo borrado a veces se puede volver a descargar al abrirlo, si WhatsApp todavía lo tiene. No se borran chats con recordatorio pendiente.</p>
		<p class="hint" id="storage"></p>`)
	api('GET', '/info').then(info => { const p = $('#storage'); if (p && !info.persistent) p.innerHTML = '<b style="color:var(--danger)">Los datos son temporales: falta el disco /data.</b>' }).catch(() => {})
}

// ---------- Centro de calentamiento (página propia) ----------
const WU_TABS = [['resumen', 'Resumen'], ['numeros', 'Números'], ['proteccion', 'Protección'], ['ajustes', 'Ajustes']]
// ---------- Hoja de pagos (Google Sheets) ----------
// Tu hoja de control manda sus filas a la app: cada promesa sin pagar programa el mensaje al cliente
// desde el número donde quedaron, y al poner PAGADO se quita lo que no haya salido.
function renderSheetPage() {
	drawPage($('#view'), `${navBar('Hoja de pagos', '#/settings', 'Ajustes')}<div class="settings" id="sh-page">${S.sheet || known('/sheet') ? '' : WAIT}</div>`)
	S.sheet ||= known('/sheet')
	renderSheet()
	loadSheet()
}
async function loadSheetSum() {
	const el = $('#sh-sum'); if (!el) return
	try {
		const s = await api('GET', '/sheet?summary=1')
		el.textContent = S.setVals.sheet = !s.connected ? 'Sin conectar' : s.error ? `⚠️ ${s.error}` : !s.lastAt ? 'Esperando tu hoja…' : `Leída ${seenAgo(s.lastAt)} · ${s.upcoming} ${s.upcoming === 1 ? 'promesa pendiente' : 'promesas pendientes'}${s.revisar ? ` · ⚠️ ${plural(s.revisar, 'celular', 'celulares')} por revisar` : ''}`
	} catch { el.textContent = 'No se pudo cargar' }
}
async function loadSheet() {
	const el = $('#sh-page'); if (!el) return
	try { S.sheet = await fetchLast('/sheet') } catch (e) { if (!S.sheet) el.innerHTML = `<p class="hint">${esc(e.message)}</p>`; return }
	renderSheet()
}
let sheetTimer = 0
const loadSheetSoon = () => { clearTimeout(sheetTimer); sheetTimer = setTimeout(() => { if (route().name === 'sheet' && !$('#sh-page')?.contains(document.activeElement)) loadSheet() }, 800) }

function sheetScript(key) {
	return `// MultiWA · Hoja de pagos (versión 3)
// Manda esta hoja a tu app para que programe los recordatorios de pago,
// y anota aquí lo que marques en la app (ya pagó y cuánto / no pagó).
// 1) Guarda (💾).  2) Arriba elige «conectar» y toca ▶ Ejecutar. Acepta los permisos.
const MULTIWA_URL = '${location.origin}/hoja/sync'
const MULTIWA_LLAVE = '${key}'
const MULTIWA_VERSION = 3

function conectar() {
  for (const t of ScriptApp.getProjectTriggers()) ScriptApp.deleteTrigger(t)
  ScriptApp.newTrigger('alCambiar').forSpreadsheet(SpreadsheetApp.getActive()).onChange().create()
  ScriptApp.newTrigger('mandarAMultiWA').timeBased().everyMinutes(5).create()
  ScriptApp.newTrigger('revisarCambios').timeBased().everyMinutes(1).create()
  mandarAMultiWA()
}

// Menú «MultiWA › Mandar ahora a la app» dentro de la hoja
function onOpen() {
  SpreadsheetApp.getUi().createMenu('MultiWA').addItem('Mandar ahora a la app', 'mandarAMultiWA').addToUi()
}

function alCambiar() {
  const cache = CacheService.getScriptCache()
  cache.put('pendiente', '1', 600)
  const lock = LockService.getScriptLock()
  if (!lock.tryLock(100)) return
  try {
    for (let i = 0; i < 5 && cache.get('pendiente'); i++) { cache.remove('pendiente'); mandar_() }
  } finally { lock.releaseLock() }
}

function mandarAMultiWA() {
  const lock = LockService.getScriptLock()
  if (!lock.tryLock(30000)) return
  try { mandar_() } finally { lock.releaseLock() }
}

// Cada minuto: si marcaste algo en la app, se anota aquí
function revisarCambios() {
  const lock = LockService.getScriptLock()
  if (!lock.tryLock(1000)) return
  try {
    const r = UrlFetchApp.fetch(MULTIWA_URL.replace(/sync$/, 'cambios') + '?v=' + MULTIWA_VERSION, { headers: { 'X-Hoja-Llave': MULTIWA_LLAVE }, muteHttpExceptions: true })
    if (r.getResponseCode() !== 200) return
    const res = JSON.parse(r.getContentText())
    if (res.cambios && res.cambios.length) mandar_(anotar_(res))
  } finally { lock.releaseLock() }
}

// Solo la primera hoja (la de los pagos); las demás no se mandan
function mandar_(anotados) {
  const libro = SpreadsheetApp.getActive(), hoja = libro.getSheets()[0]
  const cuerpo = { version: MULTIWA_VERSION, hojas: [{ nombre: hoja.getName(), filas: leer_(hoja, libro.getSpreadsheetTimeZone()) }], aplicados: anotados || [] }
  const r = UrlFetchApp.fetch(MULTIWA_URL, { method: 'post', contentType: 'application/json', headers: { 'X-Hoja-Llave': MULTIWA_LLAVE }, payload: JSON.stringify(cuerpo), muteHttpExceptions: true })
  console.log(r.getResponseCode() + ' ' + r.getContentText().slice(0, 300))
  if (anotados || r.getResponseCode() !== 200) return
  const res = JSON.parse(r.getContentText())
  if (res.cambios && res.cambios.length) mandar_(anotar_(res))
}

function leer_(hoja, zona) {
  const filas = hoja.getLastRow(), columnas = hoja.getLastColumn()
  if (!filas || !columnas) return []
  const rango = hoja.getRange(1, 1, filas, columnas), valores = rango.getValues(), texto = rango.getDisplayValues()
  return valores.map((f, i) => f.map((v, j) =>
    v instanceof Date ? Utilities.formatDate(v, zona, 'yyyy-MM-dd') : typeof v === 'number' || typeof v === 'boolean' ? v : texto[i][j]))
}

// Ya pagó: PAGADO = lo que pagó (o el monto de la fila) · No pagó: BROKEN = el monto · Pendiente: se borran las dos
function anotar_(res) {
  const libro = SpreadsheetApp.getActive(), hoja = libro.getSheets()[0], c = res.columnas
  const datos = leer_(hoja, libro.getSpreadsheetTimeZone()), hechos = []
  const tel = v => { const d = String(v).replace(/\\D/g, ''); return d.length >= 10 ? d.slice(-10) : d }
  const esa = (n, x, fechas) => n > c.encabezado && n <= datos.length && tel(datos[n - 1][c.tel - 1]) === x.tel && fechas.indexOf(String(datos[n - 1][c.fecha - 1])) >= 0
  for (const x of res.cambios) {
    const fechas = [x.fecha].concat((x.filas || []).map(f => String(f.d)))
    let filas = (x.filas || []).map(f => f.f).filter(n => esa(n, x, fechas))
    if (!filas.length) filas = datos.map((f, i) => i + 1).filter(n => esa(n, x, fechas))
    // Si escribiste cuánto pagó, va en la primera fila de esa promesa
    const pago = x.estado === 'pagado' && typeof x.monto === 'number' && x.monto > 0 ? x.monto : null
    filas.forEach((n, i) => {
      const monto = c.monto ? datos[n - 1][c.monto - 1] : ''
      const valor = typeof monto === 'number' && monto > 0 ? monto : 'SI'
      if (c.pagado && !(pago && i > 0)) hoja.getRange(n, c.pagado).setValue(x.estado === 'pagado' ? (pago || valor) : '')
      if (c.broken) hoja.getRange(n, c.broken).setValue(x.estado === 'no_pago' ? valor : '')
    })
    hechos.push({ id: x.id, filas: filas.length })
  }
  SpreadsheetApp.flush()
  return hechos
}
`
}

// Vista previa del mensaje (la versión final la arma el servidor con los datos de cada fila)
function sheetPreview(tpl, days) {
	const v = { nombre: 'José', nombre_completo: 'José Antonio Marcos Alvarado', monto: '$3,000', fecha: 'miércoles 23 de diciembre', cuando: days === 0 ? 'hoy' : 'mañana' }
	return String(tpl || '').replace(/\{(nombre_completo|nombre|monto|fecha|cuando)\}/gi, (m, k) => v[k.toLowerCase()]).trim()
}
const SHEET_STATUS = { nochat: '⚠️ No hay chat con ninguno de tus números', idle: 'Sin mensajes por mandar', paid: '✅ Pagó: ya no se le manda', broken: '❌ No pagó: ya no se le manda', skip: '🚫 Pediste no mandarle', past: 'Ya pasó la fecha', gone: 'Ya no está en tu hoja' }
// «PERLA DEL MAR» → «Perla del Mar» (de, del, la, los… en minúscula)
const titleName = s => String(s || '').trim().toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/(?<=\s)(De|Del|La|Las|Los|Y)(?=\s)/g, w => w.toLowerCase())
// De 7:00 a 21:30 cada media hora (por ley, de 7 a 22 h en la hora del cliente)
function timeOptions(cur) {
	const list = []
	for (let h = 7; h <= 21; h++) for (const m of ['00', '30']) list.push(`${String(h).padStart(2, '0')}:${m}`)
	if (cur && !list.includes(cur)) list.push(cur), list.sort()
	return list.map(t => `<option${t === cur ? ' selected' : ''}>${t}</option>`).join('')
}
const shortDay = ymd => new Date(ymd + 'T12:00:00Z').toLocaleDateString('es', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '')
const BAD_ACC = { blocked: '🚫 bloqueado', logged_out: '⚠️ desvinculado', qr: '⚠️ desvinculado' }

// ---- Celulares que parecen de otra persona ----
const tel10 = p => String(p || '').replace(/^(55|56|33|81)(\d{4})(\d{4})$/, '$1 $2 $3').replace(/^(\d{3})(\d{3})(\d{4})$/, '$1 $2 $3')
const upFirst = t => t.charAt(0).toUpperCase() + t.slice(1)
const canSend = p => ['scheduled', 'nochat', 'idle'].includes(p.status)
const dudaHtml = p => p.duda ? `<small><span class="sh-bad">⚠️ ${esc(upFirst(p.duda.text))}</span></small>${p.duda.right ? `<small>En tus listas el suyo es <b class="nw">${esc(tel10(p.duda.right))}</b></small>` : ''}` : ''
// Hoy se detuvo por eso: al confirmar sale en seguida
const heldToday = p => (p.sends || []).some(s => s.hold && /^hoy/.test(sendWhen(s.at, p.zone)))
const okAction = (key, held) => ({ text: held ? 'Sí es su celular: mandarle ya' : 'Sí es su celular', act: 'sh-ok', val: key })
function dudaMenu(key) {
	const r = tdData()?.reminders.find(x => x.promiseKey === key && x.duda); if (!r) return
	actionSheet(`${titleName(r.name) || 'Sin nombre'} · ${tel10(r.phone)}`, [okAction(key, r.hold), { text: 'Abrir chat', act: 'sh-open', val: r.key }, { text: 'No mandarle', act: 'sh-skip', val: key, danger: true }])
}

// Fecha y hora del envío en la hora del cliente (la que elegiste en «Cuándo se le manda»)
function sendWhen(at, zone) {
	const tz = zone || 'America/Mexico_City'
	const ymd = t => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t)
	const d = ymd(new Date(at))
	const day = d === ymd(new Date()) ? 'hoy' : d === ymd(new Date(Date.now() + 864e5)) ? 'mañana' : d === ymd(new Date(Date.now() - 864e5)) ? 'ayer' : new Intl.DateTimeFormat('es', { timeZone: tz, weekday: 'short', day: 'numeric' }).format(new Date(at)).replace(',', '')
	return `${day} ${new Intl.DateTimeFormat('es', { timeZone: tz, hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).format(new Date(at))}`
}
function sheetRow(p) {
	const money = p.amount ? ` · $${Number(p.amount).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ''
	const sends = p.sends.map(s => s.removed ? `<span class="muted">${s.slot === 'd1' ? 'víspera' : 'el día'}: quitado</span>`
		: `<span class="nw">${esc(sendWhen(s.at, p.zone))}${!s.done ? '' : s.result === 'Enviado' ? ' ✓' : s.result === 'Enviando…' ? ' …' : ''}</span>${!s.done || ['Enviado', 'Enviando…'].includes(s.result) || (s.hold && p.duda) ? '' : ` <span class="sh-bad">⚠️ ${esc(s.result || 'no se envió')}</span>`}`).join(' · ')
	const status = p.status === 'scheduled' ? '' : p.status === 'paid' && p.paidAmount != null ? `✅ Pagó ${pesos(p.paidAmount)}: ya no se le manda` : SHEET_STATUS[p.status] || ''
	const acc = p.accountId ? `${accountTag(p.accountId)}${BAD_ACC[p.accountStatus] ? ` <span class="sh-bad">${BAD_ACC[p.accountStatus]}</span>` : ''} ` : ''
	const line = [status && esc(status), sends && `${p.duda && canSend(p) ? 'Detenido:' : '📤'} ${sends}`].filter(Boolean).join(' · ')
	return `<div class="item sh-row" data-act="sh-row" data-val="${esc(p.key)}">
		<span class="grow">${esc(titleName(p.name) || '+52 ' + p.phone)}<small>Paga el ${esc(shortDay(p.date))}${money}${p.duda ? ` · <span class="nw">${esc(tel10(p.phone))}</span>` : ''}</small>${dudaHtml(p)}${acc || line ? `<small>${acc}${line}</small>` : ''}</span>${IC.chevron}
	</div>`
}

function renderSheet() {
	const el = $('#sh-page'); if (!el || !S.sheet) return
	const { key, last, cfg, promises } = S.sheet
	const send = d => cfg.sends.find(s => s.days === d) || { time: d ? '18:00' : '09:00', on: false, text: '' }
	const state = !key ? ['Sin conectar', 'Conecta tu hoja de Google y la app programa sola los recordatorios.']
		: last?.error ? [`⚠️ ${last.error}`, `Última lectura ${seenAgo(last.at)}. Corrígelo en tu hoja y se lee sola.`]
		: !last ? ['⏳ Esperando tu hoja', 'Sigue los pasos de abajo.']
		: ['✅ Conectada', `Leída ${seenAgo(last.at)} · ${last.sheets.map(esc).join(', ')} · ${last.promises} ${last.promises === 1 ? 'promesa' : 'promesas'}`]
	const oldCode = Boolean(key && last && !last.error && (last.version || 1) < 3)
	const check = promises.filter(p => p.duda && canSend(p)), sure = promises.filter(p => !check.includes(p))
	const groups = [
		['Sin chat con tus números', sure.filter(p => p.status === 'nochat'), 'Toca una para elegir desde qué número mandarle.'],
		['Próximos mensajes', sure.filter(p => p.status === 'scheduled'), ''],
		['Sin mensajes por mandar', sure.filter(p => !['nochat', 'scheduled'].includes(p.status)), '']
	]
	const steps = `
		<ol class="sh-steps">
			<li>Sube tu Excel a Google Drive, ábrelo y elige <b>Archivo › Guardar como Hojas de cálculo de Google</b>.</li>
			<li>La app lee solo la <b>primera hoja</b>: ahí deben estar <b>NOMBRE</b>, <b>CELULAR</b> (o TELÉFONO, 10 dígitos), <b>FECHA DE PAGO</b> y <b>PAGADO</b>. El encabezado puede estar más abajo, con tu resumen arriba.</li>
			<li>En la hoja ve a <b>Extensiones › Apps Script</b>, borra lo que aparezca, pega el código y guarda 💾.</li>
			<li>Arriba elige <b>conectar</b> y toca <b>▶ Ejecutar</b>. Google te pide permiso: <b>Revisar permisos</b> › tu cuenta › <b>Configuración avanzada</b> › <b>Ir a…</b> › <b>Permitir</b>. Es tu propio código: solo manda tu hoja a tu app.</li>
			<li>En unos segundos aquí verás tus promesas. Desde ahí cada cambio llega solo (y además cada 5 minutos), y lo que marques en la app (pagó / no pagó) se anota solo en tu hoja.</li>
		</ol>
		<pre class="sh-code" id="sh-code">${esc(sheetScript(key))}</pre>
		<div class="group"><button class="btn" data-act="sh-copy">Copiar código</button><button class="btn danger" data-act="sh-rekey">Cambiar llave</button></div>
		<p class="hint">Si cambias la llave, el código viejo deja de funcionar: vuelve a pegar el nuevo en Apps Script.</p>`
	el.innerHTML = `
		<div class="group"><div class="item"><span class="grow">${state[0]}<small>${state[1]}</small></span></div></div>
		${oldCode ? '<p class="hint">⚠️ Tu hoja tiene el código anterior: cópialo otra vez (abajo), pégalo en Apps Script en lugar del que tienes y vuelve a ejecutar «conectar». Así lo que marques en la app (pagó y cuánto / no pagó) se anota solo en tu hoja.</p>' : ''}
		${!key ? `<div class="group" style="margin-top:14px"><button class="btn" data-act="sh-connect">Conectar mi hoja de Google</button></div>
			<p class="hint">La hoja sigue siendo tuya y privada: un pequeño código dentro de ella le manda los cambios a tu app.</p>`
		: last && !last.error ? `<details class="sh-how"${oldCode ? ' open' : ''}><summary class="section">Cómo conectarla otra vez</summary>${steps}</details>`
		: `<div class="section">Cómo conectarla</div>${steps}`}

		${check.length ? `<div class="section">Celulares por revisar (${check.length})</div><div class="group">${check.map(sheetRow).join('')}</div>
		<p class="hint">Parecen de otra persona. No se les manda recordatorio hasta que corrijas el CELULAR en tu hoja o, si está bien, lo confirmes aquí.</p>` : ''}

		<div class="section">Cuándo se le manda</div>
		<div class="group">
			<div class="item"><span class="grow">Un día antes</span><select id="sh-t1" class="sh-time" aria-label="Hora un día antes">${timeOptions(send(1).time)}</select><label class="switch"><input type="checkbox" switch id="sh-on1"${send(1).on ? ' checked' : ''}><i></i></label></div>
			<div class="item"><span class="grow">El día del pago</span><select id="sh-t0" class="sh-time" aria-label="Hora el día del pago">${timeOptions(send(0).time)}</select><label class="switch"><input type="checkbox" switch id="sh-on0"${send(0).on ? ' checked' : ''}><i></i></label></div>
		</div>
		<p class="hint">Hora del cliente, siempre entre 7:00 y 22:00. Sale desde el número donde quedaron: el último chat en el que el cliente te escribió (si en la hoja pones FECHA DE GESTIÓN, el de ese día). Si a esa hora el número está bloqueado, desvinculado o restringido, no se manda y te avisa.</p>

		${[[1, 'Mensaje un día antes'], [0, 'Mensaje el día del pago']].map(([d, title]) => `
		<div class="section">${title}</div>
		<div class="group"><div class="item"><textarea id="sh-tpl${d}" class="sh-tpl" data-days="${d}" rows="${d ? 4 : 5}" maxlength="1000" aria-label="${title}">${esc(send(d).text)}</textarea></div></div>
		<div class="sh-preview"><span class="muted">Así le llega:</span><div class="sh-bubble" id="sh-prev${d}">${esc(sheetPreview(send(d).text, d))}</div></div>`).join('')}
		<p class="hint" style="margin-top:10px"><b>{nombre}</b> primer nombre · <b>{monto}</b> lo que prometió pagar · también <b>{nombre_completo}</b> y <b>{fecha}</b>.</p>
		<div class="group" style="margin-top:14px"><button class="btn" data-act="sh-save">Guardar horarios y mensajes</button><button class="btn" data-act="sh-default-tpl">Volver a los mensajes originales</button></div>

		${groups.filter(([, list]) => list.length).map(([title, list, hint]) => `<div class="section">${title} (${list.length})</div><div class="group">${list.slice(0, 200).map(sheetRow).join('')}</div>${hint ? `<p class="hint">${hint}</p>` : ''}`).join('')}
		${key && last && !last.error && !promises.length ? '<p class="hint" style="padding-top:14px">Tu hoja no tiene promesas de hoy en adelante.</p>' : ''}
		${last?.problems?.length ? `<div class="section">Revisa en tu hoja (${last.problems.length})</div><div class="group">${last.problems.map(x => `<div class="item"><span class="grow">${esc(titleName(x.name) || 'Sin nombre')}<small>${esc(x.where)} · ${esc(x.why)}</small></span></div>`).join('')}</div><p class="hint">Estas filas no tienen recordatorio hasta que las corrijas.</p>` : ''}
		<div style="height:30px"></div>`
	// Cada cuadro crece con su texto para verlo completo
	const fit = t => { if (!t.scrollHeight) return; t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px' }
	for (const t of document.querySelectorAll('.sh-tpl')) {
		fit(t)
		t.addEventListener('input', e => { fit(e.target); const d = Number(e.target.dataset.days), p = $('#sh-prev' + d); if (p) p.textContent = sheetPreview(e.target.value, d) })
	}
}

function sheetRowMenu(key) {
	const p = S.sheet?.promises.find(x => x.key === key); if (!p) return
	const actions = []
	if (p.duda && canSend(p)) actions.push(okAction(key, heldToday(p)))
	if (p.convKey) actions.push({ text: 'Abrir chat', act: 'sh-open', val: p.convKey })
	if (canSend(p)) actions.push({ text: p.accountId ? 'Mandar desde otro número' : 'Elegir desde qué número', act: 'sh-pick', val: key })
	if (p.status === 'skip' || p.sends.some(s => s.removed)) actions.push({ text: 'Volver a programarle', act: 'sh-unskip', val: key })
	if (p.status !== 'gone') {
		actions.push({ text: p.state === 'paid' ? '✅ Cambiar cuánto pagó' : '✅ Ya pagó', act: 'sp-paid-ask', val: key })
		if (p.state !== 'broken') actions.push({ text: '❌ No pagó', act: 'sp-set', val: `broken@@${key}` })
		if (p.state !== 'pending') actions.push({ text: 'Quitar la marca (pendiente)', act: 'sp-set', val: `pending@@${key}` })
	}
	if (canSend(p)) actions.push({ text: 'No mandarle', act: 'sh-skip', val: key, danger: true })
	actionSheet(`${titleName(p.name) || '+52 ' + p.phone} · paga el ${shortDay(p.date)}`, actions)
}
function sheetPickAccount(key) {
	const p = S.sheet?.promises.find(x => x.key === key); if (!p) return
	sheet('¿Desde qué número?', `<div class="group">${bySafe(S.accounts).map(a => { const out = accOut(a); return `<button class="item acc-row" data-act="sh-acc" data-val="${a.id}@@${esc(key)}">${accAvatar(a)}<span class="grow"><b>${esc(a.name)}</b><small${out ? ' class="acc-h red"' : ''}>${esc(out ? out.text : a.kind === 'cloud' ? 'API oficial' : `Madurez ${accMature(a)} de 100 · ${riskText(a)}`)}</small></span>${a.id === p.accountId ? `<span class="set-val" style="color:var(--accent)">${IC.checkS}</span>` : ''}</button>` }).join('')}</div>`)
}

function renderWarmupPage() {
	const view = $('#view')
	let tab = S.wuTab
	if (!tab) { try { tab = localStorage.getItem('wuTab') } catch {} }
	if (!WU_TABS.some(([k]) => k === tab)) tab = 'resumen'
	S.wuTab = tab
	drawPage(view, `${navBar('Calentamiento', '#/settings', 'Ajustes')}
		<div class="seg wu-tabs" role="tablist">${WU_TABS.map(([k, t]) => `<button class="seg-btn ${k === tab ? 'on' : ''}" role="tab" data-act="wu-tab" data-val="${k}">${t}</button>`).join('')}</div>
		<div id="wu-page" class="wu-page" data-tab="${tab}">
			<div id="warmup-box">${S.warmup || known('/warmup') ? '' : WAIT}</div>
		</div>`)
	if (S.warmup || known('/warmup')) renderWarmupBox(S.warmup || known('/warmup'))
	loadWarmup()
}
function setWarmupTab(tab) {
	S.wuTab = tab
	try { localStorage.setItem('wuTab', tab) } catch {}
	const page = $('#wu-page'); if (page) page.dataset.tab = tab
	for (const b of document.querySelectorAll('.wu-tabs .seg-btn')) b.classList.toggle('on', b.dataset.val === tab)
	$('#view')?.scrollTo?.({ top: 0 })
}
const ARC_ICON = { comida: '🍽️', paquete: '📦', doctor: '🩺', viaje: '✈️', partido: '⚽', reporte: '📄' }
const ARC_NAME = { comida: 'Comida', paquete: 'Paquete', doctor: 'Cita con el doctor', viaje: 'Viaje', partido: 'Partido', reporte: 'Reporte del trabajo' }
const PHASE_COLOR = ['#8E8E93', '#FF3B30', '#FF9500', '#0A84FF', '#25D366']
// Arranque exprés: cuánto lleva, cuándo queda listo y sus metas
const xpPct = x => Math.round((x?.pct || 0) * 100)
const xpEta = x => (x.eta < 55 ? `en ~${Math.max(5, Math.round(x.eta / 5) * 5)} min` : x.eta < 80 ? 'en ~1 h' : `en ~${String(Math.round(x.eta / 30) / 2).replace('.5', '½').replace(/^0/, '')} h`)
const xpGoals = x => (x.goals || []).map(g => `<div class="xp-goal${g.ok ? ' ok' : ''}"><i>${g.ok ? IC.checkS : ''}</i><span>${esc(g.text)}</span><em>${g.ok ? '' : esc(g.detail || `${g.n} de ${g.need}`)}</em></div>`).join('')
function expressHtml(st) {
	const nums = (st.numbers || []).filter(n => account(n.id))
	const going = nums.filter(n => n.express?.on).sort((a, b) => b.express.pct - a.express.pct)
	const done = nums.filter(n => n.express?.done && n.phase === 4 && Date.now() - n.express.done < 12 * 36e5)
	if (!st.enabled || !(going.length || done.length)) return ''
	return `<div class="section">Arranque exprés</div><div class="group xp">
		${going.map(n => fold('xp' + n.id, esc(n.name), `Listo ${xpEta(n.express)}`, xpGoals(n.express), { icon: `<span class="xp-face">${ring(xpPct(n.express))}${face(account(n.id))}</span>`, n: `${xpPct(n.express)}%` })).join('')}
		${done.map(n => { const q = accQuota(account(n.id)); return `<a class="item" href="#/account/${n.id}"><span class="xp-face ok">${ring(100)}${face(account(n.id))}</span><span class="grow">${esc(n.name)}<small>Listo${q?.cap ? ` · hoy puede mandar ${q.cap} masivos` : ''}</small></span><span class="xp-ok">${IC.checkS}</span></a>` }).join('')}
	</div>`
}
function warmupParts(st) {
	const p = st.plan || {}
	const nums = st.numbers || []
	const nameOf = id => account(id)?.name || nums.find(n => n.id === id)?.name || `#${id}`
	const ready = nums.filter(n => n.phase === 4).length
	const tile = (v, label, sub = '') => `<div class="wu-tile"><b>${v}</b><span>${label}</span>${sub ? `<small>${sub}</small>` : ''}</div>`
	// Actividad de hoy por hora
	const hr = st.hourly || []
	const hMax = Math.max(1, ...hr)
	const nowH = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Mexico_City', hour: 'numeric', hourCycle: 'h23' }).format(new Date())) % 24
	const hours = `<div class="wu-hours">${hr.map((v, i) => `<div title="${i}:00 · ${v} mensajes"><i style="height:${Math.max(2, Math.round(v / hMax * 48))}px;${i === nowH ? 'background:var(--accent)' : ''}"></i>${i % 6 === 0 ? `<span>${i}</span>` : ''}</div>`).join('')}</div>`
	// Red de relaciones (círculo): grosor = mensajes de 7 días, color = relación
	const net = st.network || { nodes: [], edges: [] }
	const R = 95, CX = 180, CY = 150
	const pos = new Map(net.nodes.map((n, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / Math.max(1, net.nodes.length); return [n.id, [CX + R * Math.cos(a), CY + R * Math.sin(a), a]] }))
	const eMax = Math.max(1, ...net.edges.map(e => e.n))
	const rels = st.rels || {}
	const svg = net.nodes.length >= 2 ? `<svg viewBox="0 0 360 300" class="wu-net" role="img" aria-label="Red de charlas entre tus números">
		${net.edges.map(e => { const a = pos.get(e.a), b = pos.get(e.b); if (!a || !b) return ''; return `<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" stroke="${rels[e.rel]?.color || '#999'}" stroke-opacity="${(0.25 + 0.5 * e.n / eMax).toFixed(2)}" stroke-width="${(0.8 + 4 * Math.sqrt(e.n / eMax)).toFixed(1)}"><title>${esc(nameOf(e.a))} ↔ ${esc(nameOf(e.b))}: ${e.n} mensajes · ${rels[e.rel]?.label || ''}</title></line>` }).join('')}
		${net.nodes.map(n => { const [x, y, a] = pos.get(n.id); const lx = CX + (R + 14) * Math.cos(a), ly = CY + (R + 14) * Math.sin(a); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="9" fill="${PHASE_COLOR[n.phase] || '#999'}" stroke="var(--card)" stroke-width="2"><title>${esc(n.name)} · madurez ${n.score}</title></circle><text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="${Math.abs(Math.cos(a)) < 0.3 ? 'middle' : Math.cos(a) > 0 ? 'start' : 'end'}" class="wu-net-label">${esc(String(n.name).slice(0, 12))}</text>` }).join('')}
	</svg>
	<div class="wu-legend">${Object.values(rels).map(r => `<span><i style="background:${r.color}"></i>${r.label}</span>`).join('')}</div>
	<div class="wu-legend">${(st.phases || []).map((ph, i) => `<span><i class="dot" style="background:${PHASE_COLOR[i]}"></i>${ph.label}</span>`).join('')}</div>` : '<p class="hint">Aparece cuando tus números empiecen a platicar.</p>'
	// Fases
	const phases = (st.phases || []).map((ph, i) => {
		const inPh = nums.filter(n => n.phase === i)
		return `<div class="item" style="align-items:flex-start"><span class="wu-ph" style="background:${PHASE_COLOR[i]}">${i + 1}</span><span class="grow">${ph.label}<small>${esc(ph.desc)}</small>${inPh.length ? `<small style="margin-top:4px">${inPh.map(n => esc(n.name)).join(', ')}</small>` : ''}</span><span class="muted">${inPh.length}</span></div>`
	}).join('')
	// Historias y cumpleaños
	const dt = t => new Date(t).toLocaleString('es-MX', { weekday: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
	const arcs = (st.arcs || []).map(a => `<div class="item"><span class="grow">${ARC_ICON[a.key] || '📖'} ${ARC_NAME[a.key] || a.key} · ${esc(nameOf(a.a))} y ${esc(nameOf(a.b))}<small>${a.nextAt ? `Siguiente paso: ${dt(a.nextAt)} · paso ${a.step + 1} de ${a.steps}` : 'Terminando'}</small></span></div>`).join('')
	const bdays = (st.birthdays || []).map(id => { const n = nums.find(x => x.id === id); return `<div class="item"><span class="grow">🎂 Hoy cumple ${esc(n?.persona?.first || '')} (${esc(nameOf(id))})<small>Su familia y amigos lo felicitan, también en el grupo</small></span></div>` }).join('')
	const tst = st.test
	const tIcon = r => ({ pending: '⏳', sent: '⏳', ok: r.ms > 30000 ? '🐢' : '✅', fail: '❌', error: '⚠️' })[r.state] || '•'
	const tText = r => r.state === 'ok' ? `llegó a ${esc(r.toName || '')} en ${Math.max(1, Math.round(r.ms / 1000))} s${r.ms > 30000 ? ' (lento)' : ''}` : r.state === 'fail' ? `no le llegó a ${esc(r.toName || '')} en 90 s` : r.state === 'error' ? `no se pudo enviar: ${esc(r.error || '')}` : r.state === 'sent' ? `enviado a ${esc(r.toName || '')}, esperando…` : 'en espera'
	const testHtml = `${tst ? fold('wu-test', tst.running ? (tst.trigger === 'auto' ? 'Prueba diaria en curso' : 'Probando…') : `Última prueba${tst.trigger === 'auto' ? ' (automática)' : ''}`, tst.running ? 'Un número a la vez' : esc(new Date(tst.finishedAt || tst.startedAt).toLocaleString('es-MX', { weekday: 'short', hour: 'numeric', minute: '2-digit' })), tst.results.map(r => logRow(tIcon(r), `<b>${esc(r.name)}</b> ${tText(r)}`, '')).join(''), { n: `${tst.results.filter(r => r.state === 'ok').length} de ${tst.results.length} llegaron`, open: tst.running && tst.trigger !== 'auto' }) : ''}
		<button class="btn" data-act="warmup-test" ${tst?.running ? 'disabled' : ''}>🧪 ${tst?.running ? (tst.trigger === 'auto' ? 'Prueba diaria en curso…' : 'Probando entrega…') : 'Probar entrega ahora'}</button>`
	if (tst?.running) { clearTimeout(S.wuTestTimer); S.wuTestTimer = setTimeout(() => { if ($('#warmup-box')) loadWarmup() }, 4000) }
	const evs = (st.events || []).slice(0, 30)
	const events = evs.length ? fold('wu-log', 'Bitácora', `${evs[0].icon} ${esc(evs[0].text)}`, evs.map(e => logRow(e.icon, esc(e.text), agoShort(e.at))).join(''), { n: agoShort(evs[0].at), cls: 'one' }) : ''
	return {
		banners: `
		${st.holiday ? `<div class="wu-caution" style="background:color-mix(in srgb, var(--accent) 14%, var(--card))">🎉 Hoy es <b>${esc(st.holiday)}</b>: tus números se felicitan, publican estados con tarjeta y platican un poco más.</div>` : ''}
		${st.protection?.wave ? `<div class="wu-caution" style="background:color-mix(in srgb, var(--danger) 12%, var(--card))">🌊 <b>Ola de bloqueos</b>: WhatsApp bloqueó a ${st.protection.wave.count} de tus números en 24 h. ${st.protection.wave.brake ? 'Los masivos van a la mitad.' : ''} <button class="chip" style="margin-top:6px" data-act="wu-tab" data-val="proteccion">Ver protección</button></div>` : ''}
		${st.enabled && st.limits?.length ? `<div class="wu-caution" style="background:color-mix(in srgb, #0A84FF 10%, var(--card))"><b>Lo que está frenando la charla</b><br>${st.limits.map(x => esc(x)).join('<br>')}</div>` : ''}
		${st.enabled && !p.activeConvos && st.why?.length ? `<div class="wu-caution" style="background:color-mix(in srgb, #0A84FF 12%, var(--card))">💤 <b>Ahora no hay charlas en curso</b> porque:<br>${st.why.map(x => `• ${esc(x)}`).join('<br>')}</div>` : ''}`,
		tiles: `<div class="wu-tiles">
			${tile(`${p.sentToday || 0}<small>/${p.totalPerDay || 0}</small>`, 'Mensajes hoy', p.activity ? `Actividad ${({ alta: 'alta', media: 'media', baja: 'baja', fuera: 'fuera de horario' })[p.activity]}` : '')}
			${tile(p.activeConvos || 0, 'Charlas en curso', p.typingNow ? `${p.typingNow} escribiendo` : '')}
			${tile(`${ready}<small>/${nums.length}</small>`, 'Listos para masivos')}
			${tile(st.contactsSaved || 0, 'Contactos guardados', st.generatedMedia ? `${st.generatedMedia} tarjetas y stickers creados` : 'entre tus números')}
		</div>`,
		hours: `<div class="section">Hoy, por hora</div><div class="group"><div class="item" style="display:block">${hours}</div></div>`,
		stories: bdays || arcs ? fold('wu-arcs', 'Historias en curso', (st.arcs || []).slice(0, 1).map(a => `${ARC_ICON[a.key] || '📖'} ${ARC_NAME[a.key] || a.key} · ${esc(nameOf(a.a))} y ${esc(nameOf(a.b))}`).join('') || '🎂 Hoy hay cumpleaños', bdays + arcs, { n: (st.arcs || []).length + (st.birthdays || []).length, cls: 'one' }) : '',
		test: `<div class="section">Prueba de entrega</div>
		<div class="group">${testHtml}</div>
		<p class="hint">Cada número le escribe a otro de tus números y se mide si llegó y en cuánto tiempo (la charla sigue normal). Se hace sola cada mañana; úsala antes de lanzar un masivo para no usar números que WhatsApp está frenando.</p>`,
		events,
		network: `<div class="section">Quién platica con quién (7 días)</div><div class="group"><div class="item" style="display:block">${svg}</div></div>`,
		phases: `<div class="group">${fold('wu-phases', 'Programa por fases', (st.phases || []).map((ph, i) => `<span class="wu-ph sm" style="background:${PHASE_COLOR[i]}">${i + 1}</span> ${nums.filter(n => n.phase === i).length}`).join(' &nbsp; '), phases)}</div>`
	}
}

// Constancia (7 días): quién platica parejo todo el día con distintos chats (los que más aguantan)
const fmtGap = m => (m >= 90 ? `${Math.round(m / 6) / 10} h` : `${m} min`)
const constColor = p => (p >= 85 ? 'var(--accent)' : p >= 65 ? 'var(--warn)' : 'var(--danger)')
function constancyHtml(list) {
	if (!list?.length) return ''
	const good = list.filter(c => c.activePct >= 85).length
	return `<div class="group">${fold('wu-const', 'Constancia (7 días)', `${good} de ${list.length} platican parejo todo el día`, list.map(c => `<div class="meter-row"><span><b>${esc(c.name)}</b><em style="color:${constColor(c.activePct)}">${c.activePct}%</em></span>
		<i class="wu-risk"><i style="width:${Math.max(2, c.activePct)}%;background:${constColor(c.activePct)}"></i></i>
		<small>${c.activeHours} de ${c.hours} horas · ${c.chatsPerHour} chats por hora · hueco de ${fmtGap(c.gapMin)} · ${c.perDay} mensajes al día${c.campPerDay ? ` · ${c.campPerDay} masivos` : ''}</small></div>`).join('') + '<p class="hint">Mide sus mensajes reales (chats con gente y calentamiento, sin contar masivos). Los números que platican parejo todo el día, sin huecos de horas, son los que más aguantan.</p>')}</div>`
}

// Pestaña «Protección»: riesgo de bloqueo, ola de bloqueos, bloqueados, lecciones, autopsias y frenos de masivos
const RISK_COLOR = { bajo: 'var(--accent)', medio: 'var(--warn)', alto: '#FF6B00', muy_alto: 'var(--danger)' }
function protectionPane(pr, nums) {
	if (!pr) return '<div class="group"><div class="item"><span class="grow muted">No se pudo cargar la protección</span></div></div>'
	const dt = t => new Date(t).toLocaleString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
	const wave = pr.wave ? `<div class="wu-caution" style="background:color-mix(in srgb, var(--danger) 12%, var(--card))">🌊 <b>Ola de bloqueos</b>: WhatsApp bloqueó o quitó a ${pr.wave.count} de tus números en 24 h (${pr.wave.names.map(esc).join(', ')}). ${pr.wave.brake ? `Los masivos van a la mitad hasta ${dt(pr.wave.until)}.` : 'El freno de masivos está apagado.'}<br><button class="chip" style="margin-top:6px" data-act="prot-wave-end">Quitar freno</button></div>` : ''
	const risks = nums.filter(n => n.risk).sort((a, b) => b.risk.score - a.risk.score)
	const riskRows = risks.map(n => fold('wr' + n.id, esc(n.name), `<span class="wu-risk"><i style="width:${Math.max(2, n.risk.score)}%;background:${RISK_COLOR[n.risk.level]}"></i></span>`,
		n.risk.reasons.map(r => logRow('•', esc(r), '')).join('') + (n.risk.good || []).map(g => logRow('✓', esc(g), '')).join('') + (n.risk.reasons.length ? '' : logRow('✓', 'Sin señales de riesgo', ''))
		+ logRow('📤', `Masivos sugeridos hoy: <b>${n.suggestedDaily ?? '—'}</b>${n.manualDaily ? ' (fijado a mano)' : n.brakes?.length ? ` · ${n.brakes.map(esc).join(' · ')}` : ''}`, ''),
		{ n: `${n.risk.score} · ${esc(n.risk.label)}`, cls: 'slim' })).join('')
	const blocked = (pr.blocked || []).map(b => `<div class="item" style="align-items:flex-start"><span class="grow">⛔ ${esc(b.name)}<small>Bloqueado desde ${dt(b.since)} · revisado ${b.checks} ${b.checks === 1 ? 'vez' : 'veces'}${b.checking ? ' · revisando ahora…' : b.next ? ` · siguiente revisión: ${dt(b.next)}` : ' · ya no se revisa solo'}</small></span><button class="chip" data-act="prot-recheck" data-val="${b.id}" ${b.checking ? 'disabled' : ''}>Revisar ahora</button></div>`).join('')
	const L = pr.lessons || { total: 0, lines: [], caps: [] }
	const caps = (L.caps || []).filter(c => c.cap != null)
	const set = pr.settings || {}
	const lessons = L.total ? `${L.lines.map(x => `<div class="item"><span class="grow" style="font-size:15px">• ${esc(x)}</span></div>`).join('') || '<div class="item"><span class="grow muted" style="font-size:14px">Aún no hay un patrón claro.</span></div>'}
		${caps.length ? `<div class="item sub-head"><span class="grow">Topes aprendidos · masivos al día por número<small>${set.learn ? 'Se aplican solos a los masivos con «subir poco a poco»' : 'Apagados: no se aplican'}</small></span></div>${caps.map(c => `<div class="item"><span class="grow">${esc(c.label)}</span><b>${c.cap}</b></div>`).join('')}` : ''}`
		: '<div class="item"><span class="grow muted" style="font-size:14px">Aún no hay bloqueos registrados. Cuando WhatsApp bloquee, quite o restrinja un número se guarda qué estaba pasando y aquí verás lo aprendido.</span></div>'
	const KIND = { blocked: ['⛔', 'Bloqueado'], removed: ['📵', 'WhatsApp lo quitó'], restricted: ['🚫', 'Restringido'] }
	const reports = (pr.reports || []).map(r => `<details class="wu-autopsy"><summary><span class="grow">${KIND[r.kind]?.[0] || '•'} ${esc(r.name || '#' + r.accountId)} · ${KIND[r.kind]?.[1] || esc(r.kind)}<small>${dt(r.at)}</small></span></summary>${r.facts.map(f => `<small>• ${esc(f)}</small>`).join('')}</details>`).join('')
	const sw = (key, on) => `<label class="switch"><input type="checkbox" switch data-act="prot-toggle" data-val="${key}" ${on ? 'checked' : ''}><i></i></label>`
	return `${wave}
		<div class="section">Riesgo de bloqueo</div>
		<div class="group">${riskRows || '<div class="item"><span class="grow muted">Sin números conectados</span></div>'}</div>
		<p class="hint">0–29 bajo · 30–54 medio · 55–74 alto · 75 o más muy alto. Cuenta antigüedad, madurez, masivos de 24 h y de la última hora, respuestas, rechazos, entregas, restricciones y bloqueos anteriores, la IP por la que sale y cómo son sus masivos (enlaces, mismo texto).</p>
		${blocked ? `<div class="section">Números bloqueados</div><div class="group">${blocked}</div><p class="hint">Ya no se reconectan en cada reinicio (cada intento toca a WhatsApp desde la IP de tus otros números). Se revisan solos con un solo intento a las 6 h, 18 h, 42 h y a los 3, 5, 7, 10 y 14 días; si vuelve te aviso y descansa 3 días de masivos. Si tenía proxy, ese proxy queda en cuarentena 14 días.</p>` : ''}
		<div class="section">Lo que aprendimos de tus bloqueos${L.total ? ` · ${L.total}` : ''}</div>
		<div class="group">${lessons}</div>
		${reports ? `<div class="section">Autopsias</div><div class="group">${reports}</div><p class="hint">Qué estaba pasando con cada número cuando WhatsApp lo bloqueó, lo quitó o lo restringió.</p>` : ''}
		<div class="section">Frenos automáticos de masivos</div>
		<div class="group">
			<div class="item"><span class="grow">Aplicar lo aprendido<small>Ningún número manda más masivos al día que el tope aprendido para su antigüedad</small></span>${sw('learn', set.learn)}</div>
			<div class="item"><span class="grow">Bajar a números con riesgo alto<small>Riesgo alto: 60% de sus masivos del día; muy alto: 35%</small></span>${sw('riskBrake', set.riskBrake)}</div>
			<div class="item"><span class="grow">Frenar en olas de bloqueo<small>Si WhatsApp bloquea o quita 2 o más números en 24 h, los masivos van a la mitad 24 h</small></span>${sw('waveBrake', set.waveBrake)}</div>
		</div>
		<p class="hint">Los frenos solo cambian los masivos con «subir poco a poco». Si fijaste a mano los envíos al día de un número, se respeta lo que pusiste.</p>`
}

async function loadWarmupSum() {
	const sum = $('#wu-sum')
	if (sum) {
		try {
			const st = await fetchLast('/warmup'); S.warmup = st
			const p = st.plan || {}
			sum.textContent = S.setVals.warmup = !st.enabled ? 'En pausa' : st.eligible < 2 ? 'Faltan números conectados' : `Funcionando · ${p.sentToday || 0} de ${p.totalPerDay || 0} mensajes hoy · ${p.activeConvos || 0} charla(s) en curso`
		} catch { if (!S.setVals.warmup) sum.textContent = 'No se pudo cargar' }
	}
}
async function loadWarmup() {
	const box = $('#warmup-box'); if (!box) return
	try { renderWarmupBox(await fetchLast('/warmup')) } catch { if (!S.warmup) box.innerHTML = '<div class="item"><span class="grow">No se pudo cargar</span></div>' }
}
function renderWarmupBox(st) {
	const box = $('#warmup-box'); if (!box) return
	S.warmup = st
	const parts = warmupParts(st)
	const p = st.plan || {}
	const sw = (act, on) => `<label class="switch"><input type="checkbox" switch data-act="${act}" ${on ? 'checked' : ''}><i></i></label>`
	const state = st.eligible < 2 ? `<span class="pill warn">${st.eligible} conectado(s) · faltan números</span>`
		: !st.enabled ? '<span class="pill">En pausa</span>'
			: '<span class="pill ok">Funcionando</span>'
	const until = t => new Date(t).toLocaleString('es-MX', { weekday: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
	const numState = n => n.flagged ? `⚠️ Pausado: ${esc(n.flagged.reason)}`
		: n.restrictedUntil ? `⛔ Restringido por WhatsApp hasta ${until(n.restrictedUntil)}: solo contesta · ${n.sentToday} de ${n.target} hoy`
		: n.recovering ? `🩹 Saliendo de restricción: habla a la mitad unos días · ${n.sentToday} de ${n.target} hoy`
		: n.slow ? `🐢 Sus mensajes tardan en llegar: habla a la mitad · ${n.sentToday} de ${n.target} hoy`
		: n.grace ? 'Recién vinculado: solo recibe sus primeras 24 h'
			: n.resting && n.target > 0 ? `En descanso de masivos: charla ligera · ${n.sentToday} de ${n.target} hoy`
				: n.target > 0 && n.sentToday >= n.target ? `✅ Ya cumplió su cupo de hoy (${n.target}). Sube la intensidad si quieres que hable más · habló con ${n.peersToday} número(s)`
				: n.target > 0 && n.busyReal ? `Atendiendo a un cliente: retoma en unos minutos · ${n.sentToday} de ${n.target} hoy`
				: n.target > 0 ? `${n.sentToday} de ${n.target} hoy${n.atCap && st.hot ? ' (tope por antigüedad)' : ''} · habló con ${n.peersToday} número(s) · recibió ${n.receivedToday} · ${n.ageDays} día(s)${n.campaignToday ? ` · ${n.campaignToday} masivos hoy` : ''}`
					: 'Hoy no envía (rechazos o mensajes sin entregar); solo recibe'
	const bar = (v, max, color = 'var(--accent)') => `<div style="height:4px;border-radius:2px;background:var(--fill);margin-top:6px;overflow:hidden"><div style="height:100%;width:${Math.min(100, max ? Math.round(v / max * 100) : 0)}%;background:${color}"></div></div>`
	const matColor = sc => sc >= 70 ? 'var(--accent)' : sc >= 40 ? 'var(--warn)' : 'var(--danger)'
	const nums = (st.numbers || []).map(n => {
		const m = n.maturity || { score: 0, label: '—', tips: [] }
		const alert = n.flagged ? 'Pausado' : n.restrictedUntil ? 'Restringido' : n.recovering ? 'Saliendo de restricción' : n.slow ? 'Tarda en llegar' : n.grace ? 'Recién vinculado' : n.resting ? 'Descansa de masivos' : ''
		const xp = n.express?.on ? `<b class="xp-t">Exprés ${xpPct(n.express)}%</b> · listo ${xpEta(n.express)}` : ''
		const head = `${alert ? `<span class="${n.flagged || n.restrictedUntil ? 'bad' : 'warn-t'}">${alert}</span> · ` : ''}${xp || `${n.target > 0 ? `${n.sentToday} de ${n.target} hoy` : 'hoy solo recibe'} · madurez ${m.score}`}${xp ? bar(n.express.pct, 1) : n.target > 0 ? bar(n.sentToday, n.target) : ''}`
		return fold('wn' + n.id, esc(n.name), head, `<div class="item wu-num"><span class="grow">${n.persona ? `<small>Se presenta como ${esc(n.persona.first)}</small>` : ''}
			<small>${numState(n)}</small>
			${n.phaseLabel ? `<small style="margin-top:6px"><span class="wu-ph sm" style="background:${PHASE_COLOR[n.phase] || '#999'}">${n.phase + 1}</span> Fase ${n.phase + 1} de 5 · <b>${esc(n.phaseLabel)}</b>${n.express?.on ? ' · ⚡ arranque exprés' : n.fast && n.phase >= 1 && n.phase <= 3 ? ' · 🚀 arranque rápido' : ''}${n.phaseNext ? ` · siguiente: ${esc(n.phaseNext)}` : ''}</small>${n.phase < 4 ? bar(n.phaseProgress || 0, 1, PHASE_COLOR[n.phase]) : ''}` : ''}
			${n.streak ? `<small style="margin-top:4px">🔥 Racha sana: ${n.streak} día(s)${n.streakBonus ? ` · habla ${n.streakBonus}% más` : ''}${n.contacts ? ` · 📇 ${n.contacts} contacto(s) guardado(s)` : ''}</small>` : n.contacts ? `<small style="margin-top:4px">📇 ${n.contacts} contacto(s) guardado(s)</small>` : ''}
			<small style="margin-top:6px">Madurez <b style="color:${matColor(m.score)}">${m.score}/100 · ${m.label}</b>${n.weekDelta ? ` <b style="color:${n.weekDelta > 0 ? 'var(--accent)' : 'var(--danger)'}">${n.weekDelta > 0 ? '▲ +' : '▼ '}${n.weekDelta} esta semana</b>` : ''}${m.score < 70 && m.readyIn && !n.express?.on ? ` · listo en ~${plural(m.readyIn, 'día', 'días')}` : ''}</small>
			${n.prepAt ? `<small style="margin-top:4px">📅 ${n.prepAt > Date.now() ? `Preparándose para masivo el ${new Date(n.prepAt).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' })}: sube su actividad poco a poco` : 'Recuperándose del masivo: charla extra 2 días'}</small>` : ''}
			${bar(m.score, 100, matColor(m.score))}
			${n.risk ? `<small style="margin-top:6px;cursor:pointer" data-act="wu-tab" data-val="proteccion">🛡️ Riesgo de bloqueo <b style="color:${RISK_COLOR[n.risk.level]}">${n.risk.score} · ${n.risk.label}</b>${n.risk.reasons[0] ? ` · ${esc(n.risk.reasons[0])}` : ''}${n.suggestedDaily != null ? ` · masivos hoy: ${n.suggestedDaily}` : ''}</small>` : ''}
			${m.tips?.length ? `<small style="margin-top:4px">💡 ${m.tips.map(esc).join(' · ')}</small>` : ''}
			${n.mentors?.length ? `<small style="margin-top:4px">🤝 Padrinos: ${n.mentors.map(id => esc(account(id)?.name || '#' + id) + (n.mentorsPaused?.includes(id) ? ' (en pausa)' : '')).join(', ')} ${n.phase <= 1 ? ` · en sus primeros días solo habla con ellos${n.mentorsPaused?.length === n.mentors.length ? ' · ninguno está sano: mientras, habla con otros números sanos' : ''}` : ' · platica más con ellos y también con todos'}</small>` : ''}
			${n.seasoned ? '<small style="margin-top:4px">📱 Número con historia: ya se usaba antes de vincularlo, se trata como maduro</small>' : ''}
			${n.autoMentors?.length ? `<small style="margin-top:4px">🤝 Padrinos automáticos: ${n.autoMentors.map(id => esc(account(id)?.name || '#' + id)).join(', ')} · platican más con él mientras es nuevo</small>` : ''}
			${n.godchildren?.length ? `<small style="margin-top:4px">🧑‍🏫 Padrino de: ${n.godchildren.map(id => esc(account(id)?.name || '#' + id)).join(', ')} · habla más con él y sigue con los demás</small>` : ''}
			<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px"><button class="chip" data-act="warmup-detail" data-val="${n.id}">📊 Ver ficha</button><button class="chip" data-act="warmup-mentors" data-val="${n.id}">🤝 ${n.mentors?.length ? 'Cambiar padrinos' : 'Elegir padrinos'}</button><button class="chip" data-act="warmup-prep" data-val="${n.id}">📅 ${n.prepAt ? 'Cambiar fecha de masivo' : 'Preparar para masivo'}</button></div>
			${n.flagged ? `<button class="btn" style="margin-top:8px" data-act="warmup-unflag" data-val="${n.id}">Reanudar ya</button>` : ''}
		</span></div>`, { icon: `<span class="wu-ph" style="background:${PHASE_COLOR[n.phase] || '#999'}" title="Fase ${n.phase + 1} de 5">${n.phase + 1}</span>`, right: n.inConvo ? `<span class="pill ok">${n.convos > 1 ? `${n.convos} charlas` : 'Charlando'}</span>` : n.asleep ? '<span class="pill">Duerme</span>' : '', cls: 'slim' })
	}).join('')
	const wk = p.week || []
	const wkMax = Math.max(1, ...wk)
	const days = ['D', 'L', 'M', 'M', 'J', 'V', 'S']
	const today = new Date().getDay()
	const chart = wk.length ? `<div class="item" style="display:block"><span class="muted" style="font-size:13px">Mensajes de los últimos 7 días</span>
		<div style="display:flex;align-items:flex-end;gap:6px;height:56px;margin-top:8px">${wk.map((v, i) => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:3px"><span class="muted" style="font-size:10px">${v || ''}</span><div style="width:100%;max-width:26px;height:${Math.max(2, Math.round(v / wkMax * 34))}px;border-radius:3px;background:${i === 6 ? 'var(--accent)' : 'color-mix(in srgb, var(--accent) 40%, transparent)'}"></div><span class="muted" style="font-size:10px">${days[(today - 6 + i + 7) % 7]}</span></div>`).join('')}</div></div>` : ''
	const manual = st.auto ? `<div class="item" style="display:block"><span class="grow">Intensidad</span>
		<div class="chips" style="padding:8px 0 0">${[['suave', 'Suave'], ['normal', 'Normal'], ['intenso', 'Intenso'], ['turbo', '⚡ Turbo'], ['maximo', '🔥 Máximo']].map(([k, t]) => `<button class="chip ${st.intensity === k ? 'on' : ''}" style="--c:#25D366" data-act="warmup-intensity" data-val="${k}">${t}</button>`).join('')}</div></div>` : `
		<div class="item"><span class="grow">Tope por número al día</span><input type="number" id="wu-perday" min="1" max="150" value="${st.perDay}" class="num"></div>
		${st.allDay ? '' : `<div class="item"><span class="grow">Horario</span><input type="number" id="wu-start" min="0" max="23" value="${st.startHour}" class="num"><span class="muted">a</span><input type="number" id="wu-end" min="1" max="24" value="${st.endHour}" class="num"></div>`}
		<div class="item"><span class="grow">Pausa entre charlas (min)</span><input type="number" id="wu-min" min="5" max="360" value="${st.minDelay}" class="num"><span class="muted">–</span><input type="number" id="wu-max" min="5" max="720" value="${st.maxDelay}" class="num"></div>
		<button class="btn" data-act="warmup-save">Guardar</button>`
	const act = { alta: 'Alta', media: 'Media', baja: 'Baja (noche)', fuera: 'Fuera de horario' }
	const boostLeft = st.boostUntil ? Math.max(1, Math.round((st.boostUntil - Date.now()) / 60000)) : 0
	const boostHtml = `<div class="item" style="display:block"><span class="grow">⚡ Sesión intensiva<small>${boostLeft
		? `Activa: quedan ${boostLeft >= 60 ? `${Math.floor(boostLeft / 60)} h ${boostLeft % 60} min` : `${boostLeft} min`}. 2.5 veces más charlas, respuestas más rápidas, temas encadenados y más grupo.`
		: 'Multiplica la actividad ×2.5 por unas horas: más charlas a la vez, respuestas más rápidas, charlas que cambian de tema y más grupo. Solo acelera a números sanos y respeta el tope diario por antigüedad.'}</small></span>
		<div class="chips" style="padding:8px 0 0">${boostLeft ? '<button class="chip" data-act="warmup-boost" data-val="0">Detener</button>' : [1, 3, 6].map(h => `<button class="chip" style="--c:#FF9500" data-act="warmup-boost" data-val="${h}">${h} h</button>`).join('')}</div></div>`
	const nameOf = id => (st.numbers || []).find(n => n.id === id)?.name || account(id)?.name || `#${id}`
	const RS = { completa: ['Completa', 'var(--accent)'], 'reacción': ['Cerró con reacción', 'var(--accent)'], 'en visto': ['Quedó en visto', 'var(--muted)'], ocupado: ['Pospuesta: ocupado', 'var(--warn)'], pausada: ['Pausada', 'var(--danger)'], error: ['Error al enviar', 'var(--danger)'], cortada: ['Se cortó', 'var(--muted)'] }
	const hist = st.history || []
	const talkers = h => (h.group ? '👥 ' : '') + h.members.map(nameOf).map(esc).join(' → ')
	const histHtml = hist.length ? fold('wu-talks', 'Últimas charlas', talkers(hist[0]), hist.map(h => { const [text, color] = RS[h.reason] || [h.reason, 'var(--muted)']; return `<div class="talk"${h.chat ? ` data-act="go" data-val="#/chat/${enc(h.chat)}"` : ''}><b>${talkers(h)}</b><time>${timeLabel(h.at)}</time><span>${h.followUp ? '↩︎ ' : ''}${esc(h.preview)} · ${h.n}</span><em style="--c:${color}">${esc(text)}</em></div>` }).join('')
		+ (st.pendingFollows ? `<p class="hint">${plural(st.pendingFollows, 'seguimiento programado', 'seguimientos programados')} para los próximos días</p>` : ''), { n: timeLabel(hist[0].at), cls: 'one' }) : ''
	const lib = st.library || { files: [] }
	const tk = enc(S.token)
	const libHtml = `
		<div class="item sub-head"><span class="grow">Fotos y notas de voz</span></div>
		<div class="item"><span class="grow muted" style="font-size:13px">Las usa en charlas («¿me mandas la foto?», audios, stickers y GIFs cuando se ríen), en estados y en las fotos de perfil.</span></div>
		${lib.files.length ? `<div class="item" style="display:flex;flex-wrap:wrap;gap:8px">${lib.files.map(f => f.kind === 'gif'
		? `<div style="position:relative;width:64px;height:64px"><video src="/api/warmup/media/${enc(f.name)}?token=${tk}" style="width:64px;height:64px;object-fit:cover;border-radius:8px" muted autoplay loop playsinline></video><span style="position:absolute;left:4px;bottom:3px;font-size:9px;font-weight:700;color:#fff;background:rgba(0,0,0,.5);border-radius:3px;padding:0 3px">GIF</span><button class="icon-btn" style="position:absolute;top:-6px;right:-6px;width:20px;height:20px;min-width:0;padding:0;font-size:11px;line-height:20px;background:var(--fill);border-radius:50%" data-act="warmup-media-del" data-val="${esc(f.name)}" aria-label="Borrar">✕</button></div>`
		: f.kind === 'image' || f.kind === 'sticker'
		? `<div style="position:relative;width:64px;height:64px"><img src="/api/warmup/media/${enc(f.name)}?token=${tk}" style="width:64px;height:64px;object-fit:${f.kind === 'sticker' ? 'contain' : 'cover'};border-radius:8px${f.kind === 'sticker' ? ';background:var(--fill)' : ''}" loading="lazy" alt=""><button class="icon-btn" style="position:absolute;top:-6px;right:-6px;width:20px;height:20px;min-width:0;padding:0;font-size:11px;line-height:20px;background:var(--fill);border-radius:50%" data-act="warmup-media-del" data-val="${esc(f.name)}" aria-label="Borrar">✕</button></div>`
		: `<div style="position:relative;height:64px;padding:0 12px;display:flex;align-items:center;border-radius:8px;background:var(--fill)">🎤 ${Math.max(1, Math.round(f.size * 8 / 32000))} s<button class="icon-btn" style="position:absolute;top:-6px;right:-6px;width:20px;height:20px;min-width:0;padding:0;font-size:11px;line-height:20px;background:var(--fill);border-radius:50%" data-act="warmup-media-del" data-val="${esc(f.name)}" aria-label="Borrar">✕</button></div>`).join('')}</div>` : '<div class="item"><span class="grow muted" style="font-size:13px">Aún no hay. Sube fotos casuales (comida, paisajes, mascotas) y audios cortos tipo «ya voy» o «ahorita te marco».</span></div>'}
		<label class="btn">➕ Subir foto, GIF o audio<input type="file" id="wu-media" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,audio/*" multiple hidden></label>
		<label class="btn">➕ Subir sticker<input type="file" id="wu-sticker" accept="image/webp,image/png,image/jpeg,image/gif" multiple hidden></label>`
	patch(box, `
		<div data-pane="resumen">
			${expressHtml(st)}
			${parts.banners}
			${parts.tiles}
			<div class="group">
				<div class="item"><span class="grow">Calentamiento</span>${state}${sw('warmup-toggle', st.enabled)}</div>
				${st.auto ? manual : ''}
				${st.enabled ? boostHtml : ''}
				${st.enabled && st.eligible >= 2 ? `
				<div class="item"><span class="grow">Hoy<small>${p.sentToday || 0} de ${p.totalPerDay || 0} mensajes · queda ${p.dayLeft ?? 0}% de la actividad del día</small>${bar(p.sentToday || 0, p.totalPerDay || 0)}</span></div>
				${st.coverage?.total ? `<div class="item"><span class="grow">Todos con todos hoy<small>${st.coverage.done} de ${st.coverage.total} parejas ya platicaron${st.coverage.done >= st.coverage.total ? ' ✅' : st.coverage.missing.length <= 8 ? ` · faltan: ${st.coverage.missing.map(([a, b]) => `${esc(nameOf(a))} ↔ ${esc(nameOf(b))}`).join(', ')}` : ` · faltan ${st.coverage.total - st.coverage.done} (van primero)`}</small>${bar(st.coverage.done, st.coverage.total)}</span></div>` : ''}
				<div class="item kv"><span class="grow">Actividad en este momento</span><span class="muted">${act[p.activity] || '—'}</span></div>
				<div class="item kv"><span class="grow">Próxima charla</span><span class="muted">${p.nextConvoIn == null ? '—' : p.nextConvoIn < 1 ? 'en un momento' : p.nextConvoIn >= 90 ? `en ~${Math.round(p.nextConvoIn / 60)} h` : `en ~${p.nextConvoIn} min`}${p.activeConvos ? ` · ${p.activeConvos} en curso` : ''}${p.typingNow ? ` · ${p.typingNow} escribiendo` : ''}</span></div>
				${chart}
				<button class="btn" data-act="warmup-now">Iniciar una charla ahora</button>` : ''}
			</div>
			${parts.hours}
			${histHtml || parts.events || parts.stories ? `<div class="group">${histHtml}${parts.events}${parts.stories}</div>` : ''}
		</div>
		<div data-pane="numeros">
			<div class="group">${nums || '<div class="item"><span class="grow muted">Aún no hay números conectados</span></div>'}</div>
			${constancyHtml(st.constancy)}
			${parts.network}
			${parts.phases}
		</div>
		<div data-pane="proteccion">
			${protectionPane(st.protection, st.numbers || [])}
			${parts.test}
		</div>
		<div data-pane="ajustes">
			<div class="group">
				<div class="item"><span class="grow">Automático<small>Decide solo cuánto y cuándo según cada número</small></span>${sw('warmup-auto', st.auto)}</div>
				<div class="item"><span class="grow">Las 24 horas<small>De noche casi no habla, como una persona</small></span>${sw('warmup-allday', st.allDay)}</div>
				<div class="item"><span class="grow">Arranque exprés<small>Un número nuevo platica con todos los demás a la vez y queda listo en cerca de una hora. WhatsApp también se fija en su antigüedad y eso no se puede apurar: empieza con 15 masivos al día y sube solo</small></span>${sw('warmup-express', st.express)}</div>
				${st.auto ? '' : manual}
				<div class="item"><span class="grow">Fotos, audios, stickers, GIFs, ubicación y contactos<small>Mensajes variados, no solo texto</small></span>${sw('warmup-media-t', st.media)}</div>
				<div class="item"><span class="grow">Cambios de perfil<small>Cada número cambia su info cada 10–22 días y su foto cada 35–65 días (usa fotos de la biblioteca; si no tiene foto, le pone una)</small></span>${sw('warmup-profiles', st.profiles)}</div>
				<div class="item"><span class="grow">Estados<small>Cada número publica un estado cada 1 o 2 días. Solo lo ven tus números vinculados, nunca tus contactos ni clientes</small></span>${sw('warmup-stories', st.stories)}</div>
				<div class="item"><span class="grow">Usar la madurez en los masivos<small>Los números listos con más de una semana pueden mandar 50% más masivos al día (los recién listos empiezan en 15 y suben diario); los activos, lo normal; los que están socializando, 70%; y los recién vinculados o en primeros pasos, la mitad</small></span>${sw('warmup-camplink', st.campaignLink)}</div>
				<div class="item"><span class="grow">Guardarse como contactos<small>Tus números se agregan entre sí a la agenda (con el nombre que les pusiste en la app) después de platicar. WhatsApp confía más en mensajes entre contactos.</small></span>${sw('warmup-contacts', st.contacts)}</div>
				<div class="item"><span class="grow">Grupos entre tus números<small>${st.groupsList?.length ? st.groupsList.map(g => `${({ familia: '🏡', trabajo: '💼', amigos: '🍻' })[g.kind] || '👥'} «${esc(g.subject)}» · ${g.members}`).join('<br>') : 'Se crean solos (amigos, familia y trabajo) cuando hay 3 o más números'}</small></span>${sw('warmup-groups', st.groups)}</div>
			</div>
			<div class="group">${libHtml}</div>
			<div class="group">
				<div class="item sub-head"><span class="grow">Guiones propios${st.customCount ? ` · ${st.customCount}` : ''}</span></div>
				<div class="item"><span class="grow muted" style="font-size:13px">Una línea por mensaje (se alternan los dos números); deja una línea en blanco entre charlas. Usa {opción1|opción2} para variar.</span></div>
				<div class="item"><textarea id="wu-scripts" rows="6" placeholder="¿Ya llegó el pedido?\nSí, hace rato {👍|}\nPerfecto, gracias\n\n¿Vas a ir al gym hoy?\n{Sí|No creo}, ¿y tú?"></textarea></div>
				<button class="btn" data-act="warmup-scripts-save">Guardar guiones</button>
			</div>
			<p class="hint">Tus números platican entre sí como personas: cada uno tiene nombre, cumpleaños y relaciones (familia, amigos, trabajo, conocidos) que deciden cuándo y de qué hablan. Hay historias de varios días («¿comemos el jueves?» → el jueves «ya llegué»), encuestas en el grupo, estados que se contestan, reenvíos, mensajes destacados y chats fijados. Cada número avanza por fases: recién vinculado → primeros pasos → socializando → activo → listo para masivos. Tus números se guardan como contactos entre sí y, si un número va bien varios días seguidos, habla un poco más cada día. Nunca escribe a contactos ni clientes: solo entre tus números vinculados.</p>
		</div>`)
	const ta = $('#wu-scripts')
	if (ta && S.warmupScripts != null) ta.value = S.warmupScripts
	else api('GET', '/warmup/scripts').then(r => { S.warmupScripts = r.text || ''; const t = $('#wu-scripts'); if (t && !t.value) t.value = S.warmupScripts }).catch(() => {})
	if (ta) ta.oninput = () => { S.warmupScripts = ta.value }
	const upload = (input, as) => { if (input) input.onchange = async () => {
		const files = [...input.files]
		let last = null
		for (const f of files) {
			const fd = new FormData()
			fd.append('file', f)
			if (as) fd.append('as', as)
			try { last = await api('POST', '/warmup/media', fd, true) } catch (err) { toast(err.message) }
		}
		if (last) { renderWarmupBox(last); toast(files.length > 1 ? `${files.length} archivos subidos` : 'Archivo subido') }
	} }
	upload($('#wu-media'))
	upload($('#wu-sticker'), 'sticker')
	clearTimeout(S.warmupTimer)
	// Se actualiza solo (sin pisar lo que estés escribiendo en los guiones)
	if (st.enabled) S.warmupTimer = setTimeout(() => { const t = $('#wu-scripts'); if ($('#warmup-box') && document.activeElement !== t) loadWarmup() }, 30000)
}
function warmupBody() {
	const v = id => { const el = $(id); return el && el.value !== '' ? Number(el.value) : undefined }
	const b = { perDay: v('#wu-perday'), startHour: v('#wu-start'), endHour: v('#wu-end'), minDelay: v('#wu-min'), maxDelay: v('#wu-max') }
	for (const k of Object.keys(b)) if (b[k] === undefined || Number.isNaN(b[k])) delete b[k]
	return b
}

function b64ToUint8(b64) {
	const pad = '='.repeat((4 - (b64.length % 4)) % 4)
	const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
	return Uint8Array.from(raw, c => c.charCodeAt(0))
}

async function enablePush() {
	if (AND) return AND.requestNotifications()
	if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
		return toast('Para recibir notificaciones en iPhone, añade la app a la pantalla de inicio y ábrela desde ahí.', 6000)
	}
	const perm = await Notification.requestPermission()
	if (perm !== 'granted') return toast('Notificaciones no permitidas. Actívalas en Ajustes del iPhone › Notificaciones › MultiWA.', 6000)
	try {
		const reg = await navigator.serviceWorker.ready
		const { key } = await api('GET', '/push/key')
		let sub = await reg.pushManager.getSubscription()
		if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(key) })
		await api('POST', '/push/subscribe', sub.toJSON())
		toast('Notificaciones activadas ✅')
		render()
	} catch (e) { toast('No se pudo activar: ' + e.message) }
}

// ---------- Tablero de promesas de pago ----------
async function openPromises() {
	const have = known('/promises')
	sheet('Promesas de pago', `<div id="pr-body">${have ? '' : WAIT}</div>`)
	S.prom = { rows: have || [], acc: null }
	if (have) renderPromises()
	try { S.prom.rows = await fetchLast('/promises') } catch (e) { const b = $('#pr-body'); if (b && !have) b.innerHTML = `<p class="hint">${esc(e.message)}</p>`; return }
	renderPromises()
}
function renderPromises() {
	const el = $('#pr-body'); if (!el || !S.prom) return
	const accIds = [...new Set(S.prom.rows.map(p => p.accountId))]
	const rows = S.prom.acc ? S.prom.rows.filter(p => p.accountId === S.prom.acc) : S.prom.rows
	const now = new Date()
	const d0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(), d1 = d0 + 864e5
	const money = n => n ? ' · $' + Number(n).toLocaleString('es-MX') : ''
	const day = t => new Date(t).toLocaleDateString('es', { weekday: 'short', day: 'numeric', month: 'short' })
	// Etiquetas del chat con su color (sin repetir la de «Promesa de pago»)
	const tags = p => (conv(p.key)?.labelIds || []).map(label).filter(l => l && !/^promesa de pago$/i.test(l.name)).map(l => `<span class="tag solid" style="--c:${esc(l.color)}">${esc(l.name)}</span>`).join('')
	const row = p => `<a class="item" href="#/chat/${enc(p.key)}"><span class="grow"><b>${esc(fmtPhone(p.phone))}</b>${p.name ? ` <span class="muted">${esc(p.name)}</span>` : ''}<small>${esc(day(p.at))}${money(p.amount)}${p.text ? ` · «${esc(p.text.slice(0, 70))}»` : ''}</small><span class="tags">${accountTag(p.accountId)}${tags(p)}</span></span>${IC.chevron}</a>`
	const pend = rows.filter(p => p.status === 'pending')
	const groups = [
		['Vencidas', pend.filter(p => p.at < d0), '#FF3B30'],
		['Hoy', pend.filter(p => p.at >= d0 && p.at < d1), '#FF9500'],
		['Próximas', pend.filter(p => p.at >= d1), '#0A84FF'],
		['Cumplidas en 14 días', rows.filter(p => p.status === 'kept').reverse(), '#25D366'],
		['Incumplidas en 14 días', rows.filter(p => p.status === 'broken').reverse(), '#8E8E93']
	]
	const total = pend.reduce((n, p) => n + (p.amount || 0), 0)
	const chips = accIds.length > 1 ? `<div class="chips" style="padding:10px 16px 0;background:none"><button class="chip ${S.prom.acc ? '' : 'on'}" data-act="prom-acc" data-val="">Todos</button>${accIds.map(id => { const a = account(id); return `<button class="chip ${S.prom.acc === id ? 'on' : ''}" style="--c:${esc(a?.color || '#8E8E93')}" data-act="prom-acc" data-val="${id}">${esc(a?.name || '?')}</button>` }).join('')}</div>` : ''
	el.innerHTML = chips + `<div class="stats-grid" style="padding-top:8px">
			<div class="stat"><b>${groups[1][1].length}</b><small>para hoy</small></div>
			<div class="stat"><b style="color:var(--danger)">${groups[0][1].length}</b><small>vencidas</small></div>
			<div class="stat"><b>${total ? '$' + total.toLocaleString('es-MX') : pend.length}</b><small>${total ? 'prometido pendiente' : 'pendientes'}</small></div>
		</div>` + (rows.length
		? `<div class="group">${groups.filter(g => g[1].length).map(([t, list, color], i) => fold('pr' + t.slice(0, 5), t, '', list.map(row).join(''), { icon: `<i class="lab-dot" style="--c:${color}"></i>`, n: list.length, open: !i || t === 'Hoy' })).join('')}</div>`
		: '<p class="hint">Todavía no hay promesas. Cuando un cliente escriba algo como «mañana le deposito», aparecerá aquí sola.</p>')
}

// ---------- Hojas modales ----------
function sheet(title, html, bind) {
	closeSheet(true)
	KB.hide()
	const bg = document.createElement('div')
	bg.className = 'sheet-bg'
	bg.id = 'sheet'
	bg.innerHTML = `<div class="sheet"><div class="grabber"></div><header class="sheet-bar"><span></span><h1>${esc(title)}</h1><button class="link" data-act="close-sheet">Listo</button></header><div class="sheet-body">${html}</div></div>`
	bg.addEventListener('click', e => { if (e.target === bg) closeSheet() })
	document.body.appendChild(bg)
	bindSheetDrag(bg)
	bind?.(bg)
}
// Al cerrarse, la hoja baja y el fondo se aclara (como en iPhone); si se abre otra en seguida, la anterior se quita ya
function closeSheet(instant) {
	if (instant) for (const el of document.querySelectorAll('.sheet-bg.closing')) el.remove()
	const bg = $('#sheet')
	if (!bg) return
	bg.removeAttribute('id')
	const end = () => { bg._closed?.(); bg.remove() }
	if (instant || reduceMotion()) return end()
	bg.classList.add('closing')
	bg._closing?.()
	setTimeout(end, bg.classList.contains('ctx') ? 230 : 340)
}
// Jalar la hoja hacia abajo para cerrarla (desde la barra de arriba, o desde el contenido si ya está hasta arriba)
function bindSheetDrag(bg) {
	const sh = bg.querySelector('.sheet')
	if (!sh) return
	let g = null
	sh.addEventListener('touchstart', e => {
		g = null
		if (e.touches.length !== 1 || sh.classList.contains('full') || matchMedia('(min-width: 700px)').matches) return
		const body = sh.querySelector('.sheet-body')
		const inBody = Boolean(body?.contains(e.target))
		if (inBody && (body.scrollTop > 0 || e.target.closest('input, textarea, select, [contenteditable], .chips, .loc-pick, .seg'))) return
		const t = e.touches[0]
		g = { x0: t.clientX, y0: t.clientY, on: false, inBody, body, y: t.clientY, t: e.timeStamp, v: 0 }
	}, { passive: true })
	sh.addEventListener('touchmove', e => {
		if (!g) return
		const t = e.touches[0], dx = t.clientX - g.x0, dy = t.clientY - g.y0
		if (!g.on) {
			if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) { g = null; return }
			if (dy < 0) { if (g.inBody) g = null; return }
			if (g.inBody && g.body.scrollTop > 0) { g = null; return }
			if (e.cancelable) e.preventDefault()
			if (dy < 6) return
			g.on = true
			g.y0 = t.clientY
			sh.style.animation = 'none'
		}
		if (e.cancelable) e.preventDefault()
		const y = Math.max(0, t.clientY - g.y0)
		sh.style.transform = `translate3d(0,${y}px,0)`
		bg.style.setProperty('--sheet-dim', String(Math.max(0, 1 - y / (sh.offsetHeight || 1))))
		const dt = e.timeStamp - g.t
		if (dt > 0) { g.v = 0.7 * ((t.clientY - g.y) / dt) + 0.3 * g.v; g.y = t.clientY; g.t = e.timeStamp }
	}, { passive: false })
	const end = () => {
		const s = g; g = null
		if (!s?.on) return
		const h = sh.offsetHeight || 1
		const tr = getComputedStyle(sh).transform
		const y = tr && tr !== 'none' ? Math.max(0, new DOMMatrixReadOnly(tr).m42) : 0
		const close = s.v > 0.5 || (y > h * 0.3 && s.v > -0.2)
		sh.style.transform = ''
		const to = close ? h : 0
		const ms = Math.round(Math.max(160, Math.min(360, Math.abs(to - y) / Math.max(Math.abs(s.v), 0.8) * 1.5)))
		const opt = { duration: ms, easing: 'cubic-bezier(0.2, 0.75, 0.3, 1)', fill: 'both' }
		if (close) bg.removeAttribute('id')
		const a = sh.animate([{ transform: `translate3d(0,${y}px,0)` }, { transform: `translate3d(0,${to}px,0)` }], opt)
		bg.classList.add('dim-anim')
		bg.style.setProperty('--sheet-dim', close ? '0' : '1')
		a.finished.then(() => {
			if (close) return bg.remove()
			a.cancel()
			bg.classList.remove('dim-anim')
			bg.style.removeProperty('--sheet-dim')
		}, () => {})
	}
	sh.addEventListener('touchend', end)
	sh.addEventListener('touchcancel', end)
}

// ---------- IA propia: pulir lo que escribes y qué contestar ----------
// Lo que se manda tal cual aunque esté encendido «Revisar antes de enviar»: «ok», «gracias», números, emojis
const SIN_PULIR = /^(?:(?:ok|oki|okey|va|sale|vale|s[ií]|no|hola|gracias|muchas gracias|listo|perfecto|claro|de acuerdo|enterad[oa]|ja(?:ja)+)[\s,.!👍🙏]*|[^\p{L}]*)$/iu
let iaTibia = 0
/** Al empezar a escribir se deja lista la IA del servidor, para que al tocar enviar ya no haya que esperarla */
function iaCalienta(text) {
	if (!S.ai.review || S.ai.motor === 'no' || text.trim().length < 12 || Date.now() - iaTibia < 120e3) return
	iaTibia = Date.now()
	api('POST', '/ai/warm').catch(() => {})
}

/** Con texto: tu mensaje pulido, solo corregido o como lo escribiste. Sin texto: tres respuestas para lo último que te dijeron */
function openAi(draft = '') {
	const key = S.active, ta = $('#text'), texto = draft.trim()
	if (!key || !ta) return
	const A = {
		sel: 0, trato: S.ai.trato === 'tu' ? 'tu' : S.ai.trato === 'usted' ? 'usted' : '', vez: 0, previas: [], carga: true, puede: true, turno: 0,
		cartas: texto ? [{ id: 'pulido', cap: 'Pulido', txt: null }, { id: 'corregido', cap: 'Solo corregido', txt: null }, { id: 'original', cap: 'Como lo escribiste', txt: texto }]
			: [0, 1, 2].map(i => ({ id: 'r' + i, cap: '', txt: null }))
	}
	sheet(texto ? 'Pulir mensaje' : 'Qué contestar', `<div id="ia-lista"></div>
		<div class="sf-go ia-go"><button type="button" class="btn-soft" id="ia-edit">Editar</button><button type="button" class="btn primary" id="ia-send">Enviar</button></div>`, el => {
		const caja = $('.sheet', el), lista = $('#ia-lista', el), t0 = Date.now()
		$('[data-act="close-sheet"]', el).textContent = 'Cancelar'
		caja.setAttribute('role', 'dialog')
		caja.setAttribute('aria-modal', 'true')
		caja.setAttribute('aria-label', texto ? 'Pulir mensaje' : 'Qué contestar')
		const viva = () => el.isConnected && S.active === key
		const elegida = () => A.cartas[A.sel]
		const pinta = () => {
			const alto = caja.offsetHeight, html = `${A.cita ? `<div class="ia-cita" data-key="cita"><div>${esc(A.cita)}</div>${A.resumen ? `<small>${esc(A.resumen)}</small>` : ''}</div>` : A.resumen ? `<p class="hint" data-key="res">${esc(A.resumen)}</p>` : ''}
				<div class="ia-cartas" role="radiogroup" data-key="cartas">${A.cartas.map((c, i) => `<button type="button" class="ia-carta${i === A.sel ? ' on' : ''}${c.txt == null ? ' cargando' : ''}" role="radio" aria-checked="${i === A.sel}" data-ia="${i}" data-key="${c.id}">
					<span class="ia-cap">${c.id === 'pulido' ? IC.sparkle : ''}${esc(c.cap || 'Buscando…')}</span><span class="ia-txt" data-key="t${c.vez || 0}${c.txt == null ? 'x' : 'y'}">${esc(c.txt ?? (c.antes || texto || 'Un momento, estoy leyendo lo que te escribió.'))}</span></button>`).join('')}</div>
				${A.aviso ? `<p class="hint ia-aviso" data-key="aviso">${esc(A.aviso)}</p>` : ''}
				<div class="ia-ajuste" data-key="ajuste"><div class="seg"><button type="button" class="seg-btn ${A.trato !== 'tu' ? 'on' : ''}" data-trato="usted">De usted</button><button type="button" class="seg-btn ${A.trato === 'tu' ? 'on' : ''}" data-trato="tu">De tú</button></div>
				${texto && A.puede ? `<button type="button" class="btn-soft" id="ia-otra"${A.carga ? ' disabled' : ''}>${IC.repeat}Otra versión</button>` : ''}</div>`
			patch(lista, html)
			$('#ia-send', el).disabled = $('#ia-edit', el).disabled = elegida()?.txt == null
			// La hoja crece o se encoge suave, sin brincar
			const d = caja.offsetHeight - alto
			if (alto && Math.abs(d) > 2 && Date.now() - t0 > 380 && !reduceMotion() && caja.animate && !isWide()) caja.animate([{ transform: `translate3d(0, ${d}px, 0)` }, { transform: 'none' }], { duration: 320, easing: NAV.ease })
		}
		const recibe = (r, final) => {
			A.trato = r.trato || A.trato
			const [p, c, o] = A.cartas, limpio = t => t.replace(/[\s.,¿?¡!]+/g, ' ').trim()
			c && (c.txt = r.corregido)
			if (r.pulido) { p.txt = r.pulido; p.vez = A.vez }
			else if (final) p.txt = undefined
			const quedan = A.cartas.filter((x, i, l) => x.txt !== undefined && (x.txt === null || !l.slice(0, i).some(y => y.txt === x.txt)))
			// Si la versión pulida dice lo mismo, con la corregida basta
			if (p.txt && c && limpio(p.txt) === limpio(c.txt)) { p.txt = c.txt; quedan.splice(0, quedan.length, p, ...(o.txt !== c.txt ? [o] : [])); p.cap = 'Corregido' }
			const id = A.cartas[A.sel]?.id
			A.cartas = quedan
			A.sel = Math.max(0, quedan.findIndex(x => x.id === id))
			A.puede = S.ai.motor !== 'no' && (Boolean(r.pulido) || !final)
			A.carga = !final
			if (final && quedan.length === 1) A.aviso = 'Tu mensaje ya está bien escrito.'
		}
		const pide = async () => {
			const turno = ++A.turno, sigue = () => viva() && turno === A.turno, base = { key, text: texto, ...(A.trato ? { trato: A.trato } : {}) }
			try {
				if (!texto) {
					const r = await api('POST', '/ai/suggest', base)
					if (!sigue()) return
					Object.assign(A, { cita: r.cita, resumen: r.resumen, trato: r.trato, carga: false, cartas: r.opciones.map((o, i) => ({ id: 'r' + i, cap: o.titulo, txt: o.texto })) })
					return pinta()
				}
				let r = await api('POST', '/ai/polish', { ...base, rapido: true })
				if (!sigue()) return
				recibe(r, r.listo)
				pinta()
				if (r.listo) return
				r = await api('POST', '/ai/polish', { ...base, trato: r.trato })
				if (!sigue()) return
				recibe(r, true)
				pinta()
			} catch (e) {
				if (!sigue()) return
				if (!texto) { closeSheet(); return toast(e.message) }
				recibe({ corregido: A.cartas.find(x => x.id === 'corregido')?.txt || texto }, true)
				A.aviso = 'No se pudo revisar: ' + e.message
				pinta()
			}
		}
		const otra = async () => {
			const p = A.cartas[0], antes = p.txt, turno = ++A.turno
			A.sel = 0; A.carga = true; A.vez++
			A.previas.push(antes)
			Object.assign(p, { txt: null, antes })
			pinta()
			let r = null
			try { r = await api('POST', '/ai/polish', { key, text: texto, trato: A.trato, otra: A.vez, previas: A.previas.slice(-6) }) } catch {}
			if (!viva() || turno !== A.turno) return
			A.carga = false
			p.txt = r?.pulido || antes
			p.vez = A.vez
			if (!r?.pulido) { A.previas.pop(); toast('No encontré otra forma de decirlo') }
			pinta()
		}
		const usa = manda => {
			const c = elegida(), txt = c?.txt
			if (!txt || !viva()) return
			closeSheet()
			if (manda) return sendText(txt, true)
			const antes = ta.value
			ta.value = txt
			ta.dispatchEvent(new Event('input'))
			ta.focus()
			ta.setSelectionRange(txt.length, txt.length)
			if (texto && txt !== antes) toast('Listo para editar', 4000, { text: 'Deshacer', run: () => { if (S.active !== key || !ta.isConnected) return; ta.value = antes; ta.dispatchEvent(new Event('input')) } })
		}
		$('#ia-send', el).onclick = () => usa(true)
		$('#ia-edit', el).onclick = () => usa(false)
		lista.onclick = e => {
			const c = e.target.closest('[data-ia]'), tr = e.target.closest('[data-trato]')
			if (c) { if (A.sel !== Number(c.dataset.ia)) { A.sel = Number(c.dataset.ia); tick(); pinta() } return }
			if (e.target.closest('#ia-otra')) return otra()
			if (!tr || tr.dataset.trato === A.trato) return
			A.trato = tr.dataset.trato
			Object.assign(A, { sel: 0, vez: 0, previas: [], carga: true, puede: true, aviso: '' })
			if (texto) {
				const viejo = id => A.cartas.find(x => x.id === id)
				A.cartas = [{ id: 'pulido', cap: 'Pulido', txt: null, antes: viejo('pulido')?.txt || texto }, { id: 'corregido', cap: 'Solo corregido', txt: viejo('corregido')?.txt || viejo('pulido')?.txt || texto }, { id: 'original', cap: 'Como lo escribiste', txt: texto }]
			}
			pinta()
			pide()
		}
		// En la computadora: flechas para elegir, Enter para enviar, Esc para cerrar
		caja.tabIndex = -1
		if (isWide()) caja.focus({ preventScroll: true })
		el.onkeydown = e => {
			if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); closeSheet(); return ta.focus() }
			if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); A.sel = (A.sel + (e.key === 'ArrowDown' ? 1 : A.cartas.length - 1)) % A.cartas.length; return pinta() }
			if (e.key === 'Enter' && !e.repeat && Date.now() - t0 > 400 && !e.target.closest('#ia-edit, #ia-otra, [data-trato], [data-act]')) { e.preventDefault(); usa(true) }
		}
		pinta()
		pide()
	})
}

/** Asistente → «Probar con un mensaje» */
async function iaPrueba() {
	const box = $('#ia-prueba'), sal = $('#ia-res')
	const text = box?.value.trim()
	if (!text || !sal) return
	const turno = sal._t = (sal._t || 0) + 1, sigue = () => sal.isConnected && sal._t === turno
	// Que el resultado quede a la vista, arriba de la barra de abajo
	const asoma = () => { const v = sal.closest('.view'), falta = sal.getBoundingClientRect().bottom + 16 - (isWide() ? innerHeight : $('#app > .tabs')?.getBoundingClientRect().top || innerHeight); if (v && falta > 0) v.scrollBy({ top: falta, behavior: reduceMotion() ? 'auto' : 'smooth' }) }
	if (!isWide()) box.blur()
	const ver = (cap, t, carga) => `<div class="ia-carta${carga ? ' cargando' : ''}" data-key="${cap}"><span class="ia-cap">${cap === 'Pulido' ? IC.sparkle : ''}${cap}</span><span class="ia-txt" data-key="${carga ? 'x' : 'y'}">${esc(t)}</span></div>`
	try {
		let r = await api('POST', '/ai/polish', { text, rapido: true })
		if (!sigue()) return
		patch(sal, ver('Pulido', r.pulido || r.corregido, !r.listo) + ver('Solo corregido', r.corregido))
		if (r.listo && !r.pulido) patch(sal, ver('Solo corregido', r.corregido))
		asoma()
		if (r.listo) return
		r = await api('POST', '/ai/polish', { text, trato: r.trato })
		if (!sigue()) return
		patch(sal, (r.pulido ? ver('Pulido', r.pulido) : '') + ver('Solo corregido', r.corregido))
		asoma()
	} catch (e) { if (sigue()) toast(e.message) }
}

// Pregunta con el diseño de iPhone; contesta true o false. El verbo de la pregunta es el botón («¿Borrar…?» → Borrar)
function ask(msg, opt = {}) {
	const m = /^(⚡\s*)?(¿[^?]*\?)\s*([\s\S]*)$/.exec(msg)
	const title = opt.title ?? (m ? m[2] : ''), text = (m ? m[3] : msg).replace(/\s*¿(Continuar|Iniciar)\?\s*$/, '')
	const verb = /^¿(Enviar|Volver a enviar|Eliminar|Borrar|Quitar|Cerrar|Cancelar|Salir|Cambiar|Dejar|Iniciar)/.exec(title)?.[1] || (/^Se borrar/.test(msg) ? 'Borrar' : '')
	const danger = opt.danger ?? /^(Eliminar|Borrar|Quitar|Cerrar|Cancelar|Salir|Dejar)$/.test(verb)
	const ok = opt.ok || ({ Cancelar: 'Sí, cancelar', Dejar: 'Dejar de compartir', Cerrar: 'Cerrar sesión' })[verb] || verb || 'Continuar'
	return new Promise(done => {
		const bg = document.createElement('div')
		bg.className = 'ask-bg'
		bg.innerHTML = `<div class="ask" role="alertdialog" aria-modal="true">${title ? `<b>${esc(title)}</b>` : ''}${text ? `<p>${esc(text)}</p>` : ''}<div class="ask-btns"><button data-no>${verb === 'Cancelar' ? 'Volver' : 'Cancelar'}</button><button data-yes class="${danger ? 'danger' : 'main'}">${esc(ok)}</button></div></div>`
		const end = v => {
			if (bg._done) return
			bg._done = true
			document.removeEventListener('keydown', key, true)
			bg.classList.add('closing')
			setTimeout(() => bg.remove(), reduceMotion() ? 0 : 200)
			done(v)
		}
		const key = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false) } else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); end(true) } }
		bg.addEventListener('click', e => { e.stopPropagation(); if (e.target.closest('[data-yes]')) end(true); else if (e.target.closest('[data-no]')) end(false) })
		document.addEventListener('keydown', key, true)
		document.body.appendChild(bg)
		if (canHover()) bg.querySelector('[data-yes]').focus()
	})
}

// Menú de acciones que sube desde abajo (como el de iOS)
function actionSheet(title, actions) {
	closeSheet(true)
	KB.hide()
	const bg = document.createElement('div')
	bg.className = 'sheet-bg action'
	bg.id = 'sheet'
	bg.innerHTML = `<div class="actions">
		<div class="as-group">${title ? `<div class="as-title">${esc(title)}</div>` : ''}${actions.map(a => a.href ? `<a class="as-btn" href="${esc(a.href)}" download data-act="close-sheet"><span>${esc(a.text)}</span>${a.icon || ''}</a>` : `<button class="as-btn ${a.danger ? 'danger' : ''}" data-act="${a.act}"${a.val != null ? ` data-val="${esc(a.val)}"` : ''}><span>${esc(a.text)}</span>${a.icon || ''}</button>`).join('')}</div>
		<div class="as-group"><button class="as-btn cancel" data-act="close-sheet">Cancelar</button></div>
	</div>`
	bg.addEventListener('click', e => { if (e.target === bg) closeSheet() })
	document.body.appendChild(bg)
}

function toTop(v) {
	if (!v) return
	if (v.scrollTop > innerHeight * 3) v.scrollTop = innerHeight * 3
	v.scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' })
}

// Campos que se guardan solos al cambiarlos (detalle de un número)
document.addEventListener('change', async e => {
	const act = e.target.dataset?.save, id = Number(e.target.dataset?.val)
	if (!act || !account(id)) return
	if (act === 'ac-look') return saveAccLook(id)
	const daily = act === 'daily-manual'
	const n = Math.max(0, Math.min(daily ? 200 : 50, Number(e.target.value) || 0))
	e.target.value = n
	try {
		Object.assign(account(id), await api('PATCH', `/accounts/${id}`, daily ? { dailyManual: n } : { restAllow: n }))
		toast(daily ? (n ? `Podrá mandar ${n} al día en los envíos (con pausas)` : 'Volvió al tope automático') : n ? `Podrá enviar ${n} al día mientras descansa` : 'No enviará mientras descansa')
		if (route().name === 'account') renderAccount(id)
	} catch (err) { toast(err.message) }
})

// ---------- Eventos ----------
document.addEventListener('click', async e => {
	// En modo selección, tocar un chat lo marca en vez de abrirlo
	const picked = S.sel && e.target.closest('#convs a.row')
	if (picked) {
		e.preventDefault()
		const k = picked.dataset.key
		if (S.sel.has(k)) S.sel.delete(k); else S.sel.add(k)
		return renderInboxList()
	}
	const hit = e.target.closest('#msg-results a[data-m]')
	if (hit) { S.jump = { key: hit.dataset.key, id: hit.dataset.m, q: S.filter.q.trim() }; if (S.active === S.jump.key) { e.preventDefault(); const j = S.jump; S.jump = null; jumpTo(j.id, j.q) } }
	const opened = !isWide() && e.target.closest('#convs a.row, #msg-results a.row')
	if (opened && !e.defaultPrevented) { clearTapped(); opened.parentElement.classList.add('tapped') }
	const tab = e.target.closest('.tabs a.active')
	if (tab && !e.metaKey && !e.ctrlKey && ((location.hash || '#/') === tab.getAttribute('href') || (tab.getAttribute('href') === '#/' && $('#pane')))) {
		e.preventDefault()
		return toTop($('#view'))
	}
	const el = e.target.closest('[data-act]')
	if (!el) {
		if (!isWide() && e.target.closest('.screen > .bar') && !e.target.closest('a, button, input, label')) toTop($('#view'))
		return
	}
	const act = el.dataset.act
	const val = el.dataset.val
	if (el.classList.contains('as-btn')) closeSheet()
	switch (act) {
		case 'msg-resend': {
			const m = S.menuMsg; if (!m?.text) return
			try {
				const sent = await api('POST', '/send', { accountId: m.accountId, jid: m.jid, text: m.text })
				insertMsg(sent); renderMessages(true); toast('Reenviado')
			} catch (err) { toast(err.message) }
			return
		}
		case 'msg-resend-same': {
			const m = S.menuMsg; if (!m) return
			try { insertMsg(await api('POST', `/messages/${m.accountId}/${enc(m.id)}/resend`)); renderMessages(false); toast('Enviado otra vez') } catch (err) { toast(err.message, 6000) }
			return
		}
		case 'msg-copy': {
			const m = S.menuMsg; if (!m?.text) return
			try { await navigator.clipboard.writeText(m.text); toast('Copiado') } catch { toast('No se pudo copiar') }
			return
		}
		case 'msg-edit': return S.menuMsg && openEditMsg(S.menuMsg)
		case 'msg-delete': {
			const m = S.menuMsg; if (!m) return
			if (!await ask('¿Eliminar este mensaje para todos? El cliente verá «Se eliminó este mensaje».')) return
			try { insertMsg(await api('POST', `/messages/${m.accountId}/${enc(m.id)}/delete`)); renderMessages(false); toast('Mensaje eliminado') } catch (err) { toast(err.message, 6000) }
			return
		}
		case 'fold': return toggleFold(el, val)
		case 'camp-menu': return campMenu(Number(val))
		case 'camp-repeat': return repeatCampaign(Number(val), el.dataset.who)
		case 'camp-repeat-go': { const [id, who] = val.split(':'); return repeatCampaign(Number(id), who) }
		case 'stats-all': S.statsAll = true; return drawStats()
		case 'chart-day': S.chartDay = val; return drawStats()
		case 'ac-reserve': {
			try {
				Object.assign(account(Number(val)), await api('PATCH', `/accounts/${val}`, { reserve: el.checked }))
				toast(el.checked ? 'Ahora es número de reserva' : 'Ya no es de reserva')
				if (route().name === 'account') renderAccount(Number(val))
			} catch (err) { el.checked = !el.checked; toast(err.message) }
			return
		}
		case 'pf-menu': return S.profiles[Number(val)]?.picture ? actionSheet('Foto de perfil', [
			{ act: 'pf-photo', text: 'Elegir otra foto', icon: IC.camera },
			{ act: 'pf-photo-del', val, text: 'Quitar foto', icon: IC.trash, danger: true }
		]) : $('#pf-file')?.click()
		case 'pf-photo': return $('#pf-file')?.click()
		case 'pf-save': {
			const id = Number(val)
			const btn = el; btn.disabled = true
			try { renderProfile(id, await api('PUT', `/accounts/${id}/profile`, { name: $('#pf-name').value, status: $('#pf-status').value })); toast('Perfil actualizado ✅') }
			catch (err) { toast(err.message, 6000) } finally { btn.disabled = false }
			return
		}
		case 'pf-photo-del': {
			const id = Number(val)
			if (!await ask('¿Quitar la foto de perfil de este número?')) return
			try { renderProfile(id, await api('DELETE', `/accounts/${id}/profile/photo`)); toast('Foto quitada') } catch (err) { toast(err.message, 6000) }
			return
		}
		case 'contact-info': return openContactInfo()
		case 'client-excel': return uploadClientExcel(val || 'merge')
		case 'client-excel-clear': {
			if (!await ask('¿Borrar todos los datos de clientes cargados desde Excel?')) return
			try { await api('DELETE', '/client-data'); toast('Datos de clientes borrados'); loadClientDataStatus() } catch (err) { toast(err.message) }
			return
		}
		case 'warmup-mentors': return openMentors(Number(val))
		case 'warmup-detail': return openWarmupDetail(Number(val))
		case 'wu-tab': return setWarmupTab(val)
		case 'sh-connect': case 'sh-rekey': {
			if (act === 'sh-rekey' && !await ask('¿Cambiar la llave? El código que ya pegaste en tu hoja deja de funcionar hasta que pegues el nuevo.')) return
			try { await api('POST', '/sheet/key'); await loadSheet(); toast(act === 'sh-rekey' ? 'Llave nueva: vuelve a pegar el código en Apps Script' : 'Ahora sigue los pasos') } catch (err) { toast(err.message) }
			return
		}
		case 'sh-copy': {
			const code = $('#sh-code'); if (!code) return
			try { await navigator.clipboard.writeText(code.textContent); toast('Código copiado') } catch {
				const r = document.createRange(); r.selectNodeContents(code); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r)
				toast('Ya está seleccionado: cópialo')
			}
			return
		}
		case 'sh-save': {
			const sends = [1, 0].map(d => ({ days: d, time: $('#sh-t' + d).value, on: $('#sh-on' + d).checked, text: $('#sh-tpl' + d).value }))
			try { S.sheet.cfg = await api('PUT', '/sheet/config', { sends }); toast('Guardado: los pendientes ya tienen los nuevos horarios y mensajes'); loadSheet() } catch (err) { toast(err.message) }
			return
		}
		case 'sh-default-tpl': {
			for (const d of [1, 0]) { const t = $('#sh-tpl' + d); if (t && S.sheet?.defaults) { t.value = S.sheet.defaults[d]; t.dispatchEvent(new Event('input')) } }
			return
		}
		case 'sh-row': return sheetRowMenu(val)
		case 'td-day': { TD.day = val || null; renderToday(); const c = TD.cache[tdKey()]; if (!c || Date.now() - c.at > 15000) loadToday(); return }
		case 'td-sel': { TD.sel = val; return renderToday() }
		case 'td-pay': return tdPayMenu(val)
		case 'td-open': return go('#/chat/' + enc(val))
		case 'td-duda': return dudaMenu(val)
		case 'sh-ok': {
			try {
				const r = await api('POST', `/sheet/promises/${enc(val)}/ok`)
				toast(r.sale ? 'Listo: su recordatorio sale en un momento 📤' : 'Listo: ya se le puede mandar')
				if ($('#ci-prom')) refreshCiPromises()
				if (route().name === 'sheet') loadSheet()
				loadTodaySoon()
			} catch (err) { toast(err.message) }
			return
		}
		case 'sh-open': return go('#/chat/' + enc(val))
		case 'sh-pick': return sheetPickAccount(val)
		case 'sh-acc': {
			const i = val.indexOf('@@')
			closeSheet()
			try { await api('POST', `/sheet/promises/${enc(val.slice(i + 2))}/account`, { accountId: Number(val.slice(0, i)) }); toast('Listo: se le manda desde ese número'); loadSheet() } catch (err) { toast(err.message) }
			return
		}
		case 'sp-paid': {
			// Abre «¿Cuánto pagó?» debajo de esa promesa
			const box = el.closest('.sp-cell')?.querySelector('.sp-pay'); if (!box) return
			for (const b of document.querySelectorAll('#ci-prom .sp-pay')) if (b !== box) b.hidden = true
			box.hidden = false
			const inp = box.querySelector('.sp-amt'); inp.focus(); inp.select()
			return
		}
		case 'sp-paid-ask': {
			const p = S.sheet?.promises.find(x => x.key === val) || tdData()?.pays.find(x => x.key === val); if (!p) return
			sheet('¿Cuánto pagó?', `<p class="hint" style="margin-top:4px">${esc(titleName(p.name) || '+52 ' + p.phone)}${p.amount ? ` prometió <b>${pesos(p.amount)}</b>` : ''} para el ${esc(shortDay(p.date))}. Si pagó otra cantidad, cámbiala: se anota en la columna PAGADO de tu hoja.</p>
				<div class="group">${paidEditor(p, false)}</div>`, bg => { const inp = bg.querySelector('.sp-amt'); setTimeout(() => { inp.focus(); inp.select() }, 350) })
			return
		}
		case 'sp-paid-save': return savePaid(el.closest('.sp-pay'), val)
		case 'sp-set': {
			const i = val.indexOf('@@'), status = val.slice(0, i)
			try {
				const r = await api('POST', `/sheet/promises/${enc(val.slice(i + 2))}/status`, { status })
				const what = { paid: 'Marcada como pagada', broken: 'Marcada como no pagada', pending: 'Quedó pendiente' }[status]
				toast(r.version >= 2 ? `${what}${r.promise.pendingEdit ? ': se anota en tu hoja en menos de un minuto' : ''}` : `${what} en la app. Para que se anote solo en tu hoja, actualiza su código (Ajustes › Hoja de pagos)`, 6000)
				refreshCiPromises()
				if (route().name === 'sheet') loadSheet()
				loadTodaySoon()
			} catch (err) { toast(err.message) }
			return
		}
		case 'sh-skip': case 'sh-unskip': {
			try { await api('POST', `/sheet/promises/${enc(val)}/skip`, { skip: act === 'sh-skip' }); toast(act === 'sh-skip' ? 'Ya no se le manda' : 'Se le vuelve a programar'); loadSheet(); loadTodaySoon() } catch (err) { toast(err.message) }
			return
		}
		case 'wu-open-prot': { e.preventDefault(); S.wuTab = 'proteccion'; try { localStorage.setItem('wuTab', 'proteccion') } catch {} location.hash = '#/warmup'; return }
		case 'prot-wave-end': {
			if (!await ask('¿Quitar el freno de masivos por la ola de bloqueos? Los masivos vuelven a su ritmo.')) return
			try { await api('POST', '/protection/wave/end'); toast('Freno quitado'); loadWarmup() } catch (err) { toast(err.message) }
			return
		}
		case 'prot-recheck': {
			try { await api('POST', `/accounts/${val}/recheck`); toast('Revisando… (un solo intento)'); setTimeout(() => { if ($('#warmup-box')) loadWarmup() }, 15000) } catch (err) { toast(err.message) }
			return
		}
		case 'warmup-test': {
			try { renderWarmupBox(await api('POST', '/warmup/test')); toast('🧪 Probando entrega…') } catch (err) { toast(err.message) }
			return
		}
		case 'ac-proxy': return openProxy(Number(val))
		case 'px-mode': S.pxMode = val; return S.proxies && renderProxies(S.proxies)
		case 'px-save': {
			const mode = S.pxMode || S.proxies?.mode || 'off'
			const body = { mode }
			if (mode === 'list') body.list = $('#px-list')?.value || ''
			if (mode === 'gateway') body.gateway = $('#px-gw')?.value || ''
			const fb = $('#px-fallback'); if (fb) body.fallback = fb.checked
			try {
				const st = await api('PUT', '/proxies', body)
				S.pxMode = null; S.pxDraftList = null; S.pxDraftGw = null
				renderProxies(st)
				toast(mode === 'off' ? 'Proxies automáticos apagados' : 'Guardado: probando y asignando proxies…')
			} catch (err) { toast(err.message) }
			return
		}
		case 'px-check': {
			try { renderProxies(await api('POST', '/proxies/check')); toast('Probando proxies…') } catch (err) { toast(err.message) }
			return
		}
		case 'warmup-boost': {
			const h = Number(val)
			try {
				renderWarmupBox(await api('POST', '/warmup', { boostUntil: h ? Date.now() + h * 3600000 : 0 }))
				toast(h ? `⚡ Sesión intensiva de ${h} h activada` : 'Sesión intensiva detenida')
			} catch (err) { toast(err.message) }
			return
		}
		case 'warmup-prep': return openPrep(Number(val))
		case 'ci-copy': { try { await navigator.clipboard.writeText('+' + val); toast('Número copiado') } catch { toast('+' + val) } return }
		case 'ci-mute': {
			try { const c = await api('PUT', `/conversations/${enc(S.active)}/mute`, { muted: el.checked }); if (c) upsertConv(c); toast(el.checked ? 'Notificaciones silenciadas 🔕' : 'Notificaciones activadas 🔔') } catch (err) { toast(err.message); el.checked = !el.checked }
			return
		}
		case 'ci-optout': {
			try { await api('PUT', `/conversations/${enc(S.active)}/optout`, { optedOut: el.checked }); const it = INFO.get(S.active); if (it) it.info.optedOut = el.checked; toast(el.checked ? 'Con BAJA: ya no recibirá envíos masivos' : 'Sin BAJA: volverá a recibir envíos masivos') } catch (err) { toast(err.message); el.checked = !el.checked }
			return
		}
		case 'ci-media': {
			const [id, type] = val.split('|')
			const url = mediaURL({ accountId: accOf(S.active), id, type })
			if (type === 'image' || type === 'video') {
				const all = [...document.querySelectorAll('[data-act="ci-media"]')].map(b => b.dataset.val.split('|')).filter(x => x[1] === 'image' || x[1] === 'video')
				return showViewer(all.map(([i, t]) => { const m = { accountId: accOf(S.active), id: i, type: t }; return { src: mediaURL(m), small: mediaURL(m, true), video: t === 'video', m } }), Math.max(0, all.findIndex(x => x[0] === id)), el.querySelector('img') || el)
			}
			return window.open(url, '_blank')
		}
		case 'promises': return openPromises()
		case 'prom-acc': S.prom.acc = Number(val) || null; return renderPromises()
		case 'storage-save': {
			const mo = Number($('#st-months').value) || 0
			if (mo > 0 && mo !== (S.chatMonths || 0) && !await ask(`Se borrarán para siempre los chats (con sus mensajes) que lleven más de ${mo} mes(es) sin actividad. ¿Continuar?`)) return
			S.chatMonths = mo
			try { renderStorage(await api('PUT', '/settings/storage', { days: Number($('#st-days').value), chatMonths: Number($('#st-months').value) || 0 })); toast('Guardado') } catch (err) { toast(err.message) }
			return
		}
		case 'chat-menu': {
			const c = conv(S.active)
			return actionSheet(c ? convName(c) : '', [
				{ act: 'contact-info', text: 'Info. del contacto', icon: IC.user },
				{ act: 'find', text: 'Buscar en el chat', icon: IC.search },
				{ act: 'note', text: c?.note ? 'Editar nota' : 'Agregar nota', icon: IC.note },
				{ act: 'reminder', text: 'Recordatorio', icon: IC.clock },
				{ act: 'labels', text: 'Etiquetas', icon: IC.tag },
				{ act: 'archive-conv', text: c?.archived ? 'Desarchivar chat' : 'Archivar chat', icon: c?.archived ? IC.unarchive : IC.archive },
				{ act: 'delete-conv', text: 'Eliminar chat', icon: IC.trash, danger: true }
			])
		}
		case 'go': return go(val)
		case 'nav-back': edgeTouchAt = 0; return navBack(val)
		case 'inbox-menu': return actionSheet(S.wsOk ? 'Conectado al servidor' : 'Sin conexión con el servidor', [
			{ act: 'new-chat', text: 'Nuevo chat', icon: IC.compose },
			{ act: 'sel-toggle', text: S.sel ? 'Cancelar selección' : 'Seleccionar chats', icon: IC.check || '' },
			{ act: 'f-archived', text: S.filter.archived ? 'Salir de Archivados' : 'Archivados', icon: IC.archive },
			{ act: 'go', val: '#/settings', text: 'Ajustes', icon: IC.gear }
		])
		case 'back': edgeTouchAt = 0; return chatBack()
		case 'f-all': { const wasArch = S.filter.archived; S.filter.account = null; S.filter.label = null; S.filter.unread = false; S.filter.waiting = false; S.filter.reminders = false; S.filter.archived = false; return wasArch ? loadConvList() : renderInbox(false) }
		case 'ac-clear': {
			const id = Number(route().arg)
			if (!await ask('Se borrarán para siempre los chats, mensajes y archivos de este número. La cuenta se conserva para volver a vincularla. ¿Continuar?')) return
			try { await api('DELETE', `/accounts/${id}/chats`); boxDropAccount(id); toast('Chats borrados') } catch (err) { toast(err.message) }
			return
		}
		case 'sel-toggle': S.sel = S.sel ? null : new Set(); return renderInbox(false)
		case 'sel-all': { const all = filteredConvs().map(c => c.key); S.sel = new Set(S.sel.size === all.length ? [] : all); return renderInboxList() }
		case 'sel-do': return selDo(val)
		case 'sel-label': closeSheet(); return selDo('label', Number(val))
		case 'f-archived': S.filter.archived = !S.filter.archived; S.filter.unread = false; S.filter.waiting = false; S.filter.reminders = false; return loadConvList()
		case 'archive-conv': {
			const c = conv(S.active); if (!c) return
			go('#/')
			return rowAct(c, 'archive')
		}
		case 'delete-conv': {
			const c = conv(S.active); if (!c) return
			if (!await ask('¿Eliminar esta conversación y sus mensajes? No se puede deshacer.')) return
			return dropConv(c)
		}
		case 'f-waiting': S.filter.waiting = !S.filter.waiting; if (S.filter.waiting) S.filter.reminders = false; return renderInbox(false)
		case 'f-reminders': S.filter.reminders = !S.filter.reminders; if (S.filter.reminders) { S.filter.waiting = false; TD.day = null; TD.sel = 'pending' } return renderInbox(false)
		case 'f-unread': S.filter.unread = !S.filter.unread; return renderInbox(false)
		case 'f-account': S.filter.account = S.filter.account === Number(val) ? null : Number(val); return renderInbox(false)
		case 'f-label': S.filter.label = S.filter.label === Number(val) ? null : Number(val); return renderInbox(false)
		case 'new-chat': return openNewChat(val)
		case 'close-sheet': return closeSheet()
		case 'labels': return openLabelsSheet()
		case 'note': return openNote()
		case 'reminder': return openReminder()
		case 'banners-toggle': store.set('bannersMin', !store.get('bannersMin', false)); return renderChatHeader()
		case 'from-min': return toggleFrom(true)
		case 'rem-del': {
			closeSheet()
			try {
				const updated = await api('DELETE', `/reminders/${val}`)
				if (updated?.key) upsertConv(updated)
				if (S.active) renderChatHeader()
				renderSoon()
			} catch (err) { toast(err.message) }
			return
		}
		case 'qr-pick': {
			const r = S.replies.find(x => x.id === Number(val))
			const ta = $('#text')
			if (r && ta) {
				ta.value = fillReply(r.text)
				ta.dispatchEvent(new Event('input'))
				ta.focus()
			}
			return
		}
		case 'reply-edit': return openQuickReply(Number(val) || null)
		case 'del-reply': {
			if (!await ask('¿Borrar esta respuesta rápida?')) return
			await api('DELETE', `/quick-replies/${val}`).catch(err => toast(err.message))
			S.replies = S.replies.filter(r => r.id !== Number(val))
			closeSheet()
			return renderSettings()
		}
		case 'attach': return actionSheet('', [
			{ act: 'attach-file', text: 'Foto, video o documento', icon: IC.clip },
			{ act: 'loc-open', text: 'Ubicación', icon: IC.pin }
		])
		case 'attach-file': return $('#file')?.click()
		case 'camera': return $('#cam')?.click()
		case 'loc-open': return openLocation()
		case 'loc-min': { S.locMin = Number(val); document.querySelectorAll('[data-act=loc-min]').forEach(b => b.classList.toggle('on', Number(b.dataset.val) === S.locMin)); return }
		case 'live-stop': return stopLive(val)
		case 'live-list': return actionSheet('Compartiendo tu ubicación en tiempo real', liveActive().map(l => ({ act: 'live-stop', val: l.token, text: `Detener · ${convName(conv(l.key)) || 'chat'} · ${liveLeft(l.expiresAt)}`, danger: true })))
		case 'send':
			if ($('#text').value.trim()) return sendText()
			return $('#send-btn')?.dataset.mode === 'acc' ? toggleFrom() : startRecording()
		case 'sg-use': return openAi()
		case 'ai-assist': return openAi($('#text')?.value || '')
		case 'ai-try': return iaPrueba()
		case 'ai-review-toggle': {
			try { S.ai = await api('PUT', '/settings/ai', { review: el.checked }); toast(S.ai.review ? 'Revisión antes de enviar activada' : 'Revisión antes de enviar desactivada') } catch (e) { toast(e.message); el.checked = !el.checked }
			return
		}
		case 'rec-send': return stopRecording(true)
		case 'rec-cancel': return stopRecording(false)
		case 'to-end': return scrollToEnd()
		case 'jump': return jumpTo(val)
		case 'reply-x': return clearReply()
		case 'msg-reply': return S.menuMsg && setReply(S.menuMsg)
		case 'msg-share': return S.menuMsg && shareMedia(S.menuMsg)
		case 'react-menu': { const n = el.closest('.msg'), m = msgById(n?.dataset.mid); return m && openMsgMenu(m, n, canHover() ? { x: e.clientX, y: e.clientY } : null) }
		case 'react': closeSheet(); return S.menuMsg && react(S.menuMsg, val)
		case 'react-more': {
			closeSheet(true)
			return sheet('Reaccionar', `<div class="emoji-grid">${MORE_EMOJI.map(x => `<button data-act="react" data-val="${x}">${x}</button>`).join('')}</div>`)
		}
		case 'find': return openFind()
		case 'row': { const c = conv(S.menuConv); return c && rowAct(c, val) }
		case 'find-up': return findStep(1)
		case 'find-down': return findStep(-1)
		case 'find-x': return closeFind()
		case 'voice': return playVoice(val)
		case 'voice-rate': {
			VOICE.rate = VOICE.rate === 1 ? 1.5 : VOICE.rate === 1.5 ? 2 : 1
			store.set('voiceRate', VOICE.rate)
			if (VOICE.el) VOICE.el.playbackRate = VOICE.el.defaultPlaybackRate = VOICE.rate
			for (const b of document.querySelectorAll('.v-rate')) b.textContent = VOICE.rate + '×'
			return
		}
		case 'view-media': return openViewer(val, el)
		case 'older': {
			renderMessages.keepOffset = true
			await loadMessages(S.active, true).catch(err => toast(err.message))
			return renderMessages(false)
		}
		case 'view-img': return openImageViewer(el.src, el)
		case 'media-retry': {
			const it = $('#msgs')?._items?.find(x => x.node === el.closest('.msg'))
			if (it) { it.html = null; renderMessages(false) }
			return
		}
		case 'add-account': return openAddAccount()
		case 'tpl-chat': e.preventDefault(); return openTemplateChat()
		case 'new-campaign': return openNewCampaign()
		case 'new-safe': return openNewSafeCampaign()
		case 'new-cloud': return openNewCloudCampaign()
		case 'camp': {
			const [id, action] = val.split(':')
			if (action === 'cancel' && !await ask('¿Cancelar este envío? Los pendientes ya no se mandarán.')) return
			const was = campOf(Number(id)), put = c => { S.campaigns = S.campaigns.map(x => x.id === c.id ? c : x); renderCampaignList() }
			if (was) put({ ...was, status: { pause: 'paused', resume: 'running', cancel: 'cancelled' }[action] || was.status })
			try { put(await api('POST', `/campaigns/${id}/${action}`)) } catch (err) { if (was) put(was); toast(err.message) }
			return
		}
		case 'camp-failed': return showFailed(Number(val))
		case 'camp-all': S.campAll = true; return renderCampaignList()
		case 'camp-nums': S.campNums = true; return renderCampaignList()
		case 'camp-del': {
			if (!await ask('¿Eliminar este envío y su lista? No se puede deshacer.')) return
			try { await api('DELETE', `/campaigns/${val}`); S.campaigns = S.campaigns.filter(x => x.id !== Number(val)); if (route().name === 'envio') go('#/campaigns'); else renderCampaignList() } catch (err) { toast(err.message) }
			return
		}
		case 'sound-toggle': store.set('sound', el.checked); if (el.checked) beep(); return
		case 'camp-retry': {
			if (!await ask('¿Volver a enviar a los que fallaron? (No se reintentan los números sin WhatsApp)')) return
			try {
				const { retried, campaign } = await api('POST', `/campaigns/${val}/retry`)
				S.campaigns = S.campaigns.map(x => x.id === campaign.id ? campaign : x)
				renderCampaignList()
				toast(retried ? `Reintentando ${retried} mensaje(s)` : 'No hay fallidos que se puedan reintentar')
			} catch (err) { toast(err.message) }
			return
		}
		case 'camp-optouts': {
			const c = S.campaigns.find(x => x.id === Number(val)); if (!c) return
			const nb = c.counts.optout
			if (!await ask(`¿Enviar también ${nb === 1 ? 'al contacto que tiene' : `a los ${nb} que tienen`} BAJA? Sale${nb === 1 ? '' : 'n'} con las mismas pausas y horario del envío.`)) return
			try {
				const { added, campaign } = await api('POST', `/campaigns/${val}/optouts`)
				S.campaigns = S.campaigns.map(x => x.id === campaign.id ? campaign : x)
				renderCampaignList()
				toast(added ? `${added} con BAJA ${added === 1 ? 'agregado' : 'agregados'} al envío${campaign.status === 'paused' ? ' (está en pausa)' : ''}` : 'Este envío ya no tiene contactos con BAJA')
			} catch (err) { toast(err.message) }
			return
		}
		case 'camp-add-acc': {
			const c = S.campaigns.find(x => x.id === Number(val)); if (!c) return
			const free = byState(S.accounts.filter(a => a.kind !== 'cloud' && !c.accountIds.includes(a.id)))
			return sheet('Agregar números al envío', `<div class="group" style="margin-top:12px">${free.map(a => `<label class="item"><input type="checkbox" class="ca-acc" value="${a.id}" ${a.status === 'connected' ? 'checked' : ''}>${accAvatar(a, 'sm')}<span class="grow">${esc(a.name)}<small>${a.phone ? esc(fmtPhone(a.phone)) : ''}</small></span><small style="display:inline;color:${statusColor(a)}">${statusText(a)}</small></label>`).join('')}</div>
				<p class="hint">Empiezan a mandar en este envío con sus propios topes, pausas y horario. Un número recién vinculado arranca con pocos al día (puedes subirlo en Cuentas › número › Envíos al día a mano).</p>
				<div class="pad"><button class="btn primary" data-act="camp-add-acc-go" data-val="${c.id}">Agregar</button></div>`)
		}
		case 'camp-add-acc-go': {
			const add = [...document.querySelectorAll('.ca-acc:checked')].map(i => Number(i.value))
			if (!add.length) return toast('Marca al menos un número')
			try {
				const upd = await api('POST', `/campaigns/${val}/accounts`, { add })
				S.campaigns = S.campaigns.map(x => x.id === upd.id ? upd : x)
				closeSheet(); renderCampaignList()
				toast(`${add.length} número(s) agregado(s) al envío`)
			} catch (err) { toast(err.message) }
			return
		}
		case 'camp-extra': return actionSheet('Más mensajes hoy, por número. Sigue con pausas, tope por hora, horario y sin usar números restringidos o en descanso.', [5, 10, 20].map(n => ({ act: 'camp-extra-go', val: `${val}:${n}`, text: `+${n} por número solo hoy` })))
		case 'camp-extra-go': {
			const [id, add] = val.split(':').map(Number)
			try {
				let upd = await api('POST', `/campaigns/${id}/extra`, { add })
				if (upd.status === 'paused') upd = await api('POST', `/campaigns/${id}/resume`)
				S.campaigns = S.campaigns.map(x => x.id === upd.id ? upd : x)
				renderCampaignList()
				toast(`Hoy cada número puede mandar ${upd.extraToday} más, con las mismas pausas`)
			} catch (err) { toast(err.message) }
			return
		}
		case 'camp-force': {
			const c = S.campaigns.find(x => x.id === Number(val)); if (!c) return
			if (!c.forced && !await ask('⚡ Enviar ya: este envío ignorará los topes diarios y por hora de tus números, su horario y los días de descanso para terminar los recordatorios. Solo respeta el horario legal de cobranza: de 7:00 a 22:00 en la hora de cada cliente. Sube el riesgo de restricción. ¿Continuar?')) return
			try {
				let upd = await api('POST', `/campaigns/${c.id}/force`, { forced: !c.forced })
				if (!c.forced && upd.status === 'paused') upd = await api('POST', `/campaigns/${c.id}/resume`)
				S.campaigns = S.campaigns.map(x => x.id === upd.id ? upd : x)
				renderCampaignList()
				toast(upd.forced ? '⚡ Enviando sin límites (con pausas entre mensajes)' : 'Volvió a los límites normales')
			} catch (err) { toast(err.message) }
			return
		}
		case 'rest': {
			const id = Number(route().arg)
			const days = Number(val)
			if (days && !await ask(`Este número no se usará en envíos masivos durante ${days} días. ¿Continuar?`)) return
			try {
				Object.assign(account(id), await api('POST', `/accounts/${id}/rest`, { days }))
				render()
			} catch (err) { toast(err.message) }
			return
		}
		case 'rest-day': {
			const d = Number(val)
			const was = S.restDays, paint = () => document.querySelectorAll('[data-act=rest-day]').forEach(b => b.classList.toggle('on', S.restDays.includes(Number(b.dataset.val))))
			S.restDays = was.includes(d) ? was.filter(x => x !== d) : [...was, d]
			paint()
			try { S.restDays = await api('PUT', '/settings/rest-days', { days: S.restDays }) } catch (err) { S.restDays = was; toast(err.message) }
			paint()
			return
		}
		case 'stats-days': {
			S.statsDays = Number(val)
			document.querySelectorAll('[data-act=stats-days]').forEach(b => b.classList.toggle('on', Number(b.dataset.val) === S.statsDays))
			return loadStats()
		}
		case 'payment-excel': return openPaymentExcel()
		case 'cl-save': case 'tpl-refresh': case 'tpl-create':
			e.preventDefault()
			return accountAction(act)
		case 'ac-save': case 'ac-connect': case 'ac-restore': case 'ac-logout': case 'ac-delete': case 'ac-pair':
			return accountAction(act)
		case 'warmup-toggle': {
			try { renderWarmupBox(await api('POST', '/warmup', { ...warmupBody(), enabled: !(S.warmup?.enabled) })) }
			catch (err) { toast(err.message) }
			return
		}
		case 'smart-toggle': {
			try { const r = await api('PUT', '/settings/smart', { enabled: el.checked }); toast(r.enabled ? 'Asistente activado' : 'Asistente desactivado') }
			catch (err) { toast(err.message) }
			return
		}
		case 'warmup-allday': {
			try { renderWarmupBox(await api('POST', '/warmup', { ...warmupBody(), enabled: S.warmup?.enabled, allDay: !(S.warmup?.allDay) })) }
			catch (err) { toast(err.message) }
			return
		}
		case 'warmup-auto': {
			try { renderWarmupBox(await api('POST', '/warmup', { ...warmupBody(), enabled: S.warmup?.enabled, auto: !(S.warmup?.auto) })) }
			catch (err) { toast(err.message) }
			return
		}
		case 'warmup-intensity': {
			try { renderWarmupBox(await api('POST', '/warmup', { enabled: S.warmup?.enabled, intensity: val })) }
			catch (err) { toast(err.message) }
			return
		}
		case 'warmup-media-t': case 'warmup-stories': case 'warmup-groups': case 'warmup-profiles': case 'warmup-contacts': case 'warmup-camplink': case 'warmup-express': {
			const key = { 'warmup-media-t': 'media', 'warmup-stories': 'stories', 'warmup-groups': 'groups', 'warmup-profiles': 'profiles', 'warmup-contacts': 'contacts', 'warmup-camplink': 'campaignLink', 'warmup-express': 'express' }[act]
			try { renderWarmupBox(await api('POST', '/warmup', { enabled: S.warmup?.enabled, [key]: !(S.warmup?.[key]) })) }
			catch (err) { toast(err.message) }
			return
		}
		case 'prot-toggle': {
			try { await api('PUT', '/protection', { [val]: el.checked }); toast(el.checked ? 'Activado' : 'Desactivado'); loadWarmup() }
			catch (err) { toast(err.message) }
			return
		}
		case 'warmup-xp': {
			const [id, on] = val.split(':').map(Number)
			try {
				const d = await api('POST', `/warmup/number/${id}/express`, { on: Boolean(on) })
				learn(`/warmup/number/${id}`, d)
				const body = $('#sheet .sheet-body'); if (body) drawWarmupDetail(id, d, body)
				toast(on ? 'Empezó su arranque exprés ⚡' : 'Arranque exprés detenido')
				loadWarmup()
			} catch (err) { toast(err.message) }
			return
		}
		case 'warmup-unflag': {
			try { renderWarmupBox(await api('POST', `/warmup/unflag/${val}`)); toast('Reanudado') }
			catch (err) { toast(err.message) }
			return
		}
		case 'warmup-media-del': {
			try { renderWarmupBox(await api('DELETE', `/warmup/media/${enc(val)}`)) }
			catch (err) { toast(err.message) }
			return
		}
		case 'warmup-scripts-save': {
			const text = $('#wu-scripts')?.value || ''
			try { const r = await api('PUT', '/warmup/scripts', { text }); S.warmupScripts = r.text; toast(`${r.count} guion(es) guardado(s)`); loadWarmup() }
			catch (err) { toast(err.message) }
			return
		}
		case 'warmup-now': {
			try { renderWarmupBox(await api('POST', '/warmup/now')); toast('Empezando una charla…') }
			catch (err) { toast(err.message) }
			return
		}
		case 'warmup-save': {
			try { renderWarmupBox(await api('POST', '/warmup', { ...warmupBody(), enabled: S.warmup?.enabled })); toast('Guardado') }
			catch (err) { toast(err.message) }
			return
		}
		case 'push': return enablePush()
		case 'android-battery': return AND?.openBattery()
		case 'android-lan':
			AND?.setLan(el.checked)
			toast(el.checked ? 'Activando el modo PC… el servidor se reinicia unos segundos' : 'Modo PC desactivado')
			setTimeout(() => { if (route().name === 'settings') renderSettings() }, 2500)
			return
		case 'android-net':
			AND?.setNet(el.checked)
			toast(el.checked ? 'Creando el enlace de internet… puede tardar hasta 1 min' : 'Enlace de internet desactivado')
			if (el.checked) pollNetLink()
			else setTimeout(() => { if (route().name === 'settings') renderSettings() }, 600)
			return
		case 'android-net-refresh':
			pollNetLink()
			if (route().name === 'settings') renderSettings()
			return
		case 'android-net-copy': {
			const u = el.dataset.val || ''
			try { await navigator.clipboard.writeText(u) ; toast('Enlace copiado') }
			catch { toast(u) }
			return
		}
		case 'label-edit': return openLabel(Number(val) || null)
		case 'del-label': {
			const id = Number(val)
			if (!await ask('¿Borrar esta etiqueta? Se quita de todos los chats que la tienen.')) return
			await api('DELETE', `/labels/${id}`).catch(err => toast(err.message))
			S.labels = S.labels.filter(l => l.id !== id)
			S.convs.forEach(c => { c.labelIds = c.labelIds.filter(x => x !== id) })
			if (S.filter.label === id) S.filter.label = null
			closeSheet()
			return renderSettings()
		}
		case 'change-pw': return openPassword()
		case 'dev-all': return loadDevices(true)
		case 'logout': return await ask('¿Salir de MultiWA en este dispositivo?') && logout(true)
		case 'dev-close': {
			if (!await ask('¿Cerrar la sesión de ese dispositivo?')) return
			try { await api('DELETE', '/devices/' + val); toast('Sesión cerrada') } catch (err) { toast(err.message) }
			return loadDevices()
		}
		case 'dev-close-others': {
			if (!await ask('¿Cerrar la sesión en todos los demás dispositivos? Tendrán que poner la contraseña otra vez.')) return
			try { await api('POST', '/devices/logout-others'); toast('Listo: solo este dispositivo sigue dentro') } catch (err) { toast(err.message) }
			return loadDevices()
		}
	}
})

document.addEventListener('keydown', e => {
	// «¿Cuánto pagó?»: Enter guarda
	if (e.key === 'Enter' && e.target.classList?.contains('sp-amt')) {
		e.preventDefault()
		const box = e.target.closest('.sp-pay')
		return savePaid(box, box?.querySelector('.sp-save')?.dataset.val)
	}
	// En computadora: Enter envía y Shift+Enter hace salto de línea
	if (e.target.id === 'text' && e.key === 'Enter' && !e.shiftKey && !/iPhone|iPad|Android/.test(navigator.userAgent)) {
		e.preventDefault()
		return sendText()
	}
	if (canHover()) shortcut(e)
})
// Atajos en computadora: Esc cierra lo que esté encima, Ctrl+F busca en el chat, Ctrl+K busca un chat, Alt+↑/↓ cambia de chat
// y si empiezas a escribir sin tocar nada, se escribe en la barra
function shortcut(e) {
	if (e.defaultPrevented || document.querySelector('.ask-bg, .fp, .mv')) return
	const cmd = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), t = e.target, open = $('#sheet')
	if (k === 'escape') {
		if (document.getElementById('sel-pop')) return closeSelectPop()
		if (t.type === 'search' && t.value) return
		if (open) return closeSheet()
		if (S.find) return closeFind()
		if (S.sel) { S.sel = null; return renderInbox(false) }
		return clearReply()
	}
	if (open) return
	if (cmd && !e.altKey && !e.shiftKey && (k === 'f' || k === 'k')) {
		const inChat = k === 'f' && S.active && $('.chat-bar')
		if (inChat && t.id === 'find-q') return
		if (inChat) { e.preventDefault(); openFind(); return $('#find-q').select() }
		const q = $('#q')
		if (q) { e.preventDefault(); q.focus(); q.select() }
		return
	}
	if (e.altKey && !cmd && (k === 'arrowup' || k === 'arrowdown') && isWide() && $('#convs')) {
		const list = filteredConvs(), at = list.findIndex(c => c.key === S.active), next = list[at < 0 ? 0 : at + (k === 'arrowdown' ? 1 : -1)]
		if (!next) return
		e.preventDefault()
		go('#/chat/' + enc(next.key))
		const row = $('#convs')._rows?.get(next.key)?.node
		row?.scrollIntoView({ block: 'nearest' })
		return
	}
	if (!cmd && !e.altKey && e.key.length === 1 && e.key !== ' ' && !S.sel && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.isContentEditable) $('#text')?.focus()
}

// En computadora: pegar una captura (Ctrl+V) o arrastrar archivos al chat abierto
function offerFiles(files) {
	if (!files.length || !S.active || $('#sheet')) return false
	previewFiles(files)
	return true
}
// Vista previa antes de mandar (como WhatsApp): una o varias fotos, videos o documentos, con su texto
async function previewFiles(files) {
	const key = S.active, list = [...files].slice(0, 20)
	if (!list.length || !key) return
	document.querySelector('.fp')?.remove()
	const c = conv(key), el = document.createElement('div')
	el.className = 'fp'
	el.innerHTML = `<header><button class="icon-btn" data-x aria-label="Cancelar">${IC.x}</button><span class="fp-n"></span><button class="icon-btn" data-del aria-label="Quitar este">${IC.trash}</button></header>
		<div class="fp-main"></div><div class="fp-strip"></div>
		<footer><textarea rows="1" placeholder="Agrega un comentario"></textarea><button class="round" data-send aria-label="Enviar">${IC.sendFill}</button></footer><p class="fp-to">Para ${esc(c?.isGroup ? convName(c) : personName(c, key))}</p>`
	const items = list.map(f => ({ f, url: URL.createObjectURL(f), kind: f.type.startsWith('image/') ? 'image' : f.type.startsWith('video/') ? 'video' : 'doc' }))
	let at = 0
	const main = $('.fp-main', el), strip = $('.fp-strip', el), ta = $('textarea', el)
	const thumb = it => it.kind === 'image' ? `<img src="${it.url}" alt="">` : it.kind === 'video' ? `<video src="${it.url}#t=0.1" muted playsinline preload="metadata"></video>` : IC.doc
	const big = it => it.kind === 'image' ? `<img src="${it.url}" alt="">` : it.kind === 'video' ? `<video src="${it.url}" controls playsinline></video>` : `<div class="fp-doc">${IC.doc}<b>${esc(it.f.name || 'Documento')}</b><small>${it.f.size > 1048576 ? (it.f.size / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(it.f.size / 1024)) + ' KB'}</small></div>`
	const draw = () => {
		main.innerHTML = big(items[at])
		strip.innerHTML = items.length > 1 ? items.map((it, i) => `<button class="${i === at ? 'on' : ''}" data-i="${i}">${thumb(it)}</button>`).join('') : ''
		$('.fp-n', el).textContent = items.length > 1 ? `${at + 1} de ${items.length}` : ''
		$('[data-del]', el).style.visibility = items.length > 1 ? '' : 'hidden'
	}
	const close = () => { document.removeEventListener('keydown', onKey, true); el.classList.add('closing'); setTimeout(() => { el.remove(); for (const it of items) URL.revokeObjectURL(it.url) }, 220) }
	const send = () => {
		if (el._sent) return
		el._sent = true
		const text = ta.value.trim(), box = $('#text')
		if (box && S.active === key) { box.value = ''; box.dispatchEvent(new Event('input')) }
		close()
		;(async () => { for (const [i, it] of items.entries()) await sendFile(it.f, { key, caption: i ? '' : text }) })()
	}
	const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close() } else if (e.key === 'Enter' && !e.shiftKey && canHover()) { e.preventDefault(); e.stopPropagation(); send() } }
	el.addEventListener('click', e => {
		e.stopPropagation()
		const i = e.target.closest('[data-i]')
		if (i) { at = Number(i.dataset.i); return draw() }
		if (e.target.closest('[data-x]')) return close()
		if (e.target.closest('[data-del]')) { URL.revokeObjectURL(items[at].url); items.splice(at, 1); at = Math.min(at, items.length - 1); return draw() }
		if (e.target.closest('[data-send]')) return send()
	})
	ta.value = $('#text')?.value.trim() || ''
	ta.oninput = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 110) + 'px' }
	document.addEventListener('keydown', onKey, true)
	document.body.appendChild(el)
	draw()
	if (canHover()) ta.focus()
}
document.addEventListener('paste', e => {
	const files = [...(e.clipboardData?.files || [])]
	if (files.length && route().name === 'chat' && offerFiles(files)) e.preventDefault()
})
document.addEventListener('dragover', e => { if (route().name === 'chat' && e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); $('#msgs')?.classList.add('dropping') } })
document.addEventListener('dragleave', e => { if (!e.relatedTarget) $('#msgs')?.classList.remove('dropping') })
document.addEventListener('drop', e => {
	$('#msgs')?.classList.remove('dropping')
	if (route().name !== 'chat' || !e.dataTransfer?.files?.length) return
	e.preventDefault()
	offerFiles(e.dataTransfer.files)
})

// Toques: se recuerda si empezó en la orilla (gesto de «atrás» del sistema) y, al tocar un chat,
// sus mensajes se empiezan a pedir desde ya para que al abrirlo ya estén
document.addEventListener('touchstart', e => {
	const x = e.touches[0]?.clientX ?? 99
	edgeTouchAt = x < 25 || x > innerWidth - 25 ? Date.now() : 0
}, { capture: true, passive: true })
// (con el dedo se espera un instante: si empiezas a deslizar la lista ya no se pide nada)
let prefetchTimer = null, prefetchAt = null
document.addEventListener('pointerdown', e => {
	clearTimeout(prefetchTimer)
	const row = e.target.closest?.('a.row[data-key]')
	if (!row || S.sel || S.msgs[row.dataset.key]) return
	const key = row.dataset.key
	boxLoad(key)
	prefetchAt = { x: e.clientX, y: e.clientY }
	prefetchTimer = setTimeout(() => loadMessages(key).catch(() => {}), e.pointerType === 'mouse' ? 0 : 90)
}, { capture: true, passive: true })
document.addEventListener('pointermove', e => {
	if (prefetchAt && Math.hypot(e.clientX - prefetchAt.x, e.clientY - prefetchAt.y) > 10) { clearTimeout(prefetchTimer); prefetchAt = null }
}, { capture: true, passive: true })
document.addEventListener('pointercancel', () => { clearTimeout(prefetchTimer); prefetchAt = null }, { capture: true, passive: true })
// Título grande: al bajar la lista se esconde y queda chico en la barra, que se vuelve de vidrio
document.addEventListener('scroll', e => {
	const v = e.target
	if (!v?.classList?.contains('view')) return
	if (v.id === 'view') { growRows(); warmChats() }
	const bar = v.parentElement.firstElementChild
	if (!bar.classList.contains('large')) return
	const title = v.firstElementChild, y = v.scrollTop
	const on = y > (title._h ||= title.offsetHeight || 40) * 0.75
	if (bar.classList.contains('scrolled') !== on) bar.classList.toggle('scrolled', on)
	// Al jalar la lista hacia abajo el título crece un poco, como en iPhone
	if (y < 0 || title._big) { title._big = y < 0; title.style.transform = y < 0 ? `scale(${Math.min(1.12, 1 - y / 900)})` : '' }
}, { capture: true, passive: true })

function onRoute() {
	if (!S.token || routeKey() === lastRoute) return
	if ($('#sheet')) closeSheet()
	// Recuerda en qué parte de la lista de chats estabas para volver ahí al regresar
	if (lastRoute.startsWith('inbox:') && $('#view')) S.inboxScroll = $('#view').scrollTop
	render()
	if ((S.live || []).length) renderLiveUI()
}
window.addEventListener('hashchange', onRoute)

let hiddenAt = 0
document.addEventListener('visibilitychange', () => {
	if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return }
	FMTS.clear()
	if (!S.token) return
	// Hay versión nueva y la app llevaba un rato fuera: se abre ya actualizada
	if (updateReady && Date.now() - hiddenAt > 5000 && canReload()) return location.reload()
	checkUpdate()
	// iOS duerme la conexión en segundo plano aunque diga que sigue abierta: si la app estuvo fuera más de unos
	// segundos se reconecta y se pone al día de inmediato; si fue un momento, solo se confirma que siga viva
	if (!S.ws || S.ws.readyState !== 1 || Date.now() - hiddenAt > 8000) reconnectWS()
	else checkWS(3000)
	if (S.active) markRead(S.active)
})
// Volvió el internet o la página regresó de la caché del navegador
window.addEventListener('online', () => { if (S.token) reconnectWS() })
window.addEventListener('pageshow', e => { if (e.persisted && S.token) reconnectWS() })

navigator.serviceWorker?.addEventListener('message', e => {
	if (e.data?.type === 'update') return onUpdateReady()
	if (e.data?.type === 'open' && e.data.url) location.href = e.data.url
	else if (e.data?.type === 'open' && e.data.jid) go('#/chat/' + enc(e.data.jid))
})

// ---------- Ubicación ----------
// Mini mapa con mosaicos de OpenStreetMap (sin librerías): 3×3 mosaicos centrados en el punto y un pin
function mapTiles(lat, lng, w, h, z = 16) {
	const n = 2 ** z
	const fx = (lng + 180) / 360 * n
	const r = lat * Math.PI / 180
	const fy = (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n
	const tx = Math.floor(fx), ty = Math.floor(fy)
	const left = w / 2 - (256 + (fx - tx) * 256), top = h / 2 - (256 + (fy - ty) * 256)
	let tiles = ''
	for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
		const x = ((tx + i) % n + n) % n, y = ty + j
		if (y < 0 || y >= n) continue
		tiles += `<img class="tile" src="https://tile.openstreetmap.org/${z}/${x}/${y}.png" style="left:${left + (i + 1) * 256}px;top:${top + (j + 1) * 256}px" loading="lazy" alt="">`
	}
	return `<div class="map" style="height:${h}px">${tiles}<span class="map-pin">${IC.pin}</span><span class="map-attr">© OpenStreetMap</span></div>`
}
function parseLoc(text) {
	const t = String(text || '')
	const m = t.match(/[?&]q=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/)
	if (!m) return null
	const lines = t.split('\n').slice(1).map(x => x.trim()).filter(Boolean)
	return { lat: Number(m[1]), lng: Number(m[2]), live: /En tiempo real/.test(t.split('\n')[0]), name: lines[0] || '', address: lines[1] || '' }
}
const GEO_HELP = 'Activa la ubicación: en iPhone, Ajustes › Privacidad y seguridad › Localización › Safari (o esta app) › «Al usar la app». En la computadora, permítela en el candado junto a la dirección.'
function geoError(e) {
	return e?.code === 1 ? GEO_HELP : e?.code === 3 ? 'No se pudo obtener tu ubicación a tiempo. Intenta de nuevo, de preferencia cerca de una ventana.' : 'No se pudo obtener tu ubicación en este dispositivo.'
}

// Envío de ubicaciones: un ID por envío para que el servidor no lo mande dos veces si la app reintenta
const locRequestId = () => (globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`).replace(/[^\w-]/g, '')
async function locApi(path, body) {
	for (let i = 0; ; i++) {
		try {
			return await api('POST', path, body)
		} catch (e) {
			const network = e instanceof TypeError || /^Error 5\d\d$/.test(e.message)
			if (!network) throw e
			if (i >= 2) throw new Error('No hay conexión con el servidor. Revisa tu internet e intenta de nuevo.')
			await new Promise(r => setTimeout(r, 1500 * (i + 1)))
		}
	}
}

function openLocation() {
	const key = S.active
	const from = defaultFrom(key)
	if (!from) return toast('No hay cuentas conectadas')
	S.locMin = S.locMin || 60
	const mode = S.locMode || 'pick'
	sheet('Ubicación', `
		<div class="seg" style="margin:12px 16px 0">
			<button class="seg-btn ${mode === 'gps' ? 'on' : ''}" data-loc-mode="gps">📍 Mi ubicación</button>
			<button class="seg-btn ${mode === 'pick' ? 'on' : ''}" data-loc-mode="pick">🗺️ Elegir en el mapa</button>
		</div>
		<div id="loc-body"></div>`, el => {
		let cleanup = null
		const show = m => {
			S.locMode = m
			cleanup?.(); cleanup = null
			el.querySelectorAll('[data-loc-mode]').forEach(b => b.classList.toggle('on', b.dataset.locMode === m))
			cleanup = m === 'pick' ? renderLocPick(el, key, from) : renderLocGps(el, key, from)
		}
		el.querySelectorAll('[data-loc-mode]').forEach(b => { b.onclick = () => show(b.dataset.locMode) })
		show(mode)
	})
}

// Modo «Mi ubicación»: tu posición real como ubicación normal (la de tiempo real se manda con un punto elegido en el mapa)
function renderLocGps(el, key, from) {
	const body = $('#loc-body', el)
	if (!('geolocation' in navigator)) { body.innerHTML = `<p class="hint" style="padding-top:12px">Este navegador no permite obtener la ubicación. Usa «Elegir en el mapa».</p>`; return null }
	const current = liveActive().find(l => l.key === key)
	body.innerHTML = `
		<div class="loc-sheet-map" id="loc-map"><div class="loc-wait">${IC.pin}<span>Buscando tu ubicación…</span></div></div>
		<p class="hint" id="loc-acc" style="text-align:center"></p>
		<div class="group"><button class="btn primary" id="loc-send" disabled>Enviar mi ubicación actual</button></div>
		<div class="section">En tiempo real</div>
		<div class="group">
			${current ? `<div class="item"><span class="grow">Enlace de ubicación activo en este chat · ${liveLeft(current.expiresAt)}</span><button class="chip" style="--c:var(--danger)" data-act="live-stop" data-val="${esc(current.token)}">Detener</button></div>` : ''}
			<button class="btn" id="loc-to-pick">Elegir un punto en el mapa para mandarlo en tiempo real</button>
		</div>
		<p class="hint">La ubicación en tiempo real no usa tu posición: eliges el punto en el mapa y llega como la burbuja de «Ubicación en tiempo real» de WhatsApp en ese punto.</p>`
	{
		let pos = null
		const show = p => {
			pos = p
			const box = $('#loc-map', el); if (!box) return
			box.innerHTML = mapTiles(p.coords.latitude, p.coords.longitude, box.clientWidth || 340, 210, 17)
			$('#loc-acc', el).textContent = p.coords.accuracy ? `Precisión: ±${Math.round(p.coords.accuracy)} m` : ''
			$('#loc-send', el).disabled = false
		}
		// Se va afinando la precisión mientras la ventana está abierta
		const watch = navigator.geolocation.watchPosition(p => { if (!document.body.contains(el)) return navigator.geolocation.clearWatch(watch); if (!pos || p.coords.accuracy <= pos.coords.accuracy || Date.now() - pos.timestamp > 15000) show(p) },
			e => { if (pos) return; const box = $('#loc-map', el); if (box) box.innerHTML = `<div class="loc-wait">${IC.pin}<span>${esc(geoError(e))}</span></div>` },
			{ enableHighAccuracy: true, timeout: 25000, maximumAge: 10000 })
		const stopWatch = () => navigator.geolocation.clearWatch(watch)
		const body = p => ({ accountId: from, jid: jidOf(key), lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, heading: p.coords.heading, speed: p.coords.speed })
		$('#loc-send', el).onclick = async () => {
			if (!pos) return
			const b = $('#loc-send', el); b.disabled = true; b.textContent = 'Enviando…'
			try {
				const m = await locApi('/send-location', { ...body(pos), requestId: locRequestId() })
				stopWatch(); closeSheet()
				if (S.active === key) { insertMsg(m); renderMessages(true) }
			} catch (e) { toast(e.message); b.disabled = false; b.textContent = 'Enviar mi ubicación actual' }
		}
		$('#loc-to-pick', el).onclick = () => el.querySelector('[data-loc-mode="pick"]').click()
		const lb = $('#loc-live', el)
		if (lb) lb.onclick = async () => {
			if (!pos) return
			lb.disabled = true; lb.textContent = 'Compartiendo…'
			try {
				const r = await api('POST', '/live-location', { ...body(pos), minutes: S.locMin || 60 })
				stopWatch(); closeSheet()
				S.live = [...liveActive().filter(l => l.token !== r.share.token), r.share]
				liveLast = { at: Date.now(), latitude: pos.coords.latitude, longitude: pos.coords.longitude }
				startLiveWatch()
				if (S.active === key) { for (const m of r.messages || []) insertMsg(m); renderMessages(true) }
				toast('Compartiendo tu ubicación en tiempo real')
			} catch (e) { toast(e.message); lb.disabled = false; lb.textContent = 'Compartir en tiempo real' }
		}
		return () => { try { stopWatch() } catch {} }
	}
}

// Modo «Elegir en el mapa»: mueves el mapa (o buscas una dirección) y mandas ese punto como ubicación normal de WhatsApp.
// Cada chat recuerda el último punto que le mandaste; mandar en otro chat no cambia los anteriores.
function renderLocPick(el, key, from) {
	const body = $('#loc-body', el)
	const picks = store.get('locPicks', {}) || {}
	const saved = picks[key]
	body.innerHTML = `
		<div class="lp-search"><input type="search" id="lp-q" placeholder="Buscar un lugar o dirección" autocomplete="off" enterkeyhint="search"><button class="chip" id="lp-go" style="--c:#25D366">Buscar</button></div>
		<div class="group lp-results" id="lp-res" hidden></div>
		<div class="loc-pick" id="lp-map">
			<div class="lp-tiles"></div>
			<span class="map-pin lp-pin">${IC.pin}</span>
			<div class="lp-zoom"><button type="button" data-z="1" aria-label="Acercar">+</button><button type="button" data-z="-1" aria-label="Alejar">−</button></div>
			${'geolocation' in navigator ? '<button type="button" class="lp-me" aria-label="Ir a mi ubicación">◎</button>' : ''}
			<span class="map-attr">© OpenStreetMap</span>
		</div>
		<p class="hint" style="text-align:center">Mueve el mapa para poner el pin donde quieras</p>
		<div class="group">
			<div class="item"><input type="text" id="lp-name" maxlength="120" placeholder="Nombre del lugar (opcional)"></div>
			<div class="item"><input type="text" id="lp-addr" maxlength="120" placeholder="Dirección (se llena sola)"></div>
		</div>
		<div class="pad lp-actions"><button class="btn primary" id="lp-live">Mandar este punto en tiempo real</button><button class="btn" id="lp-send">Mandar como ubicación normal</button></div>
		<p class="lp-err" id="lp-err" hidden></p>
		<p class="hint">«En tiempo real» llega como la burbuja de «Ubicación en tiempo real» de WhatsApp en el punto del pin (no en donde estás), con el nombre o la dirección como comentario. <b>No se va actualizando</b>. Si WhatsApp no la entrega en 15 segundos (se queda con el reloj), se manda sola otra vez como ubicación del mismo punto, que sí llega. Como WhatsApp Web nunca manda este tipo de mensaje, puede hacer que WhatsApp quite el dispositivo. «Ubicación normal» llega con el pin, el nombre y la dirección. En cada chat puedes mandar un punto distinto; los que ya mandaste se quedan como estaban.</p>`
	const box = $('#lp-map', body), layer = box.querySelector('.lp-tiles')
	const nameIn = $('#lp-name', body), addrIn = $('#lp-addr', body)
	let c = saved ? { lat: saved.lat, lng: saved.lng } : S.lastPick || { lat: 19.4326, lng: -99.1332 }
	let z = saved?.z || (saved || S.lastPick ? 16 : 12)
	if (saved?.name) nameIn.value = saved.name
	if (saved?.address) addrIn.value = saved.address
	// El nombre y la dirección que llena la app son del punto `autoFor`: si el pin se mueve, se borran y se vuelven a buscar.
	// Lo que escribes tú no se toca.
	const posKey = p => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`
	let nameTouched = Boolean(saved?.typed?.name && saved.name), addrTouched = Boolean(saved?.typed?.address && saved.address)
	let autoFor = saved ? posKey(c) : null
	nameIn.oninput = () => { nameTouched = nameIn.value.trim() !== '' }
	addrIn.oninput = () => { addrTouched = addrIn.value.trim() !== '' }
	const ADDR_PH = addrIn.placeholder
	const moved = () => {
		if (autoFor === posKey(c)) return
		if (autoFor !== null || nameIn.value || addrIn.value) {
			if (!nameTouched) nameIn.value = ''
			if (!addrTouched) addrIn.value = ''
		}
		autoFor = null; geoReq++
		addrIn.placeholder = 'Buscando dirección…'
	}
	// Proyección Web Mercator (la de los mosaicos de OpenStreetMap)
	const proj = (lat, lng, zz) => { const n = 2 ** zz * 256, r = lat * Math.PI / 180; return { x: (lng + 180) / 360 * n, y: (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n } }
	const unproj = (x, y, zz) => { const n = 2 ** zz * 256; return { lat: Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI, lng: ((x / n * 360 - 180) % 360 + 540) % 360 - 180 } }
	const clampLat = p => ({ lat: Math.max(-85, Math.min(85, p.lat)), lng: p.lng })
	const tiles = new Map()
	let frame = 0
	const draw = () => {
		frame = 0
		const w = box.clientWidth || 340, h = box.clientHeight || 260
		const p = proj(c.lat, c.lng, z), n = 2 ** z
		const want = new Set()
		const x0 = Math.floor((p.x - w / 2) / 256), x1 = Math.floor((p.x + w / 2) / 256)
		const y0 = Math.max(0, Math.floor((p.y - h / 2) / 256)), y1 = Math.min(n - 1, Math.floor((p.y + h / 2) / 256))
		for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
			const k = `${z}/${tx}/${ty}`
			want.add(k)
			let img = tiles.get(k)
			if (!img) {
				img = new Image()
				img.className = 'tile'; img.alt = ''; img.draggable = false
				const url = `https://tile.openstreetmap.org/${z}/${((tx % n) + n) % n}/${ty}.png`
				img.onerror = () => { if (img.dataset.retry) return; img.dataset.retry = '1'; setTimeout(() => { if (img.isConnected) img.src = `${url}?r=${Date.now()}` }, 1200) }
				img.src = url
				layer.appendChild(img); tiles.set(k, img)
			}
			img.style.left = `${Math.round(tx * 256 - p.x + w / 2)}px`
			img.style.top = `${Math.round(ty * 256 - p.y + h / 2)}px`
		}
		for (const [k, img] of tiles) if (!want.has(k)) { img.remove(); tiles.delete(k) }
	}
	const redraw = () => { if (!frame) frame = requestAnimationFrame(draw) }
	// Cuando el mapa se queda quieto, busca la dirección del punto
	let idleTimer = null, geoReq = 0, geoPending = null, geoPendingFor = null
	const lookup = () => {
		const id = ++geoReq, at = { ...c }, k = posKey(at)
		geoPendingFor = k
		geoPending = (async () => {
			try {
				const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=es&lat=${at.lat.toFixed(6)}&lon=${at.lng.toFixed(6)}`, { signal: AbortSignal.timeout?.(8000) })
				if (!r.ok) return
				const j = await r.json()
				if (id !== geoReq || posKey(c) !== k || !document.body.contains(box)) return
				const a = j.address || {}
				const street = [a.road || a.pedestrian || a.footway, a.house_number].filter(Boolean).join(' ')
				const addr = [street, a.neighbourhood || a.suburb, a.city || a.town || a.village || a.municipality, a.state].filter(Boolean).join(', ') || j.display_name || ''
				if (!addrTouched) addrIn.value = addr.slice(0, 120)
				if (!nameTouched) nameIn.value = (j.name || '').slice(0, 120)
				autoFor = k
			} catch {} finally {
				if (id === geoReq) { addrIn.placeholder = ADDR_PH; geoPending = null; geoPendingFor = null }
			}
		})()
		return geoPending
	}
	// Cuando el mapa se queda quieto, busca la dirección del punto
	const idle = () => {
		clearTimeout(idleTimer); idleTimer = null
		if (autoFor === posKey(c)) return
		idleTimer = setTimeout(() => { idleTimer = null; lookup() }, 700)
	}
	// Antes de mandar: que el nombre y la dirección sean del punto actual (espera la búsqueda hasta 3 s)
	const freshInfo = async () => {
		if (autoFor === posKey(c) || (nameTouched && addrTouched)) return
		clearTimeout(idleTimer); idleTimer = null
		const job = geoPending && geoPendingFor === posKey(c) ? geoPending : lookup()
		await Promise.race([job, new Promise(r => setTimeout(r, 3000))])
		if (autoFor !== posKey(c)) { if (!nameTouched) nameIn.value = ''; if (!addrTouched) addrIn.value = '' }
	}
	const zoomBy = d => { const nz = Math.max(3, Math.min(19, z + d)); if (nz !== z) { z = nz; redraw(); idle() } }
	// Arrastrar para mover; dos dedos (o la rueda) para acercar y alejar
	const pts = new Map()
	let pinch = null
	const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1 }
	box.addEventListener('pointerdown', e => {
		if (e.target.closest('button')) return
		box.setPointerCapture?.(e.pointerId)
		pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
		if (pts.size === 2) pinch = { d: dist(), z }
	})
	box.addEventListener('pointermove', e => {
		const prev = pts.get(e.pointerId)
		if (!prev) return
		pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
		if (pts.size === 1) {
			const p = proj(c.lat, c.lng, z)
			c = clampLat(unproj(p.x - (e.clientX - prev.x), p.y - (e.clientY - prev.y), z))
			moved(); redraw()
		} else if (pts.size === 2 && pinch) {
			const nz = Math.max(3, Math.min(19, Math.round(pinch.z + Math.log2(dist() / pinch.d))))
			if (nz !== z) { z = nz; redraw() }
		}
	})
	const up = e => { if (!pts.delete(e.pointerId)) return; if (pts.size < 2) pinch = null; if (!pts.size) idle() }
	box.addEventListener('pointerup', up)
	box.addEventListener('pointercancel', up)
	box.addEventListener('wheel', e => { e.preventDefault(); zoomBy(e.deltaY < 0 ? 1 : -1) }, { passive: false })
	box.addEventListener('dblclick', e => { if (!e.target.closest('button')) zoomBy(1) })
	box.querySelectorAll('[data-z]').forEach(b => { b.onclick = () => zoomBy(Number(b.dataset.z)) })
	const me = box.querySelector('.lp-me')
	if (me) me.onclick = () => navigator.geolocation.getCurrentPosition(
		p => { c = { lat: p.coords.latitude, lng: p.coords.longitude }; z = Math.max(z, 16); addrTouched = false; nameTouched = false; moved(); redraw(); idle() },
		e => toast(geoError(e)), { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 })
	// Buscar un lugar o dirección
	const res = $('#lp-res', body), q = $('#lp-q', body)
	const search = async () => {
		const text = q.value.trim()
		if (!text) return
		res.hidden = false
		res.innerHTML = '<div class="item"><span class="grow muted">Buscando…</span></div>'
		try {
			const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&accept-language=es&q=${encodeURIComponent(text)}`, { signal: AbortSignal.timeout?.(10000) })
			if (!r.ok) throw new Error()
			const list = (await r.json()).filter(x => Number.isFinite(Number(x.lat)) && Number.isFinite(Number(x.lon)))
			if (!list.length) { res.innerHTML = '<div class="item"><span class="grow muted">No encontré ese lugar. Prueba con calle, colonia y ciudad.</span></div>'; return }
			res.innerHTML = list.map((x, i) => `<button class="item" data-i="${i}"><span class="grow">${esc(x.name || x.display_name.split(',')[0])}<small>${esc(x.display_name)}</small></span></button>`).join('')
			res.querySelectorAll('[data-i]').forEach(b => { b.onclick = () => {
				const x = list[Number(b.dataset.i)]
				c = { lat: Number(x.lat), lng: Number(x.lon) }
				z = 17
				clearTimeout(idleTimer); idleTimer = null; geoReq++
				nameTouched = false; addrTouched = false
				nameIn.value = (x.name || '').slice(0, 120)
				addrIn.value = x.display_name.slice(0, 120)
				autoFor = posKey(c); addrIn.placeholder = ADDR_PH
				res.hidden = true
				redraw()
			} })
		} catch { res.innerHTML = '<div class="item"><span class="grow muted">No se pudo buscar ahora. Mueve el mapa a mano.</span></div>' }
	}
	$('#lp-go', body).onclick = search
	q.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); search() } }
	// Enviar el punto elegido como ubicación normal de WhatsApp o como burbuja de «Ubicación en tiempo real»
	const acc = account(from)
	const liveBtn = $('#lp-live', body)
	if (acc?.kind === 'cloud') { liveBtn.disabled = true; liveBtn.textContent = 'En tiempo real no disponible (API oficial)' }
	const errBox = $('#lp-err', body)
	let sending = false, lastReq = null
	const sendPick = async (live) => {
		if (sending) return
		if (!Number.isFinite(c.lat) || !Number.isFinite(c.lng) || (Math.abs(c.lat) < 1e-6 && Math.abs(c.lng) < 1e-6)) return toast('Mueve el mapa para poner el pin en un punto')
		sending = true
		errBox.hidden = true
		const b = $(live ? '#lp-live' : '#lp-send', body), label = b.textContent
		const other = $(live ? '#lp-send' : '#lp-live', body), otherOff = other.disabled
		b.disabled = true; other.disabled = true; b.textContent = 'Preparando…'
		box.classList.add('busy')
		// El punto se toma al tocar el botón; el mapa queda fijo mientras se manda
		const point = { lat: Number(c.lat.toFixed(6)), lng: Number(c.lng.toFixed(6)) }
		let slow = null
		try {
			await freshInfo()
			const name = nameIn.value.trim(), address = addrIn.value.trim()
			const payload = live
				? { accountId: from, jid: jidOf(key), ...point, caption: (name || address).slice(0, 120) }
				: { accountId: from, jid: jidOf(key), ...point, name, address }
			// Si vuelves a tocar el mismo envío tras un error de red, va con el mismo ID: nunca llega dos veces
			const sig = JSON.stringify([live, payload])
			if (lastReq?.sig !== sig) lastReq = { sig, id: locRequestId() }
			b.textContent = live ? 'Mandando…' : 'Enviando…'
			slow = setTimeout(() => { b.textContent = 'Esperando a WhatsApp…' }, 6000)
			const m = await locApi(live ? '/send-live-location' : '/send-location', { ...payload, requestId: lastReq.id })
			lastReq = null
			const all = store.get('locPicks', {}) || {}
			all[key] = { ...point, z, name, address, typed: { name: nameTouched, address: addrTouched }, at: Date.now() }
			// Se guardan los últimos 50 chats
			const keep = Object.entries(all).sort((x, y) => (y[1].at || 0) - (x[1].at || 0)).slice(0, 50)
			store.set('locPicks', Object.fromEntries(keep))
			S.lastPick = point
			closeSheet()
			if (m?.id && S.active === key) { insertMsg(m); renderMessages(true) }
		} catch (e) {
			toast(e.message, 6000)
			errBox.textContent = `No se mandó: ${e.message}`; errBox.hidden = false
			b.disabled = false; other.disabled = otherOff; b.textContent = label
		} finally {
			clearTimeout(slow); sending = false; box.classList.remove('busy')
		}
	}
	$('#lp-send', body).onclick = () => sendPick(false)
	$('#lp-live', body).onclick = () => sendPick(true)
	requestAnimationFrame(draw)
	if (!saved) idle()
	// La primera vez empieza donde estás (si el teléfono lo permite), mientras no hayas movido el mapa
	if (!saved && !S.lastPick && 'geolocation' in navigator) {
		const start = { ...c }
		navigator.geolocation.getCurrentPosition(p => {
			if (!document.body.contains(box) || c.lat !== start.lat || c.lng !== start.lng) return
			c = { lat: p.coords.latitude, lng: p.coords.longitude }; z = 16; moved(); redraw(); idle()
		}, () => {}, { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 })
	}
	return () => { clearTimeout(idleTimer); if (frame) cancelAnimationFrame(frame) }
}

// Ubicación en tiempo real: mientras la app está abierta se manda la posición cada 10 s (o antes si te moviste)
let liveWatch = null
let liveLast = null
function liveActive() { S.live = (S.live || []).filter(l => l.expiresAt > Date.now()); return S.live }
function liveLeft(t) {
	const m = Math.max(1, Math.round((t - Date.now()) / 60000))
	return m < 60 ? `quedan ${m} min` : `quedan ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`
}
function distM(a, b) {
	const R = 6371000, r = Math.PI / 180
	const dLat = (b.latitude - a.latitude) * r, dLng = (b.longitude - a.longitude) * r
	const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * r) * Math.cos(b.latitude * r) * Math.sin(dLng / 2) ** 2
	return 2 * R * Math.asin(Math.sqrt(x))
}
function startLiveWatch() {
	if (!('geolocation' in navigator) || !liveActive().length) return stopLiveWatch()
	if (liveWatch == null) {
		liveWatch = navigator.geolocation.watchPosition(pushLive, e => {
			if (e.code === 1) { toast('Sin permiso de ubicación: tu ubicación en tiempo real no se está actualizando. ' + GEO_HELP, 9000); stopLiveWatch() }
		}, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 })
	}
	renderLiveUI()
}
function stopLiveWatch() {
	if (liveWatch != null) navigator.geolocation.clearWatch(liveWatch)
	liveWatch = null
	renderLiveUI()
}
let livePushing = false
async function pushLive(pos) {
	const c = pos.coords
	if (livePushing) return
	if (liveLast && Date.now() - liveLast.at < 10000 && distM(liveLast, c) < 25) return
	livePushing = true
	liveLast = { at: Date.now(), latitude: c.latitude, longitude: c.longitude }
	try {
		for (const l of liveActive()) {
			try {
				const r = await api('POST', `/live-location/${enc(l.token)}`, { lat: c.latitude, lng: c.longitude, accuracy: c.accuracy, heading: c.heading, speed: c.speed })
				if (r && r.active === false) S.live = S.live.filter(x => x.token !== l.token)
			} catch (e) { if (/ya no existe/.test(e.message)) S.live = S.live.filter(x => x.token !== l.token) }
		}
	} finally { livePushing = false }
	if (!liveActive().length) stopLiveWatch()
	else renderLiveUI()
}
async function stopLive(token) {
	if (!await ask('¿Dejar de compartir tu ubicación en tiempo real?')) return
	try { await api('POST', `/live-location/${enc(token)}/stop`) } catch (e) { return toast(e.message) }
	S.live = liveActive().filter(l => l.token !== token)
	closeSheet()
	if (!S.live.length) stopLiveWatch()
	else renderLiveUI()
	toast('Dejaste de compartir tu ubicación')
}
// Aviso flotante mientras compartes (y el aviso dentro del chat)
function renderLiveUI() {
	const list = liveActive()
	let pill = $('#live-pill')
	if (!list.length) { pill?.remove() } else {
		if (!pill) { pill = document.createElement('button'); pill.id = 'live-pill'; pill.className = 'live-pill'; pill.dataset.act = 'live-list'; document.body.appendChild(pill) }
		pill.innerHTML = `${IC.pin}<span>Compartiendo ubicación${list.length > 1 ? ` (${list.length})` : ''} · ${liveLeft(Math.min(...list.map(l => l.expiresAt)))}</span>`
		// Dentro de un chat en el celular no se muestra (ahí está el aviso del chat)
		pill.hidden = route().name === 'chat' && !isWide()
	}
	if (S.active && $('#c-banners')) renderChatHeader()
}
setInterval(() => { if ((S.live || []).length) { if (!liveActive().length) stopLiveWatch(); else renderLiveUI() } }, 30000)

// ---------- Visor de fotos: acercar, alejar y mover ----------
function openImageViewer(src, el) { showViewer([{ src }], 0, el) }
function openViewer(id, el) {
	const key = S.active, c = conv(key)
	const list = (S.msgs[key] || []).filter(m => !m.deleted && (m.type === 'image' || m.type === 'video'))
	showViewer(list.map(m => ({ src: mediaURL(m), small: mediaURL(m, true), video: m.type === 'video', w: m.w, h: m.h, m, title: m.fromMe ? 'Tú' : c?.isGroup ? m.senderName || fmtPhone((m.sender || '').split('@')[0]) : personName(c, key), sub: `${dayLabel(new Date(m.ts))} ${hhmm(m.ts)}`, text: m.text })), Math.max(0, list.findIndex(m => m.id === id)), el)
}
// Comparte (o descarga en computadora) el archivo de un mensaje
async function shareMedia(m) {
	const url = m._src || mediaURL(m)
	const ext = ({ image: 'jpg', video: 'mp4', audio: 'm4a' })[m.type] || 'bin', name = m.fileName || `${({ image: 'foto', video: 'video', audio: 'audio' })[m.type] || 'archivo'}.${ext}`
	if (!canHover() && navigator.canShare) {
		try {
			const b = await (await fetch(url)).blob(), f = new File([b], name, { type: b.type || m.mime })
			if (navigator.canShare({ files: [f] })) return await navigator.share({ files: [f] })
		} catch (e) { if (e.name === 'AbortError') return }
	}
	const a = document.createElement('a')
	a.href = url
	a.download = name
	document.body.appendChild(a)
	a.click()
	a.remove()
}
// Se abre desde la miniatura, se acerca con dos dedos o doble toque, se pasa a los lados y se cierra jalando hacia abajo
function showViewer(items, at, from) {
	if (!items.length) return
	document.querySelector('.mv')?.remove()
	document.activeElement?.blur?.()
	const v = document.createElement('div')
	v.className = 'mv'
	v.innerHTML = `<div class="mv-bg"></div><div class="mv-track"></div>
		<header class="mv-top"><button class="icon-btn" data-x aria-label="Cerrar">${IC.x}</button><div><b></b><small></small></div><button class="icon-btn" data-share aria-label="Compartir o guardar">${IC.share}</button></header>
		<button class="mv-side l" data-go="-1" aria-label="Anterior">${IC.back}</button><button class="mv-side r" data-go="1" aria-label="Siguiente">${IC.chevron}</button><footer class="mv-cap"></footer>`
	document.body.appendChild(v)
	const bg = $('.mv-bg', v), track = $('.mv-track', v), W = () => v.clientWidth, H = () => v.clientHeight
	let s = 1, x = 0, y = 0, page = null
	const media = () => page?.firstElementChild
	// Con sus medidas se acomoda desde antes de cargar; en computadora deja libre lo de arriba y lo de abajo
	const fit = (w, h) => { const k = Math.min(W() / w, (H() - (canHover() ? 150 : 0)) / h, canHover() ? 1 : 9); return `width:${Math.round(w * k)}px;height:${Math.round(h * k)}px` }
	const pageHtml = it => it.video ? `<video src="${it.src}" ${it.small ? `poster="${it.small}"` : ''} controls playsinline preload="metadata"></video>`
		: `<img src="${it.small || it.src}" ${it.small && it.small !== it.src ? `data-full="${it.src}"` : ''} ${it.w ? `data-wh="${it.w},${it.h}" style="${fit(it.w, it.h)}"` : ''} alt="" draggable="false">`
	const sharpen = () => {
		for (const img of track.querySelectorAll('img[data-full]')) {
			const big = new Image()
			big.src = img.dataset.full
			img.removeAttribute('data-full')
			big.decode().then(() => {
				if (!img.isConnected) return
				if (!img.dataset.wh) { img.dataset.wh = `${big.naturalWidth},${big.naturalHeight}`; img.style.cssText += ';' + fit(big.naturalWidth, big.naturalHeight) }
				img.src = big.src
			}, () => {})
		}
	}
	const onSize = () => { for (const m of track.querySelectorAll('img[data-wh]')) m.style.cssText = fit(...m.dataset.wh.split(',').map(Number)); s = 1; x = y = 0 }
	addEventListener('resize', onSize)
	const draw = () => {
		track.style.transform = ''
		track.innerHTML = [-1, 0, 1].map(d => items[at + d] ? `<figure style="left:${d * 100}%" ${d ? '' : 'class="cur"'}>${d && items[at + d].video ? '' : pageHtml(items[at + d])}</figure>` : '').join('')
		page = $('.cur', track)
		s = 1; x = y = 0
		sharpen()
		const it = items[at]
		$('.mv-top b', v).textContent = it.title || ''
		$('.mv-top small', v).textContent = it.sub || ''
		$('.mv-cap', v).textContent = it.text || ''
		$('.mv-side.l', v).hidden = !items[at - 1]
		$('.mv-side.r', v).hidden = !items[at + 1]
		if (it.video) media().play?.().catch(() => {})
	}
	const apply = () => { const m = media(); if (m) m.style.transform = s === 1 && !x && !y ? '' : `translate3d(${x}px,${y}px,0) scale(${s})` }
	const clamp = () => {
		const m = media(), mx = Math.max(0, (m.offsetWidth * s - W()) / 2), my = Math.max(0, (m.offsetHeight * s - H()) / 2)
		x = Math.max(-mx, Math.min(mx, x)); y = Math.max(-my, Math.min(my, y))
	}
	const zoomAt = (to, cx, cy, smooth) => {
		const px = cx - W() / 2, py = cy - H() / 2, k = to / s
		x = px - (px - x) * k; y = py - (py - y) * k; s = to
		if (s <= 1.01) { s = 1; x = y = 0 }
		clamp()
		const m = media()
		if (smooth) { m.style.transition = 'transform 0.28s cubic-bezier(0.32, 0.72, 0, 1)'; setTimeout(() => { m.style.transition = '' }, 300) }
		apply()
	}
	const thumb = () => {
		const id = items[at].m?.id, el = id ? document.querySelector(`#msgs [data-mid="${CSS.escape(id)}"] :is(img:not(.quote img), .vid)`) : from
		const r = el?.isConnected ? el.getBoundingClientRect() : null
		return r && r.width && r.bottom > 40 && r.top < innerHeight - 40 ? r : null
	}
	let closed = false
	const close = (fromY = 0, fromS = 1) => {
		if (closed) return
		closed = true
		document.removeEventListener('keydown', onKey, true)
		removeEventListener('resize', onSize)
		media()?.pause?.()
		v.classList.add('closing')
		const m = media(), r = thumb()
		if (reduceMotion() || !m?.animate) return v.remove()
		const a = m.getBoundingClientRect()
		const now = `translate3d(${x}px,${y + fromY}px,0) scale(${s * fromS})`
		const base = { w: m.offsetWidth, h: m.offsetHeight, cx: W() / 2, cy: H() / 2 }
		const to = r ? `translate3d(${r.left + r.width / 2 - base.cx}px,${r.top + r.height / 2 - base.cy}px,0) scale(${Math.max(r.width / base.w, r.height / base.h)})` : `translate3d(${x}px,${y + fromY + (fromY ? 260 : 0)}px,0) scale(${s * fromS * 0.8})`
		m.style.transition = ''
		m.animate([{ transform: now, opacity: 1 }, { transform: to, opacity: r ? 1 : 0 }], { duration: 270, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' })
		bg.animate([{ opacity: bg.style.opacity || 1 }, { opacity: 0 }], { duration: 250, fill: 'forwards' })
		setTimeout(() => v.remove(), 262)
	}
	const go2 = (d, dx = 0) => {
		if (!items[at + d]) { track.animate?.([{ transform: `translate3d(${dx}px,0,0)` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' }); track.style.transform = ''; return }
		media()?.pause?.()
		const end = () => { at += d; draw() }
		if (reduceMotion() || !track.animate) return end()
		v.busy = true
		track.animate([{ transform: `translate3d(${dx}px,0,0)` }, { transform: `translate3d(${-d * W()}px,0,0)` }], { duration: 260, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' }).finished.then(an => { end(); an.cancel(); v.busy = false }, () => { v.busy = false })
	}
	const onKey = e => {
		if (e.key === 'Escape') { e.stopPropagation(); close() } else if (e.key === 'ArrowLeft') go2(-1)
		else if (e.key === 'ArrowRight') go2(1)
		else if (e.key === '+' || e.key === '=') zoomAt(Math.min(6, s * 1.4), W() / 2, H() / 2, true)
		else if (e.key === '-') zoomAt(Math.max(1, s / 1.4), W() / 2, H() / 2, true)
	}
	document.addEventListener('keydown', onKey, true)
	// Gestos
	const P = new Map()
	let g = null, lastTap = 0, tapT = null
	const dist = () => { const [a, b] = [...P.values()]; return Math.hypot(a.x - b.x, a.y - b.y) }
	const mid = () => { const [a, b] = [...P.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
	track.addEventListener('pointerdown', e => {
		if (v.busy || closed || e.button > 0) return
		const it = items[at]
		// Los controles del video se dejan libres
		if (it.video && e.target.tagName === 'VIDEO' && e.clientY > e.target.getBoundingClientRect().bottom - 90) return
		P.set(e.pointerId, { x: e.clientX, y: e.clientY })
		if (P.size === 1) g = { x0: e.clientX, y0: e.clientY, bx: x, by: y, mode: '', t: e.timeStamp, v: 0, lx: e.clientX, ly: e.clientY }
		else if (P.size === 2 && !it.video) { const c = mid(); g = { mode: 'pinch', d0: dist(), s0: s, x0: x, y0: y, cx: c.x, cy: c.y } }
		if (!it.video) try { track.setPointerCapture(e.pointerId) } catch {}
	})
	track.addEventListener('pointermove', e => {
		if (!P.has(e.pointerId) || !g) return
		P.set(e.pointerId, { x: e.clientX, y: e.clientY })
		if (g.mode === 'pinch') {
			if (P.size < 2) return
			const c = mid(), raw = g.s0 * dist() / g.d0, to = raw < 1 ? 1 - (1 - raw) * 0.5 : raw > 6 ? 6 + (raw - 6) * 0.2 : raw
			const px = g.cx - W() / 2, py = g.cy - H() / 2, k = to / g.s0
			x = px - (px - g.x0) * k + (c.x - g.cx); y = py - (py - g.y0) * k + (c.y - g.cy); s = to
			return apply()
		}
		const dx = e.clientX - g.x0, dy = e.clientY - g.y0, dt = e.timeStamp - g.t
		if (!g.mode) {
			if (Math.hypot(dx, dy) < 7) return
			g.mode = s > 1 ? 'pan' : Math.abs(dx) > Math.abs(dy) ? 'side' : 'down'
			if (g.mode === 'down') v.classList.add('drag')
		}
		if (dt > 0) { const n = g.mode === 'side' ? (e.clientX - g.lx) / dt : (e.clientY - g.ly) / dt; g.v = 0.7 * n + 0.3 * g.v; g.lx = e.clientX; g.ly = e.clientY; g.t = e.timeStamp }
		if (g.mode === 'pan') { x = g.bx + dx; y = g.by + dy; clamp(); apply() }
		else if (g.mode === 'side') track.style.transform = `translate3d(${items[at - Math.sign(dx)] ? dx : dx * 0.3}px,0,0)`
		else { const k = Math.max(0.72, 1 - Math.abs(dy) / 1400); media().style.transform = `translate3d(${dx}px,${dy}px,0) scale(${k})`; bg.style.opacity = Math.max(0.15, 1 - Math.abs(dy) / 420) }
	})
	const up = e => {
		if (!P.delete(e.pointerId) || !g) return
		const w = g
		if (w.mode === 'pinch') {
			if (P.size) return
			g = null
			if (s < 1) zoomAt(1, W() / 2, H() / 2, true)
			else if (s > 6) zoomAt(6, W() / 2, H() / 2, true)
			else { clamp(); const m = media(); m.style.transition = 'transform 0.2s'; setTimeout(() => { m.style.transition = '' }, 220); apply() }
			return
		}
		if (P.size) return
		g = null
		v.classList.remove('drag')
		const dx = e.clientX - w.x0, dy = e.clientY - w.y0
		if (w.mode === 'side') { const d = dx < 0 ? 1 : -1; if (Math.abs(dx) > W() * 0.3 || (Math.abs(w.v) > 0.35 && Math.sign(w.v) === Math.sign(dx))) go2(d, items[at + d] ? dx : dx * 0.3); else { track.animate?.([{ transform: `translate3d(${dx}px,0,0)` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' }); track.style.transform = '' } return }
		if (w.mode === 'down') {
			if (Math.abs(dy) > 110 || Math.abs(w.v) > 0.6) { x = dx; return close(dy, Math.max(0.72, 1 - Math.abs(dy) / 1400)) }
			const m = media(); m.animate?.([{ transform: m.style.transform }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' }); m.style.transform = ''; bg.style.opacity = ''
			return
		}
		if (w.mode || e.type === 'pointercancel' || items[at].video) return
		// Doble toque acerca justo ahí; un toque esconde o muestra la barra
		const now = Date.now()
		if (now - lastTap < 300) { clearTimeout(tapT); lastTap = 0; return zoomAt(s > 1 ? 1 : 2.6, e.clientX, e.clientY, true) }
		lastTap = now
		tapT = setTimeout(() => { if (canHover() && e.target.tagName !== 'IMG') close(); else v.classList.toggle('bare') }, 300)
	}
	track.addEventListener('pointerup', up)
	track.addEventListener('pointercancel', up)
	track.addEventListener('wheel', e => { e.preventDefault(); if (!items[at].video) zoomAt(Math.max(1, Math.min(6, s * (e.deltaY < 0 ? 1.18 : 1 / 1.18))), e.clientX, e.clientY) }, { passive: false })
	v.addEventListener('click', e => {
		e.stopPropagation()
		if (e.target.closest('[data-x]')) return close()
		if (e.target.closest('[data-share]')) return shareMedia(items[at].m || { type: 'image', _src: items[at].src })
		const d = e.target.closest('[data-go]')
		if (d) go2(Number(d.dataset.go))
	})
	draw()
	// Entra creciendo desde su miniatura
	const r = from?.getBoundingClientRect?.(), m = media()
	const grow = () => {
		if (!r?.width || reduceMotion() || !m.animate || !m.offsetWidth) return
		m.animate([{ transform: `translate3d(${r.left + r.width / 2 - W() / 2}px,${r.top + r.height / 2 - H() / 2}px,0) scale(${Math.max(r.width / m.offsetWidth, r.height / m.offsetHeight)})` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' })
	}
	if (m.tagName === 'IMG') { if (m.complete) grow(); else m.decode?.().then(grow, () => {}) } else grow()
}

// ---------- Filtros en PC: arrastrar con el mouse o usar la rueda para moverlos a los lados ----------
;(() => {
	let drag = null
	document.addEventListener('mousedown', e => {
		const row = e.target.closest('.chips'); if (!row || e.button !== 0 || row.scrollWidth <= row.clientWidth) return
		drag = { row, x: e.clientX, left: row.scrollLeft, moved: false }
	})
	document.addEventListener('mousemove', e => {
		if (!drag) return
		const dx = e.clientX - drag.x
		if (Math.abs(dx) > 4) { drag.moved = true; drag.row.classList.add('dragging') }
		if (drag.moved) { drag.row.scrollLeft = drag.left - dx; e.preventDefault() }
	})
	document.addEventListener('mouseup', () => {
		if (!drag) return
		const d = drag; drag = null
		d.row.classList.remove('dragging')
		// Si se arrastró, no cuenta como clic en el filtro
		if (d.moved) document.addEventListener('click', ev => { ev.stopPropagation(); ev.preventDefault() }, { capture: true, once: true })
	})
	document.addEventListener('wheel', e => {
		const row = e.target.closest('.chips'); if (!row || row.scrollWidth <= row.clientWidth) return
		if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { row.scrollLeft += e.deltaY; e.preventDefault() }
	}, { passive: false })
})()

// ---------- Datos de clientes desde Excel ----------
// Saldo, monto, pago…: si es un número se muestra como dinero
function fmtClientValue(k, v) {
	const n = Number(String(v).replace(/[$,\s]/g, ''))
	if (/saldo|monto|pago|adeudo|deuda|liquid|total|importe|capital|interes|descuento|abono/i.test(k) && /^\$?[\d,]+(\.\d+)?$/.test(String(v).trim()) && Number.isFinite(n)) return '$' + n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
	return v
}
function uploadClientExcel(mode = 'merge') {
	const inp = document.createElement('input')
	inp.type = 'file'; inp.accept = '.xlsx,.csv,.txt'
	inp.onchange = async () => {
		const f = inp.files[0]; if (!f) return
		const fd = new FormData(); fd.append('file', f); fd.append('mode', mode)
		toast('Leyendo tu Excel…', 20000)
		try {
			const res = await fetch('/api/client-data', { method: 'POST', headers: { Authorization: 'Bearer ' + S.token }, body: fd })
			const r = await res.json()
			if (!res.ok) throw new Error(r.error || 'No se pudo cargar')
			toast(`Listo: ${r.saved} clientes cargados${r.invalid ? ` · ${r.invalid} sin teléfono válido` : ''}. Teléfono: «${r.phoneColumn}»${r.nameColumn ? ` · Nombre: «${r.nameColumn}»` : ''}`, 8000)
			loadClientDataStatus()
			INFO.clear()
			const body = $('#sheet .ci-btns')?.closest('.sheet-body'), key = S.active
			if (body) loadInfo(key).then(got => { if (body.isConnected && S.active === key) drawContactInfo(key, got, body) }).catch(() => {})
		} catch (e) { toast(e.message, 7000) }
	}
	inp.click()
}
const clientDataText = st => !st ? '…' : st.count ? `${st.count} clientes · ${st.source ? '«' + st.source + '» · ' : ''}${new Date(st.updatedAt).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}` : 'Sin datos cargados'
async function loadClientDataStatus() {
	const el = $('#client-data-status'); if (!el) return
	try { el.textContent = clientDataText(await fetchLast('/client-data')) } catch {}
}

// Versión nueva: si acabas de abrir la app y no has tocado nada se cambia en ese momento; si no, al volver a ella
let touched = false, updateReady = false
for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, () => { touched = true }, { capture: true, passive: true })
const canReload = () => !$('#sheet') && !S.recorder && !sendQueue.size && !$('#text')?.value.trim()
function onUpdateReady() {
	updateReady = true
	if (!touched && performance.now() < 8000 && canReload()) return location.reload()
	toast('Hay una versión nueva', 8000, { text: 'Actualizar', run: () => location.reload() })
}
const checkUpdate = () => navigator.serviceWorker?.controller?.postMessage({ type: 'check' })

async function boot() {
	// En la app de Android el servidor está en el mismo teléfono: ahí el service worker no guarda nada
	if ('serviceWorker' in navigator) navigator.serviceWorker.register(AND ? '/sw.js?solo-avisos' : '/sw.js').catch(() => {})
	if (!S.token) return showLogin()
	// Abre de inmediato con lo último que viste y se pone al día en cuanto llega lo nuevo
	const snap = loadSnap()
	if (snap) {
		boxLoad(...S.convs.slice(0, 16).map(c => c.key))
		loadLists()
		lastRoute = ''
		render()
		connectWS()
	}
	try {
		await loadAll()
	} catch (e) {
		if (!S.token || snap) return
		$('#app').innerHTML = `<div class="empty"><div class="big">⚠️</div>No se pudo conectar con el servidor.<br><br><button class="btn primary" onclick="location.reload()">Reintentar</button></div>`
		return
	}
	if (!snap || !['inbox', 'chat'].includes(route().name)) lastRoute = ''
	render()
	connectWS()
	upgradeDevice().then(changed => { if (changed) reconnectWS() })
	warmChats()
	setTimeout(() => idle(learnRest), 2500)
	if (!isWide()) idle(() => {
		S.wall = new Image()
		S.wall.src = matchMedia('(prefers-color-scheme: dark)').matches ? '/wall-phone-dark.png' : '/wall-phone-light.png'
		S.wall.decode?.().catch(() => {})
	}, 600)
	api('GET', '/live-location').then(list => { S.live = list || []; if (S.live.length) startLiveWatch() }).catch(() => {})
}

// ---------- Listas desplegables en PC ----------
// La lista nativa de Windows se veía en blanco y enorme dentro de las ventanas de vidrio: en PC se usa una propia
function closeSelectPop() { document.getElementById('sel-pop')?.remove(); document.removeEventListener('mousedown', selPopOutside, true) }
function selPopOutside(e) { if (!e.target.closest('#sel-pop') && !e.target.closest('select')) closeSelectPop() }
function openSelectPop(sel) {
	closeSelectPop()
	const r = sel.getBoundingClientRect()
	const pop = document.createElement('div')
	pop.className = 'sel-pop'; pop.id = 'sel-pop'; pop._sel = sel
	pop.innerHTML = [...sel.options].map((o, i) => `<button type="button" class="${o.selected ? 'on' : ''}" data-i="${i}" ${o.disabled ? 'disabled' : ''}>${esc(o.textContent)}</button>`).join('')
	document.body.appendChild(pop)
	const want = Math.min(pop.scrollHeight, 340)
	const below = innerHeight - r.bottom - 10
	const down = below >= Math.min(want, 180) || below >= r.top
	pop.style.left = Math.max(8, Math.min(r.left, innerWidth - Math.max(r.width, 220) - 8)) + 'px'
	pop.style.width = Math.max(r.width, 220) + 'px'
	pop.style.maxHeight = Math.min(want, down ? below : r.top - 10) + 'px'
	pop.style.top = (down ? r.bottom + 4 : r.top - 4 - Math.min(want, r.top - 10)) + 'px'
	pop.querySelector('.on')?.scrollIntoView({ block: 'nearest' })
	pop.onclick = ev => {
		const b = ev.target.closest('button[data-i]'); if (!b) return
		sel.selectedIndex = Number(b.dataset.i)
		sel.dispatchEvent(new Event('input', { bubbles: true }))
		sel.dispatchEvent(new Event('change', { bubbles: true }))
		closeSelectPop(); sel.focus()
	}
	setTimeout(() => document.addEventListener('mousedown', selPopOutside, true))
}
if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
	document.addEventListener('mousedown', e => {
		const sel = e.target.closest('select')
		if (!sel || sel.disabled || sel.multiple || e.button !== 0) return
		e.preventDefault()
		const open = document.getElementById('sel-pop')
		if (open && open._sel === sel) return closeSelectPop()
		sel.focus(); openSelectPop(sel)
	}, true)
	document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSelectPop() })
	addEventListener('resize', closeSelectPop)
	document.addEventListener('scroll', e => { if (!e.target.closest?.('#sel-pop')) closeSelectPop() }, true)
}

boot()
