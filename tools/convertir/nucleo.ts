// Convierte los packs de Foundry al ContentPack normalizado en inglés.

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type {
  ActionDamage, ActionDef, ActionResource, ActionRoll, ActionSave, ActionKind,
  AdversaryDef, AdversaryType, AncestryDef, ArmorDef, BeastformDef, CardDef, ClassDef, CommunityDef,
  ConditionId, ContentPack, Cost, CostKind, DamageType, Domain, EffectArmor, EffectAttack, EffectChange,
  EffectDef, EffectKey, EffectWhen, EnvironmentDef, EnvironmentType, Feature, FeatureForm, Formula, Range,
  Recovery, ResourceDef, Source, SubclassDef, Trait, TransformationDef, Uses, WeaponDef,
} from '../../src/shared/types.ts';
import { DOMAINS, RANGES, TRAITS } from '../../src/shared/types.ts';
import { formulaFromObject, normalizeFormula, type FormulaContext } from './formulas.ts';
import {
  cleanPlainText, extractSecretSections, htmlToList, htmlToText, resolveLangString, type TextContext,
} from './texto.ts';

export interface ConversionResult {
  pack: ContentPack;
  warnings: string[];
  counts: Record<string, number>;
}

const PACK_DIRS = [
  'classes', 'subclasses', 'ancestries', 'communities', 'domains',
  'items/weapons', 'items/armors', 'items/loot', 'items/consumables',
  'beastforms', 'transformations', 'adversaries', 'environments',
];

const TOP_LEVEL_TYPES = new Set([
  'class', 'subclass', 'ancestry', 'community', 'domainCard', 'weapon', 'armor',
  'loot', 'consumable', 'beastform', 'transformation', 'adversary', 'environment',
]);

const RECOVERIES = new Set<Recovery>(['scene', 'shortRest', 'longRest', 'session']);
const RANGE_SET = new Set<string>(RANGES);
const TRAIT_SET = new Set<string>(TRAITS);
const DOMAIN_SET = new Set<string>(DOMAINS);
const FEATURE_FORMS = new Set<FeatureForm>(['passive', 'action', 'reaction']);
const ACTION_KINDS = new Map<string, ActionKind>([
  ['attack', 'attack'], ['damage', 'damage'], ['healing', 'healing'], ['effect', 'effect'],
  ['countdown', 'countdown'], ['summon', 'summon'], ['transform', 'transform'], ['beastform', 'beastform'],
]);
const COST_KEYS = new Map<string, CostKind>([
  ['hitPoints', 'hp'], ['resource', 'token'], ['hope', 'hope'], ['stress', 'stress'],
  ['fear', 'fear'], ['armor', 'armor'], ['quantity', 'quantity'],
]);
const RESOURCE_KEYS = new Map<string, ActionResource['res']>([
  ['hitPoints', 'hp'], ['resource', 'token'], ['stress', 'stress'], ['armor', 'armor'],
  ['hope', 'hope'], ['fear', 'fear'],
]);

// Ajustes por id para rasgos cuya regla solo está en prosa en la fuente.
const FEATURE_ADJUSTMENTS: Record<string, {
  form?: FeatureForm;
  clearActions?: boolean;
  effects?: Array<{ suffix: string; always: boolean; changes: EffectChange[] }>;
}> = {
  dArl2cxKIEGTicXU: {
    form: 'passive',
    clearActions: true,
    effects: [{
      suffix: 'tag',
      always: true,
      changes: [
        { key: 'tag.uses', op: 'add', value: '1' },
        { key: 'tag.allyCost', op: 'subtract', value: '1' },
      ],
    }],
  },
};

function listFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full));
    else if (entry.isFile() && entry.name.endsWith('.json')) out.push(full);
  }
  return out.sort();
}

function compareText(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function sourceOf(doc: any): Source {
  const source = doc?.system?.attribution?.source;
  return typeof source === 'string' && source.includes('Hope & Fear') ? 'hopefear' : 'core';
}

function refId(ref: unknown): string | null {
  if (typeof ref !== 'string' || !ref.trim()) return null;
  if (ref.startsWith('Compendium.')) {
    const parts = ref.split('.');
    return parts[parts.length - 1] || null;
  }
  if (ref.includes('.')) {
    const parts = ref.split('.');
    return parts[parts.length - 1] || null;
  }
  return ref;
}

function extractName(doc: any): string {
  return typeof doc?.name === 'string' ? doc.name : '';
}

function filterDamageTypes(raw: unknown): DamageType[] {
  if (!Array.isArray(raw)) return [];
  const out: DamageType[] = [];
  for (const t of raw) {
    if ((t === 'physical' || t === 'magical') && !out.includes(t)) out.push(t);
  }
  return out;
}

function normalizeForCompare(s: string): string {
  return s.replace(/\*\*/g, '').replace(/\*/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function mapEffectKey(rawKey: string): string {
  const key = rawKey.replace(/^system\./, '');
  const traitMatch = key.match(/^traits\.(agility|strength|finesse|instinct|presence|knowledge)\.value$/);
  if (traitMatch) return `trait.${traitMatch[1]}`;
  if (key === 'evasion') return 'evasion';
  if (key === 'difficulty') return 'difficulty';
  if (key === 'damageThresholds.major') return 'threshold.major';
  if (key === 'damageThresholds.severe') return 'threshold.severe';
  if (key === 'resources.hitPoints.max') return 'hp.max';
  if (key === 'resources.stress.max') return 'stress.max';
  if (key === 'proficiency') return 'proficiency';
  if (key === 'bonuses.maxLoadout') return 'loadout.max';
  if (key === 'bonuses.roll.bonus') return 'roll.bonus';
  if (key === 'bonuses.roll.dice') return 'roll.dice';
  if (key === 'bonuses.damage.bonus') return 'damage.bonus';
  if (key === 'bonuses.damage.dice') return 'damage.dice';
  if (key === 'advantageSources') return 'advantageOn';
  if (key === 'disadvantageSources') return 'disadvantageOn';
  const res = key.match(/^resistance\.(physical|magical)\.(resistance|immunity|reduction)$/);
  if (res) {
    const prefix = res[2] === 'resistance' ? 'resist' : res[2] === 'immunity' ? 'immune' : 'reduce';
    return `${prefix}.${res[1]}`;
  }
  const stressReduce = key.match(/^rules\.damageReduction\.stressDamageReduction\.(minor|major|severe|any)\.cost$/);
  if (stressReduce) return `stressReduce.${stressReduce[1]}`;
  if (key === 'rules.damageReduction.reduceSeverity') return 'severity.down';
  if (key === 'rules.damageReduction.increasePerArmorMark') return 'armor.steps';
  if (key === 'rules.damageReduction.maxArmorMarked.value') return 'armor.perHit';
  if (key === 'rules.damageReduction.physical') return 'armor.noMagical';
  if (key === 'rules.damageReduction.magical') return 'armor.noPhysical';
  if (key === 'rules.damageReduction.disabledArmor') return 'armor.disabled';
  if (key === 'bonuses.rest.shortRest.shortMoves') return 'rest.shortMoves';
  if (key === 'bonuses.rest.shortRest.longMoves') return 'rest.shortLongMoves';
  if (key === 'bonuses.rest.longRest.longMoves') return 'rest.longMoves';
  if (key === 'rules.dualityRoll.defaultHopeDice') return 'hopeDie';
  if (key === 'rules.dualityRoll.defaultFearDice') return 'fearDie';
  const immuneTo = key.match(/^rules\.conditionImmunities\.(vulnerable|restrained|hidden)$/);
  if (immuneTo) return `immuneTo.${immuneTo[1]}`;
  if (key === 'rules.attack.damage.modifyDamageThresholds.major') return 'target.major';
  if (key === 'rules.attack.damage.modifyDamageThresholds.severe') return 'target.severe';
  if (key === 'rules.attack.damage.hpDamageMultiplier') return 'hpDealt.multiply';
  if (key === 'rules.attack.damage.hpDamageTakenMultiplier') return 'hpTaken.multiply';
  if (key === 'rules.burden.ignore') return 'burden.ignore';
  if (key === 'rules.attack.canChooseDamageType') return 'anyDamageType';
  if (key === 'bonuses.rally') return 'rally';
  return `other:${key}`;
}

function mapEffectOp(rawType: unknown): EffectChange['op'] {
  if (rawType === 'add' || rawType === 'subtract' || rawType === 'override' || rawType === 'multiply' || rawType === 'upgrade' || rawType === 'downgrade') {
    return rawType;
  }
  return 'add';
}

function mapComparator(raw: unknown): '>=' | '>' | '<=' | '<' | '==' | null {
  if (raw === 'greaterEquals' || raw === 'greaterEqual' || raw === 'aboveEqual' || raw === '>=') return '>=';
  if (raw === 'greater' || raw === 'above' || raw === '>') return '>';
  if (raw === 'lessEquals' || raw === 'lessEqual' || raw === 'belowEqual' || raw === '<=') return '<=';
  if (raw === 'less' || raw === 'below' || raw === '<') return '<';
  if (raw === 'equals' || raw === 'equal' || raw === '==' || raw === '=') return '==';
  return null;
}

export function convertir(rootDir: string): ConversionResult {
  const packsDir = join(rootDir, 'fuentes', 'foundry-packs');
  const langPath = join(rootDir, 'fuentes', 'foundry-lang', 'en.json');
  const lang = JSON.parse(readFileSync(langPath, 'utf8'));
  const warnings: string[] = [];

  const entries: Array<{ doc: any; rel: string }> = [];
  const folders = new Map<string, any>();
  for (const dir of PACK_DIRS) {
    for (const file of listFiles(join(packsDir, dir))) {
      const doc = JSON.parse(readFileSync(file, 'utf8'));
      if (doc.type === 'Item' || doc.type === 'Actor') {
        if (doc.type === 'Item' && typeof doc._key === 'string' && doc._key.startsWith('!folders!') && typeof doc._id === 'string') {
          folders.set(doc._id, doc);
        }
        continue;
      }
      entries.push({ doc, rel: relative(packsDir, file).split(sep).join('/') });
    }
  }

  const stanceTierFolders = new Map<string, number>();
  for (const folder of folders.values()) {
    if (folder.folder !== 'bFwam9n0uUCfs619') continue;
    const match = String(folder.name ?? '').match(/^Tier\s+(\d+)$/);
    if (match) stanceTierFolders.set(folder._id, Number(match[1]));
  }
  const stanceDocs = entries
    .filter(({ doc }) => doc.type === 'feature' && stanceTierFolders.has(doc.folder))
    .map(({ doc }) => ({ doc, tier: stanceTierFolders.get(doc.folder)! }))
    .sort((a, b) => a.tier - b.tier || compareText(String(a.doc.name ?? ''), String(b.doc.name ?? '')));

  const byId = new Map<string, any>();
  for (const { doc } of entries) {
    if (doc._id) byId.set(doc._id, doc);
  }
  for (const { doc } of entries) {
    for (const item of doc.items ?? []) {
      if (item._id && !byId.has(item._id)) byId.set(item._id, item);
    }
  }
  for (const id of Object.keys(FEATURE_ADJUSTMENTS)) {
    if (!byId.has(id)) {
      throw new Error(`Ajuste de rasgo con id inexistente en la fuente: ${id}`);
    }
  }

  const featureIdsByNameFromEntries = (featureEntries: any[]): Map<string, string> => {
    const map = new Map<string, string>();
    for (const entry of featureEntries ?? []) {
      const ref = typeof entry === 'string' ? entry : entry?.item;
      const id = refId(ref);
      if (!id) continue;
      const doc = byId.get(id);
      if (doc && typeof doc.name === 'string' && typeof doc._id === 'string') {
        map.set(doc.name, doc._id);
      }
    }
    return map;
  };

  const usedIds = new Set<string>();
  for (const { doc } of entries) {
    if (TOP_LEVEL_TYPES.has(doc.type) && typeof doc._id === 'string') usedIds.add(doc._id);
  }

  const allocateId = (desired: string | null | undefined, context: string): string => {
    const base = desired && desired.trim() ? desired.trim() : `${context}:sin-id`;
    if (!usedIds.has(base)) {
      usedIds.add(base);
      return base;
    }
    let candidate = `${base}:${context}`;
    let n = 2;
    while (usedIds.has(candidate)) {
      candidate = `${base}:${context}:${n}`;
      n += 1;
    }
    usedIds.add(candidate);
    return candidate;
  };

  const makeTextCtx = (overrides: Partial<TextContext> & { ownerName: string }): TextContext => ({
    lang,
    allDocsById: byId,
    warnings,
    ...overrides,
  });

  const makeFormulaCtx = (
    ctx: TextContext,
    label: string,
    extra?: { hordeDamage?: string | null },
  ): FormulaContext => ({
    warnings,
    label,
    itemFeatures: ctx.itemFeatures ?? ctx.ownerDoc?.system?.itemFeatures ?? null,
    ownerDoc: ctx.ownerDoc,
    hordeDamage: extra?.hordeDamage ?? ctx.hordeDamage ?? null,
  });

  const convertDamageMain = (
    main: any,
    fctx: FormulaContext,
    opts?: { isHorde?: boolean; hordeDamage?: string | null },
  ): ActionDamage | undefined => {
    if (!main) return undefined;
    const formula = formulaFromObject(main.value, fctx);
    if (formula === null) return undefined;
    const types = filterDamageTypes(main.type);
    const out: ActionDamage = { formula, types };
    if (main.direct === true) out.direct = true;
    let alt: string | null = null;
    if (opts?.hordeDamage !== null && opts?.hordeDamage !== undefined && String(opts.hordeDamage).trim() !== '') {
      alt = normalizeFormula(opts.hordeDamage, { ...fctx, label: `${fctx.label} (alt horda)` });
    } else if (main.valueAlt && (main.valueAlt.enabled === true || main.valueAlt.custom?.enabled === true)) {
      alt = formulaFromObject(main.valueAlt, { ...fctx, label: `${fctx.label} (alt)` });
    } else if (opts?.isHorde && main.valueAlt) {
      alt = formulaFromObject(main.valueAlt, { ...fctx, label: `${fctx.label} (alt)` });
    }
    if (alt) out.alt = alt;
    return out;
  };

  const convertWhen = (conditionals: any[], ctx: TextContext, effectLabel: string): EffectWhen[] => {
    const out: EffectWhen[] = [];
    const fctx = makeFormulaCtx(ctx, `${effectLabel}/cuando`);
    for (const cond of conditionals ?? []) {
      if (!cond || typeof cond !== 'object') continue;
      if (cond.type === 'actionType') {
        const kinds = (cond.actionTypes ?? []).filter((k: any) => ['attack', 'spellcast', 'action', 'reaction'].includes(k));
        const traits = (cond.traits ?? []).filter((t: any) => TRAIT_SET.has(t));
        out.push({ type: 'roll', kinds: kinds as Array<'attack' | 'spellcast' | 'action' | 'reaction'>, traits: traits as Trait[] });
        continue;
      }
      if (cond.type === 'weaponRestriction') {
        const map: Record<string, 'primary' | 'same' | 'any'> = { primary: 'primary', sameWeapon: 'same', anyWeapon: 'any' };
        const which = map[cond.weaponType];
        if (which) out.push({ type: 'weapon', which });
        continue;
      }
      if (cond.type === 'damageType') {
        if (cond.damageType === 'physical' || cond.damageType === 'magical') {
          out.push({ type: 'damage', damage: cond.damageType });
        }
        continue;
      }
      if (cond.type === 'dataCompare') {
        const left = normalizeFormula(String(cond.key ?? ''), { ...fctx, label: `${fctx.label}/compare izq` });
        const right = normalizeFormula(String(cond.value ?? ''), { ...fctx, label: `${fctx.label}/compare der` });
        const op = mapComparator(cond.comparator);
        if (left !== null && right !== null && op) out.push({ type: 'compare', left, op, right });
        continue;
      }
      if (cond.type === 'duality') {
        if (cond.dualityType === 'hope' || cond.dualityType === 'fear') {
          out.push({ type: 'duality', result: cond.dualityType });
        }
        continue;
      }
      out.push({ type: 'other', text: cleanPlainText(JSON.stringify(cond), ctx) });
    }
    return out;
  };

  const convertEffect = (raw: any, effectId: string, text: string, ctx: TextContext, effectLabel: string): EffectDef => {
    const name = cleanPlainText(raw?.name ?? '', ctx) || 'Effect';
    const always = Boolean(raw?.transfer) && !raw?.disabled;
    const toggle = Boolean(raw?.transfer) && Boolean(raw?.disabled);
    const statuses: ConditionId[] = [];
    for (const st of raw?.statuses ?? []) {
      let mapped = String(st);
      if (mapped === 'restrain') mapped = 'restrained';
      if (mapped && !statuses.includes(mapped)) statuses.push(mapped);
    }

    const fctx = makeFormulaCtx(ctx, `${effectLabel}/cambio`);
    const changes: EffectChange[] = [];
    let armor: EffectArmor | undefined;
    let attack: EffectAttack | undefined;

    for (const change of raw?.system?.changes ?? []) {
      if (!change || typeof change !== 'object') continue;
      if (change.key) {
        const mappedKey = mapEffectKey(String(change.key));
        const op = mapEffectOp(change.type);
        if (mappedKey === 'advantageOn' || mappedKey === 'disadvantageOn') {
          const value = cleanPlainText(change.value, ctx);
          if (value) changes.push({ key: mappedKey as EffectKey, op, value });
          continue;
        }
        const formula = normalizeFormula(change.value, {
          ...fctx,
          label: `${effectLabel}/${String(change.key)}`,
        });
        if (formula === null) continue;
        changes.push({ key: mappedKey as EffectKey, op, value: formula });
        continue;
      }

      if (change.type === 'armor') {
        const val = change.value ?? {};
        const max = normalizeFormula(val.max, { ...fctx, label: `${effectLabel}/armor.max` });
        if (max !== null) {
          const next: EffectArmor = { max };
          if (val.damageThresholds && typeof val.damageThresholds === 'object') {
            const major = normalizeFormula(val.damageThresholds.major, { ...fctx, label: `${effectLabel}/armor.major` });
            const severe = normalizeFormula(val.damageThresholds.severe, { ...fctx, label: `${effectLabel}/armor.severe` });
            if (major !== null) next.major = major;
            if (severe !== null) next.severe = severe;
          }
          armor = next;
        }
        continue;
      }

      if (change.type === 'standardAttack') {
        const val = change.value ?? {};
        const resolvedName = resolveLangString(val.name ?? '', lang);
        const attackName = cleanPlainText(resolvedName, ctx) || name || 'Attack';
        const trait = val.trait === 'highest' || TRAIT_SET.has(val.trait) ? val.trait as Trait | 'highest' : null;
        let attackRange: Range | null = null;
        if (RANGE_SET.has(val.attackRange)) attackRange = val.attackRange as Range;
        else if (RANGE_SET.has(ctx.ownerDoc?.system?.attack?.range)) attackRange = ctx.ownerDoc.system.attack.range as Range;
        const damage = normalizeFormula(val.damageFormula, {
          ...makeFormulaCtx(ctx, `${effectLabel}/ataque`, { hordeDamage: ctx.hordeDamage }),
          label: `${effectLabel}/ataque`,
        });
        if (damage !== null && attackRange !== null) {
          let types = filterDamageTypes(val.damageTypes);
          if (types.length === 0) types = filterDamageTypes(ctx.ownerDoc?.system?.attack?.damage?.main?.type);
          attack = { name: attackName, trait, range: attackRange, damage, types };
        }
        continue;
      }

      if (change.type === 'bonus') {
        const formula = formulaFromObject(change.value, { ...fctx, label: `${effectLabel}/bonus` });
        if (formula !== null) changes.push({ key: 'other:bonus', op: 'add', value: formula });
        continue;
      }

      if (change.type === 'bonusAdjustment') {
        const val = change.change ?? {};
        const op = mapEffectOp(val.mode);
        const formula = normalizeFormula(val.value, { ...fctx, label: `${effectLabel}/bonusAdjustment` });
        if (formula !== null) changes.push({ key: 'other:bonusAdjustment', op, value: formula });
        continue;
      }

      if (change.type === 'damageReduction') {
        const val = change.value ?? {};
        const formula = normalizeFormula(val.value, { ...fctx, label: `${effectLabel}/damageReduction` });
        if (formula !== null) changes.push({ key: 'other:damageReduction', op: 'add', value: formula });
        continue;
      }

      const key = `other:${String(change.type ?? 'unknown')}` as EffectKey;
      let formula: string | null = null;
      if (change.value && typeof change.value === 'object') {
        if ('multiplier' in change.value || 'dice' in change.value) {
          formula = formulaFromObject(change.value, { ...fctx, label: `${effectLabel}/${key}` });
        } else if ('value' in change.value) {
          formula = normalizeFormula(change.value.value, { ...fctx, label: `${effectLabel}/${key}` });
        }
      } else {
        formula = normalizeFormula(change.value, { ...fctx, label: `${effectLabel}/${key}` });
      }
      if (formula !== null) changes.push({ key, op: mapEffectOp(change.type), value: formula });
    }

    const when = convertWhen(raw?.system?.conditionals ?? [], ctx, effectLabel);

    let stacks: EffectDef['stacks'];
    if (raw?.system?.stacking && typeof raw.system.stacking === 'object') {
      const startRaw = raw.system.stacking.value;
      const start = Number(startRaw);
      const st: { start: number; max?: Formula } = { start: Number.isFinite(start) ? start : 1 };
      const maxRaw = raw.system.stacking.max;
      if (maxRaw !== null && maxRaw !== undefined && String(maxRaw).trim() !== '') {
        const max = normalizeFormula(maxRaw, { ...fctx, label: `${effectLabel}/stacks.max` });
        if (max !== null) st.max = max;
      }
      stacks = st;
    }

    let duration: EffectDef['duration'];
    const rawDuration = raw?.system?.duration?.type;
    if (rawDuration === 'temporary' || rawDuration === 'scene' || rawDuration === 'shortRest' || rawDuration === 'longRest' || rawDuration === 'session' || rawDuration === 'act') {
      duration = rawDuration;
    }

    const effect: EffectDef = {
      id: effectId,
      name,
      nameEn: name,
      always,
      toggle,
      statuses,
      changes,
      when,
    };
    if (text) effect.text = text;
    if (duration) effect.duration = duration;
    if (armor) effect.armor = armor;
    if (attack) effect.attack = attack;
    if (stacks) effect.stacks = stacks;
    return effect;
  };

  const convertEffects = (
    rawEffects: any[],
    ctx: TextContext,
    parentId: string,
    opts: { isEnvironment?: boolean; labelPrefix: string },
  ): { effects: EffectDef[]; idMap: Map<string, string>; questions: string[] } => {
    const effects: EffectDef[] = [];
    const idMap = new Map<string, string>();
    const questions: string[] = [];
    rawEffects.forEach((raw, idx) => {
      if (!raw || typeof raw !== 'object') return;
      const rawId = typeof raw._id === 'string' && raw._id ? raw._id : `${parentId}:effect:${idx}`;
      const effectId = allocateId(rawId, parentId);
      const effectLabel = `${opts.labelPrefix}/${cleanPlainText(raw.name ?? 'efecto', ctx) || 'efecto'}`;
      let rawDesc = typeof raw.description === 'string' ? raw.description : '';
      const extraQuestions: string[] = [];
      if (opts.isEnvironment) {
        const extracted = extractSecretSections(rawDesc, ctx);
        rawDesc = extracted.mainHtml;
        extraQuestions.push(...extracted.questions);
      }
      let text = htmlToText(rawDesc, ctx);
      if (!text && raw.system?.duration?.description) {
        let durationDesc = String(raw.system.duration.description);
        if (opts.isEnvironment) {
          const extracted = extractSecretSections(durationDesc, ctx);
          durationDesc = extracted.mainHtml;
          extraQuestions.push(...extracted.questions);
        }
        text = htmlToText(durationDesc, ctx);
      }
      questions.push(...extraQuestions);
      const effect = convertEffect(raw, effectId, text, ctx, effectLabel);
      effects.push(effect);
      if (typeof raw._id === 'string' && raw._id) idMap.set(raw._id, effectId);
    });
    return { effects, idMap, questions };
  };

  const convertResource = (raw: any, ctx: TextContext, label: string): ResourceDef | undefined => {
    if (!raw || typeof raw !== 'object') return undefined;
    const kind: ResourceDef['kind'] = raw.type === 'simple' ? 'tokens' : 'dice';
    let max: Formula | null = null;
    if (raw.max !== null && raw.max !== undefined && String(raw.max).trim() !== '') {
      max = normalizeFormula(raw.max, makeFormulaCtx(ctx, `${label}/recurso.max`));
      if (max === null) max = null;
    }
    let per: Recovery | 'never' = 'never';
    if (raw.recovery !== null && raw.recovery !== undefined && raw.recovery !== '') {
      if (RECOVERIES.has(raw.recovery)) per = raw.recovery;
      else per = 'never';
    }
    const refill: ResourceDef['refill'] = raw.progression === 'decreasing' ? 'full' : 'empty';
    const out: ResourceDef = { kind, max, per, refill };
    if (kind === 'dice') {
      const die = normalizeFormula(raw.dieFaces ?? 'd4', makeFormulaCtx(ctx, `${label}/recurso.dado`));
      if (die !== null) out.die = die;
    }
    return out;
  };

  const convertRoll = (rawRoll: any, fctx: FormulaContext): ActionRoll | undefined => {
    if (!rawRoll || typeof rawRoll !== 'object') return undefined;
    const r = rawRoll;
    const traitRaw = r.trait;
    let trait: Trait | 'highest' | undefined;
    if (traitRaw === 'highest' || TRAIT_SET.has(traitRaw)) trait = traitRaw as Trait | 'highest';

    const hasMeaningfulDice = (dr: any): boolean => {
      if (!dr || typeof dr !== 'object') return false;
      if (dr.compare || dr.treshold || dr.custom) return true;
      if (dr.multiplier && dr.multiplier !== 'prof') return true;
      if (dr.flatMultiplier !== undefined && dr.flatMultiplier !== null && String(dr.flatMultiplier) !== '1') return true;
      return Boolean(dr.dice && dr.dice !== 'd6');
    };

    let type: ActionRoll['type'] | undefined;
    if (r.type === 'attack') type = 'attack';
    else if (r.type === 'spellcast') type = 'spellcast';
    else if (r.type === 'trait') type = 'trait';
    else if (r.type === 'diceSet') type = 'dice';
    else if (r.type === 'reaction') type = traitRaw === 'spellcast' ? 'spellcast' : 'trait';
    else if (!r.type) {
      if (trait) type = 'trait';
      else if (hasMeaningfulDice(r.diceRolling)) type = 'dice';
      else if ((r.difficulty !== null && r.difficulty !== undefined) || (r.bonus !== null && r.bonus !== undefined) || (r.advState && r.advState !== 'neutral')) type = 'trait';
    }
    if (!type) return undefined;
    if (traitRaw === 'spellcast') trait = undefined;

    const out: ActionRoll = { type };
    if (trait) out.trait = trait;
    if (typeof r.difficulty === 'number' && Number.isFinite(r.difficulty)) out.difficulty = r.difficulty;
    if (typeof r.bonus === 'number' && Number.isFinite(r.bonus)) out.bonus = r.bonus;
    if (r.advState === 'advantage') out.adv = 'advantage';
    else if (r.advState === 'disadvantage') out.adv = 'disadvantage';
    if (type === 'dice') {
      const formula = formulaFromObject(r.diceRolling, fctx);
      if (formula !== null) out.formula = formula;
    }
    return out;
  };

  const convertSave = (rawSave: any, fctx: FormulaContext): ActionSave | undefined => {
    if (!rawSave || typeof rawSave !== 'object') return undefined;
    const trait = typeof rawSave.trait === 'string' && TRAIT_SET.has(rawSave.trait) ? rawSave.trait as Trait : null;
    const mod = rawSave.damageMod;
    const nonDefault = trait !== null || (rawSave.difficulty !== null && rawSave.difficulty !== undefined) || (mod && mod !== 'none');
    if (!nonDefault) return undefined;
    if (!trait) {
      warnings.push(`${fctx.label}: guardado sin rasgo omitido`);
      return undefined;
    }
    let onSave: ActionSave['onSave'] = 'none';
    if (mod === 'half') onSave = 'half';
    else if (mod === 'full' || mod === 'doubleOnFail') onSave = 'full';
    else if (mod === 'none' || mod === null || mod === undefined || mod === '') onSave = 'none';
    else {
      warnings.push(`${fctx.label}: modificador de guardado desconocido (${String(mod)})`);
      onSave = 'none';
    }
    const out: ActionSave = { trait, onSave };
    if (typeof rawSave.difficulty === 'number' && Number.isFinite(rawSave.difficulty)) out.difficulty = rawSave.difficulty;
    return out;
  };

  const convertAction = (
    raw: any,
    key: string,
    ctx: TextContext,
    effectIdMap: Map<string, string>,
    featureText: string,
    featureName: string,
    parentId: string,
    defaultForm: FeatureForm,
    featureIdsByName: Map<string, string> = new Map(),
    ownerSourceId?: string,
  ): ActionDef => {
    const name = cleanPlainText(raw?.name ?? '', ctx) || featureName || 'Action';
    const actionId = allocateId(raw?._id || key, parentId);
    const fctx = makeFormulaCtx(ctx, `${ctx.ownerName}/${featureName}/${name}`);
    const kind = ACTION_KINDS.get(raw?.type) ?? 'other';

    const formRaw = raw?.actionType;
    const form: FeatureForm = formRaw === 'action' || formRaw === 'reaction' || formRaw === 'passive'
      ? formRaw
      : defaultForm;

    const costs: Cost[] = [];
    for (const rawCost of raw?.cost ?? []) {
      if (!rawCost || typeof rawCost !== 'object') continue;
      const costKey = String(rawCost.key ?? '');
      let res: CostKind = COST_KEYS.get(costKey) ?? 'other';
      let from: string | undefined;
      if (costKey === 'favor') {
        const fromId = featureIdsByName.get('Favor');
        if (fromId) {
          res = 'token';
          from = fromId;
        } else {
          warnings.push(`${fctx.label}: no se encontró el rasgo Favor en la clase o subclase`);
          res = 'other';
        }
      } else if (costKey === 'focus') {
        const fromId = featureIdsByName.get('Stance Fighter');
        if (fromId) {
          res = 'token';
          from = fromId;
        } else {
          warnings.push(`${fctx.label}: no se encontró el rasgo Stance Fighter en la clase o subclase`);
          res = 'other';
        }
      } else if (costKey === 'guahalan') {
        res = 'token';
      } else if (costKey === 'resource') {
        res = 'token';
        const itemId = typeof rawCost.itemId === 'string' && rawCost.itemId.trim() ? rawCost.itemId.trim() : null;
        if (itemId && itemId !== ownerSourceId) {
          if (byId.has(itemId)) from = itemId;
          else warnings.push(`${fctx.label}: itemId de recurso inexistente (${itemId})`);
        }
      }
      const amount = normalizeFormula(rawCost.value, { ...fctx, label: `${fctx.label}/coste` });
      if (amount === null) continue;
      const cost: Cost = { res, amount };
      if (from) cost.from = from;
      if (rawCost.scalable === true) cost.scalable = true;
      costs.push(cost);
    }

    let uses: Uses | undefined;
    const rawMax = raw?.uses?.max;
    if (rawMax !== null && rawMax !== undefined && String(rawMax).trim() !== '') {
      const max = normalizeFormula(rawMax, { ...fctx, label: `${fctx.label}/usos` });
      if (max !== null) {
        const rec = raw.uses.recovery;
        let per: Recovery | 'never' = 'never';
        if (rec !== null && rec !== undefined && rec !== '') {
          if (RECOVERIES.has(rec)) per = rec;
          else warnings.push(`${fctx.label}: recuperación desconocida (${String(rec)})`);
        }
        uses = { max, per };
      }
    }

    const action: ActionDef = {
      id: actionId,
      name,
      nameEn: name,
      kind,
      form,
      costs,
    };

    const actionText = htmlToText(typeof raw?.description === 'string' ? raw.description : '', ctx);
    if (actionText) {
      const cmpAction = normalizeForCompare(actionText);
      const cmpFeature = normalizeForCompare(featureText);
      if (!cmpAction || !cmpFeature.includes(cmpAction)) action.text = actionText;
    }

    const rangeRaw = raw?.range;
    if (typeof rangeRaw === 'string' && (RANGE_SET.has(rangeRaw) || rangeRaw === 'self')) {
      action.range = rangeRaw as Range | 'self';
    }

    const targetRaw = raw?.target;
    if (targetRaw && typeof targetRaw === 'object') {
      if (targetRaw.type === 'self' || targetRaw.type === 'friendly' || targetRaw.type === 'hostile' || targetRaw.type === 'any') {
        action.target = targetRaw.type;
      }
      const amountRaw = targetRaw.amount;
      if (amountRaw !== null && amountRaw !== undefined && String(amountRaw).trim() !== '') {
        const amount = Number(amountRaw);
        if (Number.isFinite(amount) && amount > 0) action.targetCount = Math.trunc(amount);
      }
    }

    if (uses) action.uses = uses;

    const roll = convertRoll(raw?.roll, { ...fctx, label: `${fctx.label}/tirada` });
    if (roll) action.roll = roll;

    const save = convertSave(raw?.save, { ...fctx, label: `${fctx.label}/guardado` });
    if (save) action.save = save;

    const isHorde = ctx.ownerDoc?.system?.type === 'horde';
    if (raw?.damage?.main) {
      const damage = convertDamageMain(raw.damage.main, { ...fctx, label: `${fctx.label}/daño` }, {
        isHorde,
        hordeDamage: null,
      });
      if (damage) action.damage = damage;
    }

    const resources: ActionResource[] = [];
    for (const [resKey, rawRes] of Object.entries(raw?.damage?.resources ?? {})) {
      if (!rawRes || typeof rawRes !== 'object') continue;
      const r = rawRes as any;
      const formula = formulaFromObject(r.value, { ...fctx, label: `${fctx.label}/recurso.${resKey}` });
      if (formula === null) continue;
      const res = RESOURCE_KEYS.get(resKey) ?? 'other';
      const resource: ActionResource = {
        res,
        mode: kind === 'healing' ? 'restore' : 'mark',
        formula,
      };
      if (r.fullRestore === true) resource.full = true;
      resources.push(resource);
    }
    if (resources.length > 0) action.resources = resources;

    const effectIds: string[] = [];
    for (const ref of raw?.effects ?? []) {
      const id = typeof ref === 'string' ? ref : ref?._id;
      if (typeof id === 'string' && effectIdMap.has(id)) {
        const mapped = effectIdMap.get(id);
        if (mapped && !effectIds.includes(mapped)) effectIds.push(mapped);
      }
    }
    if (effectIds.length > 0) action.effects = effectIds;

    if (Array.isArray(raw?.countdown)) {
      const countdown: NonNullable<ActionDef['countdown']> = [];
      for (const cd of raw.countdown) {
        if (!cd || typeof cd !== 'object') continue;
        const prog = cd.progress ?? {};
        const startRaw = prog.startFormula ?? prog.start;
        const start = normalizeFormula(startRaw, { ...fctx, label: `${fctx.label}/cuenta` });
        if (start === null) continue;
        const entry: { name: string; start: Formula; loop?: boolean } = {
          name: cleanPlainText(cd.name ?? featureName, ctx) || featureName || 'Countdown',
          start,
        };
        if (prog.looping === 'looping') entry.loop = true;
        countdown.push(entry);
      }
      if (countdown.length > 0) action.countdown = countdown;
    }

    if (Array.isArray(raw?.summon)) {
      const summon: NonNullable<ActionDef['summon']> = [];
      for (const s of raw.summon) {
        if (!s || typeof s !== 'object') continue;
        const id = refId(s.actorUUID);
        if (!id || !byId.has(id)) {
          warnings.push(`${fctx.label}: invocación sin adversario resuelto (${String(s.actorUUID)})`);
          continue;
        }
        const count = normalizeFormula(s.count ?? '1', { ...fctx, label: `${fctx.label}/invocar` });
        if (count === null) continue;
        summon.push({ id, count });
      }
      if (summon.length > 0) action.summon = summon;
    }

    return action;
  };

  const convertFeature = (
    doc: any,
    opts: {
      parentId: string;
      ownerName: string;
      ownerDoc?: any;
      itemFeatures?: Record<string, any> | null;
      itemFeatureKey?: string;
      itemFeatureConfig?: any;
      textOverride?: string;
      nameOverride?: string;
      isEnvironment?: boolean;
      formOverride?: FeatureForm;
      attackDamageFormula?: string | null;
      hordeDamage?: string | null;
      attackDamageType?: string | null;
      selectedActionIds?: string[] | null;
      selectedEffectIds?: string[] | null;
      rawActionsOverride?: Array<{ key: string; action: any }> | null;
      featureIdsByName?: Map<string, string>;
    },
  ): Feature => {
    const name = cleanPlainText(opts.nameOverride ?? extractName(doc), makeTextCtx({ ownerName: opts.ownerName })) || extractName(doc) || 'Feature';
    const textCtx = makeTextCtx({
      ownerName: opts.ownerName,
      ownerDoc: opts.ownerDoc,
      itemFeatures: opts.itemFeatures,
      itemFeatureKey: opts.itemFeatureKey,
      itemFeatureConfig: opts.itemFeatureConfig,
      attackDamageFormula: opts.attackDamageFormula,
      hordeDamage: opts.hordeDamage,
      attackDamageType: opts.attackDamageType,
    });

    let rawDesc = typeof doc?.system?.description === 'string' ? doc.system.description : '';
    const isStanceFighter = doc?.name === 'Stance Fighter';
    if (isStanceFighter) {
      const focusParagraph = '<p>**Focus.** Once per rest during a moment of calm, clear your Focus, roll a number of **d6s** equal to your Instinct and gain Focus equal to the highest result (maximum 6). **Spend a Focus** to shift into a stance you know; you can only have one active stance. You drop out when you take Severe damage, mark your last Hit Point or the scene ends.</p>';
      rawDesc = rawDesc.replace(
        /<section\b[^>]*class=["'][^"']*secret[^"']*["'][^>]*>[\s\S]*?<\/section>/gi,
        focusParagraph,
      );
    }
    const questions: string[] = [];
    if (opts.isEnvironment) {
      const extracted = extractSecretSections(rawDesc, textCtx);
      rawDesc = extracted.mainHtml;
      questions.push(...extracted.questions);
    }
    const text = opts.textOverride !== undefined ? opts.textOverride : htmlToText(rawDesc, textCtx);

    const featureId = allocateId(doc?._id, opts.parentId);
    const adjustment = typeof doc?._id === 'string' ? FEATURE_ADJUSTMENTS[doc._id] : undefined;
    const rawEffects = Array.isArray(doc?.effects) ? doc.effects : [];
    let selectedRawEffects = rawEffects;
    if (opts.selectedEffectIds) {
      const wanted = new Set(opts.selectedEffectIds);
      selectedRawEffects = rawEffects.filter((e: any) => e && wanted.has(e._id));
      for (const id of opts.selectedEffectIds) {
        if (id && !rawEffects.some((e: any) => e?._id === id)) {
          const fallback = rawEffects.find((e: any) =>
            e && !selectedRawEffects.includes(e) &&
            normalizeForCompare(String(e.name ?? '')) === normalizeForCompare(opts.nameOverride ?? extractName(doc)),
          );
          if (fallback) {
            selectedRawEffects.push(fallback);
            warnings.push(`${opts.ownerName}/${opts.nameOverride ?? extractName(doc)}: effectId no encontrado (${id}), usado efecto por nombre`);
          } else {
            warnings.push(`${opts.ownerName}/${opts.nameOverride ?? extractName(doc)}: effectId no encontrado (${id})`);
          }
        }
      }
    }
    const effectsResult = convertEffects(selectedRawEffects, textCtx, featureId, {
      isEnvironment: opts.isEnvironment,
      labelPrefix: `${opts.ownerName}/${name}`,
    });
    questions.push(...effectsResult.questions);

    if (isStanceFighter) {
      for (const { doc: stanceDoc, tier } of stanceDocs) {
        const stanceName = String(stanceDoc.name ?? 'Stance');
        const effectId = allocateId(`stance${stanceDoc._id}`, featureId);
        const stanceCtx = makeTextCtx({ ownerName: name, ownerDoc: stanceDoc });
        const stanceText = htmlToText(typeof stanceDoc.system?.description === 'string' ? stanceDoc.system.description : '', stanceCtx);
        const combinedChanges = (stanceDoc.effects ?? []).flatMap((effect: any) =>
          Array.isArray(effect?.system?.changes) ? effect.system.changes : [],
        );
        const effect = convertEffect(
          {
            _id: effectId,
            name: `Stance: ${stanceName}`,
            description: '',
            transfer: true,
            disabled: true,
            statuses: [],
            system: {
              changes: combinedChanges,
              conditionals: [],
              duration: { type: 'scene' },
              stacking: null,
            },
          },
          effectId,
          '',
          stanceCtx,
          `${name}/Stance: ${stanceName}`,
        );
        effect.name = `Stance: ${stanceName}`;
        effect.nameEn = effect.name;
        effect.text = `Tier ${tier}. ${stanceText}`;
        effect.always = false;
        effect.toggle = true;
        effect.duration = 'scene';
        effect.statuses = [];
        effect.when = tier > 1 ? [{ type: 'compare', left: '@tier', op: '>=', right: String(tier) }] : [];
        effect.costs = [{ res: 'token', amount: '1', from: featureId }];
        effectsResult.effects.push(effect);
      }
    }
    for (const extra of adjustment?.effects ?? []) {
      effectsResult.effects.push({
        id: allocateId(`${featureId}:${extra.suffix}`, featureId),
        name,
        nameEn: name,
        always: extra.always,
        toggle: false,
        statuses: [],
        changes: extra.changes,
        when: [],
      });
    }

    let rawActions: Array<{ key: string; action: any }> = opts.rawActionsOverride
      ?? Object.entries(doc?.system?.actions ?? {}).map(([key, action]) => ({ key, action }));
    if (adjustment?.clearActions) {
      rawActions = [];
    } else if (opts.selectedActionIds) {
      const allActions = rawActions;
      const selected: Array<{ key: string; action: any }> = [];
      for (const id of opts.selectedActionIds) {
        const found = allActions.find(({ key, action }) => action?._id === id || key === id);
        if (found) selected.push(found);
        else warnings.push(`${opts.ownerName}/${opts.nameOverride ?? extractName(doc)}: actionId no encontrado (${id})`);
      }
      rawActions = selected;
    }

    const actions: ActionDef[] = [];
    let formDefault: FeatureForm = opts.formOverride ?? adjustment?.form ?? (FEATURE_FORMS.has(doc?.system?.featureForm) ? doc.system.featureForm as FeatureForm : 'passive');
    const ownerSourceId = opts.itemFeatures ? opts.ownerDoc?._id : doc?._id;
    for (const { key, action } of rawActions) {
      if (!action || typeof action !== 'object') continue;
      actions.push(convertAction(
        action,
        key,
        textCtx,
        effectsResult.idMap,
        text,
        name,
        featureId,
        formDefault,
        opts.featureIdsByName ?? new Map(),
        ownerSourceId,
      ));
    }
    if (doc?.name === 'Favor') {
      actions.push({
        id: allocateId(`${doc._id}:showTribute`, featureId),
        name: 'Show Tribute',
        nameEn: 'Show Tribute',
        text: 'Counts as one of your downtime moves.',
        kind: 'effect',
        form: 'action',
        costs: [],
        uses: { max: '1', per: 'shortRest' },
        resources: [{ res: 'token', mode: 'restore', formula: '@spellcast' }],
      });
      actions.push({
        id: allocateId(`${doc._id}:favorInsteadOfHope`, featureId),
        name: 'Favor Instead of Hope',
        nameEn: 'Favor Instead of Hope',
        text: 'Right after you succeed on an action roll with Hope.',
        kind: 'effect',
        form: 'action',
        costs: [{ res: 'hope', amount: '1' }],
        resources: [{ res: 'token', mode: 'restore', formula: '1' }],
      });
    }
    if (isStanceFighter) {
      actions.push({
        id: allocateId(`${doc._id}:centerYourself`, featureId),
        name: 'Center Yourself',
        nameEn: 'Center Yourself',
        kind: 'effect',
        form: 'action',
        costs: [],
        uses: { max: '1', per: 'shortRest' },
        resources: [{ res: 'token', mode: 'restore', formula: 'min((@instinct)d6kh1, 6)', full: true }],
      });
    }
    if (!opts.formOverride && !adjustment?.form && !FEATURE_FORMS.has(doc?.system?.featureForm)) {
      if (actions.some((a) => a.form === 'reaction')) formDefault = 'reaction';
      else if (actions.length > 0) formDefault = 'action';
      else formDefault = 'passive';
    }

    const feature: Feature = {
      id: featureId,
      name,
      nameEn: name,
      text,
      form: formDefault,
      actions,
      effects: effectsResult.effects,
    };
    if (isStanceFighter) {
      feature.resource = { kind: 'tokens', max: '6', per: 'never', refill: 'empty' };
    } else if (doc?.name === 'Favor') {
      feature.resource = { kind: 'tokens', max: null, per: 'never', refill: 'empty', start: '3' };
    } else if (doc?.name === 'Pack Alpha') {
      feature.resource = { kind: 'tokens', max: null, per: 'never', refill: 'empty' };
    } else if (doc?.system?.resource) {
      const resource = convertResource(doc.system.resource, textCtx, `${opts.ownerName}/${name}`);
      if (resource) feature.resource = resource;
    }
    if (opts.isEnvironment && questions.length > 0) {
      const uniqueQuestions: string[] = [];
      for (const q of questions) {
        if (q && !uniqueQuestions.includes(q)) uniqueQuestions.push(q);
      }
      feature.questions = uniqueQuestions.join('\n\n');
    }
    return feature;
  };

  const featureFromRef = (
    ref: unknown,
    opts: {
      parentId: string;
      ownerName: string;
      ownerDoc?: any;
      isEnvironment?: boolean;
      featureIdsByName?: Map<string, string>;
    },
  ): Feature => {
    const id = refId(ref);
    const doc = id ? byId.get(id) : undefined;
    if (!doc) {
      warnings.push(`${opts.ownerName}: rasgo no resuelto (${String(ref)})`);
      const fallback: Feature = {
        id: allocateId(id ?? null, opts.parentId),
        name: 'Unknown Feature',
        nameEn: 'Unknown Feature',
        text: '',
        form: 'passive',
        actions: [],
        effects: [],
      };
      return fallback;
    }
    return convertFeature(doc, {
      parentId: opts.parentId,
      ownerName: opts.ownerName,
      ownerDoc: opts.ownerDoc ?? doc,
      isEnvironment: opts.isEnvironment,
      featureIdsByName: opts.featureIdsByName,
    });
  };

  const resolveItemFeatureEntry = (table: any, value: string): { name: string; description: string } | null => {
    if (!table || typeof table !== 'object') return null;
    let entry = table[value];
    if (!entry) {
      const key = Object.keys(table).find((k) => k.toLowerCase() === value.toLowerCase());
      if (key) entry = table[key];
    }
    if (!entry || typeof entry !== 'object') return null;
    return {
      name: typeof entry.name === 'string' ? entry.name : value,
      description: typeof entry.description === 'string' ? entry.description : '',
    };
  };

  const convertItemFeatures = (
    itemDoc: any,
    table: any,
    opts: { parentId: string; ownerName: string },
  ): Feature[] => {
    const features: Feature[] = [];
    const itemFeatures = itemDoc?.system?.itemFeatures ?? {};
    for (const [key, rawFeature] of Object.entries(itemFeatures)) {
      if (!rawFeature || typeof rawFeature !== 'object') continue;
      const featureData = rawFeature as any;
      const value = typeof featureData.value === 'string' ? featureData.value : key;
      const langEntry = resolveItemFeatureEntry(table, value);
      if (!langEntry) warnings.push(`${opts.ownerName}/${key}: rasgo de objeto sin traducción (${value})`);
      const name = langEntry?.name ?? value;
      const textCtx = makeTextCtx({
        ownerName: opts.ownerName,
        ownerDoc: itemDoc,
        itemFeatures,
        itemFeatureKey: key,
        itemFeatureConfig: featureData.config,
      });
      const rawText = langEntry?.description ?? '';
      const text = htmlToText(rawText, textCtx);
      const feature = convertFeature(
        {
          _id: `${opts.parentId}:${key}`,
          name,
          system: { description: '', actions: {}, itemFeatures },
          effects: itemDoc?.effects ?? [],
        },
        {
          parentId: opts.parentId,
          ownerName: opts.ownerName,
          ownerDoc: itemDoc,
          itemFeatures,
          itemFeatureKey: key,
          itemFeatureConfig: featureData.config,
          textOverride: text,
          nameOverride: name,
          selectedActionIds: Array.isArray(featureData.actionIds) ? featureData.actionIds : [],
          selectedEffectIds: Array.isArray(featureData.effectIds) ? featureData.effectIds : [],
          rawActionsOverride: Object.entries(itemDoc?.system?.actions ?? {}).map(([actionKey, action]) => ({
            key: actionKey,
            action,
          })),
        },
      );
      features.push(feature);
    }
    return features;
  };

  const convertNamed = (doc: any, overrideText?: string, ownerNameOverride?: string) => {
    const ownerName = ownerNameOverride ?? extractName(doc);
    const ctx = makeTextCtx({ ownerName, ownerDoc: doc });
    const text = overrideText !== undefined
      ? overrideText
      : htmlToText(typeof doc?.system?.description === 'string' ? doc.system.description : '', ctx);
    return {
      id: doc._id,
      name: extractName(doc),
      nameEn: extractName(doc),
      text,
      source: sourceOf(doc),
    };
  };

  // ------------------------------------------------------------ clases
  const classDocs = entries.filter((e) => e.doc.type === 'class').map((e) => e.doc);
  const subclassDocs = entries.filter((e) => e.doc.type === 'subclass').map((e) => e.doc);

  const rawClasses: ClassDef[] = classDocs.map((doc) => {
    const named = convertNamed(doc);
    const ctx = makeTextCtx({ ownerName: named.name, ownerDoc: doc });
    const featureEntries: any[] = Array.isArray(doc.system?.features) ? doc.system.features : [];
    const featureIdsByName = featureIdsByNameFromEntries(featureEntries);
    const hopeEntry = featureEntries.find((f) => f && f.type === 'hope');
    const hope = hopeEntry
      ? featureFromRef(hopeEntry.item, { parentId: doc._id, ownerName: named.name, ownerDoc: doc, featureIdsByName })
      : featureFromRef(null, { parentId: doc._id, ownerName: named.name, ownerDoc: doc, featureIdsByName });
    const features = featureEntries
      .filter((f) => f && f.type !== 'hope')
      .map((f) => featureFromRef(f.item, { parentId: doc._id, ownerName: named.name, ownerDoc: doc, featureIdsByName }));

    const rawDomains = Array.isArray(doc.system?.domains) ? doc.system.domains : [];
    const domains = [rawDomains[0], rawDomains[1]].filter((d) => DOMAIN_SET.has(d)) as Domain[];
    while (domains.length < 2) domains.push('arcana');

    const resolveInventory = (arr: any): string[] => {
      if (!Array.isArray(arr)) return [];
      const out: string[] = [];
      for (const ref of arr) {
        const id = refId(ref);
        if (!id || !byId.has(id)) {
          warnings.push(`${named.name}: objeto de clase no resuelto (${String(ref)})`);
          continue;
        }
        out.push(id);
      }
      return out;
    };

    const guideRaw = doc.system?.characterGuide ?? {};
    const traitsRaw = guideRaw.suggestedTraits ?? {};
    const guideTraits: Record<Trait, number> = {
      agility: Number(traitsRaw.agility ?? 0),
      strength: Number(traitsRaw.strength ?? 0),
      finesse: Number(traitsRaw.finesse ?? 0),
      instinct: Number(traitsRaw.instinct ?? 0),
      presence: Number(traitsRaw.presence ?? 0),
      knowledge: Number(traitsRaw.knowledge ?? 0),
    };
    const guideId = (ref: unknown): string | null => {
      if (ref === null || ref === undefined || ref === '') return null;
      const id = refId(ref);
      if (!id || !byId.has(id)) {
        warnings.push(`${named.name}: guía con referencia no resuelta (${String(ref)})`);
        return null;
      }
      return id;
    };

    const cleanList = (arr: unknown): string[] => Array.isArray(arr)
      ? arr.map((q) => cleanPlainText(q, ctx)).filter(Boolean)
      : [];

    const classDef: ClassDef = {
      ...named,
      domains: [domains[0], domains[1]] as [Domain, Domain],
      hp: Number(doc.system?.hitPoints ?? 0),
      evasion: Number(doc.system?.evasion ?? 0),
      hope,
      features,
      subclasses: [],
      take: resolveInventory(doc.system?.inventory?.take),
      choiceA: resolveInventory(doc.system?.inventory?.choiceA),
      choiceB: resolveInventory(doc.system?.inventory?.choiceB),
      guide: {
        traits: guideTraits,
        primary: guideId(guideRaw.suggestedPrimaryWeapon),
        secondary: guideId(guideRaw.suggestedSecondaryWeapon),
        armor: guideId(guideRaw.suggestedArmor),
      },
      questions: cleanList(doc.system?.backgroundQuestions),
      connections: cleanList(doc.system?.connections),
    };
    return classDef;
  });

  // ------------------------------------------------------------ subclases
  const subclasses: SubclassDef[] = subclassDocs.map((doc) => {
    const named = convertNamed(doc);
    const classId = refId(doc.system?.linkedClass) ?? '';
    const rawCast = doc.system?.spellcastingTrait;
    const cast = typeof rawCast === 'string' && TRAIT_SET.has(rawCast) ? rawCast as Trait : null;
    const featureEntries: any[] = Array.isArray(doc.system?.features) ? doc.system.features : [];
    const linkedClass = byId.get(classId);
    const featureIdsByName = new Map<string, string>([
      ...(linkedClass ? featureIdsByNameFromEntries(linkedClass.system?.features ?? []) : []),
      ...featureIdsByNameFromEntries(featureEntries),
    ]);
    const groups: Record<'foundation' | 'specialization' | 'mastery', Feature[]> = {
      foundation: [], specialization: [], mastery: [],
    };
    for (const entry of featureEntries) {
      if (!entry || typeof entry !== 'object') continue;
      if (entry.type === 'foundation' || entry.type === 'specialization' || entry.type === 'mastery') {
        const key: 'foundation' | 'specialization' | 'mastery' = entry.type;
        groups[key].push(featureFromRef(entry.item, {
          parentId: doc._id,
          ownerName: named.name,
          ownerDoc: doc,
          featureIdsByName,
        }));
      }
    }
    return {
      ...named,
      classId,
      cast,
      foundation: groups.foundation,
      specialization: groups.specialization,
      mastery: groups.mastery,
    };
  });

  const classById = new Map(rawClasses.map((c) => [c.id, c]));
  for (const sub of subclasses) {
    const cls = classById.get(sub.classId);
    if (!cls) warnings.push(`${sub.name}: clase no resuelta (${sub.classId})`);
    else cls.subclasses.push(sub.id);
  }
  for (const cls of rawClasses) cls.subclasses.sort(compareText);
  const classes = rawClasses;

  // ------------------------------------------------------------ ascendencias y comunidades
  const ancestries: AncestryDef[] = entries.filter((e) => e.doc.type === 'ancestry').map(({ doc }) => {
    const named = convertNamed(doc);
    const featureEntries: any[] = Array.isArray(doc.system?.features) ? doc.system.features : [];
    const primary = featureEntries.find((f) => f && f.type === 'primary');
    const secondary = featureEntries.find((f) => f && f.type === 'secondary');
    return {
      ...named,
      first: featureFromRef(primary?.item, { parentId: doc._id, ownerName: named.name, ownerDoc: doc }),
      second: featureFromRef(secondary?.item, { parentId: doc._id, ownerName: named.name, ownerDoc: doc }),
    };
  });

  const communities: CommunityDef[] = entries.filter((e) => e.doc.type === 'community').map(({ doc }) => {
    const named = convertNamed(doc);
    const featureEntries: any[] = Array.isArray(doc.system?.features) ? doc.system.features : [];
    const firstRef = featureEntries.length > 0
      ? (typeof featureEntries[0] === 'string' ? featureEntries[0] : featureEntries[0]?.item)
      : null;
    return {
      ...named,
      feature: featureFromRef(firstRef, { parentId: doc._id, ownerName: named.name, ownerDoc: doc }),
    };
  });

  // ------------------------------------------------------------ cartas de dominio
  const cards: CardDef[] = entries.filter((e) => e.doc.type === 'domainCard').map(({ doc }) => {
    const named = convertNamed(doc);
    const ctx = makeTextCtx({ ownerName: named.name, ownerDoc: doc });
    const featureId = allocateId(`${doc._id}:feature`, doc._id);
    const effectsResult = convertEffects(Array.isArray(doc.effects) ? doc.effects : [], ctx, featureId, {
      labelPrefix: `${named.name}/${named.name}`,
    });
    const rawActions = Object.entries(doc.system?.actions ?? {}).map(([key, action]) => ({ key, action }));
    const actions: ActionDef[] = [];
    let formDefault: FeatureForm = 'passive';
    for (const { key, action } of rawActions) {
      if (!action || typeof action !== 'object') continue;
      actions.push(convertAction(
        action,
        key,
        ctx,
        effectsResult.idMap,
        named.text,
        named.name,
        featureId,
        formDefault,
        new Map(),
        doc._id,
      ));
    }
    if (actions.some((a) => a.form === 'reaction')) formDefault = 'reaction';
    else if (actions.length > 0) formDefault = 'action';

    const feature: Feature = {
      id: featureId,
      name: named.name,
      nameEn: named.name,
      text: named.text,
      form: formDefault,
      actions,
      effects: effectsResult.effects,
    };
    if (doc.system?.resource) {
      const resource = convertResource(doc.system.resource, ctx, `${named.name}/${named.name}`);
      if (resource) feature.resource = resource;
    } else if (doc.name === 'Night Terror') {
      feature.resource = { kind: 'tokens', max: '@fear', per: 'longRest', refill: 'empty' };
    }
    const cardType = doc.system?.type;
    const type: CardDef['type'] = cardType === 'spell' || cardType === 'grimoire' ? cardType : 'ability';
    const domain = DOMAIN_SET.has(doc.system?.domain) ? doc.system.domain as Domain : 'arcana';
    return {
      ...named,
      domain,
      level: Number(doc.system?.level ?? 1),
      recall: Number(doc.system?.recallCost ?? 0),
      type,
      feature,
    };
  });

  // ------------------------------------------------------------ objetos (loot, consumibles y equipo de clase)
  const itemDocs = entries.filter((e) => e.doc.type === 'loot' || e.doc.type === 'consumable');
  const items = itemDocs.map(({ doc, rel }) => {
    const named = convertNamed(doc);
    const ctx = makeTextCtx({ ownerName: named.name, ownerDoc: doc });
    const effectsResult = convertEffects(Array.isArray(doc.effects) ? doc.effects : [], ctx, doc._id, {
      labelPrefix: named.name,
    });
    const actions: ActionDef[] = [];
    for (const [key, action] of Object.entries(doc.system?.actions ?? {})) {
      if (!action || typeof action !== 'object') continue;
      actions.push(convertAction(
        action as any,
        key,
        ctx,
        effectsResult.idMap,
        named.text,
        named.name,
        doc._id,
        'passive',
        new Map(),
        doc._id,
      ));
    }
    const kind = doc.type === 'consumable' ? 'consumable' : rel.startsWith('classes/') ? 'gear' : 'loot';
    return {
      ...named,
      kind: kind as 'loot' | 'consumable' | 'gear',
      actions,
      effects: effectsResult.effects,
    };
  });

  // ------------------------------------------------------------ armas y armaduras
  const weaponFeatureTable = lang?.DAGGERHEART?.CONFIG?.WeaponFeature;
  const armorFeatureTable = lang?.DAGGERHEART?.CONFIG?.ArmorFeature;

  const weapons: WeaponDef[] = entries.filter((e) => e.doc.type === 'weapon').map(({ doc }) => {
    const named = convertNamed(doc);
    const attack = doc.system?.attack ?? {};
    const traitRaw = attack.roll?.trait;
    const trait = typeof traitRaw === 'string' && TRAIT_SET.has(traitRaw) ? traitRaw as Trait : 'agility';
    const rangeRaw = attack.range;
    const range: Range = RANGE_SET.has(rangeRaw) ? rangeRaw as Range : 'melee';
    const fctx = makeFormulaCtx(makeTextCtx({ ownerName: named.name, ownerDoc: doc }), `${named.name}/daño`);
    const damage = formulaFromObject(attack.damage?.main?.value, fctx) ?? '1d6';
    const types = filterDamageTypes(attack.damage?.main?.type);
    if (types.length === 0) types.push('physical');
    const burden = doc.system?.burden;
    const hands: 1 | 2 = burden === 'twoHanded' ? 2 : 1;
    const features = convertItemFeatures(doc, weaponFeatureTable, { parentId: doc._id, ownerName: named.name });
    return {
      ...named,
      tier: Number(doc.system?.tier ?? 1) as WeaponDef['tier'],
      secondary: doc.system?.secondary === true,
      hands,
      trait,
      range,
      damage,
      types,
      features,
    };
  });

  const armors: ArmorDef[] = entries.filter((e) => e.doc.type === 'armor').map(({ doc }) => {
    const named = convertNamed(doc);
    const features = convertItemFeatures(doc, armorFeatureTable, { parentId: doc._id, ownerName: named.name });
    return {
      ...named,
      tier: Number(doc.system?.tier ?? 1) as ArmorDef['tier'],
      score: Number(doc.system?.armor?.max ?? 0),
      major: Number(doc.system?.baseThresholds?.major ?? 0),
      severe: Number(doc.system?.baseThresholds?.severe ?? 0),
      features,
    };
  });

  // ------------------------------------------------------------ formas bestiales y transformaciones
  const beastforms: BeastformDef[] = entries.filter((e) => e.doc.type === 'beastform').map(({ doc }) => {
    const named = convertNamed(doc);
    const ctx = makeTextCtx({ ownerName: named.name, ownerDoc: doc });
    const effectsResult = convertEffects(Array.isArray(doc.effects) ? doc.effects : [], ctx, doc._id, {
      labelPrefix: named.name,
    });
    const featureRefs: unknown[] = Array.isArray(doc.system?.features) ? doc.system.features : [];
    const features = featureRefs.map((ref) => featureFromRef(ref, {
      parentId: doc._id,
      ownerName: named.name,
      ownerDoc: doc,
    }));
    const advantageRaw = doc.system?.advantageOn;
    const advantageOn: string[] = [];
    if (advantageRaw && typeof advantageRaw === 'object') {
      for (const val of Object.values(advantageRaw) as any[]) {
        const text = typeof val === 'string' ? val : val?.value;
        if (text !== null && text !== undefined) {
          const clean = cleanPlainText(text, ctx);
          if (clean && !advantageOn.includes(clean)) advantageOn.push(clean);
        }
      }
    }
    const traitRaw = doc.system?.mainTrait;
    const trait = typeof traitRaw === 'string' && TRAIT_SET.has(traitRaw) ? traitRaw as Trait : 'agility';
    const specialRaw = doc.system?.beastformType;
    const special: BeastformDef['special'] = specialRaw === 'evolved' || specialRaw === 'hybrid' ? specialRaw : 'normal';
    return {
      ...named,
      tier: Number(doc.system?.tier ?? 1) as BeastformDef['tier'],
      examples: cleanPlainText(doc.system?.examples ?? '', ctx),
      trait,
      advantageOn,
      effects: effectsResult.effects,
      features,
      special,
    };
  });

  const transformations: TransformationDef[] = entries.filter((e) => e.doc.type === 'transformation').map(({ doc }) => {
    const named = convertNamed(doc);
    const ctx = makeTextCtx({ ownerName: named.name, ownerDoc: doc });
    const featureRefs: unknown[] = Array.isArray(doc.system?.features) ? doc.system.features : [];
    const features = featureRefs.map((ref) => featureFromRef(ref, {
      parentId: doc._id,
      ownerName: named.name,
      ownerDoc: doc,
    }));
    const questions = htmlToList(typeof doc.system?.questions === 'string' ? doc.system.questions : '', ctx);
    return {
      ...named,
      questions,
      features,
    };
  });

  // ------------------------------------------------------------ adversarios
  const adversaries: AdversaryDef[] = entries.filter((e) => e.doc.type === 'adversary').map(({ doc }) => {
    const named = convertNamed(doc);
    const system = doc.system ?? {};
    const typeRaw = system.type;
    const type: AdversaryType = typeof typeRaw === 'string' ? typeRaw as AdversaryType : 'standard';
    const attackRaw = system.attack ?? {};
    const baseCtx = makeTextCtx({ ownerName: named.name, ownerDoc: doc });
    const attackFctx = makeFormulaCtx(baseCtx, `${named.name}/ataque`);
    const isHorde = type === 'horde';
    const hordeDamageRaw = system.typeData?.hordeDamage;
    const hordeDamage = hordeDamageRaw !== null && hordeDamageRaw !== undefined
      ? normalizeFormula(hordeDamageRaw, { ...attackFctx, label: `${named.name}/horda` })
      : null;
    const attackDamage = convertDamageMain(attackRaw.damage?.main, attackFctx, {
      isHorde,
      hordeDamage: isHorde ? hordeDamageRaw : null,
    }) ?? { formula: '1', types: ['physical' as DamageType] };
    const attackDamageType = attackDamage.types.length > 0 ? attackDamage.types.join('/') : '';
    const attack: AdversaryDef['attack'] = {
      name: cleanPlainText(attackRaw.name ?? '', baseCtx) || 'Attack',
      bonus: Number(attackRaw.roll?.bonus ?? 0),
      range: RANGE_SET.has(attackRaw.range) ? attackRaw.range as Range : 'melee',
      damage: attackDamage,
    };

    let minion: number | undefined;
    for (const item of doc.items ?? []) {
      if (typeof item?.name === 'string') {
        const m = item.name.match(/Minion\s*\((\d+)\)/i);
        if (m) {
          minion = Number(m[1]);
          break;
        }
      }
    }
    if (type === 'minion' && minion === undefined) warnings.push(`${named.name}: esbirro sin valor Minion (N)`);

    const rawRes = system.resistance ?? {};
    const resistFor = (t: DamageType): 'none' | 'resist' | 'immune' => {
      const r = rawRes[t] ?? {};
      if (r.immunity === true) return 'immune';
      if (r.resistance === true) return 'resist';
      if (Number(r.reduction ?? 0) > 0) return 'resist';
      return 'none';
    };

    const experiences: AdversaryDef['experiences'] = [];
    if (system.experiences && typeof system.experiences === 'object') {
      for (const rawExp of Object.values(system.experiences) as any[]) {
        if (!rawExp || typeof rawExp !== 'object') continue;
        const expName = cleanPlainText(rawExp.name ?? '', baseCtx);
        if (!expName) continue;
        experiences.push({ name: expName, value: Number(rawExp.value ?? 0) });
      }
      experiences.sort((a, b) => compareText(a.name, b.name));
    }

    const features: Feature[] = [];
    for (const item of doc.items ?? []) {
      if (item?.type !== 'feature') continue;
      features.push(convertFeature(item, {
        parentId: doc._id,
        ownerName: named.name,
        ownerDoc: doc,
        attackDamageFormula: attack.damage.formula,
        hordeDamage: hordeDamage ?? (hordeDamageRaw ? String(hordeDamageRaw) : null),
        attackDamageType,
      }));
    }
    const major = type === 'minion' ? null : Number(system.damageThresholds?.major ?? 0);
    const severe = type === 'minion' ? null : Number(system.damageThresholds?.severe ?? 0);

    const adversary: AdversaryDef = {
      ...named,
      tier: Number(system.tier ?? 1) as AdversaryDef['tier'],
      type,
      difficulty: Number(system.difficulty ?? 0),
      major,
      severe,
      hp: Number(system.resources?.hitPoints?.max ?? 0),
      stress: Number(system.resources?.stress?.max ?? 0),
      attack,
      experiences,
      resist: { physical: resistFor('physical'), magical: resistFor('magical') },
      motives: cleanPlainText(system.motivesAndTactics ?? '', baseCtx),
      features,
      art: null,
    };
    if (minion !== undefined) adversary.minion = minion;
    return adversary;
  });

  // ------------------------------------------------------------ entornos
  const environments: EnvironmentDef[] = entries.filter((e) => e.doc.type === 'environment').map(({ doc }) => {
    const named = convertNamed(doc);
    const system = doc.system ?? {};
    const ctx = makeTextCtx({ ownerName: named.name, ownerDoc: doc });
    const adversariesList: string[] = [];
    const potential = system.potentialAdversaries ?? {};
    for (const group of Object.values(potential) as any[]) {
      if (!group || !Array.isArray(group.adversaries)) continue;
      for (const ref of group.adversaries) {
        const id = refId(ref);
        if (!id || !byId.has(id)) {
          warnings.push(`${named.name}: adversario potencial no resuelto (${String(ref)})`);
          continue;
        }
        adversariesList.push(id);
      }
    }
    const features: Feature[] = [];
    for (const item of doc.items ?? []) {
      if (item?.type !== 'feature') continue;
      features.push(convertFeature(item, {
        parentId: doc._id,
        ownerName: named.name,
        ownerDoc: doc,
        isEnvironment: true,
      }));
    }
    const typeRaw = system.type;
    const type: EnvironmentType = typeRaw === 'social' || typeRaw === 'traversal' || typeRaw === 'event' ? typeRaw : 'exploration';
    return {
      ...named,
      tier: Number(system.tier ?? 1) as EnvironmentDef['tier'],
      type,
      difficulty: system.difficulty === null || system.difficulty === undefined ? null : Number(system.difficulty),
      impulses: cleanPlainText(system.impulses ?? '', ctx),
      adversaries: adversariesList,
      features,
    };
  });

  // ------------------------------------------------------------ orden estable
  classes.sort((a, b) => compareText(a.name, b.name) || compareText(a.id, b.id));
  subclasses.sort((a, b) => compareText(a.name, b.name) || compareText(a.id, b.id));
  ancestries.sort((a, b) => compareText(a.name, b.name) || compareText(a.id, b.id));
  communities.sort((a, b) => compareText(a.name, b.name) || compareText(a.id, b.id));
  cards.sort((a, b) => a.level - b.level || compareText(a.name, b.name) || compareText(a.id, b.id));
  weapons.sort((a, b) => a.tier - b.tier || compareText(a.name, b.name) || compareText(a.id, b.id));
  armors.sort((a, b) => a.tier - b.tier || compareText(a.name, b.name) || compareText(a.id, b.id));
  items.sort((a, b) => compareText(a.kind, b.kind) || compareText(a.name, b.name) || compareText(a.id, b.id));
  beastforms.sort((a, b) => a.tier - b.tier || compareText(a.special, b.special) || compareText(a.name, b.name) || compareText(a.id, b.id));
  transformations.sort((a, b) => compareText(a.name, b.name) || compareText(a.id, b.id));
  adversaries.sort((a, b) => a.tier - b.tier || compareText(a.type, b.type) || compareText(a.name, b.name) || compareText(a.id, b.id));
  environments.sort((a, b) => a.tier - b.tier || compareText(a.type, b.type) || compareText(a.name, b.name) || compareText(a.id, b.id));

  const pack: ContentPack = {
    version: '1.0.0',
    classes,
    subclasses,
    ancestries,
    communities,
    cards,
    weapons,
    armors,
    items,
    beastforms,
    transformations,
    adversaries,
    environments,
  };

  const counts: Record<string, number> = {
    classes: classes.length,
    subclasses: subclasses.length,
    ancestries: ancestries.length,
    communities: communities.length,
    cards: cards.length,
    weapons: weapons.length,
    armors: armors.length,
    items: items.length,
    beastforms: beastforms.length,
    transformations: transformations.length,
    adversaries: adversaries.length,
    environments: environments.length,
  };

  return { pack, warnings, counts };
}
