import { Enlace, type EnlaceProps } from '../web/router.ts';

// Los enlaces de ContinueHero y YourTables se quedan dentro de Mesa DH.
export default function Link({ href, ...props }: Omit<EnlaceProps, 'to'> & { href: string }) {
  return <Enlace to={href.replace(/^\/campaigns\//, '/partida/')} {...props} />;
}
