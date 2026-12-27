// Nombres en español de todo lo que el motor llama en inglés.
import {
  BookOpen,
  Bone,
  Eye,
  Flame,
  HeartHandshake,
  Leaf,
  Moon,
  Sparkles,
  Sun,
  Sword,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type {
  AdversaryType,
  CardDef,
  DamageType,
  Domain,
  DualityOutcome,
  Range,
  Tier,
  Trait,
} from '../shared/types.ts';

export const NOMBRE_RASGO: Record<Trait, string> = {
  agility: 'Agilidad',
  strength: 'Fuerza',
  finesse: 'Destreza',
  instinct: 'Instinto',
  presence: 'Presencia',
  knowledge: 'Conocimiento',
};

export const EJEMPLOS_RASGO: Record<Trait, string> = {
  agility: 'Correr, esquivar, saltar, trepar',
  strength: 'Cargar, empujar, golpear, levantar',
  finesse: 'Colarte, ocultarte, maniobrar con precisión',
  instinct: 'Observar, rastrear, percibir, reaccionar',
  presence: 'Convencer, intimidar, inspirar, mandar',
  knowledge: 'Recordar, analizar, descifrar, invocar',
};

export const NOMBRE_DISTANCIA: Record<Range | 'self', string> = {
  melee: 'cuerpo a cuerpo',
  veryClose: 'muy cerca',
  close: 'cerca',
  far: 'lejos',
  veryFar: 'muy lejos',
  self: 'ti mismo',
};

export interface InfoDominio {
  nombre: string;
  color: string;
  icono: LucideIcon;
}

export const DOMINIOS: Record<Domain, InfoDominio> = {
  arcana: { nombre: 'Arcano', color: 'var(--dominio-arcana)', icono: Sparkles },
  blade: { nombre: 'Hoja', color: 'var(--dominio-blade)', icono: Sword },
  bone: { nombre: 'Hueso', color: 'var(--dominio-bone)', icono: Bone },
  codex: { nombre: 'Códice', color: 'var(--dominio-codex)', icono: BookOpen },
  dread: { nombre: 'Pavor', color: 'var(--dominio-dread)', icono: Eye },
  grace: { nombre: 'Gracia', color: 'var(--dominio-grace)', icono: HeartHandshake },
  midnight: { nombre: 'Medianoche', color: 'var(--dominio-midnight)', icono: Moon },
  sage: { nombre: 'Salvia', color: 'var(--dominio-sage)', icono: Leaf },
  splendor: { nombre: 'Esplendor', color: 'var(--dominio-splendor)', icono: Sun },
  valor: { nombre: 'Valor', color: 'var(--dominio-valor)', icono: Flame },
};

export const NOMBRE_DOMINIO: Record<Domain, string> = {
  arcana: DOMINIOS.arcana.nombre,
  blade: DOMINIOS.blade.nombre,
  bone: DOMINIOS.bone.nombre,
  codex: DOMINIOS.codex.nombre,
  dread: DOMINIOS.dread.nombre,
  grace: DOMINIOS.grace.nombre,
  midnight: DOMINIOS.midnight.nombre,
  sage: DOMINIOS.sage.nombre,
  splendor: DOMINIOS.splendor.nombre,
  valor: DOMINIOS.valor.nombre,
};

export const COLOR_DOMINIO: Record<Domain, string> = {
  arcana: DOMINIOS.arcana.color,
  blade: DOMINIOS.blade.color,
  bone: DOMINIOS.bone.color,
  codex: DOMINIOS.codex.color,
  dread: DOMINIOS.dread.color,
  grace: DOMINIOS.grace.color,
  midnight: DOMINIOS.midnight.color,
  sage: DOMINIOS.sage.color,
  splendor: DOMINIOS.splendor.color,
  valor: DOMINIOS.valor.color,
};

export const ICONO_DOMINIO: Record<Domain, LucideIcon> = {
  arcana: DOMINIOS.arcana.icono,
  blade: DOMINIOS.blade.icono,
  bone: DOMINIOS.bone.icono,
  codex: DOMINIOS.codex.icono,
  dread: DOMINIOS.dread.icono,
  grace: DOMINIOS.grace.icono,
  midnight: DOMINIOS.midnight.icono,
  sage: DOMINIOS.sage.icono,
  splendor: DOMINIOS.splendor.icono,
  valor: DOMINIOS.valor.icono,
};

export const NOMBRE_DANO: Record<DamageType, string> = {
  physical: 'físico',
  magical: 'mágico',
};

export const NOMBRE_RESULTADO: Record<DualityOutcome, string> = {
  crit: 'crítico',
  successHope: 'éxito con Esperanza',
  successFear: 'éxito con Miedo',
  failHope: 'fallo con Esperanza',
  failFear: 'fallo con Miedo',
  success: 'éxito',
  fail: 'fallo',
};

export const NOMBRE_RANGO: Record<Tier, string> = {
  1: 'Rango 1',
  2: 'Rango 2',
  3: 'Rango 3',
  4: 'Rango 4',
};

export const NOMBRE_TIPO_CARTA: Record<CardDef['type'], string> = {
  ability: 'Habilidad',
  spell: 'Hechizo',
  grimoire: 'Grimorio',
};

export const NOMBRE_TIPO_ADVERSARIO: Record<AdversaryType, string> = {
  bruiser: 'Bruto',
  horde: 'Horda',
  leader: 'Líder',
  minion: 'Esbirro',
  ranged: 'Tirador',
  skulk: 'Acechador',
  social: 'Social',
  solo: 'Solitario',
  standard: 'Estándar',
  support: 'Apoyo',
  colossus: 'Coloso',
};

