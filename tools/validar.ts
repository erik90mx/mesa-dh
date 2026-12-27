// Valida content/base.json y, si existe, content/es.json.

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ContentPack } from '../src/shared/types.ts';
import { DOMAINS, RANGES, TRAITS } from '../src/shared/types.ts';
import { describeFormula, maxDice, rollFormula, type Rng, type Vars } from '../src/engine/formula.ts';
import { extraerPlan } from './traducir.ts';

export const COLECCIONES = [
  'classes', 'subclasses', 'ancestries', 'communities', 'cards', 'weapons',
  'armors', 'items', 'beastforms', 'transformations', 'adversaries', 'environments',
] as const;

type Coleccion = (typeof COLECCIONES)[number];

const VARS_EJEMPLO: Vars = {
  prof: 2,
  tier: 2,
  level: 5,
  cast: 2,
  spellcast: 2,
  scale: 2,
  stacks: 1,
  itemTier: 2,
  agility: 2,
  strength: 2,
  finesse: 2,
  instinct: 2,
  presence: 2,
  knowledge: 2,
  hpMax: 10,
  hpMarked: 3,
  stressMax: 6,
  stressMarked: 2,
  armorMax: 4,
  armorMarked: 1,
  hope: 3,
  fear: 2,
  partySize: 4,
  patronDie: 8,
  comboDie: 6,
};

const RNG_EJEMPLO: Rng = { die: () => 1 };

export interface Cobertura {
  traducidos: number;
  total: number;
  porcentaje: number;
}

export interface ResultadoValidacion {
  errores: string[];
  conteos: Record<Coleccion, number>;
  cobertura: Record<Coleccion, Cobertura>;
}

function recogerDefiniciones(
  valor: unknown,
  path: string,
  visitar: (id: string, path: string) => void,
): void {
  if (Array.isArray(valor)) {
    valor.forEach((entry, index) => recogerDefiniciones(entry, `${path}[${index}]`, visitar));
    return;
  }
  if (!valor || typeof valor !== 'object') return;
  const obj = valor as Record<string, unknown>;
  if (typeof obj.id === 'string' && typeof obj.name === 'string') {
    visitar(obj.id, path);
  }
  for (const [key, entry] of Object.entries(obj)) {
    if (entry && typeof entry === 'object') recogerDefiniciones(entry, `${path}.${key}`, visitar);
  }
}

function validarFormula(valor: unknown, path: string, errores: string[]): void {
  if (typeof valor !== 'string' || valor.trim() === '') {
    errores.push(`${path}: fórmula ausente o vacía`);
    return;
  }
  try {
    describeFormula(valor, VARS_EJEMPLO);
    rollFormula(valor, VARS_EJEMPLO, RNG_EJEMPLO);
    maxDice(valor, VARS_EJEMPLO);
  } catch (error) {
    const mensaje = error instanceof Error ? error.message : String(error);
    errores.push(`${path}: fórmula inválida "${valor}": ${mensaje}`);
  }
}

function validarEfecto(
  efecto: Record<string, unknown>,
  path: string,
  errores: string[],
): void {
  const changes = efecto.changes;
  if (Array.isArray(changes)) {
    changes.forEach((change, index) => {
      if (!change || typeof change !== 'object') return;
      const ch = change as Record<string, unknown>;
      if (ch.key === 'advantageOn' || ch.key === 'disadvantageOn') return;
      validarFormula(ch.value, `${path}.changes[${index}].value`, errores);
    });
  }
  const armor = efecto.armor;
  if (armor && typeof armor === 'object') {
    const a = armor as Record<string, unknown>;
    validarFormula(a.max, `${path}.armor.max`, errores);
    if (a.major !== undefined) validarFormula(a.major, `${path}.armor.major`, errores);
    if (a.severe !== undefined) validarFormula(a.severe, `${path}.armor.severe`, errores);
  }
  const attack = efecto.attack;
  if (attack && typeof attack === 'object') {
    validarFormula((attack as Record<string, unknown>).damage, `${path}.attack.damage`, errores);
  }
  const when = efecto.when;
  if (Array.isArray(when)) {
    when.forEach((cond, index) => {
      if (!cond || typeof cond !== 'object') return;
      const c = cond as Record<string, unknown>;
      if (c.type === 'compare') {
        validarFormula(c.left, `${path}.when[${index}].left`, errores);
        validarFormula(c.right, `${path}.when[${index}].right`, errores);
      }
    });
  }
  const costs = efecto.costs;
  if (Array.isArray(costs)) {
    costs.forEach((cost, index) => {
      if (cost && typeof cost === 'object') {
        validarFormula((cost as Record<string, unknown>).amount, `${path}.costs[${index}].amount`, errores);
      }
    });
  }
}

function validarRecurso(recurso: unknown, path: string, errores: string[]): void {
  if (!recurso || typeof recurso !== 'object') return;
  const r = recurso as Record<string, unknown>;
  if (r.max !== null && r.max !== undefined) validarFormula(r.max, `${path}.max`, errores);
  if (r.start !== undefined) validarFormula(r.start, `${path}.start`, errores);
  if (r.die !== undefined) validarFormula(r.die, `${path}.die`, errores);
}

function validarCostos(
  costs: unknown,
  path: string,
  featureIds: Set<string>,
  errores: string[],
  featureResource?: unknown,
  checkOwn = false,
): void {
  if (!Array.isArray(costs)) return;
  costs.forEach((cost, index) => {
    if (!cost || typeof cost !== 'object') return;
    const c = cost as Record<string, unknown>;
    const costPath = `${path}[${index}]`;
    if (c.res === 'other') errores.push(`${costPath}: costo other sin mapear`);
    if (c.from !== undefined && (typeof c.from !== 'string' || !featureIds.has(c.from))) {
      errores.push(`${costPath}.from: rasgo inexistente (${String(c.from)})`);
    }
    if (checkOwn && c.res === 'token' && c.from === undefined && !featureResource) {
      errores.push(`${costPath}: cobra fichas propias sin resource`);
    }
  });
}

function validarAccion(
  accion: Record<string, unknown>,
  path: string,
  errores: string[],
  adversaryIds: Set<string>,
): void {
  const costs = accion.costs;
  if (Array.isArray(costs)) {
    costs.forEach((cost, index) => {
      if (cost && typeof cost === 'object') {
        validarFormula((cost as Record<string, unknown>).amount, `${path}.costs[${index}].amount`, errores);
      }
    });
  }
  const uses = accion.uses;
  if (uses && typeof uses === 'object') {
    validarFormula((uses as Record<string, unknown>).max, `${path}.uses.max`, errores);
  }
  const roll = accion.roll;
  if (roll && typeof roll === 'object') {
    const r = roll as Record<string, unknown>;
    if (r.formula !== undefined) validarFormula(r.formula, `${path}.roll.formula`, errores);
  }
  const damage = accion.damage;
  if (damage && typeof damage === 'object') {
    const d = damage as Record<string, unknown>;
    validarFormula(d.formula, `${path}.damage.formula`, errores);
    if (d.alt !== undefined) validarFormula(d.alt, `${path}.damage.alt`, errores);
  }
  const resources = accion.resources;
  if (Array.isArray(resources)) {
    resources.forEach((res, index) => {
      if (res && typeof res === 'object') {
        validarFormula((res as Record<string, unknown>).formula, `${path}.resources[${index}].formula`, errores);
      }
    });
  }
  const countdown = accion.countdown;
  if (Array.isArray(countdown)) {
    countdown.forEach((cd, index) => {
      if (cd && typeof cd === 'object') {
        validarFormula((cd as Record<string, unknown>).start, `${path}.countdown[${index}].start`, errores);
      }
    });
  }
  const summon = accion.summon;
  if (Array.isArray(summon)) {
    summon.forEach((entry, index) => {
      if (!entry || typeof entry !== 'object') return;
      const s = entry as Record<string, unknown>;
      validarFormula(s.count, `${path}.summon[${index}].count`, errores);
      if (typeof s.id !== 'string' || !adversaryIds.has(s.id)) {
        errores.push(`${path}.summon[${index}]: adversario inexistente (${String(s.id)})`);
      }
    });
  }
}

function recolectarFeatures(
  pack: ContentPack,
  visitar: (feature: Record<string, unknown>, path: string) => void,
): void {
  const visitarFeature = (feature: unknown, path: string): void => {
    if (feature && typeof feature === 'object') visitar(feature as Record<string, unknown>, path);
  };
  for (const cls of pack.classes) {
    visitarFeature(cls.hope, `classes/${cls.id}.hope`);
    cls.features.forEach((f, i) => visitarFeature(f, `classes/${cls.id}.features[${i}]`));
  }
  for (const sub of pack.subclasses) {
    for (const group of ['foundation', 'specialization', 'mastery'] as const) {
      sub[group].forEach((f, i) => visitarFeature(f, `subclasses/${sub.id}.${group}[${i}]`));
    }
  }
  for (const anc of pack.ancestries) {
    visitarFeature(anc.first, `ancestries/${anc.id}.first`);
    visitarFeature(anc.second, `ancestries/${anc.id}.second`);
  }
  for (const com of pack.communities) visitarFeature(com.feature, `communities/${com.id}.feature`);
  for (const card of pack.cards) visitarFeature(card.feature, `cards/${card.id}.feature`);
  for (const weapon of pack.weapons) {
    weapon.features.forEach((f, i) => visitarFeature(f, `weapons/${weapon.id}.features[${i}]`));
  }
  for (const armor of pack.armors) {
    armor.features.forEach((f, i) => visitarFeature(f, `armors/${armor.id}.features[${i}]`));
  }
  for (const beast of pack.beastforms) {
    beast.features.forEach((f, i) => visitarFeature(f, `beastforms/${beast.id}.features[${i}]`));
  }
  for (const tr of pack.transformations) {
    tr.features.forEach((f, i) => visitarFeature(f, `transformations/${tr.id}.features[${i}]`));
  }
  for (const adv of pack.adversaries) {
    adv.features.forEach((f, i) => visitarFeature(f, `adversaries/${adv.id}.features[${i}]`));
  }
  for (const env of pack.environments) {
    env.features.forEach((f, i) => visitarFeature(f, `environments/${env.id}.features[${i}]`));
  }
}

function buscarRestos(valor: unknown, path: string, errores: string[]): void {
  if (typeof valor === 'string') {
    if (/^\s*DAGGERHEART\./.test(valor)) {
      errores.push(`${path}: texto sin resolver (DAGGERHEART.)`);
      return;
    }
    for (const resto of ['@Lookup', '@UUID', '[[', '<']) {
      if (valor.includes(resto)) {
        errores.push(`${path}: resto de Foundry (${resto})`);
        return;
      }
    }
    return;
  }
  if (Array.isArray(valor)) {
    valor.forEach((entry, i) => buscarRestos(entry, `${path}[${i}]`, errores));
    return;
  }
  if (!valor || typeof valor !== 'object') return;
  for (const [key, entry] of Object.entries(valor)) {
    buscarRestos(entry, path ? `${path}.${key}` : key, errores);
  }
}

function traduccionPresente(
  es: Record<string, unknown> | undefined,
  objectId: string,
  field: string,
  arrayIndex?: number,
): boolean {
  if (!es) return false;
  const entry = es[objectId];
  if (!entry || typeof entry !== 'object') return false;
  const value = (entry as Record<string, unknown>)[field];
  if (arrayIndex === undefined) return typeof value === 'string' && value.trim() !== '';
  return Array.isArray(value) && typeof value[arrayIndex] === 'string' && (value[arrayIndex] as string).trim() !== '';
}

export function validarContenido(
  base: ContentPack,
  es: Record<string, Record<string, unknown>> | null = null,
): ResultadoValidacion {
  const errores: string[] = [];
  const conteos = {} as Record<Coleccion, number>;
  for (const coleccion of COLECCIONES) {
    const lista = (base[coleccion] as unknown[] | undefined) ?? [];
    conteos[coleccion] = lista.length;
  }

  // ids únicos en todas las definiciones (objetos con id y nombre).
  const idsVistos = new Map<string, string>();
  recogerDefiniciones(base, 'base', (id, path) => {
    const previo = idsVistos.get(id);
    if (previo) errores.push(`id duplicado "${id}": ${previo} y ${path}`);
    else idsVistos.set(id, path);
  });

  const classIds = new Set(base.classes.map((c) => c.id));
  const subclassMap = new Map(base.subclasses.map((s) => [s.id, s]));
  const weaponIds = new Set(base.weapons.map((w) => w.id));
  const armorIds = new Set(base.armors.map((a) => a.id));
  const itemIds = new Set(base.items.map((i) => i.id));
  const equipmentIds = new Set([...itemIds, ...weaponIds, ...armorIds]);
  const adversaryIds = new Set(base.adversaries.map((a) => a.id));
  const featuresValidadas: Array<{ feature: Record<string, unknown>; path: string }> = [];
  recolectarFeatures(base, (feature, path) => {
    featuresValidadas.push({ feature, path });
  });
  const featureIds = new Set(featuresValidadas.map(({ feature }) => String(feature.id)));

  for (const cls of base.classes) {
    for (const id of cls.subclasses) {
      const sub = subclassMap.get(id);
      if (!sub) errores.push(`classes/${cls.id}: subclase inexistente ${id}`);
      else if (sub.classId !== cls.id) errores.push(`classes/${cls.id}: subclase ${id} pertenece a ${sub.classId}`);
    }
    if (cls.domains.length !== 2) errores.push(`classes/${cls.id}: se esperaban dos dominios`);
    for (const domain of cls.domains) {
      if (!DOMAINS.includes(domain)) errores.push(`classes/${cls.id}: dominio desconocido ${domain}`);
    }
    for (const [campo, arr] of [['take', cls.take], ['choiceA', cls.choiceA], ['choiceB', cls.choiceB]] as const) {
      for (const id of arr) {
        if (!equipmentIds.has(id)) errores.push(`classes/${cls.id}.${campo}: objeto inexistente ${id}`);
      }
    }
    if (cls.guide.primary && !weaponIds.has(cls.guide.primary)) {
      errores.push(`classes/${cls.id}.guide.primary: arma inexistente ${cls.guide.primary}`);
    }
    if (cls.guide.secondary && !weaponIds.has(cls.guide.secondary)) {
      errores.push(`classes/${cls.id}.guide.secondary: arma inexistente ${cls.guide.secondary}`);
    }
    if (cls.guide.armor && !armorIds.has(cls.guide.armor)) {
      errores.push(`classes/${cls.id}.guide.armor: armadura inexistente ${cls.guide.armor}`);
    }
  }
  for (const sub of base.subclasses) {
    if (!classIds.has(sub.classId)) errores.push(`subclasses/${sub.id}: clase inexistente ${sub.classId}`);
    if (sub.cast !== null && !TRAITS.includes(sub.cast)) errores.push(`subclasses/${sub.id}: rasgo de lanzamiento inválido ${sub.cast}`);
  }
  for (const card of base.cards) {
    if (!DOMAINS.includes(card.domain)) errores.push(`cards/${card.id}: dominio desconocido ${card.domain}`);
  }
  for (const env of base.environments) {
    for (const id of env.adversaries) {
      if (!adversaryIds.has(id)) errores.push(`environments/${env.id}: adversario inexistente ${id}`);
    }
  }
  for (const weapon of base.weapons) {
    if (!RANGES.includes(weapon.range)) errores.push(`weapons/${weapon.id}: alcance inválido ${weapon.range}`);
    if (!TRAITS.includes(weapon.trait)) errores.push(`weapons/${weapon.id}: rasgo inválido ${weapon.trait}`);
    validarFormula(weapon.damage, `weapons/${weapon.id}.damage`, errores);
  }
  for (const beast of base.beastforms) {
    if (!TRAITS.includes(beast.trait)) errores.push(`beastforms/${beast.id}: rasgo inválido ${beast.trait}`);
    if (!['normal', 'evolved', 'hybrid'].includes(beast.special)) {
      errores.push(`beastforms/${beast.id}: tipo inválido ${beast.special}`);
    }
    beast.effects.forEach((effect, index) => {
      const effectPath = `beastforms/${beast.id}.effects[${index}]`;
      validarEfecto(effect as unknown as Record<string, unknown>, effectPath, errores);
      validarCostos((effect as unknown as Record<string, unknown>).costs, `${effectPath}.costs`, featureIds, errores);
    });
  }

  // Validar rasgos, sus acciones/efectos, formulas y referencias internas.
  for (const { feature, path } of featuresValidadas) {
    const effectIds = new Set(
      Array.isArray(feature.effects)
        ? (feature.effects as Array<Record<string, unknown>>).map((e) => String(e.id))
        : [],
    );
    validarRecurso(feature.resource, `${path}.resource`, errores);
    if (Array.isArray(feature.effects)) {
      (feature.effects as Array<Record<string, unknown>>).forEach((effect, index) => {
        const effectPath = `${path}.effects[${index}]`;
        validarEfecto(effect, effectPath, errores);
        validarCostos(effect.costs, `${effectPath}.costs`, featureIds, errores, feature.resource, true);
      });
    }
    if (Array.isArray(feature.actions)) {
      (feature.actions as Array<Record<string, unknown>>).forEach((action, index) => {
        const actionPath = `${path}.actions[${index}]`;
        validarAccion(action, actionPath, errores, adversaryIds);
        validarCostos(action.costs, `${actionPath}.costs`, featureIds, errores, feature.resource, true);
        if (Array.isArray(action.effects)) {
          for (const ref of action.effects as unknown[]) {
            if (typeof ref !== 'string' || !effectIds.has(ref)) {
              errores.push(`${actionPath}.effects: efecto inexistente ${String(ref)}`);
            }
          }
        }
      });
    }
  }

  for (const item of base.items) {
    const effectIds = new Set(item.effects.map((e) => e.id));
    item.effects.forEach((effect, index) => {
      const effectPath = `items/${item.id}.effects[${index}]`;
      validarEfecto(effect as unknown as Record<string, unknown>, effectPath, errores);
      validarCostos((effect as unknown as Record<string, unknown>).costs, `${effectPath}.costs`, featureIds, errores);
    });
    item.actions.forEach((action, index) => {
      const actionPath = `items/${item.id}.actions[${index}]`;
      validarAccion(action as unknown as Record<string, unknown>, actionPath, errores, adversaryIds);
      validarCostos((action as unknown as Record<string, unknown>).costs, `${actionPath}.costs`, featureIds, errores);
      for (const ref of action.effects ?? []) {
        if (!effectIds.has(ref)) errores.push(`${actionPath}.effects: efecto inexistente ${ref}`);
      }
    });
  }
  for (const adv of base.adversaries) {
    const damage = adv.attack.damage as unknown as Record<string, unknown>;
    validarFormula(damage.formula, `adversaries/${adv.id}.attack.damage.formula`, errores);
    if (damage.alt !== undefined) validarFormula(damage.alt, `adversaries/${adv.id}.attack.damage.alt`, errores);
  }

  // Nombres y textos mínimos.
  for (const card of base.cards) {
    if (!card.name || !card.name.trim()) errores.push(`cards/${card.id}: falta nombre`);
    if (!card.text || !card.text.trim()) errores.push(`cards/${card.id}: falta texto`);
  }
  for (const { feature, path } of featuresValidadas) {
    if (typeof feature.name !== 'string' || !feature.name.trim()) errores.push(`${path}: falta nombre`);
    if (typeof feature.text !== 'string' || !feature.text.trim()) errores.push(`${path}: falta texto`);
  }
  for (const adv of base.adversaries) {
    if (!adv.name || !adv.name.trim()) errores.push(`adversaries/${adv.id}: falta nombre`);
    if (!adv.text || !adv.text.trim()) errores.push(`adversaries/${adv.id}: falta texto`);
  }
  for (const weapon of base.weapons) {
    if (!weapon.name || !weapon.name.trim()) errores.push(`weapons/${weapon.id}: falta nombre`);
    if (typeof weapon.text !== 'string') errores.push(`weapons/${weapon.id}: falta texto`);
  }

  buscarRestos(base, 'base', errores);
  if (es) buscarRestos(es, 'es', errores);

  // Cobertura del español por colección.
  const plan = extraerPlan(base);
  const cobertura = {} as Record<Coleccion, Cobertura>;
  for (const coleccion of COLECCIONES) cobertura[coleccion] = { traducidos: 0, total: 0, porcentaje: 0 };
  for (const fragmento of plan.fragmentos.values()) {
    for (const oc of fragmento.ocurrencias) {
      const cob = cobertura[oc.ownerType as Coleccion];
      if (!cob) continue;
      cob.total += 1;
      if (es && traduccionPresente(es, oc.objectId, oc.field, oc.arrayIndex)) cob.traducidos += 1;
    }
  }
  for (const coleccion of COLECCIONES) {
    const cob = cobertura[coleccion];
    cob.porcentaje = cob.total === 0 ? 100 : Math.round((cob.traducidos / cob.total) * 1000) / 10;
  }

  return { errores, conteos, cobertura };
}

function main(): void {
  const rootDir = fileURLToPath(new URL('..', import.meta.url));
  const basePath = join(rootDir, 'content', 'base.json');
  const esPath = join(rootDir, 'content', 'es.json');
  if (!existsSync(basePath)) {
    console.error('No existe content/base.json');
    process.exitCode = 1;
    return;
  }
  const base = JSON.parse(readFileSync(basePath, 'utf8')) as ContentPack;
  let es: Record<string, Record<string, unknown>> | null = null;
  if (existsSync(esPath)) {
    try {
      es = JSON.parse(readFileSync(esPath, 'utf8')) as Record<string, Record<string, unknown>>;
    } catch (error) {
      console.error(`content/es.json inválido: ${error instanceof Error ? error.message : String(error)}`);
      process.exitCode = 1;
      return;
    }
  }
  const resultado = validarContenido(base, es);
  console.log('Conteos por tipo:');
  for (const coleccion of COLECCIONES) console.log(`  ${coleccion}: ${resultado.conteos[coleccion]}`);
  console.log('Cobertura del español por tipo:');
  for (const coleccion of COLECCIONES) {
    const cob = resultado.cobertura[coleccion];
    console.log(`  ${coleccion}: ${cob.traducidos}/${cob.total} (${cob.porcentaje}%)`);
  }
  if (resultado.errores.length > 0) {
    console.error(`\n${resultado.errores.length} error(es):`);
    for (const error of resultado.errores) console.error(`- ${error}`);
    process.exitCode = 1;
  } else {
    console.log('\nContenido válido.');
  }
}

const esMain = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return resolve(entry) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
})();

if (esMain) main();
