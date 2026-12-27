import { useState } from 'react';
import { useMesa } from '../store/mesa.tsx';
import { Hoja } from '../kit/Hoja.tsx';
import { Retrato } from '../kit/Retrato.tsx';
import { Texto } from '../kit/Texto.tsx';
import { NOMBRE_DISTANCIA, NOMBRE_TIPO_ADVERSARIO } from '../labels.ts';
import { claseSalud, palabraSalud } from './reglas.ts';
import './Adversarios.css';

export function Adversarios() {
  const { view } = useMesa();
  const [seleccionado, setSeleccionado] = useState<string | null>(null);

  if (!view) return null;
  const adversarios = view.scene.adversaries;
  if (adversarios.length === 0) return null;

  const detalle = seleccionado
    ? adversarios.find((adversario) => adversario.id === seleccionado) ?? null
    : null;
  const nombresPersonajes = new Map(
    view.characters.map((entrada) => [entrada.character.id, entrada.character.name]),
  );

  return (
    <section className="adversarios" aria-label="Adversarios de la escena">
      <ul className="adversarios__lista">
        {adversarios.map((adv) => {
          const estado = claseSalud(adv.health);
          const actua = view.turn.activated.includes(adv.id);
          const clases = [
            'adversarios__ficha',
            adv.defeated ? 'adversarios__ficha--caido' : '',
            actua ? 'adversarios__ficha--actua' : '',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <li key={adv.id} className="adversarios__item">
              <button
                type="button"
                className={clases}
                onClick={() => setSeleccionado(adv.id)}
                title={adv.name}
              >
                <Retrato src={adv.portrait} nombre={adv.name} tam={32} />
                <span className="adversarios__texto">
                  <span className="adversarios__nombre">{adv.name}</span>
                  <span className="adversarios__detalle">
                    <span className={`adversarios__estado adversarios__estado--${estado}`}>
                      {palabraSalud(adv.health)}
                    </span>
                    <span className="adversarios__distancia">{NOMBRE_DISTANCIA[adv.range] ?? 'distancia desconocida'}</span>
                    {adv.conditions.map((condicion) => (
                      <span key={condicion.id} className="adversarios__condicion">
                        {condicion.name}
                      </span>
                    ))}
                  </span>
                </span>
                {actua ? <span className="adversarios__actua">Actúa</span> : null}
              </button>
            </li>
          );
        })}
      </ul>

      <Hoja
        abierto={Boolean(detalle)}
        onCerrar={() => setSeleccionado(null)}
        titulo={detalle?.name ?? 'Adversario'}
      >
        {detalle ? (
          <div className="adversarios__hoja">
            <div className="adversarios__hoja-cabecera">
              <Retrato src={detalle.portrait} nombre={detalle.name} tam={56} />
              <div>
                <p className="adversarios__hoja-tipo">
                  {NOMBRE_TIPO_ADVERSARIO[detalle.type] ?? 'Adversario'}
                </p>
                <p className={`adversarios__hoja-estado adversarios__estado--${claseSalud(detalle.health)}`}>
                  {palabraSalud(detalle.health)}
                </p>
              </div>
            </div>
            <Texto texto={detalle.text} />
            <p className="adversarios__hoja-dato">
              Distancia: {NOMBRE_DISTANCIA[detalle.range] ?? 'desconocida'}.
            </p>
            {detalle.difficulty !== null ? (
              <p className="adversarios__hoja-dato">Dificultad {detalle.difficulty}.</p>
            ) : (
              <p className="adversarios__hoja-dato">Aún no conoces su Dificultad.</p>
            )}
            <p className="adversarios__hoja-dato">
              {detalle.engaged.length > 0
                ? `Pelea cuerpo a cuerpo con ${detalle.engaged
                    .map((id) => nombresPersonajes.get(id) ?? id)
                    .join(', ')}.`
                : 'No está cuerpo a cuerpo con nadie.'}
            </p>
            {detalle.conditions.length > 0 ? (
              <div className="adversarios__hoja-condiciones">
                <h3>Condiciones</h3>
                <ul>
                  {detalle.conditions.map((condicion) => (
                    <li key={condicion.id}>
                      {condicion.name}
                      {condicion.until ? `: ${condicion.until}` : ''}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </Hoja>
    </section>
  );
}

export default Adversarios;
