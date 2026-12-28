import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const web = fileURLToPath(new URL('../src/web', import.meta.url));

/** Los colores con número viven solo en styles/; lo demás los pide por su nombre (design-system/MASTER.md). */
test('ningún estilo fuera de styles/ trae un color suelto', () => {
  const sueltos = readdirSync(web, { recursive: true, encoding: 'utf8' })
    .filter((ruta) => ruta.endsWith('.css') && !/^(styles|motor)[\\/]/.test(ruta))
    .flatMap((ruta) => {
      const css = readFileSync(join(web, ruta), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      return (css.match(/#[0-9a-f]{3,8}\b/gi) ?? []).map((color) => `${ruta}: ${color}`);
    });
  expect(sueltos).toEqual([]);
});
