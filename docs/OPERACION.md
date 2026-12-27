# Operación

Mesa de Dualidad corre en su propio contenedor, junto a Open Game Master y en la misma dirección, bajo `/dualidad/`. Si se apaga, el otro juego sigue igual: solo deja de verse el selector.

## Piezas

| Qué | Dónde |
|---|---|
| Contenedor | `mesa-dualidad`, escucha en `127.0.0.1:3006` |
| Partidas, personajes y retratos | volumen `mesa-dualidad-datos`, archivo `/datos/mesa.db`; un respaldo diario en `/datos/respaldos` (se guardan 14) |
| Audio ya leído | `/datos/voz`, hasta 300 MB; se puede borrar sin perder nada |
| Ajustes | `despliegue/.env` (copia de `despliegue/.env.ejemplo`), fuera de git |
| Ajustes propios de tu equipo | `despliegue/compose.casa.yml`, opcional y fuera de git: redes, DNS o archivos de clave |

## Ajustes

| Variable | Para qué | Por omisión |
|---|---|---|
| `GAME_URL` | Open Game Master, visto desde el contenedor | `http://host.docker.internal:3005` |
| `LLM_BASE_URL` | Servidor del modelo, compatible con OpenAI | `https://ollama.com/v1` |
| `LLM_MODEL` | Modelo | `deepseek-v4.1-flash:1214` |
| `LLM_API_KEY` | Clave. También se lee de un archivo con `LLM_ENV_FILE` (línea `OPENAI_COMPAT_API_KEY=…`) | |
| `LLM_EFFORT` | Cuánto piensa el DJ: `none`, `low`, `medium`, `high` o `max`. Más bajo contesta antes y gasta menos, y se equivoca más con las reglas | `max` |
| `OPENROUTER_MAX_TOKENS` | Tope de tokens por respuesta; el nombre es del motor. En `max`, preparar una partida gasta más de 20 000 | `65536` |
| `TTS_URL`, `TTS_MODEL`, `TTS_VOICE` | Servidor de voz compatible con Kokoro. Sin él no aparece ningún control de voz | |
| `MESA_PUERTO` | Puerto en tu equipo | `3006` |
| `TZ` | Zona horaria del respaldo diario | |

## La misma dirección para los dos

La página usa la sesión, las ilustraciones y los dados del otro juego, así que ambos deben contestar en el mismo nombre. El proxy manda `/dualidad*` a este contenedor y lo demás a Open Game Master, sin retener la respuesta (el DJ escribe en vivo). Ejemplo para Caddy en `despliegue/caddy.caddyfile`.

## Selector en el inicio de Open Game Master

Aquí el selector ya viene. Para que aparezca también del otro lado, `despliegue/parche-juegos/parche.mjs` agrega `/dualidad/selector.js` a sus páginas al arrancar. Está probado con la imagen 0.50.1; si no reconoce la versión, avisa y deja el juego como estaba. En el `docker-compose.override.yml` de Open Game Master:

```yaml
services:
  open-dungeon-master:
    volumes:
      - /ruta/a/mesa-dualidad/despliegue/parche-juegos:/odm-juegos:ro
    command: sh -c "node /odm-juegos/parche.mjs; exec node server.js"
```

Para quitarlo, borra esas líneas y recrea el contenedor.

## Órdenes

```bash
npm run check && npm run lint && npm test      # antes de desplegar
npm run build                                  # compila la página a dist/
despliegue/despliega.sh                        # imagen, respaldo, arranque y prueba de salud
docker logs -f --tail 50 mesa-dualidad
docker stop mesa-dualidad
```

`despliega.sh` guarda la imagen anterior como `mesa-dualidad:previa` y vuelve a ella si la nueva no contesta en un minuto.

## Restaurar un respaldo

Hay uno diario y uno antes de cada despliegue.

```bash
docker stop mesa-dualidad
docker run --rm -v mesa-dualidad-datos:/datos node:24-slim ls -lt /datos/respaldos
docker run --rm -u node -v mesa-dualidad-datos:/datos node:24-slim sh -c \
  'cp /datos/respaldos/mesa-AAAA-MM-DD.db /datos/mesa.db && rm -f /datos/mesa.db-wal /datos/mesa.db-shm'
docker start mesa-dualidad
```

## Actualizar las piezas de Open Game Master

`motor/` es un submódulo fijado a un commit, con solo los archivos que se usan (`motor.lista`). Para moverlo a uno nuevo:

```bash
git -C motor fetch --depth 1 origin mi-version && git -C motor checkout --detach FETCH_HEAD
npm run motor:lista && npm run check && npm test && npm run build
git add motor motor.lista && git commit
```

## Probar sin tocar nada real

```bash
npm run maqueta                     # la página con partidas de muestra, sin cuenta ni modelo
node --import ./src/puertos/registro.mjs tools/ensayo.ts --jugadas 6    # el DJ con el modelo real, partida desechable
```

## Contenido y traducción

`tools/convertir.ts` arma `content/base.json` desde `fuentes/` y `tools/traducir.ts` llena `content/es.json` (guarda lo hecho, se puede repetir). `npm run validar` revisa ambos. Para corregir una traducción basta editar `content/es.json` por id. Los textos que recibe el DJ están en `src/gm/prompts/*.md`. De dónde sale todo: [FUENTES.md](FUENTES.md).
