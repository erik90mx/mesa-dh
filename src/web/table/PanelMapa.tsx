import { lazy, Suspense, useEffect, useState } from 'react';
import { OverworldPanel } from '@/app/campaigns/[campaignId]/OverworldPanel';
import { SHOW_PLACE_EVENT, type ShowPlaceDetail } from '@/lib/overworld/places';
import { useMesa } from '../store/mesa.tsx';
import { claveRefresco } from './pestanas.ts';
import { PanelMarco } from './Datos.tsx';

const CodexEntrySheet = lazy(() =>
  import('@/app/campaigns/[campaignId]/CodexEntrySheet').then((modulo) => ({ default: modulo.CodexEntrySheet })),
);

type Ficha = { kind: 'place' | 'person'; id: string };

export function PanelMapa() {
  const { id, view } = useMesa();
  const clave = claveRefresco(view ?? null);
  const [ficha, setFicha] = useState<Ficha | null>(null);

  useEffect(() => {
    const mostrar = (evento: Event) => {
      const detalle = (evento as CustomEvent<Partial<ShowPlaceDetail>>).detail;
      if (!detalle || detalle.campaignId !== id || typeof detalle.locationId !== 'string') return;
      setFicha({ kind: 'place', id: detalle.locationId });
    };
    window.addEventListener(SHOW_PLACE_EVENT, mostrar);
    return () => window.removeEventListener(SHOW_PLACE_EVENT, mostrar);
  }, [id]);

  return (
    <PanelMarco className="table-panel--mapa" titulo="Mapa">
      <OverworldPanel
        campaignId={id}
        genre={view?.frame || 'libre'}
        steersStory={false}
        visible
        placesKey={clave}
        livingVersion={0}
      />
      {ficha ? (
        <Suspense fallback={null}>
          <CodexEntrySheet
            campaignId={id}
            steersStory={false}
            picturesOn={false}
            open={ficha}
            onOpen={(siguiente) => setFicha(siguiente)}
            refreshKey={clave}
            onChanged={() => undefined}
            onRenamed={() => undefined}
          />
        </Suspense>
      ) : null}
    </PanelMarco>
  );
}
