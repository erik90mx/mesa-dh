# Sistema de diseño: Mesa DH

Fuente de verdad de toda la interfaz. Hermana de Open Game Master (noche índigo, dorado, Cinzel) pero reconocible de un vistazo: aquí la noche es verde petróleo, la letra tiene cortes de daga y las esquinas van biseladas.

## Idea

Todo sale de dos dados, Esperanza y Miedo. La pantalla lo cuenta con una sola pieza memorable: **el hilo**. Una línea vertical acompaña la crónica y se tiñe según la última tirada: dorada tras Esperanza, violeta tras Miedo. Cada tirada es un nudo con sus dos dados. Al recorrer la historia se ve cómo le ha ido al grupo. El único momento de espectáculo es lanzar los dados. Todo lo demás, callado.

Reglas de fondo:
1. La historia manda. En celular, cada otra cosa es una franja delgada que se abre al tocarla.
2. Dorado y violeta significan **solo** Esperanza y Miedo. El botón principal es dorado porque actuar es apostar por la Esperanza. Nunca como adorno.
3. Una acción principal por pantalla.
4. Un control existe solo cuando puede servir.
5. Su pieza, nuestro abrigo. Antes de dibujar una pieza se busca en Open Game Master (`motor/`): si existe, se usa tal cual y aquí solo se viste.

## Nombre

El juego se llama **Mesa DH**; en espacios cortos, **DH**, como le dice la comunidad. «Daggerheart» nunca va en un título, en la pestaña ni en el icono: aparece como dato, en la frase «Compatible con Daggerheart™» (13 px, `--niebla`), pegada al nombre en el inicio y en el selector, y en los créditos de «Cómo se juega».

## Color

| Variable | Valor | Uso |
|---|---|---|
| `--noche` | `#0c1718` | Fondo |
| `--bosque` | `#13262a` | Paneles, franjas |
| `--musgo` | `#1d383d` | Elemento elevado o presionado |
| `--linea` | `#2a4b50` | Bordes y divisiones |
| `--linea-fuerte` | `#5a8087` | Borde de lo que se toca (3:1) |
| `--hueso` | `#eef3ea` | Texto |
| `--niebla` | `#a9c0bf` | Texto secundario (mínimo 4.5:1) |
| `--esperanza` | `#f2c14e` | Esperanza, acción principal, foco del teclado |
| `--esperanza-hondo` | `#4a3812` | Relleno suave de Esperanza |
| `--tinta` | `#241a05` | Texto sobre Esperanza |
| `--miedo` | `#b88cff` | Miedo, foco del DJ |
| `--miedo-hondo` | `#35215c` | Relleno suave de Miedo |
| `--sangre` | `#ff7f6e` | Puntos de vida, daño, peligro |
| `--sangre-hondo` | `#5a211b` | Relleno suave |
| `--estres` | `#74c7e3` | Estrés |
| `--acero` | `#c3d0d2` | Armadura |
| `--brote` | `#7fd1a0` | Curación, listo |

Dominios (banda superior de la carta, texto `--hueso`): Arcano `#5b3fa0`, Hoja `#8f2f2a`, Hueso `#5d6766`, Códice `#24588f`, Pavor `#5a1f3d`, Gracia `#a03a72`, Medianoche `#2c2f4a`, Salvia `#2f6f4a`, Esplendor `#8a6512`, Valor `#a3501f`.

Solo variables en los componentes; ningún color suelto. Un solo tema, nocturno.

## Letra

- **Grenze** (variable, `grenze.woff2`): títulos, nombres, botones y números que importan. 600; totales en 700 con `lnum`.
- **Ysabeau Office** (variable, y su cursiva): todo lo que se lee, incluida la crónica.
- Escala: 13, 15, 17 (crónica y cuerpo), 20, 26, 34, 46, 64 px, en rem. Nunca menos de 13. Crónica 17/1.62; con 1100 px o más, 18.
- Frases en minúscula normal. Nada de MAYÚSCULAS con espaciado, ni rótulos sobre títulos, ni puntos medios entre datos: se escriben frases ("Capítulo 2, nivel 3").
- Renglón de texto: 68 caracteres como máximo.

## Forma

- Bisel: `corner-shape: bevel` con `border-radius`; sin soporte queda redondeado, y está bien. Panel: 16 px arriba a la izquierda y abajo a la derecha, 3 px en las otras (`--bisel-panel`). Botón: 11 px parejo (`--bisel-boton`). Ficha chica: 7 px.
- Borde de 1 px `--linea`. Sin sombras, salvo hojas que suben (`0 -12px 40px rgb(0 0 0 / .45)`). Sin vidrio ni desenfoques.
- Espacio: 4, 8, 12, 16, 24, 32, 48. Orilla lateral: 16 en celular, 24 desde 700.
- Táctil: 44 px de alto mínimo; 8 entre blancos.
- Capas, las mismas del motor: historia 0, franjas 10, velo de los dados 39, dados 40, resultado de la tirada 41, hojas 60, diálogos 70, avisos 80.

## Movimiento

- Tocar: 120 ms. Abrir hoja: 240 ms `cubic-bezier(.2,.8,.2,1)`; cerrar: 160. Solo `transform` y `opacity`.
- Dados: caen en 3D sobre la mesa, con su peso y su sonido. La crónica no adelanta nada: dice "Los dados ruedan…" hasta que se detienen. Entonces aparece el resultado abajo, 2.6 s; el dado que gana al 100 %, el otro al 55 % de opacidad. Con crítico, los dos encendidos y el teléfono vibra.
- Con "menos movimiento", o con "Dados 3D" apagado: sin dados ni velo; el resultado aparece.
- Nada se mueve solo, excepto el pulso del hilo mientras el DJ piensa.

## Piezas

- **Dado** (`Dado`): SVG de dodecaedro visto de frente. Contorno: decágono **regular** de radio R, vértices a −90° + 36°·k. Cara central: pentágono de radio 0.618·R con vértices a −90° + 72°·k (alineados con los pares del contorno), donde va el número. Cinco caras alrededor: central k, contorno 2k, 2k+1, 2k+2, central k+1. Luz desde arriba: las dos caras altas en el tono claro, la central en el medio, las laterales en el hondo y la de abajo en el más hondo; aristas de 1.5 px en el tono hondo. Número en Grenze 700, 0.42 del tamaño. Dorado o violeta.
- **Casillas** (`Casillas`): vida, rectángulos `--sangre`; Estrés, triángulos hacia arriba `--estres`; Esperanza, rombos `--esperanza`; armadura, escudos `--acero`. Marcado = lleno (vida y Estrés: lleno es lo gastado); vacío = contorno. Siempre con texto accesible ("3 de 6 puntos de vida marcados"). Con más de 8 en la franja, una sola figura llena y el número ("▮ 5/12"). Ninguna figura se repite entre recursos: se distinguen sin color.
- **Carta** (`Carta`): banda del dominio con icono, nivel y costo de recuperar; nombre en Grenze 20; tipo; texto; acciones abajo. En la mano es una ficha de 44 px con la banda como canto izquierdo.
- **Botones**: principal dorado; secundario con borde `--linea-fuerte`; discreto sin borde. Presionado: `--musgo` o 92 % de escala en la ficha. Ocupado: texto que dice qué pasa ("Tirando…").
- **Hoja que sube** (`Hoja`, sobre `Sheet` del motor): en celular desde abajo, hasta 88 % del alto, con botón Cerrar de 44 px y sin asa, porque no se arrastra; desde 1024 px, diálogo centrado. Fondo `--bosque`, borde `--linea`, bisel de hoja o de panel. Las acciones van en un pie fijo. Encierra el foco, cierra con Escape o tocando fuera y devuelve el foco.
- **Confirmar** (`appConfirm` del motor): solo para lo que no se deshace o afecta a otros. Diálogo centrado con la pregunta como título, una frase con la consecuencia y dos botones: "Cancelar" y el verbo exacto ("Borrar", "Dejar la partida") en `--sangre`.
- **Pestañas** (`SegmentedControl` del motor): fila de opciones de 44 px; la activa, rellena de `--esperanza` con texto `--tinta`. Grenze 17, minúscula normal.
- **Barra de pestañas** (`BottomTabBar` del motor), solo en celular: 56 px más la zona segura, fondo `--noche`, línea arriba `--linea`. Cada celda, icono de 20 px y nombre de 13 px en Grenze 600, `--niebla`. La activa sube: relleno `--musgo`, todo en `--hueso`. No es dorada: aquí no se apuesta nada. El número de pendientes, en ficha `--hueso` con texto `--noche`.
- **Riel** (`IconRail` del motor), desde 1100 px: las mismas celdas en vertical, columna de 76 px a la derecha, con globo de ayuda hacia la izquierda.
- **Secciones** (`SubTabs` del motor): pastillas de 44 px que bajan de renglón; borde `--linea`, texto `--niebla`; la activa con relleno `--musgo`, borde `--linea-fuerte` y texto `--hueso`. Nunca una fila que se desliza y esconde opciones.
- **Panel del motor** (`.motor`): sus ventanas traen nuestra ropa: fichas `--bosque` con borde `--linea` y bisel de ficha, títulos Grenze sin mayúsculas ni espaciado, lectura Ysabeau Office, 13 px como mínimo, blancos de 44 px. Sin vidrio, sin brillo y sin degradados. Sus dorados de adorno pasan a `--hueso` o `--niebla`; solo quedan dorados el botón principal y lo elegido.
- **Tablero** (`BattleMapGrid` del motor): el piso pintado del motor, sin marco. Fichas redondas con retrato: aro `--esperanza` para quien juega aquí, `--hueso` para el resto del grupo, `--sangre` para adversarios. Alcance a pie: casillas con velo `--hueso` al 14 %. Camino: línea `--hueso` y, al final, la distancia con su palabra ("Cerca"). Encima del tablero solo tres botones de 44 px: acercar, alejar y ver todo. En celular abre sobre la ficha propia, con casillas de 40 px o más, y nunca enseña más de una casilla fuera del mapa.
- **Mapa de la región** (`OverworldPanel` del motor): terreno por casillas en nuestros verdes, ocres y grises; lugares con punto y nombre de 13 px con contorno `--noche`; dónde está el grupo, aro `--esperanza`. Al tocar un lugar, "Ver su ficha" abre la del Códice. Debajo, los mismos lugares como botones de 44 px, para leerlos sin mapa; el de ahora dice "Aquí están".
- **Libro de la crónica** (`Book` del motor): cubierta y hojas `--bosque` sobre `--noche`, borde `--linea-fuerte`, lectura `--hueso`, momentos `--niebla`; solo la capital y el listón van en `--esperanza`. Sin estrellas ni brillo. "Anterior", "Siguiente" y cerrar, de 44 px.
- **Aviso** (`Aviso`): abajo, sobre la caja; 4 s; `aria-live="polite"`.
- **Retrato que se cambia** (`RetratoEditable`): el retrato con la palabra "Cambiar" debajo (13 px, `--niebla`); los dos juntos son un solo botón. Abre la hoja "Retrato": vista de 160 px, "Subir imagen" como acción principal, y fichas de 56 px en dos grupos, "Tus imágenes" y "Del juego"; la elegida con borde `--esperanza` y relleno `--esperanza-hondo`. Solo en personajes propios: en los ajenos el retrato es una imagen y nada más.
- **Encuadre** (`AvatarCropDialog` del motor): se abre solo al elegir archivo. Marco redondo sobre la imagen completa; se arrastra, se acerca con dos dedos o con la barra "Acercar", y se mueve con las flechas del teclado. Botones "Otra imagen", "Cancelar" y "Guardar". Cerrar a media subida cancela: el retrato no cambia.
- **Barra deslizable** (`Slider` del motor): 44 px de alto táctil; riel de 4 px `--linea-fuerte`, lleno en `--hueso` hasta la perilla; perilla biselada de 24 px en `--hueso`; presionada, `--niebla`.
- **Dados sobre la mesa** (`DiceOverlay` del motor): d12 de Esperanza dorado `#f7cb5c` (el `--esperanza` aclarado, porque la luz de la bandeja lo apaga) con textura de metal, brillo de plástico y números `--tinta`; d12 de Miedo en cristal violeta hondo `#5b34a8` con números claros; d20 del DJ en hueso con números `#3a1512`; el d6 de ayuda usa los dados que la persona eligió en Open Game Master. Un velo `--velo` baja la crónica mientras ruedan.
- **Bandeja**: toda la pantalla menos una franja abajo (232 px, o 35 % del alto si la pantalla es baja). Ahí sale el resultado, y los dados nunca quedan detrás.
- **Resultado de la tirada**: ficha abajo al centro, 420 px como máximo, sobre la caja de texto: los dos dados dibujados a 56 px, el total grande, la frase con su color y el daño. Se va sola o con un toque.
- **Radios y casillas de marcar**: propias (`appearance: none`), 20 px, borde `--linea-fuerte`, relleno `--esperanza` al elegir; nunca el gris del navegador.
- **Equipo** (`InfoChipList`, `SheetPaperdoll` y `useDollDrag` del motor): cómo se ve y se acomoda lo que lleva el personaje. Tres partes, de arriba abajo:
  1. *Lo que lleva*: un mosaico de fichas iguales, dos por renglón en celular y una en la columna de 300. Cada ficha mide 44 px de alto o más: dibujo redondo de 32 px y, a su lado, el nombre con su cantidad, hasta en tres renglones. En uso: relleno `--musgo`, borde `--linea-fuerte` y, bajo el nombre, "en la mano" (armas) o "en uso" (lo demás, porque concuerda con todo). Guardado: fondo `--noche`, borde `--linea`. Con el dedo, toda la ficha abre su texto y la marca de información va chica en la esquina. Con ratón, esa marca mide 28 px de ancho, la ficha baja a 36 px y la lista ocupa cuando mucho 40 % del alto de la ventana, con su propio desplazamiento, para arrastrar sin perder de vista la figura. El oro va junto al título.
  2. *El cuerpo*: la figura en línea `--linea-fuerte` y un lugar por prenda. Lleno: borde continuo, dibujo de 24 px y nombre. Vacío: borde punteado y qué va ahí. En la figura, punto `--hueso` donde hay algo y contorno donde no. Debajo, "Arma principal", "Arma secundaria" y "Lo demás".
  3. *El lugar abierto*: sus filas, con dibujo, nombre, datos y un botón secundario con el verbo ("Empuñar", "Guardar", "Ponerte", "Quitarte"). El costo va en el botón ("Empuñar por 1 de Estrés"). Si no se puede, en vez del botón va la razón. El botón o la razón van bajo los datos. "Soltar" es discreto, está aparte, en la esquina de la fila, y pregunta antes.

  Dorado solo en lo elegido: el lugar abierto y el que espera lo que se arrastra. Los colores por tipo del motor no se usan, porque el violeta es del Miedo. Con ratón también se arrastra; con el dedo y el teclado, se toca. En personajes ajenos se mira y no hay botones. El tamaño depende del ancho de la pieza, no de la pantalla:
  - menos de 300: figura de 48 px, lugares de los lados sin dibujo y los tres de abajo en una columna;
  - desde 300: figura de 72 px, "Arma principal" y "Arma secundaria" juntas y "Lo demás" a todo el ancho;
  - desde 480: figura de 96 px;
  - desde 720: la lista a la izquierda y el cuerpo, de 416 px, a la derecha.
- Iconos: `lucide-react`, trazo 1.75, 20 px. Nunca emojis. Botón de solo icono con `aria-label`.

## Selector de juego

Interruptor de dos partes, "D&D 5e" y "DH", en el mismo sitio en los dos juegos: bajo el encabezado del inicio, y como primera pregunta al crear partida. Debajo, "DH: compatible con Daggerheart™". La parte activa va rellena. Un toque cambia de juego. En las páginas de D&D usa las variables de esa app, no estas.

## Pantallas

**Inicio.** Encabezado con el nombre y la cuenta; selector; la última partida con su arte, dónde quedó y un botón "Seguir jugando"; las demás partidas en lista; "Nueva partida", "Unirme con un código", "Mis personajes", "Cómo se juega". Vacío: una frase que explica el juego, "Compatible con Daggerheart™" y el botón "Crear mi primera partida".

**Nueva partida.** Una sola pantalla: selector de juego, marco (tarjetas con arte), "Tu idea" opcional, y plegado "Algo que no quieras ver en la historia". Botón "Crear partida".

**Personaje.** Pasos: clase, herencia, rasgos, equipo, cartas, historia. En cada uno hay ya algo elegido y sensato, y se puede seguir sin tocar nada. "Hazlo por mí" en el primero llena todo. Barra inferior fija con Atrás y Siguiente; arriba, en qué paso va. Resumen en vivo en computadora.

**Sala.** Mientras se junta el grupo: código para invitar con botón Copiar, quién está, qué personaje trae, y "Empezar" para quien creó la partida.

**Mesa, celular (427 × 860):**
```
┌ ‹  La costa hundida             ◆ 4   ⋮ ┐ 52   volver, título, Miedo, más
├ (combate) Bandido  Bandido 2  Arquera   ┤ 52   solo con adversarios
│ ┃ El faro gime cuando la marea sube…    │
│ ◆ Kael tira Agilidad: 17                │      nudo en el hilo
│   éxito con Esperanza                   │
│ ┃ Saltas la grieta y…                   │
├ ◯ Kael  ▮▮▯▯▯▯  ▲▲△△△△  ◆◆◇◇◇◇  ⛨ 3   ┤ 48   toca: hoja completa
├ [Espada] [No es suficiente] [Sin piedad]┤ 52   mano, se desliza
├ [ ¿Qué haces?                       ➤ ] ┤ 60
└ Mesa  Grupo  Combate  Mapa  Historia  … ┘ 56   pestañas
```
La historia ocupa al menos la mitad del alto. Con el teclado abierto se ocultan las franjas de personaje, mano y pestañas. Cuando hay una tirada, daño, descanso o muerte pendiente, su panel reemplaza mano y caja.

**Pestañas.** Mesa, Grupo, Combate (solo en pelea), Mapa, Historia, Notas y Chat (solo con dos o más personas). Cada una abre su panel en el lugar de la crónica y guarda dónde iba la lectura; "atrás" regresa a la mesa. En Grupo, Mapa, Historia, Notas y Chat se ocultan personaje, mano y caja: ahí se consulta, no se actúa. Si algo espera a esta persona, una franja lo dice ("Te toca responder") con "Ir a la mesa". Empezar una pelea no cambia de pestaña en celular: solo aparece Combate, con su marca.

**Combate, celular.** El tablero toma el lugar de la crónica; todo lo demás sigue igual, así que se puede atacar o escribir viendo el mapa. Bajo el tablero, solo lo último que dijo el DJ, en dos renglones a todo lo ancho; tocarlo regresa a la crónica. Ni leyenda, ni sugerencias del DJ (esperan en Mesa), ni más botones: el alto es para el mapa. Un toque en una casilla enseña el camino y el botón "Caminar aquí"; un segundo toque en la misma casilla camina. Un toque en un adversario abre su ficha con lo que se le puede hacer.

**Celular acostado** (horizontal, hasta 540 px de alto y menos de 1100 de ancho). Dos columnas a todo el ancho: a la izquierda la crónica o el tablero, con todo el alto; a la derecha (de 300 a 380), adversarios, personaje, mano y caja, con la caja abajo. Una tirada, daño, descanso o muerte pendiente toma el lugar de mano y caja y se desplaza sola. Pestañas de 44, con icono y nombre en el mismo renglón. Lo último que dijo el DJ, en un renglón. El mapa de la región cabe completo sin desplazar la página. Las sugerencias del DJ siguen en un renglón que se desliza, y el botón "Entre jugadores" se queda con su icono. Acostado, y en vertical con 380 px o menos, el nombre del personaje va arriba de sus recursos.

**Hoja de personaje.** Arriba, retrato, nombre y una línea con clase, subclase, nivel y pronombre; enseguida lo que se usa jugando: recursos, rasgos, defensa, ataques y equipo. El aspecto y las respuestas de la creación van al final, en "Historia y notas". Jugando, los seis rasgos van en tres columnas del ancho de su palabra.

**Mesa, desde 1100 px.** Hoja (300, desde 1240), crónica (hasta 720), panel (de 340 a 620) y riel (76). Cada columna se desplaza sola. Al empezar una pelea el panel cambia a Combate y crece; al terminar regresa a lo que estaba. De 700 a 1099 se usa la mesa de celular, centrada.

**Historia.** Capítulos, Códice, Misiones, Cronología, Hechos y Cuentas. Todo se llena solo con lo que pasa en la partida: nadie captura nada.

**Tirada pendiente.** Los dos dados quietos y sin número; debajo, qué se tira y contra qué ("Agilidad +2 contra 14"); fichas de Experiencias ("Rastrear +2, gasta 1 Esperanza"); botón "Tirar". Después los dados 3D caen, sale el resultado abajo y el nudo entra al hilo.

## Accesibilidad

Contraste 4.5:1 en texto y 3:1 en bordes que se tocan. Foco visible: 2 px `--esperanza` con 2 px de separación. Nada depende solo del color: Esperanza y Miedo siempre van con su palabra. La crónica es `role="log"` y el texto en vivo se anuncia al terminar, no letra por letra. Zoom permitido. Etiquetas visibles en todo campo.

## Textos

Español de México con tú. Verbos claros: "Tirar", "Empezar", "Guardar en la bóveda". El botón y su aviso usan la misma palabra. Los errores dicen qué pasó y qué hacer. El nombre en inglés de cartas y clases aparece chico junto al español, para encontrarlo en el libro.
