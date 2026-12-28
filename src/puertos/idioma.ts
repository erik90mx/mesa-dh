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

const generado = (generated ?? { messages: {}, contexts: {}, plurals: {} }) as Catalog;
const catalogo: Catalog = {
  messages: { ...generado.messages, ...ours.messages },
  contexts: {
    ...generado.contexts,
    ...Object.fromEntries(
      Object.entries(ours.contexts).map(([clave, propios]) => [clave, { ...generado.contexts[clave], ...propios }]),
    ),
  },
  plurals: { ...generado.plurals, ...ours.plurals },
};
installCatalog("es", catalogo);

export function useT() {
  installCatalog("es", catalogo);
  return Object.assign(
    (clave: string, vars?: Vars) => translate("es", clave, vars),
    { locale: "es" as const },
  );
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
  installCatalog("es", catalogo);
  return (uno: string, otro: string, vars: Vars & { count: number }) =>
    translatePlural("es", uno, otro, vars);
}
