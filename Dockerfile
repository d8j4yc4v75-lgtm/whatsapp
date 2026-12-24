FROM node:22-bookworm-slim

# ffmpeg convierte notas de voz y videos al formato de WhatsApp (y con la fuente DejaVu dibuja las tarjetas del calentamiento);
# python3, make y g++ compilan better-sqlite3 cuando no hay binario precompilado
RUN apt-get update \
	&& apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core ca-certificates python3 make g++ \
	&& rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev
# La IA propia: su motor y el modelo, que se descarga y se recorta una sola vez (esta capa se guarda entre versiones).
# Si algo fallara aquí, la app funciona igual con las correcciones y frases al instante, y el modelo se vuelve a intentar ya corriendo
COPY server/ia/package.json server/ia/package-lock.json server/ia/prepara.mjs server/ia/piezas.bin server/ia/modelo.json ./ia/
RUN cd ia && ( (npm ci --omit=optional --ignore-scripts && node prepara.mjs) || echo "La IA se termina de preparar después")
COPY server/ ./

# Sesiones, mensajes y archivos; en Railway se monta aquí un volumen
ENV DATA_DIR=/data
ENV NODE_ENV=production
# Menos memoria desperdiciada por el administrador de memoria de Linux (glibc) con muchos hilos
ENV MALLOC_ARENA_MAX=2
EXPOSE 3000
CMD ["node", "src/index.js"]
