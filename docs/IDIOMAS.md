# Idiomas

Mesa DH se lee en los siete idiomas de Open Game Master: español, inglés, francés, alemán, chino simplificado, turco y ruso. Se elige en Ajustes y vale para los dos juegos: es la misma preferencia (`odm.locale` y la cookie `odm_locale`). «Automático» sigue al idioma del servidor (Panel) y, si no tiene, al navegador.

**El código se escribe en español, como siempre.** No hay que envolver nada: la construcción encuentra las frases y las cambia por su traducción. Si a una le falta, se lee en español.

## Tres idiomas distintos

| | Lo decide | Afecta |
|---|---|---|
| Quien lee | Ajustes, en cada aparato | Menús, hoja, cartas, libro de reglas, avisos y rechazos |
| La mesa | «Idioma de la historia», al crear la partida (`campaign.language`, `es` si falta) | Lo que narra el DJ y los nombres que guarda la partida |
| El motor de reglas y las herramientas del DJ | Fijo: español | Las líneas de la crónica se guardan en español y se traducen al mostrarlas |

## De la frase a la pantalla

1. `tools/idiomas/extrae.mjs` lee cada archivo con el analizador de Vite y encuentra las frases: texto y atributos visibles de JSX, y cadenas y plantillas que son una frase. La clave es la frase en español con `{0}`, `{1}`… en lugar de los valores: `` `${quien} marca ${n} PV` `` es `{0} marca {1} PV`.
2. Una condición con textos dentro de una frase da una frase entera por caso, para que cada idioma la ordene a su modo: `` `${n} carta${n === 1 ? '' : 's'}` `` da `{0} carta` y `{0} cartas`.
3. `tools/idiomas/vite.mjs` cambia cada frase por `_t('clave', [valores])` o `_r(…)` si algún valor es un elemento de React. Solo al construir la web y en las pruebas; Node corre `src/` tal cual, en español.
4. `src/idiomas/cliente.ts` carga el catálogo antes que la aplicación. Cambiar de idioma recarga la página.

Cuando el analizador no acierta, se le dice en el código: `// idiomas: textos` antes de una declaración hace frase cada cadena suya, y `// idiomas: no` ninguna. Una comparación (`=== 'Texto'`, `startsWith('Texto')`) nunca se traduce: no compares contra lo que se ve, compara contra el dato.

## Lo que llega del servidor

El servidor y el motor escriben en español. Quien lee lo recibe traducido al mostrarlo: `leeLinea` y `leeValor` (`cliente.ts`) reconocen la frase por su plantilla y traducen también los nombres que lleva dentro. El servidor usa `traductorDe(idiomaDe(peticion))` para lo que arma en el momento, como el libro.

## Archivos

| Archivo | Qué es |
|---|---|
| `content/idiomas/<idioma>.json` | Frases de la interfaz: `mesa` (motor, servidor y DJ) y `web` |
| `content/idiomas/motor.<idioma>.json` | Correcciones a los textos de Open Game Master, como `src/puertos/textos.json` en español |
| `content/<idioma>.json` | Reglas y cartas por id, como `content/es.json`. El inglés es `content/base.json` |
| `content/marcos.<idioma>.json` | Marcos de campaña por id |
| `content/libro/<idioma>/` | Prosa del libro; en español, `content/libro/` |
| `content/glosarios/<idioma>.json` | Palabras del juego, para que todo las diga igual |

## Al cambiar textos

`npm run idiomas` dice qué falta en cada idioma. Si además encuentra `LLM_BASE_URL`, `LLM_MODEL` y `LLM_API_KEY` en el entorno, lo traduce con ese modelo; lo ya traducido no se vuelve a pedir. `-- --idioma de` lo limita a un idioma, y `--app`, `--motor` y `--libro` a una parte. El libro recuerda lo traducido por sección en `datos/idiomas/`, que no va en git: sin esa carpeta, `--libro` lo pide todo de nuevo. `test/idiomas-*.test.ts` revisa que cada traducción conserve sus valores.
