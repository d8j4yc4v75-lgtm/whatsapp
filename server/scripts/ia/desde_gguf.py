# python desde_gguf.py <base HF> <modelo.gguf> <salida>: la misma base, pero con los pesos comprimidos que de verdad usa la app
import sys, shutil, os, numpy as np, torch
from gguf import GGUFReader, quants
from safetensors.torch import load_file, save_file
base, g, sal = sys.argv[1:4]
T = {t.name: t for t in GGUFReader(g).tensors}
N = {'attn_q': 'self_attn.q_proj', 'attn_k': 'self_attn.k_proj', 'attn_v': 'self_attn.v_proj', 'attn_output': 'self_attn.o_proj', 'attn_q_norm': 'self_attn.q_norm', 'attn_k_norm': 'self_attn.k_norm', 'ffn_gate': 'mlp.gate_proj', 'ffn_up': 'mlp.up_proj', 'ffn_down': 'mlp.down_proj', 'attn_norm': 'input_layernorm', 'post_attention_norm': 'post_attention_layernorm', 'ffn_norm': 'pre_feedforward_layernorm', 'post_ffw_norm': 'post_feedforward_layernorm'}
W = load_file(base + '/model.safetensors'); hecho = 0; tipos = {}
def nombre(n):
    if n == 'token_embd.weight': return 'model.embed_tokens.weight'
    if n == 'output_norm.weight': return 'model.norm.weight'
    if n.startswith('blk.'): _, i, k, _ = n.split('.'); return f'model.layers.{i}.{N[k]}.weight'
peor = []
for n, t in T.items():
    k = nombre(n)
    if not k or k not in W: print('sin pareja:', n, k); continue
    a = torch.from_numpy(np.array(quants.dequantize(t.data, t.tensor_type), dtype=np.float32)).reshape(W[k].shape if len(W[k].shape) > 1 else -1)
    if 'norm' in k: a = a - 1
    b = W[k].float(); n0 = min(len(a), len(b)); c = torch.nn.functional.cosine_similarity(a[:n0].flatten(), b[:n0].flatten(), dim=0).item(); peor.append((c, k)); tipos[t.tensor_type.name] = tipos.get(t.tensor_type.name, 0) + 1
    W[k] = a.to(torch.bfloat16).contiguous(); hecho += 1
print('tensores', hecho, 'de', len(W), tipos, 'menor parecido', sorted(peor)[:6])
os.makedirs(sal, exist_ok=True)
for f in os.listdir(base):
    if f != 'model.safetensors': shutil.copy(f'{base}/{f}', sal)
save_file(W, sal + '/model.safetensors', metadata={'format': 'pt'})
