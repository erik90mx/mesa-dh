// Reescribe las rutas de campaña de los paneles del motor a la ruta de este servidor
// y ajusta la presentación del mapa que vive en su canvas (sin tocar motor/).
const PREFIJO = '/api/campaigns/';
const NOCHE =
  '(typeof document !== "undefined" ? getComputedStyle(document.documentElement).getPropertyValue("--noche").trim() : "transparent")';

// Cada retoque declara cuántas veces debe aparecer su texto en el archivo del motor:
// si el motor cambia, la construcción falla en vez de quedarse en silencio.
export const RETOQUES = {
  'regionPlaces.ts': [
    ['"rgba(20, 16, 10, 0.8)"', NOCHE, 1],
    ['const NAME_FONT = 11;', 'const NAME_FONT = 13;', 1],
    ['const NAME_LINE = 13;', 'const NAME_LINE = 15;', 1],
    ['px sans-serif`', "px 'Ysabeau Office', sans-serif`", 1],
    ['11px sans-serif', "13px 'Ysabeau Office', sans-serif", 1],
    ['10px sans-serif', "13px 'Ysabeau Office', sans-serif", 1],
    ['20px serif', "20px 'Grenze', serif", 1],
  ],
  'overworldDraw.ts': [
    ['"rgba(20, 16, 10, 0.75)"', NOCHE, 1],
    ['11px sans-serif', "13px 'Ysabeau Office', sans-serif", 1],
    ['10px sans-serif', "13px 'Ysabeau Office', sans-serif", 1],
    ['20px serif', "20px 'Grenze', serif", 1],
  ],
  'kingdomDraw.ts': [
    ['"rgba(20, 16, 10, 0.8)"', NOCHE, 1],
  ],
  'OverworldPanel.tsx': [
    [
      'const height = Math.max(320, Math.round(width * 0.72));',
      // El alto lo deciden los estilos; con otro número las letras salen estiradas.
      'const height = canvas.clientHeight;',
      1,
    ],
    ['<TileLegend skin={skin} />', '<TileLegend skin={skin} terrain={data?.map.terrain ?? ""} />', 1],
  ],
  'OverworldTools.tsx': [
    [
      'export function TileLegend({ skin }: { skin: Record<OverworldTile, TileSkin> }) {',
      'export function TileLegend({ skin, terrain = "" }: { skin: Record<OverworldTile, TileSkin>; terrain?: string }) {',
      1,
    ],
    [
      '{(Object.keys(skin) as OverworldTile[]).map((tile) => (',
      '{(Object.keys(skin) as OverworldTile[]).filter((tile) => !terrain || terrain.includes(tile)).map((tile) => (',
      1,
    ],
  ],
};

function aplicarRetoques(codigo, archivo) {
  const retoques = RETOQUES[archivo];
  if (!retoques) return codigo;
  let salida = codigo;
  for (const [de, a, veces] of retoques) {
    const partes = salida.split(de);
    const cuenta = partes.length - 1;
    if (cuenta !== veces) {
      throw new Error(
        `[motor] ${archivo}: se esperaba que ${JSON.stringify(de)} apareciera ${veces} ${veces === 1 ? 'vez' : 'veces'} y aparece ${cuenta}.`,
      );
    }
    salida = partes.join(a);
  }
  return salida;
}

export function motorApi(rutaMotor = '/dh/api/motor') {
  const destino = `${rutaMotor.replace(/\/$/, '')}/campaigns/`;
  return {
    name: 'mesa-motor-api',
    enforce: 'pre',
    transform(code, id) {
      const archivo = String(id).split('?')[0].replace(/\\/g, '/');
      if (!/(^|\/)motor\/src\//.test(archivo)) return null;
      let salida = code;
      if (salida.includes(PREFIJO)) salida = salida.split(PREFIJO).join(destino);
      salida = aplicarRetoques(salida, archivo.split('/').pop() ?? '');
      if (salida === code) return null;
      return { code: salida, map: null };
    },
  };
}

export const viteMotor = motorApi;
export default motorApi;
