import { StoryPanel } from '@/app/campaigns/[campaignId]/StoryPanel';
import { useMesa } from '../store/mesa.tsx';

function capitulosDeMotor(view: ReturnType<typeof useMesa>['view'], campaignId: string): Record<string, unknown>[] {
  const lista = (view?.chapters ?? []) as unknown as Record<string, unknown>[];
  return lista.map((capitulo, indice) => {
    if (typeof capitulo.index === 'number' && typeof capitulo.status === 'string') {
      return capitulo;
    }
    const numero = typeof capitulo.number === 'number' ? capitulo.number : indice + 1;
    const cerrado = typeof capitulo.closedAt === 'string' ? capitulo.closedAt : '';
    return {
      id: `chapter-${numero}`,
      campaignId,
      index: numero,
      title: typeof capitulo.title === 'string' ? capitulo.title : '',
      summary: typeof capitulo.summary === 'string' ? capitulo.summary : '',
      highlights: Array.isArray(capitulo.moments)
        ? capitulo.moments.filter((momento): momento is string => typeof momento === 'string')
        : [],
      seqStart: 0,
      seqEnd: null,
      status: 'closed',
      clockLabel: '',
      act: null,
      saga: null,
      createdAt: cerrado,
      updatedAt: cerrado,
    };
  });
}

export function HistoriaCapitulos() {
  const { id, view } = useMesa();
  const chapters = capitulosDeMotor(view, id);
  return <StoryPanel campaignId={id} chapters={chapters} steersStory={false} />;
}

export default HistoriaCapitulos;
