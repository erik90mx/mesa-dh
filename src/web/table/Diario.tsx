import type { ReactNode } from 'react';
import type { JournalEntry, JournalKind } from '../../shared/types.ts';
import { Retrato } from '../kit/Retrato.tsx';
import { Texto } from '../kit/Texto.tsx';
import { useMesa } from '../store/mesa.tsx';
import './Diario.css';

export interface DiarioProps {
  titulo?: boolean;
}

const TITULO_KIND: Record<JournalKind, string> = {
  quest: 'Misiones',
  npc: 'Gente',
  place: 'Lugares',
  fact: 'Hechos',
};

const ORDEN: JournalKind[] = ['quest', 'npc', 'place', 'fact'];

function estadoDeEntrada(entrada: JournalEntry): string {
  if (entrada.kind === 'quest') {
    if (entrada.state === 'done') return 'Cumplida';
    if (entrada.state === 'failed') return 'Fallida';
    return 'Abierta';
  }
  return entrada.state ? entrada.state : '';
}

function tipoCuenta(kind: string): string {
  switch (kind) {
    case 'each':
      return 'Baja con cada tirada de acción';
    case 'progress':
      return 'Baja según el progreso';
    case 'consequence':
      return 'Baja con las consecuencias';
    case 'longRest':
      return 'Baja con cada descanso largo';
    default:
      return 'La mueve el DJ';
  }
}

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="diario__seccion">
      <h3 className="diario__subtitulo">{titulo}</h3>
      <div className="diario__lista">{children}</div>
    </section>
  );
}

export function Diario({ titulo = true }: DiarioProps = {}) {
  const { view } = useMesa();
  if (!view) return null;
  const entradas = view.journal.filter((entrada) => !entrada.secret);
  const cuentas = view.countdowns.filter((cuenta) => !cuenta.secret);
  const hayAlgo = entradas.length > 0 || cuentas.length > 0;

  return (
    <section className="diario" aria-label="Diario de la partida">
      {titulo ? <h2 className="diario__titulo">Diario</h2> : null}
      {!hayAlgo ? <p className="diario__vacio">Todavía no hay notas ni cuentas.</p> : null}
      {ORDEN.map((kind) => {
        const delTipo = entradas.filter((entrada) => entrada.kind === kind);
        if (delTipo.length === 0) return null;
        return (
          <Seccion key={kind} titulo={TITULO_KIND[kind]}>
            {delTipo.map((entrada) => {
              const estado = estadoDeEntrada(entrada);
              return (
                <article key={entrada.id} className={`diario__entrada diario__entrada--${kind}`}>
                  {kind === 'npc' ? (
                    <Retrato src={entrada.portrait} nombre={entrada.title} tam={36} alt={`Retrato de ${entrada.title}`} />
                  ) : null}
                  <div className="diario__entrada-cuerpo">
                    <div className="diario__entrada-cabeza">
                      <h4 className="diario__entrada-titulo">{entrada.title}</h4>
                      {estado ? <span className="diario__estado">{estado}</span> : null}
                    </div>
                    {entrada.text ? <Texto className="diario__texto" texto={entrada.text} /> : null}
                    {entrada.knownBy ? (
                      <p className="diario__saben">Lo saben: {entrada.knownBy}</p>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </Seccion>
        );
      })}
      {cuentas.length > 0 ? (
        <Seccion titulo="Cuentas">
          {cuentas.map((cuenta) => {
            const pasos = Math.max(0, Math.trunc(cuenta.start));
            const llenos = Math.max(0, Math.min(pasos, Math.trunc(cuenta.now)));
            return (
              <article key={cuenta.id} className="diario__cuenta">
                <div className="diario__cuenta-cabeza">
                  <h4 className="diario__entrada-titulo">{cuenta.name}</h4>
                  <span className="diario__cuenta-numero">
                    {llenos} de {pasos}
                  </span>
                </div>
                <div
                  className="diario__pasos"
                  role="img"
                  aria-label={`${cuenta.name}: ${llenos} de ${pasos} pasos`}
                >
                  {Array.from({ length: pasos }, (_, indice) => (
                    <span
                      key={indice}
                      className={`diario__paso${indice < llenos ? ' diario__paso--lleno' : ''}`}
                      aria-hidden="true"
                    />
                  ))}
                </div>
                <p className="diario__cuenta-tipo">{tipoCuenta(cuenta.kind)}</p>
              </article>
            );
          })}
        </Seccion>
      ) : null}
    </section>
  );
}

export default Diario;
