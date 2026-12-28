// Pestañas de la mesa: ids del motor, hash y clave de refresco. Sin React ni DOM.
import type { LucideIcon } from 'lucide-react';
import { BookOpen, Map as MapIcon, MessageSquare, Swords, StickyNote, Users } from 'lucide-react';
import { visiblePanelTabs } from '@/lib/dm/table-tabs';

/** Las seis pestañas que la mesa toma del juego hermano, en su orden. */
export const PESTANAS_MOTOR = ['party', 'battle', 'map', 'story', 'notes', 'chat'] as const;
export const PESTANAS_MESA = PESTANAS_MOTOR;
export type PestanaMesa = (typeof PESTANAS_MOTOR)[number];

export type PestanaDef = [PestanaMesa, string, LucideIcon, string];

const CONJUNTO = new Set<string>(PESTANAS_MOTOR);

export function esPestana(valor: unknown): valor is PestanaMesa {
  return typeof valor === 'string' && CONJUNTO.has(valor);
}

export interface EntradaPestanas {
  /** Combate con adversarios en la vista. */
  hasBattleMap?: boolean;
  enCombate?: boolean;
  /** Número de miembros de la partida, o la lista misma. */
  miembros?: number | readonly unknown[];
  members?: number | readonly unknown[];
}

const PRESENTACION: Record<PestanaMesa, [string, LucideIcon, string]> = {
  party: ['Grupo', Users, 'Personajes, salud y vínculos del grupo.'],
  battle: ['Combate', Swords, 'Los adversarios del combate en curso.'],
  map: ['Mapa', MapIcon, 'El mapa de la región y los lugares que el grupo conoce.'],
  story: ['Historia', BookOpen, 'Capítulos, codex, misiones, cronología, hechos y cuentas.'],
  notes: ['Notas', StickyNote, 'Notas de la partida; quien creó la partida aprueba sugerencias.'],
  chat: ['Chat', MessageSquare, 'Chat privado entre jugadores. El DJ no lo ve.'],
};

function contarMiembros(entrada: EntradaPestanas): number {
  const valor = entrada.miembros ?? entrada.members;
  if (typeof valor === 'number') return valor;
  if (Array.isArray(valor)) return valor.length;
  return 2;
}

/**
 * Arma las pestañas visibles con las piezas del motor: nunca DM, lead, mundo,
 * contexto ni ajustes; `battle` solo con adversarios y `chat` desde dos miembros.
 */
export function buildPanelTabs(
  _t: (clave: string, vars?: Record<string, string | number>) => string,
  entrada: EntradaPestanas = {},
): PestanaDef[] {
  const hasBattleMap = Boolean(entrada.hasBattleMap ?? entrada.enCombate ?? false);
  const miembros = contarMiembros(entrada);
  const ids = visiblePanelTabs({
    hasBattleMap,
    mapsEnabled: true,
    hasSettings: false,
    secretStory: false,
    adjudicates: false,
    isLead: false,
  });
  return ids.flatMap((id) => {
    if (!esPestana(id)) return [];
    if (id === 'chat' && miembros < 2) return [];
    if (id === 'battle' && !hasBattleMap) return [];
    const [etiqueta, Icono, pista] = PRESENTACION[id];
    return [[id, etiqueta, Icono, pista] as PestanaDef];
  });
}

/** El hash de una pestaña válida, o null si es la mesa / desconocido. */
export function pestanaDeHash(hash: string | null | undefined): PestanaMesa | null {
  if (!hash) return null;
  const limpio = hash.replace(/^#/, '').split(/[?&]/)[0] ?? '';
  return esPestana(limpio) ? limpio : null;
}

export const leerPestana = pestanaDeHash;
export const pestanaEnHash = pestanaDeHash;

export function hashDePestana(pestana: PestanaMesa | null | undefined): string {
  return pestana ? `#${pestana}` : '';
}

export function esPestanaValida(id: unknown): id is PestanaMesa {
  return esPestana(id);
}

export type AccionHistorial = 'empujar' | 'reemplazar' | 'nada';

/** De la mesa a un panel se empuja; entre paneles se reemplaza. */
export function accionHistorial(
  actual: PestanaMesa | null | undefined,
  siguiente: PestanaMesa | null | undefined,
): AccionHistorial {
  const desde = actual ?? null;
  const hacia = siguiente ?? null;
  if (desde === hacia) return 'nada';
  if (hacia === null) return 'reemplazar';
  if (desde === null) return 'empujar';
  return 'reemplazar';
}

export const accionNavegacion = accionHistorial;

export interface HistorialMinimo {
  pushState(datos: unknown, titulo: string, url?: string | null): void;
  replaceState(datos: unknown, titulo: string, url?: string | null): void;
}

/** Aplica el cambio de hash al historial y devuelve la acción hecha. */
export function navegarHash(
  historial: HistorialMinimo,
  actual: PestanaMesa | null | undefined,
  siguiente: PestanaMesa | null | undefined,
  urlSinHash: string,
): AccionHistorial {
  const accion = accionHistorial(actual, siguiente);
  if (accion === 'nada') return accion;
  const url = `${urlSinHash}${hashDePestana(siguiente ?? null)}`;
  if (accion === 'empujar') historial.pushState(null, '', url);
  else historial.replaceState(null, '', url);
  return accion;
}

interface VistaRefresco {
  journal?: unknown;
  chapters?: unknown;
  chapter?: unknown;
  countdowns?: unknown;
  scene?: { place?: unknown; text?: unknown } | null;
  version?: unknown;
  title?: unknown;
  members?: unknown;
  turn?: unknown;
}

function estable(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(estable);
  if (valor && typeof valor === 'object') {
    const salida: Record<string, unknown> = {};
    for (const clave of Object.keys(valor as Record<string, unknown>).sort()) {
      salida[clave] = estable((valor as Record<string, unknown>)[clave]);
    }
    return salida;
  }
  return valor;
}

/**
 * Cambia solo si cambian diario, capítulos, cuentas o el lugar de la vista.
 * El resto de la vista (mensajes, versión, turno…) no mueve la clave.
 */
export function claveRefresco(vista: VistaRefresco | null | undefined): string {
  if (!vista) return '';
  return JSON.stringify(
    estable([
      vista.journal ?? [],
      vista.chapters ?? [],
      vista.chapter ?? null,
      vista.countdowns ?? [],
      vista.scene?.place ?? '',
    ]),
  );
}

export const claveDeRefresco = claveRefresco;
