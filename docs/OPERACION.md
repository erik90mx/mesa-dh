# Operación

Mesa DH corre en su propio contenedor, junto a Open Game Master y en la misma dirección, bajo `/dh/`. Si se apaga, el otro juego sigue igual: solo deja de verse el selector.

## Piezas

| Qué | Dónde |
|---|---|
| Contenedor | `mesa-dh`, escucha en `127.0.0.1:3006` |
| Partidas, personajes y retratos | volumen `mesa-dh-datos`, archivo `/datos/mesa.db`; un respaldo diario en `/datos/respaldos` (se guardan 14) |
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

La página usa la sesión, las ilustraciones y los dados del otro juego, así que ambos deben contestar en el mismo nombre. El proxy manda `/dh*` a este contenedor y lo demás a Open Game Master, sin retener la respuesta (el DJ escribe en vivo). Ejemplo para Caddy en `despliegue/caddy.caddyfile`.

## Selector en el inicio de Open Game Master

Aquí el selector ya viene. Para que aparezca también del otro lado, `despliegue/parche-juegos/parche.mjs` agrega `/dh/selector.js` a sus páginas al arrancar. Está probado con la imagen 0.50.1; si no reconoce la versión, avisa y deja el juego como estaba. En el `docker-compose.override.yml` de Open Game Master:

```yaml
services:
  open-dungeon-master:
    volumes:
      - /ruta/a/mesa-dh/despliegue/parche-juegos:/odm-juegos:ro
    command: sh -c "node /odm-juegos/parche.mjs; exec node server.js"
```

Para quitarlo, borra esas líneas y recrea el contenedor.

## Una sola configuración

El Panel y los Ajustes son los mismos en los dos juegos. Para que lo que se elige ahí (modelo, voz, permisos) valga también en DH, y para que sus novedades lleguen a la misma campana, los dos contenedores comparten una carpeta privada con un socket. Nada se abre a la red.

```bash
mkdir -m 700 /ruta/privada/puente      # del mismo usuario que corre los contenedores (1000)
```

En el compose de Open Game Master:

```yaml
services:
  open-dungeon-master:
    environment:
      ODM_PUENTE: /run/odm-puente/odm.sock
    volumes:
      - /ruta/a/mesa-dh/despliegue/parche-juegos:/odm-juegos:ro
      - /ruta/a/mesa-dh/despliegue/puente:/odm-puente:ro
      - /ruta/privada/puente:/run/odm-puente
    command: ["sh", "-c", "node /odm-juegos/parche.mjs; node --check /odm-puente/puente.mjs && set -- --import /odm-puente/puente.mjs; exec node \"$$@\" server.js"]
```

En `despliegue/compose.casa.yml` de este lado:

```yaml
services:
  mesa-dh:
    environment:
      ODM_PUENTE: /run/odm-puente/odm.sock
    volumes:
      - /ruta/privada/puente:/run/odm-puente:ro
```

`docker logs open-dungeon-master | grep puente` dice si quedó abierto. Por esa carpeta pasan las claves de IA y voz: que nadie más la lea.

Sin puente, DH usa las variables `LLM_*` y `TTS_*` de la tabla de arriba y no manda novedades; todo lo demás funciona. Con puente, esas variables solo valen mientras Open Game Master no conteste.

| Compartido | De cada juego |
|---|---|
| Cuenta, foto, contraseña, amigos, bloqueos | Partidas y personajes |
| Novedades de la campana | Tema de color y letras |
| Modelo de texto y auxiliar, creatividad, claves | Reglas y su libro |
| Voz del DJ y dictado | Respaldos: el del Panel guarda solo D&D; DH guarda los suyos |
| Quién puede crear partidas y usar IA de pago | Imágenes, sonido ambiente, chat de voz y agentes: solo D&D |
| Tamaño de letra y movimiento (en cada aparato) | |

## Órdenes

```bash
npm run check && npm run lint && npm test      # antes de desplegar
npm run build                                  # compila la página a dist/
despliegue/despliega.sh                        # imagen, respaldo, arranque y prueba de salud
docker logs -f --tail 50 mesa-dh
docker stop mesa-dh
```

`despliega.sh` guarda la imagen anterior como `mesa-dh:previa` y vuelve a ella si la nueva no contesta en un minuto.

## Restaurar un respaldo

Hay uno diario y uno antes de cada despliegue.

```bash
docker stop mesa-dh
docker run --rm -v mesa-dh-datos:/datos node:24-slim ls -lt /datos/respaldos
docker run --rm -u node -v mesa-dh-datos:/datos node:24-slim sh -c \
  'cp /datos/respaldos/mesa-AAAA-MM-DD.db /datos/mesa.db && rm -f /datos/mesa.db-wal /datos/mesa.db-shm'
docker start mesa-dh
```

## Actualizar las piezas de Open Game Master

`motor/` es un submódulo fijado a un commit, con solo los archivos que se usan (`motor.lista`). Para moverlo a uno nuevo:

```bash
git -C motor fetch --depth 1 origin mi-version && git -C motor checkout --detach FETCH_HEAD
npm run motor:lista && npm run check && npm test && npm run build
git add motor motor.lista && git commit
```

## Dentro del proyecto original

La rama `dh` de [la copia de Open Game Master](https://github.com/erik90mx/open-game-master/tree/dh) trae este juego en una carpeta `dh/`, sin submódulo: usa las piezas de `../src`. Esa carpeta no se edita allá; se escribe desde aquí:

```bash
node tools/original/exporta.mjs <carpeta de Open Game Master>
cd <carpeta de Open Game Master>/dh && npm install && npm run content && npm run check && npm run lint && npm test && npm run build
```

- Solo viajan archivos que git ya conoce: hay que guardar los cambios antes de exportar.
- Las reglas no viajan, por su licencia. `npm run content` las baja de este repositorio, en el commit y con el SHA-256 que anota `content/fuente.json`; por eso los cambios de `content/` se suben aquí antes de exportar.
- Lo que allá es distinto está en `tools/original/cambios.mjs` (texto exacto y cuántas veces aparece; si no calza, la exportación se detiene) y en `tools/original/extra/` (presentación, créditos y `.gitignore` de esa carpeta).

## Probar sin tocar nada real

```bash
npm run maqueta                     # la página con partidas de muestra, sin cuenta ni modelo
node --import ./src/puertos/registro.mjs tools/ensayo.ts --jugadas 6    # el DJ con el modelo real, partida desechable
```

## Contenido y traducción

`tools/convertir.ts` arma `content/base.json` desde `fuentes/` y `tools/traducir.ts` llena `content/es.json` (guarda lo hecho, se puede repetir). `npm run validar` revisa ambos. Para corregir una traducción basta editar `content/es.json` por id. Los textos que recibe el DJ están en `src/gm/prompts/*.md`. De dónde sale todo: [FUENTES.md](FUENTES.md).
