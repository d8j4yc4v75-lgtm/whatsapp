# → palabras.txt (copiar a src/datos). Lista de palabras del español (por frecuencia) + las de cobranza que salen en los ejemplos escritos a mano
import re, glob, collections
from wordfreq import top_n_list, zipf_frequency
LET = re.compile(r'^[a-zñáéíóúü]+$'); quita = str.maketrans('áéíóúü', 'aeiouu')
dom = collections.Counter()
for f in glob.glob('datos/*.txt') + glob.glob('../../src/datos/frases-*.txt'):
    for l in open(f, encoding='utf8'):
        if l[0] == '#': continue
        for w in re.findall(r'[a-zñáéíóúü]+', l.lower()): dom[w] += 1
print('de los ejemplos:', len(dom))
L = [w for w in top_n_list('es', 60000) if LET.match(w) and (len(w) > 2 or zipf_frequency(w, 'es') > 5) and zipf_frequency(w, 'es') >= 3.05]
print('frecuentes:', len(L))
en = lambda w: zipf_frequency(w, 'en')
out = []; fuera = []
for w in L:
    z = zipf_frequency(w, 'es')
    if w in dom: continue
    # inglés colado: mucho más común en inglés que en español
    if en(w) - z > 1.1 and not re.search('[ñáéíóú]', w): fuera.append(w); continue
    out.append((w, z))
print('inglés fuera:', len(fuera), fuera[:60])
# sin acento cuando la forma con acento es mucho más común → es falta, no palabra
ac = collections.defaultdict(list)
for w, z in out + [(w, max(zipf_frequency(w, 'es'), 3)) for w in dom]: ac[w.translate(quita)].append((z, w))
mal = {w for w, z in out if w == w.translate(quita) and any(x != w and zx - z > 0.75 for zx, x in ac[w])}
print('sin acento quitadas:', len(mal), sorted(mal)[:40])
ch = [w for w, z in out if w not in mal and (len(w) > 3 or z > 4.3)]
# Verbos menos usados: de ellos sirven todas sus formas («agendar» → agendé, agendaría, agéndelo)
MANO = 'agendar reagendar laborar turnar condonar adeudar finiquitar bonificar refinanciar reprogramar endeudar embargar domiciliar prorrogar descontar apurar redepositar reenviar reimprimir recalendarizar calendarizar textear wasapear whatsappear chambear rentar empeñar mochar aventar jalar titubear'.split()
hay = set(dom) | set(ch); z = lambda w: zipf_frequency(w, 'es')
def verbo(w):
    s = w[:-2]; g, p = (s + 'ando', s + 'ado') if w.endswith('ar') else (s + 'iendo', s + 'ido')
    return z(g) >= 1.7 and z(p) >= 1.7 and en(w) - z(w) < 0.6
mas = [w for w in top_n_list('es', 200000) if re.match(r'^[a-zñ]{3,}[aei]r$', w) and w not in ('hechar', 'trasmitir', 'desepcionar') and z(w) >= 1.9 and verbo(w)]
verbos = [w for w in dict.fromkeys(MANO + mas) if w not in hay]
open('palabras.txt', 'w', encoding='utf8').write(' '.join(sorted(dom, key=lambda w: (-dom[w], w))) + '\n' + ' '.join(ch) + '\n' + ' '.join(verbos) + '\n')
import os; print(len(ch), os.path.getsize('palabras.txt'))
