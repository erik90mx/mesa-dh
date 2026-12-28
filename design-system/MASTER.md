# Sistema de diseño: Mesa DH

Fuente de verdad de toda la interfaz. Hermana de Open Game Master, no gemela. Aquel es un observatorio de piedra índigo, latón y cuero, rotulado en Cinzel. Este es **un claro en el bosque, de noche**: roble tallado, hiedra viva, flores de luna y, al fondo, una puerta encendida en un árbol. Se reconocen parientes por el oficio y distintos por el material.

## Idea

Alguien puso una mesa de roble en medio del bosque y ahí se cuenta la historia. Todo lo que se toca es madera; todo lo que se lee es musgo oscuro o papel; la hiedra solo crece en las piezas que importan.

La **luz del claro** toma el color de la última tirada con dualidad. Es dorada tras Esperanza y violeta tras Miedo. La crónica aprovecha todo el ancho entre los márgenes de la mesa.

Reglas de fondo:
1. La historia manda. En celular, cada otra cosa es una franja delgada que se abre al tocarla. El adorno vive en los bordes, nunca detrás de un renglón de lectura.
2. Dorado y violeta significan **solo** Esperanza y Miedo. El botón principal es dorado porque actuar es apostar por la Esperanza. El adorno es de madera, hiedra y marfil: nunca dorado ni violeta.
3. Una acción principal por pantalla.
4. Un control existe solo cuando puede servir.
5. Su pieza, nuestro abrigo. Antes de dibujar una pieza se busca en Open Game Master (`motor/`): si existe, se usa tal cual y aquí solo se viste.
6. Un marco con flores por pantalla, como máximo. Si todo lleva marco, nada lo lleva.
7. Un proyecto, dos ropas. La cuenta, las novedades, los amigos, los ajustes, el panel, el tamaño de letra y el movimiento son los mismos en D&D y en DH. El color, el material y la letra, no: cada juego conserva su tema y ninguno toca el del otro.

## Materiales

Cada superficie es de uno de estos materiales. Son variables con el valor completo de `background`; el relieve va aparte, en `box-shadow`. Ninguna pieza inventa el suyo.

| Material | Variable | Relieve | Para qué |
|---|---|---|---|
| Tablón | `--tablon` | `--canto` | Lo que se toca o sostiene: botones, selector, barra, riel, pestañas, fichas de la mano |
| Tablón encendido | `--tablon-vivo` | `--canto` | Lo mismo, señalado, presionado o en uso |
| Musgo tallado | `--panel` | `--talla` | Lo que agrupa y se lee: paneles, fichas de lista, bloques de la hoja, ventanas |
| Tablón elegido | `--tablon-elegido` | `--canto-elegido` | Lo escogido entre varios: clase, marco, carta, blanco. Madera color miel con filo `--esperanza` |
| Hueco | `--hueco` | `--canto-hondo` | Donde se escribe o se cuenta: campos, pozos, lugares vacíos |
| Oro | `--oro` | `--canto-oro` | Botón principal y opción activa. Texto `--tinta` |
| Papel | `--hoja-papel` | ninguno | Lo que se lee impreso: el libro de reglas y las cartas de dominio |

- **Veta siempre velada.** La textura nunca queda desnuda bajo un texto: cada material ya trae su velo. Un color plano encima de un material es un error.
- **Un material es pintura, no color.** `--panel`, `--tablon`, `--oro` y compañía son capas de imagen: van en `background`, nunca en `background-color`, y nada después les pone `background-image: none`; cualquiera de las dos deja la pieza transparente. Lo cuida `test/estilos.test.ts`.
- **Papel** se pide con la clase `.papel`: pone el fondo y cambia las variables de color para que todo lo de adentro se lea en tinta. Un recuadro sobre papel (`--hueco`, `--panel`) es papel más hondo, nunca una caja oscura.
- **Rama** (`.rama`): el larguero del marco como línea divisoria, 15 px (11 en la barra de pestañas), con hojas de hiedra que se asoman. En celular va bajo la barra de la mesa y sobre la de pestañas; en ningún otro sitio. No separa renglones ni tarjetas.
- **Marco de hiedra** (`ThemeOrnaments` del motor): larguero de roble con hiedra y flor de luna en las cuatro esquinas: dos grandes, arriba a la izquierda y abajo a la derecha, y dos al 62 %. Solo en la partida destacada del inicio, en la mesa de computadora y en el libro. Las cuatro esquinas van siempre cubiertas con flor.
- **Bosque pintado** (`--arte-bosque`): abre cada pantalla detrás del título y se deshace hacia la noche. En el inicio, alto, con la puerta encendida a la vista; en las demás, una franja.
- El arte es del tema Woodland de Open Game Master (MIT) y viaja con la aplicación: la ropa no depende de que el D&D esté encendido.

## Nombre

El juego se llama **Mesa DH**; en espacios cortos, **DH**, como le dice la comunidad. «Daggerheart» nunca va en un título, en la pestaña ni en el icono: aparece como dato, en el libro de reglas: «Compatible con Daggerheart™» bajo su título y el crédito de la licencia en la última página. El inicio y el selector no la llevan: se infiere.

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
| `--estres` | `#de77f5` | Púrpura para el Estrés acumulado. En papel usa `#70147d` |
| `--acero` | `#c3d0d2` | Armadura |
| `--brote` | `#7fd1a0` | Curación, listo |

Madera, hiedra y papel, solo para adorno, relieve y lectura impresa:

| Variable | Valor | Uso |
|---|---|---|
| `--corteza-honda` | `#1e140c` | Sombra de la madera |
| `--corteza` | `#4b3220` | Madera, canto |
| `--corteza-clara` | `#9a6d42` | Borde de lo que es tablón (3.6:1) |
| `--hiedra` | `#8fa653` | Hojas, resaltador del libro |
| `--marfil` | `#f3ecd8` | Texto sobre tablón y sobre la banda de dominio; no cambia dentro del papel |
| `--flor` | `--marfil` | Títulos góticos; dentro de `.papel` pasa a `--pino` |
| `--papel`, `--papel-hondo` | `#e6e8d3`, `#d3d8bb` | Papel y su sombra |
| `--tinta-papel` | `#22301f` | Texto sobre papel (11:1) |
| `--tinta-suave` | `#4a5842` | Texto secundario sobre papel (6:1) |
| `--linea-papel` | `#7f8a63` | Rayas sobre papel |
| `--pino` | `#1d4a35` | Títulos sobre papel |
| `--petroleo` | `#1c6470` | Enlaces sobre papel |
| `--otono` | `#983b17` | Capital, numeración y nombres de rasgo en las fichas del libro, y nada más |

Dominios (banda superior de la carta, texto `--hueso`): Arcano `#5b3fa0`, Hoja `#8f2f2a`, Hueso `#5d6766`, Códice `#24588f`, Pavor `#5a1f3d`, Gracia `#a03a72`, Medianoche `#2c2f4a`, Salvia `#2f6f4a`, Esplendor `#8a6512`, Valor `#a3501f`.

Solo variables en los componentes; ningún color suelto. Un solo tema, nocturno.

## Letra

- **Grenze Gotisch** (variable, `grenze-gotisch.woff2`, `--fuente-gotica`): el nombre de cada pantalla, de la partida, del capítulo, de la escena, del personaje en su hoja y los títulos del libro. 600, interlínea 0.95 a 1.05, color `--flor` (en papel, `--pino`). Nunca por debajo de 26 px, ni en botones, etiquetas, datos o números sueltos.
- **Grenze** (variable, `grenze.woff2`): lo demás que titula: secciones, nombres en listas, botones y números que importan. 600; totales en 700 con `lnum`.
- **Ysabeau Office** (variable, y su cursiva): todo lo que se lee, incluida la crónica.
- **Otros idiomas**: las tres familias traen un archivo `-ext` con las letras de turco y las que faltan de francés; Ysabeau Office, además, uno `-cirilico`. En ruso los títulos van en Ysabeau Office 700 (Grenze no tiene cirílico) y en chino, en la serif y la sans del aparato. Se bajan solo cuando la página las usa.
- Escala: 13, 15, 17 (crónica y cuerpo), 20, 26, 34, 46, 64, 80 y 128 px, en rem (las dos últimas, solo el nombre en el inicio: celular y computadora). Nunca menos de 13. Crónica 17/1.62; con 1100 px o más, 18.
- Frases en minúscula normal. Nada de MAYÚSCULAS con espaciado, ni rótulos sobre títulos, ni puntos medios entre datos: se escriben frases ("Capítulo 2, nivel 3").
- Renglón de texto: 68 caracteres como máximo.

## Forma

- Bisel: `corner-shape: bevel` con `border-radius`; sin soporte queda redondeado, y está bien. Panel: 16 px arriba a la izquierda y abajo a la derecha, 3 px en las otras (`--bisel-panel`). Botón: 11 px parejo (`--bisel-boton`). Ficha chica: 7 px.
- Borde de 1 px: `--corteza-clara` en tablones, `--linea` en paneles, `--linea-papel` en papel. El relieve sale solo de `--canto`, `--talla`, `--canto-hondo`, `--canto-hundido` (tablón presionado) y `--canto-oro`; las hojas que suben suman `--sombra-hoja`. Sin vidrio ni desenfoques.
- Espacio: 4, 8, 12, 16, 24, 32, 48. Orilla lateral: 16 en celular, 24 desde 700.
- Táctil: 44 px de alto mínimo; 8 entre blancos.
- Capas, las mismas del motor: historia 0, franjas 10, velo de los dados 39, dados 40, resultado de la tirada 41, hojas 60, diálogos 70, avisos 80.

## Movimiento

- Tocar: 120 ms. Abrir hoja: 240 ms `cubic-bezier(.2,.8,.2,1)`; cerrar: 160. Solo `transform` y `opacity`.
- Dados: caen en 3D sobre la mesa, con su peso y su sonido. La crónica no adelanta nada: dice "Los dados ruedan…" hasta que se detienen. Entonces aparece el resultado abajo, 2.6 s; el dado que gana al 100 %, el otro al 55 % de opacidad. Con crítico, los dos encendidos y el teléfono vibra.
- Con "menos movimiento", o con "Dados 3D" apagado: sin dados ni velo; el resultado aparece.
- El libro es el otro momento de espectáculo: la tapa se abre y la hoja gira, con los tiempos del motor. Se puede saltar tocando.
- La luz del claro cambia de color en 900 ms, solo con `opacity`.
- Solo se mueven por sí solas las seis luciérnagas del bosque del inicio (`opacity` y `transform`, 7 a 13 s). Con "menos movimiento" no existen.

## Piezas

- **Travesaño** (`Cabecera`, con `AppBrand`, `NotificationBell` y `AccountMenu` del motor): la cabecera de todas las pantallas, menos la mesa y el libro. Una viga de 52 px a todo el ancho, `--tablon` con `--canto`, sin rama ni flores. A la izquierda, el d20 y «Open Game Master» en Grenze 17 `--flor`, minúscula normal: lleva al inicio de DH. A la derecha, en este orden: enlaces de la comunidad (desde 1100 px), campana y "Cómo jugar" (solo icono hasta 639 px), dos fichas de tablón iguales de 44 px; nombre de la cuenta (desde 900 px) y retrato de 36 px en un blanco de 44. En 360 px cabe todo sin encimarse; el nombre del proyecto es lo único que se recorta.
- **Campana** (`NotificationBell` del motor): el número sin leer en ficha `--hueso` con texto `--noche`. Su lista es musgo tallado con cabecera de tablón; cada novedad, un renglón de 56 px o más con icono pintado, texto y hace cuánto; la no leída lleva una raya `--hueso` a la izquierda. El aviso va en `--hueso`; cuándo fue, en `--niebla` de 13. Se viste entera en `menus.css`, aunque viva dentro de `.motor`. En celular ocupa el ancho menos 8 px por lado.
- **Menú** (`AccountMenu` del motor): musgo tallado, 264 px; arriba, retrato, nombre en Grenze 20 `--flor` y qué cuenta es; renglones de 44 px con icono pintado de 24 y texto de 17; señalado, `--tablon-vivo`. "Cerrar sesión" va aparte, tras una línea.
- **Dado** (`Dado`): SVG de dodecaedro visto de frente. Contorno: decágono **regular** de radio R, vértices a −90° + 36°·k. Cara central: pentágono de radio 0.618·R con vértices a −90° + 72°·k (alineados con los pares del contorno), donde va el número. Cinco caras alrededor: central k, contorno 2k, 2k+1, 2k+2, central k+1. Luz desde arriba: las dos caras altas en el tono claro, la central en el medio, las laterales en el hondo y la de abajo en el más hondo; aristas de 1.5 px en el tono hondo. Número en Grenze 700, 0.42 del tamaño. Dorado o violeta.
- **Casillas** (`Casillas`). Las figuras llenas tienen brillo arriba y sombra abajo. Las vacías conservan el contorno sobre un hueco oscuro. Los corazones `--sangre`, los rombos `--esperanza` y los escudos `--acero` indican PV, Esperanza y usos de armadura disponibles. Los triángulos `--estres` muestran el Estrés acumulado. Empiezan vacíos, se llenan al marcar Estrés y se vacían al liberarlo. Con 2 puntos de Estrés de 6 se ven dos triángulos llenos y el texto accesible dice «2 de 6 puntos de estrés acumulados». En el ajuste manual, + suma Estrés y − lo alivia. Con más de 8 casillas se muestra una sola figura y el recuento («♥ 5/12», «△ 0/10»).
- **Carta** (`Carta`): de papel (`.papel`), con la banda del dominio arriba: icono, nivel y costo de recuperar en `--marfil`; nombre en Grenze 20; tipo; texto; acciones abajo. En la mano es una ficha de tablón de 44 px, teñida con el color del dominio desde el canto izquierdo.
- **Botones**: principal, `--oro`; secundario, `--tablon` con borde `--corteza-clara` y texto `--marfil`; discreto, sin fondo ni borde; de peligro, `--sangre-hondo` con borde `--sangre`. Presionado: `--tablon-vivo` y el relieve se hunde, o 92 % de escala en la ficha. Apagado: `--hueco` con `--canto-hondo` y texto `--niebla`; ni oro ni madera, para que no parezca que se puede tocar. Trabajando conserva su material. Señalar (`:hover`) solo donde hay ratón: con el dedo se quedaría pegado (`soloRaton`, al compilar).
- **Icono pintado** (`paintedRailIcon` del motor): en pestañas, riel y acciones del inicio. Medallón redondo de 34 px (28 en la barra inferior), borde `--corteza-clara`, fondo de musgo. En las acciones del inicio va suelto, de 38 px. Ocupado: texto que dice qué pasa ("Tirando…").
- **Hoja que sube** (`Hoja`, sobre `Sheet` del motor): en celular desde abajo, hasta 88 % del alto, con botón Cerrar de 44 px y sin asa, porque no se arrastra; desde 1024 px, diálogo centrado. Musgo tallado con cabecera de tablón: título en Gotisch 26 y botón Cerrar. Las acciones van en un pie fijo. Encierra el foco, cierra con Escape o tocando fuera y devuelve el foco.
- **Confirmar** (`appConfirm` del motor): solo para lo que no se deshace o afecta a otros. Diálogo centrado con la pregunta como título, una frase con la consecuencia y dos botones: "Cancelar" y el verbo exacto ("Borrar", "Dejar la partida") en `--sangre`.
- **Elegir personaje** (`ParaSentar`): la única lista para sentar a alguien, en la sala y en la mesa. Primero los libres, con "Sentar" (o "Cambiar" si ya hay uno); después los que juegan en otra partida, con su nombre («Juega en «La costa hundida»») y "Usar una copia". Los muertos no salen.
- **Cierre** (`.mesa__cierre`): en una partida terminada toma el lugar de franja, mano y caja: tablón, una frase y "Ir al inicio". La hoja queda de solo lectura; Notas y Chat siguen abiertos. La misma tira avisa cuando tu personaje está inconsciente: la franja sigue, y la tira toma el lugar de la mano (y el de la caja, si juegas a solas). Si no queda nadie en pie lleva el botón principal "Descanso largo".
- **Pestañas** (`SegmentedControl` del motor): fila de opciones de 44 px; la activa, de `--oro` con texto `--tinta`; las demás, tablón. Grenze 17, minúscula normal.
- **Barra de pestañas** (`BottomTabBar` del motor), solo en celular: 56 px más la zona segura, fondo de tablón, con la rama arriba. Cada celda, icono pintado de 28 px y nombre de 13 px en Grenze 600, `--niebla`. La activa se enciende: `--tablon-vivo`, nombre en `--flor`. No es dorada: aquí no se apuesta nada. El número de pendientes, en ficha `--hueso` con texto `--noche`.
- **Riel** (`IconRail` del motor), desde 1100 px: las mismas celdas en vertical, columna de tablón de 92 px a la derecha, con globo de ayuda hacia la izquierda.
- **Secciones** (`SubTabs` del motor): pastillas de 44 px que bajan de renglón; tablón con borde `--corteza-clara` y texto `--niebla`; la activa, `--tablon-vivo` con texto `--flor`. Nunca una fila que se desliza y esconde opciones.
- **Panel del motor** (`.motor`): sus ventanas traen nuestra ropa: fichas de musgo tallado con bisel de ficha, controles de tablón, títulos Grenze sin mayúsculas ni espaciado, lectura Ysabeau Office, 13 px como mínimo, blancos de 44 px. Sin vidrio. Sus dorados de adorno pasan a `--hueso` o `--niebla`; solo quedan dorados el botón principal y lo elegido.
- **Tablero** (`BattleMapGrid` del motor): el piso pintado del motor. En computadora, dentro de un larguero de roble de 12 px, sin flores; en celular, a sangre. Fichas redondas con retrato: aro `--esperanza` para quien juega aquí, `--hueso` para el resto del grupo, `--sangre` para adversarios. Alcance a pie: casillas con velo `--hueso` al 14 %. Camino: línea `--hueso` y, al final, la distancia con su palabra ("Cerca"). Encima del tablero solo tres botones de 44 px: acercar, alejar y ver todo. En celular abre sobre la ficha propia, con casillas de 40 px o más, y nunca enseña más de una casilla fuera del mapa.
- **Mapa de la región** (`OverworldPanel` del motor): terreno por casillas en nuestros verdes, ocres y grises; lugares con punto y nombre de 13 px con contorno `--noche`; dónde está el grupo, aro `--esperanza`. Al tocar un lugar, "Ver su ficha" abre la del Códice. Debajo, los mismos lugares como botones de 44 px, para leerlos sin mapa; el de ahora dice "Aquí están".
- **Libro de reglas** (`RulebookReader` del motor): el herbario del bosque. Tapa de roble con marco de hiedra, los dos dados grandes y el título en Gotisch; se abre al entrar. Adentro, papel verdoso, lomo cosido con cordel de hiedra, flor en dos esquinas opuestas. Títulos en Gotisch `--pino`, secciones en Grenze, texto en Ysabeau Office 17, capital y numeración `--otono`, enlaces `--petroleo`, listón verde. Lomo `--lomo` cosido con `--cordel`. Fichas de adversario y botones en marfil, biselados; las páginas de clase, adversario y entorno llevan su retrato a la derecha del título. Desde 1024 px, dos páginas y la hoja gira sobre el lomo; en celular, una página que entra girando, con "Contenido" a la mano. Los colores del motor se tiñen al generar los estilos (`tools/motor.mjs`), no se reescriben; la hoja original nunca se carga (`src/puertos/vite-motor.mjs`). Botones de 44 px (36 con ratón).
- **Libro de la crónica** (`Book` del motor): mismas tapas de roble y mismo papel que el de reglas, sin flores; la capital, `--otono`. Sin estrellas ni brillo. "Anterior", "Siguiente" y cerrar, de 44 px.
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

Interruptor de dos partes, "D&D 5e" y "DH", en el mismo sitio en los dos juegos: arriba del inicio, y como primera pregunta al crear partida. Tablón con la parte activa en `--oro`. La parte activa va rellena. Un toque cambia de juego. En las páginas de D&D usa las variables de esa app, no estas.

## Pantallas

**Entrar.** Sin sesión, cualquier dirección de DH enseña la entrada en su lugar y, al entrar, sigue donde iba. Bosque alto, nombre en Gotisch y una tarjeta de musgo tallado de 420 px con la frase "Es la misma cuenta que en D&D." y el formulario del motor. Un botón principal.

**Ajustes, Panel y Amigos** (`/ajustes`, `/panel`, `/amigos`). Son las páginas de Open Game Master con nuestra ropa: travesaño, título en Gotisch y cada sección en su tarjeta de musgo tallado. El Panel mide 1080 px en computadora y Ajustes y Amigos 760. Campos en `--hueco`; interruptor y opción elegida en `--oro`; la barra de guardar, viga de tablón fija abajo; lo que destruye, en `--sangre`. El índice de secciones, pastillas en celular y columna en computadora. Sobre el título de cada sección, una cinta dice para quién vale: "D&D y DH" o "Solo D&D". Nada se guarda dos veces: es el mismo ajuste.

**Apariencia.** Panel al lado, sin velo, para ver el cambio al momento: tamaño de letra, movimiento, letra de lectura y cómo se ven los diálogos (tarjeta con cara o texto tal cual). No hay temas que elegir: dice que cada juego tiene el suyo.

**Inicio.** El travesaño. Debajo, el selector de juego y el nombre en Gotisch de 80 a 128 px van sobre el bosque pintado. El marco de hiedra rodea la última aventura, con su escena de fondo, los retratos del grupo y el botón «Seguir jugando» visible sin desplazar en un celular de 860 px de alto. La hoja «Donde lo dejamos» recuerda el lugar, la última narración, la sesión y el turno. «Tus mesas» muestra las partidas en una sola fila horizontal, con la destacada al principio. Se recorre con el dedo, con las flechas o con el teclado. Los tablones conservan los accesos a crear partida, unirse con un código, personajes y reglas. Sin partidas aparece una explicación breve y el botón «Crear mi primera partida».

**Nueva partida.** Una sola pantalla: selector de juego, marco (tarjetas con arte), "Tu idea" opcional, y plegado "Algo que no quieras ver en la historia". Botón "Crear partida".

**Personaje.** Pasos: clase, herencia, rasgos, equipo, cartas, historia. En cada uno hay ya algo elegido y sensato, y se puede seguir sin tocar nada. "Hazlo por mí" en el primero llena todo. Barra inferior fija con Atrás y Siguiente; arriba, en qué paso va. Resumen en vivo en computadora.

**Sala.** Mientras se junta el grupo: código para invitar con botón Copiar, quién está, qué personaje trae, y "Empezar" para quien creó la partida.

**Encabezado de las demás pantallas** (`Encabezado`): bajo el travesaño, franja del bosque pintado a todo el ancho, velada hacia la izquierda y hacia abajo; botón volver de tablón; nombre en Gotisch 46 (de 34 en adelante en celular). Sin rama: la niebla ya separa.

**Mesa, celular (427 × 860):**
```
┌ ‹  La costa hundida         ◆ 4   ⋮   ◯ ┐ 52   volver, título, Miedo, más, cuenta
├ (combate) Bandido  Bandido 2  Arquera   ┤ 52   solo con adversarios
│ El faro gime cuando la marea sube…      │
│ Kael tira Agilidad y saca 17            │
│ Éxito con Esperanza                     │
│ Saltas la grieta y…                     │
├    ♥♥♥♥♡♡    ▲▲△△△△    ◆◆◇◇◇◇    ⛨ 3   ┤ 48   toca: hoja completa
├ [Espada] [No es suficiente] [Sin piedad]┤ 52   mano, se desliza
├ [ ¿Qué hace Kael?                   ➤ ] ┤ 60
└ Mesa  Grupo  Combate  Mapa  Historia  … ┘ 56   pestañas
```
La historia ocupa al menos la mitad del alto. Con el teclado abierto se ocultan las franjas de personaje, mano y pestañas. Cuando hay una tirada, daño, descanso o muerte pendiente, su panel reemplaza mano y caja.

**Pestañas.** Mesa, Grupo, Combate (solo en pelea), Mapa, Historia, Notas y Chat (solo con dos o más personas). Cada una abre su panel en el lugar de la crónica y guarda dónde iba la lectura; "atrás" regresa a la mesa. En Grupo, Mapa, Historia, Notas y Chat se ocultan personaje, mano y caja: ahí se consulta, no se actúa. Si algo espera a esta persona, una franja lo dice ("Te toca responder") con "Ir a la mesa". Empezar una pelea no cambia de pestaña en celular: solo aparece Combate, con su marca.

**Combate, celular.** El tablero toma el lugar de la crónica; todo lo demás sigue igual, así que se puede atacar o escribir viendo el mapa. Bajo el tablero, solo lo último que dijo el DJ, en dos renglones a todo lo ancho; tocarlo regresa a la crónica. Ni leyenda, ni sugerencias del DJ (esperan en Mesa), ni más botones: el alto es para el mapa. Un toque en una casilla enseña el camino y el botón "Caminar aquí"; un segundo toque en la misma casilla camina. Un toque en un adversario abre su ficha con lo que se le puede hacer.

**Celular acostado** (horizontal, hasta 540 px de alto y menos de 1100 de ancho). Dos columnas a todo el ancho: a la izquierda la crónica o el tablero, con todo el alto; a la derecha (de 300 a 380), adversarios, personaje, mano y caja, con la caja abajo. Una tirada, daño, descanso o muerte pendiente toma el lugar de mano y caja y se desplaza sola. Pestañas de 44, con icono y nombre en el mismo renglón. Lo último que dijo el DJ, en un renglón. El mapa de la región cabe completo sin desplazar la página. Las sugerencias del DJ siguen en un renglón que se desliza, y el botón "Entre jugadores" se queda con su icono.

**Franja de recursos.** Las marcas de PV, Estrés, Esperanza y armadura van centradas. Las condiciones y los avisos de nivel aparecen encima cuando corresponda. Al tocar la franja se abre la hoja. La caja de entrada pregunta «¿Qué hace Kael?» con el nombre del personaje activo.

**Hoja de personaje.** Arriba, retrato, nombre y una línea con clase, subclase, nivel y pronombre; enseguida lo que se usa jugando: recursos, rasgos, defensa, ataques y equipo. El aspecto y las respuestas de la creación van al final, en "Historia y notas". Jugando, los seis rasgos van en tres columnas del ancho de su palabra.

**Conversación en la mesa.** Cada intervención del DJ tiene corona, título y una línea dorada. En su relato, el PNJ habla en cursiva junto a su nombre y su retrato o inicial. La respuesta del jugador lleva una burbuja con el retrato a la derecha. Los apartes se distinguen por el borde discontinuo y la etiqueta «Entre jugadores». Se usan las mismas filas del motor mientras escribe el DJ y al volver a leer la sesión.

**Mesa, desde 1100 px.** Hoja (300, desde 1240), crónica (hasta 720), panel (de 340 a 620) y riel (92), dentro del marco de hiedra. La barra deja 92 px libres a cada lado para las flores. Cada columna se desplaza sola. Al empezar una pelea el panel cambia a Combate y crece; al terminar regresa a lo que estaba. De 700 a 1099 se usa la mesa de celular, centrada.

**Reglas.** El libro, a toda la pantalla. Cuatro partes: para jugar, para dirigir, adversarios y entornos, y créditos. En la mesa se abre encima, sin salir de la partida, desde "Más acciones" y, en computadora, desde la barra; recuerda la página y los separadores.

**Historia.** Capítulos, Códice, Misiones, Cronología, Hechos y Cuentas. Todo se llena solo con lo que pasa en la partida: nadie captura nada.

**Tirada pendiente.** Los dos dados quietos y sin número; debajo, qué se tira y contra qué ("Agilidad +2 contra 14"); fichas de Experiencias ("Rastrear +2, gasta 1 Esperanza"); botón "Tirar". Al caer los dados 3D aparece el resultado abajo y se actualiza la luz de la mesa.

## Accesibilidad

Contraste 4.5:1 en texto y 3:1 en bordes que se tocan. Foco visible: 2 px `--esperanza` con 2 px de separación. Nada depende solo del color: Esperanza y Miedo siempre van con su palabra. La crónica es `role="log"` y el texto en vivo se anuncia al terminar, no letra por letra. Zoom permitido. Etiquetas visibles en todo campo.

Las opciones de Apariencia se guardan en el aparato y valen para los dos juegos:
- **Tamaño de letra**, de 90 a 150 %: crece la raíz y todo lo escrito la sigue. Ninguna pantalla se desborda de lado a 150 % en 360 px. En la barra de pestañas, si los nombres ya no caben, se queda el icono con el nombre de la activa.
- **Letra simple** (`data-lettering="plain"`): Gotisch y Grenze ceden su lugar a Ysabeau Office.
- **Movimiento quieto**: igual que "menos movimiento" del sistema.

## Textos

Español de México con tú. Verbos claros: "Tirar", "Empezar", "Guardar en la bóveda". El botón y su aviso usan la misma palabra. Los errores dicen qué pasó y qué hacer. El nombre en inglés de cartas y clases aparece chico junto al español, para encontrarlo en el libro.
