// Español del motor: catálogo generado + nuestros ajustes (los nuestros mandan).
import generated from "../web/motor/textos.gen.json";
import ours from "./textos.json";
import { installCatalog, translate } from "@/lib/i18n/translate";

type Vars = Record<string, string | number> & { context?: string };

const generado = (generated ?? {}) as Record<string, string>;
const mensajes: Record<string, string> = { ...generado, ...(ours as Record<string, string>) };
const catalogo = { messages: mensajes, contexts: {}, plurals: {} };
installCatalog("es", catalogo);

export function useT() {
  installCatalog("es", catalogo);
  return Object.assign((clave: string, vars?: Vars) => translate("es", clave, vars), { locale: "es" as const });
}

export function useLocale() {
  return "es" as const;
}

export function useTp() {
  installCatalog("es", catalogo);
  return (uno: string, otro: string, vars: Vars & { count: number }) => {
    const texto = vars.count === 1 ? uno : otro;
    return translate("es", texto, vars);
  };
}
