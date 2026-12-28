import type { Catalog } from './idioma.ts';
import { agregaTextos } from './idioma.ts';
import { IDIOMA } from '../idiomas/cliente.ts';

const sufijo = IDIOMA === 'es' ? '' : `.${IDIOMA}`;
let modulos: Record<string, () => Promise<{ default: Catalog }>> = {};
try {
  modulos = import.meta.glob<{ default: Catalog }>('../web/motor/textos-cuenta*.gen.json');
} catch {
  // Node sin Vite: los textos se cargan por ruta más abajo.
}
const cargar = modulos[`../web/motor/textos-cuenta${sufijo}.gen.json`];
if (cargar) {
  agregaTextos((await cargar()).default);
} else {
  try {
    const ruta = new URL(`../web/motor/textos-cuenta${sufijo}.gen.json`, import.meta.url).href;
    const modulo = (await import(/* @vite-ignore */ ruta, { with: { type: 'json' } })) as {
      default?: Catalog;
    };
    if (modulo.default) agregaTextos(modulo.default);
  } catch {
    // Sin textos de esta parte.
  }
}
