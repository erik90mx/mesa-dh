// Reescribe las rutas de campaña de los paneles del motor a la ruta de este servidor.
const PREFIJO = '/api/campaigns/';

export function motorApi(rutaMotor = '/dh/api/motor') {
  const destino = `${rutaMotor.replace(/\/$/, '')}/campaigns/`;
  return {
    name: 'mesa-motor-api',
    enforce: 'pre',
    transform(code, id) {
      const archivo = String(id).split('?')[0].replace(/\\/g, '/');
      if (!/(^|\/)motor\/src\//.test(archivo)) return null;
      if (!code.includes(PREFIJO)) return null;
      return { code: code.split(PREFIJO).join(destino), map: null };
    },
  };
}

export const viteMotor = motorApi;
export default motorApi;
