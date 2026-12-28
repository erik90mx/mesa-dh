// Las páginas de la cuenta y del servidor son las mismas en los dos juegos. La cinta del
// motor dice, en cada sección, si lo que se cambia ahí vale para los dos o solo para D&D.
import type { ComponentProps } from 'react';
import { PageSection as Original } from '../../motor/src/components/PageShell.tsx';

export * from '../../motor/src/components/PageShell.tsx';

const LOS_DOS = [
  'admin-server', 'admin-accounts', 'admin-text', 'admin-utility', 'admin-speech', 'admin-discord',
  'settings-profile', 'settings-signin', 'ajustes-dictado', 'ajustes-bloqueados',
];
const SOLO_DND = [
  'admin-language', 'admin-harness', 'admin-images', 'admin-ambience', 'admin-voice', 'admin-player-agents',
  'admin-backup', 'admin-storage', 'settings-dice', 'ajustes-idioma', 'ajustes-agentes',
];

export const alcance = (id = ''): string | undefined =>
  LOS_DOS.includes(id) ? 'D&D y DH' : SOLO_DND.includes(id) ? 'Solo D&D' : undefined;

export function PageSection(props: ComponentProps<typeof Original>) {
  return <Original {...props} ribbon={props.ribbon ?? alcance(props.id)} />;
}
