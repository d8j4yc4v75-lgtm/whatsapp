# Respuestas de clientes con faltas, saludos y mezclas → clientes.jsonl
import random, json, re
from ruido import ruido, vary, DIAS
r = random.Random(11)
ORDEN = ['queja', 'baja', 'equivocado', 'se_niega', 'pagado', 'promesa', 'sin_dinero', 'datos_pago', 'negociar', 'saldo', 'molesto', '-']
fr = []
for l in open('datos/clientes.txt', encoding='utf8'):
    if l[0] == '#': continue
    p = l.strip().split(' | '); fr += [(p[0], x) for x in p[1:]]
ANTES = ['buenas tardes', 'buenos días', 'hola', 'buenas', 'hola buenas tardes', 'oiga', 'oiga señorita', 'disculpe', 'joven', 'señorita', 'licenciado', 'mire', 'pues', 'bueno', 'ok', 'sí', 'fíjese que', 'es que', 'la verdad', 'ay', 'no', 'ah ok', 'pero', 'y', 'amigo', 'hola buen día']
DESP = ['gracias', 'por favor', 'ok', 'joven', 'señorita', 'señor', 'disculpe', 'saludos', 'sí', 'ok gracias', 'porfa', 'muchas gracias', 'licenciada', 'por fis', 'va', 'eh']
dias = lambda t: re.sub(r'\b(lunes|martes|miércoles|jueves|viernes|sábado|domingo)\b', lambda m: r.choice(DIAS + ['domingo']), t) if r.random() < .6 else t
nums = lambda t: re.sub(r'\b\d{3,5}\b', lambda m: str(r.choice([100, 150, 200, 250, 300, 350, 400, 500, 600, 700, 800, 900, 1000, 1200, 1500, 1800, 2000, 2500, 3000, 4000, 5000])), t)
def una(i, t):
    t = nums(dias(t)); k = r.random()
    if k < .16: t = r.choice(ANTES) + r.choice([' ', ', ']) + t[:1].lower() + t[1:]
    elif k < .28: t = t.rstrip('?') + ' ' + r.choice(DESP)
    elif k < .34: t = r.choice(ANTES) + ' ' + t[:1].lower() + t[1:] + ' ' + r.choice(DESP)
    return t
otras = [t for i, t in fr if i == '-' and len(t) > 12]
sal = []
for i, t in fr:
    sal.append((i, t))
    for _ in range(12 if i != '-' else 9): sal.append((i, ruido(r, una(i, t))))
for _ in range(2500):   # dos ideas en el mismo mensaje: manda la más delicada
    a, b = r.choice(fr), r.choice(fr)
    if a[0] == '-' and b[0] == '-' and r.random() < .5: continue
    i = min(a[0], b[0], key=ORDEN.index)
    if {'pagado', 'promesa'} <= {a[0], b[0]} or {'pagado', 'sin_dinero'} <= {a[0], b[0]} or {'pagado', 'se_niega'} <= {a[0], b[0]}: continue
    sal.append((i, ruido(r, a[1] + r.choice([' ', ', ', '. ', ' y ', ' pero ']) + b[1])))
neu = [l.strip() for l in open('general-corrige.txt', encoding='utf8')]; r.shuffle(neu)
for t in neu[:7000]: sal.append(('-', t if r.random() < .3 else ruido(r, t if r.random() < .8 else una('-', t))))
for t in neu[7000:8500]:   # una frase cualquiera junto a una que sí importa
    a = r.choice(fr)
    if a[0] != '-': b = [t, a[1]]; r.shuffle(b); sal.append((a[0], ruido(r, b[0] + r.choice(['. ', ', ', ' ']) + b[1])))
r.shuffle(sal)
open('clientes.jsonl', 'w', encoding='utf8').write('\n'.join(json.dumps(x, ensure_ascii=False) for x in sal)); print(len(sal))
