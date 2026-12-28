// Compartir en la mesa: texto plano por navigator.share y, si no se puede, al portapapeles.
import { useCallback, useMemo } from 'react';
import type { ReactNode } from 'react';
import { copyText } from '@/lib/clipboard';
import { avisar } from '../web/kit/Avisos.tsx';

type Spec = Record<string, unknown>;

interface CompartirFuente {
  kind?: string;
  label?: string;
  spec?: Spec;
}

function cadena(valor: unknown): string {
  return typeof valor === 'string' ? valor.trim() : '';
}

export function textoDeCompartir(source: CompartirFuente): { title: string; text: string } {
  const spec = source.spec ?? {};
  const title =
    cadena(spec.title) ||
    cadena(spec.heading) ||
    cadena(spec.name) ||
    cadena(spec.speaker) ||
    cadena(source.label) ||
    cadena(spec.eyebrow);
  const summary =
    cadena(spec.summary) ||
    cadena(spec.body) ||
    cadena(spec.subheading) ||
    cadena(spec.text) ||
    cadena(spec.campaignName) ||
    cadena(spec.footnote);
  const text = [title, summary].filter(Boolean).join('\n\n');
  return { title, text };
}

export function useShare(): { share: (source: CompartirFuente) => void; dialog: ReactNode } {
  const share = useCallback((source: CompartirFuente) => {
    void (async () => {
      const { title, text } = textoDeCompartir(source);
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          await navigator.share({ title, text });
          return;
        } catch (error) {
          if (error instanceof Error && error.name === 'AbortError') return;
        }
      }
      const copiado = await copyText(text || title);
      avisar(copiado ? 'Texto copiado.' : 'No se pudo copiar el texto.', {
        tono: copiado ? 'exito' : 'error',
      });
    })();
  }, []);
  return useMemo(() => ({ share, dialog: null as ReactNode }), [share]);
}
