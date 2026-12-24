# Frases comunes ya bien escritas (Tatoeba, CC BY 2.0 FR), para que también sepa dejar igual lo que está bien → general-corrige.txt y general-pule.txt
# Antes: descargar tatoeba/es.parquet (Hugging Face, frases en español de Tatoeba)
import pyarrow.parquet as pq, re, random
t = pq.read_table('tatoeba/es.parquet'); S = sorted({x for x in t.column('non_english').to_pylist() if x and 12 < len(x) < 95 and '\n' not in x and re.match(r'^[¿¡A-ZÁÉÍÓÚÑ]', x) and x[-1] in '.?!'})
r = random.Random(9); r.shuffle(S)
ESP = re.compile(r'\b(vosotr\w+|os|vuestr\w+|\w+(áis|éis|ís|asteis|isteis)|vos|sos|tenés|coger\w*|cog\w+|ordenador\w*|polla|follar|sexo|puta|matar\w*|suicid\w*|Hitler|nazi)\b', re.I)
TU = re.compile(r"\b(tú|te|ti|tu|tus|contigo|\w+(aste|iste|aras|ieras|arías|erías|irías)|eres|estás|has|haces|tienes|puedes|quieres|sabes|vas|dices|ves|crees|debes|necesitas|piensas|hablas|trabajas|vives|sientes|conoces|comes|bebes|lees|escribes|entiendes|gustas|\w{3,}(ás|és)|di|haz|ven|pon|sal|sé|ten|mira|oye|dime|dame|deja|espera|toma|abre|cierra|come|habla|escucha|ayuda|ayúdame|llámame|\w+(ate|ete|ame|eme|alo|elo|ala|ela))\b", re.I)
A = [s for s in S if not ESP.search(s) and len(re.findall('Tom|Mary|María', s)) == 0]
B = [s for s in A if not TU.search(s)]
print(len(A), len(B)); print(B[:8]); open('general-corrige.txt', 'w', encoding='utf8').write('\n'.join(A[:9000])); open('general-pule.txt', 'w', encoding='utf8').write('\n'.join(B[-6000:]))
