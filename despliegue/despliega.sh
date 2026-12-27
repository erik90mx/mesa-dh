#!/usr/bin/env bash
# Construye la imagen local, respalda la base, levanta el contenedor y prueba
# la salud. Si la versión nueva no contesta, vuelve a :previa. Nunca toca el volumen.
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION="$(node -p "JSON.parse(require('node:fs').readFileSync('package.json', 'utf8')).version")"
export VERSION
IMAGE="mesa-dualidad:${VERSION}"
PREVIA="mesa-dualidad:previa"
COMPOSE=(docker compose -f despliegue/compose.yml)
if [ -f despliegue/compose.casa.yml ]; then
  COMPOSE+=(-f despliegue/compose.casa.yml)
fi

if [ ! -d motor/src ] || [ -z "$(find motor/src -type f -print -quit)" ]; then
  echo "Falta motor/: corre npm run motor" >&2
  exit 1
fi

# La web se sirve ya compilada; un dist viejo dejaría la imagen con otra versión.
INDEX="dist/web/index.html"
if [ ! -f "$INDEX" ] && [ -f "dist/index.html" ]; then INDEX="dist/index.html"; fi
if [ ! -f "$INDEX" ] || [ -n "$(find src/web motor -newer "$INDEX" -print -quit)" ]; then
  echo "dist/index.html falta o es más viejo que src/web o motor: corre npm run build" >&2
  exit 1
fi

# Aparta la imagen que corre como :previa antes de construir: al reusar la
# etiqueta, Docker borra la vieja y ya no habría a qué volver.
ACTUAL="$(docker inspect --format '{{.Config.Image}}' mesa-dualidad 2>/dev/null || true)"
if [ -n "$ACTUAL" ] && docker image inspect "$ACTUAL" >/dev/null 2>&1; then
  docker tag "$ACTUAL" "$PREVIA"
fi

docker build -f despliegue/Dockerfile -t "$IMAGE" .

# Respaldo en caliente con la API de backup de node:sqlite, antes de cambiar nada.
if docker inspect mesa-dualidad >/dev/null 2>&1; then
  docker exec mesa-dualidad node -e '
const fs = require("node:fs");
const { DatabaseSync, backup } = require("node:sqlite");
const origen = "/datos/mesa.db";
const destino = process.argv[1];
fs.mkdirSync("/datos/respaldos", { recursive: true });
if (!fs.existsSync(origen)) process.exit(0);
const db = new DatabaseSync(origen, { readOnly: true });
backup(db, destino).then(() => db.close()).catch((err) => { console.error(err); process.exit(1); });
' "/datos/respaldos/antes-de-${VERSION}.db"
fi

"${COMPOSE[@]}" up -d --no-build --pull never

URL="http://$("${COMPOSE[@]}" port mesa-dualidad 3006)/dualidad/api/health"

saludable() {
  curl -fsS --max-time 3 "$URL" >/dev/null 2>&1
}

for _ in $(seq 1 60); do
  if saludable; then
    echo "Mesa de Dualidad ${VERSION} arriba en ${URL}"
    exit 0
  fi
  sleep 1
done

echo "La versión ${VERSION} no respondió en 60 s en ${URL}" >&2
if docker image inspect "$PREVIA" >/dev/null 2>&1; then
  docker tag "$PREVIA" "$IMAGE"
  "${COMPOSE[@]}" up -d --no-build --pull never --force-recreate
fi
exit 1
