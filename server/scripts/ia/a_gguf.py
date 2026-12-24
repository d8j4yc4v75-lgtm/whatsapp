# Pasa lo aprendido (PEFT) al formato que usa la app: python a_gguf.py <carpeta> <salida.gguf>
import sys, re, json, numpy as np, gguf
from safetensors.torch import load_file
carpeta, salida = sys.argv[1:3]
cfg = json.load(open(carpeta + '/adapter_config.json')); T = load_file(carpeta + '/adapter_model.safetensors')
w = gguf.GGUFWriter(salida, 'gemma3'); w.add_string('general.type', 'adapter'); w.add_string('adapter.type', 'lora'); w.add_float32('adapter.lora.alpha', float(cfg['lora_alpha']))
w.add_string('general.name', 'pulir'); w.add_string('general.license', 'gemma')
N = {'self_attn.q_proj': 'attn_q', 'self_attn.k_proj': 'attn_k', 'self_attn.v_proj': 'attn_v', 'self_attn.o_proj': 'attn_output', 'mlp.gate_proj': 'ffn_gate', 'mlp.up_proj': 'ffn_up', 'mlp.down_proj': 'ffn_down'}
n = 0
for k, v in sorted(T.items()):
    m = re.search(r'layers\.(\d+)\.(.+)\.lora_([AB])\.weight', k); assert m, k
    w.add_tensor(f'blk.{m[1]}.{N[m[2]]}.weight.lora_{m[3].lower()}', v.float().numpy().astype(np.float16)); n += 1
w.write_header_to_file(); w.write_kv_data_to_file(); w.write_tensors_to_file(); w.close()
import os; print(n, 'tensores', round(os.path.getsize(salida) / 1e6, 1), 'MB')
