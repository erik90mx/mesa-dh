import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import type { ContentPack, Feature } from '../src/shared/types.ts';
import { DOMAINS, RANGES, TRAITS } from '../src/shared/types.ts';
import { indexContent } from '../src/engine/content.ts';
import { sheetOf } from '../src/engine/sheet.ts';
import { makeCharacter } from './personajes.ts';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
const basePath = join(rootDir, 'content', 'base.json');

if (!existsSync(basePath)) {
  const result = spawnSync(process.execPath, [join(rootDir, 'tools', 'convertir.ts')], {
    cwd: rootDir,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(`No se pudo generar content/base.json: ${result.stderr || result.stdout}`);
  }
}

const pack = JSON.parse(readFileSync(basePath, 'utf8')) as ContentPack;

function allFeatures(): Array<{ label: string; feature: Feature }> {
  const out: Array<{ label: string; feature: Feature }> = [];
  const add = (label: string, feature: Feature): void => {
    out.push({ label, feature });
  };
  for (const cls of pack.classes) {
    add(cls.name, cls.hope);
    for (const f of cls.features) add(cls.name, f);
  }
  for (const sub of pack.subclasses) {
    for (const f of [...sub.foundation, ...sub.specialization, ...sub.mastery]) add(sub.name, f);
  }
  for (const anc of pack.ancestries) {
    add(anc.name, anc.first);
    add(anc.name, anc.second);
  }
  for (const com of pack.communities) add(com.name, com.feature);
  for (const card of pack.cards) add(card.name, card.feature);
  for (const weapon of pack.weapons) for (const f of weapon.features) add(weapon.name, f);
  for (const armor of pack.armors) for (const f of armor.features) add(armor.name, f);
  for (const beast of pack.beastforms) for (const f of beast.features) add(beast.name, f);
  for (const tr of pack.transformations) for (const f of tr.features) add(tr.name, f);
  for (const adv of pack.adversaries) for (const f of adv.features) add(adv.name, f);
  for (const env of pack.environments) for (const f of env.features) add(env.name, f);
  return out;
}

test('cuentas del pack', () => {
  expect(pack.classes).toHaveLength(13);
  expect(pack.subclasses).toHaveLength(26);
  expect(pack.ancestries).toHaveLength(24);
  expect(pack.communities).toHaveLength(15);
  expect(pack.cards).toHaveLength(210);
  expect(pack.weapons).toHaveLength(324);
  expect(pack.armors).toHaveLength(69);
  expect(pack.items).toHaveLength(271);
  expect(pack.beastforms).toHaveLength(24);
  expect(pack.transformations).toHaveLength(6);
  expect(pack.adversaries).toHaveLength(264);
  expect(pack.environments).toHaveLength(47);
});

test('Longsword, Chainmail Armor, Book of Ava y Giant Rat', () => {
  const longsword = pack.weapons.find((w) => w.name === 'Longsword');
  expect(longsword).toBeDefined();
  expect(longsword?.damage).toBe('(@prof)d10 + 3');
  expect(longsword?.hands).toBe(2);
  expect(longsword?.trait).toBe('agility');

  const chainmail = pack.armors.find((a) => a.name === 'Chainmail Armor');
  expect(chainmail).toBeDefined();
  expect(chainmail?.major).toBe(7);
  expect(chainmail?.severe).toBe(15);
  expect(chainmail?.score).toBe(4);
  const evasionChange = chainmail?.features
    .flatMap((f) => f.effects)
    .flatMap((e) => e.changes)
    .find((c) => c.key === 'evasion');
  expect(evasionChange).toBeDefined();
  if (evasionChange) {
    const amount = Number(evasionChange.value);
    expect(evasionChange.op === 'subtract' ? -amount : amount).toBe(-1);
  }

  const book = pack.cards.find((c) => c.name === 'Book of Ava');
  expect(book).toBeDefined();
  expect(book?.feature.actions).toHaveLength(4);

  const rat = pack.adversaries.find((a) => a.name === 'Giant Rat');
  expect(rat).toBeDefined();
  expect(rat?.minion).toBe(3);
  expect(rat?.major).toBeNull();
  expect(rat?.severe).toBeNull();
  expect(rat?.art).toBeNull();
});

test('todas las clases tienen dos dominios, dos subclases y rasgo de Esperanza', () => {
  const subclassById = new Map(pack.subclasses.map((s) => [s.id, s]));
  for (const cls of pack.classes) {
    expect(cls.domains).toHaveLength(2);
    for (const domain of cls.domains) expect(DOMAINS).toContain(domain);
    expect(cls.hope).toBeTruthy();
    expect(cls.hope.name.length).toBeGreaterThan(0);
    expect(cls.subclasses).toHaveLength(2);
    for (const id of cls.subclasses) {
      const sub = subclassById.get(id);
      expect(sub, `${cls.name} -> ${id}`).toBeDefined();
      expect(sub?.classId).toBe(cls.id);
    }
  }
});

test('todas las referencias están resueltas y los ids son únicos', () => {
  const ids = new Set<string>();
  const duplicates: string[] = [];
  const addId = (id: string, label: string): void => {
    if (ids.has(id)) duplicates.push(`${label}: ${id}`);
    else ids.add(id);
  };

  const classIds = new Set(pack.classes.map((c) => c.id));
  const subclassIds = new Set(pack.subclasses.map((s) => s.id));
  const weaponIds = new Set(pack.weapons.map((w) => w.id));
  const armorIds = new Set(pack.armors.map((a) => a.id));
  const adversaryIds = new Set(pack.adversaries.map((a) => a.id));
  const itemIds = new Set(pack.items.map((i) => i.id));
  const equipmentIds = new Set([...itemIds, ...weaponIds, ...armorIds]);

  for (const cls of pack.classes) {
    addId(cls.id, `class ${cls.name}`);
    expect(cls.domains).toHaveLength(2);
    for (const id of cls.subclasses) expect(subclassIds.has(id), `${cls.name} subclase ${id}`).toBe(true);
    for (const arr of [cls.take, cls.choiceA, cls.choiceB]) {
      for (const id of arr) expect(equipmentIds.has(id), `${cls.name} objeto ${id}`).toBe(true);
    }
    if (cls.guide.primary) expect(weaponIds.has(cls.guide.primary), `${cls.name} arma guía`).toBe(true);
    if (cls.guide.secondary) expect(weaponIds.has(cls.guide.secondary), `${cls.name} arma secundaria guía`).toBe(true);
    if (cls.guide.armor) expect(armorIds.has(cls.guide.armor), `${cls.name} armadura guía`).toBe(true);
    for (const trait of TRAITS) expect(typeof cls.guide.traits[trait]).toBe('number');
    expect(cls.hope).toBeTruthy();
    addId(cls.hope.id, `class hope ${cls.name}`);
    for (const f of cls.features) {
      addId(f.id, `feature ${f.name}`);
      for (const e of f.effects) addId(e.id, `effect ${e.name}`);
      for (const a of f.actions) addId(a.id, `action ${a.name}`);
    }
    for (const f of [cls.hope]) {
      for (const e of f.effects) addId(e.id, `effect ${e.name}`);
      for (const a of f.actions) addId(a.id, `action ${a.name}`);
    }
  }

  for (const sub of pack.subclasses) {
    addId(sub.id, `subclass ${sub.name}`);
    expect(classIds.has(sub.classId), `${sub.name} clase ${sub.classId}`).toBe(true);
    if (sub.cast !== null) expect(TRAITS).toContain(sub.cast);
    for (const f of [...sub.foundation, ...sub.specialization, ...sub.mastery]) {
      addId(f.id, `feature ${f.name}`);
      for (const e of f.effects) addId(e.id, `effect ${e.name}`);
      for (const a of f.actions) addId(a.id, `action ${a.name}`);
    }
  }

  for (const anc of pack.ancestries) {
    addId(anc.id, `ancestry ${anc.name}`);
    for (const f of [anc.first, anc.second]) {
      addId(f.id, `feature ${f.name}`);
      for (const e of f.effects) addId(e.id, `effect ${e.name}`);
      for (const a of f.actions) addId(a.id, `action ${a.name}`);
    }
  }
  for (const com of pack.communities) {
    addId(com.id, `community ${com.name}`);
    addId(com.feature.id, `feature ${com.feature.name}`);
    for (const e of com.feature.effects) addId(e.id, `effect ${e.name}`);
    for (const a of com.feature.actions) addId(a.id, `action ${a.name}`);
  }
  for (const card of pack.cards) {
    addId(card.id, `card ${card.name}`);
    addId(card.feature.id, `feature ${card.feature.name}`);
    expect(card.feature.text).toBe(card.text);
    expect(DOMAINS).toContain(card.domain);
    for (const e of card.feature.effects) addId(e.id, `effect ${e.name}`);
    for (const a of card.feature.actions) addId(a.id, `action ${a.name}`);
  }
  for (const item of pack.items) {
    addId(item.id, `item ${item.name}`);
    for (const e of item.effects) addId(e.id, `effect ${e.name}`);
    for (const a of item.actions) addId(a.id, `action ${a.name}`);
  }
  for (const weapon of pack.weapons) {
    addId(weapon.id, `weapon ${weapon.name}`);
    expect([1, 2]).toContain(weapon.hands);
    expect(RANGES).toContain(weapon.range);
    expect(TRAITS).toContain(weapon.trait);
    for (const f of weapon.features) {
      addId(f.id, `feature ${f.name}`);
      for (const e of f.effects) addId(e.id, `effect ${e.name}`);
      for (const a of f.actions) addId(a.id, `action ${a.name}`);
    }
  }
  for (const armor of pack.armors) {
    addId(armor.id, `armor ${armor.name}`);
    for (const f of armor.features) {
      addId(f.id, `feature ${f.name}`);
      for (const e of f.effects) addId(e.id, `effect ${e.name}`);
      for (const a of f.actions) addId(a.id, `action ${a.name}`);
    }
  }
  for (const beast of pack.beastforms) {
    addId(beast.id, `beastform ${beast.name}`);
    expect(TRAITS).toContain(beast.trait);
    for (const e of beast.effects) addId(e.id, `effect ${e.name}`);
    for (const f of beast.features) {
      addId(f.id, `feature ${f.name}`);
      for (const e of f.effects) addId(e.id, `effect ${e.name}`);
      for (const a of f.actions) addId(a.id, `action ${a.name}`);
    }
  }
  for (const tr of pack.transformations) {
    addId(tr.id, `transformation ${tr.name}`);
    for (const f of tr.features) {
      addId(f.id, `feature ${f.name}`);
      for (const e of f.effects) addId(e.id, `effect ${e.name}`);
      for (const a of f.actions) addId(a.id, `action ${a.name}`);
    }
  }
  for (const adv of pack.adversaries) {
    addId(adv.id, `adversary ${adv.name}`);
    for (const f of adv.features) {
      addId(f.id, `feature ${f.name}`);
      for (const e of f.effects) addId(e.id, `effect ${e.name}`);
      for (const a of f.actions) addId(a.id, `action ${a.name}`);
    }
  }
  for (const env of pack.environments) {
    addId(env.id, `environment ${env.name}`);
    for (const id of env.adversaries) expect(adversaryIds.has(id), `${env.name} adversario ${id}`).toBe(true);
    for (const f of env.features) {
      addId(f.id, `feature ${f.name}`);
      for (const e of f.effects) addId(e.id, `effect ${e.name}`);
      for (const a of f.actions) addId(a.id, `action ${a.name}`);
    }
  }

  for (const { label, feature } of allFeatures()) {
    const effectIds = new Set(feature.effects.map((e) => e.id));
    for (const action of feature.actions) {
      for (const id of action.effects ?? []) {
        expect(effectIds.has(id), `${label}/${feature.name}/${action.name} efecto ${id}`).toBe(true);
      }
      for (const summon of action.summon ?? []) {
        expect(adversaryIds.has(summon.id), `${label}/${feature.name}/${action.name} invoca ${summon.id}`).toBe(true);
      }
    }
  }
  for (const item of pack.items) {
    const effectIds = new Set(item.effects.map((e) => e.id));
    for (const action of item.actions) {
      for (const id of action.effects ?? []) {
        expect(effectIds.has(id), `${item.name}/${action.name} efecto ${id}`).toBe(true);
      }
      for (const summon of action.summon ?? []) {
        expect(adversaryIds.has(summon.id), `${item.name}/${action.name} invoca ${summon.id}`).toBe(true);
      }
    }
  }

  expect(duplicates).toEqual([]);
});

test('ningún texto contiene @, [[ ni etiquetas HTML', () => {
  const bad: string[] = [];
  const check = (value: unknown, label: string): void => {
    if (typeof value !== 'string') return;
    if (value.includes('@') || value.includes('[[') || value.includes('<')) {
      bad.push(`${label}: ${value.slice(0, 120)}`);
    }
  };
  const checkList = (value: string[] | undefined, label: string): void => {
    for (const [i, entry] of (value ?? []).entries()) check(entry, `${label}[${i}]`);
  };

  const walk = (value: unknown, path: string): void => {
    if (Array.isArray(value)) {
      value.forEach((entry, i) => walk(entry, `${path}[${i}]`));
      return;
    }
    if (!value || typeof value !== 'object') return;
    for (const [key, entry] of Object.entries(value)) {
      const next = path ? `${path}.${key}` : key;
      if (['text', 'name', 'nameEn', 'motives', 'impulses', 'examples'].includes(key)) {
        check(entry, next);
      } else if (key === 'questions' || key === 'connections' || key === 'advantageOn') {
        if (Array.isArray(entry)) checkList(entry as string[], next);
        else check(entry, next);
      } else if (key === 'value' && path.includes('.changes[')) {
        const isTextKey = /advantageOn|disadvantageOn/.test(path);
        if (isTextKey) check(entry, next);
      } else if (entry && typeof entry === 'object') {
        walk(entry, next);
      }
    }
  };
  walk(pack, '');
  expect(bad).toEqual([]);
});

test('Stance Fighter tiene Focus y las 16 posturas como efectos', () => {
  const sub = pack.subclasses.find((s) => s.name === 'Martial Artist');
  expect(sub).toBeDefined();
  const feature = [...sub!.foundation, ...sub!.specialization, ...sub!.mastery]
    .find((f) => f.name === 'Stance Fighter');
  expect(feature).toBeDefined();
  expect(feature!.resource).toEqual({ kind: 'tokens', max: '6', per: 'never', refill: 'empty' });
  expect(feature!.text).not.toContain('Currently the implementation');
  expect(feature!.text).toContain('**Focus.** Once per rest during a moment of calm');
  expect(feature!.effects).toHaveLength(16);
  for (const effect of feature!.effects) {
    expect(effect.id.startsWith('stance')).toBe(true);
    expect(effect.name.startsWith('Stance: ')).toBe(true);
    expect(effect.always).toBe(false);
    expect(effect.toggle).toBe(true);
    expect(effect.duration).toBe('scene');
    expect(effect.text).toMatch(/^Tier [1-4]\. /);
    const tier = Number(effect.text!.slice(5, 6));
    if (tier > 1) {
      expect(effect.when).toContainEqual({ type: 'compare', left: '@tier', op: '>=', right: String(tier) });
    } else {
      expect(effect.when).toEqual([]);
    }
  }
  const favored = feature!.effects.find((e) => e.name === 'Stance: Favored');
  expect(favored?.changes).toContainEqual({ key: 'damage.bonus', op: 'add', value: '@instinct' });
  const sledge = pack.weapons.find((w) => w.name === 'Sledge Axe');
  expect(sledge?.features[0]?.effects[0]?.text).not.toMatch(/^DAGGERHEART\./);
});

test('costos de Favor, Foco y Guahalan, y rasgos con fichas', () => {
  const warlock = pack.classes.find((c) => c.name === 'Warlock')!;
  const favor = warlock.features.find((f) => f.name === 'Favor')!;
  expect(favor.resource).toEqual({ kind: 'tokens', max: null, per: 'never', refill: 'empty', start: '3' });
  const show = favor.actions.find((a) => a.name === 'Show Tribute')!;
  expect(show).toMatchObject({
    kind: 'effect',
    form: 'action',
    text: 'Counts as one of your downtime moves.',
    uses: { max: '1', per: 'shortRest' },
  });
  expect(show.resources).toEqual([{ res: 'token', mode: 'restore', formula: '@spellcast' }]);
  const instead = favor.actions.find((a) => a.name === 'Favor Instead of Hope')!;
  expect(instead).toMatchObject({
    kind: 'effect',
    form: 'action',
    text: 'Right after you succeed on an action roll with Hope.',
  });
  expect(instead.costs).toEqual([{ res: 'hope', amount: '1' }]);
  expect(instead.resources).toEqual([{ res: 'token', mode: 'restore', formula: '1' }]);

  const pact = warlock.features.find((f) => f.name === "Patron's Pact")!;
  expect(pact.actions[0]!.costs).toEqual([{ res: 'token', amount: '1', from: favor.id }]);
  for (const sub of pack.subclasses.filter((s) => s.classId === warlock.id)) {
    for (const group of ['foundation', 'specialization', 'mastery'] as const) {
      for (const feature of sub[group]) {
        for (const action of feature.actions) {
          for (const cost of action.costs) {
            if (cost.res === 'token' && cost.from === favor.id) {
              expect(cost.amount).toBe('1');
            }
          }
        }
      }
    }
  }

  const martial = pack.subclasses.find((s) => s.name === 'Martial Artist')!;
  const stance = [...martial.foundation, ...martial.specialization, ...martial.mastery]
    .find((f) => f.name === 'Stance Fighter')!;
  const center = stance.actions.find((a) => a.name === 'Center Yourself')!;
  expect(center).toMatchObject({
    kind: 'effect',
    form: 'action',
    uses: { max: '1', per: 'shortRest' },
  });
  expect(center.resources).toEqual([
    { res: 'token', mode: 'restore', formula: 'min((@instinct)d6kh1, 6)', full: true },
  ]);
  for (const effect of stance.effects) {
    expect(effect.costs).toEqual([{ res: 'token', amount: '1', from: stance.id }]);
  }
  for (const name of ['Keen Defenses', 'Focus Cannon']) {
    const feature = [...martial.foundation, ...martial.specialization, ...martial.mastery]
      .find((f) => f.name === name)!;
    expect(feature.actions[0]!.costs).toEqual([{ res: 'token', amount: '1', from: stance.id }]);
  }

  const fangLord = pack.adversaries.find((a) => a.name === 'Guahalan Fang Lord')!;
  const packAlpha = fangLord.features.find((f) => f.name === 'Pack Alpha')!;
  expect(packAlpha.actions[0]!.costs).toEqual([{ res: 'token', amount: '1' }]);
  expect(packAlpha.resource).toEqual({ kind: 'tokens', max: null, per: 'never', refill: 'empty' });

  const nightTerror = pack.cards.find((c) => c.name === 'Night Terror')!;
  expect(nightTerror.feature.resource).toMatchObject({ kind: 'tokens', per: 'longRest', refill: 'empty' });

  const ids = new Set<string>();
  const costs: Array<Record<string, unknown>> = [];
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    if (!value || typeof value !== 'object') return;
    const obj = value as Record<string, unknown>;
    if (typeof obj.id === 'string' && typeof obj.name === 'string') ids.add(obj.id);
    if (Array.isArray(obj.costs)) {
      for (const cost of obj.costs) {
        if (cost && typeof cost === 'object') costs.push(cost as Record<string, unknown>);
      }
    }
    for (const child of Object.values(obj)) walk(child);
  };
  walk(pack);
  expect(costs.length).toBeGreaterThan(0);
  expect(costs.filter((c) => c.res === 'other')).toEqual([]);
  for (const cost of costs) {
    if (cost.from !== undefined) expect(ids.has(String(cost.from))).toBe(true);
  }
});

test('Comaraderie es pasivo y ajusta las Tiradas en Equipo en la hoja', () => {
  const sub = pack.subclasses.find((s) => s.name === 'Call Of The Brave')!;
  const feature = [...sub.foundation, ...sub.specialization, ...sub.mastery]
    .find((f) => f.id === 'dArl2cxKIEGTicXU')!;
  expect(feature.form).toBe('passive');
  expect(feature.actions).toEqual([]);
  expect(feature.effects).toHaveLength(1);
  const effect = feature.effects[0]!;
  expect(effect.id).toBe('dArl2cxKIEGTicXU:tag');
  expect(effect.always).toBe(true);
  expect(effect.changes).toContainEqual({ key: 'tag.uses', op: 'add', value: '1' });
  expect(effect.changes).toContainEqual({ key: 'tag.allyCost', op: 'subtract', value: '1' });

  const ix = indexContent(pack);
  const cls = pack.classes.find((c) => c.id === sub.classId)!;
  const ch = makeCharacter({
    classId: cls.id,
    subclassId: sub.id,
    subclassLevel: 3,
    ancestryId: pack.ancestries[0]!.id,
    communityId: pack.communities[0]!.id,
  });
  expect(sheetOf(ch, ix).tag).toEqual({ max: 2, allyCost: 2 });
});

