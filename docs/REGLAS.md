# Reglas para el motor

Resumen del SRD 2.0 (texto completo en `fuentes/srd2.txt`). Al dividir se redondea hacia arriba.

## Tirada de dualidad

- 2d12 (Esperanza y Miedo) + rasgo + Experiencias (1 Esperanza cada una) + bonos. `hopeDie`/`fearDie` pueden ser otros dados.
- Ventaja +1d6, desventaja −1d6. Se cancelan una a una; nunca hay de las dos a la vez. Cada compañero que ayuda gasta 1 Esperanza y cuenta como una ventaja con su propio dado (d6; algún rasgo lo hace d8 o d10). Con neto a favor se tira un dado por cada ventaja que quedó que venga de quien tira (como mucho uno) y de quienes ayudan, y **solo se suma el más alto**. Con neto en contra se resta un solo d6.
- Total ≥ Dificultad: éxito. Dados iguales: **crítico**, éxito automático, +1 Esperanza y libera 1 Estrés. Si el dado de Esperanza es mayor: "con Esperanza", +1 Esperanza. Si es mayor el de Miedo: "con Miedo", el DJ gana 1 Miedo.
- Foco: sigue con los jugadores solo en crítico o éxito con Esperanza. En fallo, o con Miedo, pasa al DJ.
- **En Grupo:** uno encabeza con una tirada de acción; los demás hacen antes una reacción con el rasgo que les quede. Cada éxito le suma 1 a quien encabeza; cada fallo le resta 1.
- **En Equipo** (Tag Team): una vez por sesión cada quien, gasta 3 de Esperanza para actuar junto con otro. Los dos tiran y vale la mejor para ambos. Con Esperanza, los dos ganan 1; con Miedo, el DJ gana 1 por cada uno. Si es un ataque y acierta, se suman los dos daños como un solo golpe, del tipo que elija quien la inició. Cuenta como una sola tirada de acción.
- **Reacción:** igual, pero no da ni Esperanza ni Miedo, no mueve el foco, no se puede ayudar. Resultado solo `success`/`fail`; dados iguales es éxito y anula todos los efectos (`crit`).
- Esperanza: empieza en 2, tope 6 menos cicatrices. Miedo: empieza en 1 por personaje, tope 12.

## Ataque y daño

- Ataque: contra la Dificultad del adversario. Una tirada para todos los blancos. Daño: dados del arma por Competencia + fijo (el fijo no se multiplica).
- Crítico: al total se suma el máximo de todos los dados de daño (`critBonus`), no del fijo.
- Sin arma: `(@prof)d4`, Fuerza o Destreza (la mayor), cuerpo a cuerpo, físico.
- "Usando tu rasgo de lanzamiento": tantos dados como `@cast`; si es 0 o menos, no se tira.
- Orden al recibir: inmunidad (0) → resistencia (mitad, hacia arriba) → reducción fija → umbrales. Daño de los dos tipos: hace falta resistir o ser inmune a ambos.
- PV: ≥ Grave 3, ≥ Mayor 2, menos 1, ≤ 0 nada.
- Umbrales del personaje: base de la armadura + nivel. Sin armadura: Mayor = nivel, Grave = 2 × nivel.
- Ranura de armadura: marcar 1 (por golpe, salvo `armor.perHit`) baja la gravedad un paso (`armor.steps`). No contra daño directo ni tipos en `armorBlocked`.
- `stressReduce.X = n`: si el golpe es de gravedad X (o cualquiera, `any`), marcar n Estrés baja un paso.
- Obligado a marcar Estrés sin que quepa: marca lo que quepa y, si faltó, **1 PV** (uno en total, no uno por punto). Un costo voluntario en Estrés no se puede pagar si no cabe completo. Al marcar el último Estrés queda Vulnerable hasta liberar al menos 1.
- PV y Estrés: tope 12. Armadura: tope 12.
- Último PV: movimiento de muerte.
- Adversario: al marcar su último PV cae. Esbirro (N): cae con cualquier daño, y por cada N de daño cae otro esbirro al alcance. Horda: con la mitad o más de sus PV marcados usa `damage.alt`.

## Distancias y tablero

Cada combate abre un tablero de casillas. Es la regla opcional del SRD 2.0 («Defined Ranges»):

| Distancia | Casillas |
|---|---|
| Cuerpo a cuerpo | 1 |
| Muy cerca | hasta 3 |
| Cerca | hasta 6 |
| Lejos | hasta 12 |
| Muy lejos | más de 12 |

- **Personaje:** avanza gratis hasta 6 casillas como parte de su acción. Se miden desde donde quedó tras su última tirada, así que puede corregir el paso antes de actuar. Más lejos pide una tirada de Agilidad.
- **Atacar desde lejos:** si el blanco queda a tiro con ese avance, la ficha se acerca sola por el camino más corto. Si no, la jugada se rechaza y se dice a cuántas casillas está.
- **Adversario:** hasta 6 casillas como parte de su activación. Más que eso es su acción: gasta foco y ya no actúa ese turno.
- **Paso:** un rival en pie no se atraviesa; un compañero sí, sin quedarse en su casilla.
- **Cobertura:** un obstáculo a medias da desventaja. Sin línea de visión no se puede elegir como blanco; a una casilla siempre se ve.
- **Apresado:** no avanza; ataca solo a lo que ya alcanza.
- Una partida guardada a media pelea, de antes del tablero, sigue con las distancias que lleva el DJ hasta que empiece otro combate.

## Estados

- Vulnerable: las tiradas contra él tienen ventaja. Apresado (`restrained`): no se mueve; puede actuar. Oculto: las tiradas contra él tienen desventaja; se pierde al moverse a la vista o atacar.
- El mismo estado no se acumula. Los temporales de un personaje se quitan con una tirada de acción con éxito; los de un adversario, gastando su foco.

## Turno del DJ

- Se gana foco gratis (1) cuando una tirada de acción falla o sale con Miedo, o cuando los jugadores dan una oportunidad clara.
- Cada adversario más en el mismo turno: 1 Miedo. El mismo adversario no repite foco, salvo rasgo Implacable (Relentless N): hasta N veces.
- Interrumpir a los jugadores sin foco: 1 Miedo.
- Ataque de adversario: d20 + bono contra Evasión. 20 natural acierta y es crítico (suma el máximo de los dados). Ventaja/desventaja: 2d20 y se toma el mejor/peor.
- Usar su Experiencia: 1 Miedo, suma su valor. Los rasgos dicen su costo en Miedo o Estrés.
- Esbirros en grupo: una sola tirada, el daño de cada uno se suma y es un solo golpe.
- Reacción de un adversario: d20 (+ Experiencia si gasta 1 Miedo) contra la dificultad.

## Cuentas regresivas

- `each`: −1 con cada tirada de acción. `progress`: crítico −3, éxito con Esperanza −2, éxito con Miedo −1, fallo 0. `consequence`: éxito con Miedo −1, fallo con Esperanza −2, fallo con Miedo −3. `longRest`: −1 en cada descanso largo. `manual`: la mueve el DJ.
- Al llegar a 0 se cumple; con `loop` vuelve a empezar.

## Descansos

- Corto (tope 3 seguidos): 2 movimientos por personaje entre curar heridas 1d4 + rango PV (propios o ajenos), liberar 1d4 + rango Estrés (propio), reparar 1d4 + rango ranuras (propias o ajenas), prepararse (+1 Esperanza; +2 a cada uno si dos o más eligen prepararse).
- Largo: 2 movimientos entre curar todos los PV, liberar todo el Estrés, reparar toda la armadura, prepararse, trabajar en un proyecto (avanza su cuenta).
- Antes de los movimientos se cambian cartas entre mano y bóveda sin costo. Fuera de descanso cuesta el Estrés de la carta.
- Al acabar: se renuevan usos y efectos `shortRest` (con ambos) y `longRest` (con el largo). Miedo para el DJ: 1d4 en corto; 1d4 + número de personajes en largo, sin contar a los muertos.
- Quien está inconsciente no toma parte en un descanso corto. En el largo despierta con 1 PV libre y también elige sus movimientos.

## Muerte

- **Gloria** (`blaze`): una última acción que es crítico automático; luego muere.
- **Evitar la muerte** (`avoid`): cae inconsciente hasta que le liberen 1 PV o haya descanso largo. Tira el dado de Esperanza: si es ≤ su nivel, gana una cicatriz (pierde una casilla de Esperanza para siempre). Sin casillas, el viaje termina. Si no queda nadie en pie, cualquiera de los caídos puede pedir el descanso largo (cierra el combate que siga abierto): a solas no hay aliado que lo despierte, y sin esto la partida se quedaba atorada.
- **Arriesgarlo todo** (`risk`): tira la dualidad. Esperanza mayor: sigue en pie y libera PV y Estrés por un total igual al dado de Esperanza, repartidos como quiera (primero PV). Miedo mayor: muere. Iguales: libera todo.

## Niveles

- Rangos: nivel 1; 2–4; 5–7; 8–10.
- En 2, 5 y 8: nueva Experiencia +2 y Competencia +1. En 5 y 8 se borran las marcas de rasgos mejorados.
- Cada nivel: 2 avances, +1 a los umbrales (ya sale del nivel), una carta de dominio de nivel ≤ el propio, y puede cambiar una carta por otra de nivel igual o menor.
- Casillas por rango (se puede gastar en un rango ya alcanzado):

| Avance | Casillas por rango | Rangos |
|---|---|---|
| `traits`: +1 a dos rasgos sin marcar, y se marcan | 3 | 2, 3, 4 |
| `hp`: una casilla de PV | 2 | 2, 3, 4 |
| `stress`: una casilla de Estrés | 2 | 2, 3, 4 |
| `experiences`: +1 a dos Experiencias | 1 | 2, 3, 4 |
| `card`: una carta de dominio más (tope de nivel: 4 en rango 2, 7 en rango 3) | 1 | 2, 3, 4 |
| `evasion`: +1 | 1 | 2, 3, 4 |
| `subclass`: siguiente carta de subclase; cierra `multiclass` en ese rango | 1 | 3, 4 |
| `proficiency`: +1; gasta los dos avances | 1 | 3, 4 |
| `multiclass`: otra clase, su rasgo de clase, un dominio y la carta de fundamento; gasta los dos avances; una vez en la vida; cartas de ese dominio hasta la mitad del nivel | 1 | 3, 4 |

## Creación

Clase y subclase; ascendencia (mixta: primer rasgo de una y segundo de otra) y comunidad; rasgos +2, +1, +1, 0, 0, −1; Evasión y PV de la clase, 6 de Estrés, 2 de Esperanza, Competencia 1; un arma principal de dos manos, o principal y secundaria de una mano, de rango 1 (las de daño mágico piden rasgo de lanzamiento); una armadura de rango 1; antorcha, cuerda, provisiones, un puñado de oro, poción menor de salud o de aguante, y un objeto de clase; dos Experiencias +2; dos cartas de nivel 1 de los dominios de la clase; historia y conexiones.

## Equipo

- Mano: hasta 5 cartas; el resto en la bóveda. Dos manos como máximo en armas. Hasta 2 armas guardadas; cambiar en peligro cuesta 1 Estrés. La armadura no se cambia en peligro. Nada de rango mayor al propio.
- Una sola función decide qué se puede (`src/engine/gear.ts`): la usan la hoja, el servidor y el DJ.
- Objetos que se visten: cabe uno en hombros, cabeza, manos, muñecas y pies; en cuello, cintura, dedos, ojos y cuerpo, varios. Es orden de la mesa, no regla: ponérselos o quitárselos es gratis y no cambia lo que hacen.
- El lugar sale del catálogo (`content/arte.json`) o, en lo que inventa el DJ, de la primera palabra conocida del nombre (`src/engine/gear-words.ts`).
- Los objetos con efecto permanente cuentan mientras se llevan. Reliquias (+1 a un rasgo): solo una.
- Oro: 10 puñados = 1 bolsa; 10 bolsas = 1 cofre; tope 1 cofre.

## Encuentros

Presupuesto: 3 × personajes + 2. Costo: grupo de esbirros (tantos como personajes) 1; social o apoyo 1; horda, tirador, acechador o estándar 2; líder 3; bruto 4; solitario 5. Ajustes: −1 más fácil o corto; −2 si hay dos o más solitarios; −2 si se suma 1d4 al daño de todos; +1 si hay un adversario de rango menor; +1 sin bruto, horda, líder ni solitario; +2 más difícil o largo.
