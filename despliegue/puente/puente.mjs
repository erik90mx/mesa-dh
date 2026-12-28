// Puente entre Open Game Master y Mesa DH. Lo carga el servidor del D&D con
// `node --import`: abre un socket Unix por el que DH lee los mismos ajustes y
// deja novedades y uso. Si algo falla aquí, el D&D sigue igual.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { isMainThread } from 'node:worker_threads';

// Lo único del entorno que sale de aquí. Jamás la llave que cifra la base.
const VARIABLES = `
  DEFAULT_TEXT_PROVIDER LOCAL_TEXT_MODEL OLLAMA_BASE_URL OPENROUTER_API_KEY OPENROUTER_MODEL
  OPENAI_COMPAT_BASE_URL OPENAI_COMPAT_MODEL OPENAI_COMPAT_API_KEY OPENAI_COMPAT_CONTEXT
  UTILITY_TEXT_PROVIDER UTILITY_TEXT_BASE_URL UTILITY_TEXT_MODEL UTILITY_TEXT_API_KEY
  OPENAI_API_KEY KOKORO_URL TTS_PROVIDER TTS_BASE_URL TTS_MODEL TTS_API_KEY TTS_VOICE
  OGM_ESFUERZO
`.trim().split(/\s+/);

const TOPE_CUERPO = 256 * 1024;
const AVISOS_POR_PERSONA = 200; // el mismo tope que pone el D&D

class Rechazo extends Error {
  constructor(estado, mensaje) {
    super(mensaje);
    this.estado = estado;
  }
}

const ahora = () => new Date().toISOString();
const corta = (valor, tope) => (typeof valor === 'string' ? valor.slice(0, tope) : '');
const cifra = (valor) => (Number.isFinite(valor) && valor > 0 ? valor : 0);

// ---------------------------------------------------------------- ajustes

/** Como `serverEnv` del D&D: manda el proceso y, si falta, el archivo, que se lee una vez. */
function entornoDelAnfitrion() {
  let archivo;
  return () => {
    archivo ??= leeArchivo();
    return Object.fromEntries(VARIABLES.map((n) => [n, process.env[n] || archivo[n]]));
  };
}

function leeArchivo() {
  const { ODM_ENV_FILE } = process.env;
  const ruta = ODM_ENV_FILE ? path.resolve(ODM_ENV_FILE) : path.join(process.cwd(), '.env.server');
  const valores = {};
  if (!fs.existsSync(ruta)) return valores;
  for (const linea of fs.readFileSync(ruta, 'utf8').split(/\r?\n/)) {
    const [, nombre, valor] = /^\s*([^#=\s][^=]*?)\s*=\s*(.*?)\s*$/.exec(linea) ?? [];
    if (nombre) valores[nombre] = /^(["']).*\1$/.test(valor) ? valor.slice(1, -1) : valor;
  }
  return valores;
}

function ajustes(base, env) {
  const fila = base.prepare("SELECT value_json FROM app_settings WHERE key = 'global_config'").get();
  let config = null;
  try {
    config = JSON.parse(fila?.value_json ?? 'null');
  } catch {
    // Una fila dañada cuenta como sin ajustes, igual que en el D&D.
  }
  return {
    version: 1,
    config,
    env: Object.fromEntries(
      VARIABLES.filter((n) => typeof env[n] === 'string' && env[n]).map((n) => [n, env[n]]),
    ),
    admins: base.prepare('SELECT id FROM users WHERE is_admin = 1').all().map((u) => u.id),
    bloqueos: base
      .prepare('SELECT user_id, blocked_user_id FROM user_blocks')
      .all()
      .map((b) => [b.user_id, b.blocked_user_id]),
  };
}

// ---------------------------------------------------------------- novedades y uso

/** Avisa a las pestañas abiertas de esa persona que vuelvan a leer su campana. */
function tocaCampana(bus, userId) {
  const oyentes = bus?.get(userId);
  for (const oyente of [...(oyentes ?? [])]) {
    try {
      oyente('event: notice\ndata: {}\n\n');
    } catch {
      oyentes.delete(oyente);
    }
  }
}

function ponAviso(base, bus, aviso) {
  const { userId, kind, body, href } = aviso ?? {};
  if (typeof userId !== 'string' || typeof body !== 'string' || !corta(kind, 40)) return 0;
  const tipo = corta(kind, 40);
  const partida = corta(aviso.campaignId, 120);
  if (!base.prepare('SELECT 1 FROM users WHERE id = ?').get(userId)) return 0;
  const repetido = base
    .prepare(
      `SELECT 1 FROM notifications
       WHERE user_id = ? AND kind = ? AND campaign_id = ? AND read_at IS NULL`,
    )
    .get(userId, tipo, partida);
  if (repetido) return 0;
  const enlace = /^\/(?!\/)/.test(href) ? corta(href, 300) : '';
  base
    .prepare(
      `INSERT INTO notifications (id, user_id, campaign_id, kind, body, created_at, href)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(randomUUID(), userId, partida, tipo, corta(body, 300), ahora(), enlace);
  base
    .prepare(
      `DELETE FROM notifications WHERE user_id = ? AND id NOT IN (
         SELECT id FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?)`,
    )
    .run(userId, userId, AVISOS_POR_PERSONA);
  tocaCampana(bus, userId);
  return 1;
}

function marcaVistos(base, bus, datos) {
  const userId = corta(datos?.userId, 120);
  const partida = corta(datos?.campaignId, 120).trim();
  if (!userId || !partida) throw new Rechazo(400, 'falta la persona o la partida');
  const { changes } = base
    .prepare(
      `UPDATE notifications SET read_at = ?
       WHERE user_id = ? AND campaign_id = ? AND read_at IS NULL`,
    )
    .run(ahora(), userId, partida);
  if (changes) tocaCampana(bus, userId);
  return Number(changes);
}

function anotaUso(base, evento) {
  const e = evento ?? {};
  if (e.kind !== 'text' && e.kind !== 'tts') return 0;
  const fila = {
    at: Number.isNaN(Date.parse(e.at)) ? ahora() : e.at,
    campaign_id: corta(e.campaignId, 120) || null,
    user_id: corta(e.userId, 120) || null,
    kind: e.kind,
    role: corta(e.role, 40),
    backend: corta(e.backend, 40),
    model: corta(e.model, 200),
    paid: e.paid ? 1 : 0,
    input_tokens: Math.round(cifra(e.inputTokens)),
    output_tokens: Math.round(cifra(e.outputTokens)),
    units: cifra(e.units),
    duration_ms: Math.round(cifra(e.durationMs)),
  };
  const columnas = Object.keys(fila);
  base
    .prepare(
      `INSERT INTO usage_events (${columnas.join(', ')})
       VALUES (${columnas.map(() => '?').join(', ')})`,
    )
    .run(...Object.values(fila));
  return 1;
}

// ---------------------------------------------------------------- peticiones

/** Suma lo que hizo `una` con cada elemento de la lista que trae el cuerpo. */
function cadaUno(datos, campo, tope, una) {
  const lista = datos?.[campo];
  if (!Array.isArray(lista) || lista.length > tope) throw new Rechazo(400, `${campo} inválidos`);
  return lista.reduce((total, elemento) => total + una(elemento), 0);
}

const RUTAS = new Map([
  ['GET /ajustes', ({ base, env }) => ajustes(base, env())],
  [
    'POST /avisos',
    ({ base, bus, datos }) => ({
      puestos: cadaUno(datos, 'avisos', 50, (aviso) => ponAviso(base, bus, aviso)),
    }),
  ],
  ['POST /avisos/vistos', ({ base, bus, datos }) => ({ vistos: marcaVistos(base, bus, datos) })],
  [
    'POST /uso',
    ({ base, datos }) => ({
      anotados: cadaUno(datos, 'eventos', 200, (evento) => anotaUso(base, evento)),
    }),
  ],
]);

async function leeDatos(req) {
  const trozos = [];
  let total = 0;
  for await (const trozo of req) {
    total += trozo.length;
    if (total <= TOPE_CUERPO) trozos.push(trozo);
  }
  if (total > TOPE_CUERPO) throw new Rechazo(413, 'cuerpo demasiado grande');
  try {
    return JSON.parse(Buffer.concat(trozos).toString('utf8'));
  } catch {
    throw new Rechazo(400, 'json inválido');
  }
}

/** El D&D abre su base con la primera petición que la usa: se le hace una barata. */
async function despiertaAlAnfitrion() {
  const url = `http://127.0.0.1:${process.env.PORT || 3000}/api/auth/providers`;
  const respuesta = await fetch(url, { signal: AbortSignal.timeout(2000) });
  await respuesta.body?.cancel();
}

/** Servidor sin escuchar todavía. Las opciones existen para probarlo fuera del D&D. */
export function creaPuente({
  dameBase = () => globalThis.__localRoleplayDb,
  dameBus = () => globalThis.__odmUserEventBus,
  env = entornoDelAnfitrion(),
  despierta = despiertaAlAnfitrion,
} = {}) {
  const contesta = async (req) => {
    const atiende = RUTAS.get(`${req.method} ${req.url}`);
    if (!atiende) throw new Rechazo(404, 'no encontrado');
    const datos = req.method === 'POST' ? await leeDatos(req) : null;
    if (!dameBase()) {
      try {
        await despierta();
      } catch {
        // Se vuelve a mirar de todos modos.
      }
    }
    const base = dameBase();
    if (!base) throw new Rechazo(503, 'sin base');
    return JSON.stringify(atiende({ base, bus: dameBus(), env, datos }));
  };
  const tipo = { 'content-type': 'application/json; charset=utf-8' };
  return http.createServer((req, res) => {
    contesta(req)
      .then((texto) => res.writeHead(200, tipo).end(texto))
      .catch((error) => {
        const propio = error instanceof Rechazo;
        const texto = JSON.stringify({ error: propio ? error.message : 'fallo' });
        res.writeHead(propio ? error.estado : 500, tipo).end(texto);
      })
      .catch(() => res.destroy());
  });
}

/** Abre el socket en `ruta`. Pase lo que pase, una sola línea de consola y el juego sigue. */
export function arranca(ruta) {
  let dicho = false;
  const di = (texto) => {
    if (!dicho) console.log(`[puente] ${texto}`);
    dicho = true;
  };
  const falla = () => di('no se pudo abrir: el juego sigue igual');
  try {
    const previo = fs.lstatSync(ruta, { throwIfNoEntry: false });
    if (previo && !previo.isSocket()) throw new Error('ahí hay otra cosa');
    if (previo) fs.unlinkSync(ruta); // quedó de un arranque anterior
    const servidor = creaPuente();
    servidor.on('error', falla);
    servidor.listen(ruta, () => {
      try {
        fs.chmodSync(ruta, 0o600);
        di('listo');
      } catch {
        falla();
        servidor.close();
      }
    });
    servidor.unref();
    return servidor;
  } catch {
    falla();
    return undefined;
  }
}

if (isMainThread && process.env.ODM_PUENTE && process.argv[1]?.endsWith('server.js')) {
  arranca(process.env.ODM_PUENTE);
}
