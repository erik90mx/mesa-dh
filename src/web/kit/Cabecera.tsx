import { AccountMenu, AppHomeButton } from '@/components/AccountMenu';
import { AppBrand } from '@/components/AppBrand';
import { D20Mark } from '@/components/D20Mark';
import { DeletionBanner } from '@/components/DeletionBanner';
import { NotificationBell } from '@/components/NotificationBell';
import type { User } from '../../shared/types.ts';
import { useMe } from '../store/me.ts';

/** La persona de DH como la espera el menú de cuenta del motor. */
export const deCuenta = (user: User) => ({
  username: user.name,
  avatar: user.avatar ? { url: user.avatar } : null,
  isAdmin: user.isAdmin,
  deletionDueAt: user.deletionDueAt,
});

/** El travesaño: la cabecera de Open Game Master, igual en todas las pantallas. */
export function Cabecera() {
  const me = useMe();
  return (
    <header className="motor cabecera">
      <AppBrand className="cabecera__marca">
        <D20Mark className="cabecera__d20" />
        <span className="cabecera__nombre">Open Game Master</span>
      </AppBrand>
      {me ? (
        <div className="cabecera__cuenta">
          <AppHomeButton />
          <NotificationBell />
          <AccountMenu user={deCuenta(me)} />
        </div>
      ) : null}
      {me?.deletionDueAt ? <DeletionBanner dueAt={me.deletionDueAt} /> : null}
    </header>
  );
}
