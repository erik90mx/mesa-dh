// Traduce content/base.json a los idiomas de contenido (fr, de, zh, tr, ru).

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ContentPack } from '../../src/shared/types.ts';
import {
  COLECCIONES,
  agruparLotes,
  construirEs,
  extraerPlan,
  filtrarGlosario,
  leerConfigLlm,
  unidadesSeleccionadas,
  type FragmentoUnico,
  type Glosario,
  type LlmConfig,
  type PlanTraduccion,
  type UnidadTraduccion,
} from '../traducir.ts';

export const IDIOMAS_CONTENIDO = ['fr', 'de', 'zh', 'tr', 'ru'] as const;
export type IdiomaContenido = (typeof IDIOMAS_CONTENIDO)[number];

const NOMBRE_IDIOMA_EN: Record<IdiomaContenido, string> = {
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

export interface DependenciasContenido {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
}

export interface OpcionesContenido {
  rootDir?: string;
  idioma: IdiomaContenido;
  paralelo?: number;
  limite?: number;
  solo?: string;
  rehacer?: string;
  armar?: boolean;
  config?: LlmConfig;
  env?: Record<string, string | undefined>;
  deps?: DependenciasContenido;
  fetch?: typeof fetch;
  prompt?: string;
  log?: (linea: string) => void;
  error?: (linea: string) => void;
  ahora?: () => number;
}

export interface ResultadoContenido {
  idioma: IdiomaContenido;
  fragmentos: number;
  nuevos: number;
  deCache: number;
  correcciones: number;
  dudosos: number;
  faltan: number;
  lotesFallidos: number;
}

interface EntradaCache {
  en: string;
  motivos: string[];
  [clave: string]: unknown;
}

interface ResultadoFragmento {
  xx: string;
  motivos: string[];
}

function esIdiomaContenido(valor: string): valor is IdiomaContenido {
  return (IDIOMAS_CONTENIDO as readonly string[]).includes(valor);
}

function compararTexto(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function sha256(texto: string): string {
  return createHash('sha256').update(texto, 'utf8').digest('hex');
}

function escaparRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function contarOcurrencia(texto: string, buscado: string): number {
  if (!buscado) return 0;
  return texto.split(buscado).length - 1;
}

function agregarConteo(mapa: Map<string, number>, token: string): void {
  mapa.set(token, (mapa.get(token) ?? 0) + 1);
}

function restarConteo(mapa: Map<string, number>, token: string, cantidad: number): boolean {
  const hay = mapa.get(token) ?? 0;
  if (hay < cantidad) return false;
  if (hay === cantidad) mapa.delete(token);
  else mapa.set(token, hay - cantidad);
  return true;
}

function mapasIguales(a: Map<string, number>, b: Map<string, number>): boolean {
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

function extraerDadosYDigitos(texto: string): { dados: Map<string, number>; numeros: Map<string, number> } {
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

function extraerPalabrasNumeroIngles(texto: string): Map<string, number> {
  const numeros = new Map<string, number>();
  const resto = texto.replace(/\b(?:a|one)\s+third\b/giu, () => {
    agregarConteo(numeros, '1/3');
    return ' ';
  });
  const mapa = new Map(NUMEROS_PALABRA_EN);
  const ordenadas = [...NUMEROS_PALABRA_EN].sort((a, b) => b[0].length - a[0].length);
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

function contarLineasLista(texto: string): number {
  return texto.split(/\r?\n/).filter((linea) => /^\s*-\s/.test(linea)).length;
}

function extraerLlaves(texto: string): string[] {
  return [...texto.matchAll(/\{[^{}]*\}/g)].map((match) => match[0]);
}

function contarPalabras(texto: string): number {
  return (texto.match(/[\p{L}\p{N}]+/gu) ?? []).length;
}

function apareceTermino(texto: string, termino: string): boolean {
  const limpio = termino.trim();
  if (!limpio) return false;
  const cuerpo = limpio.split(/\s+/).map(escaparRegex).join('\\s+');
  const re = new RegExp(`(?<![\\p{L}\\p{N}_])${cuerpo}s?(?![\\p{L}\\p{N}_])`, 'iu');
  return re.test(texto);
}

const RE_CIRILICO = /\p{Script=Cyrillic}/u;
const RE_HAN = /\p{Script=Han}/u;
const RE_KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;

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

  const enDatos = extraerDadosYDigitos(en);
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
    const permitidos = extraerPalabrasNumeroIngles(en);
    const articulos = (en.match(/\b(?:a|an)\b/giu) ?? []).length;
    if (articulos > 0) {
      permitidos.set('1', (permitidos.get('1') ?? 0) + articulos);
    }
    for (const [token, cantidad] of restanteXx) {
      if (!restarConteo(permitidos, token, cantidad)) {
        numerosBien = false;
        break;
      }
    }
  }
  if (!numerosBien) motivos.push('números distintos');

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

// ------------------------------------------------------------ glosario y caché

function mapaDeStrings(valor: unknown): Record<string, string> {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return {};
  const out: Record<string, string> = {};
  for (const [clave, entrada] of Object.entries(valor as Record<string, unknown>)) {
    if (typeof entrada === 'string') out[clave] = entrada;
  }
  return out;
}

export function cargarGlosarioContenido(rootDir: string, idioma: IdiomaContenido): GlosarioContenido {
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

function rutaCache(rootDir: string, idioma: IdiomaContenido, texto: string): string {
  return join(rootDir, 'datos', 'idiomas', idioma, `${sha256(texto)}.json`);
}

function leerCache(ruta: string, idioma: IdiomaContenido): ResultadoFragmento | null {
  if (!existsSync(ruta)) return null;
  try {
    const data = JSON.parse(readFileSync(ruta, 'utf8')) as Partial<EntradaCache>;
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

function guardarCache(ruta: string, entrada: EntradaCache): void {
  mkdirSync(dirname(ruta), { recursive: true });
  writeFileSync(ruta, `${JSON.stringify(entrada, null, 2)}\n`, 'utf8');
}

// ------------------------------------------------------------ cliente del modelo

class ErrorJsonRoto extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ErrorJsonRoto';
  }
}

function esperar(ms: number): Promise<void> {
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

interface PeticionModelo {
  system: string;
  user: string;
  config: LlmConfig;
  idioma: IdiomaContenido;
  fetchImpl: typeof fetch;
  dormir: (ms: number) => Promise<void>;
  azar: () => number;
}

async function pedirJson(peticion: PeticionModelo): Promise<Record<string, unknown>> {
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
      // Un corte de red o una petición colgada se reintenta igual que un 5xx.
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

// ------------------------------------------------------------ preparación

function esOcurrenciaNombre(oc: { field: string }): boolean {
  return oc.field === 'name' || oc.field === 'attack' || oc.field === 'experiences';
}

function construirContextosDuenos(base: ContentPack): Map<string, string> {
  const contextos = new Map<string, string>();
  for (const coleccion of COLECCIONES) {
    const lista = (base[coleccion] as unknown as Array<Record<string, unknown>> | undefined) ?? [];
    for (const def of lista) {
      if (!def || typeof def.id !== 'string') continue;
      const texto = typeof def.text === 'string' ? def.text : '';
      contextos.set(def.id, texto.slice(0, 160));
    }
  }
  return contextos;
}

function agruparEnBloques<T>(lista: T[], tamano: number): T[][] {
  const bloques: T[][] = [];
  for (let i = 0; i < lista.length; i += tamano) bloques.push(lista.slice(i, i + tamano));
  return bloques;
}

function nombreCompletoAparece(texto: string, nombre: string): boolean {
  const limpio = nombre.trim();
  if (!limpio) return false;
  if (!/^\p{Lu}/u.test(limpio)) return false;
  const cuerpo = limpio.split(/\s+/).map(escaparRegex).join('\\s+');
  const re = new RegExp(`(?<![\\p{L}\\p{N}_])${cuerpo}(?![\\p{L}\\p{N}_])`, 'u');
  return re.test(texto);
}

function escaparCelda(texto: string): string {
  return texto.replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
}

function idDeFragmento(plan: PlanTraduccion, clave: string): string {
  return plan.fragmentos.get(clave)?.ocurrencias[0]?.objectId ?? '';
}

// ------------------------------------------------------------ ejecución

export async function ejecutarContenido(opciones: OpcionesContenido): Promise<ResultadoContenido> {
  const inicio = (opciones.ahora ?? Date.now)();
  const rootDir = opciones.rootDir ?? resolve(fileURLToPath(new URL('../..', import.meta.url)));
  const idioma = opciones.idioma;
  if (!esIdiomaContenido(idioma)) throw new Error(`Idioma no soportado: ${String(idioma)}`);
  const log = opciones.log ?? ((linea: string) => console.log(linea));
  const errorLog = opciones.error ?? ((linea: string) => console.error(linea));
  const paralelo = Math.max(1, Math.trunc(opciones.paralelo ?? 8));
  const armar = opciones.armar === true;

  const base = JSON.parse(readFileSync(join(rootDir, 'content', 'base.json'), 'utf8')) as ContentPack;
  const glosario = cargarGlosarioContenido(rootDir, idioma);
  const correcciones = glosario.correcciones ?? {};
  const tieneCorreccion = (texto: string): boolean => Object.prototype.hasOwnProperty.call(correcciones, texto);
  const correccionDe = (texto: string): string | undefined =>
    tieneCorreccion(texto) ? correcciones[texto] : undefined;

  const plan = extraerPlan(base);
  const { unidades, clavesRehacer } = unidadesSeleccionadas(plan, {
    solo: opciones.solo,
    rehacer: opciones.rehacer,
  });
  const seleccionadas = new Set<string>();
  for (const unidad of unidades) for (const clave of unidad.claves) seleccionadas.add(clave);

  const contextos = construirContextosDuenos(base);
  const resultados = new Map<string, ResultadoFragmento>();
  const clavesNuevas = new Set<string>();

  for (const [clave, frag] of plan.fragmentos) {
    if (tieneCorreccion(frag.texto)) continue;
    const leido = leerCache(rutaCache(rootDir, idioma, frag.texto), idioma);
    if (leido) resultados.set(clave, leido);
  }

  const nameClaves: string[] = [];
  const textClaves: string[] = [];
  for (const [clave, frag] of plan.fragmentos) {
    if (frag.ocurrencias.some(esOcurrenciaNombre)) nameClaves.push(clave);
    else textClaves.push(clave);
  }
  const textSet = new Set(textClaves);

  const pendientesNombres = nameClaves.filter((clave) => {
    const frag = plan.fragmentos.get(clave)!;
    if (!seleccionadas.has(clave) || tieneCorreccion(frag.texto)) return false;
    return clavesRehacer.has(clave) || !resultados.has(clave);
  });
  const pendientesTextos = textClaves.filter((clave) => {
    const frag = plan.fragmentos.get(clave)!;
    if (!seleccionadas.has(clave) || tieneCorreccion(frag.texto)) return false;
    return clavesRehacer.has(clave) || !resultados.has(clave);
  });

  const textosPlan: Record<string, string> = {};
  for (const [clave, frag] of plan.fragmentos) textosPlan[clave] = frag.texto;

  const pendientesTextosSet = new Set(pendientesTextos);
  const unidadesTexto: UnidadTraduccion[] = [];
  for (const unidad of unidades) {
    const claves = unidad.claves.filter((clave) => textSet.has(clave) && pendientesTextosSet.has(clave));
    if (claves.length > 0) {
      unidadesTexto.push({ ...unidad, claves });
    }
  }

  const lotesNombres = agruparEnBloques(pendientesNombres, 60);
  const lotesTextos = agruparLotes(unidadesTexto, textosPlan, 5000);

  let restanteLimite = opciones.limite;
  const recortar = <T,>(lista: T[]): T[] => {
    if (restanteLimite === undefined) return lista;
    const permitidos = Math.max(0, Math.trunc(restanteLimite));
    restanteLimite -= permitidos;
    return lista.slice(0, permitidos);
  };
  const nombresAProcesar = armar ? [] : recortar(lotesNombres);
  const textosAProcesar = armar ? [] : recortar(lotesTextos);

  let config: LlmConfig | null = opciones.config ?? null;
  const obtenerConfig = (): LlmConfig => {
    if (!config) config = leerConfigLlm(opciones.env ?? process.env);
    return config;
  };
  let promptTexto: string | null = opciones.prompt ?? null;
  const obtenerPrompt = (): string => {
    if (promptTexto === null) {
      promptTexto = readFileSync(join(rootDir, 'tools', 'idiomas', 'prompt-contenido.md'), 'utf8');
    }
    return promptTexto;
  };

  const fetchImpl = opciones.deps?.fetch ?? opciones.fetch ?? globalThis.fetch;
  if (!fetchImpl) throw new Error('No hay fetch disponible para llamar al modelo');
  const dormir = opciones.deps?.sleep ?? esperar;
  const azar = opciones.deps?.random ?? Math.random;

  if (!armar && (nombresAProcesar.length > 0 || textosAProcesar.length > 0)) {
    obtenerConfig();
  }

  let lotesCompletados = 0;
  let lotesFallidos = 0;

  const registrarAvance = (): void => {
    lotesCompletados += 1;
    if (lotesCompletados % 20 === 0) {
      log(`[${idioma}] ${lotesCompletados} lotes procesados (${clavesNuevas.size} nuevos).`);
    }
  };

  const traduccionActual = (clave: string): string | undefined => {
    const frag = plan.fragmentos.get(clave);
    if (!frag) return undefined;
    const correccion = correccionDe(frag.texto);
    if (correccion !== undefined) return correccion;
    return resultados.get(clave)?.xx;
  };

  const payloadNombres = (claves: string[]): Record<string, { en: string; tipo: string; contexto: string }> => {
    const payload: Record<string, { en: string; tipo: string; contexto: string }> = {};
    for (const clave of claves) {
      const frag = plan.fragmentos.get(clave)!;
      const oc = frag.ocurrencias.find(esOcurrenciaNombre) ?? frag.ocurrencias[0]!;
      payload[clave] = {
        en: frag.texto,
        tipo: oc.ownerType,
        contexto: contextos.get(oc.ownerId) ?? '',
      };
    }
    return payload;
  };

  let nombresTraducidos: Array<{ en: string; xx: string }> | null = null;
  const obtenerNombresTraducidos = (): Array<{ en: string; xx: string }> => {
    if (nombresTraducidos) return nombresTraducidos;
    const lista: Array<{ en: string; xx: string }> = [];
    for (const clave of nameClaves) {
      const frag = plan.fragmentos.get(clave)!;
      const xx = traduccionActual(clave);
      if (typeof xx === 'string' && xx.trim()) lista.push({ en: frag.texto, xx });
    }
    nombresTraducidos = lista;
    return lista;
  };

  const construirSistema = (
    tipo: 'nombres' | 'textos',
    textosFiltro: string[],
    nombresLote: Record<string, string>,
    motivo?: string,
  ): string => {
    const promptRelleno = obtenerPrompt()
      .replaceAll('{IDIOMA}', NOMBRE_IDIOMA_EN[idioma])
      .replaceAll('{NOTAS}', glosario.notas ?? '');
    const glosarioFiltrado = filtrarGlosario(glosario, textosFiltro);
    const bloques = [promptRelleno.trim()];
    bloques.push(`Mandatory glossary for this batch:\n${JSON.stringify(glosarioFiltrado, null, 2)}`);
    if (tipo === 'textos') {
      bloques.push(`Names already translated (use them exactly):\n${JSON.stringify(nombresLote, null, 2)}`);
    }
    if (motivo) bloques.push(`Your previous answer had problems, fix them: ${motivo}`);
    return bloques.join('\n\n');
  };

  const pedirLote = async (
    claves: string[],
    tipo: 'nombres' | 'textos',
    motivo?: string,
  ): Promise<Record<string, unknown>> => {
    const cfg = obtenerConfig();
    let payload: Record<string, unknown>;
    let textosFiltro: string[];
    const nombresLote: Record<string, string> = {};
    if (tipo === 'nombres') {
      const datos = payloadNombres(claves);
      payload = datos;
      textosFiltro = claves.flatMap((clave) => [datos[clave]!.en, datos[clave]!.contexto]);
    } else {
      payload = {};
      textosFiltro = [];
      const combinado = claves.map((clave) => textosPlan[clave] ?? '').join('\n');
      for (const clave of claves) {
        const texto = textosPlan[clave] ?? '';
        payload[clave] = texto;
        textosFiltro.push(texto);
      }
      for (const nombre of obtenerNombresTraducidos()) {
        if (nombreCompletoAparece(combinado, nombre.en)) nombresLote[nombre.en] = nombre.xx;
      }
    }
    const system = construirSistema(tipo, textosFiltro, nombresLote, motivo);
    const user = JSON.stringify(payload, null, 2);
    return pedirJson({
      system,
      user,
      config: cfg,
      idioma,
      fetchImpl,
      dormir,
      azar,
    });
  };

  const guardarResultado = (clave: string, frag: FragmentoUnico, xx: string, motivos: string[]): void => {
    const ruta = rutaCache(rootDir, idioma, frag.texto);
    const entrada: EntradaCache = { en: frag.texto, [idioma]: xx, motivos };
    guardarCache(ruta, entrada);
    resultados.set(clave, { xx, motivos });
    clavesNuevas.add(clave);
  };

  const corregirFragmento = async (
    clave: string,
    tipo: 'nombres' | 'textos',
    valorInicial: string | null,
    motivosIniciales: string[],
  ): Promise<void> => {
    const frag = plan.fragmentos.get(clave)!;
    let valor = valorInicial;
    let motivos = [...motivosIniciales];
    let guardado = false;
    for (let intento = 0; intento < 2; intento += 1) {
      let respuesta: Record<string, unknown>;
      try {
        respuesta = await pedirLote([clave], tipo, motivos.join('; '));
      } catch {
        break;
      }
      const bruto = respuesta[clave];
      if (typeof bruto !== 'string') {
        motivos = ['faltó la clave en la respuesta JSON'];
        continue;
      }
      valor = bruto;
      motivos = revisa(frag.texto, bruto, idioma, glosario);
      if (motivos.length === 0) {
        guardarResultado(clave, frag, bruto, []);
        guardado = true;
        break;
      }
    }
    if (!guardado && valor !== null) {
      guardarResultado(clave, frag, valor, motivos);
    }
  };

  const procesarRespuesta = async (
    claves: string[],
    tipo: 'nombres' | 'textos',
    respuesta: Record<string, unknown>,
  ): Promise<void> => {
    const paraCorregir: Array<{ clave: string; valor: string; motivos: string[] }> = [];
    const faltantes: string[] = [];
    for (const clave of claves) {
      const frag = plan.fragmentos.get(clave)!;
      const bruto = respuesta[clave];
      if (typeof bruto !== 'string') {
        faltantes.push(clave);
        continue;
      }
      const motivos = revisa(frag.texto, bruto, idioma, glosario);
      if (motivos.length === 0) {
        guardarResultado(clave, frag, bruto, []);
      } else {
        paraCorregir.push({ clave, valor: bruto, motivos });
      }
    }
    for (const item of paraCorregir) {
      await corregirFragmento(item.clave, tipo, item.valor, item.motivos);
    }
    for (const clave of faltantes) {
      await corregirFragmento(clave, tipo, null, ['faltó la clave en la respuesta JSON']);
    }
  };

  const procesarLote = async (
    claves: string[],
    tipo: 'nombres' | 'textos',
    motivoInicial?: string,
  ): Promise<void> => {
    if (claves.length === 0) return;
    try {
      const respuesta = await pedirLote(claves, tipo, motivoInicial);
      await procesarRespuesta(claves, tipo, respuesta);
      registrarAvance();
    } catch (error) {
      if (error instanceof ErrorJsonRoto) {
        if (claves.length > 1) {
          const mitad = Math.ceil(claves.length / 2);
          await procesarLote(claves.slice(0, mitad), tipo, motivoInicial);
          await procesarLote(claves.slice(mitad), tipo, motivoInicial);
          return;
        }
        lotesFallidos += 1;
        registrarAvance();
        return;
      }
      lotesFallidos += 1;
      const mensaje = error instanceof Error ? error.message : String(error);
      if (!mensaje.includes('No se pudo contactar')) errorLog(`Lote fallido (${claves.length} fragmentos): ${mensaje}`);
      registrarAvance();
    }
  };

  const ejecutarPool = async <T,>(tareas: T[], fn: (tarea: T) => Promise<void>): Promise<void> => {
    let indice = 0;
    const cantidad = Math.min(paralelo, tareas.length);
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
  };

  if (!armar) {
    await ejecutarPool(nombresAProcesar, async (claves) => {
      await procesarLote(claves, 'nombres');
    });
  }

  // Choques de nombres: dos nombres ingleses distintos de la misma colección no pueden quedar iguales.
  if (!armar) {
    const grupos = new Map<string, { claves: Set<string>; colecciones: Set<string>; valor: string }>();
    const porColeccion = new Map<string, Map<string, Set<string>>>();
    for (const clave of nameClaves) {
      if (!seleccionadas.has(clave)) continue;
      const valor = traduccionActual(clave);
      if (typeof valor !== 'string' || !valor.trim()) continue;
      const frag = plan.fragmentos.get(clave)!;
      const colecciones = new Set(
        frag.ocurrencias.filter(esOcurrenciaNombre).map((oc) => oc.ownerType),
      );
      for (const coleccion of colecciones) {
        let porValor = porColeccion.get(coleccion);
        if (!porValor) {
          porValor = new Map();
          porColeccion.set(coleccion, porValor);
        }
        let claves = porValor.get(valor);
        if (!claves) {
          claves = new Set();
          porValor.set(valor, claves);
        }
        claves.add(clave);
      }
    }
    for (const [coleccion, porValor] of porColeccion) {
      for (const [valor, conjunto] of porValor) {
        const claves = [...conjunto];
        const distintos = new Set(claves.map((clave) => plan.fragmentos.get(clave)!.texto));
        if (distintos.size < 2) continue;
        const candidatas = claves.filter((clave) => {
          const frag = plan.fragmentos.get(clave)!;
          return !tieneCorreccion(frag.texto) && clavesNuevas.has(clave);
        });
        if (candidatas.length === 0) continue;
        const claveGrupo = [...candidatas].sort(compararTexto).join('|');
        let grupo = grupos.get(claveGrupo);
        if (!grupo) {
          grupo = { claves: new Set(candidatas), colecciones: new Set(), valor };
          grupos.set(claveGrupo, grupo);
        }
        grupo.colecciones.add(coleccion);
      }
    }
    if (grupos.size > 0) {
      const conflictos = [...grupos.values()];
      await ejecutarPool(conflictos, async (grupo) => {
        const claves = [...grupo.claves].sort(compararTexto);
        const nombres = claves.map((clave) => `${plan.fragmentos.get(clave)!.texto} = "${grupo.valor}"`).join(', ');
        const motivo =
          `Nombres en choque (colisión) en la colección ${[...grupo.colecciones].sort(compararTexto).join(', ')}: ` +
          `${nombres}. Ambos quedaron iguales; deben quedar distintos. ` +
          `Traduce de nuevo estos nombres juntos para que no coincidan.`;
        await procesarLote(claves, 'nombres', motivo);
      });
    }
  }

  if (!armar) {
    nombresTraducidos = null;
    await ejecutarPool(textosAProcesar, async (lote) => {
      await procesarLote(lote.claves, 'textos');
    });
  }

  const traducciones = new Map<string, string>();
  for (const [clave, frag] of plan.fragmentos) {
    const correccion = correccionDe(frag.texto);
    if (correccion !== undefined) {
      traducciones.set(clave, correccion);
      continue;
    }
    const resultado = resultados.get(clave);
    if (resultado) traducciones.set(clave, resultado.xx);
  }

  const { es } = construirEs(plan, traducciones);
  const salidaPath = join(rootDir, 'content', `${idioma}.json`);
  mkdirSync(dirname(salidaPath), { recursive: true });
  writeFileSync(salidaPath, `${JSON.stringify(es, null, 2)}\n`, 'utf8');

  const dudososLista: Array<{ id: string; en: string; xx: string; motivo: string; clave: string }> = [];
  for (const [clave, frag] of plan.fragmentos) {
    if (tieneCorreccion(frag.texto)) continue;
    const resultado = resultados.get(clave);
    if (!resultado || resultado.motivos.length === 0) continue;
    dudososLista.push({
      id: idDeFragmento(plan, clave),
      en: frag.texto,
      xx: resultado.xx,
      motivo: resultado.motivos.join('; '),
      clave,
    });
  }
  dudososLista.sort((a, b) => compararTexto(a.id, b.id) || compararTexto(a.clave, b.clave));
  const dudasPath = join(rootDir, 'datos', 'idiomas', `${idioma}-dudas.md`);
  mkdirSync(dirname(dudasPath), { recursive: true });
  const lineasDudas = [
    `# Dudas de traducción (${idioma})`,
    '',
    '| id | inglés | traducción | motivos |',
    '|---|---|---|---|',
  ];
  if (dudososLista.length === 0) {
    lineasDudas.push('| — | — | — | Sin dudosos. |');
  } else {
    for (const dudoso of dudososLista) {
      lineasDudas.push(
        `| ${escaparCelda(dudoso.id)} | ${escaparCelda(dudoso.en)} | ` +
          `${escaparCelda(dudoso.xx)} | ${escaparCelda(dudoso.motivo)} |`,
      );
    }
  }
  writeFileSync(dudasPath, `${lineasDudas.join('\n')}\n`, 'utf8');

  let correccionesAplicadas = 0;
  let deCache = 0;
  let faltan = 0;
  for (const [clave, frag] of plan.fragmentos) {
    if (tieneCorreccion(frag.texto)) {
      correccionesAplicadas += 1;
      continue;
    }
    if (!resultados.has(clave)) {
      faltan += 1;
      continue;
    }
    if (!clavesNuevas.has(clave)) deCache += 1;
  }

  const fin = (opciones.ahora ?? Date.now)();
  const segundos = Math.max(0, fin - inicio) / 1000;
  log(
    `Resumen [${idioma}]: ${plan.fragmentos.size} fragmentos, ${clavesNuevas.size} nuevos, ` +
      `${deCache} de caché, ${dudososLista.length} dudosos, tiempo ${segundos.toFixed(1)}s.`,
  );
  if (faltan > 0) log(`Faltan ${faltan} fragmentos por traducir.`);
  else log('No falta nada por traducir.');

  return {
    idioma,
    fragmentos: plan.fragmentos.size,
    nuevos: clavesNuevas.size,
    deCache,
    correcciones: correccionesAplicadas,
    dudosos: dudososLista.length,
    faltan,
    lotesFallidos,
  };
}

// ------------------------------------------------------------ CLI

interface ArgsCli {
  idioma: IdiomaContenido;
  paralelo: number;
  limite?: number;
  solo?: string;
  rehacer?: string;
  armar: boolean;
}

function parsearArgs(argv: string[]): ArgsCli {
  let idioma = '';
  let paralelo = 8;
  let limite: number | undefined;
  let solo: string | undefined;
  let rehacer: string | undefined;
  let armar = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    const siguiente = (): string => {
      const valor = argv[i + 1];
      if (valor === undefined) throw new Error(`Falta el valor para ${arg}`);
      i += 1;
      return valor;
    };
    if (arg === '--idioma') idioma = siguiente();
    else if (arg.startsWith('--idioma=')) idioma = arg.slice('--idioma='.length);
    else if (arg === '--paralelo') paralelo = Number(siguiente());
    else if (arg.startsWith('--paralelo=')) paralelo = Number(arg.slice('--paralelo='.length));
    else if (arg === '--limite') limite = Number(siguiente());
    else if (arg.startsWith('--limite=')) limite = Number(arg.slice('--limite='.length));
    else if (arg === '--solo') solo = siguiente();
    else if (arg.startsWith('--solo=')) solo = arg.slice('--solo='.length);
    else if (arg === '--rehacer') rehacer = siguiente();
    else if (arg.startsWith('--rehacer=')) rehacer = arg.slice('--rehacer='.length);
    else if (arg === '--armar') armar = true;
  }

  if (!esIdiomaContenido(idioma)) {
    throw new Error(`Falta o no es válido --idioma (${IDIOMAS_CONTENIDO.join(', ')})`);
  }
  if (!Number.isFinite(paralelo) || paralelo < 1) paralelo = 1;
  if (limite !== undefined && (!Number.isFinite(limite) || limite < 0)) limite = 0;
  return {
    idioma,
    paralelo: Math.trunc(paralelo),
    limite: limite === undefined ? undefined : Math.trunc(limite),
    solo,
    rehacer,
    armar,
  };
}

async function ejecutarCli(): Promise<void> {
  const args = parsearArgs(process.argv.slice(2));
  const resultado = await ejecutarContenido({
    idioma: args.idioma,
    paralelo: args.paralelo,
    limite: args.limite,
    solo: args.solo,
    rehacer: args.rehacer,
    armar: args.armar,
  });
  if (resultado.faltan > 0 || resultado.lotesFallidos > 0) process.exitCode = 1;
}

const esMain = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return resolve(entry) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
})();

if (esMain) {
  ejecutarCli().catch((error: unknown) => {
    const mensaje = error instanceof Error ? error.message : String(error);
    console.error(`Error: ${mensaje}`);
    process.exitCode = 1;
  });
}
