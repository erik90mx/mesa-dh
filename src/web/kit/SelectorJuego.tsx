import { useId } from 'react';
import { NOTA_SELECTOR } from '../../shared/ruta.ts';
import { Enlace } from '../router.ts';
import './SelectorJuego.css';

export type Juego = 'dnd' | 'dualidad';

export interface SelectorJuegoProps {
  actual?: Juego;
  onElegir?: (juego: Juego) => void;
  className?: string;
  nota?: boolean;
}

export function SelectorJuego({ actual = 'dualidad', onElegir, className = '', nota = true }: SelectorJuegoProps) {
  const idCompatible = useId();
  return (
    <nav
      className={`selector-juego${className ? ` ${className}` : ''}`}
      aria-label="Juego"
      aria-describedby={nota ? idCompatible : undefined}
    >
      <a
        className={`selector-juego__parte${actual === 'dnd' ? ' selector-juego__parte--activa' : ''}`}
        href="/"
        aria-current={actual === 'dnd' ? 'page' : undefined}
        onClick={(evento) => {
          if (actual === 'dnd') evento.preventDefault();
          onElegir?.('dnd');
        }}
      >
        D&amp;D 5e
      </a>
      <Enlace
        to="/"
        className={`selector-juego__parte${actual === 'dualidad' ? ' selector-juego__parte--activa' : ''}`}
        aria-current={actual === 'dualidad' ? 'page' : undefined}
        onClick={(evento) => {
          if (actual === 'dualidad') evento.preventDefault();
          onElegir?.('dualidad');
        }}
      >
        Dualidad
      </Enlace>
      {nota ? (
        <p id={idCompatible} className="selector-juego__compatible">
          {NOTA_SELECTOR}
        </p>
      ) : null}
    </nav>
  );
}
