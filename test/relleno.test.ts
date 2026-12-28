import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, test } from 'vitest';
import type { Campaign, JournalEntry, Message } from '../src/shared/types.ts';
import { findPlace } from '../src/engine/region.ts';
import { openDatabase } from '../src/server/db.ts';
import { rellenaCapitulos, rellenaLugares } from '../src/server/relleno.ts';
import { makePartidaGame } from './motor-partida-fixture.ts';

function campana(place = '', text = ''): Campaign {
  const c = makePartidaGame([]).c;
  c.scene.place = place;
  c.scene.text = text;
  c.scene.startedAt = '2024-03-01T00:00:00.000Z';
  return c;
}

function nota(id: string, kind: JournalEntry['kind'], title: string): JournalEntry {
  return {
    id,
    kind,
    title,
    text: 'Texto previo.',
    state: '',
    knownBy: '',
    secret: false,
    portrait: null,
    updatedAt: '2024-01-01T00:00:00.000Z',
    createdAt: '2024-01-01T00:00:00.000Z',
    seen: [1],
  };
}

function mensajeEscena(id: string, seq: number, place: string, at: string): Message {
  return {
    id,
    seq,
    kind: 'scene',
    userId: null,
    characterId: null,
    text: `Escena ${place}`,
    data: { type: 'scene', title: 'Escena', place, image: null },
    at,
  };
}

describe('rellenaLugares', () => {
  test('tres escenas con un lugar repetido dan dos lugares visitados y unidos', () => {
    const c = campana('Bosque', 'La escena actual.');
    let siguiente = 0;
    const cambio = rellenaLugares(
      c,
      [
        { place: 'Hollowmere', at: 't1' },
        { place: '  ', at: 't2' },
        { place: 'Hollowmere', at: 't3' },
        { place: 'Bosque', at: 't4' },
      ],
      () => `n${++siguiente}`,
    );
    expect(cambio).toBe(true);
    const lugares = c.journal.filter((entrada) => entrada.kind === 'place');
    expect(lugares.map((entrada) => entrada.title)).toEqual(['Hollowmere', 'Bosque']);
    const hollow = findPlace(c, 'Hollowmere')!;
    const bosque = findPlace(c, 'Bosque')!;
    expect(hollow.id).toBe('n1');
    expect(hollow.createdAt).toBe('t1');
    expect(hollow.updatedAt).toBe('t1');
    expect(hollow.seen).toEqual([1]);
    expect(hollow.text).toBe('');
    expect(bosque.text).toBe('La escena actual.');
    expect(bosque.createdAt).toBe('t4');
    const region = c.region!;
    expect(region.places.map((lugar) => lugar.id)).toEqual([hollow.id, bosque.id]);
    expect(region.places.every((lugar) => lugar.visited)).toBe(true);
    expect(region.places.find((lugar) => lugar.id === hollow.id)!.links).toContain(bosque.id);
    expect(region.places.find((lugar) => lugar.id === bosque.id)!.links).toContain(hollow.id);
    expect(region.hereId).toBe(bosque.id);
  });

  test('no duplica una nota previa y coloca las que no salieron en escenas', () => {
    const c = campana('');
    const previa = nota('previa', 'place', 'Hollowmere');
    const suelta = nota('suelta', 'place', 'Cueva');
    c.journal.push(previa, suelta);
    let siguiente = 0;
    const cambio = rellenaLugares(
      c,
      [{ place: 'hollowmere', at: 't1' }],
      () => `n${++siguiente}`,
    );
    expect(cambio).toBe(true);
    expect(
      c.journal.filter(
        (entrada) => entrada.kind === 'place' && entrada.title.toLowerCase() === 'hollowmere',
      ),
    ).toHaveLength(1);
    expect(findPlace(c, 'Hollowmere')).toBe(previa);
    expect(previa.text).toBe('Texto previo.');
    expect(previa.updatedAt).toBe('2024-01-01T00:00:00.000Z');
    expect(c.region!.places.map((lugar) => lugar.id).sort()).toEqual(['previa', 'suelta']);
    expect(c.region!.hereId).toBe('previa');
  });

  test('la segunda corrida no cambia nada', () => {
    const c = campana('Bosque', 'Actual');
    let siguiente = 0;
    const escenas = [
      { place: 'Hollowmere', at: 't1' },
      { place: 'Bosque', at: 't2' },
    ];
    expect(rellenaLugares(c, escenas, () => `n${++siguiente}`)).toBe(true);
    const antes = JSON.stringify(c);
    expect(
      rellenaLugares(c, escenas, () => {
        throw new Error('No debería pedir ids en la segunda corrida.');
      }),
    ).toBe(false);
    expect(JSON.stringify(c)).toBe(antes);
  });
});

describe('rellenaCapitulos', () => {
  test('anota el capítulo de la fecha, respeta lo anotado y deja los secretos sin capítulo', () => {
    const c = campana();
    c.chapter.number = 2;
    c.chapters = [
      { number: 1, title: 'Uno', summary: '', moments: [], closedAt: '2024-01-10T00:00:00.000Z' },
    ];
    const vieja = { ...nota('vieja', 'npc', 'Quen'), seen: undefined };
    const reciente = {
      ...nota('reciente', 'npc', 'Hassan'),
      seen: undefined,
      createdAt: undefined,
      updatedAt: '2024-01-20T00:00:00.000Z',
    };
    const secreta = { ...nota('secreta', 'npc', 'El Sembrador'), seen: undefined, secret: true };
    c.journal = [vieja, reciente, secreta, nota('anotada', 'fact', 'La campana')];
    expect(rellenaCapitulos(c)).toBe(true);
    expect(c.journal.map((entrada) => entrada.seen)).toEqual([[1], [2], undefined, [1]]);
    expect(rellenaCapitulos(c)).toBe(false);
  });
});

describe('migración de mapas', () => {
  test('la versión 2 completa partidas, respeta el lobby y aísla documentos rotos', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dh-relleno-'));
    const file = join(dir, 'mesa.db');
    try {
      const jugando = campana('Bosque', 'Escena actual.');
      jugando.id = 'c-play';
      jugando.code = 'PLAY01';
      jugando.status = 'playing';
      jugando.version = 3;
      jugando.updatedAt = '2024-01-15T00:00:00.000Z';
      jugando.journal.push(nota('h1', 'place', 'Hollowmere'), nota('q1', 'quest', 'Misión'));
      const lobby = campana('Bosque', 'No tocar.');
      lobby.id = 'c-lobby';
      lobby.code = 'LOBBY1';
      lobby.status = 'lobby';
      lobby.version = 2;
      lobby.updatedAt = '2024-01-10T00:00:00.000Z';
      const jugandoTexto = JSON.stringify(jugando);
      const lobbyTexto = JSON.stringify(lobby);
      const crudo = '{roto';

      const raw = new DatabaseSync(file);
      raw.exec(`
        CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        INSERT INTO meta(key, value) VALUES('schema_version', '2');
        CREATE TABLE campaigns (
          id TEXT PRIMARY KEY,
          code TEXT NOT NULL UNIQUE,
          owner_id TEXT NOT NULL,
          status TEXT NOT NULL,
          doc TEXT NOT NULL,
          version INTEGER NOT NULL DEFAULT 1,
          deleted_at TEXT,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE messages (
          id TEXT PRIMARY KEY,
          campaign_id TEXT NOT NULL,
          seq INTEGER NOT NULL,
          kind TEXT NOT NULL,
          doc TEXT NOT NULL,
          undone INTEGER NOT NULL DEFAULT 0,
          at TEXT NOT NULL
        );
      `);
      const insertar = raw.prepare(
        `INSERT INTO campaigns(id, code, owner_id, status, doc, version, deleted_at, updated_at)
         VALUES(?, ?, ?, ?, ?, ?, NULL, ?)`,
      );
      insertar.run(
        'c-play',
        'PLAY01',
        'owner',
        'playing',
        jugandoTexto,
        17,
        '2024-02-01T00:00:00.000Z',
      );
      insertar.run(
        'c-lobby',
        'LOBBY1',
        'owner',
        'lobby',
        lobbyTexto,
        5,
        '2024-02-02T00:00:00.000Z',
      );
      insertar.run('c-roto', 'ROTO01', 'owner', 'playing', crudo, 9, '2024-02-03T00:00:00.000Z');
      const insertarMensaje = raw.prepare(
        `INSERT INTO messages(id, campaign_id, seq, kind, doc, undone, at)
         VALUES(?, ?, ?, 'scene', ?, ?, ?)`,
      );
      for (const [id, seq, place, at, undone] of [
        ['m1', 1, 'Hollowmere', '2024-01-02T00:00:00.000Z', 0],
        ['m2', 2, 'Ignorado', '2024-01-03T00:00:00.000Z', 1],
        ['m3', 3, 'Bosque', '2024-01-04T00:00:00.000Z', 0],
      ] as const) {
        insertarMensaje.run(
          id,
          'c-play',
          seq,
          JSON.stringify(mensajeEscena(id, seq, place, at)),
          undone,
          at,
        );
      }
      insertarMensaje.run(
        'l1',
        'c-lobby',
        1,
        JSON.stringify(mensajeEscena('l1', 1, 'Hollowmere', '2024-01-05T00:00:00.000Z')),
        0,
        '2024-01-05T00:00:00.000Z',
      );
      raw.close();

      const db = openDatabase(file);
      try {
        expect(db.getMeta('schema_version')).toBe('3');
        const fila = db.getCampaignRow('c-play')!;
        expect(fila.version).toBe(17);
        expect(fila.updated_at).toBe('2024-02-01T00:00:00.000Z');
        const despues = JSON.parse(fila.doc) as Campaign;
        const { region, journal, ...resto } = despues;
        const { journal: diarioAntes, ...restoAntes } = jugando;
        expect(resto).toEqual(restoAntes);
        expect(journal.slice(0, diarioAntes.length)).toEqual(diarioAntes);
        expect(journal.slice(diarioAntes.length).map((entrada) => entrada.title)).toEqual([
          'Bosque',
        ]);
        const ids = region!.places.map((lugar) => lugar.id).sort();
        expect(ids).toEqual([journal[0]!.id, journal[2]!.id].sort());
        expect(region?.hereId).toBe(journal[2]!.id);
        expect(region?.places.every((lugar) => lugar.visited)).toBe(true);

        const filaLobby = db.raw
          .prepare('SELECT doc, version, updated_at FROM campaigns WHERE id = ?')
          .get('c-lobby') as { doc: string; version: number; updated_at: string };
        expect(filaLobby.doc).toBe(lobbyTexto);
        expect(filaLobby.version).toBe(5);
        expect(filaLobby.updated_at).toBe('2024-02-02T00:00:00.000Z');
        const filaRota = db.raw
          .prepare('SELECT doc, version, updated_at FROM campaigns WHERE id = ?')
          .get('c-roto') as { doc: string; version: number; updated_at: string };
        expect(filaRota.doc).toBe(crudo);
        expect(filaRota.version).toBe(9);
        expect(filaRota.updated_at).toBe('2024-02-03T00:00:00.000Z');
      } finally {
        db.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
