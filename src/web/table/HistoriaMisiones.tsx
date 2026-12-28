import { QuestsPanel } from '@/app/campaigns/[campaignId]/QuestsPanel';
import { useMesa } from '../store/mesa.tsx';
import { claveRefresco } from './pestanas.ts';

export function HistoriaMisiones() {
  const { id, view } = useMesa();
  return (
    <QuestsPanel
      campaignId={id}
      steersStory={false}
      refreshKey={claveRefresco(view ?? null)}
      storyVersion={0}
    />
  );
}

export default HistoriaMisiones;
