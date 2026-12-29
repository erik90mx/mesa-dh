# Mesa DH

Mesa de rol con DJ de IA, **compatible con Daggerheart™**, en siete idiomas: español, inglés, francés, alemán, chino simplificado, turco y ruso. Creas tu personaje, juntas a tu grupo y el DJ narra; las reglas, los dados y el daño los lleva el programa, no el modelo.

Vive junto a [Open Game Master](https://github.com/Lebbitheplow/open-game-master): misma dirección, misma cuenta, mismos ajustes, y en el inicio eliges qué jugar.

> *English:* a virtual table with an AI game master, compatible with Daggerheart™, in seven languages, English included. It runs next to an Open Game Master server, shares its accounts, AI, voice and settings, and reuses its parts as a git submodule. Unofficial fan project; see [NOTICE.md](NOTICE.md). The code and the documentation are in Spanish.

## Qué trae

- Creación de personaje guiada: 13 clases, 26 subclases, ascendencias, comunidades y cartas de dominio, niveles 1 a 10.
- Tiradas de dualidad con dados 3D: Esperanza dorada, Miedo violeta.
- Combate en tablero de casillas, con cobertura, línea de visión y las distancias del juego.
- Mapa de la región que se dibuja solo con los lugares que visitan.
- Historia: capítulos, códice, misiones, cronología y hechos. Grupo con vínculos, notas compartidas y chat entre jugadores.
- Hoja con el cuerpo del personaje: qué lleva en la mano, qué trae puesto y qué va en la mochila. Se toca o se arrastra.
- Libro de reglas que se abre y se hojea: 636 páginas en español, y también en los otros seis idiomas, con índice, buscador y separadores, desde el inicio o a media partida.
- Descansos, cuentas regresivas, movimientos de muerte y subida de nivel, resueltos por un motor de reglas con pruebas.
- DJ que pide tiradas, mueve adversarios, lleva notas y recuerda la partida.
- Voz del DJ, dictado, retratos propios y varias personas en la misma mesa.
- La misma cabecera que Open Game Master: cuenta, novedades, ayuda, ajustes, panel y amigos. El modelo de IA, la voz y los permisos se cambian desde cualquiera de los dos juegos y valen para ambos; cada uno conserva su tema.
- Pensado para el teléfono; también en computadora.

## Qué necesitas

- Un **Open Game Master** funcionando (probado con 0.50.1). De ahí salen las cuentas y las ilustraciones.
- **Docker**, o Node 24 si lo corres sin contenedor.
- Un modelo con API compatible con OpenAI que sepa usar herramientas. Probado con DeepSeek V4.1 Flash en Ollama Cloud.
- Un proxy que ponga ambos en la misma dirección. Hay un ejemplo para Caddy en `despliegue/caddy.caddyfile`.
- Opcional: un servidor de voz compatible con Kokoro.
- Opcional: compartir los ajustes de IA y voz entre los dos juegos, con el puente de `despliegue/puente`. Sin él, DH usa los suyos.

## Instalar

```bash
git clone https://github.com/erik90mx/mesa-dh.git
cd mesa-dh
npm ci
npm run motor                          # trae la parte de Open Game Master que se reutiliza
npm run build
cp despliegue/.env.ejemplo despliegue/.env   # y pon ahí tu modelo y tu clave
docker compose -f despliegue/compose.yml up -d --build
```

Queda en `http://127.0.0.1:3006/dh/`. Falta que tu proxy mande `/dh*` ahí y lo demás a Open Game Master. El detalle, con el selector del inicio, está en [docs/OPERACION.md](docs/OPERACION.md).

Para verlo sin cuenta ni modelo, con partidas de muestra: `npm run maqueta`.

## Cómo está hecho

| Carpeta | Qué es |
|---|---|
| `motor/` | Open Game Master, como submódulo y solo con los archivos que se usan: tablero, mapa, historia, notas, chat, cuerpo y objetos de la hoja, lector del libro, ventanas, dados 3D, retratos, voz y cliente de IA |
| `src/puertos/` | Lo poco que conecta esas piezas con este juego |
| `src/engine/` | Reglas, sin red ni disco |
| `src/gm/` | El DJ: contexto, herramientas, turnos y memoria |
| `src/server/`, `src/web/` | Servidor (Hono, SQLite) y página (React) |
| `content/` | Reglas y textos del juego, con otra licencia |

Más en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md) y, sobre las traducciones, en [docs/IDIOMAS.md](docs/IDIOMAS.md). Las pruebas: `npm run check && npm run lint && npm test`.

## Licencias

El programa es MIT. Las reglas y textos de `content/` son del Daggerheart System Reference Document, © Critical Role, LLC., bajo la licencia [DPCGL](https://darringtonpress.com/license), traducidos y convertidos a datos. Todos los créditos están en [NOTICE.md](NOTICE.md).

Proyecto de aficionados, sin fines de lucro. No es oficial ni lo respaldan Darrington Press o Critical Role.
