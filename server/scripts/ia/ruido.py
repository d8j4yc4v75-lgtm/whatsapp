# Convierte un mensaje bien escrito en uno escrito con prisa (faltas, abreviaturas y teclazos),
# y cambia montos, días y nombres en las dos versiones a la vez.
import random, re, unicodedata

QUITA = str.maketrans('áéíóúüÁÉÍÓÚÜ', 'aeiouuAEIOUU')
VECINAS = {'q': 'wa', 'w': 'qe', 'e': 'wr', 'r': 'et', 't': 'ry', 'y': 'tu', 'u': 'yi', 'i': 'uo', 'o': 'ip', 'p': 'ol', 'a': 'sq', 's': 'ad', 'd': 'sf', 'f': 'dg', 'g': 'fh', 'h': 'gj', 'j': 'hk', 'k': 'jl', 'l': 'kñ', 'z': 'xs', 'x': 'zc', 'c': 'xv', 'v': 'cb', 'b': 'vn', 'n': 'bm', 'm': 'n'}
# palabra → cómo la escriben (con repetidas para que pesen más)
ABREV = {
    'que': ['q', 'q', 'q', 'ke', 'k', 'qe'], 'qué': ['q', 'q', 'que', 'ke'], 'porque': ['xq', 'porq', 'pq', 'xque', 'por que'], 'por': ['x', 'x', 'por', 'por'], 'para': ['pa', 'para', 'pra', 'pa'],
    'por favor': ['porfa', 'porfavor', 'xfa', 'xfavor', 'x favor', 'porfas', 'pf', 'por fa'], 'también': ['tmb', 'tambn', 'tb', 'tanbien'], 'está': ['ta', 'esta', 'sta'], 'mensaje': ['msj', 'mensage', 'msg'],
    'mensajes': ['msjs', 'mensages'], 'bien': ['bn', 'vien', 'bien'], 'más': ['mas', '+', 'mas'], 'ahorita': ['aorita', 'orita', 'horita', 'ahorita', 'aurita', 'ahorota'], 'hoy': ['oy', 'hoy', 'hoi'],
    'hasta': ['asta', 'hasta', 'hata'], 'hacer': ['acer', 'aser', 'hacer', 'haser'], 'haga': ['aga', 'haga'], 'hace': ['ase', 'hace', 'ace'], 'hizo': ['iso', 'izo', 'hiso'], 'hice': ['ise', 'hise'],
    'hago': ['ago', 'hago'], 'hablo': ['ablo', 'hablo'], 'hable': ['able', 'hable'], 'hay': ['ay', 'hay', 'ahi'], 'hubo': ['ubo', 'uvo'], 'ahí': ['ay', 'ahi', 'hai'], 'ya': ['lla', 'ya', 'ya', 'ya'],
    'voy': ['boy', 'voy'], 'va': ['ba', 'va', 'va'], 'vamos': ['bamos', 'vamos'], 've': ['be', 've'], 'ver': ['ber', 'ver'], 'puede': ['pude', 'puede', 'puedde', 'pueed', 'pede'], 'puedo': ['pudo', 'puedo', 'pueod'],
    'comprobante': ['conprobante', 'comprovante', 'comprobant', 'comprobate', 'conprovante', 'comprobnte'], 'depósito': ['deposito', 'depocito', 'depoaito', 'desposito'], 'depositar': ['depocitar', 'deposirar', 'depsitar', 'depositr'],
    'deposite': ['depocite', 'desposite', 'deposte'], 'depositó': ['deposito', 'depocito', 'desposito'], 'transferencia': ['transferensia', 'trasferencia', 'tranferencia', 'transf', 'trans'], 'cuenta': ['cta', 'cuneta', 'cuenat', 'cuanta'],
    'pagar': ['pagra', 'pagar', 'pgar'], 'pago': ['pgo', 'pago', 'pagi', 'paho'], 'pague': ['page', 'pague', 'pge'], 'pagos': ['pgos', 'pagos', 'pagis'], 'necesito': ['nesecito', 'nesesito', 'necesit', 'ocupo'], 'dígame': ['digame', 'dijame'],
    'gracias': ['grax', 'grasias', 'gracia', 'gacias', 'graciad'], 'mañana': ['manana', 'mñna', 'mañna', 'mañan'], 'viernes': ['biernes', 'vienres', 'vier', 'viernez'], 'sábado': ['sabado', 'savado', 'sab'], 'miércoles': ['miercoles', 'miercolez', 'mierc'],
    'quincena': ['quinsena', 'qna', 'quicena'], 'semana': ['sem', 'semna'], 'interés': ['interes', 'interez'], 'intereses': ['interezes', 'intereces', 'intreses'], 'descuento': ['descunto', 'desc', 'descueto'], 'convenio': ['conbenio', 'covenio'],
    'llamar': ['yamar', 'llamr'], 'llegó': ['yego', 'llego'], 'llamada': ['yamada', 'llamda'], 'saldo': ['zaldo', 'sald'], 'señora': ['sra', 'senora', 'señira'], 'señor': ['sr', 'senor'], 'buenos': ['buenoa', 'bueno', 'buenos'], 'buenas': ['wenas', 'buenas', 'bunas'],
    'días': ['dias', 'dis'], 'día': ['dia', 'dia'], 'tardes': ['tadres', 'tardez', 'tardes'], 'noches': ['nochez', 'nohes'], 'dividirlo': ['divurlo', 'dibidirlo', 'dividrlo', 'dividilo'], 'podríamos': ['podriamos', 'poriamos', 'podiramos', 'podriam'],
    'podemos': ['podmos', 'podemo', 'podemoz'], 'quedamos': ['kedamos', 'quedams', 'qedamos'], 'quedo': ['kedo', 'qedo', 'quedo'], 'quedó': ['kedo', 'quedo', 'qedo'], 'quiere': ['kiere', 'qiere', 'quere'], 'nada más': ['nomas', 'nada mas', 'namas'],
    'liquida': ['likida', 'lquida'], 'recibí': ['recivi', 'resivi', 'recibi'], 'revisar': ['rebisar', 'revizar'], 'reviso': ['rebiso', 'revizo'], 'aviso': ['abiso', 'avizo'], 'avísame': ['abisame', 'avisame', 'avizame'], 'avíseme': ['abiseme', 'aviseme', 'avizeme'],
    'entonces': ['entons', 'entonces', 'ntonces', 'entoncs', 'entnces'], 'cuando': ['cuado', 'cuanod', 'cuand', 'qando'], 'cuándo': ['cuando', 'cuado', 'cunado'], 'cuánto': ['cuanto', 'cunato', 'cuato'], 'mándeme': ['mandeme', 'mndeme', 'mandme'], 'mándame': ['mandame', 'mndame'],
    'ayer': ['aller', 'ayer', 'ayr'], 'usted': ['ud', 'uste', 'usted', 'usté'], 'teléfono': ['tel', 'telefono', 'cel'], 'número': ['num', 'numero', 'nimero'], 'jurídico': ['juridico', 'jurdico'], 'contesta': ['contsta', 'contesa'], 'verdad': ['vdd', 'verda', 'verdad'],
    'nada': ['nda', 'nada'], 'todavía': ['todabia', 'todavia', 'toavia'], 'bueno': ['weno', 'bno', 'bueno'], 'igual': ['igial', 'igul'], 'mitad': ['mita', 'mitda'], 'dinero': ['dnro', 'dinro', 'dinero'], 'trabajo': ['travajo', 'trabjo', 'chamba'], 'no': ['no', 'no', 'no', 'mo'],
}
FONO = [(r'\bh(?=[aeiou])', ''), (r'v', 'b'), (r'b(?=[aeiou])', 'v'), (r'c(?=[ei])', 's'), (r's(?=[aeiou])', 'z'), (r'z(?=[aou])', 's'), (r'll', 'y'), (r'\by(?=[aeou])', 'll'), (r'mp', 'np'), (r'mb', 'nb'), (r'x(?=[pct])', 's'), (r'g(?=[ei])', 'j'), (r'qu(?=[ei])', 'k'), (r'cc', 'c')]
MILES = {1000: ['mil', 'mil pesos', '1 mil'], 2000: ['2 mil', 'dos mil', '2mil'], 3000: ['3 mil', 'tres mil', '3mil'], 4000: ['4 mil', 'cuatro mil'], 5000: ['5 mil', 'cinco mil', '5mil'], 10000: ['10 mil', 'diez mil']}
NUMS = ['dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'diez', 'doce']
CIFRA = {'dos': '2', 'tres': '3', 'cuatro': '4', 'cinco': '5', 'seis': '6', 'siete': '7', 'ocho': '8', 'nueve': '9', 'diez': '10', 'doce': '12'}
DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
NOMBRES_M = ['Juan', 'Carlos', 'Luis', 'José', 'Miguel', 'Jorge', 'Ricardo', 'Fernando', 'Roberto', 'Antonio', 'Raúl', 'Sergio', 'Arturo', 'Héctor', 'Eduardo', 'Pedro', 'Manuel', 'Óscar', 'Iván', 'Gerardo']
NOMBRES_F = ['María', 'Martha', 'Lucía', 'Ana', 'Rosa', 'Patricia', 'Claudia', 'Leticia', 'Guadalupe', 'Verónica', 'Laura', 'Alejandra', 'Silvia', 'Carmen', 'Gabriela', 'Adriana', 'Teresa', 'Elena', 'Norma', 'Beatriz']
TIENDAS = ['Falabella', 'Coppel', 'Elektra', 'Liverpool', 'Suburbia', 'Banamex', 'BBVA', 'Banorte', 'Santander', 'Telcel', 'Fundación Dondé', 'Crediclub', 'Famsa', 'Kueski', 'Afirme']
MONTOS = [100, 150, 200, 250, 300, 350, 400, 450, 500, 550, 600, 650, 700, 750, 800, 850, 900, 950, 1000, 1050, 1100, 1200, 1250, 1300, 1350, 1400, 1500, 1600, 1700, 1750, 1800, 1850, 1900, 2000, 2100, 2200, 2300, 2350, 2400, 2500, 2600, 2700, 2800, 2900, 3000, 3200, 3400, 3500, 3600, 3800, 4000, 4200, 4500, 4800, 5000, 5400, 5600, 6000, 6300, 6800, 7000, 7500, 8000, 8900, 9500, 10000, 12000, 15000, 18500, 22000]

pesos = lambda n: '$' + f'{n:,}'

def vary(r, src, dsts):
    '''Cambia a la vez, en el borrador y en las versiones pulidas, montos, días, cantidades y nombres.'''
    todos = [src] + dsts
    # montos: en el pulido van como $1,500; en el borrador, 1500
    vals = sorted({int(x.replace(',', '')) for d in dsts for x in re.findall(r'\$(\d[\d,]*)', d)}, reverse=True)
    if vals and r.random() < 0.8:
        nuevos = r.sample(MONTOS, len(vals))
        if len(vals) > 1: nuevos.sort(reverse=True)
        for i, v in enumerate(vals):
            todos[0] = re.sub(rf'(?<![\d,]){v}(?!\d|,\d|%)', f'\x01{i}\x02', todos[0])
            for j in range(1, len(todos)): todos[j] = re.sub(rf'\${re.escape(f"{v:,}")}(?![\d,]\d)', f'\x01{i}\x02', todos[j])
        if all(todos[0].count(f'\x01{i}\x02') for i in range(len(vals))):
            todos = [re.sub('\x01(\\d+)\x02', lambda m: (str(nuevos[int(m[1])]) if k == 0 else pesos(nuevos[int(m[1])])), t) for k, t in enumerate(todos)]
        else: todos = [src] + dsts
    # días de la semana
    ds = [d for d in DIAS if re.search(rf'\b{d}\b', todos[0])]
    if ds and all(re.search(rf'\b{d}\b', t) for d in ds for t in todos[1:]) and r.random() < 0.8:
        nd = r.sample(DIAS, len(ds)); m = dict(zip(ds, nd))
        todos = [re.sub(r'\b(' + '|'.join(ds) + r')\b', lambda x: m[x[1]], t) for t in todos]
    # cuántos pagos, partes, días…
    q = re.search(r'\b(' + '|'.join(NUMS) + r') (pagos|partes|quincenas|mensualidades|días|semanas|meses|prórrogas)\b', todos[0])
    if q and all(re.search(rf'\b{q[1]} {q[2]}\b', t) for t in todos[1:]) and r.random() < 0.7:
        n = r.choice(NUMS); todos = [re.sub(rf'\b{q[1]} {q[2]}\b', f'{n} {q[2]}', t) for t in todos]
    # día del mes
    for m in set(re.findall(r'\b(?:día|del|el|días) (\d{1,2})\b', todos[0])):
        if all(re.search(rf'\b{m}\b', t) for t in todos) and r.random() < 0.7:
            n = str(r.randint(1, 30)); todos = [re.sub(rf'(?<![\$\d,]){m}(?!\d|,\d|%)', n, t) for t in todos]; break
    # nombres y tiendas
    for lista in (NOMBRES_M, NOMBRES_F, TIENDAS):
        for nom in lista:
            if re.search(rf'\b{nom}\b', todos[0]) and all(re.search(rf'\b{nom}\b', t) for t in todos[1:]):
                n = r.choice(lista); todos = [re.sub(rf'\b{nom}\b', n, t) for t in todos]; break
    return todos[0], todos[1:]

def teclazo(r, w):
    if len(w) < 4 or not w.isalpha(): return w
    i = r.randrange(1, len(w)); k = r.random()
    if k < 0.3: return w[:i] + w[i + 1:]
    if k < 0.55 and i < len(w) - 1: return w[:i] + w[i + 1] + w[i] + w[i + 2:]
    if k < 0.85: return w[:i] + r.choice(VECINAS.get(w[i].lower(), w[i])) + w[i + 1:]
    return w[:i] + w[i] + w[i:]

def cifras(r, t): return re.sub(r'(?<![\d,$])(\d{4,5}|\d{3})(?!\d|,\d|%)', lambda m: cifra(r, int(m[1])), t)

def ruido(r, t, nivel=None, listo=False):
    '''nivel 0 = casi bien escrito, 1 = normal de celular, 2 = muy mal escrito'''
    if nivel is None: nivel = r.choices([0, 1, 2], [0.2, 0.5, 0.3])[0]
    p = [0.12, 0.3, 0.55][nivel]
    if not listo: t = cifras(r, t)
    if not listo and r.random() < 0.6: t = re.sub(r'\b(' + '|'.join(CIFRA) + r')\b(?= (?:pagos|partes|quincenas|mensualidades|días|semanas|meses))', lambda m: CIFRA[m[1]], t)
    if r.random() < [0.55, 0.92, 0.97][nivel]: t = t.replace('¿', '').replace('¡', '')
    for a in ('por favor', 'nada más'):
        if r.random() < p + 0.15: t = re.sub(rf'\b{a}\b', lambda m: r.choice(ABREV[a]), t, flags=re.I)
    pal = re.split(r'(\W+)', t); out = []
    for w in pal:
        b = w.lower()
        if b in ABREV and r.random() < p: w = r.choice(ABREV[b])
        elif len(b) > 3 and b.isalpha() and r.random() < [0.01, 0.05, 0.14][nivel]:
            a, c = r.choice(FONO); w = re.sub(a, c, w.lower(), count=1)
        elif r.random() < [0.012, 0.035, 0.08][nivel]: w = teclazo(r, w)
        out.append(w)
    t = ''.join(out)
    if r.random() < [0.5, 0.88, 0.96][nivel]: t = t.translate(QUITA)
    if r.random() < [0.35, 0.7, 0.9][nivel]: t = t.replace(', ', ' ')
    if r.random() < [0.3, 0.75, 0.9][nivel]: t = re.sub(r'\.$', '', t)
    if r.random() < [0.1, 0.35, 0.6][nivel]: t = re.sub(r'\. ', r.choice([' ', ', ', ' ']), t)
    if r.random() < [0.05, 0.13, 0.3][nivel]: t = re.sub(r'\?$', '', t)
    elif r.random() < 0.06: t = re.sub(r'\?$', r.choice(['??', ' ?', '???']), t)
    if r.random() < [0.4, 0.75, 0.9][nivel]: t = t.lower() if r.random() < 0.8 else t[:1].lower() + t[1:]
    elif r.random() < 0.04: t = t.upper()
    if nivel == 2 and r.random() < 0.1: t = re.sub(r' (a|de|la|el) ', lambda m: r.choice([' ' + m[1], m[1] + ' ']), t, count=1)
    return re.sub(r'\s+', ' ', t).strip()

def cifra(r, n):
    k = r.random()
    if n in MILES and k < 0.22: return r.choice(MILES[n])
    if k < 0.62: return str(n)
    if k < 0.74: return '$' + str(n)
    if k < 0.84: return f'{n:,}'
    if k < 0.9: return pesos(n)
    return f'{n} pesos' if k < 0.98 else f'{n}$'

if __name__ == '__main__':
    r = random.Random(3)
    for s, d in [('Podríamos dividirlo en dos pagos de 2000.', 'Podemos dividir el monto en dos pagos de $2,000 cada uno para facilitarle el cumplimiento de su compromiso.'), ('Son 2400, 1200 ahorita y 1200 en 15 días.', 'El total es de $2,400: $1,200 en este momento y $1,200 en 15 días.'), ('Mándeme el comprobante cuando lo haga, por favor.', 'En cuanto realice su pago, compártame el comprobante por este medio, por favor.'), ('¿Me puede dar la mitad hoy y la otra mitad el lunes?', '¿Le sería posible cubrir la mitad el día de hoy y la otra mitad el lunes?')]:
        for _ in range(4):
            a, b = vary(r, s, [d]); print(ruido(r, a), ' → ', b[0])
