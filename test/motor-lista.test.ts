import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { parseSync } from 'vite';
import { MOTOR, puertos } from '../src/puertos/alias.mjs';
import { calcularLista } from '../tools/genera.mjs';

const RAIZ = path.resolve(import.meta.dirname, '..');
const LISTA = path.join(RAIZ, 'motor.lista');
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

describe('lista del motor', () => {
  test('todo @/ alcanzable está en disco y motor.lista está al día', () => {
    const lista = fs.readFileSync(LISTA, 'utf8').trim().split('\n').filter(Boolean);
    expect(lista).toEqual(calcularLista());
    for (const ruta of lista) {
      expect(fs.existsSync(path.join(MOTOR, ruta))).toBe(true);
    }
  });

  test('todo import @/ desde src y motor.lista cae en motor.lista o en un puerto', () => {
    const lista = fs.readFileSync(LISTA, 'utf8').trim().split('\n').filter(Boolean);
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
        .map((ruta) => path.join(MOTOR, ruta)),
    ];
    const sueltos: string[] = [];
    const srcMotor = `${path.join(MOTOR, 'src')}${path.sep}`;
    for (const archivo of archivos) {
      const codigo = fs.readFileSync(archivo, 'utf8');
      // Los tipos del motor que `tsc` sí mira los exige `npm run check`.
      for (const spec of importsDe(archivo, codigo, archivo.startsWith(srcMotor))) {
        if (!spec.startsWith('@/')) continue;
        if (!resuelve(spec)) sueltos.push(`${path.relative(RAIZ, archivo)}: ${spec}`);
      }
    }
    expect(sueltos).toEqual([]);
  });
});
