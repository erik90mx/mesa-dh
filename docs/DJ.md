# El DJ: contexto, herramientas y turno

Los textos de `src/gm/prompts/*.md` se leen tal cual al arrancar. Aquí va lo que los rodea.

## Mensajes que recibe el modelo

1. **`system`**, casi fijo (para que el proveedor lo reutilice): `sistema.md`; luego `# Esta campaña`: título, guía del marco, idea del grupo, temas a evitar, plan secreto; `# Los personajes`: por cada uno, nombre, pronombres, clase, subclase, ascendencia, comunidad, aspecto, Experiencias, historia, vínculos y, en una línea cada uno, sus rasgos y cartas en mano; `# Para elegir`: adversarios y entornos del rango del grupo (solo nombre y tipo) e imágenes de escena; `# Lo que ha pasado`: la memoria (`secret.summary`).
2. **Historia** desde `secret.summaryUpTo`: lo del DJ es `assistant`; lo demás, `user`, unido si va seguido. Formato: `Kael: texto`; tiradas y sucesos, `[Tirada] Kael, Agilidad: 17 contra 14, éxito con Esperanza.` y `[Mesa] Kael marca 2 PV.`; entre jugadores, `[Entre jugadores] Kael: …`; escena nueva, `[Escena] El faro hundido`.
3. **Mensajes del turno** (`turns.doc.messages`). El primero es `user` con tres bloques y se queda igual durante todo el turno:
   - `[MESA AHORA]`: escena, capítulo, sesión, Miedo, foco y activaciones gratis; cada personaje con PV, Estrés, Esperanza, armadura, Evasión, umbrales, condiciones y efectos; dónde están, los lugares que ya conocen y, en combate, el tablero con la casilla de cada personaje; cada adversario vivo con id, lo que le queda ("le quedan 6 de 7 PV y 0 de 3 de Estrés", para que no se lea al revés), Dificultad, umbrales, a cuántas casillas tiene a cada personaje y si está a cubierto o sin línea de visión, con quién pelea, condiciones, y la ficha completa (ataque, Experiencias, motivos, texto de sus rasgos) una sola vez por tipo; entorno con sus rasgos; cuentas regresivas con su efecto; cuatro nombres libres para PNJ nuevos.
   - `[NOTAS]`: misiones abiertas con sus metas, PNJ con su papel y su trato con cada personaje, lugares, hechos y capítulos cerrados, con quién lo sabe y si es secreto. Hasta unos 2500 tokens: primero lo nombrado en los últimos mensajes, luego lo más reciente.
   - `[JUGADA]`: lo que dijo el jugador, o la `guide` del motor.
   - `[ESTILO]`, solo si hace falta: frases que el DJ viene repitiendo (`variety.ts`). Temporal, nunca se guarda.

Presupuesto: 60 000 tokens en total (letras / 3.5). Si se pasa, se recorta la historia por lo más viejo.

## Herramientas

Nombres y parámetros en español. Los nombres de personas aceptan id o nombre. Un `RuleError` vuelve como `{ "error": "…" }`; lo demás, como texto con la `guide`.

| Herramienta | Parámetros | Motor |
|---|---|---|
| `pedir_tirada` | `personajes[]`, `rasgo` (agilidad, fuerza, destreza, instinto, presencia, conocimiento), `dificultad` 5–30, `motivo`, `tipo` accion/reaccion, `ventaja?`, `desventaja?` (texto: por qué), `experiencias?[]`, `si_logra?`, `si_falla?`, `dano?` {formula, tipo, directo}, `condicion?` (lo que sufre quien falla una reacción), `mitad_si_logra?` | `askRoll`; espera |
| `atacar` | `personaje`, `arma?`, `objetivos[]`, `ventaja?`, `desventaja?` | `attack`; espera |
| `usar_rasgo` | `personaje`, `rasgo` (nombre de carta, rasgo u objeto), `accion?`, `objetivos?[]`, `cantidad?` | `useAction`; puede esperar |
| `iniciar_combate` | `adversarios[]` {`nombre`, `cantidad`, `apodo?`, `distancia?`}, `entorno?`, `terreno?` (bosque, cueva, pantano, ribera, interior, campo) | `startCombat`; abre el tablero |
| `activar_adversario` | `adversario`, `accion` ataque/rasgo, `rasgo?`, `objetivos[]`, `ventaja?`, `desventaja?`, `experiencia?` | `activate`; puede esperar |
| `ataque_en_grupo` | `adversarios[]`, `objetivo` | `groupAttack`; puede esperar |
| `mover` | `quien`, `distancia?` (cuerpo a cuerpo, muy cerca, cerca, lejos, muy lejos), `casilla?` ("12,4"; manda sobre `distancia`), `con?[]` | `move`; un adversario que pasa de 6 casillas gasta foco |
| `terminar_combate` | `como` (derrotados, huyen, se_rinden, tregua) | `endCombat` |
| `danar` | `objetivo`, `formula`, `tipo` fisico/magico/ambos, `directo?`, `causa` | `harm`; puede esperar |
| `ajustar` | `objetivo`, `recurso` pv/estres/armadura/esperanza, `cantidad` (positivo recupera, negativo gasta o marca), `causa` | `adjust` |
| `condicion` | `objetivo`, `condicion`, `poner`, `hasta?` | `setCondition` |
| `gastar_miedo` | `cantidad`, `para` | `spendFear`; suma ese número de `freeMoves` si es para actuar en combate |
| `cuenta_regresiva` | `hacer` crear/avanzar/quitar, `nombre`, `pasos?`, `tipo?` cada_tirada/progreso/consecuencia/manual/descanso, `al_llegar?`, `secreta?`, `repite?` | `countdown` |
| `escena` | `titulo`, `lugar`, `descripcion`, `tipo`, `imagen?`, `entorno?`, `dentro_de?`, `rumbo?`, `distancia?` | `newScene`; pone el lugar en la región |
| `dar` | `personaje`, `objeto?`, `cantidad?`, `oro?` (puñados; negativo quita), `quitar?` | `give`; con `quitar`, `take` |
| `equipar` | `personaje`, `objeto`, `guardar?` | `moveGear`, solo si el jugador lo dice |
| `anotar` | `tipo` pnj/lugar/mision/hecho, `titulo`, `texto`, `oculto?`, `estado?`, `saben?`, `secreto?`, `retrato?`; misión: `metas?[]`, `metas_cumplidas?[]`; PNJ: `papel?`, `trato?` {`nivel`, `motivo`, `con?[]`} (nivel: hostil, antipatia, recelo, neutral, cordial, amistad, confianza, devocion; motivo: qué pasó para que cambiara, en una frase que leerán los jugadores; con: con qué personajes, si falta con todos); lugar: `dentro_de?`, `rumbo?`, `distancia?` | `note` |
| `ofrecer_descanso` | `tipo` corto/largo | `startRest`; espera |
| `subir_nivel` | `motivo` | `grantLevel` |
| `cerrar_capitulo` | `titulo_nuevo`, `resumen`, `momentos[]`, `titulo?` (si no tenía) | `closeChapter` |
| `buscar_adversarios` | `texto?`, `rango?`, `tipo?` | hasta 8 con una línea cada uno |
| `sugerir` | `opciones[3]` | `turn.suggestions`; termina el turno |

En combate se ofrecen todas; fuera de combate se quitan `activar_adversario`, `ataque_en_grupo`, `mover`, `terminar_combate`.

## Ciclo (`src/gm/turn.ts`)

```ts
interface TurnDoc { messages: ChatMessage[]; queue: ToolCall[]; waiting: string | null; notes: string[]; rounds: number; nudged: boolean; input: string; upTo: number }
```

- `upTo`: último `seq` anterior a la jugada. La historia llega hasta ahí; lo del turno en curso va solo en `messages`.
- `beginTurn(input)`: arma el primer mensaje y corre. `answerTurn(guide)`: se llama cuando el jugador resolvió algo. Mientras queden esperas en `turn.pending` o `turn.queue`, solo acumula en `notes`; al vaciarse, si había llamada esperando, `notes` es su resultado y sigue con la cola; si no, `notes` es la `[JUGADA]` de un turno nuevo.
- El texto de cada respuesta se guarda como mensaje `gm` al terminar. `cleanProse` quita restos que no son narración: caracteres chinos, japoneses o coreanos, etiquetas `<…>`, bloques `[MESA…]`, llamadas escritas como texto, JSON y espacios de más. Si tras limpiar no queda nada y tampoco hubo llamadas, se repite una vez.
- Cierra cuando no hay llamadas, o tras `sugerir`. Tope 8 vueltas: en la última se piden solo palabras, sin herramientas.
- Aviso único si en combate terminó con `freeMoves > 0` ganado por una tirada y no activó a nadie ni dañó, condicionó o avanzó una cuenta: mensaje `user` "[Mesa] Con ese resultado el foco es tuyo y nadie actuó. Activa a un adversario o aplica una consecuencia con tus herramientas. No repitas lo ya narrado."
- Al cerrar: foco a los jugadores, `freeMoves` 0, `activated` vacío, estado `idle`; luego, sin bloquear, memoria.
- Error del modelo: 5xx o corte, dos reintentos (2 s y 6 s); 429, hasta cinco (2, 4, 8, 15 y 25 s), porque la cuenta es compartida con otros programas y se llena por segundos. Un reintento descarta el texto a medias (`delta` con `reset`). Si sigue, estado `error` con un mensaje claro; el turno queda guardado para `continue`.

## Memoria (`src/gm/memory.ts`)

Cuando la historia sin resumir pasa de 24 000 tokens, se resume lo más viejo hasta dejar 12 000, sin cortar a mitad de un turno, con `resumen.md` y la memoria anterior. Nunca bloquea la mesa; si falla, se intenta tras el siguiente turno.

## Preparación (`src/gm/prepare.ts`)

`start` pone `preparing`, llama a `plan.md` con los personajes completos, el marco, la idea, los temas a evitar, 24 nombres y los adversarios de su rango; guarda el plan como texto en `secret.plan`, pone el título si faltaba y abre con la jugada "Empieza la partida. Abre la escena inicial con `escena` y nárrala." Si falla, vuelve a `lobby` con el error.
