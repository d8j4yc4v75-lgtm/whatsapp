# Enseña al modelo a pulir con los ejemplos de src/datos: python entrenar.py <modelo> <salida> <pasadas> <r> <lr> [lote]
import sys, time, random, re, math, json, torch
from transformers import AutoModelForCausalLM, AutoTokenizer
from peft import LoraConfig, get_peft_model
from ruido import vary, ruido, cifras
base, salida, PAS, R, LR = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), float(sys.argv[5]); LOTE = int(sys.argv[6]) if len(sys.argv) > 6 and sys.argv[6].isdigit() else 16
DESDE = int(__import__('os').environ.get('DESDE', 0)); HILOS = int(__import__('os').environ.get('HILOS', 4)); torch.set_num_threads(HILOS); torch.manual_seed(7); r = random.Random(7)
PIDE = {'usted': 'Pule este mensaje, de usted:\n', 'tu': 'Pule este mensaje, de tú:\n', 'corrige': 'Corrige la ortografía:\n'}
pares = []   # (borrador, {trato: pulido}, trato propio)
for f in ['../../src/datos/frases-usted.txt']:
    for l in open(f, encoding='utf8'):
        l = l.strip()
        if l and l[0] != '#': a, b = l.split(' | '); pares.append((a, {'usted': b}))
for f in ['../../src/datos/frases-tu.txt']:
    for l in open(f, encoding='utf8'):
        l = l.strip()
        if l and l[0] != '#': a, t, u = l.split(' | '); pares.append((a, {'tu': t, 'usted': u}))
# NUEVAS=20,5: las últimas 20 frases de usted y 5 de tú son recién escritas y se repasan tres veces (con ADAPTADOR=<lo ya aprendido> basta una pasada)
nu, nt = (int(x) for x in (__import__('os').environ.get('NUEVAS', '0') + ',0').split(',')[:2]); U = [p for p in pares if 'tu' not in p[1]]; T = [p for p in pares if 'tu' in p[1]]; nuevos = (U[-nu:] if nu else []) + (T[-nt:] if nt else [])
print(len(pares), 'ejemplos')
SAL = [('Hola', 'Hola.'), ('Hola', 'Hola.'), ('Hola buen día', 'Hola, buen día.'), ('Buenos días', 'Buenos días.'), ('Buen día', 'Buen día.'), ('Buenas tardes', 'Buenas tardes.'), ('Buenas tardes', 'Buenas tardes.'), ('Hola buenas tardes', 'Hola, buenas tardes.'), ('Buenas noches', 'Buenas noches.'), ('Buenas', 'Buen día.')]
PRE = ['oiga ', 'oiga ', 'pues ', 'bueno ', 'mire ', 'fíjese que ', 'ok ', 'este ', 'es que ']; PRE_TU = ['oye ', 'oye ', 'pues ', 'bueno ', 'mira ', 'fíjate que ', 'ok ']
baja = lambda t: t[:1].lower() + t[1:] if not re.match(r'¿?[A-ZÁÉÍÓÚ]{2}', t) else t
def ejemplo(p):
    a, d = p; trato = r.choice(list(d)) if len(d) > 1 and r.random() < 0.55 else list(d)[0]
    b = d[trato]
    if r.random() < 0.06 and len(b) > 25:   # ya venía bien escrito: se queda igual
        _, [b] = vary(r, a, [b]); s = b
        if r.random() < 0.5: s = ruido(r, b, 0)
        return trato, s, b
    a, [b] = vary(r, a, [b])
    k = r.random()
    if k < 0.2:   # dos ideas en el mismo mensaje
        for _ in range(6):
            q = r.choice(pares)
            if trato in q[1] and q[0] != p[0] and len(q[0]) + len(a) < 170 and not re.match(r'(hola|buen[oa]s|buen día)', q[0], re.I): break
        else: q = None
        if q:
            a2, [b2] = vary(r, q[0], [q[1][trato]])
            if not ('al pendiente' in b and 'al pendiente' in b2) and not ('uchas gracias' in b and 'uchas gracias' in b2):
                a = a + ' ' + a2; b = b + ' ' + b2
    elif k < 0.3 and not re.match(r'(hola|buen)', a, re.I):
        s, t = r.choice(SAL); a = s + (', ' if r.random() < 0.6 else ' ') + baja(a); b = t + ' ' + b
    elif k < 0.42 and len(a) > 18: a = r.choice(PRE_TU if 'tu' in d else PRE) + baja(a)
    return trato, ruido(r, a), b
GC = [l.strip() for l in open('general-corrige.txt', encoding='utf8')]; GP = [l.strip() for l in open('general-pule.txt', encoding='utf8')]
def corrige():   # la misma frase, solo bien escrita
    if r.random() < 0.5: b = r.choice(GC)
    else:
        a, d = r.choice(pares); b, _ = vary(r, a, list(d.values()))
        if r.random() < 0.25: b += ' ' + r.choice(pares)[0]
        elif r.random() < 0.15 and not re.match(r'(hola|buen)', b, re.I): b = r.choice(SAL)[1][:-1] + ', ' + baja(b)
        b = cifras(r, b)
    return 'corrige', ruido(r, b, listo=True), b
def igual():   # nada que mejorar: se queda como está
    b = r.choice(GP); return r.choice(['usted', 'usted', 'tu']), ruido(r, b), b
def vuelta():
    if nuevos: return [ejemplo(p) for p in r.sample(pares, int(len(pares) * 0.7)) + nuevos * 3] + [corrige() for _ in range(400)] + [igual() for _ in range(150)]
    return [ejemplo(p) for p in pares] + [corrige() for _ in range(620)] + [igual() for _ in range(230)]
tok = AutoTokenizer.from_pretrained(base)
def fila(trato, a, b):
    x = tok('<bos><start_of_turn>user\n' + PIDE[trato] + a + '<end_of_turn>\n<start_of_turn>model\n', add_special_tokens=False)['input_ids']; y = tok(b + '<end_of_turn>', add_special_tokens=False)['input_ids']
    return x + y, [-100] * len(x) + y
if '--ver' in sys.argv:
    for x in r.sample(vuelta(), 40): print(x[0], '·', ' → '.join(x[1:]))
    sys.exit()
m = AutoModelForCausalLM.from_pretrained(base, dtype=torch.bfloat16, attn_implementation='sdpa'); m.config.use_cache = False
ADAPTADOR = __import__('os').environ.get('ADAPTADOR')   # seguir enseñándole a uno ya empezado
if ADAPTADOR: from peft import PeftModel; m = PeftModel.from_pretrained(m, ADAPTADOR, is_trainable=True)
else: m = get_peft_model(m, LoraConfig(r=R, lora_alpha=R * 2, lora_dropout=0.05, target_modules=['q_proj', 'k_proj', 'v_proj', 'o_proj', 'gate_proj', 'up_proj', 'down_proj'], layers_to_transform=list(range(DESDE, m.config.num_hidden_layers)), task_type='CAUSAL_LM'))
for p in m.parameters():
    if p.requires_grad: p.data = p.data.float()
par = [p for p in m.parameters() if p.requires_grad]; opt = torch.optim.AdamW(par, lr=LR, weight_decay=0.01)
total = PAS * (len(vuelta()) // LOTE); paso = 0; t0 = time.time(); suma = 0; print(total, 'pasos', flush=True)
def lr(p): return min(1, (p + 1) / 20) * (0.05 + 0.95 * 0.5 * (1 + math.cos(math.pi * p / total)))
m.train()
for e in range(PAS):
    filas = [fila(*x) for x in vuelta()]; filas.sort(key=lambda f: len(f[0]) + r.random() * 12); lotes = [filas[i:i + LOTE] for i in range(0, len(filas) - LOTE + 1, LOTE)]; r.shuffle(lotes)
    for l in lotes:
        n = max(len(x) for x, _ in l); x = torch.tensor([a + [0] * (n - len(a)) for a, _ in l]); y = torch.tensor([b + [-100] * (n - len(b)) for _, b in l]); at = torch.tensor([[1] * len(a) + [0] * (n - len(a)) for a, _ in l])
        # solo se calculan las salidas que cuentan (el vocabulario es enorme)
        with torch.autocast('cpu', dtype=torch.bfloat16):
            h = m.base_model.model.model(input_ids=x, attention_mask=at).last_hidden_state[:, :-1]; yy = y[:, 1:]; k = yy != -100; logits = m.base_model.model.lm_head(h[k])
        loss = torch.nn.functional.cross_entropy(logits.float(), yy[k]); loss.backward()
        torch.nn.utils.clip_grad_norm_(par, 1.0)
        for g in opt.param_groups: g['lr'] = LR * lr(paso)
        opt.step(); opt.zero_grad(set_to_none=True); paso += 1; suma += loss.item()
        if paso % 20 == 0: print(f'{paso}/{total} pérdida {suma / 20:.3f} · {(time.time() - t0) / paso:.2f} s/paso', flush=True); suma = 0
    m.save_pretrained(f'{salida}-{e + 1}')
print('listo', round((time.time() - t0) / 60, 1), 'min')
