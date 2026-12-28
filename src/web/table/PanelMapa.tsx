import { OverworldPanel } from '@/app/campaigns/[campaignId]/OverworldPanel';
import { useMesa } from '../store/mesa.tsx';
import { claveRefresco } from './pestanas.ts';
import { PanelMarco } from './Datos.tsx';

export function PanelMapa() {
  const { id, view } = useMesa();
  const clave = claveRefresco(view ?? null);
  return (
    <PanelMarco>
      <OverworldPanel
        campaignId={id}
        genre={view?.frame || 'libre'}
        steersStory={false}
        visible
        placesKey={clave}
        livingVersion={0}
      />
    </PanelMarco>
  );
}

export default PanelMapa;
