import { SideChatPanel } from '@/app/campaigns/[campaignId]/SideChatPanel';
import type { HiloLateral, MiembroMotor } from './datos.ts';
import { CargandoPanel, ErrorPanel, PanelMarco } from './Datos.tsx';

const SIN_PETICION = null;
const NADA = () => undefined;

export interface PropsPanelChat {
  campaignId: string;
  miembros: MiembroMotor[];
  meUserId: string;
  hilos: HiloLateral[];
  cargando: boolean;
  error: string | null;
  recargar: () => Promise<void>;
}

export function PanelChat({
  campaignId,
  miembros,
  meUserId,
  hilos,
  cargando,
  error,
  recargar,
}: PropsPanelChat) {
  if (error) {
    return (
      <PanelMarco>
        <ErrorPanel mensaje={error} onReintentar={() => void recargar()} />
      </PanelMarco>
    );
  }
  if (cargando && hilos.length === 0) {
    return (
      <PanelMarco>
        <CargandoPanel texto="Cargando chat…" />
      </PanelMarco>
    );
  }
  return (
    <PanelMarco>
      <SideChatPanel
        campaignId={campaignId}
        members={miembros}
        meUserId={meUserId}
        threads={hilos}
        refreshSideChat={recargar}
        openThreadRequest={SIN_PETICION}
        onOpenHandled={NADA}
      />
    </PanelMarco>
  );
}

export default PanelChat;
