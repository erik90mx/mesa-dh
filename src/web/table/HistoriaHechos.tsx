import { FactsPanel } from '@/app/campaigns/[campaignId]/FactsPanel';
import { useMesa } from '../store/mesa.tsx';
import { useSlice } from '../store/table.ts';
import { useHechos } from './datos.ts';
import { claveRefresco } from './pestanas.ts';
import { CargandoPanel, ErrorPanel } from './Datos.tsx';

export function HistoriaHechos() {
  const { id, store, view } = useMesa();
  const side = useSlice(store, (estado) => estado.side);
  const { datos, cargando, error, recargar } = useHechos(id, side, claveRefresco(view ?? null));
  if (error) return <ErrorPanel mensaje={error} onReintentar={() => void recargar()} />;
  if (cargando && datos.length === 0) return <CargandoPanel texto="Cargando hechos…" />;
  return (
    <FactsPanel
      campaignId={id}
      facts={datos}
      steersStory={false}
      refreshFacts={recargar}
    />
  );
}

export default HistoriaHechos;
