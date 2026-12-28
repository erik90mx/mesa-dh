import { TimelinePanel } from '@/app/campaigns/[campaignId]/TimelinePanel';
import { useMesa } from '../store/mesa.tsx';
import { claveRefresco } from './pestanas.ts';

export function HistoriaCronologia() {
  const { id, view } = useMesa();
  return <TimelinePanel campaignId={id} refreshKey={claveRefresco(view ?? null)} />;
}

export default HistoriaCronologia;
