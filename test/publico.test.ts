import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const raiz = fileURLToPath(new URL('..', import.meta.url));
// La carpeta app/home del motor es parte del código. Las rutas privadas
// empiezan en la raíz, incluso si van tras una comilla o un signo igual.
const RUTA_HOGAR = /(?<![\w.-])\/home\//;
const CASA_LAN = ['casa', 'lan'].join('.');
const IP_PRIVADA =
  /(?<!\d)(?<!\d\.)(?:10(?:\.\d{1,3}){3}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|192\.168(?:\.\d{1,3}){2})(?!\d|\.\d)/g;
const CORREO = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const TITULO = /<title[^>]*>([\s\S]*?)<\/title>|<h1[^>]*>([\s\S]*?)<\/h1>/gi;
const NOMBRE = /NOMBRE_JUEGO\s*(?:=|:)\s*(['"`])([^'"`]*)\1/g;
const PROHIBIDO_EN_TITULO = /daggerheart/i;

function esNoreply(correo: string): boolean {
  const normalizado = correo.toLowerCase();
  return normalizado.startsWith('noreply@') || normalizado.startsWith('noreply+') || normalizado.includes('@noreply.');
}

function archivosDeGit(): string[] {
  return execFileSync('git', ['ls-files', '-z'], { cwd: raiz, encoding: 'utf8' })
    .split('\0')
    .filter((archivo) => archivo && archivo !== 'motor' && !archivo.startsWith('motor/'));
}

describe('repositorio publicable', () => {
  test('distingue el inicio del motor de una ruta personal', () => {
    expect(RUTA_HOGAR.test('@/app/home/ContinueHero')).toBe(false);
    expect(RUTA_HOGAR.test('/src/app/home/CampaignList.tsx')).toBe(false);
    expect(RUTA_HOGAR.test('carpeta=' + ['', 'home', 'persona', 'archivo'].join('/'))).toBe(true);
  });

  test('sin datos de una casa ni títulos con la marca', () => {
    const problemas: string[] = [];
    for (const archivo of archivosDeGit()) {
      const contenido = readFileSync(join(raiz, archivo), 'utf8');
      for (const coincidencia of contenido.matchAll(IP_PRIVADA)) {
        if (coincidencia[0] === '172.17.0.1') continue;
        problemas.push(`${archivo}: IP privada ${coincidencia[0]}`);
      }
      if (RUTA_HOGAR.test(contenido)) problemas.push(`${archivo}: contiene una ruta personal`);
      if (contenido.includes(CASA_LAN)) problemas.push(`${archivo}: contiene ${CASA_LAN}`);
      for (const coincidencia of contenido.matchAll(CORREO)) {
        if (!esNoreply(coincidencia[0])) problemas.push(`${archivo}: correo ${coincidencia[0]}`);
      }
      for (const coincidencia of contenido.matchAll(TITULO)) {
        const titulo = (coincidencia[1] ?? coincidencia[2] ?? '').replace(/<[^>]*>/g, ' ');
        if (PROHIBIDO_EN_TITULO.test(titulo)) problemas.push(`${archivo}: título con la marca (${titulo.trim()})`);
      }
      for (const coincidencia of contenido.matchAll(NOMBRE)) {
        if (PROHIBIDO_EN_TITULO.test(coincidencia[2] ?? '')) {
          problemas.push(`${archivo}: NOMBRE_JUEGO con la marca`);
        }
      }
      if (archivo === 'package.json') {
        const paquete = JSON.parse(contenido) as { name?: unknown };
        if (typeof paquete.name === 'string' && PROHIBIDO_EN_TITULO.test(paquete.name)) {
          problemas.push(`${archivo}: name con la marca`);
        }
      }
    }
    expect(problemas).toEqual([]);
  });
});
