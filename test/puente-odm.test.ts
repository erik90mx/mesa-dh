import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, describe, expect, test, vi } from 'vitest';

type Oyente = (texto: string) => void;
type OpcionesPuente = {
  dameBase?: () => DatabaseSync | null | undefined;
  dameBus?: () => Map<string, Set<Oyente>> | undefined;
  env?: () => Record<string, string | undefined>;
  despierta?: () => unknown;
};
type Fila = Record<string, unknown>;
type ValorSql = string | number | null;
type RespuestaHttp = { status: number | undefined; texto: string; json: unknown };

const RUTA_PUENTE = fileURLToPath(new URL('../despliegue/puente/puente.mjs', import.meta.url));
const RUTA_MODULO = pathToFileURL(RUTA_PUENTE).href;
const { creaPuente, arranca } = (await import(RUTA_MODULO)) as {
  creaPuente: (opciones?: OpcionesPuente) => http.Server;
  arranca: (ruta: string) => http.Server | undefined;
};

const CADENA_AVISO = 'event: notice\ndata: {}\n\n';
const lineaListo = '[puente] listo';
const lineaFallo = '[puente] no se pudo abrir: el juego sigue igual';

const limpiezas: Array<() => unknown> = [];

afterEach(async () => {
  for (const limpiar of limpiezas.splice(0).reverse()) {
    try {
      await limpiar();
    } catch {
      // la limpieza no debe tapar el resultado de la prueba
    }
  }
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function creaCarpeta(): string {
  const dir = fs.mkdtempSync(path.join(tmpdir(), 'puente-odm-'));
  limpiezas.push(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function creaBanco(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE app_settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT NOT NULL, is_admin INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE user_blocks (user_id TEXT NOT NULL, blocked_user_id TEXT NOT NULL);
    CREATE TABLE notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      campaign_id TEXT NOT NULL DEFAULT '',
      kind TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL,
      read_at TEXT,
      href TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE usage_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at TEXT NOT NULL,
      campaign_id TEXT,
      user_id TEXT,
      kind TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT '',
      backend TEXT NOT NULL DEFAULT '',
      model TEXT NOT NULL DEFAULT '',
      paid INTEGER NOT NULL DEFAULT 0,
      input_tokens INTEGER NOT NULL DEFAULT 0,
      output_tokens INTEGER NOT NULL DEFAULT 0,
      units REAL NOT NULL DEFAULT 0,
      duration_ms INTEGER NOT NULL DEFAULT 0
    );
  `);
  limpiezas.push(() => db.close());
  return db;
}

function inserta(db: DatabaseSync, tabla: string, columnas: string[], valores: ValorSql[]): void {
  const marcas = columnas.map(() => '?').join(', ');
  const sql = `INSERT INTO ${tabla} (${columnas.join(', ')}) VALUES (${marcas})`;
  db.prepare(sql).run(...valores);
}

function meteUsuario(db: DatabaseSync, id: string, admin = 0): void {
  inserta(db, 'users', ['id', 'username', 'is_admin'], [id, id, admin]);
}

function meteAviso(
  db: DatabaseSync,
  datos: {
    id: string;
    userId: string;
    campaignId: string;
    kind: string;
    body: string;
    createdAt: string;
    readAt?: string | null;
    href?: string;
  },
): void {
  inserta(
    db,
    'notifications',
    ['id', 'user_id', 'campaign_id', 'kind', 'body', 'created_at', 'read_at', 'href'],
    [
      datos.id,
      datos.userId,
      datos.campaignId,
      datos.kind,
      datos.body,
      datos.createdAt,
      datos.readAt ?? null,
      datos.href ?? '',
    ],
  );
}

function todas(db: DatabaseSync, sql: string, ...parametros: ValorSql[]): Fila[] {
  return db.prepare(sql).all(...parametros) as Fila[];
}

function una(db: DatabaseSync, sql: string, ...parametros: ValorSql[]): Fila | undefined {
  return db.prepare(sql).get(...parametros) as Fila | undefined;
}

function peticion(
  socketPath: string,
  metodo: string,
  ruta: string,
  cuerpo?: unknown,
): Promise<RespuestaHttp> {
  return new Promise((resolve, reject) => {
    let datos: Buffer | null = null;
    if (cuerpo !== undefined) {
      if (Buffer.isBuffer(cuerpo)) {
        datos = cuerpo;
      } else if (typeof cuerpo === 'string') {
        datos = Buffer.from(cuerpo, 'utf8');
      } else {
        datos = Buffer.from(JSON.stringify(cuerpo), 'utf8');
      }
    }
    const cabeceras: Record<string, string | number> = {};
    if (datos) {
      cabeceras['content-type'] = 'application/json';
      cabeceras['content-length'] = datos.length;
    }
    const req = http.request(
      { socketPath, path: ruta, method: metodo, headers: cabeceras },
      (res) => {
        const partes: Buffer[] = [];
        res.on('data', (parte) => {
          partes.push(Buffer.isBuffer(parte) ? parte : Buffer.from(parte));
        });
        res.on('end', () => {
          const texto = Buffer.concat(partes).toString('utf8');
          let json: unknown = null;
          try {
            json = texto ? JSON.parse(texto) : null;
          } catch {
            json = null;
          }
          resolve({ status: res.statusCode, texto, json });
        });
      },
    );
    req.on('error', reject);
    if (datos) {
      req.write(datos);
    }
    req.end();
  });
}

function objeto(respuesta: RespuestaHttp): Record<string, unknown> {
  return (respuesta.json || {}) as Record<string, unknown>;
}

async function abrePuente(opciones: OpcionesPuente = {}) {
  const dir = creaCarpeta();
  const socketPath = path.join(dir, 'puente.sock');
  const server = creaPuente(opciones);
  await new Promise<void>((resolve, reject) => {
    const fallo = (error: Error) => reject(error);
    server.once('error', fallo);
    server.listen(socketPath, () => {
      server.off('error', fallo);
      resolve();
    });
  });
  limpiezas.push(
    () =>
      new Promise<void>((resolve) => {
        if (!server.listening) {
          resolve();
          return;
        }
        server.close(() => resolve());
      }),
  );
  return { server, socketPath };
}

function espera(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function esperaHasta(condicion: () => boolean, topeMs = 2000): Promise<void> {
  const fin = Date.now() + topeMs;
  while (!condicion()) {
    if (Date.now() > fin) {
      throw new Error('tiempo agotado esperando la condición');
    }
    await espera(10);
  }
}

function guardaEnv(): Map<string, string> {
  const salida = new Map<string, string>();
  for (const [clave, valor] of Object.entries(process.env)) {
    if (valor !== undefined) {
      salida.set(clave, valor);
    }
  }
  return salida;
}

function restauraEnv(original: Map<string, string>): void {
  for (const clave of Object.keys(process.env)) {
    if (!original.has(clave)) {
      delete process.env[clave];
    }
  }
  for (const [clave, valor] of original) {
    process.env[clave] = valor;
  }
}

describe('ajustes y entorno', () => {
  test('GET /ajustes da config cruda, admins, bloqueos y solo variables permitidas', async () => {
    const db = creaBanco();
    meteUsuario(db, 'ana', 1);
    meteUsuario(db, 'beto', 0);
    inserta(db, 'user_blocks', ['user_id', 'blocked_user_id'], ['ana', 'beto']);
    const config = { serverName: 'Casa', anidado: { x: 1 } };
    inserta(
      db,
      'app_settings',
      ['key', 'value_json', 'updated_at'],
      ['global_config', JSON.stringify(config), new Date().toISOString()],
    );
    const suelto = creaPuente({ dameBase: () => db, env: () => ({}) });
    expect(suelto.listening).toBe(false);
    const { socketPath } = await abrePuente({
      dameBase: () => db,
      env: () => ({
        DEFAULT_TEXT_PROVIDER: 'local',
        KOKORO_URL: '',
        DB_ENCRYPTION_KEY: 'secreto-que-no-sale',
        OTRA_VARIABLE: 'tampoco',
      }),
    });

    const respuesta = await peticion(socketPath, 'GET', '/ajustes');
    expect(respuesta.status).toBe(200);
    expect(respuesta.json).toEqual({
      version: 1,
      config,
      env: { DEFAULT_TEXT_PROVIDER: 'local' },
      admins: ['ana'],
      bloqueos: [['ana', 'beto']],
    });
    expect(respuesta.texto).not.toContain('secreto-que-no-sale');
    expect(respuesta.texto).not.toContain('OTRA_VARIABLE');

    db.prepare("DELETE FROM app_settings WHERE key = 'global_config'").run();
    const vacio = await peticion(socketPath, 'GET', '/ajustes');
    expect(vacio.status).toBe(200);
    expect(objeto(vacio).config).toBeNull();
  });

  test('el entorno por defecto lee process.env y completa con ODM_ENV_FILE', async () => {
    const original = guardaEnv();
    const dir = creaCarpeta();
    const archivo = path.join(dir, 'entorno.prueba');
    fs.writeFileSync(
      archivo,
      [
        '# comentario completo',
        'DEFAULT_TEXT_PROVIDER="del-archivo"',
        "OPENROUTER_MODEL='modelo con espacios'",
        'OPENAI_API_KEY = clave=con=iguales ',
        'DB_ENCRYPTION_KEY=secreta-del-archivo',
        'VARIABLE_AJENA=fuera-de-la-lista',
      ].join('\n'),
    );
    try {
      process.env.ODM_ENV_FILE = archivo;
      process.env.DEFAULT_TEXT_PROVIDER = 'del-proceso';
      process.env.OPENROUTER_MODEL = '';
      delete process.env.OPENAI_API_KEY;
      process.env.DB_ENCRYPTION_KEY = 'secreta-del-proceso';
      const db = creaBanco();
      const { socketPath } = await abrePuente({ dameBase: () => db });
      const respuesta = await peticion(socketPath, 'GET', '/ajustes');
      expect(respuesta.status).toBe(200);
      const env = objeto(respuesta).env as Record<string, string>;
      expect(env.DEFAULT_TEXT_PROVIDER).toBe('del-proceso');
      expect(env.OPENROUTER_MODEL).toBe('modelo con espacios');
      expect(env.OPENAI_API_KEY).toBe('clave=con=iguales');
      expect(env.DB_ENCRYPTION_KEY).toBeUndefined();
      expect(env.VARIABLE_AJENA).toBeUndefined();
      expect(env.ODM_ENV_FILE).toBeUndefined();
      expect(respuesta.texto).not.toContain('secreta-del-archivo');
      expect(respuesta.texto).not.toContain('secreta-del-proceso');
    } finally {
      restauraEnv(original);
    }
  });

  test('el entorno por defecto también lee .env.server del directorio actual', async () => {
    const original = guardaEnv();
    const dir = creaCarpeta();
    const anterior = process.cwd();
    try {
      fs.writeFileSync(path.join(dir, '.env.server'), 'KOKORO_URL=http://kokoro.local\n');
      delete process.env.ODM_ENV_FILE;
      delete process.env.KOKORO_URL;
      process.chdir(dir);
      const db = creaBanco();
      const { socketPath } = await abrePuente({ dameBase: () => db });
      const respuesta = await peticion(socketPath, 'GET', '/ajustes');
      expect(respuesta.status).toBe(200);
      const env = objeto(respuesta).env as Record<string, string>;
      expect(env.KOKORO_URL).toBe('http://kokoro.local');
    } finally {
      process.chdir(anterior);
      restauraEnv(original);
    }
  });
});

describe('base y errores HTTP', () => {
  test('sin base llama una vez a despierta y vuelve a mirar antes de contestar', async () => {
    const db = creaBanco();
    let base: DatabaseSync | null = null;
    let llamadas = 0;
    const listo = await abrePuente({
      dameBase: () => base,
      despierta: () => {
        llamadas += 1;
        base = db;
      },
      env: () => ({}),
    });
    const respuesta = await peticion(listo.socketPath, 'GET', '/ajustes');
    expect(respuesta.status).toBe(200);
    expect(llamadas).toBe(1);

    let llamadasSinBase = 0;
    const sinBase = await abrePuente({
      dameBase: () => null,
      despierta: () => {
        llamadasSinBase += 1;
      },
      env: () => ({}),
    });
    const primera = await peticion(sinBase.socketPath, 'GET', '/ajustes');
    expect(primera.status).toBe(503);
    expect(typeof objeto(primera).error).toBe('string');
    expect(llamadasSinBase).toBe(1);
    const segunda = await peticion(sinBase.socketPath, 'POST', '/uso', { eventos: [] });
    expect(segunda.status).toBe(503);
    expect(llamadasSinBase).toBe(2);
  });

  test('despierta por omisión consulta el puerto del proceso', async () => {
    const original = guardaEnv();
    const espia = vi.fn(async (_url: unknown, _init?: RequestInit) => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', espia);
    try {
      process.env.PORT = '4321';
      const { socketPath } = await abrePuente({ dameBase: () => null, env: () => ({}) });
      const respuesta = await peticion(socketPath, 'GET', '/ajustes');
      expect(respuesta.status).toBe(503);
      expect(espia).toHaveBeenCalledTimes(1);
      expect(String(espia.mock.calls[0]?.[0])).toBe('http://127.0.0.1:4321/api/auth/providers');
      expect(espia.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
    } finally {
      restauraEnv(original);
    }
  });

  test('ruta o método ajenos dan 404, JSON inválido 400 y cuerpo grande 413', async () => {
    const db = creaBanco();
    const { socketPath } = await abrePuente({ dameBase: () => db, env: () => ({}) });
    expect((await peticion(socketPath, 'GET', '/otra')).status).toBe(404);
    expect((await peticion(socketPath, 'POST', '/ajustes', {})).status).toBe(404);
    expect((await peticion(socketPath, 'GET', '/avisos')).status).toBe(404);
    expect((await peticion(socketPath, 'POST', '/uso', '{roto')).status).toBe(400);
    const grande = JSON.stringify({ eventos: [], relleno: 'x'.repeat(256 * 1024 + 20) });
    expect((await peticion(socketPath, 'POST', '/uso', grande)).status).toBe(413);
  });

  test('cualquier excepción da 500 con solo el error de fallo', async () => {
    const baseRota = {
      prepare: () => {
        throw new Error('detalle interno DB_ENCRYPTION_KEY=no-sale');
      },
    } as unknown as DatabaseSync;
    const { socketPath } = await abrePuente({ dameBase: () => baseRota, env: () => ({}) });
    const respuesta = await peticion(socketPath, 'GET', '/ajustes');
    expect(respuesta.status).toBe(500);
    expect(respuesta.json).toEqual({ error: 'fallo' });
    expect(respuesta.texto).not.toContain('no-sale');
    expect(respuesta.texto).not.toContain('detalle interno');
  });

  test('creaPuente usa los globales del anfitrión por omisión', async () => {
    const db = creaBanco();
    meteUsuario(db, 'u1');
    const bus = new Map<string, Set<Oyente>>();
    const recibidos: string[] = [];
    bus.set('u1', new Set([(texto) => recibidos.push(texto)]));
    const globales = globalThis as Record<string, unknown>;
    const anteriorDb = globales.__localRoleplayDb;
    const anteriorBus = globales.__odmUserEventBus;
    try {
      globales.__localRoleplayDb = db;
      globales.__odmUserEventBus = bus;
      const { socketPath } = await abrePuente();
      const respuesta = await peticion(socketPath, 'POST', '/avisos', {
        avisos: [{ userId: 'u1', kind: 'hola', body: 'buenas' }],
      });
      expect(respuesta.status).toBe(200);
      expect(objeto(respuesta).puestos).toBe(1);
      expect(recibidos).toEqual([CADENA_AVISO]);
    } finally {
      if (anteriorDb === undefined) delete globales.__localRoleplayDb;
      else globales.__localRoleplayDb = anteriorDb;
      if (anteriorBus === undefined) delete globales.__odmUserEventBus;
      else globales.__odmUserEventBus = anteriorBus;
    }
  });
});

describe('avisos', () => {
  test('inserta, deduplica sin leer, ignora malos y toca la campana', async () => {
    const db = creaBanco();
    meteUsuario(db, 'u1');
    meteUsuario(db, 'u2');
    const bus = new Map<string, Set<Oyente>>();
    const recibidos: string[] = [];
    const bueno: Oyente = (texto) => recibidos.push(texto);
    const malo: Oyente = () => {
      throw new Error('oyente roto');
    };
    const oyentesU1 = new Set<Oyente>([bueno, malo]);
    bus.set('u1', oyentesU1);
    bus.set('u2', new Set([(texto) => recibidos.push('u2:' + texto)]));
    const { socketPath } = await abrePuente({
      dameBase: () => db,
      dameBus: () => bus,
      env: () => ({}),
    });
    const respuesta = await peticion(socketPath, 'POST', '/avisos', {
      avisos: [
        { userId: 'u1', kind: 'k', body: 'hola', href: '/ruta', campaignId: 'c1' },
        { userId: 'u1', kind: 'k', body: 'repetido', campaignId: 'c1' },
        { userId: 'u1', kind: 'k', body: 'otra campaña', campaignId: 'c2' },
        { userId: 'u1', kind: 'otra', body: 'misma campaña', campaignId: 'c1' },
        { userId: 'u1', kind: 'sin-camp', body: 'nulo' },
        { userId: 'u1', kind: 'sin-camp', body: 'nulo repetido' },
        { userId: 'no-existe', kind: 'k', body: 'nadie' },
        null,
        { userId: 'u1', kind: 'mal', body: 42 },
        { userId: 'u2', kind: 'aviso', body: 'para u2', href: '//malo', campaignId: '' },
      ],
    });
    expect(respuesta.status).toBe(200);
    expect(respuesta.json).toEqual({ puestos: 5 });
    const filas = todas(db, 'SELECT * FROM notifications ORDER BY created_at, rowid');
    expect(filas).toHaveLength(5);
    const primero = filas.find((fila) => fila.campaign_id === 'c1' && fila.kind === 'k');
    expect(primero).toMatchObject({
      user_id: 'u1',
      campaign_id: 'c1',
      kind: 'k',
      body: 'hola',
      href: '/ruta',
      read_at: null,
    });
    expect(String(primero?.id)).toMatch(/^[0-9a-f-]{36}$/);
    expect(Number.isNaN(Date.parse(String(primero?.created_at)))).toBe(false);
    const deU2 = filas.find((fila) => fila.user_id === 'u2');
    expect(deU2).toMatchObject({ campaign_id: '', href: '' });
    const sinCamp = filas.filter((fila) => fila.kind === 'sin-camp');
    expect(sinCamp).toHaveLength(1);
    expect(sinCamp[0]?.campaign_id).toBe('');
    expect(recibidos.filter((texto) => texto === CADENA_AVISO)).toHaveLength(4);
    expect(recibidos.filter((texto) => texto === 'u2:' + CADENA_AVISO)).toHaveLength(1);
    expect(oyentesU1.has(malo)).toBe(false);
    expect(oyentesU1.has(bueno)).toBe(true);

    db.prepare(
      "UPDATE notifications SET read_at = ? WHERE user_id = 'u1' AND kind = 'k' AND campaign_id = 'c1'",
    ).run(new Date().toISOString());
    const leido = await peticion(socketPath, 'POST', '/avisos', {
      avisos: [{ userId: 'u1', kind: 'k', body: 'de nuevo', campaignId: 'c1' }],
    });
    expect(leido.json).toEqual({ puestos: 1 });
    const repetido = await peticion(socketPath, 'POST', '/avisos', {
      avisos: [{ userId: 'u1', kind: 'k', body: 'otra vez', campaignId: 'c1' }],
    });
    expect(repetido.json).toEqual({ puestos: 0 });
  });

  test('recorta kind, body y href, y solo acepta href local', async () => {
    const db = creaBanco();
    meteUsuario(db, 'u1');
    const { socketPath } = await abrePuente({
      dameBase: () => db,
      dameBus: () => undefined,
      env: () => ({}),
    });
    const respuesta = await peticion(socketPath, 'POST', '/avisos', {
      avisos: [
        {
          userId: 'u1',
          kind: 'k'.repeat(50),
          body: 'b'.repeat(400),
          href: '/' + 'h'.repeat(400),
          campaignId: 'c1',
        },
        { userId: 'u1', kind: 'x', body: 'y', href: 'https://malo', campaignId: 'c1' },
        { userId: 'u1', kind: 'z', body: 'y', href: '//malo', campaignId: 'c1' },
        { userId: 'u1', kind: 'w', body: 'y', href: 'relativo', campaignId: 'c1' },
      ],
    });
    expect(respuesta.status).toBe(200);
    expect(respuesta.json).toEqual({ puestos: 4 });
    const filas = todas(db, 'SELECT * FROM notifications');
    const larga = filas.find((fila) => String(fila.kind).startsWith('kkkk'));
    expect(String(larga?.kind)).toHaveLength(40);
    expect(String(larga?.body)).toHaveLength(300);
    expect(String(larga?.href)).toHaveLength(300);
    expect(String(larga?.href).startsWith('/')).toBe(true);
    for (const kind of ['x', 'z', 'w']) {
      const fila = filas.find((entrada) => entrada.kind === kind);
      expect(fila?.href).toBe('');
    }
  });

  test('deja solo los 200 avisos más nuevos de cada persona', async () => {
    const db = creaBanco();
    meteUsuario(db, 'u3');
    meteUsuario(db, 'u4');
    for (let i = 0; i < 205; i += 1) {
      meteAviso(db, {
        id: `old-${i}`,
        userId: 'u3',
        campaignId: '',
        kind: 'viejo',
        body: `aviso ${i}`,
        createdAt: new Date(Date.UTC(2020, 0, 1, 0, 0, i)).toISOString(),
      });
    }
    meteAviso(db, {
      id: 'u4-old',
      userId: 'u4',
      campaignId: '',
      kind: 'viejo',
      body: 'se queda',
      createdAt: '2019-01-01T00:00:00.000Z',
    });
    const { socketPath } = await abrePuente({ dameBase: () => db, env: () => ({}) });
    const respuesta = await peticion(socketPath, 'POST', '/avisos', {
      avisos: [{ userId: 'u3', kind: 'nuevo', body: 'el más nuevo' }],
    });
    expect(respuesta.json).toEqual({ puestos: 1 });
    const deU3 = todas(db, "SELECT * FROM notifications WHERE user_id = 'u3'");
    expect(deU3).toHaveLength(200);
    expect(deU3.some((fila) => fila.id === 'old-5')).toBe(false);
    expect(deU3.some((fila) => fila.id === 'old-6')).toBe(true);
    expect(deU3.some((fila) => fila.id === 'old-204')).toBe(true);
    expect(deU3.some((fila) => fila.kind === 'nuevo')).toBe(true);
    expect(una(db, "SELECT id FROM notifications WHERE id = 'u4-old'")).toBeDefined();
  });

  test('rechaza más de 50 avisos sin insertar ninguno', async () => {
    const db = creaBanco();
    meteUsuario(db, 'u1');
    const { socketPath } = await abrePuente({ dameBase: () => db, env: () => ({}) });
    const avisos = Array.from({ length: 51 }, (_, i) => ({
      userId: 'u1',
      kind: `k${i}`,
      body: 'x',
    }));
    const respuesta = await peticion(socketPath, 'POST', '/avisos', { avisos });
    expect(respuesta.status).toBe(400);
    expect(todas(db, 'SELECT * FROM notifications')).toHaveLength(0);
  });
});

describe('avisos vistos', () => {
  test('marca solo los no leídos del par, avisa si cambió y rechaza campaña vacía', async () => {
    const db = creaBanco();
    meteUsuario(db, 'u1');
    meteUsuario(db, 'u2');
    meteAviso(db, {
      id: 'a1',
      userId: 'u1',
      campaignId: 'c1',
      kind: 'k',
      body: 'uno',
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    meteAviso(db, {
      id: 'a2',
      userId: 'u1',
      campaignId: 'c1',
      kind: 'k',
      body: 'dos',
      createdAt: '2026-01-02T00:00:00.000Z',
    });
    meteAviso(db, {
      id: 'a3',
      userId: 'u1',
      campaignId: 'c1',
      kind: 'k',
      body: 'ya leído',
      createdAt: '2025-12-31T00:00:00.000Z',
      readAt: 'ayer',
    });
    meteAviso(db, {
      id: 'b1',
      userId: 'u1',
      campaignId: 'c2',
      kind: 'k',
      body: 'otra',
      createdAt: '2026-01-03T00:00:00.000Z',
    });
    meteAviso(db, {
      id: 'd1',
      userId: 'u2',
      campaignId: 'c1',
      kind: 'k',
      body: 'ajeno',
      createdAt: '2026-01-04T00:00:00.000Z',
    });
    const recibidos: string[] = [];
    const bus = new Map<string, Set<Oyente>>([
      ['u1', new Set([(texto) => recibidos.push(texto)])],
    ]);
    const { socketPath } = await abrePuente({
      dameBase: () => db,
      dameBus: () => bus,
      env: () => ({}),
    });
    const respuesta = await peticion(socketPath, 'POST', '/avisos/vistos', {
      userId: 'u1',
      campaignId: 'c1',
    });
    expect(respuesta.status).toBe(200);
    expect(respuesta.json).toEqual({ vistos: 2 });
    expect(una(db, "SELECT read_at FROM notifications WHERE id = 'a1'")?.read_at).not.toBeNull();
    expect(una(db, "SELECT read_at FROM notifications WHERE id = 'a2'")?.read_at).not.toBeNull();
    expect(una(db, "SELECT read_at FROM notifications WHERE id = 'a3'")?.read_at).toBe('ayer');
    expect(una(db, "SELECT read_at FROM notifications WHERE id = 'b1'")?.read_at).toBeNull();
    expect(una(db, "SELECT read_at FROM notifications WHERE id = 'd1'")?.read_at).toBeNull();
    expect(recibidos).toEqual([CADENA_AVISO]);

    const otraVez = await peticion(socketPath, 'POST', '/avisos/vistos', {
      userId: 'u1',
      campaignId: 'c1',
    });
    expect(otraVez.json).toEqual({ vistos: 0 });
    expect(recibidos).toHaveLength(1);

    expect(
      (await peticion(socketPath, 'POST', '/avisos/vistos', { userId: 'u1', campaignId: '' })).status,
    ).toBe(400);
    expect((await peticion(socketPath, 'POST', '/avisos/vistos', { userId: 'u1' })).status).toBe(400);
    expect(
      (await peticion(socketPath, 'POST', '/avisos/vistos', { userId: 'u1', campaignId: null })).status,
    ).toBe(400);
  });
});

describe('uso', () => {
  test('inserta eventos válidos y normaliza campos, números y fechas', async () => {
    const db = creaBanco();
    const { socketPath } = await abrePuente({ dameBase: () => db, env: () => ({}) });
    const valida = '2026-02-03T04:05:06.000Z';
    const antes = Date.now();
    const respuesta = await peticion(socketPath, 'POST', '/uso', {
      eventos: [
        {
          at: valida,
          campaignId: 'c1',
          userId: 'u1',
          kind: 'text',
          role: 'r'.repeat(60),
          backend: 'b'.repeat(60),
          model: 'm'.repeat(300),
          paid: true,
          inputTokens: 12,
          outputTokens: 34,
          units: 1.5,
          durationMs: 90,
        },
        {
          at: 'no-es-fecha',
          campaignId: '',
          userId: '',
          kind: 'tts',
          role: 3,
          backend: null,
          model: undefined,
          paid: false,
          inputTokens: -5,
          outputTokens: 0,
          units: -2.5,
          durationMs: -1,
        },
        { kind: 'image', body: 'ignorado' },
        {},
        { at: valida, kind: 'tts' },
      ],
    });
    const despues = Date.now();
    expect(respuesta.status).toBe(200);
    expect(respuesta.json).toEqual({ anotados: 3 });
    const filas = todas(db, 'SELECT * FROM usage_events ORDER BY id');
    expect(filas).toHaveLength(3);
    expect(filas[0]).toMatchObject({
      at: valida,
      campaign_id: 'c1',
      user_id: 'u1',
      kind: 'text',
      paid: 1,
      input_tokens: 12,
      output_tokens: 34,
      units: 1.5,
      duration_ms: 90,
    });
    expect(String(filas[0]?.role)).toHaveLength(40);
    expect(String(filas[0]?.backend)).toHaveLength(40);
    expect(String(filas[0]?.model)).toHaveLength(200);
    expect(filas[1]).toMatchObject({
      campaign_id: null,
      user_id: null,
      kind: 'tts',
      role: '',
      backend: '',
      model: '',
      paid: 0,
      input_tokens: 0,
      output_tokens: 0,
      units: 0,
      duration_ms: 0,
    });
    const fechaMala = Date.parse(String(filas[1]?.at));
    expect(Number.isNaN(fechaMala)).toBe(false);
    expect(fechaMala).toBeGreaterThanOrEqual(antes);
    expect(fechaMala).toBeLessThanOrEqual(despues);
    expect(filas[2]).toMatchObject({
      at: valida,
      campaign_id: null,
      user_id: null,
      kind: 'tts',
      role: '',
      backend: '',
      model: '',
      paid: 0,
      input_tokens: 0,
      output_tokens: 0,
      units: 0,
      duration_ms: 0,
    });

    const infinito = `{"eventos":[{"kind":"text","at":"${valida}","inputTokens":1e999,"outputTokens":-1e999,"units":1e999,"durationMs":-1e999}]}`;
    const respuestaInfinito = await peticion(socketPath, 'POST', '/uso', infinito);
    expect(respuestaInfinito.status).toBe(200);
    expect(respuestaInfinito.json).toEqual({ anotados: 1 });
    const ultima = una(db, 'SELECT * FROM usage_events ORDER BY id DESC LIMIT 1');
    expect(ultima).toMatchObject({
      input_tokens: 0,
      output_tokens: 0,
      units: 0,
      duration_ms: 0,
    });

    const muchos = Array.from({ length: 201 }, () => ({ kind: 'text' }));
    expect((await peticion(socketPath, 'POST', '/uso', { eventos: muchos })).status).toBe(400);
    expect(todas(db, 'SELECT * FROM usage_events')).toHaveLength(4);
  });
});

describe('arranque', () => {
  test('arranca reemplaza un socket viejo, ajusta permisos y avisa una vez', async () => {
    const dir = creaCarpeta();
    const socketPath = path.join(dir, 'puente.sock');
    const codigo = `import net from 'node:net'; const s = net.createServer(); s.listen(${JSON.stringify(socketPath)}, () => process.kill(process.pid, 'SIGKILL'));`;
    spawnSync(process.execPath, ['--input-type=module', '-e', codigo], { encoding: 'utf8' });
    expect(fs.lstatSync(socketPath).isSocket()).toBe(true);
    const espia = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const server = arranca(socketPath);
    if (server) {
      limpiezas.push(
        () =>
          new Promise<void>((resolve) => {
            if (!server.listening) {
              resolve();
              return;
            }
            server.close(() => resolve());
          }),
      );
    }
    await esperaHasta(() => Boolean(server?.listening) && espia.mock.calls.length > 0);
    expect(fs.lstatSync(socketPath).isSocket()).toBe(true);
    expect(fs.statSync(socketPath).mode & 0o777).toBe(0o600);
    expect(espia).toHaveBeenCalledTimes(1);
    expect(espia).toHaveBeenCalledWith(lineaListo);
    const respuesta = await peticion(socketPath, 'GET', '/ajustes');
    expect(respuesta.status).toBe(503);
  });

  test('arranca no toca ni borra un archivo normal en la ruta', () => {
    const dir = creaCarpeta();
    const ruta = path.join(dir, 'archivo.txt');
    fs.writeFileSync(ruta, 'contenido importante');
    const espia = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const server = arranca(ruta);
    expect(server).toBeUndefined();
    expect(fs.readFileSync(ruta, 'utf8')).toBe('contenido importante');
    expect(fs.lstatSync(ruta).isFile()).toBe(true);
    expect(espia).toHaveBeenCalledTimes(1);
    expect(espia).toHaveBeenCalledWith(lineaFallo);
  });

  test('arranca avisa una vez si la ruta es imposible', async () => {
    const dir = creaCarpeta();
    const ruta = path.join(dir, 'no-existe', 'puente.sock');
    const espia = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const server = arranca(ruta);
    await esperaHasta(() => espia.mock.calls.length > 0);
    await espera(30);
    expect(espia).toHaveBeenCalledTimes(1);
    expect(espia).toHaveBeenCalledWith(lineaFallo);
    if (server?.listening) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    } else {
      try {
        server?.close();
      } catch {
        // no llegó a escuchar
      }
    }
  });

  test('cargar el módulo sin ODM_PUENTE no abre nada', () => {
    const dir = creaCarpeta();
    const guion = path.join(dir, 'server.js');
    fs.writeFileSync(guion, "console.log('anfitrion-ok');\n");
    const env: NodeJS.ProcessEnv = { ...process.env };
    delete env.ODM_PUENTE;
    const resultado = spawnSync(process.execPath, ['--import', RUTA_PUENTE, guion], {
      cwd: dir,
      encoding: 'utf8',
      env,
    });
    expect(resultado.status).toBe(0);
    expect(resultado.stdout.trim()).toBe('anfitrion-ok');
    expect(resultado.stderr).not.toContain('[puente]');
    expect(fs.readdirSync(dir)).toEqual(['server.js']);
  });

  test('cargar el módulo con un guion que no es server.js tampoco abre el socket', () => {
    const dir = creaCarpeta();
    const guion = path.join(dir, 'otra.js');
    const socketPath = path.join(dir, 'puente.sock');
    fs.writeFileSync(guion, "console.log('otro-ok');\n");
    const resultado = spawnSync(process.execPath, ['--import', RUTA_PUENTE, guion], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, ODM_PUENTE: socketPath },
    });
    expect(resultado.status).toBe(0);
    expect(resultado.stdout.trim()).toBe('otro-ok');
    expect(fs.existsSync(socketPath)).toBe(false);
  });

  test('un hijo con --import sigue vivo aunque la ruta del socket sea imposible', async () => {
    const dir = creaCarpeta();
    const guion = path.join(dir, 'server.js');
    fs.writeFileSync(guion, 'setInterval(() => {}, 1000);\n');
    const socketPath = path.join(dir, 'no-existe', 'puente.sock');
    const hijo = spawn(process.execPath, ['--import', RUTA_PUENTE, guion], {
      cwd: dir,
      env: { ...process.env, ODM_PUENTE: socketPath },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let salida = '';
    hijo.stdout?.on('data', (trozo) => {
      salida += String(trozo);
    });
    hijo.stderr?.on('data', (trozo) => {
      salida += String(trozo);
    });
    const salidaPromesa = new Promise<void>((resolve) => {
      hijo.once('exit', () => resolve());
    });
    try {
      await esperaHasta(() => salida.includes(lineaFallo));
      expect(hijo.exitCode).toBeNull();
      await espera(100);
      expect(hijo.exitCode).toBeNull();
    } finally {
      hijo.kill('SIGTERM');
      await Promise.race([salidaPromesa, espera(1000)]);
    }
  });
});
