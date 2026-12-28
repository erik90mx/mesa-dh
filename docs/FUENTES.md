# De dónde sale el contenido

`content/` se arma con material público del juego (System Reference Document, licencia DPCGL). Los archivos bajados van en `fuentes/`, fuera de git; con estas direcciones se vuelven a bajar.

| Carpeta en `fuentes/` | Origen | Versión |
|---|---|---|
| `foundry-packs/`, `foundry-lang/` | https://github.com/Foundryborne/daggerheart (`src/packs`, `lang/en.json`) | commit `020222aa9e1563a3796047e1d7817366b2a41c91`, v2.14.1 |
| `es/` | https://github.com/erizocosmico/fvtt-daggerheart-es (`compendium`, `lang`) | commit `6a1e61e3b17dd8eb97a1150b199629c8d050d8d2` |
| `srd-md/` | https://github.com/JHerrin00/daggerheart-srd-2.0 | commit `e30aeb70d6c002af1b3fd783c037a45ec79cb984` |
| `srd2.txt`, `license2.txt` | PDF oficiales del SRD 2.0 y de la licencia DPCGL 2.0, https://www.daggerheart.com | agosto de 2026 |

## Qué se hizo con él

- `tools/convertir.ts` pasa las fichas a `content/base.json`: mismos textos en inglés, ordenados por campos y con los efectos escritos como datos para el motor de reglas.
- `tools/traducir.ts` y correcciones a mano llenan `content/es.json`. Parte viene de la traducción de erizocosmico.
- `content/marcos.json` resume en español los marcos de campaña que trae el SRD.
- `content/libro/` trae las páginas de explicación del libro de reglas, redactadas en español a partir del SRD 2.0: un archivo por capítulo e `indice.json` con el orden.
- `content/arte.json` solo guarda direcciones de las ilustraciones que ya sirve Open Game Master; aquí no hay imágenes.
- Ocho armas salen del SRD 1.0; lo demás, del 2.0.

## Qué no debe entrar

Texto, mapas, arte o logotipos de los libros de venta, ni nada que no esté en el SRD. Antes de agregar contenido, comprobar que aparece en `srd2.txt`.

## Licencia

El contenido queda bajo la [DPCGL](https://darringtonpress.com/license), no bajo MIT. Pide dar crédito, enlazar el material y la licencia, y decir si hubo cambios: todo eso está en `NOTICE.md` y en la última página del libro de reglas. El nombre del juego no lleva la marca: «Daggerheart» solo aparece en frases como «compatible con Daggerheart™» y en los créditos.

Esa licencia nombra los formatos en que se puede compartir contenido adaptado, y un juego web no figura entre ellos. Quien quiera publicar el suyo debe leerla y decidir; si los dueños del juego piden retirar este contenido, se retira.
