# Avisos

**Modelo.** La IA usa Gemma 3 1B. Gemma is provided under and subject to the Gemma Terms of Use found at https://ai.google.dev/gemma/terms

Cambios hechos al modelo original:

- `pulir.gguf` es un ajuste propio (LoRA) entrenado para pulir mensajes de cobranza en español de México. Es un derivado de Gemma.
- `prepara.mjs` descarga el archivo publicado y le quita las piezas del vocabulario que no se usan en español (`piezas.bin` es la lista de las que se quedan). Los pesos no cambian.

El uso debe respetar también la política de usos prohibidos: https://ai.google.dev/gemma/prohibited_use_policy

**Motor.** `node-llama-cpp` y `llama.cpp`, licencia MIT.
