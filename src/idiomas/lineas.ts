// Lo que el servidor manda ya armado en español ("Kael marca 2 de Estrés."), en el idioma de quien lee.
import type { Idioma } from './idioma.ts';
import { plantilla, rellena, type Catalogo } from './texto.ts';

/** Nombres del contenido: en el idioma de la mesa, y en el de quien lee. */
export type Nombres = ReadonlyMap<string, string>;

export interface Lector {
  /** Una línea o varias frases seguidas; lo que no reconoce se queda como está. */
  linea(texto: string): string;
  /** Un nombre, una etiqueta o un valor suelto. */
  valor(texto: string): string;
}

interface Patron {
  clave: string;
  fijas: number;
  regex: RegExp | null;
  grupos: number[];
}

interface Resultado {
  ok: boolean;
  valor: string;
}

const MAX_CACHE = 2000;
const HUECO = /\{(\d+)\}/g;

function cuentaFijas(clave: string): number {
  let n = 0;
  for (const c of clave.replace(HUECO, '')) if (/\p{L}/u.test(c)) n += 1;
  return n;
}

function escapaRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function compilaPatron(patron: Patron): Patron {
  if (patron.regex) return patron;
  const trozos: string[] = [];
  const grupos: number[] = [];
  let ultimo = 0;
  for (const m of patron.clave.matchAll(HUECO)) {
    const en = m.index ?? 0;
    if (en > ultimo) trozos.push(escapaRegex(patron.clave.slice(ultimo, en)));
    trozos.push('(.+?)');
    grupos.push(Number(m[1]));
    ultimo = en + m[0].length;
  }
  if (ultimo < patron.clave.length) trozos.push(escapaRegex(patron.clave.slice(ultimo)));
  patron.regex = new RegExp(`^${trozos.join('')}$`, 'su');
  patron.grupos = grupos;
  return patron;
}

function recuerda<T>(cache: Map<string, T>, clave: string, valor: T): void {
  if (!cache.has(clave) && cache.size >= MAX_CACHE) {
    const primero = cache.keys().next().value;
    if (primero !== undefined) cache.delete(primero);
  }
  cache.set(clave, valor);
}

function minusculaInicial(texto: string): string {
  return texto.replace(/\p{L}/u, (letra) => letra.toLocaleLowerCase());
}

function ajustaInicial(original: string, traducido: string): string {
  const enOriginal = /\p{L}/u.exec(original);
  if (!enOriginal) return traducido;
  const letraOriginal = enOriginal[0];
  const esMayuscula = letraOriginal !== letraOriginal.toLocaleLowerCase() && letraOriginal === letraOriginal.toLocaleUpperCase();
  const enTraducido = /\p{L}/u.exec(traducido);
  if (!enTraducido) return traducido;
  const letra = enTraducido[0];
  const nueva = esMayuscula ? letra.toLocaleUpperCase() : letra.toLocaleLowerCase();
  const i = enTraducido.index;
  return `${traducido.slice(0, i)}${nueva}${traducido.slice(i + letra.length)}`;
}

export function creaLector(idioma: Idioma, catalogo: Catalogo, nombres: Nombres = new Map()): Lector {
  const patrones: Patron[] = Object.keys(catalogo.mesa)
    .filter((clave) => /\{\d+\}/.test(clave))
    .map((clave) => ({ clave, fijas: cuentaFijas(clave), regex: null, grupos: [] }))
    .filter((p) => p.fijas >= 4)
    .sort((a, b) => b.fijas - a.fijas);

  const cacheValor = new Map<string, Resultado>();
  const cacheLinea = new Map<string, string>();

  function tieneClave(clave: string): boolean {
    return Object.hasOwn(catalogo.mesa, clave) || Object.hasOwn(catalogo.web, clave);
  }

  function traduceExacta(clave: string): string {
    const valores: unknown[] = [];
    return rellena(plantilla(clave, catalogo, idioma, valores), valores);
  }

  function buscaInicial(texto: string): { clave: string; valor: string } | null {
    const normal = minusculaInicial(texto);
    const mirar = (frases: Record<string, unknown>): { clave: string; valor: string } | null => {
      for (const clave of Object.keys(frases)) {
        if (clave === texto || clave.includes('{')) continue;
        if (minusculaInicial(clave) === normal) {
          return { clave, valor: ajustaInicial(texto, traduceExacta(clave)) };
        }
      }
      return null;
    };
    return mirar(catalogo.mesa) ?? mirar(catalogo.web);
  }

  function coincidenciaPatron(texto: string, pila: Set<string>): { clave: string; valores: unknown[] } | null {
    for (const patron of patrones) {
      compilaPatron(patron);
      const m = patron.regex!.exec(texto);
      if (!m) continue;
      const valores: unknown[] = [];
      const vistos = new Set<number>();
      let max = -1;
      for (let i = 0; i < patron.grupos.length; i += 1) {
        const num = patron.grupos[i];
        if (num > max) max = num;
      }
      for (let i = 0; i <= max; i += 1) valores[i] = '';
      for (let i = 0; i < patron.grupos.length; i += 1) {
        const num = patron.grupos[i];
        const crudo = m[i + 1] ?? '';
        if (vistos.has(num)) continue;
        vistos.add(num);
        const leido = valorConPila(crudo, pila);
        valores[num] = leido.valor;
      }
      return { clave: patron.clave, valores };
    }
    return null;
  }

  function parteLista(texto: string): string[] | null {
    if (!texto.includes(', ') && !texto.includes(' y ')) return null;
    if (/[.!?]\s*$/u.test(texto) && !texto.includes(', ')) {
      // Una frase con " y " no es una lista; las listas de valores no suelen terminar en punto.
      return null;
    }
    let items: string[];
    if (texto.includes(', ')) {
      const trozos = texto.split(', ');
      const ultimo = trozos.pop() ?? '';
      const idx = ultimo.lastIndexOf(' y ');
      if (idx < 0) return null;
      items = [...trozos, ultimo.slice(0, idx), ultimo.slice(idx + 3)];
    } else {
      const idx = texto.lastIndexOf(' y ');
      if (idx <= 0) return null;
      items = [texto.slice(0, idx), texto.slice(idx + 3)];
    }
    if (items.length < 2) return null;
    const limpios = items.map((item) => item.trim());
    if (limpios.some((item) => !item)) return null;
    return limpios;
  }

  function valorConPila(texto: string, pila: Set<string>): Resultado {
    const cacheado = cacheValor.get(texto);
    if (cacheado) return cacheado;
    if (pila.has(texto)) return { ok: false, valor: texto };
    pila.add(texto);
    try {
      const resultado = valorSinCache(texto, pila);
      recuerda(cacheValor, texto, resultado);
      return resultado;
    } finally {
      pila.delete(texto);
    }
  }

  function valorSinCache(texto: string, pila: Set<string>): Resultado {
    // 1. Nombre exacto del contenido.
    if (nombres.has(texto)) return { ok: true, valor: nombres.get(texto)! };

    // 2. Clave exacta del catálogo.
    if (tieneClave(texto)) return { ok: true, valor: traduceExacta(texto) };

    // 3. La misma frase cambiando solo la mayúscula inicial (se conserva la del texto).
    const inicial = buscaInicial(texto);
    if (inicial) return { ok: true, valor: inicial.valor };

    // 4. Listas: A, B y C, por partes, con la conjunción traducida si existe.
    const partes = parteLista(texto);
    if (partes) {
      const claveY = '{0} y {1}';
      const leidas = partes.map((parte) => valorConPila(parte, pila).valor);
      const une = (a: string, b: string): string => {
        const valores = [a, b];
        return rellena(plantilla(claveY, catalogo, idioma, valores), valores);
      };
      const n = leidas.length;
      const final = une(leidas[n - 2], leidas[n - 1]);
      const salida = n === 2 ? final : `${leidas.slice(0, n - 2).join(', ')}, ${final}`;
      return { ok: true, valor: salida };
    }

    // 5. Plantilla de las claves de mesa con huecos.
    const coincidencia = coincidenciaPatron(texto, pila);
    if (coincidencia) {
      const valores = coincidencia.valores;
      const traducida = rellena(plantilla(coincidencia.clave, catalogo, idioma, valores), valores);
      return { ok: true, valor: traducida };
    }

    return { ok: false, valor: texto };
  }

  function valor(texto: string): string {
    return valorConPila(texto, new Set()).valor;
  }

  function exactaOPlantilla(texto: string, pila: Set<string>): Resultado {
    if (tieneClave(texto)) return { ok: true, valor: traduceExacta(texto) };
    const coincidencia = coincidenciaPatron(texto, pila);
    if (coincidencia) {
      const valores = coincidencia.valores;
      const traducida = rellena(plantilla(coincidencia.clave, catalogo, idioma, valores), valores);
      return { ok: true, valor: traducida };
    }
    return { ok: false, valor: texto };
  }

  function lineaInterno(texto: string): string {
    const directo = exactaOPlantilla(texto, new Set());
    if (directo.ok) return directo.valor;
    const re = /\. (?=[\p{Lu}¿¡])/gu;
    let inicio = 0;
    let hubo = false;
    const trozos: string[] = [];
    let m: RegExpExecArray | null;
    while ((m = re.exec(texto))) {
      hubo = true;
      const fin = m.index + 1;
      trozos.push(texto.slice(inicio, fin));
      inicio = m.index + 2;
    }
    if (!hubo) return texto;
    trozos.push(texto.slice(inicio));
    return trozos
      .map((trozo) => {
        const r = exactaOPlantilla(trozo, new Set());
        if (r.ok) return r.valor;
        if (trozo.endsWith('.')) {
          const sinPunto = trozo.slice(0, -1);
          const r2 = exactaOPlantilla(sinPunto, new Set());
          if (r2.ok) return `${r2.valor}.`;
        }
        return trozo;
      })
      .join(' ');
  }

  function linea(texto: string): string {
    const cacheado = cacheLinea.get(texto);
    if (cacheado !== undefined) return cacheado;
    const resultado = lineaInterno(texto);
    recuerda(cacheLinea, texto, resultado);
    return resultado;
  }

  return { valor, linea };
}
