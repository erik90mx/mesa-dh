// Traduce content/base.json al español y mantiene caché por fragmento.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ContentPack } from '../src/shared/types.ts';

export const COLECCIONES = [
  'classes', 'subclasses', 'ancestries', 'communities', 'cards', 'weapons',
  'armors', 'items', 'beastforms', 'transformations', 'adversaries', 'environments',
] as const;

export interface Glosario {
  terminos: Record<string, string>;
  nombres: Record<string, string>;
  dominios: Record<string, string>;
  correcciones?: Record<string, string>;
  propios?: string[];
}

export interface Revision {
  ok: boolean;
  motivos: string[];
}

export interface OcurrenciaTexto {
  ownerId: string;
  ownerType: string;
  objectId: string;
  field: string;
  arrayIndex?: number;
  text: string;
}

export interface FragmentoUnico {
  clave: string;
  texto: string;
  ocurrencias: OcurrenciaTexto[];
}

export interface DuenoPlan {
  ownerId: string;
  ownerType: string;
  claves: string[];
  objectIds: string[];
}

export interface PlanTraduccion {
  fragmentos: Map<string, FragmentoUnico>;
  clavePorTexto: Map<string, string>;
  duenos: DuenoPlan[];
  duenoPorId: Map<string, DuenoPlan>;
}

export interface UnidadTraduccion {
  ownerId: string;
  ownerType: string;
  claves: string[];
  objectIds?: string[];
}

export interface LoteTraduccion {
  claves: string[];
  duenos: string[];
  letras: number;
}

export interface LlmConfig {
  baseUrl: string;
  model: string;
  apiKey: string;
  effort: string;
}

export interface DependenciasLlm {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  maxIntentos?: number;
}

export interface OpcionesTraduccionLote {
  textos: Record<string, string>;
  config: LlmConfig;
  prompt: string;
  glosario: Glosario;
  nombresSugeridos?: Record<string, string>;
  motivo?: string;
  deps?: DependenciasLlm;
}

export class ErrorServicioModelo extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ErrorServicioModelo';
    this.status = status;
  }
}

function sha256(texto: string): string {
  return createHash('sha256').update(texto, 'utf8').digest('hex');
}

function compararTexto(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function cargarGlosario(rootDir: string): Glosario {
  const raw = readFileSync(join(rootDir, 'content', 'glosario.json'), 'utf8');
  const parsed = JSON.parse(raw) as Partial<Glosario>;
  return {
    terminos: parsed.terminos ?? {},
    nombres: parsed.nombres ?? {},
    dominios: parsed.dominios ?? {},
    correcciones: parsed.correcciones ?? {},
    propios: Array.isArray(parsed.propios) ? parsed.propios.filter((x): x is string => typeof x === 'string') : [],
  };
}

export function versionGlosario(glosario: Glosario): string {
  // Las secciones nuevas no invalidan la caché existente.
  return sha256(JSON.stringify({
    terminos: glosario.terminos ?? {},
    nombres: glosario.nombres ?? {},
    dominios: glosario.dominios ?? {},
  }));
}

export function normalizarNombre(ingles: string, espanol: string, glosario: Glosario): string {
  if (!espanol) return espanol;
  const protegidos = new Map<string, string>();
  const agregarProtegido = (frase: string, canonico?: string): void => {
    const limpia = frase.trim();
    if (!limpia) return;
    const clave = limpia.toLocaleLowerCase('es-MX').replace(/\s+/g, ' ');
    if (!protegidos.has(clave)) protegidos.set(clave, canonico ?? limpia);
  };

  for (const palabra of glosario.propios ?? []) agregarProtegido(palabra, palabra);
  for (const es of Object.values(glosario.dominios ?? {})) {
    agregarProtegido(es, es);
  }
  for (const es of Object.values(glosario.terminos ?? {})) {
    if (/\p{Lu}/u.test(es)) agregarProtegido(es, es);
  }
  for (const match of ingles.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu)) {
    const token = match[0];
    if (!/\p{Lu}/u.test(token)) continue;
    const clave = token.toLocaleLowerCase('es-MX');
    if (!protegidos.has(clave)) protegidos.set(clave, token);
  }

  const entradas = [...protegidos.entries()].sort((a, b) => b[0].length - a[0].length);
  let salida = espanol.toLocaleLowerCase('es-MX');
  if (entradas.length > 0) {
    const patron = entradas
      .map(([clave]) => clave.split(/\s+/).map(escaparRegex).join('\\s+'))
      .join('|');
    const re = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${patron})(?![\\p{L}\\p{N}_])`, 'giu');
    salida = salida.replace(re, (match) => {
      const clave = match.toLocaleLowerCase('es-MX').replace(/\s+/g, ' ').trim();
      return protegidos.get(clave) ?? match;
    });
  }
  salida = salida.replace(/^([^\p{L}]*)(\p{L})/u, (_m, pre: string, letra: string) =>
    `${pre}${letra.toLocaleUpperCase('es-MX')}`,
  );
  salida = salida.replace(/(:\s+)(\p{L})/gu, (_m, sep: string, letra: string) =>
    `${sep}${letra.toLocaleUpperCase('es-MX')}`,
  );
  return salida;
}

export function nombreCache(textoIngles: string, version: string): string {
  return `${sha256(`${textoIngles}${version}`)}.json`;
}

// ------------------------------------------------------------ extracción de textos

export function extraerPlan(base: ContentPack): PlanTraduccion {
  const fragmentos = new Map<string, FragmentoUnico>();
  const clavePorTexto = new Map<string, string>();
  const duenos: DuenoPlan[] = [];
  const duenoPorId = new Map<string, DuenoPlan>();
  let secuencia = 0;

  const asegurarDueno = (ownerId: string, ownerType: string): DuenoPlan => {
    let dueno = duenoPorId.get(ownerId);
    if (!dueno) {
      dueno = { ownerId, ownerType, claves: [], objectIds: [] };
      duenoPorId.set(ownerId, dueno);
      duenos.push(dueno);
    }
    return dueno;
  };

  const registrar = (
    texto: unknown,
    ownerId: string,
    ownerType: string,
    objectId: string,
    field: string,
    arrayIndex?: number,
  ): void => {
    if (typeof texto !== 'string' || texto.length === 0) return;
    const dueno = asegurarDueno(ownerId, ownerType);
    if (!dueno.objectIds.includes(objectId)) dueno.objectIds.push(objectId);
    let clave = clavePorTexto.get(texto);
    if (!clave) {
      clave = `t${secuencia}`;
      secuencia += 1;
      clavePorTexto.set(texto, clave);
      fragmentos.set(clave, { clave, texto, ocurrencias: [] });
    }
    if (!dueno.claves.includes(clave)) dueno.claves.push(clave);
    fragmentos.get(clave)!.ocurrencias.push({
      ownerId,
      ownerType,
      objectId,
      field,
      ...(arrayIndex === undefined ? {} : { arrayIndex }),
      text: texto,
    });
  };

  const visitar = (valor: unknown, ownerId: string, ownerType: string): void => {
    if (Array.isArray(valor)) {
      for (const item of valor) visitar(item, ownerId, ownerType);
      return;
    }
    if (!valor || typeof valor !== 'object') return;
    const obj = valor as Record<string, unknown>;
    if (typeof obj.id === 'string') {
      const objectId = obj.id;
      const dueno = asegurarDueno(ownerId, ownerType);
      if (!dueno.objectIds.includes(objectId)) dueno.objectIds.push(objectId);

      for (const field of ['name', 'text', 'examples', 'impulses', 'motives'] as const) {
        if (typeof obj[field] === 'string') registrar(obj[field], ownerId, ownerType, objectId, field);
      }
      for (const field of ['questions', 'connections'] as const) {
        const value = obj[field];
        if (typeof value === 'string') {
          registrar(value, ownerId, ownerType, objectId, field);
        } else if (Array.isArray(value)) {
          value.forEach((entry, index) => {
            if (typeof entry === 'string') registrar(entry, ownerId, ownerType, objectId, field, index);
          });
        }
      }
      for (const field of ['advantageOn', 'disadvantageOn'] as const) {
        if (Array.isArray(obj[field])) {
          (obj[field] as unknown[]).forEach((entry, index) => {
            if (typeof entry === 'string') registrar(entry, ownerId, ownerType, objectId, field, index);
          });
        }
      }
      if (Array.isArray(obj.changes)) {
        let advIndex = 0;
        let disIndex = 0;
        for (const change of obj.changes) {
          if (!change || typeof change !== 'object') continue;
          const ch = change as Record<string, unknown>;
          if (ch.key === 'advantageOn' && typeof ch.value === 'string') {
            registrar(ch.value, ownerId, ownerType, objectId, 'advantageOn', advIndex);
            advIndex += 1;
          } else if (ch.key === 'disadvantageOn' && typeof ch.value === 'string') {
            registrar(ch.value, ownerId, ownerType, objectId, 'disadvantageOn', disIndex);
            disIndex += 1;
          }
        }
      }
      if (Array.isArray(obj.experiences)) {
        obj.experiences.forEach((entry, index) => {
          if (entry && typeof entry === 'object' && typeof (entry as Record<string, unknown>).name === 'string') {
            registrar((entry as Record<string, unknown>).name, ownerId, ownerType, objectId, 'experiences', index);
          }
        });
      }
      if (obj.attack && typeof obj.attack === 'object' && typeof (obj.attack as Record<string, unknown>).name === 'string') {
        registrar((obj.attack as Record<string, unknown>).name, ownerId, ownerType, objectId, 'attack');
      }
    }
    for (const value of Object.values(obj)) {
      if (value && typeof value === 'object') visitar(value, ownerId, ownerType);
    }
  };

  for (const coleccion of COLECCIONES) {
    const lista = (base[coleccion] as unknown as Array<Record<string, unknown>> | undefined) ?? [];
    for (const def of lista) {
      if (!def || typeof def.id !== 'string') continue;
      asegurarDueno(def.id, coleccion);
      visitar(def, def.id, coleccion);
    }
  }

  // Deduplicar claves dentro de cada dueño sin perder el orden.
  for (const dueno of duenos) {
    const vistas = new Set<string>();
    dueno.claves = dueno.claves.filter((clave) => {
      if (vistas.has(clave)) return false;
      vistas.add(clave);
      return true;
    });
  }

  return { fragmentos, clavePorTexto, duenos, duenoPorId };
}

export function unidadesSeleccionadas(
  plan: PlanTraduccion,
  opciones: { solo?: string; rehacer?: string } = {},
): { unidades: UnidadTraduccion[]; clavesRehacer: Set<string> } {
  let duenos = plan.duenos;
  if (opciones.solo) {
    const filtro = opciones.solo;
    const coleccion = COLECCIONES.find((c) => c === filtro || c.slice(0, -1) === filtro);
    const porTipo = Boolean(coleccion);
    duenos = duenos.filter((dueno) => {
      if (porTipo && dueno.ownerType === coleccion) return true;
      if (!porTipo) {
        if (dueno.ownerId === filtro || dueno.objectIds.includes(filtro)) return true;
      }
      return false;
    });
  }

  const clavesRehacer = new Set<string>();
  if (opciones.rehacer) {
    for (const [clave, fragmento] of plan.fragmentos) {
      if (fragmento.ocurrencias.some((o) => o.ownerId === opciones.rehacer || o.objectId === opciones.rehacer)) {
        clavesRehacer.add(clave);
      }
    }
  }

  const asignadas = new Set<string>();
  const unidades: UnidadTraduccion[] = [];
  for (const dueno of duenos) {
    const claves: string[] = [];
    for (const clave of dueno.claves) {
      if (asignadas.has(clave)) continue;
      asignadas.add(clave);
      claves.push(clave);
    }
    if (claves.length > 0) {
      unidades.push({
        ownerId: dueno.ownerId,
        ownerType: dueno.ownerType,
        claves,
        objectIds: [...dueno.objectIds],
      });
    }
  }
  return { unidades, clavesRehacer };
}

export function agruparLotes(
  unidades: UnidadTraduccion[],
  textos: Record<string, string> | Map<string, string>,
  maxLetras = 5000,
): LoteTraduccion[] {
  const getTexto = (clave: string): string => {
    if (textos instanceof Map) return textos.get(clave) ?? '';
    return textos[clave] ?? '';
  };

  const lotes: LoteTraduccion[] = [];
  let actual: { claves: string[]; duenos: string[] } | null = null;
  let letrasActual = 0;

  const cerrar = (): void => {
    if (actual && actual.claves.length > 0) {
      lotes.push({ claves: actual.claves, duenos: actual.duenos, letras: letrasActual });
    }
    actual = null;
    letrasActual = 0;
  };

  for (const unidad of unidades) {
    if (unidad.claves.length === 0) continue;
    const totalUnidad = unidad.claves.reduce((sum, clave) => sum + getTexto(clave).length, 0);

    if (totalUnidad <= maxLetras) {
      if (actual && letrasActual + totalUnidad > maxLetras) cerrar();
      if (!actual) actual = { claves: [], duenos: [] };
      actual.claves.push(...unidad.claves);
      if (!actual.duenos.includes(unidad.ownerId)) actual.duenos.push(unidad.ownerId);
      letrasActual += totalUnidad;
      continue;
    }

    cerrar();
    let parcial: { claves: string[]; duenos: string[] } = { claves: [], duenos: [unidad.ownerId] };
    let letrasParcial = 0;
    for (const clave of unidad.claves) {
      const largo = getTexto(clave).length;
      if (parcial.claves.length > 0 && letrasParcial + largo > maxLetras) {
        lotes.push({ claves: parcial.claves, duenos: parcial.duenos, letras: letrasParcial });
        parcial = { claves: [], duenos: [unidad.ownerId] };
        letrasParcial = 0;
      }
      parcial.claves.push(clave);
      letrasParcial += largo;
    }
    if (parcial.claves.length > 0) {
      lotes.push({ claves: parcial.claves, duenos: parcial.duenos, letras: letrasParcial });
    }
  }
  cerrar();
  return lotes;
}

// ------------------------------------------------------------ glosario y nombres

function escaparRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function apareceTermino(texto: string, termino: string): boolean {
  const limpio = termino.trim();
  if (!limpio) return false;
  const cuerpo = limpio.split(/\s+/).map(escaparRegex).join('\\s+');
  const re = new RegExp(`(?<![\\p{L}\\p{N}_])${cuerpo}s?(?![\\p{L}\\p{N}_])`, 'iu');
  return re.test(texto);
}

export function filtrarGlosario(glosario: Glosario, textos: string[]): Glosario {
  const combinado = textos.join('\n');
  const filtrar = (mapa: Record<string, string>): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const [en, es] of Object.entries(mapa)) {
      if (apareceTermino(combinado, en)) out[en] = es;
    }
    return out;
  };
  return {
    terminos: filtrar(glosario.terminos),
    nombres: filtrar(glosario.nombres),
    dominios: filtrar(glosario.dominios),
  };
}

export interface NombresSugeridos {
  porNombre: Record<string, string>;
  porId: Record<string, string>;
}

function recorrerEntradas(
  entradas: Record<string, unknown>,
  baseNameById: Map<string, string>,
  out: NombresSugeridos,
): void {
  const visitar = (clave: string, valor: unknown): void => {
    if (!valor || typeof valor !== 'object') return;
    const obj = valor as Record<string, unknown>;
    if (typeof obj.name === 'string' && obj.name.trim()) {
      const spanish = obj.name;
      const baseName = baseNameById.get(clave);
      if (baseName) {
        out.porId[clave] = spanish;
        out.porNombre[baseName] = spanish;
      } else {
        out.porId[clave] = spanish;
        out.porNombre[clave] = spanish;
      }
    }
    for (const [k, v] of Object.entries(obj)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) visitar(k, v);
      else if (Array.isArray(v)) {
        v.forEach((x, i) => {
          if (x && typeof x === 'object') visitar(`${clave}:${k}:${i}`, x);
        });
      }
    }
  };
  for (const [clave, valor] of Object.entries(entradas)) visitar(clave, valor);
}

export function cargarNombresSugeridos(base: ContentPack, compendioDir: string): NombresSugeridos {
  const baseNameById = new Map<string, string>();
  const recorrerBase = (valor: unknown): void => {
    if (Array.isArray(valor)) {
      valor.forEach(recorrerBase);
      return;
    }
    if (!valor || typeof valor !== 'object') return;
    const obj = valor as Record<string, unknown>;
    if (typeof obj.id === 'string' && typeof obj.name === 'string') baseNameById.set(obj.id, obj.name);
    for (const x of Object.values(obj)) if (x && typeof x === 'object') recorrerBase(x);
  };
  recorrerBase(base);

  const out: NombresSugeridos = { porNombre: {}, porId: {} };
  if (!existsSync(compendioDir)) return out;
  for (const file of readdirSync(compendioDir).filter((f) => f.endsWith('.json')).sort()) {
    try {
      const data = JSON.parse(readFileSync(join(compendioDir, file), 'utf8')) as { entries?: Record<string, unknown> };
      if (data.entries && typeof data.entries === 'object') {
        recorrerEntradas(data.entries, baseNameById, out);
      }
    } catch {
      // Un compendio roto no debe impedir traducir; se ignora como fuente de nombres.
    }
  }
  return out;
}

export function filtrarNombresSugeridos(sugerencias: NombresSugeridos, textos: string[]): Record<string, string> {
  const combinado = textos.join('\n');
  const out: Record<string, string> = {};
  for (const [nombre, sugerido] of Object.entries(sugerencias.porNombre)) {
    if (apareceTermino(combinado, nombre)) out[nombre] = sugerido;
  }
  return out;
}

// ------------------------------------------------------------ revisión automática

function contarOcurrencia(texto: string, buscado: string): number {
  if (!buscado) return 0;
  return texto.split(buscado).length - 1;
}

function esMulticonjuntoIgual(a: Map<string, number>, b: Map<string, number>): boolean {
  if (a.size !== b.size) return false;
  for (const [clave, cantidad] of a) {
    if ((b.get(clave) ?? 0) !== cantidad) return false;
  }
  return true;
}

function extraerPalabrasNumero(
  texto: string,
  frases: Array<[RegExp, string]>,
  palabras: Array<[string, string]>,
): { resto: string; tokens: string[] } {
  const tokens: string[] = [];
  let resto = texto;
  for (const [regex, token] of frases) {
    resto = resto.replace(regex, () => {
      tokens.push(token);
      return ' ';
    });
  }
  const mapa = new Map(palabras);
  const ordenadas = [...palabras].sort((a, b) => b[0].length - a[0].length);
  const patron = ordenadas.map(([palabra]) => escaparRegex(palabra)).join('|');
  if (patron) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${patron})(?![\\p{L}\\p{N}_])`, 'giu');
    resto = resto.replace(re, (match) => {
      const token = mapa.get(match.toLocaleLowerCase('es-MX'));
      if (token) tokens.push(token);
      return ' ';
    });
  }
  return { resto, tokens };
}

const NOMBRES_NUMERO_EN: Array<[string, string]> = [
  ['twelve', '12'], ['eleven', '11'], ['seven', '7'], ['three', '3'], ['eight', '8'],
  ['four', '4'], ['five', '5'], ['nine', '9'], ['once', '1'], ['twice', '2'],
  ['double', '2'], ['both', '2'], ['half', '1/2'], ['third', '1/3'], ['six', '6'],
  ['ten', '10'], ['two', '2'], ['one', '1'],
];

const NOMBRES_NUMERO_ES: Array<[string, string]> = [
  ['tercera', '1/3'], ['tercero', '1/3'], ['tercio', '1/3'], ['tercer', '1/3'],
  ['ambas', '2'], ['ambos', '2'], ['doble', '2'], ['mitad', '1/2'], ['media', '1/2'],
  ['doce', '12'], ['once', '11'], ['siete', '7'], ['nueve', '9'], ['cuatro', '4'],
  ['cinco', '5'], ['ocho', '8'], ['diez', '10'], ['tres', '3'], ['seis', '6'],
  ['dos', '2'], ['uno', '1'], ['una', '1'], ['un', '1'],
];

function extraerDadosYNumeros(
  texto: string,
  idioma: 'en' | 'es',
): { dados: Map<string, number>; numeros: Map<string, number> } {
  const dados = new Map<string, number>();
  let resto = texto.replace(/(?<![A-Za-z0-9])(\d*)[dD](\d+)(?!\d)/g, (_m, cantidad: string, caras: string) => {
    const n = cantidad ? Number.parseInt(cantidad, 10) : 1;
    const token = `${n}d${Number.parseInt(caras, 10)}`;
    dados.set(token, (dados.get(token) ?? 0) + 1);
    return ' ';
  });
  const numeros = new Map<string, number>();
  const agregar = (token: string): void => {
    numeros.set(token, (numeros.get(token) ?? 0) + 1);
  };

  resto = resto.replace(/(?<![A-Za-z0-9])(\d+)\s*\/\s*(\d+)(?![A-Za-z0-9])/g, (_m, num: string, den: string) => {
    agregar(`${Number.parseInt(num, 10)}/${Number.parseInt(den, 10)}`);
    return ' ';
  });
  for (const match of resto.matchAll(/\d+/g)) {
    agregar(String(Number.parseInt(match[0], 10)));
  }

  if (idioma === 'en') {
    const resultado = extraerPalabrasNumero(
      resto,
      [[/\b(?:a|one)\s+third\b/giu, '1/3']],
      NOMBRES_NUMERO_EN,
    );
    for (const token of resultado.tokens) agregar(token);
  } else {
    const resultado = extraerPalabrasNumero(
      resto,
      [[/(?<![\p{L}\p{N}_])(?:un|una)\s+(?:tercio|tercera|tercero|tercer)(?![\p{L}\p{N}_])/giu, '1/3']],
      NOMBRES_NUMERO_ES,
    );
    for (const token of resultado.tokens) agregar(token);
  }
  return { dados, numeros };
}

function numerosCompatibles(
  ingles: string,
  numerosEn: Map<string, number>,
  numerosEs: Map<string, number>,
): boolean {
  const restanteEs = new Map(numerosEs);
  for (const [token, cantidad] of numerosEn) {
    const hay = restanteEs.get(token) ?? 0;
    if (hay < cantidad) return false;
    if (hay === cantidad) restanteEs.delete(token);
    else restanteEs.set(token, hay - cantidad);
  }

  // "a/an" en inglés puede volverse "un/una/1" en español sin ser un número explícito.
  let permitidosUno = (ingles.match(/\b(?:a|an)\b/giu) ?? []).length;
  const extraUno = restanteEs.get('1') ?? 0;
  if (extraUno > permitidosUno) return false;
  restanteEs.delete('1');
  for (const cantidad of restanteEs.values()) {
    if (cantidad > 0) return false;
  }
  permitidosUno = 0;
  return permitidosUno === 0;
}

function contarLineasLista(texto: string): number {
  return texto.split(/\r?\n/).filter((linea) => /^\s*-\s/.test(linea)).length;
}

export function revisarMotivosCache(
  ingles: string,
  espanol: string,
  motivos: string[],
  glosario: Glosario,
): string[] {
  if (motivos.length === 0) return motivos;
  const revision = revisarTraduccion(ingles, espanol, glosario);
  return revision.ok ? [] : revision.motivos;
}

const CJK_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const TRATO_RE = /\b(?:usted(?:es)?|vosotr[oa]s?|vos)\b/iu;
const VERBOS_AIZ_RE = /(?<![\p{L}])[\p{L}]+(?:áis|éis)(?![\p{L}])/iu;

export function revisarTraduccion(
  ingles: string,
  espanol: string,
  glosario: Glosario,
): Revision {
  const motivos: string[] = [];
  if (typeof espanol !== 'string' || espanol.trim() === '') {
    if (ingles.trim() !== '') motivos.push('traducción vacía');
    return { ok: motivos.length === 0, motivos };
  }

  const en = extraerDadosYNumeros(ingles, 'en');
  const es = extraerDadosYNumeros(espanol, 'es');
  if (!esMulticonjuntoIgual(en.dados, es.dados)) motivos.push('dados distintos');
  if (!numerosCompatibles(ingles, en.numeros, es.numeros)) motivos.push('números distintos');
  if (contarOcurrencia(ingles, '**') !== contarOcurrencia(espanol, '**')) motivos.push('negritas ** distintas');
  if (contarLineasLista(ingles) !== contarLineasLista(espanol)) motivos.push('líneas de lista distintas');
  if (CJK_RE.test(espanol)) motivos.push('caracteres chinos, japoneses o coreanos');
  if (TRATO_RE.test(espanol)) motivos.push('trato no permitido (usted/vosotros/vos)');
  if (VERBOS_AIZ_RE.test(espanol)) motivos.push('verbo en -áis/-éis');

  const terminos: string[] = [];
  for (const [enTerm, esTerm] of Object.entries(glosario.terminos ?? {})) {
    if (!enTerm.trim() || !esTerm.trim()) continue;
    if (enTerm.trim().toLowerCase() === esTerm.trim().toLowerCase()) continue;
    if (apareceTermino(espanol, enTerm)) terminos.push(enTerm);
  }
  if (terminos.length > 0) {
    motivos.push(`términos en inglés del glosario: ${[...new Set(terminos)].join(', ')}`);
  }

  if (ingles.length > 60) {
    const proporcion = espanol.length / ingles.length;
    if (proporcion < 0.6 || proporcion > 1.9) {
      motivos.push(`largo fuera de rango (${proporcion.toFixed(2)}x)`);
    }
  }

  return { ok: motivos.length === 0, motivos };
}

// ------------------------------------------------------------ configuración y API

export function leerConfigLlm(
  env: Record<string, string | undefined> = process.env,
  leerArchivo: (ruta: string) => string = (ruta) => readFileSync(ruta, 'utf8'),
): LlmConfig {
  const baseUrl = (env.LLM_BASE_URL ?? '').trim() || 'https://ollama.com/v1';
  const model = (env.LLM_MODEL ?? '').trim() || 'deepseek-v4.1-flash:1214';
  const effort = (env.LLM_EFFORT ?? '').trim();

  let apiKey = (env.LLM_API_KEY ?? '').trim();
  let fileKey = '';
  const envFile = (env.LLM_ENV_FILE ?? '').trim();
  if (envFile) {
    try {
      const contenido = leerArchivo(envFile);
      for (const linea of contenido.split(/\r?\n/)) {
        const limpia = linea.trim();
        if (!limpia || limpia.startsWith('#')) continue;
        const sinExport = limpia.startsWith('export ') ? limpia.slice(7).trim() : limpia;
        const eq = sinExport.indexOf('=');
        if (eq <= 0) continue;
        const clave = sinExport.slice(0, eq).trim();
        if (clave !== 'OPENAI_COMPAT_API_KEY') continue;
        let valor = sinExport.slice(eq + 1).trim();
        if ((valor.startsWith('"') && valor.endsWith('"')) || (valor.startsWith("'") && valor.endsWith("'"))) {
          valor = valor.slice(1, -1);
        }
        fileKey = valor.trim();
      }
    } catch {
      fileKey = '';
    }
  }
  if (!apiKey) apiKey = fileKey;
  if (!apiKey && !envFile) apiKey = (env.OPENAI_COMPAT_API_KEY ?? '').trim();
  if (!apiKey) {
    throw new Error('Falta la clave del modelo (LLM_API_KEY o OPENAI_COMPAT_API_KEY en LLM_ENV_FILE)');
  }
  return { baseUrl, model, apiKey, effort };
}

function esperar(ms: number): Promise<void> {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

function construirSistema(
  prompt: string,
  glosarioFiltrado: Glosario,
  nombres: Record<string, string>,
  motivo?: string,
): string {
  const bloques = [prompt.trim()];
  bloques.push(`Glosario obligatorio para este lote:\n${JSON.stringify(glosarioFiltrado, null, 2)}`);
  bloques.push(`Nombres sugeridos (opcionales, puedes mejorarlos):\n${JSON.stringify(nombres, null, 2)}`);
  if (motivo) bloques.push(`Corrección necesaria: ${motivo}`);
  return bloques.join('\n\n');
}

interface RespuestaChat {
  choices?: Array<{ message?: { content?: unknown } }>;
}

function extraerContenidoJson(data: unknown): Record<string, unknown> {
  if (!data || typeof data !== 'object') throw new Error('El modelo respondió un JSON inválido');
  const chat = data as RespuestaChat;
  const content = chat.choices?.[0]?.message?.content;
  if (typeof content !== 'string') throw new Error('El modelo no devolvió contenido de texto');
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error('El modelo respondió un JSON inválido');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('El modelo no devolvió un objeto JSON');
  }
  return parsed as Record<string, unknown>;
}

export async function traducirLote(opciones: OpcionesTraduccionLote): Promise<Record<string, unknown>> {
  const { textos, config, prompt, glosario, nombresSugeridos = {}, motivo, deps = {} } = opciones;
  const fetchImpl = deps.fetch ?? globalThis.fetch;
  if (!fetchImpl) throw new Error('No hay fetch disponible para llamar al modelo');
  const dormir = deps.sleep ?? esperar;
  const azar = deps.random ?? Math.random;
  const maxIntentos = Math.max(1, deps.maxIntentos ?? 6);

  const listaTextos = Object.values(textos);
  const glosarioFiltrado = filtrarGlosario(glosario, listaTextos);
  const nombresFiltrados = filtrarNombresSugeridos({ porNombre: nombresSugeridos, porId: {} }, listaTextos);
  const system = construirSistema(prompt, glosarioFiltrado, nombresFiltrados, motivo);
  const user = JSON.stringify(textos, null, 2);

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

  let ultimoEstado = 0;
  for (let intento = 1; intento <= maxIntentos; intento += 1) {
    let respuesta: Response;
    try {
      respuesta = await fetchImpl(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(body),
      });
    } catch {
      throw new Error('No se pudo contactar al servicio del modelo');
    }

    if (respuesta.status === 429 || respuesta.status >= 500) {
      ultimoEstado = respuesta.status;
      if (intento >= maxIntentos) break;
      if (respuesta.status === 429) {
        const esperas429 = [2000, 4000, 8000, 16000, 30000];
        const espera = esperas429[Math.min(intento - 1, esperas429.length - 1)] ?? 30000;
        await dormir(espera);
      } else {
        const base = 400 * 2 ** (intento - 1);
        const espera = base + Math.floor(azar() * 300);
        await dormir(espera);
      }
      continue;
    }
    const estado = typeof respuesta.status === 'number' ? respuesta.status : 0;
    const ok = typeof respuesta.ok === 'boolean' ? respuesta.ok : estado >= 200 && estado < 300;
    if (!ok) {
      throw new Error(`El modelo respondió con estado ${estado}`);
    }

    let data: unknown;
    if (typeof respuesta.text === 'function') {
      let texto: string;
      try {
        texto = await respuesta.text();
      } catch {
        throw new Error('El modelo respondió un JSON inválido');
      }
      try {
        data = JSON.parse(texto);
      } catch {
        throw new Error('El modelo respondió un JSON inválido');
      }
    } else if (typeof respuesta.json === 'function') {
      try {
        data = await respuesta.json();
      } catch {
        throw new Error('El modelo respondió un JSON inválido');
      }
    } else {
      throw new Error('El modelo respondió un JSON inválido');
    }
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data);
      } catch {
        throw new Error('El modelo respondió un JSON inválido');
      }
    }
    return extraerContenidoJson(data);
  }
  throw new ErrorServicioModelo(`El modelo no respondió tras ${maxIntentos} intentos (estado ${ultimoEstado})`, ultimoEstado);
}

// ------------------------------------------------------------ caché, informe y CLI

interface EntradaCache {
  en: string;
  es: string;
  motivos: string[];
}

function rutaCache(dir: string, texto: string, version: string): string {
  return join(dir, nombreCache(texto, version));
}

function leerCache(ruta: string): EntradaCache | null {
  if (!existsSync(ruta)) return null;
  try {
    const data = JSON.parse(readFileSync(ruta, 'utf8')) as Partial<EntradaCache>;
    if (typeof data.es !== 'string') return null;
    return {
      en: typeof data.en === 'string' ? data.en : '',
      es: data.es,
      motivos: Array.isArray(data.motivos) ? data.motivos.filter((m): m is string => typeof m === 'string') : [],
    };
  } catch {
    return null;
  }
}

function guardarCache(ruta: string, entrada: EntradaCache): void {
  mkdirSync(dirname(ruta), { recursive: true });
  writeFileSync(ruta, `${JSON.stringify(entrada, null, 2)}\n`, 'utf8');
}

export interface CambioNombre {
  ingles: string;
  viejo: string;
  nuevo: string;
}

export function nombresPermitidos(base: ContentPack): string[] {
  const nombres = new Set<string>();
  const agregarDef = (valor: unknown): void => {
    if (valor && typeof valor === 'object' && typeof (valor as { name?: unknown }).name === 'string') {
      nombres.add((valor as { name: string }).name);
    }
  };
  const agregarFeature = (valor: unknown): void => agregarDef(valor);
  for (const card of base.cards) {
    agregarDef(card);
    agregarFeature(card.feature);
  }
  for (const cls of base.classes) {
    agregarFeature(cls.hope);
    cls.features.forEach(agregarFeature);
  }
  for (const sub of base.subclasses) {
    agregarDef(sub);
    [...sub.foundation, ...sub.specialization, ...sub.mastery].forEach(agregarFeature);
  }
  for (const anc of base.ancestries) {
    agregarFeature(anc.first);
    agregarFeature(anc.second);
  }
  for (const com of base.communities) agregarFeature(com.feature);
  for (const weapon of base.weapons) {
    agregarDef(weapon);
    weapon.features.forEach(agregarFeature);
  }
  for (const armor of base.armors) {
    agregarDef(armor);
    armor.features.forEach(agregarFeature);
  }
  for (const item of base.items) agregarDef(item);
  for (const beast of base.beastforms) beast.features.forEach(agregarFeature);
  for (const tr of base.transformations) tr.features.forEach(agregarFeature);
  for (const adv of base.adversaries) {
    agregarDef(adv);
    adv.features.forEach(agregarFeature);
  }
  for (const env of base.environments) {
    agregarDef(env);
    env.features.forEach(agregarFeature);
  }
  return [...nombres].sort(compararTexto);
}

export function calcularCambiosNombres(
  nombres: string[],
  plan: PlanTraduccion,
  esCache: Map<string, string>,
  esFinal: Map<string, string>,
  glosario: Glosario,
): CambioNombre[] {
  const correcciones = glosario.correcciones ?? {};
  const cambios: CambioNombre[] = [];
  for (const ingles of nombres) {
    const clave = plan.clavePorTexto.get(ingles);
    if (!clave) continue;
    const viejo = esCache.get(clave);
    if (typeof viejo !== 'string' || viejo.length === 0) continue;
    const tieneCorreccion = Object.prototype.hasOwnProperty.call(correcciones, ingles);
    const rawFinal = tieneCorreccion ? correcciones[ingles]! : (esFinal.get(clave) ?? viejo);
    const nuevo = tieneCorreccion ? rawFinal : normalizarNombre(ingles, rawFinal, glosario);
    if (nuevo !== viejo) cambios.push({ ingles, viejo, nuevo });
  }
  return cambios;
}

function mencionaInglesExacta(texto: string, nombre: string): boolean {
  const limpio = nombre.trim();
  if (!limpio) return false;
  const patron = limpio.split(/\s+/).map(escaparRegex).join('\\s+');
  const re = new RegExp(`(?<![\\p{L}\\p{N}_])${patron}(?![\\p{L}\\p{N}_])`, 'u');
  return re.test(texto);
}

function esInicioDeFrase(texto: string, offset: number): boolean {
  const antes = texto.slice(0, offset);
  const ultimo = Math.max(
    antes.lastIndexOf('.'),
    antes.lastIndexOf('!'),
    antes.lastIndexOf('?'),
    antes.lastIndexOf('\n'),
  );
  const segmento = antes.slice(ultimo + 1);
  return !/[\p{L}\p{N}]/u.test(segmento);
}

export function aplicarCambiosNombre(ingles: string, espanol: string, cambios: CambioNombre[]): string {
  if (!ingles || !espanol || cambios.length === 0) return espanol;
  const candidatos = cambios.filter((cambio) =>
    cambio.ingles && cambio.viejo && cambio.viejo !== cambio.nuevo && mencionaInglesExacta(ingles, cambio.ingles),
  );
  if (candidatos.length === 0) return espanol;
  const ordenados = [...candidatos].sort((a, b) =>
    b.viejo.length - a.viejo.length ||
    b.ingles.length - a.ingles.length ||
    compararTexto(a.viejo, b.viejo),
  );
  const mapa = new Map<string, CambioNombre>();
  const patrones: string[] = [];
  for (const cambio of ordenados) {
    const clave = cambio.viejo.trim().toLocaleLowerCase('es-MX').replace(/\s+/g, ' ');
    if (!clave || mapa.has(clave)) continue;
    mapa.set(clave, cambio);
    patrones.push(cambio.viejo.trim().split(/\s+/).map(escaparRegex).join('\\s+'));
  }
  if (patrones.length === 0) return espanol;
  const re = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${patrones.join('|')})(?![\\p{L}\\p{N}_])`, 'giu');
  return espanol.replace(re, (match: string, offset: number, completo: string) => {
    const clave = match.toLocaleLowerCase('es-MX').replace(/\s+/g, ' ').trim();
    const cambio = mapa.get(clave);
    if (!cambio) return match;
    const unaPalabra = !/\s/.test(cambio.viejo.trim());
    if (unaPalabra) {
      if (!/^\p{Lu}/u.test(match)) return match;
      if (esInicioDeFrase(completo, offset)) return match;
    }
    return cambio.nuevo;
  });
}

export function construirEs(
  plan: PlanTraduccion,
  traducciones: Map<string, string>,
  glosario?: Glosario,
  cambiosNombre: CambioNombre[] = [],
): { es: Record<string, Record<string, unknown>>; textosCambiados: number } {
  const entradas = new Map<string, Record<string, unknown>>();
  const correcciones = glosario?.correcciones ?? {};
  let textosCambiados = 0;
  for (const [clave, fragmento] of plan.fragmentos) {
    const correccion = Object.prototype.hasOwnProperty.call(correcciones, fragmento.texto)
      ? correcciones[fragmento.texto]
      : undefined;
    const base = typeof correccion === 'string' ? correccion : traducciones.get(clave);
    if (base === undefined) continue;
    let cambioEnFragmento = false;
    for (const oc of fragmento.ocurrencias) {
      let entry = entradas.get(oc.objectId);
      if (!entry) {
        entry = {};
        entradas.set(oc.objectId, entry);
      }
      const esNombre = oc.field === 'name' || oc.field === 'attack' || oc.field === 'experiences';
      let valor: string;
      if (esNombre) {
        valor = glosario && typeof correccion !== 'string'
          ? normalizarNombre(fragmento.texto, base, glosario)
          : base;
      } else {
        valor = aplicarCambiosNombre(fragmento.texto, base, cambiosNombre);
        if (valor !== base) cambioEnFragmento = true;
      }
      if (oc.arrayIndex === undefined) {
        entry[oc.field] = valor;
      } else {
        let arr = entry[oc.field];
        if (!Array.isArray(arr)) {
          arr = [];
          entry[oc.field] = arr;
        }
        (arr as unknown[])[oc.arrayIndex] = valor;
      }
    }
    if (cambioEnFragmento) textosCambiados += 1;
  }
  const out: Record<string, Record<string, unknown>> = {};
  for (const id of [...entradas.keys()].sort(compararTexto)) {
    const entry = entradas.get(id)!;
    const ordenada: Record<string, unknown> = {};
    for (const field of Object.keys(entry).sort(compararTexto)) ordenada[field] = entry[field];
    out[id] = ordenada;
  }
  return { es: out, textosCambiados };
}

function normalizarFamilia(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
    .map((palabra) => {
      let stem = palabra;
      if (stem.length > 4 && stem.endsWith('s')) stem = stem.slice(0, -1);
      if (stem.length > 3 && /[aeiou]$/.test(stem)) stem = stem.slice(0, -1);
      return stem;
    })
    .join(' ');
}

function valorNombreTraducido(
  plan: PlanTraduccion,
  traducciones: Map<string, string>,
  glosario: Glosario,
  textoIngles: string,
): string | null {
  const correcciones = glosario.correcciones ?? {};
  if (Object.prototype.hasOwnProperty.call(correcciones, textoIngles)) {
    return correcciones[textoIngles] ?? null;
  }
  const clave = plan.clavePorTexto.get(textoIngles);
  if (!clave) return null;
  const raw = traducciones.get(clave);
  if (raw === undefined) return null;
  return normalizarNombre(textoIngles, raw, glosario);
}

export interface FamiliaIrregular {
  ingles: string;
  espanol: string;
  baseIngles: string;
  baseEspanol: string;
}

export function familiasIrregulares(
  plan: PlanTraduccion,
  traducciones: Map<string, string>,
  glosario: Glosario,
): FamiliaIrregular[] {
  const familias = new Map<string, FamiliaIrregular>();
  for (const fragmento of plan.fragmentos.values()) {
    if (!fragmento.ocurrencias.some((oc) => oc.field === 'name')) continue;
    const match = fragmento.texto.match(/^(Improved|Advanced|Legendary)\s+(.+)$/);
    if (!match) continue;
    const baseIngles = match[2]!;
    const espanol = valorNombreTraducido(plan, traducciones, glosario, fragmento.texto);
    const baseEspanol = valorNombreTraducido(plan, traducciones, glosario, baseIngles);
    if (!espanol || !baseEspanol) continue;
    const normalizado = normalizarFamilia(espanol);
    const baseNormalizada = normalizarFamilia(baseEspanol);
    if (!baseNormalizada || normalizado.includes(baseNormalizada)) continue;
    familias.set(fragmento.texto, {
      ingles: fragmento.texto,
      espanol,
      baseIngles,
      baseEspanol,
    });
  }
  return [...familias.values()].sort((a, b) => compararTexto(a.ingles, b.ingles));
}

function escaparCelda(texto: string): string {
  return texto.replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
}

function idParaInforme(plan: PlanTraduccion, clave: string): string {
  const frag = plan.fragmentos.get(clave);
  return frag?.ocurrencias[0]?.objectId ?? '';
}

function parsearArgs(argv: string[]): {
  paralelo: number;
  solo?: string;
  limite?: number;
  rehacer?: string;
  armar: boolean;
} {
  let paralelo = 6;
  let solo: string | undefined;
  let limite: number | undefined;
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
    if (arg === '--paralelo') paralelo = Number(siguiente());
    else if (arg.startsWith('--paralelo=')) paralelo = Number(arg.slice('--paralelo='.length));
    else if (arg === '--solo') solo = siguiente();
    else if (arg.startsWith('--solo=')) solo = arg.slice('--solo='.length);
    else if (arg === '--limite') limite = Number(siguiente());
    else if (arg.startsWith('--limite=')) limite = Number(arg.slice('--limite='.length));
    else if (arg === '--rehacer') rehacer = siguiente();
    else if (arg.startsWith('--rehacer=')) rehacer = arg.slice('--rehacer='.length);
    else if (arg === '--armar') armar = true;
  }
  if (!Number.isFinite(paralelo) || paralelo < 1) paralelo = 1;
  if (limite !== undefined && (!Number.isFinite(limite) || limite < 0)) limite = 0;
  return { paralelo: Math.trunc(paralelo), solo, limite: limite === undefined ? undefined : Math.trunc(limite), rehacer, armar };
}

async function ejecutarCli(): Promise<void> {
  const rootDir = fileURLToPath(new URL('..', import.meta.url));
  const args = parsearArgs(process.argv.slice(2));
  const base = JSON.parse(readFileSync(join(rootDir, 'content', 'base.json'), 'utf8')) as ContentPack;
  const glosario = cargarGlosario(rootDir);
  const version = versionGlosario(glosario);
  const prompt = readFileSync(join(rootDir, 'src', 'gm', 'prompts', 'traduccion.md'), 'utf8');
  const nombres = cargarNombresSugeridos(base, join(rootDir, 'fuentes', 'es', 'compendium'));
  const plan = extraerPlan(base);
  const { unidades, clavesRehacer } = unidadesSeleccionadas(plan, { solo: args.solo, rehacer: args.rehacer });
  const textos: Record<string, string> = {};
  for (const [clave, frag] of plan.fragmentos) textos[clave] = frag.texto;

  const cacheDir = join(rootDir, 'datos', 'traduccion');
  mkdirSync(cacheDir, { recursive: true });
  const correcciones = glosario.correcciones ?? {};
  const tieneCorreccion = (texto: string): boolean => Object.prototype.hasOwnProperty.call(correcciones, texto);

  const cacheMemo = new Map<string, EntradaCache | null>();
  const esCache = new Map<string, string>();
  const obtenerCache = (clave: string, frag: FragmentoUnico, escribir = !args.armar): EntradaCache | null => {
    if (cacheMemo.has(clave)) return cacheMemo.get(clave)!;
    const ruta = rutaCache(cacheDir, frag.texto, version);
    let cache = leerCache(ruta);
    if (cache && cache.motivos.length > 0) {
      const motivos = revisarMotivosCache(frag.texto, cache.es, cache.motivos, glosario);
      if (motivos.join('\n') !== cache.motivos.join('\n')) {
        cache = { ...cache, motivos };
        if (escribir) guardarCache(ruta, cache);
      }
    }
    cacheMemo.set(clave, cache);
    return cache;
  };

  // Revisar al arrancar las claves rechazadas que ya estaban en la caché.
  for (const [clave, frag] of plan.fragmentos) {
    const cache = obtenerCache(clave, frag, !args.armar);
    if (cache) esCache.set(clave, cache.es);
  }

  const traducciones = new Map<string, string>();
  const dudosos = new Map<string, { id: string; en: string; es: string; motivo: string }>();
  let enCache = 0;
  let aplicadasPorCorreccion = 0;
  const pendientes = new Set<string>();

  for (const unidad of unidades) {
    for (const clave of unidad.claves) {
      const frag = plan.fragmentos.get(clave)!;
      if (tieneCorreccion(frag.texto)) {
        traducciones.set(clave, correcciones[frag.texto]!);
        aplicadasPorCorreccion += 1;
        continue;
      }
      if (clavesRehacer.has(clave)) {
        pendientes.add(clave);
        continue;
      }
      const cache = obtenerCache(clave, frag);
      if (cache) {
        enCache += 1;
        traducciones.set(clave, cache.es);
        if (cache.motivos.length > 0) {
          dudosos.set(clave, {
            id: idParaInforme(plan, clave),
            en: frag.texto,
            es: cache.es,
            motivo: cache.motivos.join('; '),
          });
        }
      } else {
        pendientes.add(clave);
      }
    }
  }

  for (const [clave, frag] of plan.fragmentos) {
    if (traducciones.has(clave)) continue;
    if (tieneCorreccion(frag.texto)) {
      traducciones.set(clave, correcciones[frag.texto]!);
      continue;
    }
    const cache = obtenerCache(clave, frag);
    if (cache) traducciones.set(clave, cache.es);
  }

  const textosUnidades = unidades.map((u) => ({ ...u, claves: u.claves.filter((k) => pendientes.has(k)) }));
  let lotes = agruparLotes(textosUnidades, textos, 5000);
  if (args.limite !== undefined) lotes = lotes.slice(0, args.limite);
  const clavesEnLotes = new Set(lotes.flatMap((l) => l.claves));

  const config = args.armar ? null : lotes.length > 0 ? leerConfigLlm(process.env) : null;
  let nuevos = 0;
  let lotesEnviados = 0;
  let reintentos = 0;

  const procesarLote = async (lote: LoteTraduccion): Promise<void> => {
    const textosLote: Record<string, string> = {};
    for (const clave of lote.claves) textosLote[clave] = textos[clave]!;
    let respuesta: Record<string, unknown>;
    try {
      respuesta = await traducirLote({
        textos: textosLote,
        config: config!,
        prompt,
        glosario,
        nombresSugeridos: nombres.porNombre,
      });
    } catch (error) {
      if (error instanceof ErrorServicioModelo) {
        throw new ErrorServicioModelo(
          `${error.message} (lote de ${lote.claves.length} fragmentos)`,
          error.status,
        );
      }
      const mensaje = error instanceof Error ? error.message : String(error);
      throw new Error(`${mensaje} (lote de ${lote.claves.length} fragmentos)`);
    }
    lotesEnviados += 1;

    const guardarResultado = (clave: string, espanol: string, motivos: string[]): void => {
      const frag = plan.fragmentos.get(clave)!;
      const ruta = rutaCache(cacheDir, frag.texto, version);
      guardarCache(ruta, { en: frag.texto, es: espanol, motivos });
      traducciones.set(clave, espanol);
      nuevos += 1;
      if (motivos.length > 0) {
        dudosos.set(clave, {
          id: idParaInforme(plan, clave),
          en: frag.texto,
          es: espanol,
          motivo: motivos.join('; '),
        });
      }
    };

    const corregirIndividual = async (
      clave: string,
      motivo: string,
    ): Promise<{ es: string; motivos: string[] }> => {
      reintentos += 1;
      try {
        const respuestaIndividual = await traducirLote({
          textos: { [clave]: textos[clave]! },
          config: config!,
          prompt,
          glosario,
          nombresSugeridos: nombres.porNombre,
          motivo,
        });
        const valor = respuestaIndividual[clave];
        if (typeof valor !== 'string') {
          return { es: textos[clave]!, motivos: [`claves: no se recibió la clave (${motivo})`] };
        }
        const revision = revisarTraduccion(textos[clave]!, valor, glosario);
        return { es: valor, motivos: revision.ok ? [] : revision.motivos };
      } catch (error) {
        if (error instanceof ErrorServicioModelo) throw error;
        const mensaje = error instanceof Error ? error.message : String(error);
        return { es: textos[clave]!, motivos: [`error al corregir: ${mensaje}`] };
      }
    };

    for (const clave of lote.claves) {
      const original = textos[clave]!;
      const valor = respuesta[clave];
      if (typeof valor !== 'string') {
        const corregido = await corregirIndividual(clave, 'faltó esta clave en la respuesta JSON');
        guardarResultado(clave, corregido.es, corregido.motivos.length > 0 ? corregido.motivos : ['claves: faltó la clave']);
        continue;
      }
      const revision = revisarTraduccion(original, valor, glosario);
      if (revision.ok) {
        guardarResultado(clave, valor, []);
      } else {
        const motivo = revision.motivos.join('; ');
        const corregido = await corregirIndividual(clave, motivo);
        guardarResultado(clave, corregido.es, corregido.motivos.length > 0 ? corregido.motivos : []);
      }
    }
  };

  const cola = lotes.map((lote) => ({ lote, reencolados: 0 }));
  const lotesFallidos: LoteTraduccion[] = [];
  let errorFatal: unknown = null;
  let activos = 0;
  const ESPERA_RECOLOCAR = 15000;
  const MAX_RECOLOCAR = 5;
  const trabajador = async (): Promise<void> => {
    while (errorFatal === null) {
      const item = cola.shift();
      if (!item) {
        if (activos === 0) return;
        await esperar(20);
        continue;
      }
      activos += 1;
      try {
        await procesarLote(item.lote);
      } catch (error) {
        if (error instanceof ErrorServicioModelo) {
          if (item.reencolados < MAX_RECOLOCAR) {
            item.reencolados += 1;
            await esperar(ESPERA_RECOLOCAR);
            if (errorFatal === null) cola.push(item);
          } else {
            lotesFallidos.push(item.lote);
          }
        } else {
          errorFatal = error;
        }
      } finally {
        activos -= 1;
      }
    }
  };
  if (!args.armar && lotes.length > 0) {
    const cantidad = Math.min(args.paralelo, lotes.length);
    await Promise.all(Array.from({ length: cantidad }, () => trabajador()));
  }
  if (errorFatal) throw errorFatal;

  if (args.armar) {
    const faltan = [...plan.fragmentos.entries()].filter(([clave, frag]) =>
      !traducciones.has(clave) && !tieneCorreccion(frag.texto),
    ).length;
    if (faltan > 0) console.log(`Faltan ${faltan} fragmentos por traducir; quedan en inglés.`);
    else console.log('No falta nada por traducir.');
  }

  const cambiosNombre = calcularCambiosNombres(
    nombresPermitidos(base),
    plan,
    esCache,
    traducciones,
    glosario,
  );
  const { es, textosCambiados } = construirEs(plan, traducciones, glosario, cambiosNombre);
  writeFileSync(join(rootDir, 'content', 'es.json'), `${JSON.stringify(es, null, 2)}\n`, 'utf8');

  const dudososOrdenados = [...dudosos.values()].sort((a, b) => compararTexto(a.id, b.id) || compararTexto(a.en, b.en));
  const familias = familiasIrregulares(plan, traducciones, glosario);
  const lineasInforme = [
    '# Informe de traducción',
    '',
    `- Fragmentos en caché: ${enCache}`,
    `- Fragmentos nuevos: ${nuevos}`,
    `- Correcciones del glosario: ${aplicadasPorCorreccion}`,
    `- Lotes enviados: ${lotesEnviados}`,
    `- Lotes fallidos: ${lotesFallidos.length}`,
    `- Correcciones individuales: ${reintentos}`,
    `- Fragmentos en lotes pendientes: ${clavesEnLotes.size}`,
    `- Textos cambiados por nombres: ${textosCambiados}`,
    `- Dudosos: ${dudososOrdenados.length}`,
    '',
    '## Dudosos',
    '',
  ];
  if (dudososOrdenados.length === 0) {
    lineasInforme.push('Sin dudosos.');
  } else {
    lineasInforme.push('| id | inglés | español | motivo |');
    lineasInforme.push('|---|---|---|---|');
    for (const d of dudososOrdenados) {
      lineasInforme.push(
        `| ${escaparCelda(d.id)} | ${escaparCelda(d.en)} | ${escaparCelda(d.es)} | ${escaparCelda(d.motivo)} |`,
      );
    }
  }
  lineasInforme.push('', '## Familias', '');
  if (familias.length === 0) {
    lineasInforme.push('Sin familias irregulares.');
  } else {
    lineasInforme.push('| inglés | español | base | español base |');
    lineasInforme.push('|---|---|---|---|');
    for (const f of familias) {
      lineasInforme.push(
        `| ${escaparCelda(f.ingles)} | ${escaparCelda(f.espanol)} | ${escaparCelda(f.baseIngles)} | ${escaparCelda(f.baseEspanol)} |`,
      );
    }
  }
  writeFileSync(join(cacheDir, 'informe.md'), `${lineasInforme.join('\n')}\n`, 'utf8');

  if (lotesFallidos.length > 0) {
    console.error(`Quedaron ${lotesFallidos.length} lotes sin traducir por fallos del servicio.`);
    process.exitCode = 1;
  }
  console.log(`Traducción: ${enCache} en caché, ${nuevos} nuevos, ${lotesEnviados} lotes, ${lotesFallidos.length} fallidos, ${textosCambiados} textos ajustados, ${dudososOrdenados.length} dudosos.`);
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
