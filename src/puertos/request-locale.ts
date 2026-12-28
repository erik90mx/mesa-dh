// Textos de rechazo del motor en español, con la clave original como respaldo.
import es from '@/lib/i18n/es.json';
import { installCatalog, translate, type TranslateVars } from '@/lib/i18n/translate';

installCatalog('es', es);

export function requestT(_request?: Request) {
  installCatalog('es', es);
  return Object.assign((clave: string, vars?: TranslateVars) => translate('es', clave, vars), {
    locale: 'es' as const,
  });
}
