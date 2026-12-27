FROM node:24-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

FROM node:24-slim AS final
LABEL org.opencontainers.image.title="Mesa de Dualidad" \
      org.opencontainers.image.source="https://github.com/erik90mx/mesa-dualidad" \
      org.opencontainers.image.licenses="MIT AND LicenseRef-DPCGL"
WORKDIR /app
ENV NODE_ENV=production \
    DATA_DIR=/datos
COPY --from=deps /app/node_modules ./node_modules
COPY package.json tsconfig.json ./
COPY LICENSE NOTICE.md ./
COPY src ./src
COPY motor ./motor
COPY content ./content
COPY dist ./dist
COPY public/selector.js ./public/selector.js
RUN mkdir -p /datos && chown -R node:node /datos
USER node
EXPOSE 3006
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3006)+'/dualidad/api/health').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--import", "./src/puertos/registro.mjs", "src/server/main.ts"]
