import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { CAMBIOS, aplicarCambios } from '../tools/original/cambios.mjs';
import { exporta } from '../tools/original/exporta.mjs';

const RAIZ = path.resolve(import.meta.dirname, '..');
const EXT_TEXTO = new Set(['.ts', '.tsx', '.mts', '.mjs', '.css', '.json', '.html']);
const temporales: string[] = [];

function temporal(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dh-original-'));
  temporales.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of temporales.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function crearOriginal(): string {
  const raiz = temporal();
  fs.writeFileSync(
    path.join(raiz, 'package.json'),
    `${JSON.stringify(
      {
        name: 'open-game-master',
        dependencies: { react: '19.3.1' },
        devDependencies: { vitest: '5.1.2' },
      },
      null,
      2,
    )}\n`,
  );
  return raiz;
}

function archivos(dir: string, base = dir): string[] {
  if (!fs.existsSync(dir)) return [];
  const salida: string[] = [];
  for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
    const ruta = path.join(dir, entrada.name);
    if (entrada.isDirectory()) {
      if (entrada.name === 'node_modules') continue;
      salida.push(...archivos(ruta, base));
    } else {
      salida.push(path.relative(base, ruta).split(path.sep).join('/'));
    }
  }
  return salida;
}

function sha256(ruta: string): string {
  return createHash('sha256').update(fs.readFileSync(ruta)).digest('hex');
}

function fuenteDeContenido(): string[] {
  const salida = execFileSync('git', ['ls-files', '-z', '--', 'content'], {
    cwd: RAIZ,
    encoding: 'utf8',
  })
    .split('\0')
    .filter(Boolean)
    .filter((ruta) => ruta !== 'content/arte.json' && !ruta.startsWith('content/idiomas/'));
  return salida.sort();
}

function correrContenido(destino: string, ...args: string[]) {
  return spawnSync(process.execPath, [path.join(destino, 'tools/contenido.mjs'), ...args], {
    cwd: destino,
    encoding: 'utf8',
    timeout: 120_000,
  });
}

describe('exportación al proyecto original', () => {
  test('copia el árbol sin piezas excluidas, sin motor relativo ni marca, con fuente.json y package.json', () => {
    const raiz = crearOriginal();
    const destino = exporta(raiz);
    expect(destino).toBe(path.join(raiz, 'dh'));
    const lista = archivos(destino);

    for (const fuera of [
      'motor',
      'motor.lista',
      '.gitmodules',
      'package-lock.json',
      'LICENSE',
      '.github/',
      'despliegue/',
      'design-system/',
      'docs/',
      'licencias/',
      'public/selector.js',
      'tools/motor.mjs',
      'tools/motor.d.mts',
      'tools/traducir.ts',
      'tools/validar.ts',
      'tools/ensayo.ts',
      'tools/convertir.ts',
      'tools/convertir/',
      'tools/idiomas/contenido.ts',
      'tools/idiomas/frases.ts',
      'tools/idiomas/comun.ts',
      'tools/idiomas/prompt-frases.md',
      'test/convertidor.test.ts',
      'test/idiomas-contenido.test.ts',
      'test/traduccion.test.ts',
      'test/idiomas-frases.test.ts',
      'test/ensayo-avisos.test.ts',
      'test/motor-lista.test.ts',
      'test/puente-odm.test.ts',
      'test/selector.test.ts',
      'test/publico.test.ts',
      'test/original.test.ts',
    ]) {
      expect(
        lista.some((ruta) => ruta === fuera || ruta.startsWith(fuera.endsWith('/') ? fuera : `${fuera}/`)),
        fuera,
      ).toBe(false);
    }
    expect(lista).toContain('tools/contenido.mjs');
    expect(lista).toContain('tools/genera.mjs');
    expect(lista).toContain('tools/genera.d.mts');
    expect(lista).not.toContain('content/base.json');
    expect(lista.some((ruta) => ruta.startsWith('content/libro/'))).toBe(false);
    expect(lista).toContain('content/arte.json');
    expect(lista).toContain('content/idiomas/motor.en.json');
    for (const propia of ['README.md', 'NOTICE.md', '.gitignore', 'tools/contenido.mjs']) {
      expect(sha256(path.join(destino, propia)), propia).toBe(sha256(path.join(RAIZ, 'tools/original/extra', propia)));
    }

    // Las rutas relativas al motor pasan al original y la marca desaparece.
    for (const relativa of lista) {
      const ext = path.extname(relativa).toLowerCase();
      if (!EXT_TEXTO.has(ext)) continue;
      const texto = fs.readFileSync(path.join(destino, relativa), 'utf8');
      for (const [ruta, subida] of texto.matchAll(/((?:\.\.\/)+|\.\/)motor\//g)) {
        expect(path.posix.join(path.posix.dirname(relativa), subida!, 'motor'), `${relativa}: ${ruta}`).not.toBe('motor');
      }
      expect(texto, relativa).not.toMatch(/D&(amp;)?D/);
    }
    expect(fs.readFileSync(path.join(destino, 'tsconfig.json'), 'utf8')).toContain(
      '"@/*": ["../src/*"]',
    );
    expect(fs.readFileSync(path.join(destino, 'src/puertos/PageShell.tsx'), 'utf8')).toContain(
      '../../../src/components/PageShell.tsx',
    );
    expect(fs.readFileSync(path.join(destino, 'src/web/styles/motor.css'), 'utf8')).toContain(
      '@import "../motor/estilos.gen.css"',
    );
    const config = fs.readFileSync(path.join(destino, 'src/server/config.ts'), 'utf8');
    expect(config).toContain("host: clean(env.HOST) || '127.0.0.1'");
    expect(config).toContain("llmBaseUrl: (clean(env.LLM_BASE_URL) || '').replace(/\\/+$/, '')");
    expect(config).toContain("llmModel: clean(env.LLM_MODEL) || ''");
    expect(config).toContain("llmEffort: clean(env.LLM_EFFORT) || ''");
    expect(config).toContain('data/dh.sock');
    expect(config).toContain('new URL(');
    expect(config).not.toContain('0.0.0.0');
    expect(config).not.toContain('ollama.com');
    expect(config).not.toContain('deepseek');

    const manifiesto = JSON.parse(
      fs.readFileSync(path.join(destino, 'content/fuente.json'), 'utf8'),
    ) as { repositorio: string; commit: string; archivos: Record<string, string> };
    expect(manifiesto.repositorio).toBe('erik90mx/mesa-dh');
    expect(manifiesto.commit).toMatch(/^[0-9a-f]{40}$/);
    const esperadas = fuenteDeContenido();
    expect(Object.keys(manifiesto.archivos)).toEqual(esperadas.map((ruta) => ruta.slice('content/'.length)));
    for (const ruta of esperadas) {
      expect(manifiesto.archivos[ruta.slice('content/'.length)]).toBe(
        sha256(path.join(RAIZ, ruta)),
      );
    }

    const propio = JSON.parse(fs.readFileSync(path.join(RAIZ, 'package.json'), 'utf8')) as {
      version: string;
      type: string;
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    const paquete = JSON.parse(fs.readFileSync(path.join(destino, 'package.json'), 'utf8')) as {
      name: string;
      private: boolean;
      license: string;
      type: string;
      version: string;
      engines: { node: string };
      scripts: Record<string, string>;
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    expect(paquete.name).toBe('dh');
    expect(paquete.private).toBe(true);
    expect(paquete.license).toBe('MIT');
    expect(paquete.type).toBe(propio.type);
    expect(paquete.version).toBe(propio.version);
    expect(paquete.engines.node).toBe('>=22.18');
    expect(paquete.dependencies).not.toHaveProperty('react');
    expect(paquete.devDependencies).not.toHaveProperty('vitest');
    expect(paquete.dependencies.hono).toBe(propio.dependencies.hono);
    expect(paquete.devDependencies.vite).toBe(propio.devDependencies.vite);
    for (const [nombre, valor] of Object.entries({
      content: 'node tools/contenido.mjs',
      check: 'node tools/genera.mjs && tsc --noEmit',
      mock: 'node --import ./src/puertos/registro.mjs tools/maqueta.ts',
    })) {
      expect(paquete.scripts[nombre]).toBe(valor);
    }
  });

  test('un cambio que no calza falla diciendo dónde y cuántas veces', () => {
    expect(() =>
      aplicarCambios('const host = "0.0.0.0";', 'src/server/config.ts', [
        ['src/server/config.ts', "host: clean(env.HOST) || '0.0.0.0',", 'otro', 1],
      ]),
    ).toThrow(/config\.ts.*1 vez.*0/);
    expect(CAMBIOS.length).toBeGreaterThan(0);
    const config = fs.readFileSync(path.join(RAIZ, 'src/server/config.ts'), 'utf8');
    expect(aplicarCambios(config, 'src/server/config.ts')).not.toBe(config);

    const raiz = crearOriginal();
    CAMBIOS.push(['src/server/config.ts', 'texto que no existe en config', 'x', 1]);
    try {
      expect(() => exporta(raiz)).toThrow(/config\.ts.*1 vez.*0/);
    } finally {
      CAMBIOS.pop();
    }
  });

  test('contenido.mjs copia desde una carpeta local, omite lo que ya está y rechaza lo alterado', () => {
    const raiz = crearOriginal();
    const destino = exporta(raiz);
    const manifiesto = JSON.parse(
      fs.readFileSync(path.join(destino, 'content/fuente.json'), 'utf8'),
    ) as { archivos: Record<string, string> };

    const primera = correrContenido(destino, path.join(RAIZ, 'content'));
    expect(primera.status, primera.stderr).toBe(0);
    expect(primera.stdout).toContain(`${Object.keys(manifiesto.archivos).length} downloaded`);
    expect(primera.stdout).toContain('0 already present');
    for (const [relativa, hash] of Object.entries(manifiesto.archivos)) {
      expect(sha256(path.join(destino, 'content', relativa))).toBe(hash);
    }

    const segunda = correrContenido(destino, path.join(RAIZ, 'content'));
    expect(segunda.status, segunda.stderr).toBe(0);
    expect(segunda.stdout).toContain('0 downloaded');
    expect(segunda.stdout).toContain(`${Object.keys(manifiesto.archivos).length} already present`);

    // Un archivo alterado no se escribe y el proceso termina en 1 nombrando el archivo.
    const malo = exporta(raiz);
    const alterado = temporal();
    fs.mkdirSync(path.join(alterado, 'content'), { recursive: true });
    const base = fs.readFileSync(path.join(RAIZ, 'content/base.json'));
    fs.writeFileSync(path.join(alterado, 'content/base.json'), Buffer.concat([base, Buffer.from('x')]));
    const hash = createHash('sha256').update(base).digest('hex');
    fs.writeFileSync(
      path.join(malo, 'content/fuente.json'),
      `${JSON.stringify({ repositorio: 'erik90mx/mesa-dh', commit: 'x', archivos: { 'base.json': hash } }, null, 2)}\n`,
    );
    fs.rmSync(path.join(malo, 'content/base.json'), { force: true });
    const rechazada = correrContenido(malo, alterado);
    expect(rechazada.status).toBe(1);
    expect(`${rechazada.stdout}\n${rechazada.stderr}`).toContain('base.json');
    expect(fs.existsSync(path.join(malo, 'content/base.json'))).toBe(false);
  });

  test('repetir conserva node_modules, package-lock.json, datos, dist y lo descargado', () => {
    const raiz = crearOriginal();
    const destino = exporta(raiz);
    const copia = correrContenido(destino, path.join(RAIZ, 'content'));
    expect(copia.status, copia.stderr).toBe(0);

    const marcaNode = path.join(destino, 'node_modules', 'marca', 'archivo.txt');
    fs.mkdirSync(path.dirname(marcaNode), { recursive: true });
    fs.writeFileSync(marcaNode, 'sigue');
    const lock = path.join(destino, 'package-lock.json');
    fs.writeFileSync(lock, '{"lock":true}\n');
    const dato = path.join(destino, 'datos', 'mesa.db');
    fs.mkdirSync(path.dirname(dato), { recursive: true });
    fs.writeFileSync(dato, 'datos');
    const dist = path.join(destino, 'dist', 'web', 'index.html');
    fs.mkdirSync(path.dirname(dist), { recursive: true });
    fs.writeFileSync(dist, '<html></html>');
    const base = path.join(destino, 'content/base.json');
    const hashBase = sha256(base);
    const viejo = path.join(destino, 'viejo.txt');
    fs.writeFileSync(viejo, 'se rehace');

    exporta(raiz);

    expect(fs.readFileSync(marcaNode, 'utf8')).toBe('sigue');
    expect(fs.readFileSync(lock, 'utf8')).toBe('{"lock":true}\n');
    expect(fs.readFileSync(dato, 'utf8')).toBe('datos');
    expect(fs.readFileSync(dist, 'utf8')).toBe('<html></html>');
    expect(sha256(base)).toBe(hashBase);
    expect(fs.existsSync(viejo)).toBe(false);
  });
});
