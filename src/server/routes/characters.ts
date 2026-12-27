import { Hono } from 'hono';
import { z } from 'zod';
import { applyLevel, createCharacter } from '../../engine/build.ts';
import { equip, swapCard, toggle } from '../../engine/actions.ts';
import { sheetOf, tierOf } from '../../engine/sheet.ts';
import type { Character, CharacterView, LevelRecord } from '../../shared/types.ts';
import {
  characterDraftSchema,
  characterPatchSchema,
  levelRecordSchema,
} from '../../shared/api.ts';
import type { CharacterPatchInput } from '../../shared/api.ts';

import type { AppEnv } from '../auth.ts';
import type { AppContext } from '../context.ts';
import { HttpError, readJson } from '../http.ts';
import { touchSession } from '../session.ts';
import { RUTA_BASE } from '../../shared/ruta.ts';

const createCharacterSchema = z.preprocess(
  (input) => {
    if (input && typeof input === 'object' && !Array.isArray(input)) {
      const record = input as Record<string, unknown>;
      if (record.portrait === undefined) return { ...record, portrait: null };
    }
    return input;
  },
  characterDraftSchema,
);

const PORTRAIT_PREFIX = `${RUTA_BASE}/api/portraits/`;

function validatePortrait(
  context: AppContext,
  userId: string,
  portrait: string | null | undefined,
): void {
  if (!portrait || !portrait.startsWith(PORTRAIT_PREFIX)) return;
  const id = portrait.slice(PORTRAIT_PREFIX.length);
  const stored = id ? context.db.getPortrait(id) : null;
  if (!stored || stored.userId !== userId) {
    throw new HttpError(400, 'Esa imagen no existe.');
  }
}

function characterView(context: AppContext, character: Character): CharacterView & { id: string } {
  const base: CharacterView = {
    character,
    sheet: sheetOf(character, context.content.ix),
  };
  return { ...base, id: character.id };
}

function ownCharacter(context: AppContext, id: string, userId: string): Character {
  const character = context.db.getCharacter(id);
  if (!character || character.userId !== userId) {
    throw new HttpError(404, 'El personaje no existe.');
  }
  return character;
}

function bad(message: string): never {
  throw new HttpError(400, message);
}

function validatePatch(context: AppContext, character: Character, patch: CharacterPatchInput): void {
  const ix = context.content.ix;
  const tier = tierOf(character.level);

  const nextEquip = {
    primary: patch.equip?.primary !== undefined ? patch.equip.primary : character.equip.primary,
    secondary:
      patch.equip?.secondary !== undefined ? patch.equip.secondary : character.equip.secondary,
    armor: patch.equip?.armor !== undefined ? patch.equip.armor : character.equip.armor,
    stowed:
      patch.equip?.stowed !== undefined ? [...patch.equip.stowed] : [...character.equip.stowed],
  };

  if (patch.equip) {
    const ownedWeapons = new Set<string>();
    const ownedArmors = new Set<string>();
    const own = (value: string | null | undefined): void => {
      if (!value) return;
      if (ix.weapon(value)) ownedWeapons.add(value);
      if (ix.armor(value)) ownedArmors.add(value);
    };
    own(character.equip.primary);
    own(character.equip.secondary);
    own(character.equip.armor);
    for (const value of character.equip.stowed) own(value);
    for (const item of character.items) own(item.defId);

    const primaryDef = nextEquip.primary ? ix.weapon(nextEquip.primary) : undefined;
    if (nextEquip.primary) {
      if (!primaryDef) bad('El arma principal no existe en el contenido.');
      if (!ownedWeapons.has(nextEquip.primary)) bad('No tienes esa arma para equiparla.');
      if (primaryDef.secondary) bad('El arma principal no puede ser un arma secundaria.');
      if (primaryDef.tier > tier) bad(`${primaryDef.name} es de un rango mayor al tuyo.`);
    }

    const secondaryDef = nextEquip.secondary ? ix.weapon(nextEquip.secondary) : undefined;
    if (nextEquip.secondary) {
      if (!secondaryDef) bad('El arma secundaria no existe en el contenido.');
      if (!ownedWeapons.has(nextEquip.secondary)) bad('No tienes esa arma para equiparla.');
      if (secondaryDef.tier > tier) bad(`${secondaryDef.name} es de un rango mayor al tuyo.`);
    }

    if (
      nextEquip.primary &&
      nextEquip.secondary &&
      nextEquip.primary === nextEquip.secondary
    ) {
      bad('No puedes empuñar la misma arma en las dos manos.');
    }
    if ((primaryDef?.hands ?? 0) + (secondaryDef?.hands ?? 0) > 2) {
      bad('Entre las dos armas no puedes llevar más de dos manos.');
    }

    const armorDef = nextEquip.armor ? ix.armor(nextEquip.armor) : undefined;
    if (nextEquip.armor) {
      if (!armorDef) bad('La armadura no existe en el contenido.');
      if (!ownedArmors.has(nextEquip.armor)) bad('No tienes esa armadura para equiparla.');
      if (armorDef.tier > tier) bad(`${armorDef.name} es de un rango mayor al tuyo.`);
    }

    const seen = new Set<string>();
    let stowedWeapons = 0;
    for (const value of nextEquip.stowed) {
      if (seen.has(value)) bad('No puedes guardar dos veces el mismo objeto.');
      seen.add(value);
      const weapon = ix.weapon(value);
      const armor = ix.armor(value);
      if (!weapon && !armor) bad('Ese objeto no existe en el contenido.');
      if (weapon) {
        if (!ownedWeapons.has(value)) bad('No tienes ese arma.');
        if (weapon.tier > tier) bad(`${weapon.name} es de un rango mayor al tuyo.`);
        stowedWeapons += 1;
      } else if (armor) {
        if (!ownedArmors.has(value)) bad('No tienes esa armadura.');
        if (armor.tier > tier) bad(`${armor.name} es de un rango mayor al tuyo.`);
      }
    }
    if (stowedWeapons > 2) bad('Solo puedes guardar dos armas.');
  }

  let nextCards = character.cards;
  if (patch.cards) {
    const currentIds = new Set(character.cards.map((card) => card.id));
    const seen = new Set<string>();
    for (const card of patch.cards) {
      if (!currentIds.has(card.id)) {
        bad('Solo puedes cambiar qué cartas llevas en la mano, no cuáles tienes.');
      }
      if (seen.has(card.id)) bad('Hay una carta repetida.');
      seen.add(card.id);
      if (!ix.card(card.id)) bad('La carta no existe en el contenido.');
    }
    if (seen.size !== currentIds.size || patch.cards.length !== character.cards.length) {
      bad('Las cartas deben ser las mismas; solo cambia su estado en mano.');
    }
    if (patch.cards.filter((card) => card.loadout).length > 5) {
      bad('No puedes llevar más de cinco cartas en la mano.');
    }
    const loadouts = new Map(patch.cards.map((card) => [card.id, card.loadout]));
    nextCards = character.cards.map((card) => ({
      id: card.id,
      loadout: loadouts.get(card.id) ?? card.loadout,
    }));
  }

  const nextItems = patch.items ? patch.items.map((item) => ({ ...item })) : character.items;
  const candidate: Character = {
    ...character,
    equip: nextEquip,
    cards: nextCards,
    items: nextItems,
  };
  const sheet = sheetOf(candidate, ix);

  if (patch.toggles) {
    const offered = new Set<string>();
    for (const entry of sheet.features) {
      for (const effect of entry.feature.effects ?? []) {
        if (effect.toggle) offered.add(effect.id);
      }
    }
    for (const effectId of patch.toggles) {
      if (!offered.has(effectId)) bad('Ese efecto no está disponible en tu hoja.');
    }
  }

  if (patch.tokens) {
    const offered = new Map<string, number | null>();
    for (const entry of sheet.features) {
      if (!entry.tokens) continue;
      offered.set(entry.feature.id, entry.tokens.max);
      offered.set(entry.sourceId, entry.tokens.max);
    }
    for (const [key, value] of Object.entries(patch.tokens)) {
      if (!offered.has(key)) bad('Ese rasgo no tiene fichas en tu hoja.');
      const max = offered.get(key);
      if (max !== null && max !== undefined && value > max) {
        bad(`Ese rasgo no puede tener más de ${max} fichas.`);
      }
    }
  }
}

function applyPatch(character: Character, patch: CharacterPatchInput): void {
  if (patch.name !== undefined) character.name = patch.name;
  if (patch.pronouns !== undefined) character.pronouns = patch.pronouns;
  if (patch.look !== undefined) character.look = patch.look;
  if (patch.portrait !== undefined) character.portrait = patch.portrait;
  if (patch.notes !== undefined) character.story.notes = patch.notes;
  if (patch.equip) {
    if (patch.equip.primary !== undefined) character.equip.primary = patch.equip.primary;
    if (patch.equip.secondary !== undefined) character.equip.secondary = patch.equip.secondary;
    if (patch.equip.armor !== undefined) character.equip.armor = patch.equip.armor;
    if (patch.equip.stowed !== undefined) character.equip.stowed = [...patch.equip.stowed];
  }
  if (patch.cards !== undefined) {
    const loadouts = new Map(patch.cards.map((card) => [card.id, card.loadout]));
    character.cards = character.cards.map((card) => ({
      id: card.id,
      loadout: loadouts.get(card.id) ?? card.loadout,
    }));
  }
  if (patch.items !== undefined) {
    character.items = patch.items.map((item) => ({ ...item }));
  }
  if (patch.toggles !== undefined) character.toggles = [...patch.toggles];
  if (patch.tokens !== undefined) character.tokens = { ...patch.tokens };
}

export function createCharacterRoutes(context: AppContext): Hono<AppEnv> {
  const router = new Hono<AppEnv>();

  router.get('/characters', (c) => {
    const user = c.get('user')!;
    const list = context.db
      .listCharactersByUser(user.id)
      .map((character) => characterView(context, character));
    return c.json(list);
  });

  router.post('/characters', async (c) => {
    const user = c.get('user')!;
    const body = await readJson(c, createCharacterSchema);
    validatePortrait(context, user.id, body.portrait);
    const now = context.now();
    const character = createCharacter(
      body,
      {
        id: context.newId(),
        userId: user.id,
        now,
        newId: context.newId,
      },
      context.content.ix,
    );
    context.db.insertCharacter(character);
    return c.json(characterView(context, character));
  });

  router.patch('/characters/:id', async (c) => {
    const user = c.get('user')!;
    const character = ownCharacter(context, c.req.param('id'), user.id);
    const patch = await readJson(c, characterPatchSchema);
    validatePortrait(context, user.id, patch.portrait);
    const campaign = character.campaignId ? context.db.getCampaign(character.campaignId) : null;
    const playing = campaign?.status === 'playing';
    if (playing && patch.tokens !== undefined) {
      throw new HttpError(409, 'Eso se cambia desde la mesa.');
    }
    if (
      character.campaignId &&
      (patch.equip !== undefined || patch.cards !== undefined || patch.toggles !== undefined)
    ) {
      const campaignId = character.campaignId;
      const g = context.table.loadTable(campaignId);
      if (
        campaign?.status === 'preparing' ||
        context.turns.isBusy(campaignId) ||
        g?.c.turn.status === 'thinking' ||
        g?.c.turn.status === 'writing'
      ) {
        throw new HttpError(409, 'El DJ está narrando; espera un momento.');
      }
    }
    if (
      playing &&
      character.campaignId &&
      (patch.equip !== undefined || patch.cards !== undefined || patch.toggles !== undefined)
    ) {
      const campaignId = character.campaignId;
      validatePatch(context, character, patch);
      context.db.tx(() => {
        context.table.snapshot(campaignId, 'input');
        context.table.updateTable(campaignId, (g) => {
          touchSession(g);
          const pc = g.pcs.get(character.id);
          if (!pc) throw new HttpError(404, 'El personaje no existe.');
          if (patch.name !== undefined) pc.name = patch.name;
          if (patch.pronouns !== undefined) pc.pronouns = patch.pronouns;
          if (patch.look !== undefined) pc.look = patch.look;
          if (patch.portrait !== undefined) pc.portrait = patch.portrait;
          if (patch.notes !== undefined) pc.story.notes = patch.notes;
          if (patch.items !== undefined) pc.items = patch.items.map((item) => ({ ...item }));
          if (patch.equip) {
            const options: {
              primary?: string | null;
              secondary?: string | null;
              armor?: string | null;
            } = {};
            if (patch.equip.primary !== undefined) options.primary = patch.equip.primary;
            if (patch.equip.secondary !== undefined) options.secondary = patch.equip.secondary;
            if (patch.equip.armor !== undefined) options.armor = patch.equip.armor;
            if (Object.keys(options).length > 0) equip(g, pc.id, options);
          }
          if (patch.cards) {
            const desired = new Map(patch.cards.map((card) => [card.id, card.loadout]));
            const toIn = pc.cards
              .filter((card) => !card.loadout && desired.get(card.id) === true)
              .map((card) => card.id);
            const toOut = pc.cards
              .filter((card) => card.loadout && desired.get(card.id) === false)
              .map((card) => card.id);
            const pairs = Math.min(toIn.length, toOut.length);
            for (let index = 0; index < pairs; index += 1) {
              swapCard(g, pc.id, toIn[index]!, toOut[index]!);
            }
            for (let index = pairs; index < toIn.length; index += 1) {
              swapCard(g, pc.id, toIn[index]!, null);
            }
            for (let index = pairs; index < toOut.length; index += 1) {
              const entry = pc.cards.find((card) => card.id === toOut[index]);
              if (entry) entry.loadout = false;
            }
          }
          if (patch.toggles) {
            const wanted = new Set(patch.toggles);
            for (const effectId of [...pc.toggles]) {
              if (!wanted.has(effectId)) toggle(g, pc.id, effectId);
            }
            for (const effectId of patch.toggles) {
              if (!pc.toggles.includes(effectId)) toggle(g, pc.id, effectId);
            }
          }
        });
      });
      const updated = context.db.getCharacter(character.id)!;
      return c.json(characterView(context, updated));
    }
    validatePatch(context, character, patch);
    applyPatch(character, patch);

    character.updatedAt = context.now();
    context.db.saveCharacter(character);
    if (character.campaignId) context.table.publishView(character.campaignId);
    return c.json(characterView(context, character));
  });

  router.delete('/characters/:id', (c) => {
    const user = c.get('user')!;
    const character = ownCharacter(context, c.req.param('id'), user.id);
    if (character.campaignId) {
      const campaign = context.db.getCampaign(character.campaignId);
      if (campaign) {
        throw new HttpError(
          409,
          `${character.name} está jugando en «${campaign.title}». Déjala primero.`,
        );
      }
    }
    context.db.deleteCharacter(character.id);
    return c.json({ ok: true });
  });

  router.post('/characters/:id/level', async (c) => {
    const user = c.get('user')!;
    const character = ownCharacter(context, c.req.param('id'), user.id);
    const record = await readJson(c, levelRecordSchema);
    const updated = applyLevel(
      character,
      record as LevelRecord,
      context.content.ix,
      context.newId,
    );
    updated.updatedAt = context.now();
    context.db.saveCharacter(updated);
    if (updated.campaignId) context.table.publishView(updated.campaignId);
    return c.json(characterView(context, updated));
  });

  return router;
}
