// Español del motor: catálogo generado + nuestros ajustes (los nuestros mandan).
import generated from "../web/motor/textos.gen.json";
import ours from "./textos.json";
import { installCatalog, interpolate, translate } from "@/lib/i18n/translate";

type Vars = Record<string, string | number> & { context?: string };

const generado = (generated ?? {}) as Record<string, string>;
const mensajes: Record<string, string> = { ...generado, ...(ours as Record<string, string>) };
const catalogo = { messages: mensajes, contexts: {}, plurals: {} };
installCatalog("es", catalogo);

// Matices que el texto plano no puede distinguir (tier de vínculo, estados de misión, pestañas).
const CONTEXTOS: Record<string, Record<string, string>> = {
  Close: { "table.bonds.tier.close": "Cercano", "workshop.cast.knownBefore.close": "Cercanos" },
  Done: { "quests.status.done": "Completada" },
  Failed: { "quests.status.failed": "Fallida" },
  Hidden: { "quests.status.hidden": "Oculta" },
  Other: { "sheet.spells.tabOther": "Otros" },
  Inside: { "region.parts": "Dentro:" },
};

// En esta mesa el narrador es el DJ, nunca GM ni Game Master.
function conDJ(texto: string): string {
  return texto.replace(/\bGame Master\b/gi, "DJ").replace(/\bGM\b/g, "DJ");
}

function traducir(clave: string, vars?: Vars): string {
  const contexto = vars?.context;
  const especial = contexto ? CONTEXTOS[clave]?.[contexto] : undefined;
  if (especial) return interpolate(especial, vars);
  return translate("es", clave, vars);
}

export function useT() {
  installCatalog("es", catalogo);
  return Object.assign(
    (clave: string, vars?: Vars) => conDJ(traducir(clave, vars)),
    { locale: "es" as const },
  );
}

export function useLocale() {
  return "es" as const;
}

export function useTp() {
  installCatalog("es", catalogo);
  return (uno: string, otro: string, vars: Vars & { count: number }) => {
    const texto = vars.count === 1 ? uno : otro;
    return conDJ(traducir(texto, vars));
  };
}
