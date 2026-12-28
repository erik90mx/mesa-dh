// Ensayo automático del DJ: monta la app en el mismo proceso y juega unas jugadas.
// Uso: node tools/ensayo.ts [--marco witherwild] [--personajes 1|2] [--jugadas 8]
//   [--clase Guardián,Mago] [--idea "…"] [--esfuerzo low] [--semilla 7] [--combate]
//   [--minutos 6] [--guion] [--idioma es|en|fr|de|zh|tr|ru]

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultDraft } from '../src/engine/build.ts';
import type { Rng } from '../src/engine/formula.ts';
import { LlmError, compatLlm, scriptedLlm } from '../src/gm/llm.ts';
import { IDIOMAS, NOMBRE_IDIOMA, type Idioma } from '../src/idiomas/idioma.ts';
import { destino } from '../src/gm/destino.ts';
import type {
  ChatMessage,
  ChatOptions,
  ChatResult,
  Llm,
  ScriptedStep,
  ToolCall,
} from '../src/gm/llm.ts';
import type { TurnDoc } from '../src/gm/turn.ts';
import { createApp } from '../src/server/app.ts';
import type { SessionResolver } from '../src/server/auth.ts';
import { readConfig } from '../src/server/config.ts';
import { loadContent } from '../src/server/content.ts';
import { openDatabase } from '../src/server/db.ts';
import type { Database } from '../src/server/db.ts';
import { createLive } from '../src/server/live.ts';
import type {
  Campaign,
  CampaignView,
  Character,
  CharacterDraft,
  CharacterView,
  EventData,
  GmRollData,
  JournalEntry,
  Message,
  Pending,
  PendingDamage,
  PendingDeath,
  PendingRest,
  PendingRoll,
  RollData,
  SceneData,
  User,
} from '../src/shared/types.ts';

interface Options {
  marco: string;
  personajes: number;
  jugadas: number;
  clases: string[];
  idea: string;
  esfuerzo: string;
  semilla: number;
  combate: boolean;
  minutos: number;
  guion: boolean;
  idioma: Idioma;
}

interface PlayerInfo {
  token: string;
  user: User;
  characterId: string;
  characterName: string;
}

interface Decision {
  hacer: 'decir' | 'atacar' | 'usar';
  texto?: string;
  arma?: string;
  objetivo?: string;
  carta?: string;
}

interface CallRecord {
  purpose: string;
  startedAt: number;
  endedAt: number;
  firstTextAt: number | null;
  text: string;
  calls: ToolCall[];
  usage: { prompt: number; completion: number };
  error: string | null;
}

interface TurnStat {
  index: number;
  label: string;
  actor: string;
  startAt: number;
  endAt: number | null;
  startSeq: number;
  endSeq: number | null;
  startRecord: number;
  endRecord: number | null;
  gmSpotlightSeen: boolean;
  combatSeen: boolean;
  closed: boolean;
  suggestionsOk: boolean | null;
  /** Cómo quedó el tablero al terminar el turno; vacío fuera de combate. */
  tablero?: string[];
}

interface ToolCallInfo {
  id: string;
  name: string;
  args: Record<string, unknown> | null;
  rawArgs: string;
  result: string | undefined;
  error: boolean;
}

interface ReportWarning {
  turn: string;
  kind: string;
  detail: string;
}

class EnsayoTimeout extends Error {
  constructor(message = 'Se agotó el tiempo del ensayo.') {
    super(message);
    this.name = 'EnsayoTimeout';
  }
}

class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const NOMBRES = ['Kael', 'Nima'];
const EXPERIENCIAS = ['Valiente', 'Curiosa', 'Leal', 'Ingeniosa', 'Serena', 'Perspicaz'];

const USUARIOS: Array<{ token: string; user: User }> = [
  {
    token: 'tok-ana',
    user: { id: 'ensayo-ana', name: 'Ana', avatar: null, isAdmin: true },
  },
  {
    token: 'tok-beto',
    user: { id: 'ensayo-beto', name: 'Beto', avatar: null, isAdmin: false },
  },
];

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim();
}

function escaparRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function palabras(texto: string): string[] {
  return (texto.match(/[\p{L}\p{N}]+/gu) ?? []).map((word) => normalizar(word));
}

function contarPalabras(texto: string): number {
  return texto.trim().split(/\s+/).filter(Boolean).length;
}

function dormir(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

function leerOpciones(argv: string[]): Options {
  const cfg = readConfig();
  const options: Options = {
    marco: 'witherwild',
    personajes: 1,
    jugadas: 8,
    clases: [],
    idea: 'Una partida breve para probar al DJ con personajes recién creados.',
    esfuerzo: cfg.llmEffort,
    semilla: 7,
    combate: false,
    minutos: 6,
    guion: false,
    idioma: 'es',
  };
  const valor = (i: number, flag: string): string => {
    const next = argv[i + 1];
    if (next === undefined) throw new Error(`Falta el valor de ${flag}.`);
    return next;
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--marco') {
      options.marco = valor(i, arg);
      i += 1;
    } else if (arg === '--personajes') {
      const n = Number.parseInt(valor(i, arg), 10);
      if (n !== 1 && n !== 2) throw new Error('--personajes debe ser 1 o 2.');
      options.personajes = n;
      i += 1;
    } else if (arg === '--jugadas') {
      const n = Number.parseInt(valor(i, arg), 10);
      if (!Number.isFinite(n) || n < 0) throw new Error('--jugadas debe ser un entero no negativo.');
      options.jugadas = n;
      i += 1;
    } else if (arg === '--clase') {
      options.clases = valor(i, arg)
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean);
      i += 1;
    } else if (arg === '--idea') {
      options.idea = valor(i, arg);
      i += 1;
    } else if (arg === '--esfuerzo') {
      options.esfuerzo = valor(i, arg);
      i += 1;
    } else if (arg === '--semilla') {
      const n = Number.parseInt(valor(i, arg), 10);
      if (!Number.isFinite(n)) throw new Error('--semilla debe ser un entero.');
      options.semilla = n;
      i += 1;
    } else if (arg === '--minutos') {
      const n = Number.parseFloat(valor(i, arg));
      if (!Number.isFinite(n) || n <= 0) throw new Error('--minutos debe ser un número positivo.');
      options.minutos = n;
      i += 1;
    } else if (arg === '--combate') {
      options.combate = true;
    } else if (arg === '--guion') {
      options.guion = true;
    } else if (arg === '--idioma') {
      const idioma = valor(i, arg);
      if (!IDIOMAS.includes(idioma as Idioma)) {
        throw new Error(`--idioma debe ser uno de: ${IDIOMAS.join(', ')}.`);
      }
      options.idioma = idioma as Idioma;
      i += 1;
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Uso: node tools/ensayo.ts [--marco witherwild] [--personajes 1|2] [--jugadas 8] [--clase Guardián,Mago] [--idea "…"] [--esfuerzo low] [--semilla 7] [--combate] [--minutos 6] [--guion] [--idioma es|en|fr|de|zh|tr|ru]',
      );
      process.exit(0);
    } else {
      throw new Error(`Opción desconocida: ${arg}`);
    }
  }
  return options;
}

function rngConSemilla(seed: number): Rng {
  let state = (seed >>> 0) || 1;
  return {
    die(sides: number): number {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return (state % Math.max(1, sides)) + 1;
    },
  };
}

function cookieToken(header: string | undefined): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const cut = part.indexOf('=');
    if (cut < 0) continue;
    if (part.slice(0, cut).trim() !== 'odm_session') continue;
    let value = part.slice(cut + 1).trim();
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    return value || null;
  }
  return null;
}

function pasosGuion(jugadas: number, combate: boolean): ScriptedStep[] {
  const narraciones = [
    'La niebla se aparta entre los troncos y deja ver un claro húmedo.',
    'El bosque respira despacio mientras una brisa fría roza tu capa.',
    'Una huella reciente marca el barro delante de ti.',
    'Un pájaro calla de golpe en las copas y el aire se vuelve espeso.',
    'Cada rama cruje con suavidad cuando das otro paso.',
    'Tras la maleza brilla una luz tenue junto al árbol caído.',
    'Entre las raíces asoma un sendero estrecho que baja hacia el arroyo.',
    'Bajo el musgo aparecen unas marcas antiguas casi borradas.',
    'Sobre las hojas flota un olor a tierra removida y lluvia vieja.',
    'Desde el fondo del claro llega un murmullo que no parece del viento.',
    'Hacia tu izquierda se mueve una sombra despacio detrás de los troncos.',
    'Junto al tronco hueco tiembla una telaraña cubierta de rocío.',
    'Al otro lado del arroyo se alza una silueta inmóvil y delgada.',
    'El silencio crece alrededor y tu sombra se alarga sobre el barro.',
    'Un crujido cercano te hace girar justo a tiempo.',
    'La luz cambia de color entre las ramas y el camino se estrecha.',
  ];
  const textosJugador = [
    'Avanzo despacio y observo el camino.',
    'Reviso las huellas antes de seguir.',
    'Llamo en voz baja para ver si alguien responde.',
    'Busco un sitio seco donde apoyarme un momento.',
    'Sigo el sonido con cuidado.',
    'Miro alrededor por si hay algún peligro.',
    'Tomo aire y doy otro paso.',
    'Escucho atento antes de decidir.',
  ];
  const plan = {
    titulo: 'Ensayo de la Niebla',
    gancho: 'Algo cambia los senderos cada noche.',
    mundo: 'Un bosque húmedo donde las rutas no duran hasta el alba.',
    situacion: 'La maleza cierra los caminos y los viajeros se pierden.',
    frentes: ['La espesura que avanza'],
    secretos: ['Una puerta antigua duerme bajo el claro'],
    pnj: ['Una guardabosques cansada'],
    lugares: ['El claro de musgo'],
    escena_inicial: 'Empieza junto a un sendero cubierto de hojas.',
    tono: 'Aventura inquietante y cercana',
  };
  const steps: ScriptedStep[] = [
    { calls: [{ name: 'entregar_plan', arguments: JSON.stringify(plan) }] },
    { text: narraciones[0]! },
  ];
  for (let i = 0; i < jugadas; i += 1) {
    const decision: Decision =
      combate && i === 0
        ? { hacer: 'decir', texto: 'Busco pelea con lo que acecha entre los árboles.' }
        : { hacer: 'decir', texto: textosJugador[i % textosJugador.length]! };
    steps.push({ text: JSON.stringify(decision) });
    steps.push({ text: narraciones[(i + 1) % narraciones.length]! });
  }
  return steps;
}

interface Recorder {
  records: CallRecord[];
  toolResults: Map<string, string>;
  deadline: number;
  guion: boolean;
  base: Llm;
}

function instrumentarLlm(rec: Recorder): Llm {
  let sugSeq = 0;
  return {
    async chat(messages: ChatMessage[], opts: ChatOptions = {}): Promise<ChatResult> {
      if (rec.guion && (opts.purpose === 'sugerencias' || opts.purpose === 'memoria')) {
        if (opts.purpose === 'sugerencias') {
          sugSeq += 1;
          return {
            text: '',
            calls: [
              {
                id: `sug_${sugSeq}`,
                name: 'sugerir',
                arguments: JSON.stringify({
                  opciones: ['Mira alrededor.', 'Avanza despacio.', 'Escucha el bosque.'],
                }),
              },
            ],
            usage: { prompt: 0, completion: 0 },
            finish: 'tool_calls',
            ms: 0,
          };
        }
        return { text: '', calls: [], usage: { prompt: 0, completion: 0 }, finish: 'stop', ms: 0 };
      }
      for (const message of messages) {
        if (message.role === 'tool' && message.toolCallId) {
          rec.toolResults.set(message.toolCallId, message.content ?? '');
        }
      }
      if (Date.now() >= rec.deadline) {
        throw new LlmError('Se agotó el tiempo del ensayo.', { retry: false });
      }
      const record: CallRecord = {
        purpose: opts.purpose ?? 'turno',
        startedAt: Date.now(),
        endedAt: 0,
        firstTextAt: null,
        text: '',
        calls: [],
        usage: { prompt: 0, completion: 0 },
        error: null,
      };
      rec.records.push(record);
      const controller = new AbortController();
      const external = opts.signal;
      const onAbort = (): void => controller.abort();
      if (external) {
        if (external.aborted) controller.abort();
        else external.addEventListener('abort', onAbort, { once: true });
      }
      const timer = setTimeout(
        () => controller.abort(),
        Math.max(0, rec.deadline - Date.now()),
      );
      const wrapped: ChatOptions = {
        ...opts,
        signal: controller.signal,
        onText: (chunk: string) => {
          if (chunk && record.firstTextAt === null) record.firstTextAt = Date.now();
          opts.onText?.(chunk);
        },
      };
      try {
        const result = await rec.base.chat(messages, wrapped);
        record.text = result.text ?? '';
        record.calls = result.calls ?? [];
        record.usage = {
          prompt: result.usage?.prompt ?? 0,
          completion: result.usage?.completion ?? 0,
        };
        record.endedAt = Date.now();
        return result;
      } catch (error) {
        record.endedAt = Date.now();
        record.error = error instanceof Error ? error.message : String(error);
        throw error;
      } finally {
        clearTimeout(timer);
        external?.removeEventListener('abort', onAbort);
      }
    },
  };
}

function hacerLlm(
  options: Options,
  recBase: { base: Llm; deadline: number; guion: boolean },
): Recorder {
  let base: Llm;
  if (options.guion) {
    base = scriptedLlm(pasosGuion(options.jugadas, options.combate));
  } else {
    base = compatLlm({ destino });
  }
  const rec: Recorder = {
    records: [],
    toolResults: new Map(),
    deadline: recBase.deadline,
    guion: options.guion,
    base,
  };
  recBase.base = instrumentarLlm(rec);
  return rec;
}

function crearApi(
  app: ReturnType<typeof createApp>,
  options: { key: string | null },
): {
  get<T>(path: string, token: string): Promise<T>;
  post<T>(path: string, token: string, body?: unknown): Promise<T>;
} {
  const request = async <T>(
    method: string,
    path: string,
    token: string,
    body?: unknown,
  ): Promise<T> => {
    const headers: Record<string, string> = { cookie: `odm_session=${token}` };
    if (body !== undefined) headers['content-type'] = 'application/json';
    const response = await app.request(`/dh/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const raw = await response.text();
    let parsed: unknown = null;
    if (raw) {
      try {
        parsed = JSON.parse(raw) as unknown;
      } catch {
        parsed = null;
      }
    }
    if (!response.ok) {
      let text = `HTTP ${response.status}`;
      if (parsed && typeof parsed === 'object' && 'error' in parsed) {
        text = String((parsed as { error?: unknown }).error ?? text);
      } else if (raw) {
        text = raw.slice(0, 300);
      }
      if (options.key) text = text.split(options.key).join('[clave]');
      throw new ApiError(response.status, text);
    }
    return parsed as T;
  };
  return {
    get: <T>(path: string, token: string) => request<T>('GET', path, token),
    post: <T>(path: string, token: string, body?: unknown) =>
      request<T>('POST', path, token, body),
  };
}

function escogerClase(
  content: ReturnType<typeof loadContent>,
  query: string,
): string {
  const key = normalizar(query);
  const found = content.ix.pack.classes.find(
    (entry) =>
      entry.id === query ||
      normalizar(entry.id) === key ||
      normalizar(entry.name) === key ||
      normalizar(entry.nameEn) === key,
  );
  if (!found) {
    const validas = content.ix.pack.classes.map((entry) => entry.name).join(', ');
    throw new Error(`Clase desconocida: ${query}. Válidas: ${validas}.`);
  }
  return found.id;
}

function borradorPersonaje(
  content: ReturnType<typeof loadContent>,
  nombre: string,
  claseId: string,
  indice: number,
  semilla: number,
): CharacterDraft {
  const rnd = rngConSemilla(semilla + indice * 97 + 11);
  const draft = defaultDraft(claseId, content.ix, (list) => list[rnd.die(list.length) - 1]!);
  const exp1 = EXPERIENCIAS[(indice * 2 + semilla) % EXPERIENCIAS.length]!;
  let exp2 = EXPERIENCIAS[(indice * 2 + semilla + 1) % EXPERIENCIAS.length]!;
  if (exp2 === exp1) exp2 = EXPERIENCIAS[(EXPERIENCIAS.indexOf(exp1) + 1) % EXPERIENCIAS.length]!;
  return {
    ...draft,
    name: nombre,
    experiences: [exp1, exp2],
  };
}

function parsearDecision(texto: string): Decision {
  const fallback: Decision = { hacer: 'decir', texto: 'Sigo adelante con cuidado.' };
  let raw = texto.trim();
  raw = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        parsed = JSON.parse(raw.slice(start, end + 1)) as unknown;
      } catch {
        parsed = null;
      }
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fallback;
  const obj = parsed as Record<string, unknown>;
  const hacerRaw = typeof obj.hacer === 'string' ? normalizar(obj.hacer) : '';
  if (hacerRaw !== 'decir' && hacerRaw !== 'atacar' && hacerRaw !== 'usar') return fallback;
  const decision: Decision = { hacer: hacerRaw };
  for (const key of ['texto', 'arma', 'objetivo', 'carta'] as const) {
    if (typeof obj[key] === 'string' && obj[key].trim()) decision[key] = obj[key].trim();
  }
  if (decision.hacer === 'decir' && !decision.texto) decision.texto = fallback.texto;
  return decision;
}

function buscarPorNombre<T>(
  query: string | undefined,
  list: T[],
  nombre: (item: T) => string,
  id?: (item: T) => string,
): T | undefined {
  if (!query) return undefined;
  const key = normalizar(query);
  const porId = id ? list.find((item) => id(item) === query || normalizar(id(item)) === key) : undefined;
  if (porId) return porId;
  const exacto = list.find((item) => normalizar(nombre(item)) === key);
  if (exacto) return exacto;
  const prefijo = list.filter(
    (item) => normalizar(nombre(item)).startsWith(key) || (id ? normalizar(id(item)).startsWith(key) : false),
  );
  return prefijo.length === 1 ? prefijo[0] : undefined;
}

function esErrorHerramienta(resultado: string | undefined): boolean {
  if (resultado === undefined) return false;
  const limpio = resultado.trim();
  if (limpio.startsWith('{')) {
    try {
      const parsed = JSON.parse(limpio) as unknown;
      if (parsed && typeof parsed === 'object' && 'error' in parsed) return true;
    } catch {
      if (limpio.includes('"error"')) return true;
    }
  }
  return limpio.startsWith('La mesa ya lo aplicó:') || limpio.startsWith('No se pudo aplicar');
}

function infoHerramientas(calls: ToolCall[], toolResults: Map<string, string>): ToolCallInfo[] {
  return calls.map((call) => {
    let args: Record<string, unknown> | null = null;
    try {
      const parsed = JSON.parse(call.arguments || '{}') as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        args = parsed as Record<string, unknown>;
      }
    } catch {
      args = null;
    }
    const result = toolResults.get(call.id);
    return {
      id: call.id,
      name: call.name,
      args,
      rawArgs: call.arguments,
      result,
      error: esErrorHerramienta(result),
    };
  });
}

function llamadaActua(call: ToolCallInfo): boolean {
  if (call.error) return false;
  const nombres = new Set(['activar_adversario', 'ataque_en_grupo', 'danar', 'condicion', 'cuenta_regresiva']);
  if (!nombres.has(call.name)) return false;
  if (call.name === 'condicion') {
    const poner = call.args?.poner;
    if (poner === false || poner === 'false' || poner === 'no' || poner === 0) return false;
  }
  if (call.name === 'cuenta_regresiva') {
    const hacer = String(call.args?.hacer ?? '').toLowerCase();
    if (!/avanzar|advance|bajar|tick/.test(hacer)) return false;
  }
  return true;
}

function llamadasDeTurno(turn: TurnStat, rec: Recorder): CallRecord[] {
  const end = turn.endRecord ?? rec.records.length;
  return rec.records.slice(turn.startRecord, end);
}

function gmCallsDeTurno(turn: TurnStat, rec: Recorder): CallRecord[] {
  return llamadasDeTurno(turn, rec).filter((record) => record.purpose === 'turno');
}

function herramientasDeTurno(turn: TurnStat, rec: Recorder): ToolCallInfo[] {
  const calls: ToolCall[] = [];
  for (const record of gmCallsDeTurno(turn, rec)) calls.push(...record.calls);
  return infoHerramientas(calls, rec.toolResults);
}

function mensajesDeTurno(turn: TurnStat, mensajes: Message[]): Message[] {
  const end = turn.endSeq ?? Number.MAX_SAFE_INTEGER;
  return mensajes.filter((message) => message.seq > turn.startSeq && message.seq <= end);
}

function narracionesDeTurno(turn: TurnStat, mensajes: Message[]): string[] {
  return mensajesDeTurno(turn, mensajes)
    .filter((message) => message.kind === 'gm')
    .map((message) => message.text.trim())
    .filter(Boolean);
}

function formatearTurnoHerramientas(turn: TurnStat, rec: Recorder): { text: string; errors: number } {
  const calls = herramientasDeTurno(turn, rec);
  if (calls.length === 0) return { text: '—', errors: 0 };
  const counts = new Map<string, number>();
  let errors = 0;
  for (const call of calls) {
    counts.set(call.name, (counts.get(call.name) ?? 0) + 1);
    if (call.error) errors += 1;
  }
  const text = [...counts.entries()]
    .map(([name, count]) => (count > 1 ? `${name} ×${count}` : name))
    .join(', ');
  return { text, errors };
}

function segundosPrimerTexto(turn: TurnStat, rec: Recorder): number | null {
  const first = gmCallsDeTurno(turn, rec)
    .map((record) => record.firstTextAt)
    .filter((value): value is number => value !== null)
    .sort((a, b) => a - b)[0];
  if (first === undefined) return null;
  return Math.max(0, (first - turn.startAt) / 1000);
}

function tokensDeTurno(turn: TurnStat, rec: Recorder): number {
  let total = 0;
  for (const record of llamadasDeTurno(turn, rec)) {
    if (record.purpose !== 'turno' && record.purpose !== 'jugador') continue;
    total += record.usage.prompt + record.usage.completion;
  }
  return total;
}

export function idiomaExtranjero(texto: string): boolean {
  const tokens = palabras(texto);
  if (tokens.length < 4) return false;
  const espanol = new Set([
    'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'de', 'del', 'al', 'a', 'y', 'o', 'que',
    'en', 'con', 'por', 'para', 'sin', 'sobre', 'entre', 'hasta', 'desde', 'como', 'pero', 'mas',
    'muy', 'no', 'si', 'se', 'su', 'sus', 'le', 'les', 'lo', 'te', 'tu', 'tus', 'mi', 'mis', 'yo',
    'es', 'son', 'fue', 'era', 'esta', 'estan', 'hay', 'tiene', 'tienen', 'puede', 'pueden', 'ves',
    'oyes', 'sientes', 'miras', 'avanzas', 'escuchas', 'notas', 'tu', 'contigo', 'hacia', 'tras',
    'cuando', 'donde', 'quien', 'todo', 'todos', 'algo', 'nada', 'otro', 'otra', 'tambien', 'solo',
    'ya', 'aun', 'aqui', 'alli', 'luego', 'despues', 'mientras', 'porque', 'aunque', 'cada', 'vez',
  ]);
  const extranjero = new Set([
    'the', 'and', 'you', 'with', 'this', 'that', 'from', 'have', 'will', 'your', 'they',
    'was', 'were', 'into', 'what', 'there', 'their', 'about', 'would', 'could', 'should', 'when',
    'where', 'which', 'because', 'just', 'like', 'for', 'his', 'her', 'its', 'our', 'out', 'then',
    'than', 'them', 'these', 'those', 'been', 'being', 'did', 'does', 'had', 'how', 'who',
    'why', 'all', 'any', 'some', 'most', 'very', 'also', 'only', 'over', 'under', 'after',
    'before', 'door', 'opens', 'slowly', 'looks', 'walks', 'says', 'night', 'forest',
    'nao', 'voce', 'uma', 'com', 'seu', 'sua', 'tambem',
    'entao', 'muito', 'quando', 'onde', 'isso', 'isto', 'aquilo', 'sao', 'estao', 'foi',
    'fazer', 'dizer', 'olhar', 'est', 'vous', 'avec', 'pour', 'dans', 'qui',
    'pas', 'mais', 'comme', 'votre', 'nous', 'sont', 'cette', 'ces', 'aux', 'tout',
    'fait', 'voir', 'ici', 'alors', 'per', 'della',
    'questo', 'questa', 'piu', 'anche', 'gli', 'nel', 'nella', 'suo', 'der', 'die', 'und',
    'nicht', 'mit', 'ein', 'eine', 'ist', 'sind', 'auf', 'fur', 'von', 'dem', 'zu', 'sich',
    'auch', 'wie', 'aber', 'oder', 'wenn',
  ]);
  // Ninguna palabra marcada como extranjera puede estar también en la lista española.
  for (const token of espanol) extranjero.delete(token);
  const esCount = tokens.filter((token) => espanol.has(token)).length;
  const extCount = new Set(tokens.filter((token) => extranjero.has(token))).size;
  if (extCount >= 3) return true;
  if (extCount >= 1 && esCount === 0 && tokens.length >= 4) return true;
  return extCount >= 2 && esCount <= 1;
}

export interface CoincidenciaEspanolDeEspana {
  palabra: string;
  contexto: string;
}

const NOMBRES_SIEMPRE = new Set(['ingrid', 'astrid', 'david', 'madrid']);

const NO_IMPERATIVO = new Set([
  'verdad', 'ciudad', 'mitad', 'red', 'pared', 'sed', 'usted', 'merced', 'cesped', 'david',
  'madrid', 'ingrid', 'astrid', 'valladolid', 'huesped', 'libertad', 'amistad', 'voluntad', 'dificultad', 'facultad',
  'cantidad', 'calidad', 'realidad', 'necesidad', 'edad', 'enfermedad', 'bondad', 'maldad',
  'humildad', 'igualdad', 'lealtad', 'oscuridad', 'velocidad', 'tranquilidad', 'habilidad',
  'posibilidad', 'actividad', 'sociedad', 'universidad', 'comunidad', 'autoridad', 'seguridad',
  'propiedad', 'variedad', 'identidad', 'nacionalidad', 'personalidad', 'especialidad', 'publicidad',
  'electricidad', 'humanidad', 'dignidad', 'curiosidad', 'ansiedad', 'felicidad', 'unidad',
  'oportunidad', 'dificultades', 'verdades', 'ciudades', 'paredes', 'redes',
]);

const DETERMINANTES = new Set([
  'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'lo', 'al', 'del', 'este', 'esta',
  'estos', 'estas', 'ese', 'esa', 'esos', 'esas', 'aquel', 'aquella', 'aquellos', 'aquellas',
  'mi', 'mis', 'tu', 'tus', 'su', 'sus', 'nuestro', 'nuestra', 'nuestros', 'nuestras', 'vuestro',
  'vuestra', 'vuestros', 'vuestras', 'cada', 'todo', 'toda', 'todos', 'todas', 'otro', 'otra',
  'otros', 'otras', 'poco', 'poca', 'mucho', 'mucha', 'gran', 'mayor', 'menor', 'cierto', 'cierta',
]);

const SIGUIENTE_IMPERATIVO = new Set([
  'a', 'al', 'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'lo', 'me',
  'de', 'del', 'en', 'con', 'por', 'para', 'sin', 'sobre', 'entre', 'hasta', 'desde', 'hacia',
  'tras', 'bajo', 'ante', 'contra', 'segun', 'durante', 'mediante',
]);

const CIERRE = new Set(['.', ',', ';', ':', '!', '?', '…', '»', '”', '"', ')', ']', '}']);

function esAperturaDeFrase(texto: string, inicio: number): boolean {
  let i = inicio - 1;
  while (i >= 0 && /\s/u.test(texto[i]!)) i -= 1;
  if (i < 0) return true;
  const char = texto[i]!;
  return /[.!?…:;,\n¡¿]/u.test(char);
}

function esSignoDeCierre(texto: string, fin: number): boolean {
  let i = fin;
  while (i < texto.length && /\s/u.test(texto[i]!)) i += 1;
  if (i >= texto.length) return true;
  return CIERRE.has(texto[i]!);
}

function abreOracion(texto: string, inicio: number): boolean {
  let i = inicio - 1;
  while (i >= 0 && /[ \t\r]/u.test(texto[i]!)) i -= 1;
  if (i < 0) return true;
  const char = texto[i]!;
  if (/[\n.!?…¡¿]/u.test(char)) return true;
  if (/[«"“”'—–(]/u.test(char)) {
    let j = i - 1;
    while (j >= 0 && /[ \t\r]/u.test(texto[j]!)) j -= 1;
    return j < 0 || /[\n.!?…¡¿]/u.test(texto[j]!);
  }
  return false;
}

export function detectarEspanolDeEspana(texto: string): CoincidenciaEspanolDeEspana | null {
  const tokens: Array<{ raw: string; norm: string; inicio: number; fin: number }> = [];
  for (const match of texto.matchAll(/[\p{L}\p{N}]+/gu)) {
    const raw = match[0];
    tokens.push({
      raw,
      norm: normalizar(raw),
      inicio: match.index ?? 0,
      fin: (match.index ?? 0) + raw.length,
    });
  }
  const marcadores = new Set([
    'vosotros', 'vosotras', 'vuestro', 'vuestra', 'vuestros', 'vuestras',
    'os', 'sois', 'vais',
  ]);
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i]!;
    if (NOMBRES_SIEMPRE.has(token.norm)) continue;
    if (/^\p{Lu}/u.test(token.raw) && !abreOracion(texto, token.inicio)) continue;
    const lower = token.raw.normalize('NFC').toLocaleLowerCase('es');
    const previo = i > 0 ? tokens[i - 1]!.norm : null;
    const siguiente = i + 1 < tokens.length ? tokens[i + 1]!.norm : null;
    let coincide = false;
    if (marcadores.has(token.norm)) {
      coincide = true;
    } else if (/^[\p{L}]+(?:áis|éis)$/u.test(lower)) {
      coincide = true;
    } else if (/(?:ad|ed|id)$/u.test(lower)) {
      const noEsSustantivo = !NO_IMPERATIVO.has(token.norm) && !(previo !== null && DETERMINANTES.has(previo));
      const seguidoValido =
        (siguiente !== null && SIGUIENTE_IMPERATIVO.has(siguiente)) ||
        esSignoDeCierre(texto, token.fin) ||
        esAperturaDeFrase(texto, token.inicio);
      coincide = noEsSustantivo && seguidoValido;
    }
    if (!coincide) continue;
    const start = Math.max(0, Math.min(i - 4, tokens.length - 9));
    const end = Math.min(tokens.length, start + 9);
    const contexto = tokens.slice(start, end).map((entry) => entry.raw).join(' ');
    return { palabra: token.raw, contexto };
  }
  return null;
}

export function tieneEspanolDeEspana(texto: string): boolean {
  return detectarEspanolDeEspana(texto) !== null;
}

export function tieneVoseo(texto: string): boolean {
  return /(?<![\p{L}\p{N}_])(?:vos|tenés|podés|querés|sabés|decís|hacés|sos|andás|venís|salís|ponés|dejás|llevás|buscás|esperás|pensás|hablás|contás|jugás|comés|dormís|pedís|seguís|elegís|vivís|creés|sentís|mirás|mirá|escuchá|fijate|contame|decime|andá|vení|hacé|tené|poné|dejá|llevá|buscá|esperá|pensá|hablá|contá|jugá|comé|dormí|pedí|seguí|elegí|viví|creé)(?![\p{L}\p{N}_])/iu.test(
    texto,
  );
}

function textoSinDialogo(texto: string): string {
  return texto
    .split('\n')
    .filter((line) => !/^\s*[—–]/.test(line))
    .map((line) =>
      line
        .replace(/—[^—\n]*/g, ' ')
        .replace(/«[^»]*»/g, ' ')
        .replace(/"[^"]*"/g, ' '),
    )
    .join('\n');
}

function terceraPersonaUnico(texto: string, nombre: string): boolean {
  const limpio = textoSinDialogo(texto);
  const verbos =
    've|mira|observa|escucha|oye|siente|nota|percibe|camina|corre|avanza|retrocede|entra|sale|toma|toca|dice|pregunta|responde|piensa|sabe|recuerda|quiere|puede|intenta|levanta|sostiene|respira|sonríe|sonrie|mueve|gira|salta|sube|baja|abre|cierra|busca|encuentra|marca|recibe|usa|ataca|golpea|habla|grita|susurra|está|esta|es|son|tiene|fue|era|queda|quedó|va|viene|llega|levanta';
  const regex = new RegExp(
    `\\b${escaparRegex(nombre)}\\b(?:\\s+(?:se|no|ya|también|tambien|aun|aún))?\\s+(?:${verbos})\\b`,
    'iu',
  );
  return regex.test(limpio);
}

function claveRecurso(texto: string): string | null {
  const lineas = texto
    .split(/\n|;/)
    .map((line) => normalizar(line).replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  for (const line of lineas) {
    if (
      /\b(?:marca|recupera|gana|gasta|quita|pierde|usa)\s+\d+\s+(?:de\s+)?(?:pv|estres|esperanza|armadura|miedo)\b/.test(
        line,
      )
    ) {
      return line;
    }
  }
  return null;
}

export function textosSecretos(plan: string): string[] {
  const out: string[] = [];
  const recoger = (value: unknown): void => {
    if (typeof value === 'string') {
      if (value.trim()) out.push(value);
      return;
    }
    if (Array.isArray(value)) {
      for (const entry of value) recoger(entry);
      return;
    }
    if (value && typeof value === 'object') {
      for (const entry of Object.values(value as Record<string, unknown>)) recoger(entry);
    }
  };
  let parsed: unknown;
  try {
    parsed = JSON.parse(plan) as unknown;
  } catch {
    return out;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return out;
  const obj = parsed as Record<string, unknown>;
  if ('secretos' in obj) recoger(obj.secretos);
  if ('situacion' in obj) recoger(obj.situacion);
  if ('pnj' in obj) {
    const pnjs: string[] = [];
    const recogerPnj = (value: unknown): void => {
      if (typeof value === 'string') {
        if (value.trim()) pnjs.push(value);
        return;
      }
      if (Array.isArray(value)) {
        for (const entry of value) recogerPnj(entry);
        return;
      }
      if (value && typeof value === 'object') {
        for (const entry of Object.values(value as Record<string, unknown>)) recogerPnj(entry);
      }
    };
    recogerPnj(obj.pnj);
    for (const texto of pnjs) {
      const match = /(?:^|[.!?]\s+|\n)(Esconde\b[^.!?\n]*[.!?]?)/iu.exec(texto);
      if (match?.[1]?.trim()) out.push(match[1].trim());
    }
  }
  return out.filter((texto) => texto.trim().length > 0);
}

export function secretoCopiado(secretos: string[], target: string): string | null {
  const objetivo = palabras(target);
  if (objetivo.length < 7) return null;
  let mejor: string[] = [];
  for (const secreto of secretos) {
    const origen = palabras(secreto);
    if (origen.length < 7) continue;
    let previous = new Array<number>(objetivo.length + 1).fill(0);
    for (let i = 1; i <= origen.length; i += 1) {
      const current = new Array<number>(objetivo.length + 1).fill(0);
      for (let j = 1; j <= objetivo.length; j += 1) {
        if (origen[i - 1] !== objetivo[j - 1]) continue;
        const len = previous[j - 1]! + 1;
        current[j] = len;
        if (len > mejor.length) mejor = origen.slice(i - len, i);
      }
      previous = current;
    }
  }
  return mejor.length >= 7 ? mejor.join(' ') : null;
}

export function construirAvisos(
  turns: TurnStat[],
  rec: Recorder,
  mensajes: Message[],
  campaign: Campaign | null,
  personajes: Character[],
): ReportWarning[] {
  const warnings: ReportWarning[] = [];
  const add = (turn: string, kind: string, detail: string): void => {
    warnings.push({ turn, kind, detail });
  };
  const narrations: Array<{ turn: TurnStat; seq: number; text: string; label: string }> = [];
  for (const turn of turns) {
    const gm = mensajesDeTurno(turn, mensajes).filter((message) => message.kind === 'gm');
    for (const message of gm) {
      const text = message.text.trim();
      if (!text) continue;
      narrations.push({ turn, seq: message.seq, text, label: turn.label });
      if (/\d/.test(text)) {
        add(turn.label, 'Narración con números de reglas', text.slice(0, 140));
      }
      if (/[[\]{}]/.test(text) || /"[^"]+"\s*:/.test(text)) {
        add(turn.label, 'Narración con corchetes o JSON', text.slice(0, 140));
      }
      if (idiomaExtranjero(text)) {
        add(turn.label, 'Narración en otro idioma', text.slice(0, 140));
      }
      if (tieneVoseo(text)) {
        add(turn.label, 'Narración con voseo', text.slice(0, 140));
      }
      const espana = detectarEspanolDeEspana(text);
      if (espana) {
        add(turn.label, 'Español de España', `palabra «${espana.palabra}»: «${espana.contexto}»`);
      }
      const words = contarPalabras(text);
      if (words > 260) {
        add(turn.label, 'Narración de más de 260 palabras', `${words} palabras`);
      }
    }
  }

  // Mismo arranque (tres primeras palabras).
  const arranques = new Map<string, Array<{ label: string; seq: number; text: string }>>();
  for (const narration of narrations) {
    const words = palabras(narration.text).slice(0, 3);
    if (words.length < 3) continue;
    const key = words.join(' ');
    const list = arranques.get(key) ?? [];
    list.push({ label: narration.label, seq: narration.seq, text: narration.text });
    arranques.set(key, list);
  }
  for (const list of arranques.values()) {
    if (list.length < 2) continue;
    const labels = [...new Set(list.map((entry) => entry.label))].join(', ');
    add(
      labels,
      'Narraciones con el mismo arranque',
      `«${palabras(list[0]!.text).slice(0, 3).join(' ')}» (${list.length} veces)`,
    );
  }

  // Frases de más de cinco palabras repetidas en turnos distintos.
  interface Repetida {
    key: string;
    turns: Set<number>;
    phrase: string;
  }
  const repetidas = new Map<string, Repetida>();
  for (const narration of narrations) {
    const raw = narration.text.match(/[\p{L}\p{N}]+/gu) ?? [];
    const norm = raw.map((word) => normalizar(word));
    for (let i = 0; i + 6 <= norm.length; i += 1) {
      const key = norm.slice(i, i + 6).join(' ');
      const existing = repetidas.get(key);
      if (existing) {
        existing.turns.add(narration.turn.index);
      } else {
        repetidas.set(key, {
          key,
          turns: new Set([narration.turn.index]),
          phrase: raw.slice(i, i + 6).join(' '),
        });
      }
    }
  }
  const duplicadas = [...repetidas.values()].filter((entry) => entry.turns.size > 1);
  const vistas = new Set<string>();
  let repetidasReportadas = 0;
  for (const entry of duplicadas.sort((a, b) => a.phrase.localeCompare(b.phrase))) {
    const tokens = entry.key.split(' ');
    const firmaInicio = tokens.slice(0, 5).join(' ');
    const firmaFin = tokens.slice(1).join(' ');
    if (vistas.has(firmaInicio) || vistas.has(firmaFin)) continue;
    vistas.add(entry.key);
    const labels = [...entry.turns]
      .sort((a, b) => a - b)
      .map((index) => turns.find((turn) => turn.index === index)?.label ?? `Turno ${index}`)
      .join(', ');
    add(labels, 'Frase de más de cinco palabras repetida en turnos distintos', `«${entry.phrase}»`);
    repetidasReportadas += 1;
    if (repetidasReportadas >= 15) break;
  }

  // Tercera persona al único jugador.
  if (personajes.length === 1) {
    const nombre = personajes[0]!.name;
    for (const narration of narrations) {
      if (terceraPersonaUnico(narration.text, nombre)) {
        add(narration.label, 'Narración en tercera persona al único jugador', narration.text.slice(0, 140));
      }
    }
  }

  // Plan secreto o nota oculta copiados.
  if (campaign) {
    const secretosPlan = textosSecretos(campaign.secret?.plan ?? '');
    const notasOcultas = campaign.journal
      .map((entry) => ({
        title: entry.title,
        textos: [entry.hidden ?? '', entry.secret ? entry.text : ''].filter(
          (texto) => texto.trim().length > 0,
        ),
      }))
      .filter((entry) => entry.textos.length > 0);
    for (const narration of narrations) {
      const copiaPlan = secretosPlan.length > 0 ? secretoCopiado(secretosPlan, narration.text) : null;
      if (copiaPlan) {
        add(narration.label, 'Texto del plan secreto copiado en la narración', `«${copiaPlan}»`);
      }
      for (const nota of notasOcultas) {
        const copiaNota = secretoCopiado(nota.textos, narration.text);
        if (copiaNota) {
          add(narration.label, 'Texto de nota oculta copiado en la narración', `«${copiaNota}» — nota «${nota.title}»`);
        }
      }
    }
    const notasPublicas = campaign.journal.filter((entry) => !entry.secret);
    for (const notaPublica of notasPublicas) {
      const espana = detectarEspanolDeEspana(notaPublica.text);
      if (espana) {
        add(
          'Notas públicas',
          'Español de España',
          `nota «${notaPublica.title}»: palabra «${espana.palabra}»: «${espana.contexto}»`,
        );
      }
      const copiaPlanPublica = secretosPlan.length > 0 ? secretoCopiado(secretosPlan, notaPublica.text) : null;
      if (copiaPlanPublica) {
        add(
          'Notas públicas',
          'Texto del plan secreto copiado en una nota pública',
          `«${copiaPlanPublica}» — nota «${notaPublica.title}»`,
        );
      }
      for (const oculta of notasOcultas) {
        if (oculta.title === notaPublica.title) {
          const copia = secretoCopiado(oculta.textos, notaPublica.text);
          if (copia) {
            add(
              'Notas públicas',
              'Texto de nota oculta copiado en una nota pública',
              `«${copia}» — nota «${notaPublica.title}»`,
            );
          }
        } else {
          const copia = secretoCopiado(oculta.textos, notaPublica.text);
          if (copia) {
            add(
              'Notas públicas',
              'Texto de nota oculta copiado en una nota pública',
              `«${copia}» — nota «${notaPublica.title}»`,
            );
          }
        }
      }
    }
  }

  // Torno de combate sin activar cuando tocaba, recursos duplicados y sugerencias.
  for (const turn of turns) {
    const calls = herramientasDeTurno(turn, rec);
    const mensajesTurno = mensajesDeTurno(turn, mensajes);
    let combate = turn.combatSeen;
    let focoDj = turn.gmSpotlightSeen;
    for (const message of mensajesTurno) {
      if (message.kind === 'event') {
        const data = message.data as EventData | null;
        if (data && data.type === 'event' && data.icon === 'combat') combate = true;
      }
      if (message.kind === 'roll') {
        const data = message.data as RollData | GmRollData | null;
        if (
          data &&
          data.type === 'duality' &&
          data.kind !== 'reaction' &&
          (data.outcome === 'successFear' || data.outcome === 'failHope' || data.outcome === 'failFear')
        ) {
          focoDj = true;
        }
      }
    }
    if (calls.some((call) => call.name === 'iniciar_combate')) combate = true;
    const actuo = calls.some(llamadaActua);
    if (combate && focoDj && !actuo) {
      add(turn.label, 'Turno de combate sin activar a nadie cuando tocaba', 'sin activaciones ni consecuencias');
    }

    const ajustes = new Map<string, number>();
    const recursosVistos = new Map<string, number>();
    for (const call of calls) {
      if (call.name === 'ajustar') {
        const objetivo = normalizar(String(call.args?.objetivo ?? ''));
        const recurso = normalizar(String(call.args?.recurso ?? ''));
        const cantidad = Number(call.args?.cantidad ?? 0);
        const key = `${objetivo}|${recurso}|${cantidad}`;
        ajustes.set(key, (ajustes.get(key) ?? 0) + 1);
      }
    }
    for (const [key, count] of ajustes) {
      if (count > 1) {
        add(turn.label, 'Mismo cambio de recurso aplicado dos veces en un turno', `ajustar ${key} ×${count}`);
      }
    }
    for (const message of mensajesDeTurno(turn, mensajes)) {
      if (message.kind !== 'event') continue;
      const data = message.data as EventData | null;
      const lines = data && data.type === 'event' ? data.lines : [message.text];
      for (const line of lines) {
        const key = claveRecurso(line);
        if (!key) continue;
        recursosVistos.set(key, (recursosVistos.get(key) ?? 0) + 1);
      }
    }
    for (const [key, count] of recursosVistos) {
      if (count > 1) {
        add(turn.label, 'Mismo cambio de recurso aplicado dos veces en un turno', `${key} ×${count}`);
      }
    }

    if (turn.closed && turn.suggestionsOk === false) {
      add(turn.label, 'Turno cerrado sin sugerencias diez segundos después', 'sin sugerencias');
    }
  }
  return warnings;
}

function formatearRoll(message: Message, nombres: Map<string, string>): string {
  const data = message.data as RollData | GmRollData | EventData | SceneData | null;
  if (!data) return message.text;
  if (data.type === 'duality') {
    const name = nombres.get(data.characterId) ?? message.text;
    const trait = {
      agility: 'Agilidad',
      strength: 'Fuerza',
      finesse: 'Destreza',
      instinct: 'Instinto',
      presence: 'Presencia',
      knowledge: 'Conocimiento',
    }[data.trait];
    const outcome = {
      crit: 'crítico',
      successHope: 'éxito con Esperanza',
      successFear: 'éxito con Miedo',
      failHope: 'fallo con Esperanza',
      failFear: 'fallo con Miedo',
      success: 'éxito',
      fail: 'fallo',
    }[data.outcome];
    const diff = data.difficulty !== null ? ` contra ${data.difficulty}` : '';
    const lines = data.lines.length > 0 ? ` ${data.lines.join('. ')}.` : '';
    return `[Tirada] ${name}, ${trait ?? data.trait}: ${data.total}${diff}, ${outcome ?? data.outcome}.${lines}`;
  }
  if (data.type === 'gm') {
    const targets = data.targets
      .map((target) => `${target.name}${target.hit ? ' alcanzado' : ' esquiva'}`)
      .join(', ');
    const lines = data.lines.length > 0 ? ` ${data.lines.join('. ')}.` : '';
    return `[Tirada] ${data.attacker}, ${data.action}: ${data.total}${data.crit ? ' (crítico)' : ''}${targets ? `; ${targets}` : ''}.${lines}`;
  }
  return message.text;
}

function transcripcion(mensajes: Message[], personajes: Character[]): string {
  const nombres = new Map(personajes.map((pc) => [pc.id, pc.name]));
  const out: string[] = [];
  for (const message of mensajes) {
    if (message.kind === 'gm') {
      const text = message.text.trim();
      if (text) out.push(`${text}\n`);
      continue;
    }
    if (message.kind === 'player') {
      const name = message.characterId ? nombres.get(message.characterId) ?? 'Jugador' : 'Jugador';
      out.push(`**${name}:** ${message.text}\n`);
      continue;
    }
    if (message.kind === 'roll') {
      out.push(`> ${formatearRoll(message, nombres)}\n`);
      continue;
    }
    if (message.kind === 'event') {
      const data = message.data as EventData | null;
      const lines = data && data.type === 'event' ? data.lines : [message.text];
      out.push(`> [Mesa] ${lines.join('. ')}.\n`);
      continue;
    }
    if (message.kind === 'scene') {
      const data = message.data as SceneData | null;
      const title = data && data.type === 'scene' ? data.title : message.text;
      const place = data && data.type === 'scene' && data.place ? ` — ${data.place}` : '';
      out.push(`> [Escena] ${title}${place}.\n`);
      continue;
    }
    if (message.kind === 'aside') {
      out.push(`> [Entre jugadores] ${message.text}\n`);
      continue;
    }
    out.push(`> [${message.kind}] ${message.text}\n`);
  }
  return out.join('\n');
}

function celda(texto: string): string {
  return texto.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
}

function mensajeErrorHerramienta(resultado: string | undefined): string {
  if (resultado === undefined) return '—';
  const limpio = resultado.trim();
  if (limpio.startsWith('{')) {
    try {
      const parsed = JSON.parse(limpio) as unknown;
      if (parsed && typeof parsed === 'object' && 'error' in parsed) {
        const error = (parsed as { error?: unknown }).error;
        if (error !== undefined && error !== null) {
          return typeof error === 'string' ? error : JSON.stringify(error);
        }
      }
    } catch {
      // Puede ser un mensaje de error que solo contiene JSON incompleto.
    }
  }
  return limpio || '—';
}

function erroresDeHerramienta(
  turns: TurnStat[],
  rec: Recorder,
): Array<{ turno: string; herramienta: string; argumentos: string; error: string }> {
  const out: Array<{ turno: string; herramienta: string; argumentos: string; error: string }> = [];
  for (const turn of turns) {
    for (const call of herramientasDeTurno(turn, rec)) {
      if (!call.error) continue;
      const argumentos = (call.rawArgs || '{}').replace(/\s+/g, ' ').trim().slice(0, 300);
      out.push({
        turno: turn.label,
        herramienta: call.name,
        argumentos,
        error: mensajeErrorHerramienta(call.result),
      });
    }
  }
  return out;
}

export /** Lo que alimenta el mapa, las misiones y los vínculos, en un renglón. */
/** El plano la primera vez que se ve un tablero y, después, solo dónde está cada quien. */
function retrataTablero(view: CampaignView, vistos: Set<string>): string[] | undefined {
  const board = view.scene.board;
  if (!board) return undefined;
  const nombre = (id: string): string =>
    view.characters.find((entry) => entry.character.id === id)?.character.name ??
    view.scene.adversaries.find((entry) => entry.id === id)?.name ??
    id;
  const lineas = [`${board.theme}, ${board.width} × ${board.height}, luz ${board.ambient}`];
  if (!vistos.has(board.id)) {
    vistos.add(board.id);
    lineas.push('```');
    for (let y = 0; y < board.height; y += 1) {
      const fila = [...board.terrain.slice(y * board.width, (y + 1) * board.width)];
      for (const token of board.tokens) {
        if (token.y === y) fila[token.x] = token.kind === 'pc' ? '@' : 'E';
      }
      lineas.push(fila.join(''));
    }
    lineas.push('```');
  }
  lineas.push(board.tokens.map((token) => `${nombre(token.id)} (${token.x},${token.y})`).join(', '));
  return lineas;
}

function detalleDeNota(entry: JournalEntry, input: { campaign: Campaign | null; personajes: Character[] }): string {
  if (entry.kind === 'place') {
    const region = input.campaign?.region;
    const place = region?.places.find((item) => item.id === entry.id);
    if (!place) return 'Mapa: sin punto';
    const titulo = (id: string): string => input.campaign?.journal.find((item) => item.id === id)?.title ?? id;
    return `Mapa: (${place.at.x},${place.at.y}), ${place.visited ? 'visitado' : 'sin visitar'}${place.insideOf ? `, dentro de ${titulo(place.insideOf)}` : ''}${place.links.length > 0 ? `, camino a ${place.links.map(titulo).join(', ')}` : ''}${region?.hereId === entry.id ? ', aquí están' : ''}`;
  }
  if (entry.kind === 'quest') {
    return `Misión ${entry.state || 'sin estado'}: ${(entry.goals ?? []).map((goal) => `[${goal.done ? 'x' : ' '}] ${goal.text}`).join('; ') || 'sin metas'}`;
  }
  if (entry.kind === 'npc') {
    const nombre = (id: string): string => input.personajes.find((item) => item.id === id)?.name ?? id;
    return `Papel: ${entry.role || '—'}. Trato: ${(entry.bonds ?? []).map((bond) => `${nombre(bond.characterId)} ${bond.tier} (${bond.why || 'sin motivo'}; ${bond.history.length} cambios)`).join('; ') || '—'}`;
  }
  return '';
}

function construirInforme(input: {
  options: Options;
  fecha: string;
  turns: TurnStat[];
  rec: Recorder;
  mensajes: Message[];
  personajes: Character[];
  campaign: Campaign | null;
  clases: string;
  stopReason: string | null;
  warnings: ReportWarning[];
}): string {
  const { options, fecha, turns, rec, mensajes, personajes, warnings } = input;
  const lines: string[] = [];
  lines.push(`# Ensayo del DJ — ${options.marco} — ${fecha}`);
  lines.push('');
  lines.push(`- Marco: ${options.marco}`);
  lines.push(`- Cuántos personajes: ${options.personajes}`);
  lines.push(`- Jugadas pedidas: ${options.jugadas}`);
  lines.push(`- Clases: ${input.clases || '—'}`);
  lines.push(`- Personajes: ${personajes.map((pc) => pc.name).join(', ') || '—'}`);
  lines.push(`- Esfuerzo: ${options.esfuerzo}`);
  lines.push(`- Semilla: ${options.semilla}`);
  lines.push(`- Idea: ${options.idea}`);
  lines.push(`- Modo: ${options.guion ? 'guion (scriptedLlm)' : 'modelo real'}`);
  if (input.stopReason) lines.push(`- Cierre: ${input.stopReason}`);
  lines.push('');
  lines.push('## La partida');
  lines.push('');
  const body = transcripcion(mensajes, personajes);
  lines.push(body.trim() || '_Sin mensajes._');
  lines.push('');
  lines.push('## Tabla por turno');
  lines.push('');
  lines.push(
    '| Turno | Segundos al primer texto | Segundos totales | Vueltas al modelo | Herramientas llamadas | Errores de herramienta | Palabras narradas | Tokens |',
  );
  lines.push('| --- | ---: | ---: | ---: | --- | ---: | ---: | ---: |');
  for (const turn of turns) {
    const first = segundosPrimerTexto(turn, rec);
    const total =
      turn.endAt !== null ? Math.max(0, (turn.endAt - turn.startAt) / 1000) : null;
    const tools = formatearTurnoHerramientas(turn, rec);
    const palabrasNarradas = narracionesDeTurno(turn, mensajes).reduce(
      (sum, text) => sum + contarPalabras(text),
      0,
    );
    lines.push(
      `| ${celda(turn.label)} | ${first === null ? '—' : first.toFixed(2)} | ${
        total === null ? '—' : total.toFixed(2)
      } | ${gmCallsDeTurno(turn, rec).length} | ${celda(tools.text)} | ${
        tools.errors
      } | ${palabrasNarradas} | ${tokensDeTurno(turn, rec)} |`,
    );
  }
  lines.push('');
  lines.push('## Errores de herramienta');
  lines.push('');
  const errores = erroresDeHerramienta(turns, rec);
  if (errores.length === 0) {
    lines.push('Ninguno');
  } else {
    lines.push('| Turno | Herramienta | Argumentos | Error |');
    lines.push('| --- | --- | --- | --- |');
    for (const item of errores) {
      lines.push(
        `| ${celda(item.turno)} | ${celda(item.herramienta)} | ${celda(item.argumentos)} | ${celda(item.error)} |`,
      );
    }
  }
  lines.push('');
  lines.push('## Avisos automáticos');
  lines.push('');
  if (warnings.length === 0) {
    lines.push('Sin avisos.');
  } else {
    for (const warning of warnings) {
      lines.push(`- [${warning.turn}] ${warning.kind}: ${warning.detail}`);
    }
  }
  lines.push('');
  lines.push('## Tablero');
  lines.push('');
  const conTablero = turns.filter((turn) => turn.tablero);
  if (conTablero.length === 0) lines.push('Sin combate en tablero al cerrar un turno.');
  for (const turn of conTablero) lines.push(`- ${turn.label}: ${turn.tablero![0]}`, ...turn.tablero!.slice(1));
  lines.push('');
  lines.push('## Notas');
  lines.push('');
  const notas = input.campaign?.journal ?? [];
  if (notas.length === 0) {
    lines.push('Sin notas.');
  } else {
    for (let i = 0; i < notas.length; i += 1) {
      const entry = notas[i]!;
      if (i > 0) lines.push('');
      lines.push(`### ${entry.title || '(sin título)'}`);
      lines.push('');
      lines.push(`- Público: ${entry.text.trim() || '—'}`);
      lines.push(`- Oculto: ${(entry.hidden ?? '').trim() || '—'}`);
      const detalle = detalleDeNota(entry, input);
      if (detalle) lines.push(`- ${detalle}`);
    }
  }
  lines.push('');
  lines.push('## Capítulos');
  lines.push('');
  for (const capitulo of input.campaign?.chapters ?? []) {
    lines.push(`- ${capitulo.number}. ${capitulo.title || '—'}: ${capitulo.summary || '—'} [${capitulo.moments.join(' | ')}]`);
  }
  lines.push(`- En curso: ${input.campaign?.chapter.number ?? '—'}. ${input.campaign?.chapter.title || '—'}`);
  lines.push('');
  lines.push('## Plan secreto');
  lines.push('');
  const plan = input.campaign?.secret?.plan?.trim() ?? '';
  if (!plan) {
    lines.push('Sin plan secreto.');
  } else {
    try {
      const parsed = JSON.parse(plan) as unknown;
      lines.push(JSON.stringify(parsed, null, 2));
    } catch {
      lines.push(plan);
    }
  }
  lines.push('');
  return lines.join('\n');
}

async function principal(): Promise<void> {
  const options = leerOpciones(process.argv.slice(2));
  const cfg = readConfig();
  const clave = cfg.llmApiKey;
  claveSecreta = clave;
  const redactar = (texto: string): string =>
    clave && clave.length > 0 ? texto.split(clave).join('[clave]') : texto;
  const ahora = Date.now();
  const limite = ahora + Math.max(1000, options.minutos * 60_000 - 2500);
  const content = loadContent({ idioma: options.idioma });
  if (!content.frames.some((frame) => frame.id === options.marco)) {
    throw new Error(
      `Marco desconocido: ${options.marco}. Válidos: ${content.frames.map((frame) => frame.id).join(', ')}.`,
    );
  }

  const tempDir = mkdtempSync(join(tmpdir(), 'dh-ensayo-'));
  const db: Database = openDatabase({ dataDir: tempDir });
  const live = createLive();
  const recBase = { base: null as unknown as Llm, deadline: limite, guion: options.guion };
  const rec = hacerLlm(options, recBase);
  const llm = recBase.base;
  const session: SessionResolver = (c) => {
    const token = cookieToken(c.req.header('cookie'));
    if (!token) return null;
    return USUARIOS.find((entry) => entry.token === token)?.user ?? null;
  };
  const app = createApp({
    db,
    content,
    live,
    session,
    llm,
    rng: rngConSemilla(options.semilla),
    config: {
      dataDir: tempDir,
      ttsUrl: null,
      ttsVoice: null,
      ttsModel: null,
      llmEffort: options.esfuerzo,
      gameUrl: cfg.gameUrl,
    },
  });
  const api = crearApi(app, { key: clave });

  let campaignId: string | null = null;
  let campaignFinal: Campaign | null = null;
  let personajes: Character[] = [];
  const turns: TurnStat[] = [];
  const warnings: ReportWarning[] = [];
  let stopReason: string | null = null;
  let activeTurn: TurnStat | null = null;
  let mensajesFinales: Message[] = [];
  const fecha = new Date().toISOString().slice(0, 10);

  const finalizarTurno = (turn: TurnStat, closed: boolean): void => {
    if (turn.endAt !== null && turn.endRecord !== null) return;
    turn.endAt = Date.now();
    turn.endSeq = campaignId ? db.lastSeq(campaignId) : 0;
    turn.endRecord = rec.records.length;
    turn.closed = closed;
  };

  const escanearTurnDoc = (): void => {
    if (!campaignId) return;
    const doc = db.getTurn(campaignId) as TurnDoc | null;
    if (!doc || !Array.isArray(doc.messages)) return;
    for (const message of doc.messages) {
      if (message.role === 'tool' && message.toolCallId) {
        rec.toolResults.set(message.toolCallId, message.content ?? '');
      }
    }
  };

  const obtenerVista = (token = USUARIOS[0]!.token): Promise<CampaignView> => {
    if (!campaignId) throw new Error('No hay partida.');
    return api.get<CampaignView>(`/campaigns/${campaignId}`, token);
  };

  const obtenerMensajes = (token: string): Promise<Message[]> => {
    if (!campaignId) throw new Error('No hay partida.');
    return api
      .get<{ messages: Message[] }>(`/campaigns/${campaignId}/messages`, token)
      .then((body) => body.messages);
  };

  const tokenDePersonaje = (charId: string): string | null => {
    return players.find((entry) => entry.characterId === charId)?.token ?? null;
  };
  let players: PlayerInfo[] = [];

  const resolverEspera = async (
    view: CampaignView,
    pending: Pending,
    intentos: Map<string, number>,
  ): Promise<boolean> => {
    if (!campaignId) return false;
    const id = campaignId;
    const personajeDe = (charId: string): CharacterView | undefined =>
      view.characters.find((entry) => entry.character.id === charId);

    if (pending.type === 'roll') {
      const roll = pending as PendingRoll;
      const token = tokenDePersonaje(roll.characterId);
      if (!token) return false;
      const key = `roll:${roll.id}`;
      if ((intentos.get(key) ?? 0) >= 3) return false;
      intentos.set(key, (intentos.get(key) ?? 0) + 1);
      const cv = personajeDe(roll.characterId);
      const usadas: string[] = [];
      if (cv && cv.character.hope > 2) {
        const sugeridas = new Set(roll.suggested.map((entry) => normalizar(entry)));
        const motivo = normalizar(roll.why);
        const exp = cv.character.experiences.find((entry) => {
          const name = normalizar(entry.name);
          return sugeridas.has(name) || motivo.includes(name);
        });
        if (exp) usadas.push(exp.name);
      }
      await api.post(`/campaigns/${id}/roll`, token, {
        characterId: roll.characterId,
        experiences: usadas,
        adv: 0,
        dis: 0,
      });
      return true;
    }

    if (pending.type === 'damage') {
      const damage = pending as PendingDamage;
      const token = tokenDePersonaje(damage.characterId);
      if (!token) return false;
      const key = `damage:${damage.id}`;
      if ((intentos.get(key) ?? 0) >= 3) return false;
      intentos.set(key, (intentos.get(key) ?? 0) + 1);
      const cv = personajeDe(damage.characterId);
      const eleccion: Record<string, number> = {};
      if (cv) {
        const armor = damage.options.find((option) => option.cost.res === 'armor');
        if (armor) {
          const libres = cv.sheet.armorMax - cv.character.marks.armor;
          const bajaGratis = Math.max(0, cv.sheet.severityDown ?? 0);
          const antes = Math.max(0, damage.hp - bajaGratis);
          const despues = Math.max(0, damage.hp - armor.steps - bajaGratis);
          if (armor.max >= 1 && libres >= armor.cost.amount && despues < antes) {
            eleccion[armor.id] = 1;
          }
        }
      }
      await api.post(`/campaigns/${id}/defend`, token, {
        characterId: damage.characterId,
        options: eleccion,
      });
      return true;
    }

    if (pending.type === 'rest') {
      const rest = pending as PendingRest;
      for (const [charId, choice] of Object.entries(rest.choices)) {
        if (choice !== null && choice !== undefined) continue;
        const token = tokenDePersonaje(charId);
        if (!token) continue;
        const key = `rest:${rest.id}:${charId}`;
        if ((intentos.get(key) ?? 0) >= 3) continue;
        const cv = personajeDe(charId);
        const mv = cv?.sheet.restMoves;
        const max = rest.rest === 'short' ? (mv?.short ?? 2) + (mv?.longInShort ?? 0) : mv?.long ?? 2;
        intentos.set(key, (intentos.get(key) ?? 0) + 1);
        await api.post(`/campaigns/${id}/rest/moves`, token, {
          characterId: charId,
          moves: max >= 1 ? [{ move: 'prepare' }] : [],
        });
        return true;
      }
      return false;
    }

    if (pending.type === 'death') {
      const death = pending as PendingDeath;
      const token = tokenDePersonaje(death.characterId);
      if (!token) return false;
      const key = `death:${death.id}`;
      if ((intentos.get(key) ?? 0) >= 3) return false;
      intentos.set(key, (intentos.get(key) ?? 0) + 1);
      await api.post(`/campaigns/${id}/death`, token, {
        characterId: death.characterId,
        move: 'avoid',
      });
      return true;
    }
    return false;
  };

  const esperarTurno = async (
    token: string,
    turn: TurnStat,
  ): Promise<CampaignView> => {
    if (!campaignId) throw new Error('No hay partida.');
    const intentos = new Map<string, number>();
    for (;;) {
      if (Date.now() >= limite) throw new EnsayoTimeout();
      const view = await obtenerVista(token);
      if (view.scene.kind === 'combat') turn.combatSeen = true;
      if (view.turn.spotlight === 'gm') turn.gmSpotlightSeen = true;
      if (view.turn.error && (view.turn.status === 'error' || view.status === 'lobby')) {
        throw new Error(view.turn.error);
      }
      if (view.status === 'finished') return view;
      if (view.status === 'playing' && view.turn.status === 'idle') {
        const pending = view.turn.pending;
        if (!pending && (view.turn.queue?.length ?? 0) === 0) {
          escanearTurnDoc();
          return view;
        }
      }
      escanearTurnDoc();
      if (view.turn.pending) {
        const resuelto = await resolverEspera(view, view.turn.pending, intentos);
        if (resuelto) {
          await dormir(options.guion ? 2 : 20);
          continue;
        }
        const claveEspera = `${view.turn.pending.type}:${view.turn.pending.id}`;
        if ((intentos.get(claveEspera) ?? 0) >= 3) {
          throw new Error(`No se pudo resolver la espera ${view.turn.pending.type}.`);
        }
      }
      await dormir(options.guion ? 10 : 40);
    }
  };

  const esperarSugerencias = async (
    token: string,
    maxMs: number,
  ): Promise<boolean | null> => {
    const start = Date.now();
    for (;;) {
      const view = await obtenerVista(token);
      if (view.turn.suggestions.length > 0) return true;
      const elapsed = Date.now() - start;
      if (elapsed >= maxMs) return false;
      if (Date.now() >= limite) return null;
      await dormir(Math.min(120, maxMs - elapsed, Math.max(1, limite - Date.now())));
    }
  };

  const decidir = async (
    token: string,
    jugador: PlayerInfo,
    turno: number,
    total: number,
  ): Promise<Decision> => {
    if (!campaignId) return { hacer: 'decir', texto: 'Sigo adelante.' };
    const [view, mensajes] = await Promise.all([
      api.get<CampaignView>(`/campaigns/${campaignId}`, token),
      obtenerMensajes(token),
    ]);
    const sistema = [
      'Eres un jugador automático de una mesa de Daggerheart. Recibes solo lo que ve el navegador: la vista pública de la partida y los últimos mensajes.',
      'Decide la siguiente jugada de tu personaje y responde SOLO con un objeto JSON válido, sin texto alrededor ni bloques de código.',
      'Formato: {"hacer":"decir"|"atacar"|"usar","texto"?:string,"arma"?:string,"objetivo"?:string,"carta"?:string}.',
      'Usa decir para hablar o actuar narrativamente; atacar para un ataque con arma (indica arma y objetivo visible); usar para una carta o acción de tu hoja (indica carta y, si hace falta, objetivo).',
      `Escribe en ${options.idioma === 'es' ? 'español neutro de Latinoamérica' : NOMBRE_IDIOMA[options.idioma]}, en primera persona y sin mencionar reglas ni números. No inventes nombres: usa los ids o nombres que aparecen en la vista.`,
    ].join('\n');
    const user = [
      `Turno ${turno} de ${total}. Tu personaje es ${jugador.characterName}.`,
      options.combate && turno === 1
        ? 'Esta es la primera jugada y debes pedir pelea: usa hacer "decir" con un texto que busque pelea.'
        : '',
      '',
      'Vista que ve el navegador:',
      JSON.stringify(view),
      '',
      'Últimos mensajes que ve el navegador:',
      JSON.stringify(mensajes),
      '',
      'Responde con el JSON de tu jugada.',
    ]
      .filter((line) => line !== '')
      .join('\n');
    const messages: ChatMessage[] = [
      { role: 'system', content: sistema },
      { role: 'user', content: user },
    ];
    const result = await llm.chat(messages, {
      temperature: 0.7,
      maxTokens: 400,
      effort: 'none',
      purpose: 'jugador',
    });
    const decision = parsearDecision(result.text ?? '');
    if (options.combate && turno === 1) {
      const pidePelea = /pele|fight|combat|atac|enfrent|desafi/i.test(decision.texto ?? '');
      if (decision.hacer !== 'decir' || !pidePelea) {
        return { hacer: 'decir', texto: 'Busco pelea con lo que acecha cerca.' };
      }
    }
    return decision;
  };

  const ejecutarDecision = async (
    token: string,
    jugador: PlayerInfo,
    decision: Decision,
    view: CampaignView,
  ): Promise<void> => {
    if (!campaignId) return;
    const id = campaignId;
    const cv = view.characters.find((entry) => entry.character.id === jugador.characterId);
    if (!cv) throw new Error('El personaje no está en la vista.');
    if (decision.hacer === 'atacar') {
      const vivos = view.scene.adversaries.filter(
        (adversary) => !adversary.defeated && adversary.health !== 'down',
      );
      const target = buscarPorNombre(
        decision.objetivo,
        vivos,
        (entry) => entry.name,
        (entry) => entry.id,
      ) ?? vivos[0];
      if (!target) {
        await api.post(`/campaigns/${id}/say`, token, {
          text: decision.texto ?? 'Busco un enemigo al que enfrentarme.',
          aside: false,
        });
        return;
      }
      const weapon = buscarPorNombre(
        decision.arma,
        cv.sheet.attacks,
        (entry) => entry.name,
        (entry) => entry.id,
      );
      try {
        await api.post(`/campaigns/${id}/attack`, token, {
          weaponId: weapon?.id ?? null,
          targets: [target.id],
        });
      } catch {
        await api.post(`/campaigns/${id}/say`, token, {
          text: decision.texto ?? 'Intento atacar y busco una abertura.',
          aside: false,
        });
      }
      return;
    }
    if (decision.hacer === 'usar') {
      const cartas = cv.character.cards
        .map((entry) => ({ id: entry.id, loadout: entry.loadout, def: content.ix.card(entry.id) }))
        .filter((entry) => Boolean(entry.def));
      const conAccion = cv.sheet.features.filter(
        (entry) => entry.origin === 'card' && (entry.feature.actions?.length ?? 0) > 0,
      );
      let carta = buscarPorNombre(
        decision.carta,
        cartas,
        (entry) => entry.def?.name ?? entry.id,
        (entry) => entry.id,
      );
      if (!carta && decision.carta) {
        const feature = buscarPorNombre(
          decision.carta,
          conAccion,
          (entry) => entry.sourceName || entry.feature.name,
          (entry) => entry.sourceId,
        );
        if (feature) {
          const found = cartas.find((entry) => entry.id === feature.sourceId);
          if (found) carta = found;
        }
      }
      if (!carta) {
        const firstAction = conAccion.find(
          (entry) => cartas.some((card) => card.id === entry.sourceId && card.loadout),
        );
        if (firstAction) {
          const found = cartas.find((entry) => entry.id === firstAction.sourceId);
          if (found) carta = found;
        }
      }
      const feature = carta
        ? conAccion.find((entry) => entry.sourceId === carta!.id)
        : undefined;
      const action = feature?.feature.actions?.[0];
      if (!carta || !feature || !action) {
        await api.post(`/campaigns/${id}/say`, token, {
          text: decision.texto ?? 'Recurro a lo que tengo a mano.',
          aside: false,
        });
        return;
      }
      const posibles = [
        ...view.scene.adversaries
          .filter((adversary) => !adversary.defeated && adversary.health !== 'down')
          .map((adversary) => ({ id: adversary.id, name: adversary.name })),
        ...view.characters.map((entry) => ({
          id: entry.character.id,
          name: entry.character.name,
        })),
      ];
      const target = buscarPorNombre(
        decision.objetivo,
        posibles,
        (entry) => entry.name,
        (entry) => entry.id,
      );
      try {
        await api.post(`/campaigns/${id}/use`, token, {
          sourceId: carta.id,
          actionId: action.id,
          targets: target ? [target.id] : [],
          scale: 1,
        });
      } catch {
        await api.post(`/campaigns/${id}/say`, token, {
          text: decision.texto ?? 'Improviso con lo que tengo.',
          aside: false,
        });
      }
      return;
    }
    await api.post(`/campaigns/${id}/say`, token, {
      text: decision.texto ?? 'Sigo adelante con cuidado.',
      aside: false,
    });
  };

  try {
    const creada = await api.post<CampaignView>('/campaigns', USUARIOS[0]!.token, {
      title: '',
      frame: options.marco,
      premise: options.idea,
      avoid: '',
      language: options.idioma,
    });
    campaignId = creada.id;
    const guardada = db.getCampaign(campaignId);
    if (guardada && guardada.language !== options.idioma) {
      guardada.language = options.idioma;
      db.saveCampaign(guardada);
    }

    if (options.personajes === 2) {
      await api.post('/join', USUARIOS[1]!.token, { code: creada.code });
    }
    const defaults = [options.personajes === 2 ? 'Guardián' : 'Guardián', 'Mago'];
    const clasesPedidas = options.clases.length > 0 ? options.clases : defaults;
    const claseIds: string[] = [];
    for (let i = 0; i < options.personajes; i += 1) {
      const query = clasesPedidas[i] ?? defaults[i] ?? defaults[0]!;
      claseIds.push(escogerClase(content, query));
    }
    players = [];
    for (let i = 0; i < options.personajes; i += 1) {
      const usuario = USUARIOS[i]!;
      const draft = borradorPersonaje(
        content,
        NOMBRES[i] ?? `Personaje ${i + 1}`,
        claseIds[i]!,
        i,
        options.semilla,
      );
      const creado = await api.post<{ character: Character }>(
        '/characters',
        usuario.token,
        draft,
      );
      await api.post(`/campaigns/${campaignId}/seat`, usuario.token, {
        characterId: creado.character.id,
      });
      players.push({
        token: usuario.token,
        user: usuario.user,
        characterId: creado.character.id,
        characterName: creado.character.name,
      });
    }

    const apertura: TurnStat = {
      index: 0,
      label: 'Apertura',
      actor: 'DJ',
      startAt: Date.now(),
      endAt: null,
      startSeq: campaignId ? db.lastSeq(campaignId) : 0,
      endSeq: null,
      startRecord: rec.records.length,
      endRecord: null,
      gmSpotlightSeen: false,
      combatSeen: false,
      closed: false,
      suggestionsOk: null,
    };
    turns.push(apertura);
    activeTurn = apertura;
    const antesDeIniciar = rec.records.length;
    await api.post(`/campaigns/${campaignId}/start`, USUARIOS[0]!.token);
    try {
      await esperarTurno(USUARIOS[0]!.token, apertura);
      const primerTurno = rec.records.findIndex(
        (record, index) => index >= antesDeIniciar && record.purpose === 'turno',
      );
      if (primerTurno >= 0) {
        apertura.startAt = rec.records[primerTurno]!.startedAt;
        apertura.startRecord = primerTurno;
      }
      finalizarTurno(apertura, true);
      apertura.suggestionsOk = await esperarSugerencias(USUARIOS[0]!.token, 60_000);
    } catch (error) {
      finalizarTurno(apertura, false);
      throw error;
    } finally {
      activeTurn = null;
    }

    const tablerosVistos = new Set<string>();
    for (let turno = 1; turno <= options.jugadas; turno += 1) {
      if (Date.now() >= limite) throw new EnsayoTimeout();
      const viewPrevia = await obtenerVista(USUARIOS[0]!.token);
      const vivos = new Set(
        viewPrevia.characters
          .filter((entry) => entry.character.status === 'alive')
          .map((entry) => entry.character.id),
      );
      const orden = players.length > 0 ? players : [];
      let jugador = orden[(turno - 1) % orden.length];
      if (!jugador) break;
      if (!vivos.has(jugador.characterId)) {
        const alternativa = orden.find((entry) => vivos.has(entry.characterId));
        if (!alternativa) {
          stopReason = 'No quedan personajes en pie.';
          break;
        }
        jugador = alternativa;
      }
      const turn: TurnStat = {
        index: turno,
        label: `Turno ${turno} — ${jugador.characterName}`,
        actor: jugador.characterName,
        startAt: Date.now(),
        endAt: null,
        startSeq: campaignId ? db.lastSeq(campaignId) : 0,
        endSeq: null,
        startRecord: rec.records.length,
        endRecord: null,
        gmSpotlightSeen: false,
        combatSeen: viewPrevia.scene.kind === 'combat',
        closed: false,
        suggestionsOk: null,
      };
      turns.push(turn);
      activeTurn = turn;
      try {
        const decision = await decidir(
          jugador.token,
          jugador,
          turno,
          options.jugadas,
        );
        const viewActual = await obtenerVista(USUARIOS[0]!.token);
        if (viewActual.scene.kind === 'combat') turn.combatSeen = true;
        if (viewActual.turn.spotlight === 'gm') turn.gmSpotlightSeen = true;
        await ejecutarDecision(jugador.token, jugador, decision, viewActual);
        const viewFinal = await esperarTurno(jugador.token, turn);
        if (viewFinal.scene.kind === 'combat') turn.combatSeen = true;
        turn.tablero = retrataTablero(viewFinal, tablerosVistos);
        finalizarTurno(turn, true);
        turn.suggestionsOk = await esperarSugerencias(jugador.token, 60_000);
        activeTurn = null;
        if (turn.suggestionsOk === null) {
          stopReason = 'Se agotó el tiempo esperando sugerencias.';
          break;
        }
      } catch (error) {
        finalizarTurno(turn, false);
        activeTurn = null;
        throw error;
      }
    }
  } catch (error) {
    if (activeTurn) finalizarTurno(activeTurn, false);
    activeTurn = null;
    if (error instanceof EnsayoTimeout) {
      stopReason = 'Cortado por tiempo.';
    } else if (error instanceof ApiError) {
      stopReason = redactar(`Error de la mesa (${error.status}): ${error.message}`);
    } else {
      stopReason = redactar(error instanceof Error ? error.message : String(error));
    }
  }

  if (campaignId) {
    try {
      mensajesFinales = db.listAllMessages(campaignId);
      campaignFinal = db.getCampaign(campaignId);
      personajes = campaignFinal ? db.listCharactersByCampaign(campaignId) : [];
    } catch (error) {
      stopReason = stopReason ?? redactar(error instanceof Error ? error.message : String(error));
    }
  }

  // Revisar también el último turno si quedó abierto o sin turno registrado.
  for (const turn of turns) {
    if (turn.endAt === null) finalizarTurno(turn, false);
  }
  if (campaignFinal && mensajesFinales.length > 0) {
    // Avisos que necesitan el documento final (notas ocultas, plan).
    const extra = construirAvisos(turns, rec, mensajesFinales, campaignFinal, personajes);
    warnings.push(...extra);
  }

  const informe = redactar(
    construirInforme({
      options,
      fecha,
      turns,
      rec,
      mensajes: mensajesFinales,
      personajes,
      campaign: campaignFinal,
      clases: personajes
        .map((pc) => `${pc.name} (${content.ix.cls(pc.classId)?.name ?? pc.classId})`)
        .join(', '),
      stopReason,
      warnings,
    }),
  );
  const dir = resolve(process.cwd(), 'datos', 'ensayos');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${fecha}-${options.marco.replace(/[^A-Za-z0-9_-]+/g, '-')}.md`);
  writeFileSync(file, informe, 'utf8');
  console.log(`Informe: ${file}`);
  if (stopReason) console.log(redactar(stopReason));
  if (warnings.length > 0) console.log(`Avisos automáticos: ${warnings.length}`);

  try {
    live.close();
    db.close();
  } catch {
    // Limpieza best-effort.
  }
  try {
    rmSync(tempDir, { recursive: true, force: true });
  } catch {
    // La carpeta temporal pudo quedar en uso.
  }
  process.exit(0);
}

let claveSecreta: string | null = null;

const esEjecutable =
  typeof process.argv[1] === 'string' &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (esEjecutable) {
  principal().catch((error: unknown) => {
    const raw = error instanceof Error ? error.message : String(error);
    const message =
      claveSecreta && claveSecreta.length > 0 ? raw.split(claveSecreta).join('[clave]') : raw;
    console.error(`No se pudo completar el ensayo: ${message}`);
    process.exit(1);
  });
}
