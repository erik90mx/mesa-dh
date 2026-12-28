import { NotesPanel } from '@/app/campaigns/[campaignId]/NotesPanel';
import type { MiembroMotor, NotaMotor } from './datos.ts';
import { CargandoPanel, ErrorPanel, PanelMarco } from './Datos.tsx';

export interface PropsPanelNotas {
  campaignId: string;
  notas: NotaMotor[];
  miembros: MiembroMotor[];
  meUserId: string;
  steersStory: boolean;
  cargando: boolean;
  error: string | null;
  recargar: () => Promise<void>;
}

export function PanelNotas({
  campaignId,
  notas,
  miembros,
  meUserId,
  steersStory,
  cargando,
  error,
  recargar,
}: PropsPanelNotas) {
  if (error) {
    return (
      <PanelMarco>
        <ErrorPanel mensaje={error} onReintentar={() => void recargar()} />
      </PanelMarco>
    );
  }
  if (cargando && notas.length === 0) {
    return (
      <PanelMarco>
        <CargandoPanel texto="Cargando notas…" />
      </PanelMarco>
    );
  }
  return (
    <PanelMarco>
      <NotesPanel
        campaignId={campaignId}
        notes={notas}
        members={miembros}
        meUserId={meUserId}
        steersStory={steersStory}
        refreshNotes={recargar}
      />
    </PanelMarco>
  );
}

export default PanelNotas;
