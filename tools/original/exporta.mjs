// Exporta Mesa DH dentro de una copia del proyecto original, como <raíz>/dh.
// Toma los archivos que git ya conoce, tal como están en disco, quita lo que
// allá sobra y cambia las rutas del submódulo por las de ese proyecto.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CAMBIOS, aplicarCambios } from './cambios.mjs';

const RAIZ = path.resolve(import.meta.dirname, '../..');
const REPOSITORIO = 'erik90mx/mesa-dh';

const EXTENSIONES_TEXTO = new Set(['.ts', '.tsx', '.mts', '.mjs', '.css', '.json', '.html']);
const FUERA_EXACTOS = new Set([
  'motor',
  'motor.lista',
  '.gitmodules',
  'package.json',
  'package-lock.json',
  'README.md',
  'NOTICE.md',
  'LICENSE',
  '.gitignore',
  'public/selector.js',
  'tools/motor.mjs',
  'tools/motor.d.mts',
  'tools/traducir.ts',
  'tools/validar.ts',
  'tools/ensayo.ts',
]);
const FUERA_PREFIJOS = [
  'motor/',
  '.github/',
  'despliegue/',
  'design-system/',
  'docs/',
  'licencias/',
  'tools/original/',
  'tools/convertir/',
  'node_modules/',
  '.git/',
];
const IDIOMAS_FUERA = new Set(['contenido.ts', 'frases.ts', 'comun.ts']);
const PRUEBAS_FUERA = new Set([
  'convertidor',
  'idiomas-contenido',
  'traduccion',
  'idiomas-frases',
  'ensayo-avisos',
  'motor-lista',
  'puente-odm',
  'selector',
  'publico',
  'original',
]);
const PRESERVADOS = new Set(['node_modules', 'package-lock.json', 'datos', 'dist']);

function esExcluido(ruta) {
  if (FUERA_EXACTOS.has(ruta)) return true;
  if (FUERA_PREFIJOS.some((prefijo) => ruta.startsWith(prefijo))) return true;
  if (ruta.startsWith('tools/convertir')) return true;
  if (ruta.startsWith('tools/idiomas/')) {
    const base = ruta.slice('tools/idiomas/'.length);
    if (IDIOMAS_FUERA.has(base)) return true;
    if (/^prompt-.*\.md$/.test(base)) return true;
  }
  if (ruta.startsWith('test/')) {
    const resto = ruta.slice('test/'.length);
    if (!resto.includes('/')) {
      const coincide = /^([^.]+)\.(?:test|spec)\.(?:ts|tsx|js|mjs)$/.exec(resto);
      if (coincide && PRUEBAS_FUERA.has(coincide[1])) return true;
    }
  }
  return false;
}

function esContenidoConLicencia(ruta) {
  return ruta.startsWith('content/') && ruta !== 'content/arte.json' && !ruta.startsWith('content/idiomas/');
}

function ejecutarGit(args, opciones = {}) {
  return execFileSync('git', args, {
    cwd: RAIZ,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    ...opciones,
  });
}

function listarFuente() {
  return ejecutarGit(['ls-files', '-z']).split('\0').filter((ruta) => ruta && !esExcluido(ruta));
}

/** `motor/` de la raíz pasa a ser el proyecto original; `src/web/motor/`, lo que generamos, se queda. */
export function transformarTexto(texto, relativa) {
  const carpeta = path.posix.dirname(relativa);
  return texto
    .replace(/((?:\.\.\/)+|\.\/)motor\//g, (ruta, subida) => {
      if (path.posix.join(carpeta, subida, 'motor') !== 'motor') return ruta;
      return subida === './' ? '../' : `${subida}../`;
    })
    .replace(/D&(?:amp;)?D(?: 5e)?/g, '5e');
}

function crearFuente(archivos) {
  const ordenados = [...archivos].sort();
  if (ordenados.length > 0) {
    const estado = ejecutarGit([
      'status',
      '--porcelain',
      '--untracked-files=all',
      '--',
      ...ordenados,
    ]).trim();
    if (estado) {
      const cambiados = estado
        .split('\n')
        .map((linea) => linea.slice(3).trim())
        .join(', ');
      throw new Error(`El contenido tiene cambios sin guardar: ${cambiados}`);
    }
  }
  const archivosManifiesto = {};
  for (const ruta of ordenados) {
    const datos = fs.readFileSync(path.join(RAIZ, ruta));
    archivosManifiesto[ruta.slice('content/'.length)] = createHash('sha256')
      .update(datos)
      .digest('hex');
  }
  const commit = ordenados.length
    ? ejecutarGit(['log', '-1', '--format=%H', '--', ...ordenados]).trim()
    : '';
  if (!commit) throw new Error('No se encontró el commit del contenido con licencia.');
  return { repositorio: REPOSITORIO, commit, archivos: archivosManifiesto };
}

function crearPackage(raizOriginal) {
  const propio = JSON.parse(fs.readFileSync(path.join(RAIZ, 'package.json'), 'utf8'));
  const original = JSON.parse(
    fs.readFileSync(path.join(raizOriginal, 'package.json'), 'utf8'),
  );
  const yaTiene = new Set();
  for (const campo of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    for (const nombre of Object.keys(original[campo] ?? {})) yaTiene.add(nombre);
  }
  const filtrar = (dependencias) =>
    Object.fromEntries(
      Object.entries(dependencias ?? {}).filter(([nombre]) => !yaTiene.has(nombre)),
    );
  const scripts = {
    content: 'node tools/contenido.mjs',
    'dev:web': propio.scripts['dev:web'],
    'dev:server': propio.scripts['dev:server'],
    build: propio.scripts.build,
    start: propio.scripts.start,
    mock: propio.scripts.maqueta,
    check: 'node tools/genera.mjs && tsc --noEmit',
    lint: propio.scripts.lint,
    test: propio.scripts.test,
  };
  return {
    name: 'dh',
    private: true,
    license: 'MIT',
    type: propio.type,
    version: propio.version,
    engines: { node: '>=22.18' },
    scripts,
    dependencies: filtrar(propio.dependencies),
    devDependencies: filtrar(propio.devDependencies),
  };
}

function recogerDescargados(destino, manifiesto) {
  const guardados = new Map();
  const dir = path.join(destino, 'content');
  let esDirectorio = false;
  try {
    esDirectorio = fs.statSync(dir).isDirectory();
  } catch {
    esDirectorio = false;
  }
  if (!esDirectorio) return guardados;
  for (const relativa of Object.keys(manifiesto.archivos)) {
    const ruta = path.join(dir, ...relativa.split('/'));
    try {
      if (fs.statSync(ruta).isFile()) guardados.set(relativa, fs.readFileSync(ruta));
    } catch {
      // Si no estaba descargado, se vuelve a pedir con tools/contenido.mjs.
    }
  }
  return guardados;
}

function limpiarDestino(destino) {
  fs.mkdirSync(destino, { recursive: true });
  for (const entrada of fs.readdirSync(destino)) {
    if (PRESERVADOS.has(entrada)) continue;
    fs.rmSync(path.join(destino, entrada), { recursive: true, force: true });
  }
}

function escribirArchivo(destino, relativa, datos) {
  const ruta = path.join(destino, relativa);
  fs.mkdirSync(path.dirname(ruta), { recursive: true });
  fs.writeFileSync(ruta, datos);
}

function copiarExtra(destino) {
  const extra = path.join(RAIZ, 'tools/original/extra');
  if (!fs.existsSync(extra)) return;
  const recorrer = (dir, rel = '') => {
    for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
      const ruta = path.join(dir, entrada.name);
      const relativa = rel ? `${rel}/${entrada.name}` : entrada.name;
      if (entrada.isDirectory()) recorrer(ruta, relativa);
      else if (entrada.isFile()) {
        escribirArchivo(destino, relativa, fs.readFileSync(ruta));
      }
    }
  };
  recorrer(extra);
}

export function exporta(raizOriginal) {
  if (!raizOriginal) throw new Error('Falta la raíz del proyecto original.');
  const raiz = path.resolve(raizOriginal);
  const fuente = listarFuente();
  const conLicencia = fuente.filter(esContenidoConLicencia);
  const aExportar = fuente.filter((ruta) => !esContenidoConLicencia(ruta)).sort();

  // Todo se calcula antes de tocar el destino: si un cambio no calza o el
  // contenido tiene cambios sin guardar, lo anterior queda intacto.
  const manifiesto = crearFuente(conLicencia);
  const paquete = crearPackage(raiz);
  const archivos = new Map();
  const salida = new Set(aExportar);
  for (const [archivo] of CAMBIOS) {
    if (!salida.has(archivo)) throw new Error(`Cambio que no calza: ${archivo} no se exporta.`);
  }
  for (const relativa of aExportar) {
    const datos = fs.readFileSync(path.join(RAIZ, relativa));
    const extension = path.extname(relativa).toLowerCase();
    const tieneCambios = CAMBIOS.some(([archivo]) => archivo === relativa);
    if (EXTENSIONES_TEXTO.has(extension) || tieneCambios) {
      let texto = datos.toString('utf8');
      if (EXTENSIONES_TEXTO.has(extension)) texto = transformarTexto(texto, relativa);
      texto = aplicarCambios(texto, relativa);
      archivos.set(relativa, Buffer.from(texto, 'utf8'));
    } else {
      archivos.set(relativa, datos);
    }
  }
  archivos.set('content/fuente.json', Buffer.from(`${JSON.stringify(manifiesto, null, 2)}\n`, 'utf8'));
  archivos.set('package.json', Buffer.from(`${JSON.stringify(paquete, null, 2)}\n`, 'utf8'));

  const destino = path.join(raiz, 'dh');
  const descargados = recogerDescargados(destino, manifiesto);
  limpiarDestino(destino);
  for (const [relativa, datos] of descargados) {
    escribirArchivo(destino, `content/${relativa}`, datos);
  }
  for (const [relativa, datos] of archivos) escribirArchivo(destino, relativa, datos);
  copiarExtra(destino);
  return destino;
}

const principal = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);
if (principal) {
  const raizOriginal = process.argv[2];
  if (!raizOriginal) {
    console.error('Uso: node tools/original/exporta.mjs <raíz del original>');
    process.exitCode = 1;
  } else {
    try {
      const destino = exporta(raizOriginal);
      console.log(`Exportado en ${destino}`);
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    }
  }
}
