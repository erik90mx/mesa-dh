// Traduce las frases de la app, los textos del motor y la prosa del libro.

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { leerConfigLlm, type LlmConfig } from '../traducir.ts';
import {
  IDIOMAS_FRASES,
  NOMBRE_IDIOMA_EN,
  ErrorJsonRoto,
  agruparPorLetras,
  apareceTermino,
  cargarGlosarioContenido,
  compararTexto,
  escaparCelda,
  esperar,
  ejecutarPool,
  leerCacheResultado,
  mapaDeStrings,
  motivosDadosNumeros,
  pedirJson,
  sha256,
  type DependenciasLlm,
  type FormasFrase,
  type GlosarioContenido,
  revisaFrase,
  type IdiomaFrase,
} from './comun.ts';
import type { Catalogo } from '../../src/idiomas/texto.ts';

export interface FraseFuente {
  clave: string;
  grupo: 'mesa' | 'web';
  donde?: unknown;
  valores?: unknown;
  tipo?: unknown;
}

export interface OpcionesFrases {
  rootDir?: string;
  idioma: IdiomaFrase;
  frases?: FraseFuente[];
  frasesArchivo?: string;
  app?: boolean;
  motor?: boolean;
  libro?: boolean;
  rehacer?: string;
  paralelo?: number;
  config?: LlmConfig;
  env?: Record<string, string | undefined>;
  deps?: DependenciasLlm;
  prompt?: string;
  log?: (linea: string) => void;
  error?: (linea: string) => void;
  ahora?: () => number;
}

export interface InformeModo {
  faltan: number;
  sobran: number;
  dudosas: number;
}

export interface ResultadoFrases {
  idioma: IdiomaFrase;
  modos: Record<string, InformeModo>;
  faltan: number;
  sobran: number;
  dudosas: number;
  nuevos: number;
  deCache: number;
  avisos: string[];
  lotesFallidos: number;
}

export type { FormasFrase } from './comun.ts';
export { revisaFrase } from './comun.ts';
export type ValorFrase = string | FormasFrase;

interface Dudoso {
  modo: string;
  clave: string;
  original: string;
  traduccion: string;
  motivos: string;
}

interface ContextoFrases {
  rootDir: string;
  idioma: IdiomaFrase;
  paralelo: number;
  rehacer?: string;
  config: LlmConfig | null;
  sinClave: boolean;
  fetchImpl: typeof fetch;
  dormir: (ms: number) => Promise<void>;
  azar: () => number;
  prompt: string | null;
  promptOverride?: string;
  glosario: GlosarioContenido;
  glosarioGlobal: Record<string, Record<string, string>>;
  log: (linea: string) => void;
  errorLog: (linea: string) => void;
  dudosos: Map<string, Dudoso>;
  nuevos: number;
  deCache: number;
  avisos: string[];
  lotesFallidos: number;
}

const GRAVEDADES = new Set(['Mayor', 'Menor', 'Grave']);
/** En la app se dice «personaje» con todas sus letras; la sigla (PC, PJ, SC, OK) es de las reglas. */
const FIJOS_ES: Record<IdiomaFrase, Array<[string, string]>> = {
  en: [['partida', 'campaign'], ['mesa', 'table'], ['DJ', 'GM'], ['personaje', 'character']],
  fr: [['partida', 'campagne'], ['mesa', 'table'], ['DJ', 'MJ'], ['personaje', 'personnage']],
  de: [['partida', 'Kampagne'], ['mesa', 'Spieltisch'], ['DJ', 'SL'], ['personaje', 'Charakter']],
  zh: [['partida', '战役'], ['mesa', '跑团桌'], ['DJ', 'GM'], ['personaje', '角色']],
  tr: [['partida', 'kampanya'], ['mesa', 'masa'], ['DJ', 'OY'], ['personaje', 'karakter']],
  ru: [['partida', 'кампания'], ['mesa', 'игровой стол'], ['DJ', 'Мастер'], ['personaje', 'персонаж']],
};

const FIJOS_EN: Record<IdiomaFrase, Array<[string, string]>> = {
  en: [['campaign', 'campaign'], ['table', 'table'], ['GM', 'GM']],
  fr: [['campaign', 'campagne'], ['table', 'table'], ['GM', 'MJ']],
  de: [['campaign', 'Kampagne'], ['table', 'Spieltisch'], ['GM', 'SL']],
  zh: [['campaign', '战役'], ['table', '跑团桌'], ['GM', 'GM']],
  tr: [['campaign', 'kampanya'], ['table', 'masa'], ['GM', 'OY']],
  ru: [['campaign', 'кампания'], ['table', 'игровой стол'], ['GM', 'Мастер']],
};

function esIdiomaFrase(valor: string): valor is IdiomaFrase {
  return (IDIOMAS_FRASES as readonly string[]).includes(valor);
}

function anexarDudoso(ctx: ContextoFrases, dudoso: Dudoso): void {
  ctx.dudosos.set(`${dudoso.modo}\u0000${dudoso.clave}`, dudoso);
}

function quitarDudoso(ctx: ContextoFrases, modo: string, clave: string): void {
  ctx.dudosos.delete(`${modo}\u0000${clave}`);
}

function leerDudosos(rootDir: string, idioma: string): Map<string, Dudoso> {
  const ruta = join(rootDir, 'datos', 'idiomas', `${idioma}-dudas.md`);
  const out = new Map<string, Dudoso>();
  if (!existsSync(ruta)) return out;
  const lineas = readFileSync(ruta, 'utf8').split(/\r?\n/);
  for (const linea of lineas) {
    const limpia = linea.trim();
    if (!limpia.startsWith('|') || !limpia.endsWith('|')) continue;
    const celdas = limpia.slice(1, -1).split('|').map((c) => c.trim());
    if (celdas.length < 4) continue;
    if (/^[-: ]+$/.test(celdas.join(''))) continue;
    if (celdas[0] === 'modo' || celdas[0] === 'id') continue;
    if (celdas.some((c) => c.startsWith('Sin dudosos'))) continue;
    let dudoso: Dudoso;
    if (celdas.length >= 5) {
      dudoso = {
        modo: celdas[0]!,
        clave: celdas[1]!,
        original: celdas[2]!,
        traduccion: celdas[3]!,
        motivos: celdas.slice(4).join(' | '),
      };
    } else {
      dudoso = {
        modo: 'contenido',
        clave: celdas[0]!,
        original: celdas[1]!,
        traduccion: celdas[2]!,
        motivos: celdas.slice(3).join(' | '),
      };
    }
    out.set(`${dudoso.modo}\u0000${dudoso.clave}`, dudoso);
  }
  return out;
}

function escribirDudosos(rootDir: string, idioma: string, dudosos: Map<string, Dudoso>): void {
  const ruta = join(rootDir, 'datos', 'idiomas', `${idioma}-dudas.md`);
  mkdirSync(dirname(ruta), { recursive: true });
  const filas = [...dudosos.values()].sort(
    (a, b) => compararTexto(a.modo, b.modo) || compararTexto(a.clave, b.clave),
  );
  const lineas = [
    `# Dudas de traducción (${idioma})`,
    '',
    '| modo | clave | original | traducción | motivos |',
    '|---|---|---|---|---|',
  ];
  if (filas.length === 0) {
    lineas.push('| — | — | — | — | Sin dudosos. |');
  } else {
    for (const d of filas) {
      lineas.push(
        `| ${escaparCelda(d.modo)} | ${escaparCelda(d.clave)} | ${escaparCelda(d.original)} | ` +
          `${escaparCelda(d.traduccion)} | ${escaparCelda(d.motivos)} |`,
      );
    }
  }
  writeFileSync(ruta, `${lineas.join('\n')}\n`, 'utf8');
}

// ------------------------------------------------------------ glosario y vocabulario

function leerMapasIdioma(rootDir: string, idioma: string): Record<string, Record<string, string>> {
  const ruta = join(rootDir, 'content', 'glosarios', `${idioma}.json`);
  if (!existsSync(ruta)) return { terminos: {}, nombres: {}, dominios: {}, correcciones: {} };
  try {
    const raw = JSON.parse(readFileSync(ruta, 'utf8')) as Record<string, unknown>;
    return {
      terminos: mapaDeStrings(raw.terminos),
      nombres: mapaDeStrings(raw.nombres),
      dominios: mapaDeStrings(raw.dominios),
      correcciones: mapaDeStrings(raw.correcciones),
    };
  } catch {
    return { terminos: {}, nombres: {}, dominios: {}, correcciones: {} };
  }
}

function leerGlosarioGlobal(rootDir: string): Record<string, Record<string, string>> {
  const ruta = join(rootDir, 'content', 'glosario.json');
  if (!existsSync(ruta)) return { terminos: {}, nombres: {}, dominios: {} };
  try {
    const raw = JSON.parse(readFileSync(ruta, 'utf8')) as Record<string, unknown>;
    return {
      terminos: mapaDeStrings(raw.terminos),
      nombres: mapaDeStrings(raw.nombres),
      dominios: mapaDeStrings(raw.dominios),
    };
  } catch {
    return { terminos: {}, nombres: {}, dominios: {} };
  }
}

function construirVocabulario(ctx: ContextoFrases, textos: string[], origen: 'es' | 'en'): string {
  const combinado = textos.join('\n');
  const pares = new Map<string, { fuente: string; destino: string }>();
  const agregar = (fuente: string, destino: string): void => {
    const f = fuente.trim();
    const d = destino.trim();
    if (!f || !d) return;
    const clave = f.toLocaleLowerCase('es');
    if (!pares.has(clave)) pares.set(clave, { fuente: f, destino: d });
  };
  if (origen === 'es') {
    for (const [fuente, destino] of FIJOS_ES[ctx.idioma]) agregar(fuente, destino);
    const destino = ctx.idioma === 'en' ? null : leerMapasIdioma(ctx.rootDir, ctx.idioma);
    for (const seccion of ['terminos', 'nombres', 'dominios']) {
      for (const [ingles, espanol] of Object.entries(ctx.glosarioGlobal[seccion] ?? {})) {
        const xx = ctx.idioma === 'en'
          ? ingles
          : (destino?.correcciones?.[ingles] ?? destino?.[seccion]?.[ingles] ?? '');
        if (!xx) continue;
        if (!apareceTermino(combinado, espanol)) continue;
        // «Hoja» es un dominio y «Mayor» una gravedad; «la hoja» y «un número mayor», no.
        if ((seccion === 'dominios' || GRAVEDADES.has(espanol)) && !combinado.includes(espanol)) continue;
        agregar(espanol, xx);
      }
    }
  } else {
    for (const [fuente, destino] of FIJOS_EN[ctx.idioma]) agregar(fuente, destino);
    const destino = ctx.idioma === 'en' ? null : leerMapasIdioma(ctx.rootDir, ctx.idioma);
    for (const seccion of ['terminos', 'nombres', 'dominios']) {
      for (const [ingles, espanol] of Object.entries(ctx.glosarioGlobal[seccion] ?? {})) {
        const xx = ctx.idioma === 'en'
          ? ingles
          : (destino?.correcciones?.[ingles] ?? destino?.[seccion]?.[ingles] ?? '');
        if (!xx) continue;
        if (!apareceTermino(combinado, ingles)) continue;
        agregar(ingles, xx || espanol);
      }
    }
  }
  const cabecera = origen === 'es'
    ? 'Vocabulario (español = traducción):'
    : 'Vocabulario (English = translation):';
  const lineas = [...pares.values()].map((p) => `- ${p.fuente} = ${p.destino}`);
  return `${cabecera}\n${lineas.join('\n')}`;
}

/** Los botones y pestañas que nombra el texto, como los dice la app en ese idioma. */
function botonesNombrados(ctx: ContextoFrases, texto: string): string {
  const ruta = join(ctx.rootDir, 'content', 'idiomas', `${ctx.idioma}.json`);
  if (!existsSync(ruta)) return '';
  const { mesa = {}, web = {} } = JSON.parse(readFileSync(ruta, 'utf8')) as Record<string, Record<string, unknown>>;
  const pares = Object.entries({ ...mesa, ...web }).filter(
    ([clave, valor]) =>
      typeof valor === 'string' &&
      /^\p{Lu}\p{Ll}{2,}(?: \p{Ll}+){0,2}$/u.test(clave) &&
      new RegExp(`(?<!\\p{L})${clave}(?!\\p{L})`, 'u').test(texto),
  );
  if (pares.length === 0) return '';
  return `Botones y pestañas que el texto puede nombrar, tal como los dice la app:\n${pares.map(([clave, valor]) => `- ${clave} = ${String(valor)}`).join('\n')}`;
}

function promptRelleno(ctx: ContextoFrases): string {
  let texto = ctx.prompt;
  if (texto === null) {
    if (ctx.promptOverride !== undefined) {
      texto = ctx.promptOverride;
    } else {
      const ruta = join(ctx.rootDir, 'tools', 'idiomas', 'prompt-frases.md');
      const respaldo = fileURLToPath(new URL('./prompt-frases.md', import.meta.url));
      texto = readFileSync(existsSync(ruta) ? ruta : respaldo, 'utf8');
    }
    ctx.prompt = texto;
  }
  return texto
    .replaceAll('{IDIOMA}', NOMBRE_IDIOMA_EN[ctx.idioma] ?? ctx.idioma)
    .replaceAll('{TRAIT}', ctx.glosario.terminos.trait ?? 'trait')
    .replaceAll('{FEATURE}', ctx.glosario.terminos.feature ?? 'feature')
    .replaceAll('{NOTAS}', ctx.glosario.notas ?? '');
}

async function pedir(ctx: ContextoFrases, system: string, user: string): Promise<Record<string, unknown>> {
  if (!ctx.config) throw new Error('Falta la configuración del modelo');
  return pedirJson({
    system,
    user,
    config: ctx.config,
    idioma: ctx.idioma,
    fetchImpl: ctx.fetchImpl,
    dormir: ctx.dormir,
    azar: ctx.azar,
  });
}

function bloquesSistema(
  ctx: ContextoFrases,
  textos: string[],
  origen: 'es' | 'en',
  extra: string[] = [],
  motivo?: string,
): string {
  const bloques = [
    promptRelleno(ctx).trim(),
    construirVocabulario(ctx, textos, origen),
    'No traduzcas estos nombres: Mesa DH, DH, D&D, Open Game Master.',
  ];
  bloques.push(...extra);
  if (motivo) bloques.push(`Corrección necesaria: ${motivo}`);
  return bloques.join('\n\n');
}

// ------------------------------------------------------------ --app

function esValorFrase(valor: unknown): valor is ValorFrase {
  if (typeof valor === 'string') return true;
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return false;
  const obj = valor as Record<string, unknown>;
  if (typeof obj.n !== 'number' || !Number.isInteger(obj.n)) return false;
  return Object.entries(obj).some(([clave, v]) => clave !== 'n' && typeof v === 'string');
}

function clonarValorFrase(valor: ValorFrase): ValorFrase {
  if (typeof valor === 'string') return valor;
  return { ...valor };
}

function leerCatalogo(rootDir: string, idioma: string): { mesa: Record<string, ValorFrase>; web: Record<string, ValorFrase> } {
  const ruta = join(rootDir, 'content', 'idiomas', `${idioma}.json`);
  const out: { mesa: Record<string, ValorFrase>; web: Record<string, ValorFrase> } = { mesa: {}, web: {} };
  if (!existsSync(ruta)) return out;
  try {
    const raw = JSON.parse(readFileSync(ruta, 'utf8')) as Record<string, unknown>;
    for (const grupo of ['mesa', 'web'] as const) {
      const mapa = raw[grupo];
      if (!mapa || typeof mapa !== 'object' || Array.isArray(mapa)) continue;
      for (const [clave, valor] of Object.entries(mapa as Record<string, unknown>)) {
        if (esValorFrase(valor)) out[grupo][clave] = clonarValorFrase(valor);
      }
    }
  } catch {
    // Un catálogo roto se trata como vacío.
  }
  return out;
}

function normalizarFrases(frases: unknown): FraseFuente[] {
  if (!Array.isArray(frases)) throw new Error('--frases debe contener una lista JSON de frases');
  const out: FraseFuente[] = [];
  const vistos = new Set<string>();
  for (const item of frases) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    if (typeof raw.clave !== 'string') continue;
    const grupo = raw.grupo === 'mesa' || raw.grupo === 'web' ? raw.grupo : null;
    if (!grupo) continue;
    const id = `${grupo}\u0000${raw.clave}`;
    if (vistos.has(id)) continue;
    vistos.add(id);
    out.push({
      clave: raw.clave,
      grupo,
      donde: raw.donde ?? [],
      valores: Array.isArray(raw.valores) ? raw.valores : [],
      tipo: raw.tipo ?? '',
    });
  }
  return out;
}

async function cargarFrasesFuente(ctx: ContextoFrases, opciones: OpcionesFrases): Promise<FraseFuente[]> {
  if (opciones.frases) return normalizarFrases(opciones.frases);
  if (opciones.frasesArchivo) {
    const ruta = resolve(process.cwd(), opciones.frasesArchivo);
    return normalizarFrases(JSON.parse(readFileSync(ruta, 'utf8')));
  }
  const modulo = await import(pathToFileURL(join(ctx.rootDir, 'tools', 'idiomas', 'extrae.mjs')).href) as {
    frases?: (raiz: string) => unknown;
    default?: { frases?: (raiz: string) => unknown } | ((raiz: string) => unknown);
  };
  const defecto = modulo.default;
  const fn = modulo.frases ?? (typeof defecto === 'function' ? defecto : defecto?.frases);
  if (typeof fn !== 'function') throw new Error('tools/idiomas/extrae.mjs no exporta frases(raiz)');
  return normalizarFrases(await fn(ctx.rootDir));
}

function indicesCantidad(frase: FraseFuente): number[] {
  const valores = Array.isArray(frase.valores) ? frase.valores : [];
  const out: number[] = [];
  for (let i = 0; i < valores.length; i += 1) {
    if (esValorCantidad(valores[i])) out.push(i);
  }
  return out;
}

function esValorCantidad(valor: unknown): boolean {
  const texto = (v: unknown): boolean =>
    typeof v === 'string' && /(?:^|[^a-z])(?:n|num|número|numero|number|count|cantidad|quantity|int|integer|plural)(?:$|[^a-z])/i.test(v);
  if (typeof valor === 'number') return true;
  if (texto(valor)) return true;
  if (valor && typeof valor === 'object' && !Array.isArray(valor)) {
    const obj = valor as Record<string, unknown>;
    for (const key of ['tipo', 'type', 'kind', 'clase', 'valor', 'value']) {
      if (texto(obj[key])) return true;
    }
    for (const key of ['cantidad', 'number', 'numero', 'count', 'plural', 'esCantidad']) {
      if (obj[key] === true) return true;
    }
    if (typeof obj.n === 'number' && !('one' in obj)) return true;
  }
  return false;
}

function tokensClave(clave: string): string[] {
  return clave.trim().split(/\s+/).filter(Boolean);
}

function variantePlural(a: string, b: string): boolean {
  const norm = (s: string): string =>
    s.toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[.,;:!?]+$/g, '');
  const x = norm(a);
  const y = norm(b);
  if (!x || !y || x === y) return false;
  if (`${x}s` === y || `${x}es` === y || `${y}s` === x || `${y}es` === x) return true;
  if (x.endsWith('z') && `${x.slice(0, -1)}ces` === y) return true;
  if (y.endsWith('z') && `${y.slice(0, -1)}ces` === x) return true;
  if (x.endsWith('s') && x.slice(0, -1) === y) return true;
  if (y.endsWith('s') && y.slice(0, -1) === x) return true;
  return false;
}

function fraseEmparejada(frase: FraseFuente, todas: FraseFuente[]): boolean {
  const tokens = tokensClave(frase.clave);
  if (tokens.length === 0) return false;
  for (const otra of todas) {
    if (otra === frase || otra.grupo !== frase.grupo) continue;
    const tokens2 = tokensClave(otra.clave);
    if (tokens2.length !== tokens.length) continue;
    let diferencia = -1;
    let soloUna = true;
    for (let i = 0; i < tokens.length; i += 1) {
      if (tokens[i] !== tokens2[i]) {
        if (diferencia !== -1) {
          soloUna = false;
          break;
        }
        diferencia = i;
      }
    }
    if (!soloUna || diferencia === -1) continue;
    if (variantePlural(tokens[diferencia]!, tokens2[diferencia]!)) return true;
  }
  return false;
}

function esperaFormasFrase(ctx: ContextoFrases, frase: FraseFuente, todas: FraseFuente[]): boolean {
  if (indicesCantidad(frase).length === 0) return false;
  if (ctx.idioma === 'ru') return true;
  return !fraseEmparejada(frase, todas);
}

interface ResultadoApp {
  valor: ValorFrase;
  motivos: string[];
}

function revisarValorApp(
  frase: FraseFuente,
  valor: unknown,
  esperaFormas: boolean,
  idioma: string,
): { valor: ValorFrase | null; motivos: string[] } {
  if (esperaFormas) {
    if (!valor || typeof valor !== 'object' || Array.isArray(valor)) {
      return { valor: null, motivos: ['se esperaban formas plurales'] };
    }
    const obj = valor as Record<string, unknown>;
    const motivos: string[] = [];
    const cantidad = indicesCantidad(frase);
    const n = obj.n;
    if (typeof n !== 'number' || !Number.isInteger(n) || !cantidad.includes(n)) {
      motivos.push('formas: n inválido');
    }
    const formas: FormasFrase = { n: typeof n === 'number' ? n : (cantidad[0] ?? 0) };
    const categorias: Array<Intl.LDMLPluralRule> = ['zero', 'one', 'two', 'few', 'many', 'other'];
    let hay = false;
    for (const categoria of categorias) {
      const texto = obj[categoria];
      if (typeof texto === 'string') {
        hay = true;
        formas[categoria] = texto;
        motivos.push(...revisaFrase(frase.clave, texto, idioma));
      }
    }
    if (!hay) motivos.push('formas vacías');
    return { valor: formas, motivos: [...new Set(motivos)] };
  }
  if (typeof valor === 'string') {
    return { valor, motivos: revisaFrase(frase.clave, valor, idioma) };
  }
  if (valor && typeof valor === 'object' && !Array.isArray(valor)) {
    return { valor: null, motivos: ['formas inesperadas'] };
  }
  return { valor: null, motivos: ['faltó la respuesta'] };
}

function claveApp(frase: FraseFuente): string {
  return `${frase.grupo}\u0000${frase.clave}`;
}

function claveDudosaApp(frase: FraseFuente): string {
  return `${frase.grupo}: ${frase.clave}`;
}

function construirCatalogoSalida(
  frases: FraseFuente[],
  resultados: Map<string, ResultadoApp>,
): Catalogo {
  const salida: Catalogo = { mesa: {}, web: {} };
  const porGrupo: Record<'mesa' | 'web', string[]> = { mesa: [], web: [] };
  for (const frase of frases) porGrupo[frase.grupo].push(frase.clave);
  for (const grupo of ['mesa', 'web'] as const) {
    const claves = [...new Set(porGrupo[grupo])].sort(compararTexto);
    for (const clave of claves) {
      const res = resultados.get(`${grupo}\u0000${clave}`);
      if (res) salida[grupo][clave] = clonarValorFrase(res.valor);
    }
  }
  return salida;
}

function escribirCatalogoApp(ctx: ContextoFrases, frases: FraseFuente[], resultados: Map<string, ResultadoApp>): void {
  const catalogo = construirCatalogoSalida(frases, resultados);
  const ruta = join(ctx.rootDir, 'content', 'idiomas', `${ctx.idioma}.json`);
  mkdirSync(dirname(ruta), { recursive: true });
  writeFileSync(ruta, `${JSON.stringify(catalogo, null, 2)}\n`, 'utf8');
}

async function procesarApp(
  ctx: ContextoFrases,
  frasesFuente: FraseFuente[],
  soloInforme: boolean,
): Promise<InformeModo> {
  const frases = frasesFuente;
  const existentes = leerCatalogo(ctx.rootDir, ctx.idioma);
  const sourcePorGrupo: Record<'mesa' | 'web', Set<string>> = { mesa: new Set(), web: new Set() };
  for (const frase of frases) sourcePorGrupo[frase.grupo].add(frase.clave);

  const contarDudosos = (): number =>
    [...ctx.dudosos.values()].filter((d) => d.modo === 'app').length;

  if (soloInforme) {
    let faltan = 0;
    for (const frase of frases) {
      if (!(frase.clave in existentes[frase.grupo])) faltan += 1;
    }
    let sobran = 0;
    for (const grupo of ['mesa', 'web'] as const) {
      for (const clave of Object.keys(existentes[grupo])) {
        if (!sourcePorGrupo[grupo].has(clave)) sobran += 1;
      }
    }
    return { faltan, sobran, dudosas: contarDudosos() };
  }

  const resultados = new Map<string, ResultadoApp>();
  for (const frase of frases) {
    const previo = existentes[frase.grupo][frase.clave];
    if (previo !== undefined) resultados.set(claveApp(frase), { valor: clonarValorFrase(previo), motivos: [] });
  }

  interface TareaApp {
    indice: number;
    frase: FraseFuente;
  }
  const pendientes: TareaApp[] = [];
  frases.forEach((frase, indice) => {
    const clave = claveApp(frase);
    const forzar = ctx.rehacer !== undefined &&
      (ctx.rehacer === frase.clave || ctx.rehacer === clave || ctx.rehacer === `${frase.grupo}:${frase.clave}`);
    if (!resultados.has(clave) || forzar) pendientes.push({ indice, frase });
  });

  const lotes = agruparPorLetras(
    pendientes,
    (t) => `${t.frase.clave}${JSON.stringify(t.frase.donde ?? '')}${JSON.stringify(t.frase.valores ?? '')}`,
    5000,
  );

  const sistemaApp = (
    items: TareaApp[],
    motivo?: string,
    clavesFormas: string[] = [],
  ): string => {
    const textos = items.map((t) => t.frase.clave);
    const extra: string[] = [];
    if (clavesFormas.length > 0) {
      extra.push(
        `Para estas claves devuelve un objeto de formas plurales ` +
          `{"n": <índice del hueco>, "one": "...", "few": "...", "many": "...", "other": "..."}: ` +
          `${clavesFormas.join(', ')}.`,
      );
    }
    return bloquesSistema(ctx, textos, 'es', extra, motivo);
  };

  const payloadApp = (items: TareaApp[]): Record<string, unknown> => {
    const payload: Record<string, unknown> = {};
    items.forEach((t, posicion) => {
      payload[String(posicion)] = {
        es: t.frase.clave,
        grupo: t.frase.grupo,
        donde: t.frase.donde ?? [],
        tipo: t.frase.tipo ?? '',
        valores: t.frase.valores ?? [],
      };
    });
    return payload;
  };

  const corregirItemApp = async (
    tarea: TareaApp,
    valorInicial: ValorFrase | null,
    motivosIniciales: string[],
  ): Promise<void> => {
    const { frase } = tarea;
    const clave = claveApp(frase);
    const claveDudosa = claveDudosaApp(frase);
    const espera = esperaFormasFrase(ctx, frase, frases);
    let valor = valorInicial;
    let motivos = [...motivosIniciales];
    let guardado = false;
    for (let intento = 0; intento < 2; intento += 1) {
      let respuesta: Record<string, unknown>;
      try {
        const system = sistemaApp(
          [tarea],
          motivos.join('; ') || 'faltó la respuesta',
          espera ? ['0'] : [],
        );
        respuesta = await pedir(ctx, system, JSON.stringify(payloadApp([tarea]), null, 2));
      } catch {
        break;
      }
      const bruto = respuesta['0'];
      const revision = revisarValorApp(frase, bruto, espera, ctx.idioma);
      if (revision.valor === null) {
        motivos = revision.motivos.length > 0 ? revision.motivos : ['faltó la respuesta'];
        continue;
      }
      valor = revision.valor;
      motivos = revision.motivos;
      if (motivos.length === 0) {
        resultados.set(clave, { valor: revision.valor, motivos: [] });
        quitarDudoso(ctx, 'app', claveDudosa);
        guardado = true;
        break;
      }
    }
    if (!guardado && valor !== null) {
      resultados.set(clave, { valor, motivos });
      anexarDudoso(ctx, {
        modo: 'app',
        clave: claveDudosa,
        original: frase.clave,
        traduccion: typeof valor === 'string' ? valor : JSON.stringify(valor),
        motivos: motivos.join('; '),
      });
    }
  };

  const procesarRespuestaApp = async (items: TareaApp[], respuesta: Record<string, unknown>): Promise<void> => {
    const paraCorregir: Array<{ tarea: TareaApp; valor: ValorFrase; motivos: string[] }> = [];
    const faltan: TareaApp[] = [];
    items.forEach((tarea, posicion) => {
      const { frase } = tarea;
      const clave = claveApp(frase);
      const espera = esperaFormasFrase(ctx, frase, frases);
      const revision = revisarValorApp(frase, respuesta[String(posicion)], espera, ctx.idioma);
      if (revision.valor === null) {
        faltan.push(tarea);
        return;
      }
      if (revision.motivos.length === 0) {
        resultados.set(clave, { valor: revision.valor, motivos: [] });
        quitarDudoso(ctx, 'app', claveDudosaApp(frase));
      } else {
        paraCorregir.push({ tarea, valor: revision.valor, motivos: revision.motivos });
      }
    });
    escribirCatalogoApp(ctx, frases, resultados);
    for (const item of paraCorregir) {
      await corregirItemApp(item.tarea, item.valor, item.motivos);
    }
    for (const tarea of faltan) {
      await corregirItemApp(tarea, null, ['faltó la respuesta']);
    }
    escribirCatalogoApp(ctx, frases, resultados);
  };

  const procesarLoteApp = async (items: TareaApp[], motivo?: string): Promise<void> => {
    if (items.length === 0) return;
    try {
      const clavesFormas: string[] = [];
      items.forEach((t, posicion) => {
        if (esperaFormasFrase(ctx, t.frase, frases)) clavesFormas.push(String(posicion));
      });
      const system = sistemaApp(items, motivo, clavesFormas);
      const respuesta = await pedir(ctx, system, JSON.stringify(payloadApp(items), null, 2));
      await procesarRespuestaApp(items, respuesta);
      ctx.nuevos += items.length;
    } catch (error) {
      if (error instanceof ErrorJsonRoto && items.length > 1) {
        const mitad = Math.ceil(items.length / 2);
        await procesarLoteApp(items.slice(0, mitad), motivo);
        await procesarLoteApp(items.slice(mitad), motivo);
        return;
      }
      ctx.lotesFallidos += 1;
      const mensaje = error instanceof Error ? error.message : String(error);
      if (!mensaje.includes('No se pudo contactar')) {
        ctx.errorLog(`Lote app fallido (${items.length} frases): ${mensaje}`);
      }
    }
  };

  await ejecutarPool(lotes, ctx.paralelo, async (lote) => {
    await procesarLoteApp(lote);
  });
  escribirCatalogoApp(ctx, frases, resultados);

  // Aviso: dos frases españolas distintas de mesa pueden acabar iguales.
  const porTraduccion = new Map<string, string[]>();
  for (const frase of frases) {
    if (frase.grupo !== 'mesa') continue;
    const res = resultados.get(claveApp(frase));
    if (!res) continue;
    const huella = JSON.stringify(res.valor);
    const lista = porTraduccion.get(huella);
    if (lista) lista.push(frase.clave);
    else porTraduccion.set(huella, [frase.clave]);
  }
  for (const [huella, claves] of porTraduccion) {
    if (claves.length < 2) continue;
    const aviso = `Frases de mesa distintas quedaron iguales en ${ctx.idioma}: ` +
      `${claves.map((c) => `"${c}"`).join(', ')} -> ${huella}`;
    ctx.avisos.push(aviso);
    ctx.log(`Aviso: ${aviso}`);
  }

  let faltan = 0;
  for (const frase of frases) {
    if (!resultados.has(claveApp(frase))) faltan += 1;
  }
  let sobran = 0;
  for (const grupo of ['mesa', 'web'] as const) {
    for (const clave of Object.keys(existentes[grupo])) {
      if (!sourcePorGrupo[grupo].has(clave)) sobran += 1;
    }
  }
  return { faltan, sobran, dudosas: contarDudosos() };
}

// ------------------------------------------------------------ --motor

interface MotorArchivo {
  messages: Record<string, string>;
  contexts: Record<string, Record<string, string>>;
  plurals: Record<string, unknown>;
}

function clonarJson<T>(valor: T): T {
  return JSON.parse(JSON.stringify(valor)) as T;
}

function leerMotorArchivo(ruta: string): MotorArchivo {
  const out: MotorArchivo = { messages: {}, contexts: {}, plurals: {} };
  if (!existsSync(ruta)) return out;
  try {
    const raw = JSON.parse(readFileSync(ruta, 'utf8')) as Record<string, unknown>;
    const messages = raw.messages;
    if (messages && typeof messages === 'object' && !Array.isArray(messages)) {
      for (const [k, v] of Object.entries(messages as Record<string, unknown>)) {
        if (typeof v === 'string') out.messages[k] = v;
      }
    }
    const contexts = raw.contexts;
    if (contexts && typeof contexts === 'object' && !Array.isArray(contexts)) {
      for (const [k, v] of Object.entries(contexts as Record<string, unknown>)) {
        if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
        const mapa: Record<string, string> = {};
        for (const [sub, texto] of Object.entries(v as Record<string, unknown>)) {
          if (typeof texto === 'string') mapa[sub] = texto;
        }
        out.contexts[k] = mapa;
      }
    }
    if (raw.plurals && typeof raw.plurals === 'object' && !Array.isArray(raw.plurals)) {
      out.plurals = raw.plurals as Record<string, unknown>;
    }
  } catch {
    // Archivo ausente o roto: se trata como vacío.
  }
  return out;
}

function leerJsonOpcional(ruta: string): Record<string, unknown> {
  if (!existsSync(ruta)) return {};
  try {
    const raw = JSON.parse(readFileSync(ruta, 'utf8')) as unknown;
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>;
  } catch {
    // vacío
  }
  return {};
}

interface TareaMotor {
  id: string;
  payloadKey: string;
  clave: string;
  fuente: string;
  tipo: 'mensaje' | 'contexto';
  contextoClave?: string;
  contextoSub?: string;
}

interface ResultadoMotor {
  valor: string;
  motivos: string[];
}

function construirSalidaMotor(
  tareasMensajes: TareaMotor[],
  tareasContextos: TareaMotor[],
  resultados: Map<string, ResultadoMotor>,
  motorEn: MotorArchivo,
  catalogo: MotorArchivo,
  existente: MotorArchivo,
): MotorArchivo {
  const salida: MotorArchivo = { messages: {}, contexts: {}, plurals: {} };
  const clavesMsg = [...new Set(tareasMensajes.map((t) => t.clave))].sort(compararTexto);
  for (const clave of clavesMsg) {
    const tarea = tareasMensajes.find((t) => t.clave === clave)!;
    const res = resultados.get(tarea.id);
    if (res) salida.messages[clave] = res.valor;
  }
  const contextos = new Map<string, Record<string, string>>();
  for (const tarea of tareasContextos) {
    const res = resultados.get(tarea.id);
    if (!res || !tarea.contextoClave || !tarea.contextoSub) continue;
    let mapa = contextos.get(tarea.contextoClave);
    if (!mapa) {
      mapa = {};
      contextos.set(tarea.contextoClave, mapa);
    }
    mapa[tarea.contextoSub] = res.valor;
  }
  for (const clave of [...contextos.keys()].sort(compararTexto)) {
    const mapa = contextos.get(clave)!;
    salida.contexts[clave] = Object.fromEntries(
      Object.keys(mapa).sort(compararTexto).map((k) => [k, mapa[k]!]),
    );
  }
  for (const clave of Object.keys(motorEn.plurals).sort(compararTexto)) {
    const delCatalogo = catalogo.plurals[clave];
    if (delCatalogo !== undefined) salida.plurals[clave] = clonarJson(delCatalogo);
    else if (existente.plurals[clave] !== undefined) salida.plurals[clave] = clonarJson(existente.plurals[clave]);
    else salida.plurals[clave] = clonarJson(motorEn.plurals[clave]);
  }
  return salida;
}

function escribirMotor(rootDir: string, idioma: string, salida: MotorArchivo): void {
  const ruta = join(rootDir, 'content', 'idiomas', `motor.${idioma}.json`);
  mkdirSync(dirname(ruta), { recursive: true });
  writeFileSync(ruta, `${JSON.stringify(salida, null, 2)}\n`, 'utf8');
}

async function procesarMotor(ctx: ContextoFrases, soloInforme: boolean): Promise<InformeModo> {
  const contarDudosos = (): number =>
    [...ctx.dudosos.values()].filter((d) => d.modo === 'motor').length;

  if (ctx.idioma === 'en') {
    return { faltan: 0, sobran: 0, dudosas: contarDudosos() };
  }

  const motorEn = leerMotorArchivo(join(ctx.rootDir, 'content', 'idiomas', 'motor.en.json'));
  const catalogo = leerMotorArchivo(join(ctx.rootDir, 'motor', 'src', 'lib', 'i18n', `${ctx.idioma}.json`));
  const textosRaw = leerJsonOpcional(join(ctx.rootDir, 'src', 'puertos', 'textos.json'));
  const textosMessages = textosRaw.messages && typeof textosRaw.messages === 'object' && !Array.isArray(textosRaw.messages)
    ? (textosRaw.messages as Record<string, unknown>)
    : {};
  const existente = leerMotorArchivo(join(ctx.rootDir, 'content', 'idiomas', `motor.${ctx.idioma}.json`));

  const tareasMensajes: TareaMotor[] = [];
  const tareasContextos: TareaMotor[] = [];
  const clavesVistas = new Set<string>();
  for (const [clave, valor] of Object.entries(motorEn.messages)) {
    if (typeof valor !== 'string') continue;
    clavesVistas.add(clave);
    tareasMensajes.push({
      id: `msg:${clave}`,
      payloadKey: clave,
      clave,
      fuente: valor,
      tipo: 'mensaje',
    });
  }
  for (const [clave, valor] of Object.entries(textosMessages)) {
    if (typeof valor !== 'string') continue;
    if (Object.hasOwn(catalogo.messages, clave)) continue;
    if (clavesVistas.has(clave)) continue;
    clavesVistas.add(clave);
    tareasMensajes.push({
      id: `msg:${clave}`,
      payloadKey: clave,
      clave,
      fuente: clave,
      tipo: 'mensaje',
    });
  }
  for (const [clave, mapa] of Object.entries(motorEn.contexts)) {
    for (const [sub, valor] of Object.entries(mapa)) {
      if (typeof valor !== 'string') continue;
      const payloadKey = `@ctx:${clave}:${sub}`;
      tareasContextos.push({
        id: `ctx:${clave}:${sub}`,
        payloadKey,
        clave,
        fuente: valor,
        tipo: 'contexto',
        contextoClave: clave,
        contextoSub: sub,
      });
    }
  }

  const resultados = new Map<string, ResultadoMotor>();
  for (const tarea of tareasMensajes) {
    const viejo = existente.messages[tarea.clave];
    if (typeof viejo === 'string') resultados.set(tarea.id, { valor: viejo, motivos: [] });
  }
  for (const tarea of tareasContextos) {
    const viejo = tarea.contextoClave && tarea.contextoSub
      ? existente.contexts[tarea.contextoClave]?.[tarea.contextoSub]
      : undefined;
    if (typeof viejo === 'string') resultados.set(tarea.id, { valor: viejo, motivos: [] });
  }

  const tareasTodas = [...tareasMensajes, ...tareasContextos];
  if (soloInforme) {
    const faltan = tareasTodas.filter((t) => !resultados.has(t.id)).length;
    const reqMsg = new Set(tareasMensajes.map((t) => t.clave));
    const reqCtx = new Set(tareasContextos.map((t) => `${t.contextoClave}\u0000${t.contextoSub}`));
    const reqPlur = new Set(Object.keys(motorEn.plurals));
    let sobran = 0;
    for (const clave of Object.keys(existente.messages)) if (!reqMsg.has(clave)) sobran += 1;
    for (const [clave, mapa] of Object.entries(existente.contexts)) {
      for (const sub of Object.keys(mapa)) {
        if (!reqCtx.has(`${clave}\u0000${sub}`)) sobran += 1;
      }
    }
    for (const clave of Object.keys(existente.plurals)) if (!reqPlur.has(clave)) sobran += 1;
    return { faltan, sobran, dudosas: contarDudosos() };
  }

  // Si el archivo no existía, no hay nada viejo que conservar; si existía, se conserva por clave.
  const pendientes = tareasTodas.filter((t) => {
    const forzar = ctx.rehacer !== undefined &&
      (ctx.rehacer === t.clave || ctx.rehacer === t.payloadKey || ctx.rehacer === t.id);
    return !resultados.has(t.id) || forzar;
  });
  const lotes = agruparPorLetras(pendientes, (t) => t.fuente, 5000);

  const sistemaMotor = (items: TareaMotor[], motivo?: string): string => {
    const extra = [
      `En este lote traduce del inglés al idioma pedido. Son mensajes de interfaz: ` +
        `conserva los huecos entre llaves, el tono y la puntuación final.`,
    ];
    return bloquesSistema(ctx, items.map((t) => t.fuente), 'en', extra, motivo);
  };

  const payloadMotor = (items: TareaMotor[]): Record<string, string> => {
    const payload: Record<string, string> = {};
    for (const t of items) payload[t.payloadKey] = t.fuente;
    return payload;
  };

  const corregirMotor = async (
    tarea: TareaMotor,
    valorInicial: string | null,
    motivosIniciales: string[],
  ): Promise<void> => {
    let valor = valorInicial;
    let motivos = [...motivosIniciales];
    let guardado = false;
    for (let intento = 0; intento < 2; intento += 1) {
      let respuesta: Record<string, unknown>;
      try {
        respuesta = await pedir(
          ctx,
          sistemaMotor([tarea], motivos.join('; ') || 'faltó la respuesta'),
          JSON.stringify(payloadMotor([tarea]), null, 2),
        );
      } catch {
        break;
      }
      const bruto = respuesta[tarea.payloadKey];
      if (typeof bruto !== 'string') {
        motivos = ['faltó la respuesta'];
        continue;
      }
      valor = bruto;
      motivos = revisaFrase(tarea.fuente, bruto, ctx.idioma);
      if (motivos.length === 0) {
        resultados.set(tarea.id, { valor: bruto, motivos: [] });
        quitarDudoso(ctx, 'motor', tarea.clave);
        guardado = true;
        break;
      }
    }
    if (!guardado && valor !== null) {
      resultados.set(tarea.id, { valor, motivos });
      anexarDudoso(ctx, {
        modo: 'motor',
        clave: tarea.clave,
        original: tarea.fuente,
        traduccion: valor,
        motivos: motivos.join('; '),
      });
    }
  };

  const escribirActual = (): void => {
    escribirMotor(
      ctx.rootDir,
      ctx.idioma,
      construirSalidaMotor(tareasMensajes, tareasContextos, resultados, motorEn, catalogo, existente),
    );
  };

  const procesarLoteMotor = async (items: TareaMotor[], motivo?: string): Promise<void> => {
    if (items.length === 0) return;
    try {
      const respuesta = await pedir(
        ctx,
        sistemaMotor(items, motivo),
        JSON.stringify(payloadMotor(items), null, 2),
      );
      const paraCorregir: Array<{ tarea: TareaMotor; valor: string; motivos: string[] }> = [];
      const faltan: TareaMotor[] = [];
      for (const tarea of items) {
        const bruto = respuesta[tarea.payloadKey];
        if (typeof bruto !== 'string') {
          faltan.push(tarea);
          continue;
        }
        const motivos = revisaFrase(tarea.fuente, bruto, ctx.idioma);
        if (motivos.length === 0) {
          resultados.set(tarea.id, { valor: bruto, motivos: [] });
          quitarDudoso(ctx, 'motor', tarea.clave);
        } else {
          paraCorregir.push({ tarea, valor: bruto, motivos });
        }
      }
      escribirActual();
      for (const item of paraCorregir) {
        await corregirMotor(item.tarea, item.valor, item.motivos);
      }
      for (const tarea of faltan) {
        await corregirMotor(tarea, null, ['faltó la respuesta']);
      }
      escribirActual();
      ctx.nuevos += items.length;
    } catch (error) {
      if (error instanceof ErrorJsonRoto && items.length > 1) {
        const mitad = Math.ceil(items.length / 2);
        await procesarLoteMotor(items.slice(0, mitad), motivo);
        await procesarLoteMotor(items.slice(mitad), motivo);
        return;
      }
      ctx.lotesFallidos += 1;
      const mensaje = error instanceof Error ? error.message : String(error);
      if (!mensaje.includes('No se pudo contactar')) {
        ctx.errorLog(`Lote motor fallido (${items.length} textos): ${mensaje}`);
      }
    }
  };

  await ejecutarPool(lotes, ctx.paralelo, async (lote) => {
    await procesarLoteMotor(lote);
  });
  escribirActual();

  const faltaMsg = tareasMensajes.filter((t) => !resultados.has(t.id)).length;
  const faltaCtx = tareasContextos.filter((t) => !resultados.has(t.id)).length;
  const salida = construirSalidaMotor(tareasMensajes, tareasContextos, resultados, motorEn, catalogo, existente);
  const reqMsg = new Set(tareasMensajes.map((t) => t.clave));
  const reqCtx = new Set(tareasContextos.map((t) => `${t.contextoClave}\u0000${t.contextoSub}`));
  const reqPlur = new Set(Object.keys(motorEn.plurals));
  let sobran = 0;
  for (const clave of Object.keys(existente.messages)) if (!reqMsg.has(clave)) sobran += 1;
  for (const [clave, mapa] of Object.entries(existente.contexts)) {
    for (const sub of Object.keys(mapa)) if (!reqCtx.has(`${clave}\u0000${sub}`)) sobran += 1;
  }
  for (const clave of Object.keys(existente.plurals)) if (!reqPlur.has(clave)) sobran += 1;
  void salida;
  return { faltan: faltaMsg + faltaCtx, sobran, dudosas: contarDudosos() };
}

// ------------------------------------------------------------ --libro

function extraerCoincidencias(texto: string, re: RegExp): string[] {
  return [...texto.matchAll(re)].map((m) => m[0]).sort(compararTexto);
}

function tablasFirma(texto: string): string {
  const lineas = texto.split(/\r?\n/);
  const bloques: number[][][] = [];
  let actual: number[][] | null = null;
  for (const linea of lineas) {
    if (/^\s*\|/.test(linea)) {
      if (!actual) {
        actual = [];
        bloques.push(actual);
      }
      const limpia = linea.trim().replace(/^\|/, '').replace(/\|$/, '');
      const celdas = limpia.split(/(?<!\\)\|/);
      actual.push([celdas.length]);
    } else {
      actual = null;
    }
  }
  return JSON.stringify(bloques);
}

function citasFirma(texto: string): string {
  const marcas: number[] = [];
  for (const linea of texto.split(/\r?\n/)) {
    const match = /^\s*(>+)/.exec(linea);
    if (match) marcas.push(match[1]!.length);
  }
  return JSON.stringify(marcas);
}

function listasFirma(texto: string): string {
  const marcas: string[] = [];
  for (const linea of texto.split(/\r?\n/)) {
    const match = /^(\s*(?:>\s*)*)([-*+]|\d+\.)\s/.exec(linea);
    if (!match) continue;
    const prefijo = match[1]!.replace(/\s+/g, (s) => (s.includes('>') ? '>' : ' '));
    const marca = /^\d+\.$/.test(match[2]!) ? '#.' : match[2]!;
    marcas.push(`${prefijo}|${marca}`);
  }
  return JSON.stringify(marcas);
}

export function revisaLibro(es: string, xx: string, idioma: string): string[] {
  if (typeof xx !== 'string' || xx.trim() === '') return ['traducción vacía'];
  const motivos: string[] = [];
  motivos.push(...motivosDadosNumeros(es, xx, 'es'));
  if ((es.split('**').length - 1) !== (xx.split('**').length - 1)) {
    motivos.push('negritas ** distintas');
  }
  const anclasEs = extraerCoincidencias(es, /\{#[^}]+\}/g);
  const anclasXx = extraerCoincidencias(xx, /\{#[^}]+\}/g);
  if (JSON.stringify(anclasEs) !== JSON.stringify(anclasXx)) motivos.push('anclas {#...} distintas');
  const paginasEs = extraerCoincidencias(es, /\(page:[^)]*\)/g);
  const paginasXx = extraerCoincidencias(xx, /\(page:[^)]*\)/g);
  if (JSON.stringify(paginasEs) !== JSON.stringify(paginasXx)) motivos.push('enlaces (page:…) distintos');
  const destinosEs = extraerCoincidencias(es, /\]\([^)]*\)/g);
  const destinosXx = extraerCoincidencias(xx, /\]\([^)]*\)/g);
  if (JSON.stringify(destinosEs) !== JSON.stringify(destinosXx)) motivos.push('destinos de enlace distintos');
  if (tablasFirma(es) !== tablasFirma(xx)) motivos.push('tablas distintas');
  if (citasFirma(es) !== citasFirma(xx)) motivos.push('citas > distintas');
  if (listasFirma(es) !== listasFirma(xx)) motivos.push('listas distintas');
  if ((es.match(/\n/g) ?? []).length !== (xx.match(/\n/g) ?? []).length) {
    motivos.push('saltos de línea distintos');
  }
  if (idioma !== 'es' && xx.trim() === es.trim() && /\p{Ll}{2,} \p{Ll}{2,} \p{Ll}{2,}/u.test(es)) motivos.push('quedó en español');
  return motivos;
}

function dividirSecciones(texto: string, max = 6000): string[] {
  const partes = texto.split(/(?=^#{2,3} )/m).filter((p) => p.length > 0);
  const out: string[] = [];
  for (const parte of partes) {
    if (parte.length <= max) {
      out.push(parte);
      continue;
    }
    const lineas = parte.split(/(?<=\n)/);
    let actual = '';
    const cerrar = (): void => {
      if (actual.length > 0) {
        out.push(actual);
        actual = '';
      }
    };
    for (const linea of lineas) {
      if (linea.length > max) {
        cerrar();
        for (let i = 0; i < linea.length; i += max) out.push(linea.slice(i, i + max));
        continue;
      }
      if (actual.length > 0 && actual.length + linea.length > max) cerrar();
      actual += linea;
    }
    cerrar();
  }
  return out;
}

function enmascararCredito(texto: string): { protegido: string; bloques: string[] } {
  const lineas = texto.split('\n');
  const salida: string[] = [];
  const bloques: string[] = [];
  for (let i = 0; i < lineas.length; i += 1) {
    if (lineas[i]!.trimStart().startsWith('This product includes')) {
      let j = i;
      while (j + 1 < lineas.length && lineas[j + 1]!.trim() !== '') j += 1;
      bloques.push(lineas.slice(i, j + 1).join('\n'));
      salida.push(`@@CREDITO_${bloques.length - 1}@@`);
      i = j;
    } else {
      salida.push(lineas[i]!);
    }
  }
  return { protegido: salida.join('\n'), bloques };
}

function restaurarCredito(
  texto: string,
  bloques: string[],
  indices: number[],
): { texto: string; faltan: number } {
  let out = texto;
  let faltan = 0;
  for (const i of indices) {
    const token = `@@CREDITO_${i}@@`;
    if (out.includes(token)) out = out.replace(token, bloques[i]!);
    else faltan += 1;
  }
  return { texto: out, faltan };
}

function bloquesEnTexto(texto: string): number[] {
  return [...texto.matchAll(/@@CREDITO_(\d+)@@/g)].map((m) => Number(m[1]));
}

interface TrozoLibro {
  hash: string;
  original: string;
  protegido: string;
  bloquesCredito: string[];
  tokenIndices: number[];
  archivo?: string;
  indiceLocal?: number;
}

interface CampoIndice {
  original: string;
  hash: string;
  seccion: 'partes' | 'capitulos' | 'rapidos';
  indice: number;
  campo: 'titulo' | 'resumen' | 'etiqueta';
}

interface PlanLibro {
  archivos: Array<{ nombre: string; trozos: TrozoLibro[] }>;
  indiceFuente: Record<string, unknown> | null;
  camposIndice: CampoIndice[];
  unidades: Map<string, TrozoLibro>;
}

function leerJsonOpcionalArchivo(ruta: string): Record<string, unknown> | null {
  if (!existsSync(ruta)) return null;
  try {
    const raw = JSON.parse(readFileSync(ruta, 'utf8')) as unknown;
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>;
  } catch {
    return null;
  }
  return null;
}

function planificarLibro(rootDir: string): PlanLibro {
  const dirFuente = join(rootDir, 'content', 'libro');
  const archivosMd = existsSync(dirFuente)
    ? readdirSync(dirFuente).filter((f) => f.endsWith('.md')).sort(compararTexto)
    : [];
  const unidades = new Map<string, TrozoLibro>();
  const archivos: Array<{ nombre: string; trozos: TrozoLibro[] }> = [];
  for (const nombre of archivosMd) {
    const texto = readFileSync(join(dirFuente, nombre), 'utf8');
    const { protegido, bloques } = enmascararCredito(texto);
    const partes = dividirSecciones(protegido);
    const trozos: TrozoLibro[] = [];
    partes.forEach((parte, indiceLocal) => {
      const tokens = bloquesEnTexto(parte);
      let original = parte;
      for (const token of tokens) {
        original = original.replace(`@@CREDITO_${token}@@`, bloques[token]!);
      }
      const hash = sha256(original);
      const trozo: TrozoLibro = {
        hash,
        original,
        protegido: parte,
        bloquesCredito: bloques,
        tokenIndices: tokens,
        archivo: nombre,
        indiceLocal,
      };
      trozos.push(trozo);
      if (!unidades.has(hash)) unidades.set(hash, trozo);
    });
    archivos.push({ nombre, trozos });
  }

  const indiceFuente = leerJsonOpcionalArchivo(join(dirFuente, 'indice.json'));
  const camposIndice: CampoIndice[] = [];
  if (indiceFuente) {
    for (const seccion of ['partes', 'capitulos', 'rapidos'] as const) {
      const lista = indiceFuente[seccion];
      if (!Array.isArray(lista)) continue;
      lista.forEach((entrada, indice) => {
        if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada)) return;
        const obj = entrada as Record<string, unknown>;
        for (const campo of ['titulo', 'resumen', 'etiqueta'] as const) {
          const valor = obj[campo];
          if (typeof valor !== 'string') continue;
          const hash = sha256(valor);
          const trozo: TrozoLibro = {
            hash,
            original: valor,
            protegido: valor,
            bloquesCredito: [],
            tokenIndices: [],
          };
          if (!unidades.has(hash)) unidades.set(hash, trozo);
          camposIndice.push({ original: valor, hash, seccion, indice, campo });
        }
      });
    }
  }
  return { archivos, indiceFuente, camposIndice, unidades };
}

function rutaCacheLibro(rootDir: string, idioma: string, hash: string): string {
  return join(rootDir, 'datos', 'idiomas', `libro-${idioma}`, `${hash}.json`);
}

function coincideRehacerLibro(ctx: ContextoFrases, trozo: TrozoLibro): boolean {
  if (!ctx.rehacer) return false;
  if (ctx.rehacer === trozo.hash) return true;
  if (trozo.archivo && ctx.rehacer === basename(trozo.archivo, '.md')) return true;
  if (trozo.archivo && ctx.rehacer === trozo.archivo) return true;
  if (trozo.original.includes(`{#${ctx.rehacer}}`)) return true;
  if (!trozo.archivo && ctx.rehacer === 'indice') return true;
  return false;
}

async function procesarLibro(ctx: ContextoFrases, soloInforme: boolean): Promise<InformeModo> {
  const contarDudosos = (): number =>
    [...ctx.dudosos.values()].filter((d) => d.modo === 'libro').length;
  const plan = planificarLibro(ctx.rootDir);
  const resultados = new Map<string, { xx: string; motivos: string[] }>();
  const cacheDir = join(ctx.rootDir, 'datos', 'idiomas', `libro-${ctx.idioma}`);

  for (const [hash, unidad] of plan.unidades) {
    const ruta = rutaCacheLibro(ctx.rootDir, ctx.idioma, hash);
    void unidad;
    const leido = leerCacheResultado(ruta, ctx.idioma);
    if (leido) resultados.set(hash, leido);
  }

  const dirSalida = join(ctx.rootDir, 'content', 'libro', ctx.idioma);
  const contarSobran = (): number => {
    if (!existsSync(dirSalida)) return 0;
    const fuente = new Set(plan.archivos.map((a) => a.nombre));
    let sobran = 0;
    for (const nombre of readdirSync(dirSalida)) {
      if (nombre.endsWith('.md') && !fuente.has(nombre)) sobran += 1;
    }
    return sobran;
  };

  if (soloInforme) {
    const faltan = [...plan.unidades.keys()].filter((hash) => !resultados.has(hash)).length;
    return { faltan, sobran: contarSobran(), dudosas: contarDudosos() };
  }

  const pendientes = [...plan.unidades.values()].filter((u) => {
    const forzar = coincideRehacerLibro(ctx, u);
    return !resultados.has(u.hash) || forzar;
  });
  const lotes = agruparPorLetras(pendientes, (u) => u.protegido, 6000);

  const sistemaLibro = (unidad: TrozoLibro, motivo?: string): string => {
    const extra = [
      'En este lote traduce prosa Markdown del libro de reglas del español al idioma pedido. ' +
        'Conserva exactamente {#anclas}, (page:…) y los (…) de los enlaces, las tablas (mismas filas y columnas), ' +
        'las listas, **, las líneas que empiezan con >, los saltos de línea, los dados y los números. ' +
        'Si aparece una marca @@CREDITO_n@@, déjala tal cual.',
      unidad.archivo ? `El texto es del capítulo «${basename(unidad.archivo, '.md')}».` : 'Es un título o resumen del índice.',
      ...(unidad.archivo === 'primeros-pasos.md' ? [botonesNombrados(ctx, unidad.original)] : []),
    ].filter(Boolean);
    return bloquesSistema(ctx, [unidad.original], 'es', extra, motivo);
  };

  const guardarTrozo = (unidad: TrozoLibro, xx: string, motivos: string[]): void => {
    resultados.set(unidad.hash, { xx, motivos });
    const ruta = rutaCacheLibro(ctx.rootDir, ctx.idioma, unidad.hash);
    mkdirSync(dirname(ruta), { recursive: true });
    writeFileSync(
      ruta,
      `${JSON.stringify({ es: unidad.original, [ctx.idioma]: xx, motivos }, null, 2)}\n`,
      'utf8',
    );
  };

  const revisarUnidad = (unidad: TrozoLibro, bruto: string): { xx: string; motivos: string[]; restaurado: string } => {
    const { texto, faltan } = restaurarCredito(bruto, unidad.bloquesCredito, unidad.tokenIndices);
    let xx = texto;
    const motivos = revisaLibro(unidad.original, xx, ctx.idioma);
    if (faltan > 0) {
      motivos.push('bloque de crédito modificado');
      xx = unidad.original;
    }
    return { xx, motivos, restaurado: texto };
  };

  const pedirTrozo = async (unidad: TrozoLibro, motivo?: string): Promise<Record<string, unknown>> => {
    return pedir(
      ctx,
      sistemaLibro(unidad, motivo),
      JSON.stringify({ texto: unidad.protegido }, null, 2),
    );
  };

  const corregirTrozo = async (
    unidad: TrozoLibro,
    valorInicial: string | null,
    motivosIniciales: string[],
  ): Promise<void> => {
    let valor = valorInicial;
    let motivos = [...motivosIniciales];
    let guardado = false;
    for (let intento = 0; intento < 2; intento += 1) {
      let respuesta: Record<string, unknown>;
      try {
        respuesta = await pedirTrozo(unidad, motivos.join('; ') || 'faltó la respuesta');
      } catch {
        break;
      }
      const bruto = respuesta.texto;
      if (typeof bruto !== 'string') {
        motivos = ['faltó la respuesta'];
        continue;
      }
      const revision = revisarUnidad(unidad, bruto);
      valor = revision.xx;
      motivos = revision.motivos;
      if (motivos.length === 0) {
        guardarTrozo(unidad, revision.xx, []);
        quitarDudoso(ctx, 'libro', `${unidad.archivo ?? 'indice'}#${unidad.hash}`);
        guardado = true;
        break;
      }
    }
    if (!guardado && valor !== null) {
      guardarTrozo(unidad, valor, motivos);
      const clave = `${unidad.archivo ?? 'indice'}#${unidad.hash}`;
      anexarDudoso(ctx, {
        modo: 'libro',
        clave,
        original: unidad.original,
        traduccion: valor,
        motivos: motivos.join('; '),
      });
    }
  };

  const procesarLoteLibro = async (items: TrozoLibro[], motivo?: string): Promise<void> => {
    if (items.length === 0) return;
    try {
      // Cada sección se pide como una unidad para que la caché sea por sección.
      for (const unidad of items) {
        let respuesta: Record<string, unknown>;
        try {
          respuesta = await pedirTrozo(unidad, motivo);
        } catch (error) {
          if (error instanceof ErrorJsonRoto) throw error;
          ctx.lotesFallidos += 1;
          const mensaje = error instanceof Error ? error.message : String(error);
          if (!mensaje.includes('No se pudo contactar')) {
            ctx.errorLog(`Sección de libro fallida: ${mensaje}`);
          }
          continue;
        }
        const bruto = respuesta.texto;
        if (typeof bruto !== 'string') {
          await corregirTrozo(unidad, null, ['faltó la respuesta']);
          continue;
        }
        const revision = revisarUnidad(unidad, bruto);
        if (revision.motivos.length === 0) {
          guardarTrozo(unidad, revision.xx, []);
          quitarDudoso(ctx, 'libro', `${unidad.archivo ?? 'indice'}#${unidad.hash}`);
        } else {
          await corregirTrozo(unidad, revision.xx, revision.motivos);
        }
        ctx.nuevos += 1;
      }
    } catch (error) {
      if (error instanceof ErrorJsonRoto && items.length > 1) {
        const mitad = Math.ceil(items.length / 2);
        await procesarLoteLibro(items.slice(0, mitad), motivo);
        await procesarLoteLibro(items.slice(mitad), motivo);
        return;
      }
      ctx.lotesFallidos += 1;
      const mensaje = error instanceof Error ? error.message : String(error);
      if (!mensaje.includes('No se pudo contactar')) {
        ctx.errorLog(`Lote de libro fallido (${items.length} secciones): ${mensaje}`);
      }
    }
  };

  await ejecutarPool(lotes, ctx.paralelo, async (lote) => {
    await procesarLoteLibro(lote);
  });

  mkdirSync(dirSalida, { recursive: true });
  for (const archivo of plan.archivos) {
    let contenido = '';
    for (const trozo of archivo.trozos) {
      contenido += resultados.get(trozo.hash)?.xx ?? trozo.original;
    }
    writeFileSync(join(dirSalida, archivo.nombre), contenido, 'utf8');
  }
  if (plan.indiceFuente) {
    const salidaIndice = clonarJson(plan.indiceFuente);
    for (const campo of plan.camposIndice) {
      const lista = salidaIndice[campo.seccion];
      if (!Array.isArray(lista)) continue;
      const entrada = lista[campo.indice];
      if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada)) continue;
      const xx = resultados.get(campo.hash)?.xx ?? campo.original;
      (entrada as Record<string, unknown>)[campo.campo] = xx;
    }
    writeFileSync(join(dirSalida, 'indice.json'), `${JSON.stringify(salidaIndice, null, 2)}\n`, 'utf8');
  }

  const faltan = [...plan.unidades.keys()].filter((hash) => !resultados.has(hash)).length;
  void cacheDir;
  return { faltan, sobran: contarSobran(), dudosas: contarDudosos() };
}

// ------------------------------------------------------------ ejecución y CLI

export async function ejecutarFrases(opciones: OpcionesFrases): Promise<ResultadoFrases> {
  const inicio = (opciones.ahora ?? Date.now)();
  const rootDir = opciones.rootDir ?? resolve(fileURLToPath(new URL('../..', import.meta.url)));
  const idioma = opciones.idioma;
  if (!esIdiomaFrase(idioma)) throw new Error(`Idioma no soportado: ${String(idioma)}`);
  const log = opciones.log ?? ((linea: string) => console.log(linea));
  const errorLog = opciones.error ?? ((linea: string) => console.error(linea));
  const paralelo = Math.max(1, Math.trunc(opciones.paralelo ?? 6));

  const usaApp = opciones.app === true || opciones.motor === true || opciones.libro === true
    ? opciones.app === true
    : true;
  const usaMotor = opciones.app === true || opciones.motor === true || opciones.libro === true
    ? opciones.motor === true
    : true;
  const usaLibro = opciones.app === true || opciones.motor === true || opciones.libro === true
    ? opciones.libro === true
    : true;
  const seleccionados = [
    ...(usaApp ? ['app'] : []),
    ...(usaMotor ? ['motor'] : []),
    ...(usaLibro ? ['libro'] : []),
  ];

  let config: LlmConfig | null = opciones.config ?? null;
  let sinClave = false;
  if (!config) {
    try {
      config = leerConfigLlm(opciones.env ?? process.env);
    } catch (error) {
      if (error instanceof Error && /clave/i.test(error.message)) sinClave = true;
      else throw error;
    }
  }
  const fetchImpl = opciones.deps?.fetch ?? globalThis.fetch;
  if (!sinClave && !fetchImpl) throw new Error('No hay fetch disponible para llamar al modelo');
  const dormir = opciones.deps?.sleep ?? esperar;
  const azar = opciones.deps?.random ?? Math.random;

  const dudosos = leerDudosos(rootDir, idioma);
  if (!sinClave) {
    for (const [clave, dudoso] of [...dudosos.entries()]) {
      if (seleccionados.includes(dudoso.modo)) dudosos.delete(clave);
    }
  }

  const ctx: ContextoFrases = {
    rootDir,
    idioma,
    paralelo,
    rehacer: opciones.rehacer,
    config,
    sinClave,
    fetchImpl: fetchImpl as typeof fetch,
    dormir,
    azar,
    prompt: opciones.prompt ?? null,
    promptOverride: opciones.prompt,
    glosario: cargarGlosarioContenido(rootDir, idioma),
    glosarioGlobal: leerGlosarioGlobal(rootDir),
    log,
    errorLog,
    dudosos,
    nuevos: 0,
    deCache: 0,
    avisos: [],
    lotesFallidos: 0,
  };

  let frasesFuente: FraseFuente[] = [];
  if (usaApp) frasesFuente = await cargarFrasesFuente(ctx, opciones);

  const modos: Record<string, InformeModo> = {};
  if (usaApp) modos.app = await procesarApp(ctx, frasesFuente, sinClave);
  if (usaMotor) modos.motor = await procesarMotor(ctx, sinClave);
  if (usaLibro) modos.libro = await procesarLibro(ctx, sinClave);

  if (!sinClave) escribirDudosos(rootDir, idioma, ctx.dudosos);

  let faltan = 0;
  let sobran = 0;
  let dudosas = 0;
  for (const modo of seleccionados) {
    const informe = modos[modo] ?? { faltan: 0, sobran: 0, dudosas: 0 };
    faltan += informe.faltan;
    sobran += informe.sobran;
    dudosas += informe.dudosas;
  }

  if (sinClave) {
    for (const modo of seleccionados) {
      const informe = modos[modo] ?? { faltan: 0, sobran: 0, dudosas: 0 };
      log(
        `${idioma} ${modo}: faltan ${informe.faltan}, sobran ${informe.sobran}, dudosas ${informe.dudosas}.`,
      );
    }
    log(`Total ${idioma}: faltan ${faltan}, sobran ${sobran}, dudosas ${dudosas}.`);
  } else {
    const segundos = Math.max(0, ((opciones.ahora ?? Date.now)() - inicio) / 1000);
    log(
      `Frases [${idioma}]: ${ctx.nuevos} nuevos, ${ctx.deCache} de caché, ` +
        `${faltan} faltan, ${sobran} sobran, ${dudosas} dudosas, tiempo ${segundos.toFixed(1)}s.`,
    );
  }

  return {
    idioma,
    modos,
    faltan,
    sobran,
    dudosas,
    nuevos: ctx.nuevos,
    deCache: ctx.deCache,
    avisos: ctx.avisos,
    lotesFallidos: ctx.lotesFallidos,
  };
}

interface ArgsFrases {
  idiomas: readonly IdiomaFrase[];
  frasesArchivo?: string;
  app: boolean;
  motor: boolean;
  libro: boolean;
  rehacer?: string;
  paralelo: number;
}

function parsearArgsFrases(argv: string[]): ArgsFrases {
  let idioma = '';
  let frasesArchivo: string | undefined;
  let app = false;
  let motor = false;
  let libro = false;
  let rehacer: string | undefined;
  let paralelo = 6;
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
    else if (arg === '--frases') frasesArchivo = siguiente();
    else if (arg.startsWith('--frases=')) frasesArchivo = arg.slice('--frases='.length);
    else if (arg === '--app') app = true;
    else if (arg === '--motor') motor = true;
    else if (arg === '--libro') libro = true;
    else if (arg === '--rehacer') rehacer = siguiente();
    else if (arg.startsWith('--rehacer=')) rehacer = arg.slice('--rehacer='.length);
    else if (arg === '--paralelo') paralelo = Number(siguiente());
    else if (arg.startsWith('--paralelo=')) paralelo = Number(arg.slice('--paralelo='.length));
  }
  if (idioma && !esIdiomaFrase(idioma)) {
    throw new Error(`No es válido --idioma (${IDIOMAS_FRASES.join(', ')})`);
  }
  if (!Number.isFinite(paralelo) || paralelo < 1) paralelo = 1;
  if (!app && !motor && !libro) {
    app = true;
    motor = true;
    libro = true;
  }
  return {
    idiomas: idioma ? [idioma as IdiomaFrase] : IDIOMAS_FRASES,
    frasesArchivo,
    app,
    motor,
    libro,
    rehacer,
    paralelo: Math.trunc(paralelo),
  };
}

async function ejecutarCli(): Promise<void> {
  const args = parsearArgsFrases(process.argv.slice(2));
  for (const idioma of args.idiomas) {
    const resultado = await ejecutarFrases({
      idioma,
      frasesArchivo: args.frasesArchivo,
      app: args.app,
      motor: args.motor,
      libro: args.libro,
      rehacer: args.rehacer,
      paralelo: args.paralelo,
    });
    if (resultado.faltan > 0 || resultado.lotesFallidos > 0) process.exitCode = 1;
  }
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
