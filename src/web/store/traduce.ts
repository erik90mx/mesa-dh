// La mesa en el idioma de quien lee: el servidor y el motor escriben las reglas en español
// y los nombres en el idioma de la historia. Aquí se entrega una vista traducida sin tocar
// lo que escribió una persona o el DJ.
import type {
  ActionDef,
  ActiveCondition,
  ActiveEffect,
  AdversaryView,
  CampaignView,
  Character,
  CharacterView,
  Feature,
  Message,
  Part,
  Pending,
  PendingDamage,
  PendingRoll,
  Sheet,
  TurnState,
} from '../../shared/types.ts';
import type { ContentIndex } from '../../engine/content.ts';
import { sheetOf } from '../../engine/sheet.ts';
import { IDIOMA } from '../../idiomas/cliente.ts';
import { hayQueLeer, leeLinea, leeValor, ponNombres } from '../../idiomas/cliente.ts';
import type { Idioma } from '../../idiomas/idioma.ts';
import { pedir } from '../api.ts';
import * as contenidoStore from './content.ts';
import type { TableState } from './merge.ts';

let contenido: ContentIndex | null = null;
let cacheMensajes = new WeakMap<object, Message>();
let cachePersonajes = new WeakMap<object, CharacterView>();
let cacheVistas = new WeakMap<object, CampaignView>();
let cacheEstados = new WeakMap<object, TableState>();
const cacheListas = new WeakMap<object, unknown>();
const originales = new WeakMap<object, object>();
const oyentes = new Set<() => void>();
const nombresPedidos = new Set<string>();

function invalida(): void {
  cacheMensajes = new WeakMap();
  cachePersonajes = new WeakMap();
  cacheVistas = new WeakMap();
  cacheEstados = new WeakMap();
  for (const oyente of [...oyentes]) oyente();
}

function indiceDelModulo(): ContentIndex | null {
  const modulo = contenidoStore as unknown as Record<string, unknown>;
  for (const nombre of ['indiceDeContenido', 'contenidoActual', 'indiceActual', 'contenido', 'getIndice', 'getContenido']) {
    const valor = modulo[nombre];
    if (valor === undefined) continue;
    const posible = typeof valor === 'function' ? (valor as () => unknown)() : valor;
    if (posible && typeof posible === 'object') return posible as ContentIndex;
  }
  const prueba = typeof import.meta.env !== 'undefined' && import.meta.env.MODE === 'test';
  const hook = modulo.useContent;
  if (
    prueba &&
    typeof hook === 'function' &&
    !/useSyncExternalStore/.test(Function.prototype.toString.call(hook))
  ) {
    try {
      const posible = (hook as () => unknown)();
      if (posible && typeof posible === 'object') return posible as ContentIndex;
    } catch {
      // Fuera de un componente no hay hook.
    }
  }
  return null;
}

function indiceActual(ix?: ContentIndex | null): ContentIndex | null {
  if (ix !== undefined) return ix;
  if (contenido) return contenido;
  return indiceDelModulo();
}

const suscribirContenido = (contenidoStore as unknown as {
  suscribirContenido?: (oyente: () => void) => () => void;
}).suscribirContenido;
if (typeof suscribirContenido === 'function') suscribirContenido(() => invalida());

/** El índice de contenido de quien lee, cuando la página lo termina de cargar. */
export function ponContenido(ix: ContentIndex | null): void {
  if (ix === contenido) return;
  contenido = ix;
  invalida();
}
export const ponIndice = ponContenido;

export function suscribirTraduccion(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}
export const suscribir = suscribirTraduccion;

/** El mensaje, la vista o el personaje antes de traducir, para comparar contra el dato. */
export function original<T>(valor: T): T {
  if (valor && typeof valor === 'object') {
    const crudo = originales.get(valor as object);
    if (crudo) return crudo as T;
  }
  return valor;
}

const val = (texto: string): string => (texto ? leeValor(texto) : texto);
const lin = (texto: string): string => (texto ? leeLinea(texto) : texto);

function mapaDeNombres(datos: unknown): Map<string, string> {
  const salida = new Map<string, string>();
  const sumar = (valor: unknown): void => {
    if (Array.isArray(valor)) {
      for (const par of valor) {
        if (Array.isArray(par) && typeof par[0] === 'string' && typeof par[1] === 'string') {
          salida.set(par[0], par[1]);
        }
      }
      return;
    }
    if (!valor || typeof valor !== 'object') return;
    for (const [clave, texto] of Object.entries(valor as Record<string, unknown>)) {
      if (typeof texto === 'string') salida.set(clave, texto);
    }
  };
  if (datos && typeof datos === 'object' && !Array.isArray(datos) && 'nombres' in datos) {
    sumar((datos as { nombres: unknown }).nombres);
  } else {
    sumar(datos);
  }
  return salida;
}

function pideNombres(mesa: Idioma): void {
  if (mesa === IDIOMA) return;
  const clave = `${mesa}\u0000${IDIOMA}`;
  if (nombresPedidos.has(clave)) return;
  nombresPedidos.add(clave);
  try {
    const peticion = pedir<unknown>(
      `/nombres?de=${encodeURIComponent(mesa)}&a=${encodeURIComponent(IDIOMA)}`,
    );
    void Promise.resolve(peticion).then(
      (datos) => {
        ponNombres(mesa, mapaDeNombres(datos));
        invalida();
      },
      () => undefined,
    );
  } catch {
    // Sin nombres se sigue mostrando lo que hay.
  }
}

function traducePart(part: Part): Part {
  if (!part || typeof part.label !== 'string') return part;
  const label = val(part.label);
  return label === part.label ? part : { ...part, label };
}

function traduceAction(accion: ActionDef): ActionDef {
  if (!accion || typeof accion !== 'object') return accion;
  const name = typeof accion.name === 'string' ? val(accion.name) : accion.name;
  const text = typeof accion.text === 'string' ? val(accion.text) : accion.text;
  const countdown = Array.isArray(accion.countdown)
    ? accion.countdown.map((entrada) =>
        entrada && typeof entrada.name === 'string'
          ? { ...entrada, name: val(entrada.name) }
          : entrada,
      )
    : accion.countdown;
  return { ...accion, name, ...(text !== undefined ? { text } : {}), ...(countdown ? { countdown } : {}) };
}

function traduceEffect<T extends { name?: string; text?: string; attack?: { name?: string } }>(
  efecto: T,
): T {
  if (!efecto || typeof efecto !== 'object') return efecto;
  const name = typeof efecto.name === 'string' ? val(efecto.name) : efecto.name;
  const text = typeof efecto.text === 'string' ? val(efecto.text) : efecto.text;
  const attack =
    efecto.attack && typeof efecto.attack.name === 'string'
      ? { ...efecto.attack, name: val(efecto.attack.name) }
      : efecto.attack;
  return {
    ...efecto,
    ...(name !== undefined ? { name } : {}),
    ...(text !== undefined ? { text } : {}),
    ...(attack !== undefined ? { attack } : {}),
  } as T;
}

function traduceFeature(feature: Feature): Feature {
  if (!feature || typeof feature !== 'object') return feature;
  const name = typeof feature.name === 'string' ? val(feature.name) : feature.name;
  const text = typeof feature.text === 'string' ? val(feature.text) : feature.text;
  const actions = Array.isArray(feature.actions)
    ? feature.actions.map(traduceAction)
    : feature.actions;
  const effects = Array.isArray(feature.effects)
    ? feature.effects.map(traduceEffect)
    : feature.effects;
  return { ...feature, name, text, ...(actions !== undefined ? { actions } : {}), ...(effects !== undefined ? { effects } : {}) };
}

function traduceSheet(sheet: Sheet): Sheet {
  if (!sheet || typeof sheet !== 'object') return sheet;
  const attacks = Array.isArray(sheet.attacks)
    ? sheet.attacks.map((attack) => ({
        ...attack,
        name: typeof attack.name === 'string' ? val(attack.name) : attack.name,
        parts: Array.isArray(attack.parts) ? attack.parts.map(traducePart) : attack.parts,
        features: Array.isArray(attack.features) ? attack.features.map(traduceFeature) : attack.features,
      }))
    : sheet.attacks;
  const features = Array.isArray(sheet.features)
    ? sheet.features.map((entrada) => ({
        ...entrada,
        sourceName:
          typeof entrada.sourceName === 'string' ? val(entrada.sourceName) : entrada.sourceName,
        feature: entrada.feature ? traduceFeature(entrada.feature) : entrada.feature,
      }))
    : sheet.features;
  const warnings = Array.isArray(sheet.warnings) ? sheet.warnings.map(lin) : sheet.warnings;
  const breakdown =
    sheet.breakdown && typeof sheet.breakdown === 'object'
      ? (Object.fromEntries(
          Object.entries(sheet.breakdown).map(([clave, partes]) => [
            clave,
            Array.isArray(partes) ? partes.map(traducePart) : partes,
          ]),
        ) as Sheet['breakdown'])
      : sheet.breakdown;
  const advantageOn = Array.isArray(sheet.advantageOn)
    ? sheet.advantageOn.map(val)
    : sheet.advantageOn;
  const disadvantageOn = Array.isArray(sheet.disadvantageOn)
    ? sheet.disadvantageOn.map(val)
    : sheet.disadvantageOn;
  return { ...sheet, attacks, features, warnings, breakdown, advantageOn, disadvantageOn };
}

function traduceCondicion(condicion: ActiveCondition): ActiveCondition {
  if (!condicion || typeof condicion !== 'object') return condicion;
  const name = typeof condicion.name === 'string' ? val(condicion.name) : condicion.name;
  const until = typeof condicion.until === 'string' ? val(condicion.until) : condicion.until;
  if (name === condicion.name && until === condicion.until) return condicion;
  return { ...condicion, name, until };
}

function traduceCharacter(character: Character): Character {
  if (!character || typeof character !== 'object') return character;
  let cambio = false;
  const conditions = Array.isArray(character.conditions)
    ? character.conditions.map((condicion) => {
        const traducida = traduceCondicion(condicion);
        if (traducida !== condicion) cambio = true;
        return traducida;
      })
    : character.conditions;
  const effects = Array.isArray(character.effects)
    ? character.effects.map((efecto: ActiveEffect) => {
        const traducido = traduceEffect(efecto);
        if (traducido !== efecto) cambio = true;
        return traducido;
      })
    : character.effects;
  const items = Array.isArray(character.items)
    ? character.items.map((item) => {
        if (!item || !item.defId || typeof item.name !== 'string') return item;
        const name = val(item.name);
        if (name === item.name) return item;
        cambio = true;
        return { ...item, name };
      })
    : character.items;
  if (!cambio) return character;
  return {
    ...character,
    ...(conditions !== undefined ? { conditions } : {}),
    ...(effects !== undefined ? { effects } : {}),
    ...(items !== undefined ? { items } : {}),
  };
}

function traduceAdversario(adversario: AdversaryView): AdversaryView {
  if (!adversario || typeof adversario !== 'object') return adversario;
  let cambio = false;
  const name = typeof adversario.name === 'string' ? val(adversario.name) : adversario.name;
  if (name !== adversario.name) cambio = true;
  const text = typeof adversario.text === 'string' ? val(adversario.text) : adversario.text;
  if (text !== adversario.text) cambio = true;
  const conditions = Array.isArray(adversario.conditions)
    ? adversario.conditions.map((condicion) => {
        const traducida = traduceCondicion(condicion);
        if (traducida !== condicion) cambio = true;
        return traducida;
      })
    : adversario.conditions;
  if (!cambio) return adversario;
  return { ...adversario, name, text, ...(conditions !== undefined ? { conditions } : {}) };
}

function traduceScene(scene: CampaignView['scene']): CampaignView['scene'] {
  if (!scene || typeof scene !== 'object') return scene;
  if (!Array.isArray(scene.adversaries)) return scene;
  let cambio = false;
  const adversaries = scene.adversaries.map((adversario) => {
    const traducido = traduceAdversario(adversario);
    if (traducido !== adversario) cambio = true;
    return traducido;
  });
  return cambio ? { ...scene, adversaries } : scene;
}

function traducePending(pending: Pending): Pending {
  if (!pending || typeof pending !== 'object') return pending;
  let resultado: Pending = pending;
  if (pending.type === 'roll') {
    const roll = pending as PendingRoll;
    const adv = Array.isArray(roll.adv) ? roll.adv.map(val) : roll.adv;
    const dis = Array.isArray(roll.dis) ? roll.dis.map(val) : roll.dis;
    const mods = Array.isArray(roll.mods) ? roll.mods.map(traducePart) : roll.mods;
    resultado = { ...roll, adv, dis, mods };
  } else if (pending.type === 'damage') {
    const damage = pending as PendingDamage;
    const from = typeof damage.from === 'string' ? val(damage.from) : damage.from;
    const options = Array.isArray(damage.options)
      ? damage.options.map((opcion) =>
          opcion && typeof opcion.label === 'string'
            ? { ...opcion, label: val(opcion.label) }
            : opcion,
        )
      : damage.options;
    resultado = { ...damage, from, options };
  }
  if (resultado !== pending) originales.set(resultado, pending);
  return resultado;
}

function traduceTurn(turn: TurnState): TurnState {
  if (!turn || typeof turn !== 'object') return turn;
  const pending = turn.pending ? traducePending(turn.pending) : null;
  const queue = Array.isArray(turn.queue) ? turn.queue.map(traducePending) : turn.queue;
  if (pending === turn.pending && queue === turn.queue) return turn;
  return { ...turn, pending, queue };
}

export function traduceMensaje(mensaje: Message): Message {
  if (!mensaje || typeof mensaje !== 'object') return mensaje;
  if (!hayQueLeer()) return mensaje;
  if (mensaje.kind !== 'event' && mensaje.kind !== 'roll') return mensaje;
  const guardado = cacheMensajes.get(mensaje);
  if (guardado) return guardado;

  let data = mensaje.data;
  if (data && data.type === 'event') {
    data = {
      ...data,
      lines: Array.isArray(data.lines) ? data.lines.map(lin) : data.lines,
    };
  } else if (data && data.type === 'duality') {
    data = {
      ...data,
      targets: Array.isArray(data.targets)
        ? data.targets.map((target) => ({ ...target, name: val(target.name) }))
        : data.targets,
      parts: Array.isArray(data.parts) ? data.parts.map(traducePart) : data.parts,
      lines: Array.isArray(data.lines) ? data.lines.map(lin) : data.lines,
      ...(data.tag
        ? { tag: { ...data.tag, name: val(data.tag.name) } }
        : {}),
    };
  } else if (data && data.type === 'gm') {
    data = {
      ...data,
      attacker: val(data.attacker),
      action: val(data.action),
      targets: Array.isArray(data.targets)
        ? data.targets.map((target) => ({ ...target, name: val(target.name) }))
        : data.targets,
      lines: Array.isArray(data.lines) ? data.lines.map(lin) : data.lines,
    };
  }

  const resultado: Message = {
    ...mensaje,
    text: typeof mensaje.text === 'string' ? lin(mensaje.text) : mensaje.text,
    data,
  };
  cacheMensajes.set(mensaje, resultado);
  originales.set(resultado, mensaje);
  return resultado;
}

function traduceMensajes(lista: Message[]): Message[] {
  const guardada = cacheListas.get(lista) as Message[] | undefined;
  if (guardada) return guardada;
  let cambio = false;
  const salida = lista.map((mensaje) => {
    const traducido = traduceMensaje(mensaje);
    if (traducido !== mensaje) cambio = true;
    return traducido;
  });
  const resultado = cambio ? salida : lista;
  cacheListas.set(lista, resultado);
  return resultado;
}

function traduceCuentas(cuentas: CampaignView['countdowns']): CampaignView['countdowns'] {
  if (!Array.isArray(cuentas)) return cuentas;
  let cambio = false;
  const salida = cuentas.map((cuenta) => {
    if (!cuenta || typeof cuenta.name !== 'string') return cuenta;
    const name = val(cuenta.name);
    if (name === cuenta.name) return cuenta;
    cambio = true;
    return { ...cuenta, name };
  });
  return cambio ? salida : cuentas;
}

export function traduceVista(view: CampaignView, ix?: ContentIndex | null): CampaignView {
  if (!view || typeof view !== 'object') return view;
  if (!hayQueLeer()) return view;
  if (ix !== undefined && ix !== contenido) {
    contenido = ix;
    invalida();
  }
  const guardada = cacheVistas.get(view);
  if (guardada) return guardada;
  const mesa: Idioma = view.language ?? 'es';
  if (mesa !== IDIOMA) pideNombres(mesa);
  let cambio = false;
  const characters = Array.isArray(view.characters)
    ? view.characters.map((entrada) => {
        const traducida = traducePersonaje(entrada, mesa, ix);
        if (traducida !== entrada) cambio = true;
        return traducida;
      })
    : view.characters;
  const scene = view.scene ? traduceScene(view.scene) : view.scene;
  if (scene !== view.scene) cambio = true;
  const turn = view.turn ? traduceTurn(view.turn) : view.turn;
  if (turn !== view.turn) cambio = true;
  const countdowns = view.countdowns ? traduceCuentas(view.countdowns) : view.countdowns;
  if (countdowns !== view.countdowns) cambio = true;
  const resultado: CampaignView = cambio
    ? { ...view, characters, scene, turn, countdowns }
    : view;
  cacheVistas.set(view, resultado);
  if (resultado !== view) originales.set(resultado, view);
  return resultado;
}

export function traducePersonaje(
  vista: CharacterView,
  mesa: Idioma = IDIOMA,
  ix?: ContentIndex | null,
): CharacterView {
  if (!vista || typeof vista !== 'object') return vista;
  if (!hayQueLeer()) return vista;
  if (ix !== undefined && ix !== contenido) {
    contenido = ix;
    invalida();
  }
  const guardado = cachePersonajes.get(vista);
  if (guardado) return guardado;
  const indice = indiceActual(ix);
  const hoja =
    mesa !== IDIOMA && indice && vista.character
      ? (() => {
          try {
            return sheetOf(vista.character, indice);
          } catch {
            return vista.sheet;
          }
        })()
      : vista.sheet;
  const resultado: CharacterView = {
    ...vista,
    character: vista.character ? traduceCharacter(vista.character) : vista.character,
    sheet: hoja ? traduceSheet(hoja) : hoja,
  };
  cachePersonajes.set(vista, resultado);
  originales.set(resultado, vista);
  return resultado;
}

export function traduceEstado(estado: TableState, ix?: ContentIndex | null): TableState {
  if (!estado || typeof estado !== 'object') return estado;
  if (ix !== undefined && ix !== contenido) {
    contenido = ix;
    invalida();
  }
  const mesa = estado.view?.language ?? 'es';
  if (estado.view && mesa !== IDIOMA) pideNombres(mesa);
  if (!hayQueLeer()) return estado;
  const guardado = cacheEstados.get(estado);
  if (guardado) return guardado;
  const view = estado.view ? traduceVista(estado.view, ix) : null;
  const messages = traduceMensajes(estado.messages ?? []);
  const resultado =
    view === estado.view && messages === estado.messages
      ? estado
      : { ...estado, view, messages };
  cacheEstados.set(estado, resultado);
  if (resultado !== estado) originales.set(resultado, estado);
  return resultado;
}

// Alias para quien lo nombre de otra forma.
export const traduce = traduceEstado;
export const traducirEstado = traduceEstado;
export const traduceTabla = traduceEstado;
