// Convierte los packs de Foundry a content/base.json.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { convertir } from './convertir/nucleo.ts';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
const { pack, warnings, counts } = convertir(rootDir);
const outputDir = join(rootDir, 'content');
mkdirSync(outputDir, { recursive: true });
const outputPath = join(outputDir, 'base.json');
writeFileSync(outputPath, `${JSON.stringify(pack, null, 2)}\n`, 'utf8');

console.log('Escrito content/base.json');
for (const [name, count] of Object.entries(counts)) {
  console.log(`${name}: ${count}`);
}
console.log(`Avisos: ${warnings.length}`);
for (const warning of warnings) {
  console.log(`- ${warning}`);
}
