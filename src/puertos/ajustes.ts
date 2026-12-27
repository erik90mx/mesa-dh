// Sustituye la tabla app_settings de SQLite por memoria.
import { AsyncLocalStorage } from "node:async_hooks";
import { DEFAULT_GLOBAL_CONFIG, type GlobalConfig } from "@/lib/schemas/global-config";

const MEMORIA = new Map<string, unknown>();
const MUESTREO = new AsyncLocalStorage<{ topP?: number }>();

export function conMuestreo<T>(ajustes: { topP?: number }, fn: () => T): T {
  const actual = MUESTREO.getStore() ?? {};
  const siguiente = { ...actual };
  if (ajustes.topP !== undefined) siguiente.topP = ajustes.topP;
  return MUESTREO.run(siguiente, fn);
}

export function getGlobalConfig(): GlobalConfig {
  const topP = MUESTREO.getStore()?.topP;
  if (topP === undefined) return DEFAULT_GLOBAL_CONFIG;
  return {
    ...DEFAULT_GLOBAL_CONFIG,
    sampling: {
      ...DEFAULT_GLOBAL_CONFIG.sampling,
      story: { ...DEFAULT_GLOBAL_CONFIG.sampling.story, top_p: topP },
      utility: { ...DEFAULT_GLOBAL_CONFIG.sampling.utility, top_p: topP },
    },
  };
}

export function getAppSetting<T>(clave: string, porOmision: T): T {
  return MEMORIA.has(clave) ? (MEMORIA.get(clave) as T) : porOmision;
}

export function setAppSetting(clave: string, valor: unknown): void {
  MEMORIA.set(clave, valor);
}
