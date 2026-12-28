// Lo que el servidor manda ya armado en español ("Kael marca 2 de Estrés."), en el idioma de quien lee.
import type { Idioma } from './idioma.ts';
import { plantilla, type Catalogo } from './texto.ts';

/** Nombres del contenido: en el idioma de la mesa, y en el de quien lee. */
export type Nombres = ReadonlyMap<string, string>;

export interface Lector {
  /** Una línea o varias frases seguidas; lo que no reconoce se queda como está. */
  linea(texto: string): string;
  /** Un nombre, una etiqueta o un valor suelto. */
  valor(texto: string): string;
}

export function creaLector(idioma: Idioma, catalogo: Catalogo, nombres: Nombres = new Map()): Lector {
  const valor = (texto: string): string => nombres.get(texto) ?? plantilla(texto, catalogo, idioma);
  return { valor, linea: valor };
}
