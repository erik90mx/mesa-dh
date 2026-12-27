import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { HojaPersonaje } from '../sheet/HojaPersonaje.tsx';
import { useMesa } from '../store/mesa.tsx';
import { useSlice } from '../store/table.ts';
import { Adversarios } from './Adversarios.tsx';
import { Barra } from './Barra.tsx';
import { Caja } from './Caja.tsx';
import { Cronica } from './Cronica.tsx';
import { Dados } from './Dados.tsx';
import { Diario } from './Diario.tsx';
import { ElegirPersonaje, FranjaPersonaje } from './FranjaPersonaje.tsx';
import { Red } from '../kit/Red.tsx';
import { Grupo } from './Grupo.tsx';
import { Mano } from './Mano.tsx';
import { PanelEspera } from './PanelEspera.tsx';
import './Mesa.css';

interface MedidasVista {
  alto: number;
  top: number;
  teclado: boolean;
  ancha: boolean;
}

interface SentinelComo {
  release?: () => Promise<void>;
  addEventListener?: (tipo: string, oyente: () => void) => void;
}

interface NavigatorConWakeLock {
  wakeLock?: { request(tipo: 'screen'): Promise<SentinelComo> };
}

function useMedidasVista(): MedidasVista | null {
  const [medidas, setMedidas] = useState<MedidasVista | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const vv = window.visualViewport;
    const calcular = (): void => {
      const alto = vv ? vv.height : window.innerHeight;
      const top = vv ? vv.offsetTop : 0;
      const teclado = Boolean(vv && window.innerHeight - vv.height > 120);
      const ancha = window.innerWidth >= 1100;
      setMedidas((anterior) => {
        if (
          anterior &&
          Math.abs(anterior.alto - alto) < 1 &&
          Math.abs(anterior.top - top) < 1 &&
          anterior.teclado === teclado &&
          anterior.ancha === ancha
        ) {
          return anterior;
        }
        return { alto, top, teclado, ancha };
      });
    };
    calcular();
    vv?.addEventListener('resize', calcular);
    vv?.addEventListener('scroll', calcular);
    window.addEventListener('resize', calcular);
    return () => {
      vv?.removeEventListener('resize', calcular);
      vv?.removeEventListener('scroll', calcular);
      window.removeEventListener('resize', calcular);
    };
  }, []);

  return medidas;
}

export function Mesa() {
  const { id, store, view, mine, pending } = useMesa();
  const conectado = useSlice(store, (estado) => estado.connected);
  const medidas = useMedidasVista();
  const jugando = view?.status === 'playing';

  useEffect(() => {
    const html = document.documentElement;
    const cuerpo = document.body;
    const previoHtml = html.style.overflow;
    const previoCuerpo = cuerpo.style.overflow;
    html.style.overflow = 'hidden';
    cuerpo.style.overflow = 'hidden';
    return () => {
      html.style.overflow = previoHtml;
      cuerpo.style.overflow = previoCuerpo;
    };
  }, []);

  useEffect(() => {
    if (!jugando || typeof navigator === 'undefined') return;
    let activo = true;
    let sentinel: SentinelComo | null = null;

    const pedir = async (): Promise<void> => {
      const nav = navigator as unknown as NavigatorConWakeLock;
      if (!nav.wakeLock) return;
      try {
        const obtenido = await nav.wakeLock.request('screen');
        if (!activo) {
          try {
            await obtenido.release?.();
          } catch {
            // Ya se liberó.
          }
          return;
        }
        sentinel = obtenido;
        obtenido.addEventListener?.('release', () => {
          sentinel = null;
        });
      } catch {
        // El navegador puede negar el bloqueo; la mesa sigue funcionando.
      }
    };

    void pedir();
    const alVolver = (): void => {
      if (document.visibilityState === 'visible' && activo && !sentinel) void pedir();
    };
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      activo = false;
      document.removeEventListener('visibilitychange', alVolver);
      try {
        void sentinel?.release?.();
      } catch {
        // Sin bloqueo activo.
      }
    };
  }, [jugando]);

  const enCombate = Boolean(
    view && view.scene.kind === 'combat' && view.scene.adversaries.length > 0,
  );
  const estilo = medidas
    ? ({
        '--mesa-alto': `${medidas.alto}px`,
        '--mesa-top': `${medidas.top}px`,
      } as CSSProperties)
    : undefined;

  return (
    <div className={`mesa${medidas?.teclado ? ' mesa--teclado' : ''}`} style={estilo}>
      {!conectado ? (
        <div className="mesa__reconectando" role="status" aria-label="Reconectando con la mesa">
          <span className="sr-only">Reconectando…</span>
        </div>
      ) : null}
      <Red tipo="zona" resetKeys={[id, view?.version]}>
        <Barra />
      </Red>
      <div className="mesa__cuerpo">
        <aside className="mesa__hoja" aria-label="Hoja del personaje">
          <Red tipo="zona" resetKeys={[mine?.character.id, view?.version, medidas?.ancha]}>
            {mine ? (
              <HojaPersonaje view={mine} mesa />
            ) : medidas?.ancha ? (
              <ElegirPersonaje />
            ) : null}
          </Red>
        </aside>
        <div className="mesa__centro">
          {enCombate ? (
            <div className="mesa__adversarios-movil">
              <Red tipo="zona" resetKeys={[view?.version, view?.scene.adversaries.length]}>
                <Adversarios />
              </Red>
            </div>
          ) : null}
          <Cronica />
          {mine ? (
            <div className="mesa__franja">
              <Red tipo="zona" resetKeys={[mine.character.id, view?.version]}>
                <FranjaPersonaje />
              </Red>
            </div>
          ) : medidas?.ancha ? null : (
            <div className="mesa__elegir">
              <Red tipo="zona" resetKeys={[view?.id, view?.version]}>
                <ElegirPersonaje />
              </Red>
            </div>
          )}
          {pending ? (
            <div className="mesa__panel">
              <Red tipo="zona" resetKeys={[pending.id, pending.type, view?.version]}>
                <PanelEspera />
              </Red>
            </div>
          ) : mine ? (
            <>
              <div className="mesa__mano">
                <Red tipo="zona" resetKeys={[mine.character.id, view?.version]}>
                  <Mano />
                </Red>
              </div>
              <div className="mesa__caja">
                <Red tipo="zona" resetKeys={[id, view?.turn.status]}>
                  <Caja />
                </Red>
              </div>
            </>
          ) : null}
        </div>
        <aside className="mesa__escena" aria-label="Escena">
          {enCombate ? (
            <div className="mesa__adversarios-escena">
              <Red tipo="zona" resetKeys={[view?.version, view?.scene.adversaries.length]}>
                <Adversarios />
              </Red>
            </div>
          ) : null}
          <Red tipo="zona" resetKeys={[view?.version]}>
            <Grupo />
          </Red>
          <Red tipo="zona" resetKeys={[view?.version]}>
            <Diario />
          </Red>
        </aside>
      </div>
      <Red tipo="zona">
        <Dados />
      </Red>
    </div>
  );
}

export default Mesa;
