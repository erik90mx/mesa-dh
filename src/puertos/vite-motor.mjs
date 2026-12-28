// Reescribe las rutas de campaña de los paneles del motor a la ruta de este servidor
// y ajusta la presentación del mapa que vive en su canvas (sin tocar motor/).
const PREFIJO = '/api/campaigns/';

function vestirMapa(codigo, archivo) {
  const nombre = archivo.split('/').pop() ?? '';
  let salida = codigo.replaceAll(
    '"rgba(20, 16, 10, 0.8)"',
    '(typeof document !== "undefined" ? getComputedStyle(document.documentElement).getPropertyValue("--noche").trim() : "transparent")',
  ).replaceAll(
    '"rgba(20, 16, 10, 0.75)"',
    '(typeof document !== "undefined" ? getComputedStyle(document.documentElement).getPropertyValue("--noche").trim() : "transparent")',
  );
  if (nombre === 'regionPlaces.ts') {
    salida = salida
      .replace('const NAME_FONT = 11;', 'const NAME_FONT = 13;')
      .replace('const NAME_LINE = 13;', 'const NAME_LINE = 15;')
      .replaceAll('px sans-serif`', "px 'Ysabeau Office', sans-serif`")
      .replaceAll('11px sans-serif', "13px 'Ysabeau Office', sans-serif")
      .replaceAll('10px sans-serif', "13px 'Ysabeau Office', sans-serif")
      .replaceAll('20px serif', "20px 'Grenze', serif")
      .replaceAll(
        '"rgba(20, 16, 10, 0.8)"',
        '(typeof document !== "undefined" ? getComputedStyle(document.documentElement).getPropertyValue("--noche").trim() : "transparent")',
      )
      .replaceAll(
        '"rgba(20, 16, 10, 0.75)"',
        '(typeof document !== "undefined" ? getComputedStyle(document.documentElement).getPropertyValue("--noche").trim() : "transparent")',
      );
  }
  if (nombre === 'overworldDraw.ts') {
    salida = salida
      .replaceAll('11px sans-serif', "13px 'Ysabeau Office', sans-serif")
      .replaceAll('10px sans-serif', "13px 'Ysabeau Office', sans-serif")
      .replaceAll('20px serif', "20px 'Grenze', serif")
      .replaceAll(
        '"rgba(20, 16, 10, 0.75)"',
        '(typeof document !== "undefined" ? getComputedStyle(document.documentElement).getPropertyValue("--noche").trim() : "transparent")',
      )
      .replaceAll(
        '"rgba(20, 16, 10, 0.8)"',
        '(typeof document !== "undefined" ? getComputedStyle(document.documentElement).getPropertyValue("--noche").trim() : "transparent")',
      );
  }
  if (nombre === 'OverworldPanel.tsx') {
    salida = salida
      .replace(
        'const height = Math.max(320, Math.round(width * 0.72));',
        'const height = Math.min(640, Math.max(320, Math.round((window.visualViewport?.height ?? window.innerHeight) * 0.52)));',
      )
      .replace('<TileLegend skin={skin} />', '<TileLegend skin={skin} terrain={data?.map.terrain ?? ""} />');
  }
  if (nombre === 'OverworldTools.tsx') {
    salida = salida.replace(
      'export function TileLegend({ skin }: { skin: Record<OverworldTile, TileSkin> }) {',
      'export function TileLegend({ skin, terrain = "" }: { skin: Record<OverworldTile, TileSkin>; terrain?: string }) {',
    ).replace(
      '{(Object.keys(skin) as OverworldTile[]).map((tile) => (',
      '{(Object.keys(skin) as OverworldTile[]).filter((tile) => !terrain || terrain.includes(tile)).map((tile) => (',
    );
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
      salida = vestirMapa(salida, archivo);
      if (salida === code) return null;
      return { code: salida, map: null };
    },
  };
}

export const viteMotor = motorApi;
export default motorApi;
