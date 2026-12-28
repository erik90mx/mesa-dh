// El libro de reglas en español: prosa de content/libro y las fichas del contenido.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildIndexInSlices, searchRulebook, type RulebookIndex } from '@/lib/rulebook/search';
import type {
  QuickLink,
  RulebookChapter,
  RulebookKind,
  RulebookPart,
  RulebookSource,
  SearchHit,
  SearchResponse,
} from '@/lib/rulebook/types';
import type {
  AdversaryDef,
  AncestryDef,
  ArmorDef,
  BeastformDef,
  CardDef,
  ClassDef,
  CommunityDef,
  ContentPack,
  EffectAttack,
  EffectChange,
  EnvironmentDef,
  Feature,
  FeatureForm,
  ItemDef,
  SubclassDef,
  TransformationDef,
  WeaponDef,
} from '../shared/types.ts';
import {
  NOMBRE_DANO,
  NOMBRE_DISTANCIA,
  NOMBRE_DOMINIO,
  NOMBRE_RANGO,
  NOMBRE_RASGO,
  NOMBRE_TIPO_ADVERSARIO,
  NOMBRE_TIPO_CARTA,
  NOMBRE_TIPO_ENTORNO,
} from '../shared/nombres.ts';
import type {
  ContenidoLibro,
  EntradaLibro,
  PaginaLibro,
  PaginaLibroRespuesta,
} from '../shared/libro.ts';
import type { LoadedContent } from './content.ts';

export interface FuenteLibro {
  pack?: ContentPack;
  ix?: { pack: ContentPack };
  art?: Partial<LoadedContent['art']> | null;
  retratos?: Record<string, string[]>;
}

export interface Libro {
  readonly contenido: ContenidoLibro;
  pagina(id: string): PaginaLibroRespuesta | null;
  buscar(q: string): Promise<SearchResponse>;
}

interface IndiceCapitulo {
  id: string;
  numeral: string;
  titulo: string;
  resumen: string;
}

interface IndiceParte {
  id: string;
  numeral: string;
  titulo: string;
  resumen: string;
  capitulos: string[];
}

interface IndiceRapido {
  etiqueta: string;
  pagina: string;
  ancla?: string;
}

interface IndiceLibro {
  partes: IndiceParte[];
  capitulos: IndiceCapitulo[];
  rapidos: IndiceRapido[];
}

interface ProsaPagina {
  id: string;
  title: string;
  md: string;
}

interface SpecPagina {
  id: string;
  title: string;
  kind: RulebookKind;
  meta?: string;
  group?: string;
  family?: string;
  arte?: string;
  md: string | (() => string);
}

interface EstadoLibro {
  pages: PaginaLibro[];
  byId: Map<string, { page: PaginaLibro; index: number }>;
  chapters: RulebookChapter[];
  chapterById: Map<string, { id: string; numeral: string; title: string }>;
  contents: ContenidoLibro;
  index: RulebookIndex | null;
  indexPromise: Promise<RulebookIndex> | null;
  vocab: Vocabulario | null;
}

interface Vocabulario {
  set: Set<string>;
  lista: string[];
  porSinAcento: Map<string, string[]>;
}

const DIR_LIBRO = fileURLToPath(new URL('../../content/libro/', import.meta.url));
const FORMA_RASGO: Record<FeatureForm, string> = {
  action: 'acción',
  reaction: 'reacción',
  passive: 'pasivo',
};

const clampId = (base: string, max = 96): string => {
  if (base.length <= max) return base;
  return base.slice(0, max).replace(/-+$/g, '') || 'seccion';
};

function ordenarPorRangoYNombre<T extends { name: string; tier?: number }>(
  lista: readonly T[],
): T[] {
  return [...lista].sort((a, b) => {
    const rangoA = typeof a.tier === 'number' ? a.tier : 0;
    const rangoB = typeof b.tier === 'number' ? b.tier : 0;
    return rangoA - rangoB || a.name.localeCompare(b.name, 'es');
  });
}

function slug(texto: string): string {
  const base = texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'seccion';
}

function reservarId(base: string, usados: Set<string>): string {
  const limpio = clampId(base);
  if (!usados.has(limpio)) {
    usados.add(limpio);
    return limpio;
  }
  let n = 2;
  while (true) {
    const sufijo = `-${n}`;
    const candidato = `${clampId(limpio, 96 - sufijo.length)}${sufijo}`;
    if (!usados.has(candidato)) {
      usados.add(candidato);
      return candidato;
    }
    n += 1;
  }
}

function creadorAnclas(): (texto: string) => string {
  const usadas = new Set<string>();
  return (texto: string) => {
    const base = clampId(slug(texto));
    if (!usadas.has(base)) {
      usadas.add(base);
      return base;
    }
    let n = 2;
    while (true) {
      const sufijo = `-${n}`;
      const candidata = `${clampId(base, 96 - sufijo.length)}${sufijo}`;
      if (!usadas.has(candidata)) {
        usadas.add(candidata);
        return candidata;
      }
      n += 1;
    }
  };
}

function limpiarFormula(formula: string): string {
  return formula
    .replace(/\(\s*@prof(?:\s*\+\s*(\d+))?\s*\)/g, (_todo, bonus: string | undefined) =>
      bonus ? `(${bonus})` : '',
    )
    .replace(/@prof/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanearTexto(texto: string, permitirMarca: boolean): string {
  let limpio = texto
    .replace(/\(@prof\)/g, '')
    .replace(/@prof/g, '')
    .replace(/@Lookup/g, '')
    .replace(/\[object[^\]]*\]/g, '')
    .replace(/\bundefined\b/g, '');
  if (!permitirMarca) limpio = limpio.replace(/Daggerheart(?:™)?/gi, 'Mesa DH');
  return limpio;
}

function celda(texto: string): string {
  return texto
    .replace(/\r?\n+/g, ' ')
    .replace(/\|/g, '/')
    .replace(/\*+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function textoFeature(feature: Feature): string {
  if (feature.text.trim()) return feature.text.trim();
  const partes = [
    ...feature.actions.map((accion) => accion.text ?? ''),
    ...feature.effects.map((efecto) => efecto.text ?? ''),
  ].filter(Boolean);
  return partes.join('\n\n').trim();
}

function formatoCambio(cambio: EffectChange): string {
  let clave: string;
  if (cambio.key.startsWith('trait.')) {
    const rasgo = cambio.key.slice('trait.'.length) as keyof typeof NOMBRE_RASGO;
    clave = NOMBRE_RASGO[rasgo] ?? cambio.key.slice('trait.'.length);
  } else {
    const nombres: Record<string, string> = {
      evasion: 'Evasión',
      difficulty: 'Dificultad',
      'threshold.major': 'Umbral mayor',
      'threshold.severe': 'Umbral grave',
      'hp.max': 'PV máximos',
      'stress.max': 'Estrés máximo',
      'armor.max': 'Valor de armadura',
      proficiency: 'Competencia',
      'loadout.max': 'Espacios de armas',
      'roll.bonus': 'Bonificación a tiradas',
      'roll.dice': 'Dados de tirada',
      'damage.bonus': 'Bonificación de daño',
      'damage.dice': 'Dados de daño',
    };
    clave = nombres[cambio.key] ?? cambio.key.replace(/^other:/, '');
  }
  const valor = limpiarFormula(cambio.value);
  let efecto: string;
  switch (cambio.op) {
    case 'add':
      efecto = valor.startsWith('-') ? valor : `+${valor}`;
      break;
    case 'subtract':
      efecto = `-${valor}`;
      break;
    case 'override':
      efecto = `= ${valor}`;
      break;
    case 'multiply':
      efecto = `× ${valor}`;
      break;
    case 'upgrade':
      efecto = `mejora a ${valor}`;
      break;
    case 'downgrade':
      efecto = `baja a ${valor}`;
      break;
  }
  return `${clave} ${efecto}`;
}

function lineaAtaqueBestia(ataque: EffectAttack): string {
  const rasgo =
    ataque.trait === 'highest'
      ? 'el mejor rasgo'
      : ataque.trait
        ? NOMBRE_RASGO[ataque.trait]
        : '';
  const cualidades = [
    rasgo,
    NOMBRE_DISTANCIA[ataque.range],
    `${limpiarFormula(ataque.damage)} ${ataque.types.map((tipo) => NOMBRE_DANO[tipo]).join(' y ')}`.trim(),
  ].filter(Boolean);
  return `**Ataque** ${ataque.name}: ${cualidades.join(', ')}`;
}

function mdClase(
  clase: ClassDef,
  subclases: SubclassDef[],
  nombresPorId: Map<string, string>,
): string {
  const anclas = creadorAnclas();
  const salida: string[] = [];
  salida.push(clase.text.trim(), '');
  salida.push(`**Dominios** ${clase.domains.map((dominio) => NOMBRE_DOMINIO[dominio]).join(' y ')}`);
  salida.push(`**PV** ${clase.hp}`);
  salida.push(`**Evasión** ${clase.evasion}`, '');

  salida.push(`## Rasgo de Esperanza: ${clase.hope.name} {#${anclas('rasgo-de-esperanza')}}`, '');
  salida.push(textoFeature(clase.hope), '');

  if (clase.features.length > 0) {
    salida.push(`## Rasgos de clase {#${anclas('rasgos-de-clase')}}`, '');
    for (const rasgo of clase.features) {
      salida.push(`### ${rasgo.name} {#${anclas(rasgo.name)}}`, '');
      salida.push(textoFeature(rasgo), '');
    }
  }

  salida.push(`## Objetos iniciales {#${anclas('objetos-iniciales')}}`, '');
  const nombres = (ids: readonly string[]): string[] =>
    ids.map((id) => nombresPorId.get(id)).filter((nombre): nombre is string => Boolean(nombre));
  const takes = nombres(clase.take);
  const choiceA = nombres(clase.choiceA);
  const choiceB = nombres(clase.choiceB);
  if (takes.length > 0) salida.push(`- ${takes.join(', ')}`);
  if (choiceA.length > 0) salida.push(`- Uno de: ${choiceA.join(' o ')}`);
  if (choiceB.length > 0) salida.push(`- Uno de: ${choiceB.join(' o ')}`);
  if (takes.length === 0 && choiceA.length === 0 && choiceB.length === 0) salida.push('- Ninguno');
  salida.push('');

  if (subclases.length > 0) {
    salida.push(`## Subclases {#${anclas('subclases')}}`, '');
    for (const subclase of subclases) {
      salida.push(`### ${subclase.name} {#${anclas(subclase.name)}}`, '');
      salida.push(subclase.text.trim(), '');
      salida.push(
        `**Rasgo de conjuro** ${subclase.cast ? NOMBRE_RASGO[subclase.cast] : 'Ninguno'}`,
        '',
      );
      const bloques: Array<[string, readonly Feature[]]> = [
        ['Fundamento', subclase.foundation],
        ['Especialización', subclase.specialization],
        ['Maestría', subclase.mastery],
      ];
      for (const [nombre, rasgos] of bloques) {
        salida.push(`#### ${nombre} {#${anclas(`${subclase.name} ${nombre}`)}}`, '');
        if (rasgos.length === 0) {
          salida.push('Ninguno.', '');
          continue;
        }
        for (const rasgo of rasgos) {
          salida.push(`**${rasgo.name}.** ${textoFeature(rasgo)}`, '');
        }
      }
    }
  }

  salida.push(`## Preguntas de trasfondo {#${anclas('preguntas-de-trasfondo')}}`, '');
  for (const pregunta of clase.questions) salida.push(`- ${pregunta}`);
  if (clase.questions.length === 0) salida.push('- Ninguna');
  salida.push('');

  salida.push(`## Conexiones {#${anclas('conexiones')}}`, '');
  for (const conexion of clase.connections) salida.push(`- ${conexion}`);
  if (clase.connections.length === 0) salida.push('- Ninguna');

  return `${salida.join('\n').trim()}\n`;
}

function mdAscendencia(ascendencia: AncestryDef): string {
  const anclas = creadorAnclas();
  const salida: string[] = [];
  salida.push(ascendencia.text.trim(), '');
  salida.push(`## ${ascendencia.first.name} {#${anclas(ascendencia.first.name)}}`, '');
  salida.push(textoFeature(ascendencia.first), '');
  salida.push(`## ${ascendencia.second.name} {#${anclas(ascendencia.second.name)}}`, '');
  salida.push(textoFeature(ascendencia.second));
  return `${salida.join('\n').trim()}\n`;
}

function mdComunidad(comunidad: CommunityDef): string {
  const anclas = creadorAnclas();
  return [
    comunidad.text.trim(),
    '',
    `## ${comunidad.feature.name} {#${anclas(comunidad.feature.name)}}`,
    '',
    textoFeature(comunidad.feature),
  ]
    .join('\n')
    .trim()
    .concat('\n');
}

function mdTransformacion(transformacion: TransformationDef): string {
  const anclas = creadorAnclas();
  const salida: string[] = [transformacion.text.trim(), ''];
  if (transformacion.features.length > 0) {
    salida.push(`## Rasgos {#${anclas('rasgos')}}`, '');
    for (const rasgo of transformacion.features) {
      salida.push(`### ${rasgo.name} {#${anclas(rasgo.name)}}`, '');
      salida.push(textoFeature(rasgo), '');
    }
  }
  if (transformacion.questions.length > 0) {
    salida.push(`## Preguntas {#${anclas('preguntas')}}`, '');
    for (const pregunta of transformacion.questions) salida.push(`- ${pregunta}`);
  }
  return `${salida.join('\n').trim()}\n`;
}

function mdCarta(carta: CardDef): string {
  return [`**Costo de recuperar** ${carta.recall}`, '', carta.text.trim()].join('\n').concat('\n');
}

function mdArmas(armas: WeaponDef[]): string {
  const ordenadas = [...armas].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const conEspecial = ordenadas.some((arma) => arma.features.length > 0);
  const filas = ordenadas.map((arma) => {
    const rasgoAlcance = `${NOMBRE_RASGO[arma.trait]}, ${NOMBRE_DISTANCIA[arma.range]}`;
    const dano = `${limpiarFormula(arma.damage)} ${arma.types.map((tipo) => NOMBRE_DANO[tipo]).join(' y ')}`.trim();
    const especial = arma.features
      .map((rasgo) => `${rasgo.name}: ${rasgo.text}`)
      .join('; ');
    const manos = `${arma.hands} ${arma.hands === 1 ? 'mano' : 'manos'}`;
    const celdas = [celda(arma.name), celda(rasgoAlcance), celda(dano), manos];
    if (conEspecial) celdas.push(celda(especial));
    return `| ${celdas.join(' | ')} |`;
  });
  const cabecera = conEspecial
    ? ['| Arma | Rasgo y alcance | Daño | Manos | Rasgo especial |', '| --- | --- | --- | --- | --- |']
    : ['| Arma | Rasgo y alcance | Daño | Manos |', '| --- | --- | --- | --- |'];
  return [...cabecera, ...filas].join('\n').concat('\n');
}

function mdArmaduras(armaduras: ArmorDef[]): string {
  const salida: string[] = [];
  for (const tier of [1, 2, 3, 4] as const) {
    const delRango = armaduras
      .filter((armadura) => armadura.tier === tier)
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
    if (delRango.length === 0) continue;
    const conEspecial = delRango.some((armadura) => armadura.features.length > 0);
    salida.push(`## ${NOMBRE_RANGO[tier]} {#rango-${tier}}`, '');
    salida.push(
      ...(conEspecial
        ? ['| Armadura | Valor | Umbrales | Rasgo especial |', '| --- | --- | --- | --- |']
        : ['| Armadura | Valor | Umbrales |', '| --- | --- | --- |']),
    );
    for (const armadura of delRango) {
      const especial = armadura.features
        .map((rasgo) => `${rasgo.name}: ${rasgo.text}`)
        .join('; ');
      const celdas = [celda(armadura.name), String(armadura.score), `${armadura.major} / ${armadura.severe}`];
      if (conEspecial) celdas.push(celda(especial));
      salida.push(`| ${celdas.join(' | ')} |`);
    }
    salida.push('');
  }
  return `${salida.join('\n').trim()}\n`;
}

function mdObjetos(items: ItemDef[]): string {
  const anclas = creadorAnclas();
  const salida: string[] = [];
  for (const item of [...items].sort((a, b) => a.name.localeCompare(b.name, 'es'))) {
    salida.push(`### ${item.name} {#${anclas(item.name)}}`, '');
    if (item.text.trim()) salida.push(item.text.trim(), '');
  }
  return `${salida.join('\n').trim()}\n`;
}

function mdBestias(formas: BeastformDef[]): string {
  const anclas = creadorAnclas();
  const salida: string[] = [];
  for (const forma of formas) {
    salida.push(`## ${forma.name} {#${anclas(forma.name)}}`, '');
    salida.push(`**Ejemplos** ${forma.examples.trim()}`);
    const ataques = forma.effects.flatMap((efecto) => (efecto.attack ? [efecto.attack] : []));
    for (const ataque of ataques) salida.push(lineaAtaqueBestia(ataque));
    const cambios = forma.effects.flatMap((efecto) => efecto.changes.map(formatoCambio));
    if (cambios.length > 0) salida.push(`**Cambios** ${cambios.join(', ')}`);
    if (forma.advantageOn.length > 0) salida.push(`**Ventajas** ${forma.advantageOn.join(', ')}`);
    salida.push('');
    for (const efecto of forma.effects) {
      if (efecto.text?.trim()) salida.push(efecto.text.trim(), '');
    }
    for (const rasgo of forma.features) {
      salida.push(`**${rasgo.name}.** ${textoFeature(rasgo)}`, '');
    }
  }
  return `${salida.join('\n').trim()}\n`;
}

function mdAdversario(adversario: AdversaryDef): string {
  const salida: string[] = [adversario.text.trim(), ''];
  salida.push(`**Dificultad** ${adversario.difficulty}`);
  if (adversario.major === null || adversario.severe === null) {
    salida.push('**Umbrales** Cae con cualquier daño');
  } else {
    salida.push(`**Umbrales** Mayor ${adversario.major} / Grave ${adversario.severe}`);
  }
  salida.push(`**PV** ${adversario.hp}`);
  salida.push(`**Estrés** ${adversario.stress}`);

  const bonificacion = adversario.attack.bonus;
  const bono =
    typeof bonificacion === 'number' && Number.isFinite(bonificacion)
      ? `${bonificacion >= 0 ? '+' : ''}${bonificacion}`
      : null;
  const nombreAtaque = bono ? `${adversario.attack.name} ${bono}` : adversario.attack.name;
  const tipos = adversario.attack.damage.types
    .map((tipo) => NOMBRE_DANO[tipo])
    .join(' y ');
  const alternativo = adversario.attack.damage.alt
    ? ` (${limpiarFormula(adversario.attack.damage.alt)} cuando la horda tiene la mitad o más de sus PV)`
    : '';
  const directo = adversario.attack.damage.direct ? ', directo' : '';
  salida.push(
    `**Ataque** ${nombreAtaque}, ${NOMBRE_DISTANCIA[adversario.attack.range]}, ${limpiarFormula(adversario.attack.damage.formula)} ${tipos}${directo}${alternativo}`,
  );

  if (adversario.experiences.length > 0) {
    const experiencias = adversario.experiences
      .map((experiencia) => {
        const valor = experiencia.value >= 0 ? `+${experiencia.value}` : `${experiencia.value}`;
        return `${experiencia.name} ${valor}`;
      })
      .join(', ');
    salida.push(`**Experiencias** ${experiencias}`);
  }

  const estadoResistencia = (valor: 'resist' | 'immune'): string =>
    valor === 'resist' ? 'resistente' : 'inmune';
  const resistencias: string[] = [];
  if (adversario.resist.physical !== 'none') {
    resistencias.push(`${estadoResistencia(adversario.resist.physical)} a daño físico`);
  }
  if (adversario.resist.magical !== 'none') {
    resistencias.push(`${estadoResistencia(adversario.resist.magical)} a daño mágico`);
  }
  if (resistencias.length > 0) salida.push(`**Resistencias** ${resistencias.join('; ')}`);
  salida.push(`**Motivos y tácticas** ${adversario.motives.trim()}`, '');

  for (const rasgo of adversario.features) {
    salida.push(`**${rasgo.name}, ${FORMA_RASGO[rasgo.form]}.** ${textoFeature(rasgo)}`, '');
  }
  return `${salida.join('\n').trim()}\n`;
}

function mdEntorno(
  entorno: EnvironmentDef,
  adversariosPorPagina: Map<string, string>,
  nombresAdversario: Map<string, string>,
): string {
  const anclas = creadorAnclas();
  const salida: string[] = [entorno.text.trim(), ''];
  salida.push(`**Impulsos** ${entorno.impulses.trim()}`);
  salida.push(`**Dificultad** ${entorno.difficulty ?? 'Variable'}`);
  const enlaces = entorno.adversaries
    .map((id) => {
      const pagina = adversariosPorPagina.get(id);
      const nombre = nombresAdversario.get(id);
      return pagina && nombre ? `[${nombre}](page:${pagina})` : null;
    })
    .filter((enlace): enlace is string => Boolean(enlace));
  salida.push(`**Adversarios** ${enlaces.length > 0 ? enlaces.join(', ') : 'Ninguno'}`, '');

  for (const rasgo of entorno.features) {
    salida.push(`## ${rasgo.name} {#${anclas(rasgo.name)}}`, '');
    salida.push(textoFeature(rasgo));
    if (rasgo.questions?.trim()) {
      salida.push('');
      salida.push(`**Preguntas** ${rasgo.questions.trim()}`);
    }
    salida.push('');
  }
  return `${salida.join('\n').trim()}\n`;
}

function parseProsa(markdown: string): ProsaPagina[] {
  const lineas = markdown.replace(/\r\n?/g, '\n').split('\n');
  const paginas: ProsaPagina[] = [];
  let actual: { id: string; title: string; lineas: string[] } | null = null;
  const cerrar = () => {
    if (!actual) return;
    paginas.push({
      id: actual.id,
      title: actual.title,
      md: actual.lineas.join('\n').trim(),
    });
  };
  for (const linea of lineas) {
    const heading = /^#\s+(.+?)\s*$/.exec(linea);
    if (heading) {
      cerrar();
      const original = heading[1]!.trim();
      const explicito = /^(.*?)\s*\{#([a-z0-9-]+)\}\s*$/.exec(original);
      const title = (explicito?.[1] ?? original).trim();
      const id = explicito?.[2] ?? slug(title);
      actual = { id, title, lineas: [] };
      continue;
    }
    if (actual) actual.lineas.push(linea);
  }
  cerrar();
  return paginas;
}

function leerIndice(dir: string): IndiceLibro {
  const valor = JSON.parse(readFileSync(join(dir, 'indice.json'), 'utf8')) as Partial<IndiceLibro>;
  const capitulos = Array.isArray(valor.capitulos) ? valor.capitulos : [];
  const partes = Array.isArray(valor.partes) ? valor.partes : [];
  const rapidos = Array.isArray(valor.rapidos) ? valor.rapidos : [];
  return { partes, capitulos, rapidos };
}

function resolverDir(dir?: string): string {
  if (!dir) return DIR_LIBRO;
  const candidatos = [dir, join(dir, 'libro')];
  for (const candidato of candidatos) {
    if (existsSync(join(candidato, 'indice.json'))) return candidato;
  }
  return dir;
}

function sinAcentos(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function normalizarConsulta(q: string, estado: EstadoLibro): string {
  const indice = estado.index;
  if (!indice) return q;
  if (!estado.vocab) {
    const set = new Set<string>();
    for (const pagina of indice.pages) {
      for (const palabra of pagina.wordStems.keys()) set.add(palabra);
    }
    const lista = [...set].sort((a, b) => a.localeCompare(b, 'es'));
    const porSinAcento = new Map<string, string[]>();
    for (const palabra of lista) {
      const clave = sinAcentos(palabra);
      const actual = porSinAcento.get(clave);
      if (actual) actual.push(palabra);
      else porSinAcento.set(clave, [palabra]);
    }
    estado.vocab = { set, lista, porSinAcento };
  }
  const vocab = estado.vocab;
  const Palabra = /[\p{L}\p{M}\p{N}]+(?:['’_-][\p{L}\p{M}\p{N}]+)*/gu;
  const coincidencias = [...q.matchAll(Palabra)];
  if (coincidencias.length === 0) return q;
  let salida = '';
  let ultimo = 0;
  coincidencias.forEach((coincidencia, posicion) => {
    const token = coincidencia[0];
    const inicio = coincidencia.index ?? 0;
    salida += q.slice(ultimo, inicio);
    salida += corregirPalabra(token, posicion === coincidencias.length - 1, vocab);
    ultimo = inicio + token.length;
  });
  salida += q.slice(ultimo);
  return salida;
}

function corregirPalabra(token: string, esUltima: boolean, vocab: Vocabulario): string {
  const clave = token.normalize('NFKC').toLowerCase();
  if (vocab.set.has(clave)) return token;
  const sin = sinAcentos(clave);
  const candidatos = vocab.porSinAcento.get(sin);
  if (candidatos && candidatos.length > 0) return candidatos[0]!;
  if (esUltima) {
    if (vocab.lista.some((palabra) => palabra.startsWith(clave))) return token;
    const prefijo = vocab.lista.find((palabra) => sinAcentos(palabra).startsWith(sin));
    if (prefijo) return prefijo;
  }
  return token;
}

const PAGINAS_PREFERIDAS: Record<string, string> = {
  escondido: 'estados',
  escondida: 'estados',
  escondidos: 'estados',
  escondidas: 'estados',
  critico: 'tiradas',
  critica: 'tiradas',
  criticos: 'tiradas',
  criticas: 'tiradas',
};

function palabrasDeTexto(texto: string): string[] {
  return sinAcentos(texto).match(/[a-z0-9]+/g) ?? [];
}

function contienePalabra(texto: string, palabras: string[]): boolean {
  const tokens = palabrasDeTexto(texto);
  return palabras.some((palabra) =>
    tokens.some(
      (token) =>
        token === palabra || (token.startsWith(palabra) && token.length - palabra.length <= 2),
    ),
  );
}

function reordenarResultados(
  hits: SearchHit[],
  estado: EstadoLibro,
  consulta: string,
): SearchHit[] {
  const clave = sinAcentos(consulta).replace(/[^a-z0-9]+/g, ' ').trim();
  const palabras = clave.split(' ').filter((palabra) => palabra.length > 1);
  const preferida = PAGINAS_PREFERIDAS[clave];
  let lista = [...hits];
  if (preferida) {
    const encontrada = lista.findIndex((hit) => hit.page === preferida);
    if (encontrada >= 0) {
      const [elegida] = lista.splice(encontrada, 1);
      if (elegida) lista = [elegida, ...lista];
    } else if (estado.index) {
      const pagina = estado.byId.get(preferida)?.page;
      if (pagina) {
        const consultaPagina = preferida === 'estados' ? 'oculto' : pagina.title;
        const alternos = searchRulebook(estado.index, consultaPagina, 40);
        const elegida = alternos.find((hit) => hit.page === preferida);
        if (elegida) lista = [elegida, ...lista];
      }
    }
  }
  const prioridad = (hit: SearchHit): number => {
    if (preferida && hit.page === preferida) return 2;
    if (
      hit.kind === 'rules' &&
      (contienePalabra(hit.title, palabras) || contienePalabra(hit.heading ?? '', palabras))
    ) {
      return 1;
    }
    return 0;
  };
  return lista
    .map((hit, orden) => ({ hit, orden }))
    .sort((a, b) => {
      const prioridadA = prioridad(a.hit);
      const prioridadB = prioridad(b.hit);
      if (prioridadA !== prioridadB) return prioridadB - prioridadA;
      return b.hit.score - a.hit.score || a.orden - b.orden;
    })
    .map(({ hit }) => hit);
}

export function crearLibro(fuente: FuenteLibro, dir?: string): Libro {
  let estado: EstadoLibro | null = null;

  function armar(): EstadoLibro {
    if (estado) return estado;
    const pack = fuente.pack ?? fuente.ix?.pack;
    if (!pack) throw new Error('El libro necesita el contenido del juego.');
    const dirLibro = resolverDir(dir);
    const indice = leerIndice(dirLibro);
    const art = fuente.art ?? {};
    const retratos = art.retratos ?? fuente.retratos ?? {};
    const usados = new Set<string>();

    const prosaPorCapitulo = new Map<string, ProsaPagina[]>();
    for (const capitulo of indice.capitulos) {
      const archivo = join(dirLibro, `${capitulo.id}.md`);
      const paginas = existsSync(archivo) ? parseProsa(readFileSync(archivo, 'utf8')) : [];
      prosaPorCapitulo.set(
        capitulo.id,
        paginas.map((pagina) => ({ ...pagina, id: reservarId(pagina.id, usados) })),
      );
    }

    const nombresPorId = new Map<string, string>();
    const registrarNombres = (lista: readonly { id: string; name: string }[]) => {
      for (const entrada of lista) nombresPorId.set(entrada.id, entrada.name);
    };
    for (const lista of [
      pack.classes,
      pack.subclasses,
      pack.ancestries,
      pack.communities,
      pack.transformations,
      pack.cards,
      pack.weapons,
      pack.armors,
      pack.items,
      pack.beastforms,
      pack.adversaries,
      pack.environments,
    ]) {
      registrarNombres(lista ?? []);
    }

    const arteDe = (id: string, tipo?: 'adversario' | 'entorno', propio?: string | null): string | undefined => {
      if (tipo === 'adversario') {
        const ruta = art.adversarios?.[id];
        if (typeof ruta === 'string' && ruta) return ruta;
        if (propio) return propio;
      }
      if (tipo === 'entorno') {
        const ruta = art.entornos?.[id];
        if (typeof ruta === 'string' && ruta) return ruta;
        if (propio) return propio;
      }
      const lista = retratos[id];
      if (typeof lista === 'string' && lista) return lista;
      if (Array.isArray(lista) && typeof lista[0] === 'string' && lista[0]) return lista[0];
      return undefined;
    };

    const adversariosPorPagina = new Map<string, string>();
    const nombresAdversario = new Map<string, string>();

    const especificaciones = new Map<string, SpecPagina[]>();
    for (const capitulo of indice.capitulos) {
      const specs: SpecPagina[] = [];
      for (const prosa of prosaPorCapitulo.get(capitulo.id) ?? []) {
        specs.push({ id: prosa.id, title: prosa.title, kind: 'rules', md: prosa.md });
      }

      if (capitulo.id === 'clases') {
        for (const clase of ordenarPorRangoYNombre(pack.classes ?? [])) {
          const id = reservarId(`clase-${slug(clase.name)}`, usados);
          const subclases = (pack.subclasses ?? []).filter((subclase) => subclase.classId === clase.id);
          specs.push({
            id,
            title: clase.name,
            kind: 'class',
            arte: arteDe(clase.id),
            md: () => mdClase(clase, subclases, nombresPorId),
          });
        }
      } else if (capitulo.id === 'herencia') {
        for (const ascendencia of ordenarPorRangoYNombre(pack.ancestries ?? [])) {
          const id = reservarId(`ascendencia-${slug(ascendencia.name)}`, usados);
          specs.push({
            id,
            title: ascendencia.name,
            kind: 'race',
            group: 'Ascendencias',
            arte: arteDe(ascendencia.id),
            md: () => mdAscendencia(ascendencia),
          });
        }
        for (const comunidad of ordenarPorRangoYNombre(pack.communities ?? [])) {
          const id = reservarId(`comunidad-${slug(comunidad.name)}`, usados);
          specs.push({
            id,
            title: comunidad.name,
            kind: 'race',
            group: 'Comunidades',
            md: () => mdComunidad(comunidad),
          });
        }
        for (const transformacion of ordenarPorRangoYNombre(pack.transformations ?? [])) {
          const id = reservarId(`transformacion-${slug(transformacion.name)}`, usados);
          specs.push({
            id,
            title: transformacion.name,
            kind: 'race',
            group: 'Transformaciones',
            md: () => mdTransformacion(transformacion),
          });
        }
      } else if (capitulo.id === 'cartas') {
        const cartas = [...(pack.cards ?? [])].sort(
          (a, b) =>
            a.domain.localeCompare(b.domain) ||
            a.level - b.level ||
            a.name.localeCompare(b.name, 'es'),
        );
        for (const carta of cartas) {
          const id = reservarId(`carta-${slug(carta.name)}`, usados);
          specs.push({
            id,
            title: carta.name,
            kind: 'spell',
            meta: `${NOMBRE_TIPO_CARTA[carta.type]} de nivel ${carta.level}`,
            group: NOMBRE_DOMINIO[carta.domain],
            family: NOMBRE_DOMINIO[carta.domain],
            md: () => mdCarta(carta),
          });
        }
      } else if (capitulo.id === 'equipo') {
        for (const tier of [1, 2, 3, 4] as const) {
          const principales = (pack.weapons ?? []).filter(
            (arma) => arma.tier === tier && !arma.secondary,
          );
          const idPrincipales = reservarId(`armas-principales-${tier}`, usados);
          specs.push({
            id: idPrincipales,
            title: `Armas principales de rango ${tier}`,
            kind: 'item',
            group: 'Armas',
            md: () => mdArmas(principales),
          });
        }
        for (const tier of [1, 2, 3, 4] as const) {
          const secundarias = (pack.weapons ?? []).filter(
            (arma) => arma.tier === tier && arma.secondary,
          );
          const idSecundarias = reservarId(`armas-secundarias-${tier}`, usados);
          specs.push({
            id: idSecundarias,
            title: `Armas secundarias de rango ${tier}`,
            kind: 'item',
            group: 'Armas',
            md: () => mdArmas(secundarias),
          });
        }
        const armaduras = pack.armors ?? [];
        specs.push({
          id: reservarId('armaduras', usados),
          title: 'Armaduras',
          kind: 'item',
          group: 'Armaduras',
          md: () => mdArmaduras(armaduras),
        });
        const objetos = (pack.items ?? []).filter((item) => item.kind !== 'consumable');
        specs.push({
          id: reservarId('objetos', usados),
          title: 'Objetos',
          kind: 'item',
          group: 'Objetos',
          md: () => mdObjetos(objetos),
        });
        const consumibles = (pack.items ?? []).filter((item) => item.kind === 'consumable');
        specs.push({
          id: reservarId('consumibles', usados),
          title: 'Consumibles',
          kind: 'item',
          group: 'Objetos',
          md: () => mdObjetos(consumibles),
        });
      } else if (capitulo.id === 'bestias') {
        for (const tier of [1, 2, 3, 4] as const) {
          const formas = (pack.beastforms ?? []).filter((forma) => forma.tier === tier);
          const id = reservarId(`bestias-${tier}`, usados);
          specs.push({
            id,
            title: `Formas de bestia de rango ${tier}`,
            kind: 'race',
            group: NOMBRE_RANGO[tier],
            md: () => mdBestias(formas),
          });
        }
      } else if (capitulo.id === 'adversarios') {
        for (const adversario of ordenarPorRangoYNombre(pack.adversaries ?? [])) {
          const id = reservarId(`adversario-${slug(adversario.name)}`, usados);
          adversariosPorPagina.set(adversario.id, id);
          nombresAdversario.set(adversario.id, adversario.name);
          specs.push({
            id,
            title: adversario.name,
            kind: 'monster',
            group: NOMBRE_RANGO[adversario.tier],
            meta: `${NOMBRE_TIPO_ADVERSARIO[adversario.type]}, rango ${adversario.tier}`,
            arte: arteDe(adversario.id, 'adversario', adversario.art),
            md: () => mdAdversario(adversario),
          });
        }
      } else if (capitulo.id === 'entornos') {
        for (const entorno of ordenarPorRangoYNombre(pack.environments ?? [])) {
          const id = reservarId(`entorno-${slug(entorno.name)}`, usados);
          specs.push({
            id,
            title: entorno.name,
            kind: 'monster',
            group: NOMBRE_RANGO[entorno.tier],
            meta: `${NOMBRE_TIPO_ENTORNO[entorno.type]}, rango ${entorno.tier}`,
            arte: arteDe(entorno.id, 'entorno', entorno.art),
            md: () => mdEntorno(entorno, adversariosPorPagina, nombresAdversario),
          });
        }
      }
      especificaciones.set(capitulo.id, specs);
    }

    const pages: PaginaLibro[] = [];
    const chapters: RulebookChapter[] = [];
    const chapterById = new Map<string, { id: string; numeral: string; title: string }>();
    for (const capitulo of indice.capitulos) {
      const specs = especificaciones.get(capitulo.id) ?? [];
      const pageIds: string[] = [];
      for (const spec of specs) {
        const permitirMarca = spec.id === 'creditos';
        const raw = typeof spec.md === 'function' ? spec.md() : spec.md;
        const page: PaginaLibro = {
          id: spec.id,
          chapter: capitulo.id,
          title: sanearTexto(spec.title, permitirMarca),
          kind: spec.kind,
          md: sanearTexto(raw, permitirMarca),
          ...(spec.meta ? { meta: sanearTexto(spec.meta, false) } : {}),
          ...(spec.group ? { group: sanearTexto(spec.group, false) } : {}),
          ...(spec.family ? { family: sanearTexto(spec.family, false) } : {}),
          ...(spec.arte ? { arte: spec.arte } : {}),
        };
        pages.push(page);
        pageIds.push(page.id);
      }
      const chapter: RulebookChapter = {
        id: capitulo.id,
        numeral: capitulo.numeral,
        title: capitulo.titulo,
        blurb: capitulo.resumen,
        pages: pageIds,
      };
      chapters.push(chapter);
      chapterById.set(capitulo.id, {
        id: capitulo.id,
        numeral: capitulo.numeral,
        title: capitulo.titulo,
      });
    }

    const byId = new Map<string, { page: PaginaLibro; index: number }>();
    pages.forEach((page, index) => byId.set(page.id, { page, index }));

    const source: RulebookSource = {
      title: 'Libro de reglas de Mesa DH',
      publisher: 'Mesa DH',
      license: 'Licencia de Juego de la Comunidad de Darrington Press (DPCGL)',
      licenseUrl: 'https://darringtonpress.com/license',
      conversion: 'Traducción y conversión al español para Mesa DH.',
    };
    const parts: RulebookPart[] = indice.partes.map((parte) => ({
      id: parte.id,
      numeral: parte.numeral,
      title: parte.titulo,
      blurb: parte.resumen,
      chapters: parte.capitulos,
    }));
    const chaptersContenido = chapters.map((chapter) => ({
      id: chapter.id,
      numeral: chapter.numeral,
      title: chapter.title,
      blurb: chapter.blurb,
      entries: chapter.pages.map((id): EntradaLibro => {
        const encontrada = byId.get(id)!;
        const page = encontrada.page;
        return {
          id: page.id,
          title: page.title,
          kind: page.kind,
          ...(page.meta ? { meta: page.meta } : {}),
          ...(page.group ? { group: page.group } : {}),
          ...(page.family ? { family: page.family } : {}),
          ...(page.arte ? { arte: page.arte } : {}),
          folio: encontrada.index + 1,
        };
      }),
    }));
    const quick: QuickLink[] = indice.rapidos.map((rapido) => ({
      label: rapido.etiqueta,
      page: rapido.pagina,
      ...(rapido.ancla ? { at: rapido.ancla } : {}),
    }));
    const contents: ContenidoLibro = {
      source,
      parts,
      chapters: chaptersContenido,
      quick,
      pageCount: pages.length,
    };

    estado = {
      pages,
      byId,
      chapters,
      chapterById,
      contents,
      index: null,
      indexPromise: null,
      vocab: null,
    };
    return estado;
  }

  function pagina(id: string): PaginaLibroRespuesta | null {
    const actual = armar();
    const encontrada = actual.byId.get(id);
    if (!encontrada) return null;
    const { chapter: chapterId, ...page } = encontrada.page;
    const capitulo = actual.chapterById.get(chapterId)!;
    const enlace = (posicion: number) => {
      const vecina = actual.pages[posicion];
      return vecina ? { id: vecina.id, title: vecina.title } : null;
    };
    return {
      page: { ...page, folio: encontrada.index + 1 },
      chapter: { id: capitulo.id, numeral: capitulo.numeral, title: capitulo.title },
      prev: enlace(encontrada.index - 1),
      next: enlace(encontrada.index + 1),
    };
  }

  async function buscar(q: string): Promise<SearchResponse> {
    const actual = armar();
    if (!actual.index) {
      if (!actual.indexPromise) {
        actual.indexPromise = buildIndexInSlices(
          actual.pages,
          actual.chapters.map((chapter) => ({
            id: chapter.id,
            numeral: chapter.numeral,
            title: chapter.title,
          })),
          24,
          'spanish',
        )
          .then((indice) => {
            actual.index = indice;
            return indice;
          })
          .finally(() => {
            actual.indexPromise = null;
          });
      }
      await actual.indexPromise;
    }
    const consulta = normalizarConsulta(q, actual);
    const hits = searchRulebook(actual.index!, consulta, 40);
    return { hits: reordenarResultados(hits, actual, consulta) };
  }

  return {
    get contenido() {
      return armar().contents;
    },
    pagina,
    buscar,
  };
}
