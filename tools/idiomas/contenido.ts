// Traduce content/base.json a los idiomas de contenido (fr, de, zh, tr, ru).

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
  type LlmConfig,
  type PlanTraduccion,
  type UnidadTraduccion,
} from '../traducir.ts';
import {
  IDIOMAS_CONTENIDO,
  NOMBRE_IDIOMA_EN,
  ErrorJsonRoto,
  agruparEnBloques,
  cargarGlosarioContenido,
  compararTexto,
  escaparCelda,
  escaparRegex,
  esperar,
  ejecutarPool as ejecutarPoolComun,
  leerCacheResultado,
  pedirJson,
  revisa,
  sha256,
  type DependenciasLlm,
  type IdiomaContenido,
  type ResultadoCache,
} from './comun.ts';

export {
  IDIOMAS_CONTENIDO,
  cargarGlosarioContenido,
  revisa,
} from './comun.ts';
export type {
  GlosarioContenido,
  GlosarioRevision,
  IdiomaContenido,
} from './comun.ts';

export type DependenciasContenido = DependenciasLlm;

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
  deps?: DependenciasLlm;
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

function esIdiomaContenido(valor: string): valor is IdiomaContenido {
  return (IDIOMAS_CONTENIDO as readonly string[]).includes(valor);
}

function rutaCache(rootDir: string, idioma: IdiomaContenido, texto: string): string {
  return join(rootDir, 'datos', 'idiomas', idioma, `${sha256(texto)}.json`);
}

function leerCache(ruta: string, idioma: IdiomaContenido): ResultadoCache | null {
  return leerCacheResultado(ruta, idioma);
}

function guardarCache(ruta: string, entrada: EntradaCache): void {
  mkdirSync(dirname(ruta), { recursive: true });
  writeFileSync(ruta, `${JSON.stringify(entrada, null, 2)}\n`, 'utf8');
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

function nombreCompletoAparece(texto: string, nombre: string): boolean {
  const limpio = nombre.trim();
  if (!limpio) return false;
  if (!/^\p{Lu}/u.test(limpio)) return false;
  const cuerpo = limpio.split(/\s+/).map(escaparRegex).join('\\s+');
  const re = new RegExp(`(?<![\\p{L}\\p{N}_])${cuerpo}(?![\\p{L}\\p{N}_])`, 'u');
  return re.test(texto);
}

function idDeFragmento(plan: PlanTraduccion, clave: string): string {
  return plan.fragmentos.get(clave)?.ocurrencias[0]?.objectId ?? '';
}

// ------------------------------------------------------------ ejecución

/** Un nombre corregido cambia también en los textos que lo mencionan (si el inglés lo menciona). */
function renombrarMenciones(
  plan: ReturnType<typeof extraerPlan>,
  resultados: ReadonlyMap<string, ResultadoCache>,
  correcciones: Record<string, string>,
  traducciones: Map<string, string>,
): void {
  const cambios: Array<{ en: string; viejo: RegExp; nuevo: string }> = [];
  for (const [clave, frag] of plan.fragmentos) {
    const nuevo = Object.hasOwn(correcciones, frag.texto) ? correcciones[frag.texto] : undefined;
    const viejo = resultados.get(clave)?.xx;
    if (!nuevo || !viejo || viejo === nuevo) continue;
    const suelto = `(?<![\\p{L}\\p{N}])${escaparRegex(viejo)}(?![\\p{L}\\p{N}])`;
    cambios.push({ en: frag.texto, viejo: new RegExp(/\p{Script=Han}/u.test(viejo) ? escaparRegex(viejo) : suelto, 'gu'), nuevo });
  }
  cambios.sort((a, b) => b.en.length - a.en.length);
  for (const [clave, frag] of plan.fragmentos) {
    if (Object.hasOwn(correcciones, frag.texto)) continue;
    let texto = traducciones.get(clave);
    if (texto === undefined) continue;
    for (const { en, viejo, nuevo } of cambios) {
      if (frag.texto.includes(en)) texto = texto.replace(viejo, () => nuevo);
    }
    traducciones.set(clave, texto);
  }
}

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
  const resultados = new Map<string, ResultadoCache>();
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


  if (!armar) {
    await ejecutarPoolComun(nombresAProcesar, paralelo, async (claves) => {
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
      await ejecutarPoolComun(conflictos, paralelo, async (grupo) => {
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
    await ejecutarPoolComun(textosAProcesar, paralelo, async (lote) => {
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
  renombrarMenciones(plan, resultados, correcciones, traducciones);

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
