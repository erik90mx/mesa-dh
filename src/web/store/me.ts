// Sesión actual: undefined mientras carga, null sin sesión, Me con sesión.
import { useEffect, useSyncExternalStore } from 'react';
import type { Me, User } from '../../shared/types.ts';
import { getMe } from '../api.ts';

let estado: Me | undefined;
let carga: Promise<void> | null = null;
const oyentes = new Set<() => void>();

function emitir(): void {
  for (const oyente of [...oyentes]) oyente();
}

function cargar(): void {
  if (estado !== undefined || carga) return;
  carga = getMe()
    .then((respuesta) => {
      estado = { user: respuesta.user, voice: respuesta.voice };
    })
    .catch(() => {
      estado = { user: null, voice: false };
    })
    .finally(() => {
      carga = null;
      emitir();
    });
}

function suscribir(oyente: () => void): () => void {
  oyentes.add(oyente);
  return () => {
    oyentes.delete(oyente);
  };
}

function leerUsuario(): User | null | undefined {
  return estado === undefined ? undefined : estado.user;
}

function leerVoz(): boolean {
  return estado?.voice ?? false;
}

export function useMe(): User | null | undefined {
  const valor = useSyncExternalStore(suscribir, leerUsuario, () => undefined);
  useEffect(() => {
    cargar();
  }, []);
  return valor;
}

export function useVoice(): boolean {
  const valor = useSyncExternalStore(suscribir, leerVoz, () => false);
  useEffect(() => {
    cargar();
  }, []);
  return valor;
}
