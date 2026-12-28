import { AppHeader } from '@/components/AppHeader';
import { useMe } from '../store/me.ts';

/** El travesaño: la cabecera de Open Game Master con la persona que ya entró. */
export function Cabecera({ className }: { className?: string }) {
  const me = useMe();
  const cuenta = me && {
    username: me.name,
    avatar: me.avatar ? { url: me.avatar } : null,
    isAdmin: me.isAdmin,
    deletionDueAt: me.deletionDueAt,
  };
  return (
    <div className="motor cabecera">
      <AppHeader user={cuenta ?? null} className={className} />
    </div>
  );
}
