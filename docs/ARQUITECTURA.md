# Arquitectura

Mesa DH: partidas compatibles con Daggerheart™, con DJ de IA. Vive junto a [Open Game Master](https://github.com/Lebbitheplow/open-game-master), en la misma dirección y bajo `/dh/`. De allá usa la cuenta, la configuración, las novedades, el arte, la voz y los componentes de interfaz. El motor de reglas es propio: el de allá está hecho para D&D 5e.

## Principios

1. **El motor manda, el DJ narra.** Dados, Esperanza, Miedo, daño, umbrales, costos y usos los calcula `src/engine`. El modelo solo decide y cuenta; todo cambio de estado pasa por una herramienta que el motor valida.
2. **Motor puro y síncrono.** `src/engine/**` no hace E/S ni usa `Date.now()`, `Math.random()` ni `fetch`; recibe `rng` y `now`. Corre igual en servidor y navegador.
3. **Una mutación, una transacción.** El servidor carga la partida, aplica una operación síncrona del motor, guarda y avisa. Nada de `await` entre cargar y guardar.
4. **Lo secreto no sale del servidor.** `Campaign.secret`, notas `secret`, PV y rasgos de adversarios no llegan nunca al navegador.
5. **Primero lo que ya existe.** Ventanas, confirmaciones, pestañas, recorte de imagen, dados 3D, reproductor y lector de voz, y cliente del modelo son los de Open Game Master. Aquí se escribe solo lo que allá no hay: reglas de dualidad, hoja, cartas, creación de personaje y narración en español.
6. **El contenido lleva su propia licencia.** El código es MIT; `content/` viene del SRD bajo la DPCGL. Ver [FUENTES.md](FUENTES.md).

## Módulos prestados

`motor/` es un submódulo de git con el código de Open Game Master, fijado a un commit. No se edita aquí ni se copia: se importa como `@/…`, igual que allá.

```ts
import { Sheet } from '@/components/ui/Sheet';          // ventana
import { requestCustomMessage } from '@/lib/model-client';   // modelo
```

- **Solo lo que se usa.** `motor.lista` enumera los archivos que alcanzan nuestros imports (unos 510); `npm run motor` baja esos y nada más. Se regenera con `npm run motor:lista` y una prueba avisa si quedó vieja.
- **Un alias, una lista.** Los `paths` de `tsconfig.json` los leen Vite, Vitest y Node (`src/puertos/alias.mjs`; en el servidor, `--import ./src/puertos/registro.mjs`).
- **Puertos.** Lo que allá depende de su base de datos o de funciones que aquí no existen se cambia por un archivo chico en `src/puertos/`, con la misma firma: ajustes en memoria, idioma español y módulos sin uso. Un puerto es un alias exacto y gana sobre `@/*`.
- **Su módulo, nuestro abrigo.** `tools/motor.mjs` recorta su CSS a las clases que usan esos módulos (`src/web/motor/`, generado y fuera de git), y `styles/motor.css` cambia su paleta por la nuestra. Las reglas están en `design-system/MASTER.md`.
- **Cada página trae lo suyo.** Los textos y estilos que solo usan la mesa, o Ajustes y el Panel, viajan con esas páginas (`PARTES` y `CSS_CUENTA` en `tools/motor.mjs`) y no en la primera descarga.
- **Los paneles creen que hablan con su servidor.** Piden `/api/campaigns/…`; al compilar, `src/puertos/vite-motor.mjs` cambia ese prefijo por `/dh/api/motor/campaigns/…`, donde contestamos con las formas que esperan (tabla de abajo).
- **Notas y chat son sus rutas tal cual.** `src/server/routes/motor.ts` las importa y les presta lo que piden (sesión, base, avisos) con puertos que leen la petición en curso (`src/puertos/peticion.ts`). Sus reglas de permisos no se repiten aquí.
- **Tipos sin arrastre.** Un panel puede tocar miles de archivos solo por sus tipos. Si un destino de `paths` termina en `.d.ts`, TypeScript usa ese resumen y Vite, Node y `motor.mjs` cargan la pieza de verdad.
- **El inicio** usa `ScreenBackdrop`, `ContinueHero`, `RecapPanel` y `YourTables` del motor. `MesasInicio.tsx` adapta las tarjetas de DH con su grupo, turno y acciones. El servidor aplica `clipRecap` a la última narración visible del DJ. Si no hay ninguna, busca el texto de la escena y después el cierre del último capítulo. El resumen privado del DJ queda fuera.
- **La conversación de la mesa** usa `MessageItem` del motor tanto en vivo como al volver a abrir la partida. `Conversacion.tsx` adapta el grupo y los PNJ públicos. El lector `attributeSpeech` identifica las voces y el motor las presenta con `DmContent`, `SpeechLine` y `PlayerMessage`. `Cronica.tsx` conserva la paginación, las tiradas y los eventos de DH. El chat lateral entre jugadores sigue en `SideChatPanel`.
- **El cuerpo y lo que lleva.** La figura, sus lugares, el arrastre y la lista con dibujos son los de la hoja de allá (`SheetPaperdoll`, `paperdoll-logic`, `SheetDollDrag`, `InfoChipList`). Lo que preguntan a las reglas de D&D (dónde va, si está puesto, qué lo impide) lo contesta `src/puertos/equipo.ts` con nuestras filas, y `src/puertos/SheetGearRow.tsx` toma el lugar del suyo, que es D&D puro. La regla es una sola, `src/engine/gear.ts`: la usan la hoja, el servidor y el DJ.
- **El libro es su lector con nuestras páginas.** Tapa, hojas que giran, índice, buscador y separadores son los de allá (`components/rulebook/*`). `src/server/libro.ts` arma las páginas con las formas que ese lector pide: las explicaciones salen de `content/libro/*.md`, y las fichas (clases, cartas, equipo, adversarios, entornos) de `content/base.json` y `es.json`, sin repetir texto. Buscar usa su índice, `lib/rulebook/search.ts`, en español.
- **Si a un módulo le falta algo,** el cambio se hace allá, de forma que sirva a los dos juegos, y se actualiza el commit. Nunca una copia modificada aquí.

## Un proyecto, dos juegos

La cuenta, los amigos, los bloqueos, las novedades y la configuración del servidor son una sola cosa y viven en Open Game Master. Mesa DH las usa; no guarda copia. Partidas, personajes y tema de color son de cada juego.

**Las páginas.** Cabecera, menú de la cuenta, campana, entrada, Ajustes, Panel y Amigos son sus componentes, montados bajo `/dh/` con nuestra ropa. Hablan con su API de siempre (`/api/…`): es la misma dirección y la misma cookie, así que guardar desde un juego es guardar en los dos. Los enlaces pasan por `src/puertos/rutas.ts`, que sabe qué página de allá tiene gemela aquí (`/settings` es `/ajustes`); lo que no la tiene abre la suya.

**El puente.** Lo que el navegador no puede pasar entre servidores (claves, permisos, avisos) va por `despliegue/puente/puente.mjs`, un módulo sin dependencias que Open Game Master carga al arrancar con `node --import`. Abre un socket Unix en una carpeta compartida, nunca un puerto, y contesta JSON:

| Petición | Da | Para qué |
|---|---|---|
| `GET /ajustes` | `{ version, config, env, admins, bloqueos }` | Modelo, voz, permisos, quién administra y quién bloqueó a quién |
| `POST /avisos` | `{ puestos }` | Novedades de DH en la misma campana |
| `POST /avisos/vistos` | `{ vistos }` | Marca leídas las de una partida al abrirla |
| `POST /uso` | `{ anotados }` | Consumo de IA y voz de DH en la pestaña Uso del Panel |

- `env` solo lleva variables de una lista fija (modelo, voz y sus claves). La llave que cifra la base nunca sale.
- `src/server/puente.ts` lo consulta antes de cada llamada al modelo o a la voz (guarda lo leído 1.5 s) y lo entrega a dos puertos, `getGlobalConfig()` y `serverEnv()`. De ahí en adelante deciden los mismos módulos que allá: qué modelo, qué dirección, qué creatividad, qué voz.
- Si el puente no contesta, vale lo último que se leyó; si nunca contestó, los ajustes propios de este contenedor (`LLM_*`, `TTS_*`). Una partida nunca espera un aviso ni se cae por él.
- Si el módulo falta o está roto, Open Game Master arranca igual.

## Herramientas

Node 24 ejecuta TypeScript directo (solo sintaxis borrable: sin `enum`, `namespace` ni propiedades en el constructor) e importa con extensión `.ts`. Hono 5 y `@hono/node-server` 2, `node:sqlite`, zod 4, React 19, Vite 8, Vitest 5, TypeScript 7, oxlint, y `lucide-react` para los iconos. Los módulos prestados piden además Tailwind 4, Radix Dialog, `react-easy-crop` y `@3d-dice/dice-box-threejs`. Nada más. Identificadores en inglés; comentarios, mensajes y textos en español con tú (nunca voseo). Los comentarios dicen por qué, no qué.

## Carpetas

| Ruta | Qué es |
|---|---|
| `src/shared/types.ts` | Contrato de tipos. No se cambia sin avisar. |
| `src/shared/api.ts` | Esquemas zod de cada petición. |
| `src/engine/` | Reglas. Puro. |
| `src/gm/` | Cliente del modelo, contexto, herramientas del DJ, ciclo del turno, memoria. |
| `src/server/` | Rutas, sesión, base, avisos en vivo, voz. |
| `src/web/` | React. Base `/dh/`. |
| `src/puertos/` | Alias, idioma y reemplazos para los módulos prestados. |
| `motor/`, `motor.lista` | Open Game Master, solo los archivos que se usan. |
| `content/` | `base.json` (inglés normalizado), `es.json` (traducción por id) y `arte.json`. |
| `tools/` | Convertidor, traductor, validador, maqueta, ensayo del DJ y `motor.mjs`. |
| `public/` | Letras, icono y el selector que se muestra en el otro juego. |
| `despliegue/` | Imagen, compose, guion de despliegue, parche del selector y puente. |
| `fuentes/` | Datos bajados; fuera de git. Ver `docs/FUENTES.md`. |

## Motor (`src/engine`)

```ts
// formula.ts
type Vars = Record<string, number>;
interface Rng { die(sides: number): number }            // 1..sides
webRng(): Rng                                            // crypto.getRandomValues, sin sesgo
fixedRng(values: number[]): Rng                          // pruebas: entrega esos valores en orden; error si faltan
evalNumber(f: Formula, vars: Vars): number               // sin dados; redondea hacia arriba
rollFormula(f: Formula, vars: Vars, rng: Rng): { dice: RolledDie[]; flat: number; total: number; text: string }
describeFormula(f: Formula, vars: Vars): string          // "2d10 + 3"
maxDice(f: Formula, vars: Vars): number                  // suma de caras máximas, para el crítico

// content.ts
interface ContentIndex { pack; cls; subclass; ancestry; community; card; weapon; armor; item; beastform; transformation; adversary; environment }
//   cada uno: (id: string) => Def | undefined
indexContent(pack: ContentPack): ContentIndex
mergeSpanish(base: ContentPack, es: Record<string, { name?: string; text?: string; [campo: string]: unknown }>): ContentPack

// sheet.ts
tierOf(level: number): Tier
sheetOf(ch: Character, ix: ContentIndex): Sheet
varsOf(ch: Character, sheet: Sheet): Vars

// rolls.ts
rollDuality(o: DualityInput, rng: Rng): DualityResult
rollGm(o: { bonus: number; adv: -1 | 0 | 1; evasion: number }, rng: Rng): GmResult

// damage.ts
severityOf(amount: number, major: number | null, severe: number | null): 0 | 1 | 2 | 3
defenseOptions(ch, sheet, hit): DefenseOption[]
...

// game.ts: estado vivo. Las operaciones lo mutan y anotan en `out` lo que pasó.
interface Game { c: Campaign; pcs: Map<string, Character>; ix: ContentIndex; rng: Rng; now: string; out: Draft[] }
type Draft = Omit<Message, 'id' | 'seq' | 'at'>
```

Cada operación del motor devuelve además `guide`: el resumen en español que recibe el DJ (qué pasó, qué le toca). Si la operación no es válida lanza `RuleError` (mensaje en español para mostrar tal cual).

## Servidor

Todo bajo `/dh`. La web se sirve compilada; `/dh/api/*` es JSON. Error: `{ error: string }` con 400 (petición o regla), 401 (sin sesión), 403, 404, 409 (el DJ está ocupado o no es el momento), 503 (el juego de D&D no contesta y no se puede revisar la sesión).

| Ruta | Cuerpo | Hace |
|---|---|---|
| `GET /api/health` | | `{ ok, version }`, sin sesión |
| `GET /api/me` | | `{ user: User \| null, voice: boolean }`; `voice` dice si hay servidor de voz. `?fresco=1` no usa la sesión guardada |
| `GET /api/content` | | Contenido para jugadores (sin adversarios ni entornos), con ETag |
| `GET /api/frames` | | Marcos de campaña |
| `GET /api/campaigns` | | `CampaignCard[]` |
| `POST /api/campaigns` | `{ title?, frame, premise, avoid }` | Crea; quien crea es dueño y miembro |
| `POST /api/join` | `{ code }` | Une a la partida |
| `PATCH /api/campaigns/:id` | `{ title?, avoid? }` | Dueño |
| `DELETE /api/campaigns/:id` | | Dueño: borra la partida para todos y libera a sus personajes. La fila se queda 30 días en la base con `deleted_at`, por si alguien se arrepiente, y ninguna pantalla la muestra; después se borra de verdad con su historia y sus mensajes |
| `POST /api/campaigns/:id/finish` | | Dueño, con la historia empezada: la termina. Queda para leerla con el grupo como estaba (`party`), y los personajes salen libres con su nivel, oro y equipo. Después, toda jugada da 409 |
| `POST /api/campaigns/:id/seat` | `{ characterId, copy? }` | Sienta un personaje propio; si ya había uno, lo releva. Con `copy` sienta una copia y el original se queda en su partida. Quien llega de otra historia entra descansado, y si esta ya empezó, con los niveles que le falten para alcanzar al grupo |
| `DELETE /api/campaigns/:id/seat` | | Suelta al personaje propio sin salir de la mesa; vale también para quien la creó |
| `POST /api/campaigns/:id/start` | | Dueño; todos con personaje: prepara la historia y abre la primera escena |
| `GET /api/campaigns/:id/events` | | SSE con `LiveEvent` |
| `GET /api/campaigns/:id/messages?before=` | | Página anterior: `{ messages, hasMore }` |
| `DELETE …/members/:userId` | — | Salirse, o quien creó la partida saca a alguien; libera a su personaje |
| `POST …/say` | `{ text, aside, square? }` | Habla. `aside`: solo entre jugadores, el DJ no contesta. `square`: casilla a la que quiere llegar; solo la lee el DJ |
| `POST …/walk` | `{ x, y }` | Mueve la ficha propia dentro de su avance, sin gastar turno ni molestar al DJ |
| `POST …/attack` | `{ weaponId, targets }` | Crea la tirada de ataque |
| `POST …/use` | `{ sourceId, actionId, targets, scale }` | Usa rasgo, carta u objeto |
| `POST …/roll` | `{ experiences, adv, dis }` | Lanza la tirada pendiente |
| `POST …/help` | | Un compañero gasta 1 Esperanza y suma un d6 |
| `POST …/unroll` | | Cancela una tirada que pidió el jugador |
| `POST …/defend` | `{ options }` | Responde a `PendingDamage`. Esta, `roll`, `rest/moves` y `death` aceptan `characterId`: quien creó la partida puede responder por alguien que no está |
| `POST …/rest` | `{ rest }` | Propone descanso. Alguien inconsciente solo puede pedir el largo, y solo si no queda nadie en pie |
| `POST …/rest/moves` | `{ moves }` | Elige movimientos; al estar todos, se aplica |
| `POST …/death` | `{ move, words? }` | Movimiento de muerte; en Gloria, `words` cuenta la última acción |
| `POST …/rest/finish` | | Dueño: termina el descanso sin esperar a quien falta |
| `POST …/undo`, `…/retry`, `…/continue` | | Deshace la última jugada; repite la respuesta del DJ con los mismos dados; reanuda tras un error |
| `POST …/level` | | Dueño: concede un nivel al grupo |
| `POST …/adjust` | `{ characterId, res, delta }` | Corrección a mano; queda en la crónica |
| `GET /api/characters` | | `CharacterView[]` propios |
| `POST /api/characters` | `CharacterDraft` | Crea |
| `PATCH /api/characters/:id` | parcial | Nombre, aspecto, retrato, notas, cartas, objetos, `toggles`, `tokens`. Equipo: `gear: { key, move, pays? }`, con `key` de `gearOf` y `move` `on`, `off` o `drop`; si cuesta Estrés y falta `pays`, 409 |
| `POST /api/characters/:id/level` | `LevelRecord` | Sube de nivel |
| `POST /api/characters/:id/copy` | | Copia uno propio: mismo nivel, cartas, equipo y oro, sin heridas, libre. Cada copia avanza por su cuenta |
| `DELETE /api/characters/:id` | — | Borra uno propio que no esté en una partida viva |
| `POST /api/characters/suggest` | `{ draft, want }` | La IA propone nombre, aspecto, experiencias o historia |
| `GET /api/campaigns/:id/voice/:messageId` | | Audio de un mensaje del DJ (MP3). La primera vez suena mientras se genera; después sale del archivo guardado |
| `GET /api/portraits` | | Retratos propios: `{ portraits: [{ id, url, at }] }` |
| `POST /api/portraits` | bytes de la imagen | Sube un retrato propio (JPG, PNG o WebP, hasta 1 MB; tope 40) |
| `GET /api/portraits/:id` | | Bytes del retrato con su tipo, para cualquiera con sesión |
| `DELETE /api/portraits/:id` | | Borra un retrato propio y lo quita de sus personajes |
| `GET /api/amigos/partidas` | | Partidas propias a las que se puede invitar |
| `POST /api/amigos/invita` | `{ friendUserId, campaignId }` | Invita a una amistad: le llega a la campana con el enlace para unirse |
| `GET /api/rulebook` | | Índice del libro: partes, capítulos y accesos rápidos |
| `GET /api/rulebook/pages/:id` | | Una página, con su capítulo, la anterior y la siguiente |
| `GET /api/rulebook/search?q=` | | Hasta 40 resultados |

### Paneles de Open Game Master (`/api/motor/campaigns/:id/…`)

Solo miembros de la partida; a los demás, 404. Nada secreto sale por aquí: ni notas ocultas, ni lo que solo sabe el DJ.

| Ruta | De dónde sale |
|---|---|
| `GET overworld`, `places` | `campaign.region` y las notas de lugares |
| `GET chapters`, `timeline` | `campaign.chapters`, diario y mensajes |
| `GET codex`, `codex/:kind/:id`, `quests`, `facts`, `relationships` | Diario: gente, lugares, misiones, hechos y tratos |
| `GET pact`, `news`, `dm/clocks` | Vacías: aquí no existen, o van por la vista |
| `notes`, `side-chat` y lo que cuelga de ellas | Rutas de Open Game Master, sobre nuestras tablas |

**Sin sesión:** cualquier dirección de DH enseña la entrada en su lugar, con el formulario de Open Game Master. La dirección no cambia: al entrar aparece la página pedida.

**Sesión:** la cookie `odm_session` (o `Authorization: Bearer`) se reenvía a `GAME_URL/api/auth/me`; la respuesta se guarda 60 s por hash del token.

**Base (`node:sqlite`, WAL):** `campaigns(id, code, owner_id, status, doc, version, deleted_at, updated_at)`, `members(campaign_id, user_id)`, `characters(id, user_id, campaign_id, doc, updated_at)`, `messages(id, campaign_id, seq, kind, doc, undone, at)`, `turns(campaign_id, doc)`, `snapshots(id, campaign_id, kind, seq, doc, at)`, `usage(...)`, `meta(key, value)`; para notas y chat, con las columnas que esperan sus rutas, `campaign_notes`, `side_threads`, `side_thread_members` y `side_messages`. Los documentos son los tipos de `types.ts` en JSON.

**Copias para deshacer:** `input` se toma antes de cada jugada; `llm`, justo antes de llamar al modelo. `undo` vuelve a la última `input`; `retry`, a la última `llm` y llama de nuevo. Se guardan las 40 últimas por partida.

## Turno del DJ

`turns.doc` guarda los mensajes del turno en curso (petición, respuestas y resultados de herramientas) y la cola de llamadas sin atender, de modo que una espera del jugador o un reinicio no pierde nada.

1. La jugada entra (texto, o `guide` de una operación del motor).
2. Se llama al modelo con: sistema fijo + campaña + historia + estado actual + mensajes del turno. El texto sale en vivo (`delta`).
3. Cada llamada a herramienta pasa por `runTool`. Si necesita al jugador, queda en `turn.pending` y el turno se detiene; la respuesta se vuelve resultado de esa llamada y se sigue.
4. Sin llamadas, o tras `sugerir`, el foco vuelve a los jugadores.
5. Tope de 8 vueltas. Si en combate el foco es del DJ y no activó a nadie, se le recuerda una vez.
