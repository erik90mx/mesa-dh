// Piezas compartidas por los traductores de contenido, frases, motor y libro.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Glosario, LlmConfig } from '../traducir.ts';

export const IDIOMAS_CONTENIDO = ['fr', 'de', 'zh', 'tr', 'ru'] as const;
export type IdiomaContenido = (typeof IDIOMAS_CONTENIDO)[number];
export const IDIOMAS_FRASES = ['en', 'fr', 'de', 'zh', 'tr', 'ru'] as const;
export type IdiomaFrase = (typeof IDIOMAS_FRASES)[number];

export const NOMBRE_IDIOMA_EN: Record<string, string> = {
  en: 'English',
  fr: 'French',
  de: 'German',
  zh: 'Simplified Chinese',
  tr: 'Turkish',
  ru: 'Russian',
};

export interface GlosarioContenido extends Glosario {
  notas: string;
}

export interface GlosarioRevision {
  notas?: string;
  terminos?: Record<string, string>;
  nombres?: Record<string, string>;
  dominios?: Record<string, string>;
  correcciones?: Record<string, string>;
  propios?: string[];
}

export interface DependenciasLlm {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

export interface ResultadoCache {
  xx: string;
  motivos: string[];
}

export function compararTexto(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function sha256(texto: string): string {
  return createHash('sha256').update(texto, 'utf8').digest('hex');
}

export function escaparRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function contarOcurrencia(texto: string, buscado: string): number {
  if (!buscado) return 0;
  return texto.split(buscado).length - 1;
}

export function agregarConteo(mapa: Map<string, number>, token: string): void {
  mapa.set(token, (mapa.get(token) ?? 0) + 1);
}

export function restarConteo(mapa: Map<string, number>, token: string, cantidad: number): boolean {
  const hay = mapa.get(token) ?? 0;
  if (hay < cantidad) return false;
  if (hay === cantidad) mapa.delete(token);
  else mapa.set(token, hay - cantidad);
  return true;
}

export function mapasIguales(a: Map<string, number>, b: Map<string, number>): boolean {
  if (a.size !== b.size) return false;
  for (const [clave, cantidad] of a) {
    if ((b.get(clave) ?? 0) !== cantidad) return false;
  }
  return true;
}

const NUMEROS_PALABRA_EN: Array<[string, string]> = [
  ['twelve', '12'], ['eleven', '11'], ['seven', '7'], ['three', '3'], ['eight', '8'],
  ['four', '4'], ['five', '5'], ['nine', '9'], ['once', '1'], ['twice', '2'],
  ['double', '2'], ['both', '2'], ['half', '1/2'], ['third', '1/3'], ['six', '6'],
  ['ten', '10'], ['two', '2'], ['one', '1'],
];

const NUMEROS_PALABRA_ES: Array<[string, string]> = [
  ['tercera', '1/3'], ['tercero', '1/3'], ['tercio', '1/3'], ['tercer', '1/3'],
  ['ambas', '2'], ['ambos', '2'], ['doble', '2'], ['mitad', '1/2'], ['media', '1/2'],
  ['doce', '12'], ['once', '11'], ['siete', '7'], ['nueve', '9'], ['cuatro', '4'],
  ['cinco', '5'], ['ocho', '8'], ['diez', '10'], ['tres', '3'], ['seis', '6'],
  ['dos', '2'], ['uno', '1'], ['una', '1'], ['un', '1'],
];

export function extraerDadosYDigitos(texto: string): { dados: Map<string, number>; numeros: Map<string, number> } {
  const dados = new Map<string, number>();
  const resto = texto.replace(/(?<![A-Za-z0-9])(\d*)[dD](\d+)(?!\d)/g, (_m, cantidad: string, caras: string) => {
    const n = cantidad ? Number.parseInt(cantidad, 10) : 1;
    agregarConteo(dados, `${n}d${Number.parseInt(caras, 10)}`);
    return ' ';
  });
  const numeros = new Map<string, number>();
  let sinFracciones = resto;
  sinFracciones = sinFracciones.replace(
    /(?<![A-Za-z0-9])(\d+)\s*\/\s*(\d+)(?![A-Za-z0-9])/g,
    (_m, num: string, den: string) => {
      agregarConteo(numeros, `${Number.parseInt(num, 10)}/${Number.parseInt(den, 10)}`);
      return ' ';
    },
  );
  for (const match of sinFracciones.matchAll(/\d+/g)) {
    agregarConteo(numeros, String(Number.parseInt(match[0], 10)));
  }
  return { dados, numeros };
}

function extraerPalabrasNumero(
  texto: string,
  lista: Array<[string, string]>,
  frases: Array<[RegExp, string]>,
): Map<string, number> {
  const numeros = new Map<string, number>();
  let resto = texto;
  for (const [regex, token] of frases) {
    resto = resto.replace(regex, () => {
      agregarConteo(numeros, token);
      return ' ';
    });
  }
  const mapa = new Map(lista);
  const ordenadas = [...lista].sort((a, b) => b[0].length - a[0].length);
  const patron = ordenadas.map(([palabra]) => escaparRegex(palabra)).join('|');
  if (patron) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${patron})(?![\\p{L}\\p{N}_])`, 'giu');
    resto.replace(re, (match) => {
      const token = mapa.get(match.toLocaleLowerCase('en'));
      if (token) agregarConteo(numeros, token);
      return ' ';
    });
  }
  return numeros;
}

export function extraerPalabrasNumeroIngles(texto: string): Map<string, number> {
  return extraerPalabrasNumero(
    texto,
    NUMEROS_PALABRA_EN,
    [[/\b(?:a|one)\s+third\b/giu, '1/3']],
  );
}

export function extraerPalabrasNumeroEspanol(texto: string): Map<string, number> {
  return extraerPalabrasNumero(
    texto,
    NUMEROS_PALABRA_ES,
    [[/(?<![\p{L}\p{N}_])(?:un|una)\s+(?:tercio|tercera|tercero|tercer)(?![\p{L}\p{N}_])/giu, '1/3']],
  );
}

export function motivosDadosNumeros(fuente: string, xx: string, origen: 'en' | 'es'): string[] {
  const motivos: string[] = [];
  const enDatos = extraerDadosYDigitos(fuente);
  const xxDatos = extraerDadosYDigitos(xx);
  if (!mapasIguales(enDatos.dados, xxDatos.dados)) motivos.push('dados distintos');

  const restanteXx = new Map(xxDatos.numeros);
  let numerosBien = true;
  for (const [token, cantidad] of enDatos.numeros) {
    if (!restarConteo(restanteXx, token, cantidad)) {
      numerosBien = false;
      break;
    }
  }
  if (numerosBien && restanteXx.size > 0) {
    const permitidos = origen === 'en'
      ? extraerPalabrasNumeroIngles(fuente)
      : extraerPalabrasNumeroEspanol(fuente);
    if (origen === 'en') {
      const articulos = (fuente.match(/\b(?:a|an)\b/giu) ?? []).length;
      if (articulos > 0) {
        permitidos.set('1', (permitidos.get('1') ?? 0) + articulos);
      }
    }
    for (const [token, cantidad] of restanteXx) {
      if (!restarConteo(permitidos, token, cantidad)) {
        numerosBien = false;
        break;
      }
    }
  }
  if (!numerosBien) motivos.push('números distintos');
  return motivos;
}

export function contarLineasLista(texto: string): number {
  return texto.split(/\r?\n/).filter((linea) => /^\s*-\s/.test(linea)).length;
}

export function extraerLlaves(texto: string): string[] {
  return [...texto.matchAll(/\{[^{}]*\}/g)].map((match) => match[0]);
}

export function contarPalabras(texto: string): number {
  return (texto.match(/[\p{L}\p{N}]+/gu) ?? []).length;
}

export function apareceTermino(texto: string, termino: string): boolean {
  const limpio = termino.trim();
  if (!limpio) return false;
  const cuerpo = limpio.split(/\s+/).map(escaparRegex).join('\\s+');
  const re = new RegExp(`(?<![\\p{L}\\p{N}_])${cuerpo}s?(?![\\p{L}\\p{N}_])`, 'iu');
  return re.test(texto);
}

const NOMBRES_PROTEGIDOS = ['Mesa DH', 'Open Game Master', 'D&D', 'DH'];

export const RE_CIRILICO = /\p{Script=Cyrillic}/u;
export const RE_HAN = /\p{Script=Han}/u;
export const RE_KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;

export function revisa(
  en: string,
  xx: string,
  idioma: string,
  glosario: GlosarioRevision = {},
): string[] {
  const motivos: string[] = [];
  if (typeof xx !== 'string' || xx.trim() === '') {
    if (en.trim() !== '') motivos.push('traducción vacía');
    return motivos;
  }

  motivos.push(...motivosDadosNumeros(en, xx, 'en'));
  if (contarOcurrencia(en, '**') !== contarOcurrencia(xx, '**')) motivos.push('negritas ** distintas');
  if (contarLineasLista(en) !== contarLineasLista(xx)) motivos.push('líneas de lista distintas');

  const llavesEn = extraerLlaves(en).sort(compararTexto);
  const llavesXx = extraerLlaves(xx).sort(compararTexto);
  if (llavesEn.length !== llavesXx.length || llavesEn.some((valor, i) => valor !== llavesXx[i])) {
    motivos.push('trozos entre llaves distintos');
  }

  const palabras = contarPalabras(en);
  if (idioma === 'ru') {
    if (palabras >= 3 && !RE_CIRILICO.test(xx)) motivos.push('falta cirílico en ruso');
  } else if (idioma === 'zh') {
    if (palabras >= 3 && !RE_HAN.test(xx)) motivos.push('falta han en chino');
  } else if (RE_CIRILICO.test(xx) || RE_HAN.test(xx) || RE_KANA.test(xx)) {
    motivos.push('caracteres cirílicos, han o kana no permitidos');
  }

  if (en.length > 60) {
    const proporcion = xx.length / en.length;
    const minimo = idioma === 'zh' ? 0.12 : 0.55;
    const maximo = idioma === 'zh' ? 1.1 : 2.3;
    if (proporcion < minimo || proporcion > maximo) {
      motivos.push(`largo fuera de rango (${proporcion.toFixed(2)}x)`);
    }
  }

  if (palabras >= 4 && en.trim() === xx.trim()) {
    motivos.push('igual al inglés');
  }

  const terminos: string[] = [];
  for (const [enTerm, xxTerm] of Object.entries(glosario.terminos ?? {})) {
    const a = enTerm.trim();
    const b = typeof xxTerm === 'string' ? xxTerm.trim() : '';
    if (!a || !b) continue;
    if (a.toLocaleLowerCase('en') === b.toLocaleLowerCase('en')) continue;
    if (apareceTermino(xx, a)) terminos.push(a);
  }
  if (terminos.length > 0) {
    motivos.push(`términos en inglés del glosario: ${[...new Set(terminos)].join(', ')}`);
  }

  return motivos;
}

export type FormasFrase = { n: number } & Partial<Record<Intl.LDMLPluralRule, string>>;

// ------------------------------------------------------------ revisión de frases

function motivosEscritura(es: string, xx: string, idioma: string): string[] {
  let limpio = xx;
  for (const nombre of NOMBRES_PROTEGIDOS) {
    const tokens = nombre.split(/\s+/).map(escaparRegex).join('\\s+');
    limpio = limpio.replace(new RegExp(`(?<![\\p{L}\\p{N}_])${tokens}(?![\\p{L}\\p{N}_])`, 'giu'), ' ');
  }
  limpio = limpio
    .replace(/\d*[dD]\d+/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/@[\p{L}\p{N}_-]+/gu, ' ');
  // Las abreviaturas y siglas en mayúsculas se permiten (GM, NPC, D&D ya se quitó).
  limpio = limpio.replace(/(?<![\p{L}\p{N}_])\p{Script=Latin}{2,8}(?![\p{L}\p{N}_])/gu, (token) =>
    token === token.toLocaleUpperCase('en') ? ' ' : token,
  );
  for (const match of limpio.matchAll(/\p{L}/gu)) {
    const letra = match[0];
    const esLatin = /\p{Script=Latin}/u.test(letra);
    const esCirilico = /\p{Script=Cyrillic}/u.test(letra);
    const esHan = /\p{Script=Han}/u.test(letra);
    if (idioma === 'ru') {
      if (esLatin || (!esCirilico && !esLatin)) return ['letras de otra escritura'];
    } else if (idioma === 'zh') {
      if (esLatin || (!esHan && !esLatin)) return ['letras de otra escritura'];
    } else if (!esLatin) {
      return ['letras de otra escritura'];
    }
  }
  void es;
  return [];
}

function finalDeFrase(texto: string): string {
  const limpio = texto.trimEnd();
  if (limpio.endsWith('...') || limpio.endsWith('…') || limpio.endsWith('……')) return '…';
  const ultimo = Array.from(limpio).at(-1) ?? '';
  const mapa: Record<string, string> = {
    '.': '.',
    '。': '.',
    '．': '.',
    '…': '…',
    '?': '?',
    '？': '?',
    ':': ':',
    '：': ':',
    '!': '!',
    '！': '!',
  };
  return mapa[ultimo] ?? 'none';
}

function revisarFormasFrase(es: string, xx: FormasFrase, idioma: string): string[] {
  const motivos: string[] = [];
  if (!Number.isInteger(xx.n) || xx.n < 0) motivos.push('formas sin n válido');
  const entradas = Object.entries(xx as unknown as Record<string, unknown>)
    .filter(([clave, valor]) => clave !== 'n' && typeof valor === 'string') as Array<[string, string]>;
  if (entradas.length === 0) {
    motivos.push('formas vacías');
    return motivos;
  }
  for (const [, texto] of entradas) {
    motivos.push(...revisaFrase(es, texto, idioma));
  }
  return [...new Set(motivos)];
}

export function revisaFrase(es: string, xx: string | FormasFrase, idioma: string): string[] {
  if (xx && typeof xx === 'object' && !Array.isArray(xx)) {
    return revisarFormasFrase(es, xx, idioma);
  }
  if (typeof xx !== 'string' || xx.trim() === '') return ['traducción vacía'];

  const motivos: string[] = [];
  const llavesEs = extraerLlaves(es).sort(compararTexto);
  const llavesXx = extraerLlaves(xx).sort(compararTexto);
  if (llavesEs.length !== llavesXx.length || llavesEs.some((v, i) => v !== llavesXx[i])) {
    motivos.push('marcadores {n} distintos');
  }

  if ((es.split('**').length - 1) !== (xx.split('**').length - 1)) {
    motivos.push('negritas ** distintas');
  }

  motivos.push(...motivosEscritura(es, xx, idioma));

  if (contarPalabras(es) >= 3 && xx.trim() === es.trim()) {
    motivos.push('igual al español');
  }

  const maximo = idioma === 'zh' ? 1.2 * es.length : 2.2 * es.length + 12;
  if (xx.length > maximo) {
    motivos.push(`largo fuera de rango (${(xx.length / Math.max(1, es.length)).toFixed(2)}x)`);
  }

  if (finalDeFrase(es) !== finalDeFrase(xx)) {
    motivos.push(`final distinto (${finalDeFrase(es)} ≠ ${finalDeFrase(xx)})`);
  }

  return motivos;
}

// ------------------------------------------------------------ glosario y caché

export function mapaDeStrings(valor: unknown): Record<string, string> {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return {};
  const out: Record<string, string> = {};
  for (const [clave, entrada] of Object.entries(valor as Record<string, unknown>)) {
    if (typeof entrada === 'string') out[clave] = entrada;
  }
  return out;
}

export function cargarGlosarioContenido(rootDir: string, idioma: string): GlosarioContenido {
  const ruta = join(rootDir, 'content', 'glosarios', `${idioma}.json`);
  if (!existsSync(ruta)) {
    return { notas: '', terminos: {}, nombres: {}, dominios: {}, correcciones: {} };
  }
  let raw: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(readFileSync(ruta, 'utf8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      raw = parsed as Record<string, unknown>;
    }
  } catch {
    raw = {};
  }
  const nombres = mapaDeStrings(raw.nombres);
  return {
    notas: typeof raw.notas === 'string' ? raw.notas : '',
    terminos: mapaDeStrings(raw.terminos),
    nombres,
    dominios: mapaDeStrings(raw.dominios),
    // Una clase o una ascendencia se llama siempre como dice el glosario.
    correcciones: { ...nombres, ...mapaDeStrings(raw.correcciones) },
  };
}

export function leerCacheResultado(ruta: string, idioma: string): ResultadoCache | null {
  if (!existsSync(ruta)) return null;
  try {
    const data = JSON.parse(readFileSync(ruta, 'utf8')) as Partial<Record<string, unknown>>;
    let xx: unknown = data[idioma];
    if (typeof xx !== 'string' && typeof data.xx === 'string') xx = data.xx;
    if (typeof xx !== 'string') return null;
    return {
      xx,
      motivos: Array.isArray(data.motivos)
        ? data.motivos.filter((motivo): motivo is string => typeof motivo === 'string')
        : [],
    };
  } catch {
    return null;
  }
}

export function escribirJson(ruta: string, valor: unknown): void {
  mkdirSync(dirname(ruta), { recursive: true });
  writeFileSync(ruta, `${JSON.stringify(valor, null, 2)}\n`, 'utf8');
}

// ------------------------------------------------------------ cliente del modelo

export class ErrorJsonRoto extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ErrorJsonRoto';
  }
}

export function esperar(ms: number): Promise<void> {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

interface RespuestaChat {
  choices?: Array<{ message?: { content?: unknown } }>;
}

async function leerCuerpoJson(respuesta: Response): Promise<unknown> {
  if (typeof respuesta.text === 'function') {
    let texto: string;
    try {
      texto = await respuesta.text();
    } catch {
      throw new ErrorJsonRoto('El modelo respondió un JSON inválido');
    }
    try {
      return JSON.parse(texto) as unknown;
    } catch {
      throw new ErrorJsonRoto('El modelo respondió un JSON inválido');
    }
  }
  if (typeof respuesta.json === 'function') {
    try {
      return await respuesta.json();
    } catch {
      throw new ErrorJsonRoto('El modelo respondió un JSON inválido');
    }
  }
  throw new ErrorJsonRoto('El modelo respondió un JSON inválido');
}

function extraerContenidoJson(data: unknown): Record<string, unknown> {
  if (typeof data === 'string') {
    try {
      const parsed: unknown = JSON.parse(data);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new ErrorJsonRoto('El modelo no devolvió un objeto JSON');
      }
      return parsed as Record<string, unknown>;
    } catch (error) {
      if (error instanceof ErrorJsonRoto) throw error;
      throw new ErrorJsonRoto('El modelo respondió un JSON inválido');
    }
  }
  if (!data || typeof data !== 'object') throw new ErrorJsonRoto('El modelo respondió un JSON inválido');
  const chat = data as RespuestaChat;
  const content = chat.choices?.[0]?.message?.content;
  if (typeof content === 'string') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      throw new ErrorJsonRoto('El modelo respondió un JSON inválido');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new ErrorJsonRoto('El modelo no devolvió un objeto JSON');
    }
    return parsed as Record<string, unknown>;
  }
  if (content && typeof content === 'object' && !Array.isArray(content)) {
    return content as Record<string, unknown>;
  }
  throw new ErrorJsonRoto('El modelo no devolvió contenido de texto');
}

const TOPE_PETICION = 240_000;

export interface PeticionModelo {
  system: string;
  user: string;
  config: LlmConfig;
  idioma: string;
  fetchImpl: typeof fetch;
  dormir: (ms: number) => Promise<void>;
  azar: () => number;
}

export async function pedirJson(peticion: PeticionModelo): Promise<Record<string, unknown>> {
  const { system, user, config, idioma, fetchImpl, dormir, azar } = peticion;
  const url = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const body: Record<string, unknown> = {
    model: config.model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    temperature: 0.3,
    response_format: { type: 'json_object' },
  };
  if (config.effort) body.reasoning_effort = config.effort;

  const maxHttp = 8;
  const maxJson = 2;
  let fallosHttp = 0;
  let fallosJson = 0;
  let ultimoEstado = 0;

  for (;;) {
    let respuesta: Response;
    try {
      respuesta = await fetchImpl(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${config.apiKey}`,
          'x-opencode-session': `mesa-dh-${idioma}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TOPE_PETICION),
      });
    } catch {
      fallosHttp += 1;
      if (fallosHttp >= maxHttp) throw new Error('No se pudo contactar al servicio del modelo');
      await dormir(400 * 2 ** (fallosHttp - 1) + Math.floor(azar() * 300));
      continue;
    }

    const estado = typeof respuesta.status === 'number' ? respuesta.status : 0;
    if (estado === 429 || estado >= 500) {
      ultimoEstado = estado;
      fallosHttp += 1;
      if (fallosHttp >= maxHttp) {
        throw new Error(`El modelo no respondió tras ${maxHttp} intentos (estado ${ultimoEstado})`);
      }
      const espera = estado === 429
        ? 2000 * 2 ** (fallosHttp - 1)
        : 400 * 2 ** (fallosHttp - 1) + Math.floor(azar() * 300);
      await dormir(espera);
      continue;
    }

    const ok = typeof respuesta.ok === 'boolean' ? respuesta.ok : estado >= 200 && estado < 300;
    if (!ok) throw new Error(`El modelo respondió con estado ${estado}`);

    try {
      const data = await leerCuerpoJson(respuesta);
      return extraerContenidoJson(data);
    } catch (error) {
      if (!(error instanceof ErrorJsonRoto)) throw error;
      fallosJson += 1;
      if (fallosJson >= maxJson) throw error;
    }
  }
}

// ------------------------------------------------------------ lotes

export function agruparEnBloques<T>(lista: T[], tamano: number): T[][] {
  const bloques: T[][] = [];
  for (let i = 0; i < lista.length; i += tamano) bloques.push(lista.slice(i, i + tamano));
  return bloques;
}

export async function ejecutarPool<T>(
  tareas: T[],
  paralelo: number,
  fn: (tarea: T) => Promise<void>,
): Promise<void> {
  let indice = 0;
  const cantidad = Math.min(Math.max(1, Math.trunc(paralelo)), tareas.length);
  if (cantidad === 0) return;
  await Promise.all(
    Array.from({ length: cantidad }, async () => {
      for (;;) {
        const actual = indice;
        indice += 1;
        if (actual >= tareas.length) return;
        await fn(tareas[actual]!);
      }
    }),
  );
}

export function agruparPorLetras<T>(
  items: T[],
  textoDe: (item: T) => string,
  maxLetras = 5000,
): T[][] {
  const lotes: T[][] = [];
  let actual: T[] = [];
  let letras = 0;
  for (const item of items) {
    const largo = textoDe(item).length;
    if (actual.length > 0 && letras + largo > maxLetras) {
      lotes.push(actual);
      actual = [];
      letras = 0;
    }
    actual.push(item);
    letras += largo;
  }
  if (actual.length > 0) lotes.push(actual);
  return lotes;
}

export function escaparCelda(texto: string): string {
  return texto.replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
}
