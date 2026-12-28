import type { Campaign, JournalEntry } from '../shared/types.ts';
import { chapterForDate } from '../engine/chapters.ts';
import { arrive, ensureRegion, findPlace, putPlace } from '../engine/region.ts';
import { textKey } from '@/lib/language/text-logic';

interface EscenaRelleno {
  place: string;
  at: string;
  actual?: boolean;
}

export function rellenaLugares(
  c: Campaign,
  escenas: { place: string; at: string }[],
  newId: () => string,
): boolean {
  if (c.region && c.region.places.length > 0) return false;
  const regionAntes = c.region ? JSON.stringify(c.region) : null;
  const notasAntes = c.journal.length;
  const lista: EscenaRelleno[] = escenas.map((escena) => ({ ...escena }));
  const claveActual = textKey(c.scene?.place ?? '');
  const ultima = lista.at(-1)?.place ?? '';
  const claveUltima = textKey(ultima);
  if (claveActual && claveActual !== claveUltima) {
    lista.push({
      place: c.scene.place,
      at: c.scene.startedAt || c.updatedAt,
      actual: true,
    });
  }
  if (claveActual && claveActual === claveUltima && lista.length > 0) {
    lista[lista.length - 1]!.actual = true;
  }
  const creadas = new Set<string>();
  for (const escena of lista) {
    if (!textKey(escena.place)) continue;
    let nota = findPlace(c, escena.place);
    if (!nota) {
      nota = {
        id: newId(),
        kind: 'place',
        title: escena.place,
        text: escena.actual ? c.scene.text : '',
        state: '',
        knownBy: '',
        secret: false,
        portrait: null,
        updatedAt: escena.at,
        createdAt: escena.at,
        seen: [c.chapter.number],
      } satisfies JournalEntry;
      c.journal.push(nota);
      creadas.add(nota.id);
    } else if (escena.actual && creadas.has(nota.id)) {
      nota.text = c.scene.text;
    }
    putPlace(c, nota.id, { linkFrom: c.region?.hereId });
    arrive(c, nota.id);
  }
  ensureRegion(c);
  const regionDespues = c.region ? JSON.stringify(c.region) : null;
  return c.journal.length !== notasAntes || regionDespues !== regionAntes;
}

/** Las notas de antes no decían en qué capítulo salió cada quien. Las secretas se quedan sin él: aún no han salido. */
export function rellenaCapitulos(c: Campaign): boolean {
  const faltan = c.journal.filter((nota) => !nota.secret && !nota.seen);
  for (const nota of faltan) nota.seen = [chapterForDate(c, nota.createdAt ?? nota.updatedAt)];
  return faltan.length > 0;
}
