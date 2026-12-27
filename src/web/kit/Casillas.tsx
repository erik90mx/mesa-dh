import './Casillas.css';

export type TipoCasillas = 'pv' | 'estres' | 'esperanza' | 'armadura';

export interface CasillasProps {
  tipo: TipoCasillas;
  total: number;
  marcadas: number;
  compacta?: boolean;
  className?: string;
}

const ETIQUETA: Record<TipoCasillas, string> = {
  pv: 'puntos de vida',
  estres: 'puntos de estrés',
  esperanza: 'puntos de esperanza',
  armadura: 'casillas de armadura',
};

function FiguraCasilla({ tipo, llena }: { tipo: TipoCasillas; llena: boolean }) {
  if (tipo === 'pv') {
    return (
      <svg viewBox="0 0 16 20" aria-hidden="true" focusable="false">
        <rect
          className={`casillas__figura${llena ? ' casillas__figura--llena' : ''}`}
          x="2"
          y="3"
          width="12"
          height="14"
          rx="2"
        />
      </svg>
    );
  }
  if (tipo === 'estres') {
    return (
      <svg viewBox="0 0 16 20" aria-hidden="true" focusable="false">
        <path
          className={`casillas__figura${llena ? ' casillas__figura--llena' : ''}`}
          d="M8 2 L15 18 L1 18 Z"
        />
      </svg>
    );
  }
  if (tipo === 'esperanza') {
    return (
      <svg viewBox="0 0 16 20" aria-hidden="true" focusable="false">
        <path
          className={`casillas__figura${llena ? ' casillas__figura--llena' : ''}`}
          d="M8 2 L14 10 L8 18 L2 10 Z"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 20" aria-hidden="true" focusable="false">
      <path
        className={`casillas__figura${llena ? ' casillas__figura--llena' : ''}`}
        d="M8 1 L14 3 V9 C14 13 11 16 8 18 C5 16 2 13 2 9 V3 Z"
      />
    </svg>
  );
}

export function Casillas({ tipo, total, marcadas, compacta = false, className = '' }: CasillasProps) {
  const totalSeguro = Math.max(0, Math.trunc(total));
  const marcadasSeguras = Math.min(totalSeguro, Math.max(0, Math.trunc(marcadas)));
  const texto = `${marcadasSeguras} de ${totalSeguro} ${ETIQUETA[tipo]} marcados`;
  const clases = `casillas casillas--${tipo}${compacta ? ' casillas--compacta' : ''}${className ? ` ${className}` : ''}`;

  if (compacta && totalSeguro > 8) {
    return (
      <span className={`${clases} casillas--numero`} role="img" aria-label={texto}>
        <span className="casillas__marca casillas__marca--numero" aria-hidden="true">
          <FiguraCasilla tipo={tipo} llena />
        </span>
        <span className="casillas__numero" aria-hidden="true">
          {marcadasSeguras}/{totalSeguro}
        </span>
      </span>
    );
  }

  return (
    <span className={clases} role="img" aria-label={texto}>
      {Array.from({ length: totalSeguro }, (_, indice) => (
        <span key={indice} className="casillas__marca" aria-hidden="true">
          <FiguraCasilla tipo={tipo} llena={indice < marcadasSeguras} />
        </span>
      ))}
    </span>
  );
}
