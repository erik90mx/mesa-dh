// Español del motor: catálogo generado + nuestras correcciones (las nuestras mandan).
import generated from "../web/motor/textos.gen.json";
import ours from "./textos.json";
import { installCatalog, translate, translatePlural } from "@/lib/i18n/translate";

type Vars = Record<string, string | number> & { context?: string };
type Catalog = {
  messages: Record<string, string>;
  contexts: Record<string, Record<string, string>>;
  plurals: Record<string, string[] | Record<string, string>>;
};

const catalogo: Catalog = { messages: {}, contexts: {}, plurals: {} };

/** Suma los textos de una página que viajan con ella; los nuestros siguen mandando. */
export function agregaTextos(parte: Catalog) {
  Object.assign(catalogo.messages, parte.messages, ours.messages);
  Object.assign(catalogo.plurals, parte.plurals, ours.plurals);
  Object.assign(catalogo.contexts, parte.contexts);
  for (const [clave, propios] of Object.entries(ours.contexts)) {
    catalogo.contexts[clave] = { ...catalogo.contexts[clave], ...propios };
  }
  installCatalog("es", catalogo);
}
agregaTextos(generated as Catalog);

// Siempre las mismas funciones: el motor las pone en las dependencias de sus efectos,
// y una nueva en cada pintada volvía a pedir los datos sin parar.
const traduce = Object.assign((clave: string, vars?: Vars) => translate("es", clave, vars), { locale: "es" as const });
const traducePlural = (uno: string, otro: string, vars: Vars & { count: number }) => translatePlural("es", uno, otro, vars);

export function useT() {
  return traduce;
}

export function useLocale() {
  return "es" as const;
}

export type LocaleChoice = "auto" | "en" | "fr" | "es" | "de" | "zh" | "tr" | "ru";

export function readLocaleChoice(): LocaleChoice {
  return "auto";
}

export function useLocaleChoice(): LocaleChoice {
  return "auto";
}

export function writeLocaleChoice(_choice: LocaleChoice): void {}

export function setServerLocale(_locale: unknown): void {}

export function odmLocaleHeaders(): Record<string, string> {
  return {};
}

export function useTp() {
  return traducePlural;
}
