import { lazy, Suspense, useState } from 'react';
import { BookMarked, BookOpen, Clock, History, ListChecks, Users } from 'lucide-react';
import { SubTabs, type SubTabDef } from '@/app/campaigns/[campaignId]/SessionTabs';
import { Red } from '../kit/Red.tsx';
import { useMesa } from '../store/mesa.tsx';
import { Cuentas } from './Cuentas.tsx';
import { Abriendo, PanelMarco } from './Datos.tsx';
import { claveRefresco } from './pestanas.ts';

const HistoriaCapitulos = lazy(() => import('./HistoriaCapitulos.tsx'));
const HistoriaCodex = lazy(() => import('./HistoriaCodex.tsx'));
const HistoriaMisiones = lazy(() => import('./HistoriaMisiones.tsx'));
const HistoriaCronologia = lazy(() => import('./HistoriaCronologia.tsx'));
const HistoriaHechos = lazy(() => import('./HistoriaHechos.tsx'));

type SeccionHistoria = 'story' | 'codex' | 'quests' | 'timeline' | 'facts' | 'clocks';

const TABS: SubTabDef<SeccionHistoria>[] = [
  ['story', 'Capítulos', BookOpen],
  ['codex', 'Codex', Users],
  ['quests', 'Misiones', ListChecks],
  ['timeline', 'Cronología', History],
  ['facts', 'Hechos', BookMarked],
  ['clocks', 'Cuentas', Clock],
];

export function PanelHistoria() {
  const [seccion, setSeccion] = useState<SeccionHistoria>('story');
  const { id, view } = useMesa();
  const clave = claveRefresco(view ?? null);
  return (
    <PanelMarco>
      <SubTabs tabs={TABS} value={seccion} onChange={setSeccion} />
      <Red tipo="zona" resetKeys={[seccion, id, clave]}>
        <Suspense fallback={<Abriendo />}>
          {seccion === 'story' ? (
            <HistoriaCapitulos />
          ) : seccion === 'codex' ? (
            <HistoriaCodex />
          ) : seccion === 'quests' ? (
            <HistoriaMisiones />
          ) : seccion === 'timeline' ? (
            <HistoriaCronologia />
          ) : seccion === 'facts' ? (
            <HistoriaHechos />
          ) : (
            <Cuentas />
          )}
        </Suspense>
      </Red>
    </PanelMarco>
  );
}

export default PanelHistoria;
