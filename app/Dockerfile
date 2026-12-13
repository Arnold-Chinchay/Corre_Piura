# 1) Imagen base: Node.js 24 sobre Alpine Linux (pequeña y segura)
FROM node:24-alpine

# 2) Carpeta de trabajo dentro del contenedor
WORKDIR /app

# 3) Copiamos primero solo las dependencias para aprovechar la caché de capas
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# 4) Copiamos el resto del código
COPY server.js leaderboard.js ./
COPY public ./public
RUN mkdir -p .data && chown node:node .data

# 5) Variables de entorno por defecto
ENV NODE_ENV=production \
    PORT=3000 \
    APP_VERSION=v2.1

# 6) Puerto en el que escucha la app (documentación)
EXPOSE 3000

# 7) No correr como root
USER node

# 8) Health check del contenedor (Docker lo usa localmente)
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:3000/health || exit 1

# 9) Comando que arranca la aplicación
CMD ["node", "server.js"]
