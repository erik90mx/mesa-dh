import { lazy, Suspense, useState } from 'react';
import { Heart, Users } from 'lucide-react';
import { SubTabs, type SubTabDef } from '@/app/campaigns/[campaignId]/SessionTabs';
import { Red } from '../kit/Red.tsx';
import { Abriendo, PanelMarco } from './Datos.tsx';
import { Conexiones } from './Conexiones.tsx';
import { Grupo } from './Grupo.tsx';

const PanelVinculos = lazy(() => import('./PanelVinculos.tsx'));

type SeccionGrupo = 'party' | 'bonds';

const TABS: SubTabDef<SeccionGrupo>[] = [
  ['party', 'Grupo', Users],
  ['bonds', 'Vínculos', Heart],
];

export function PanelGrupo() {
  const [seccion, setSeccion] = useState<SeccionGrupo>('party');
  return (
    <PanelMarco>
      <SubTabs tabs={TABS} value={seccion} onChange={setSeccion} />
      {seccion === 'party' ? (
        <div className="mesa__grupo">
          <Grupo />
          <Conexiones />
        </div>
      ) : (
        <Red tipo="zona" resetKeys={[seccion]}>
          <Suspense fallback={<Abriendo />}>
            <PanelVinculos />
          </Suspense>
        </Red>
      )}
    </PanelMarco>
  );
}

export default PanelGrupo;
