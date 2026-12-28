// Reescribe las rutas de campaña de los paneles del motor a la ruta de este servidor
// y ajusta la presentación del mapa que vive en su canvas (sin tocar motor/).
const PREFIJO = '/api/campaigns/';
// Sus estilos ya vienen, teñidos y recortados, en estilos.gen.css: el original pisaría nuestra ropa.
const ESTILO_CRUDO = /^import "@\/app\/styles\/[^"]+\.css";\n/gm;
const NOCHE =
  '(typeof document !== "undefined" ? getComputedStyle(document.documentElement).getPropertyValue("--noche").trim() : "transparent")';
const LEGAL_VIEJO = `              <p className="rb-legal">
                {/* The source's own title: the book the reader has open, English or French, is the one credited. */}
                This work includes material taken from the {contents.source.title} (&ldquo;SRD 5.1&rdquo;) by
                Wizards of the Coast LLC, licensed under{" "}
                <a href={contents.source.licenseUrl} target="_blank" rel="noreferrer">
                  CC-BY-4.0
                </a>
                {t(". ")}
                <button type="button" className="rb-xref" onClick={() => onOpen("legal-information")}>
                  {t("Legal information")}
                </button>
              </p>`;
const LEGAL_NUEVO = `              <p className="rb-legal">
                Mesa DH es un proyecto de aficionados, sin fines de lucro. No es oficial ni lo respaldan Darrington Press o Critical Role.{" "}
                <a href="https://darringtonpress.com/license" target="_blank" rel="noreferrer">Licencia</a>{" · "}
                <a href="https://www.daggerheart.com/srd" target="_blank" rel="noreferrer">Reglas oficiales gratuitas</a>{" · "}
                <button type="button" className="rb-xref" onClick={() => onOpen("creditos")}>Créditos y licencia</button>
              </p>`;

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
  'RulebookReader.tsx': [
    ['"odm.rulebook.last"', '"mesa-dh.libro.ultima"', 1],
    ['"odm.rulebook.bookmarks"', '"mesa-dh.libro.separadores"', 1],
    ['"/api/rulebook"', '"/dh/api/rulebook"', 1],
    ['`/api/rulebook/pages/', '`/dh/api/rulebook/pages/', 1],
    ['"racial-traits"', '"en-dos-minutos"', 1],
    ['>Open Game Master<', '>Mesa DH<', 1],
    ['"/assets/ui/wax-seal-gold.webp"', '"/dh/dados.svg"', 1],
  ],
  'RulebookContents.tsx': [
    ['`/api/rulebook/search?q=', '`/dh/api/rulebook/search?q=', 1],
    ['>Open Game Master<', '>Mesa DH<', 1],
    [LEGAL_VIEJO, LEGAL_NUEVO, 1],
    ['t("At the table")', 't("At the table", { context: "rulebook.quick" })', 2],
  ],
  'RulebookPage.tsx': [
    ['from "./PagePrep"', 'from "@/components/rulebook/PagePrep"', 1],
  ],
};

// En los reemplazos, «/dh/» es la carpeta del sitio.
function aplicarRetoques(codigo, archivo, base) {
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
    salida = partes.join(a.replaceAll('/dh/', `${base}/`));
  }
  return salida;
}

export function motorApi(rutaMotor = '/dh/api/motor') {
  const destino = `${rutaMotor.replace(/\/$/, '')}/campaigns/`;
  const base = rutaMotor.replace(/\/api\/motor\/?$/, '');
  return {
    name: 'mesa-motor-api',
    enforce: 'pre',
    transform(code, id) {
      const archivo = String(id).split('?')[0].replace(/\\/g, '/');
      if (!/(^|\/)motor\/src\//.test(archivo)) return null;
      let salida = code.replace(ESTILO_CRUDO, '');
      if (salida.includes(PREFIJO)) salida = salida.split(PREFIJO).join(destino);
      salida = aplicarRetoques(salida, archivo.split('/').pop() ?? '', base);
      if (salida === code) return null;
      return { code: salida, map: null };
    },
  };
}

export const viteMotor = motorApi;
export default motorApi;

/**
 * En pantallas de tacto el efecto de ratón se queda pegado a lo último que se
 * tocó. Todo `:hover`, propio o del motor, cuenta solo donde hay ratón.
 */
export const soloRaton = {
  postcssPlugin: 'solo-raton',
  Once(raiz, { AtRule }) {
    raiz.walkRules((regla) => {
      // Dentro de :is() va junto con :active o :focus, que sí valen en tacto.
      const con = regla.selectors.filter((s) => s.replace(/:is\([^()]*\)/g, '').includes(':hover'));
      if (!con.length) return;
      for (let p = regla.parent; p; p = p.parent) if (p.type === 'atrule' && p.params.includes('hover')) return;
      const media = new AtRule({ name: 'media', params: '(hover: hover)' });
      media.append(regla.clone({ selectors: con }));
      regla.after(media);
      const sin = regla.selectors.filter((s) => !con.includes(s));
      if (sin.length) regla.selectors = sin;
      else regla.remove();
    });
  },
};
