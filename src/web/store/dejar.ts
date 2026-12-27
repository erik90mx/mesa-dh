import { appConfirm } from '@/components/ui/ConfirmDialog';
import { removeMember } from '../api.ts';
import { avisar } from '../kit/Avisos.tsx';
import { go } from '../router.ts';

export async function dejarPartida(
  idMesa: string,
  idUsuario: string,
  alConfirmar?: () => void,
): Promise<boolean> {
  const confirmado = await appConfirm('Tu personaje queda libre en tu lista.', {
    title: '¿Dejar la partida?',
    actionLabel: 'Dejar la partida',
    tone: 'danger',
  });
  if (!confirmado) return false;
  alConfirmar?.();
  try {
    await removeMember(idMesa, idUsuario);
    go('/');
    return true;
  } catch (error) {
    const mensaje =
      error instanceof Error && error.message ? error.message : 'No se pudo dejar la partida.';
    avisar(mensaje, { tono: 'error' });
    return false;
  }
}
