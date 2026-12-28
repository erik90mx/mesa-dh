import { CodexPanel } from '@/app/campaigns/[campaignId]/CodexPanel';
import { useMesa } from '../store/mesa.tsx';
import { claveRefresco } from './pestanas.ts';

export function HistoriaCodex() {
  const { id, view } = useMesa();
  return (
    <CodexPanel
      campaignId={id}
      steersStory={false}
      refreshKey={claveRefresco(view ?? null)}
      picturesOn={false}
    />
  );
}

export default HistoriaCodex;
