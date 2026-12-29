import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { expect, test } from 'vitest';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
const parcheJuegos = join(rootDir, 'despliegue', 'parche-juegos', 'parche.mjs');
const hogar = process.env.HOME || homedir();
const parcheCelular = join(hogar, 'projects', 'open-game-master', 'parche-celular', 'parche.mjs');
const miniNext = join(hogar, '.cache', 'ogm-pruebas', 'dh-next', 'mini', '.next');

function ejecutar(parche: string, next: string): { status: number | null; stdout: string; stderr: string } {
  const resultado = spawnSync(process.execPath, [parche, next], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  return {
    status: resultado.status,
    stdout: resultado.stdout || '',
    stderr: resultado.stderr || '',
  };
}

function leerArbol(dir: string, base = ''): Map<string, string> {
  const salida = new Map<string, string>();
  const actual = base ? join(dir, base) : dir;
  for (const entrada of readdirSync(actual, { withFileTypes: true })) {
    const rel = base ? `${base}/${entrada.name}` : entrada.name;
    if (entrada.isDirectory()) {
      for (const [clave, valor] of leerArbol(dir, rel)) salida.set(clave, valor);
    } else if (entrada.isFile()) {
      salida.set(rel, readFileSync(join(dir, rel), 'utf8'));
    }
  }
  return salida;
}

function crearMini(quitarGancho?: string): { raiz: string; next: string } {
  const raiz = mkdtempSync(join(tmpdir(), 'dh-selector-mini-'));
  const next = join(raiz, '.next');
  mkdirSync(join(next, 'static', 'chunks'), { recursive: true });
  mkdirSync(join(next, 'server', 'app'), { recursive: true });
  const ganchos = ['ts-header', 'ts-first', 'cc-shell'].filter((gancho) => gancho !== quitarGancho);
  const ancla = `/* ts-stage-left ${ganchos.join(' ')} */\nglobalThis.__ancla = 1;\n`;
  writeFileSync(join(next, 'static', 'chunks', 'ancla.js'), ancla);
  writeFileSync(
    join(next, 'static', 'chunks', 'otro.js'),
    'const ruta = "/ancla.js";\nglobalThis.__otro = ruta;\n',
  );
  writeFileSync(
    join(next, 'server', 'app', 'page_client-reference-manifest.js'),
    'module.exports = { chunks: ["/ancla.js", "/otro.js"] };\n',
  );
  writeFileSync(
    join(next, 'build-manifest.json'),
    JSON.stringify({ files: ['/ancla.js', '/otro.js'] }) + '\n',
  );
  return { raiz, next };
}

function crearConOdM(): { raiz: string; next: string } {
  const raiz = mkdtempSync(join(tmpdir(), 'dh-selector-odm-'));
  const next = join(raiz, '.next');
  mkdirSync(join(next, 'static', 'chunks'), { recursive: true });
  mkdirSync(join(next, 'server', 'app'), { recursive: true });
  const chunks = join(next, 'static', 'chunks');
  const marcas = '/* ts-stage-left ts-header ts-first cc-shell */\n';
  writeFileSync(join(chunks, 'viejo.js'), marcas + 'globalThis.__viejo = "viejo";\n');
  writeFileSync(join(chunks, 'otro.js'), 'const r = "/viejo.js";\n');
  writeFileSync(join(chunks, 'hoja.css'), '.viejo{}\n');
  writeFileSync(join(chunks, 'viejo-odm12345678.js'), marcas + 'globalThis.__viejo = "servido";\n');
  writeFileSync(join(chunks, 'otro-odm12345678.js'), 'const r = "/viejo-odm12345678.js";\n');
  writeFileSync(join(chunks, 'hoja-odm12345678.css'), '.servido{}\n');
  writeFileSync(
    join(next, 'odm-celular.json'),
    JSON.stringify(
      {
        archivos: {
          'viejo.js': 'viejo-odm12345678.js',
          'otro.js': 'otro-odm12345678.js',
          'hoja.css': 'hoja-odm12345678.css',
        },
        referencias: 4,
      },
      null,
      2,
    ) + '\n',
  );
  writeFileSync(
    join(next, 'server', 'app', 'page_client-reference-manifest.js'),
    'module.exports = { chunks: ["/viejo-odm12345678.js", "/otro-odm12345678.js"] };\n',
  );
  return { raiz, next };
}

function leerMapa(next: string, nombre: string): Record<string, string> {
  const dato = JSON.parse(readFileSync(join(next, nombre), 'utf8')) as {
    archivos?: Record<string, string>;
  };
  return dato.archivos || {};
}

function comprobarJs(next: string, nombres: Iterable<string>): void {
  for (const nombre of nombres) {
    if (!nombre.endsWith('.js')) continue;
    const texto = readFileSync(join(next, 'static', 'chunks', nombre), 'utf8');
    expect(() => new vm.Script(texto)).not.toThrow();
  }
}

function escaparRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function comprobarCitas(next: string): void {
  const chunksDir = join(next, 'static', 'chunks');
  const existentes = new Set(readdirSync(chunksDir));
  const viejos = new Set<string>();
  for (const marca of ['odm-celular.json', 'odm-juegos.json']) {
    const ruta = join(next, marca);
    if (!existsSync(ruta)) continue;
    for (const viejo of Object.keys(leerMapa(next, marca))) viejos.add(viejo);
  }
  const archivos: string[] = [];
  const caminar = (dir: string): void => {
    for (const entrada of readdirSync(dir, { withFileTypes: true })) {
      const ruta = join(dir, entrada.name);
      if (entrada.isDirectory()) {
        caminar(ruta);
        continue;
      }
      if (!entrada.isFile()) continue;
      if (entrada.name === 'odm-celular.json' || entrada.name === 'odm-juegos.json') continue;
      if (/\.(js|json|html|rsc|body)$/.test(entrada.name)) archivos.push(ruta);
    }
  };
  caminar(next);
  for (const ruta of archivos) {
    const relativa = relative(chunksDir, ruta);
    if (!relativa.startsWith('..') && viejos.has(basename(ruta))) continue;
    const texto = readFileSync(ruta, 'utf8');
    let cita: RegExpExecArray | null;
    const re = /static\/chunks\/([A-Za-z0-9_.~-]+\.(?:js|css))/g;
    while ((cita = re.exec(texto)) !== null) {
      expect(existentes.has(cita[1] ?? ''), `${relative(next, ruta)} cita ${cita[1]}`).toBe(true);
    }
    for (const viejo of viejos) {
      const reViejo = new RegExp('/' + escaparRegex(viejo) + '(?![\\w.-])');
      expect(reViejo.test(texto), `${relative(next, ruta)} sigue citando ${viejo}`).toBe(false);
    }
  }
}

test('el selector dice solo el nombre de cada juego', () => {
  const codigo = readFileSync(new URL('../public/selector.js', import.meta.url), 'utf8');
  expect(codigo).not.toContain('dh:volver');
  expect(codigo).toContain('otro: "DH"');
  expect(codigo).not.toMatch(/daggerheart/i);
});

test('aplica el cargador y es idempotente', () => {
  const { raiz, next } = crearMini();
  try {
    const originalAncla = readFileSync(join(next, 'static', 'chunks', 'ancla.js'), 'utf8');
    const primera = ejecutar(parcheJuegos, next);
    expect(primera.status).toBe(0);
    expect(primera.stdout.trim().split('\n')).toHaveLength(1);
    expect(primera.stdout).toMatch(/^\[juegos\] puesto:/);

    const mapa = leerMapa(next, 'odm-juegos.json');
    expect(Object.keys(mapa).sort()).toEqual(['ancla.js', 'otro.js']);
    const nuevoAncla = mapa['ancla.js'] || '';
    const nuevoOtro = mapa['otro.js'] || '';
    expect(nuevoAncla).toMatch(/^ancla-jue[0-9a-f]{8}\.js$/);
    expect(nuevoOtro).toMatch(/^otro-jue[0-9a-f]{8}\.js$/);

    const textoAncla = readFileSync(join(next, 'static', 'chunks', nuevoAncla), 'utf8');
    expect(textoAncla).toContain('window.__ogmJuegos');
    expect(textoAncla).toContain('/dh/selector.js');
    expect(textoAncla).toContain('async');
    expect(textoAncla.endsWith(originalAncla)).toBe(true);

    const textoOtro = readFileSync(join(next, 'static', 'chunks', nuevoOtro), 'utf8');
    expect(textoOtro).toContain(`/${nuevoAncla}`);
    expect(textoOtro).not.toContain('/ancla.js');

    const manifiesto = readFileSync(
      join(next, 'server', 'app', 'page_client-reference-manifest.js'),
      'utf8',
    );
    expect(manifiesto).toContain(`/${nuevoAncla}`);
    expect(manifiesto).toContain(`/${nuevoOtro}`);
    expect(manifiesto).not.toContain('/ancla.js');
    expect(manifiesto).not.toContain('/otro.js');
    comprobarJs(next, [nuevoAncla, nuevoOtro]);

    const despuesPrimera = leerArbol(next);
    const segunda = ejecutar(parcheJuegos, next);
    expect(segunda.status).toBe(0);
    expect(segunda.stdout).toContain('[juegos]');
    expect(segunda.stdout).toContain('ya estaba puesto');
    expect(leerArbol(next)).toEqual(despuesPrimera);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

test('convive con los trozos -odm y el mapa del parche celular', () => {
  const { raiz, next } = crearConOdM();
  try {
    const antes = leerArbol(next);
    const resultado = ejecutar(parcheJuegos, next);
    expect(resultado.status).toBe(0);
    expect(resultado.stdout).toMatch(/^\[juegos\] puesto:/);

    const mapa = leerMapa(next, 'odm-juegos.json');
    expect(Object.keys(mapa).sort()).toEqual(['otro-odm12345678.js', 'viejo-odm12345678.js']);
    const nuevoAncla = mapa['viejo-odm12345678.js'] || '';
    const nuevoOtro = mapa['otro-odm12345678.js'] || '';
    expect(nuevoAncla).toMatch(/^viejo-odm12345678-jue[0-9a-f]{8}\.js$/);
    expect(nuevoOtro).toMatch(/^otro-odm12345678-jue[0-9a-f]{8}\.js$/);

    expect(readFileSync(join(next, 'static', 'chunks', 'viejo.js'), 'utf8')).toBe(
      antes.get('static/chunks/viejo.js'),
    );
    expect(readFileSync(join(next, 'static', 'chunks', 'otro.js'), 'utf8')).toBe(
      antes.get('static/chunks/otro.js'),
    );
    expect(readFileSync(join(next, 'static', 'chunks', 'hoja.css'), 'utf8')).toBe(
      antes.get('static/chunks/hoja.css'),
    );
    expect(readFileSync(join(next, 'odm-celular.json'), 'utf8')).toBe(antes.get('odm-celular.json'));
    expect(readdirSync(join(next, 'static', 'chunks')).some((nombre) => nombre.startsWith('viejo-jue'))).toBe(
      false,
    );

    const textoAncla = readFileSync(join(next, 'static', 'chunks', nuevoAncla), 'utf8');
    expect(textoAncla).toContain('/dh/selector.js');
    const textoOtro = readFileSync(join(next, 'static', 'chunks', nuevoOtro), 'utf8');
    expect(textoOtro).toContain(`/${nuevoAncla}`);
    expect(textoOtro).not.toContain('/viejo-odm12345678.js');
    const manifiesto = readFileSync(
      join(next, 'server', 'app', 'page_client-reference-manifest.js'),
      'utf8',
    );
    expect(manifiesto).toContain(`/${nuevoAncla}`);
    expect(manifiesto).toContain(`/${nuevoOtro}`);
    comprobarJs(next, [nuevoAncla, nuevoOtro]);
    comprobarCitas(next);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

test('no toca nada si falta un gancho', () => {
  const { raiz, next } = crearMini('cc-shell');
  try {
    const antes = leerArbol(next);
    const resultado = ejecutar(parcheJuegos, next);
    expect(resultado.status).toBe(0);
    expect(resultado.stdout).toContain('[juegos]');
    expect(resultado.stdout).toContain('no se aplicó');
    expect(resultado.stdout).toContain('cc-shell');
    expect(existsSync(join(next, 'odm-juegos.json'))).toBe(false);
    expect(leerArbol(next)).toEqual(antes);
  } finally {
    rmSync(raiz, { recursive: true, force: true });
  }
});

const hayMini = existsSync(miniNext);

test.skipIf(!hayMini)(
  'mini: celular y juegos conviven; solo juegos también',
  () => {
    const copiarMini = (): { raiz: string; next: string } => {
      const raiz = mkdtempSync(join(tmpdir(), 'dh-selector-copia-'));
      const next = join(raiz, '.next');
      cpSync(miniNext, next, { recursive: true });
      return { raiz, next };
    };

    const conCelular = copiarMini();
    try {
      const celular = ejecutar(parcheCelular, conCelular.next);
      expect(celular.status).toBe(0);
      expect(celular.stdout).toContain('[celular] puesto');
      const juegos = ejecutar(parcheJuegos, conCelular.next);
      expect(juegos.status).toBe(0);
      expect(juegos.stdout).toMatch(/^\[juegos\] puesto:/);
      const cambiados = new Set<string>();
      for (const marca of ['odm-celular.json', 'odm-juegos.json']) {
        for (const nombre of Object.values(leerMapa(conCelular.next, marca))) cambiados.add(nombre);
      }
      expect(cambiados.size).toBeGreaterThan(0);
      comprobarJs(conCelular.next, cambiados);
      comprobarCitas(conCelular.next);
    } finally {
      rmSync(conCelular.raiz, { recursive: true, force: true });
    }

    const soloJuegos = copiarMini();
    try {
      const juegos = ejecutar(parcheJuegos, soloJuegos.next);
      expect(juegos.status).toBe(0);
      expect(juegos.stdout).toMatch(/^\[juegos\] puesto:/);
      comprobarJs(soloJuegos.next, Object.values(leerMapa(soloJuegos.next, 'odm-juegos.json')));
      comprobarCitas(soloJuegos.next);
    } finally {
      rmSync(soloJuegos.raiz, { recursive: true, force: true });
    }
  },
  60000,
);
