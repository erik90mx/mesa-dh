import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import postcss from 'postcss';
import { describe, expect, test } from 'vitest';
import { parseSync } from 'vite';
import { puertos } from '../src/puertos/alias.mjs';
import { calcularLista, genera } from '../tools/motor.mjs';

const RAIZ = path.resolve(import.meta.dirname, '..');
const EXTENSIONES = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']);

function listar(dir: string): string[] {
  const salida: string[] = [];
  for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'dist'].includes(entrada.name)) continue;
    const ruta = path.join(dir, entrada.name);
    if (entrada.isDirectory()) salida.push(...listar(ruta));
    else if (EXTENSIONES.has(path.extname(entrada.name).toLowerCase())) salida.push(ruta);
  }
  return salida;
}

/** Con `soloUso`, deja fuera lo que solo se importa como tipo: nunca se carga. */
function importsDe(archivo: string, codigo: string, soloUso = false): string[] {
  const modulo = parseSync(archivo, codigo).module;
  const salida = (modulo?.staticImports ?? [])
    .filter((item) => !soloUso || item.entries.length === 0 || item.entries.some((entrada) => !entrada.isType))
    .map((item) => item.moduleRequest.value);
  for (const exportacion of modulo?.staticExports ?? []) {
    for (const entrada of exportacion.entries) {
      if (entrada.moduleRequest && !(soloUso && entrada.isType)) salida.push(entrada.moduleRequest.value);
    }
  }
  for (const dinamico of modulo?.dynamicImports ?? []) {
    const texto = codigo.slice(dinamico.start, dinamico.end).match(/^import\(\s*(["'])(.*?)\1\s*\)$/s);
    if (texto) salida.push(texto[2]!);
  }
  return salida;
}

function correrNode(codigo: string): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync(
    process.execPath,
    ['--import', path.join(RAIZ, 'src/puertos/registro.mjs'), '--input-type=module', '-e', codigo],
    { cwd: RAIZ, encoding: 'utf8' },
  );
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

describe('módulos del motor', () => {
  test('todo @/ alcanzable está en disco y motor.lista está al día', () => {
    const lista = fs.readFileSync(path.join(RAIZ, 'motor.lista'), 'utf8').trim().split('\n').filter(Boolean);
    expect(lista).toEqual(calcularLista());
    for (const ruta of lista) {
      expect(fs.existsSync(path.join(RAIZ, 'motor', ruta))).toBe(true);
    }
  });

  test('todo import @/ desde src y motor.lista cae en motor.lista o en un puerto', () => {
    const lista = fs.readFileSync(path.join(RAIZ, 'motor.lista'), 'utf8').trim().split('\n').filter(Boolean);
    const enLista = new Set(lista);
    const P = puertos();
    const resuelve = (spec: string): boolean => {
      const puerto = P.get(spec);
      if (puerto) return puerto.startsWith(`${path.join(RAIZ, 'src', 'puertos')}${path.sep}`);
      const base = `src/${spec.slice(2)}`;
      const candidatos = [
        base,
        ...['.ts', '.tsx', '.json', '.js', '.mjs', '.cjs', '.mts', '.cts'].map((ext) => `${base}${ext}`),
        ...['.ts', '.tsx', '.js', '.mjs', '.json'].map((ext) => `${base}/index${ext}`),
      ];
      return candidatos.some((ruta) => enLista.has(`/${ruta}`));
    };
    const archivos = [
      ...listar(path.join(RAIZ, 'src')),
      ...lista
        .filter((ruta) => EXTENSIONES.has(path.extname(ruta).toLowerCase()))
        .map((ruta) => path.join(RAIZ, 'motor', ruta)),
    ];
    const sueltos: string[] = [];
    for (const archivo of archivos) {
      const codigo = fs.readFileSync(archivo, 'utf8');
      // Los tipos del motor que `tsc` sí mira los exige `npm run check`.
      for (const spec of importsDe(archivo, codigo, archivo.includes(`${path.sep}motor${path.sep}src`))) {
        if (!spec.startsWith('@/')) continue;
        if (!resuelve(spec)) sueltos.push(`${path.relative(RAIZ, archivo)}: ${spec}`);
      }
    }
    expect(sueltos).toEqual([]);
  });

  test('los módulos de servidor del motor se importan en Node con el registro', () => {
    const r = correrNode(
      [
        'await import("@/lib/model-client");',
        'await import("@/lib/tts-render");',
        'await import("@/lib/tts-segments");',
        'await import("@/lib/dm/job-control");',
        'console.log("ok");',
      ].join('\n'),
    );
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout.trim()).toBe('ok');
  });

  test('los estilos del motor no alcanzan nuestros elementos', () => {
    genera();
    const globales: string[] = [];
    postcss.parse(fs.readFileSync(path.join(RAIZ, 'src/web/motor/estilos.gen.css'), 'utf8')).walkRules((regla) => {
      const dentro = regla.parent as postcss.AtRule | undefined;
      if (dentro?.type === 'atrule' && dentro.name.endsWith('keyframes')) return;
      for (const selector of regla.selectors) {
        const conClase = /\.-?[A-Za-z_]/.test(selector.replace(/:not\([^()]*\)/g, ''));
        const pildora = /\[data-pill-/.test(selector);
        if (!conClase && !selector.includes('[role="dialog"]') && !pildora) globales.push(selector);
      }
    });
    expect(globales).toEqual([]);
  });

  test('los estilos conservan la píldora viajera y dejan fuera las pestañas globales', () => {
    genera();
    const css = fs.readFileSync(path.join(RAIZ, 'src/web/motor/estilos.gen.css'), 'utf8');
    expect(css).toContain('[data-pill-ready] > [data-on]');
    expect(css).toContain('[data-pill-group] button');
    expect(css).not.toContain('[role="tablist"] [role="tab"]');
  });

  test('un puerto gana sobre @/*', () => {
    const r = correrNode(
      [
        'const a = await import("@/lib/db/app-settings");',
        'const l = await import("@/lib/locale");',
        'a.setAppSetting("clave", 7);',
        'console.log(a.getAppSetting("clave", 0), a.getGlobalConfig().serverLanguage, l.useT()("Center and fit"), l.useT()("Image is larger than {size}MB.", { size: 2 }));',
      ].join('\n'),
    );
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout.trim()).toBe('7 english Centrar La imagen pasa de 2 MB.');
  });
});
