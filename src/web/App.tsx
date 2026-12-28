import { lazy, Suspense, useState } from 'react';
import type { ReactNode } from 'react';
import { coincideRuta, Enlace, useRoute } from './router.ts';
import { Avisos } from './kit/Avisos.tsx';
import { ConfirmHost } from '@/components/ui/ConfirmDialog';
import { Cargando } from './kit/Cargando.tsx';
import { Red } from './kit/Red.tsx';
import { Vacio } from './kit/Vacio.tsx';
import { useThemePanel } from '../puertos/tema.ts';
import './App.css';

const Inicio = lazy(() => import('./pages/Inicio.tsx'));
const NuevaPartida = lazy(() => import('./pages/NuevaPartida.tsx'));
const Partida = lazy(() => import('./pages/Partida.tsx'));
const Unirme = lazy(() => import('./pages/Unirme.tsx'));
const Personajes = lazy(() => import('./pages/Personajes.tsx'));
const Personaje = lazy(() => import('./pages/Personaje.tsx'));
const CrearPersonaje = lazy(() => import('./pages/CrearPersonaje.tsx'));
const SubirNivel = lazy(() => import('./pages/SubirNivel.tsx'));
const Libro = lazy(() => import('./libro/Libro.tsx').then((m) => ({ default: m.LibroPagina })));
const ThemePanel = lazy(() => import('@/components/ThemePanel').then((m) => ({ default: m.ThemePanel })));

function vistaDeRuta(ruta: string): ReactNode {
  if (ruta === '/') return <Inicio />;
  if (ruta === '/nueva') return <NuevaPartida />;
  if (coincideRuta('/partida/:id', ruta)) return <Partida />;
  if (coincideRuta('/unirme/:code', ruta)) return <Unirme />;
  if (ruta === '/personajes') return <Personajes />;
  if (ruta === '/personajes/nuevo') return <CrearPersonaje />;
  if (coincideRuta('/personajes/:id/nivel', ruta)) return <SubirNivel />;
  if (coincideRuta('/personajes/:id', ruta)) return <Personaje />;
  if (ruta === '/reglas') return <Libro />;
  return (
    <div className="app__pagina">
      <Vacio
        titulo="Página no encontrada"
        accion={
          <Enlace to="/" className="boton boton--principal">
            Ir al inicio
          </Enlace>
        }
      >
        Revisa la dirección o vuelve al inicio.
      </Vacio>
    </div>
  );
}

export function App() {
  const ruta = useRoute();
  const { open } = useThemePanel();
  const [mostrado, setMostrado] = useState(open);
  if (open && !mostrado) setMostrado(true);
  return (
    <div className="app">
      <main className="app__principal">
        <Red key={ruta} tipo="pagina" resetKeys={[ruta]}>
          <Suspense fallback={<Cargando />}>{vistaDeRuta(ruta)}</Suspense>
        </Red>
      </main>
      <Avisos />
      <ConfirmHost />
      {mostrado ? (
        <Suspense fallback={null}>
          <ThemePanel />
        </Suspense>
      ) : null}
    </div>
  );
}

export default App;
