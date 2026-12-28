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
  messages: { ...generado.messages, ...(ours as Record<string, string>) },
  contexts: generado.contexts,
  plurals: generado.plurals,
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

export function useTp() {
  installCatalog("es", catalogo);
  return (uno: string, otro: string, vars: Vars & { count: number }) =>
    translatePlural("es", uno, otro, vars);
}
