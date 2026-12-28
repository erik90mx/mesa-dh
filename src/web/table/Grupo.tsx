import { useState } from 'react';
import type { CharacterView } from '../../shared/types.ts';
import { Casillas } from '../kit/Casillas.tsx';
import { Hoja } from '../kit/Hoja.tsx';
import { Retrato } from '../kit/Retrato.tsx';
import { HojaPersonaje } from '../sheet/HojaPersonaje.tsx';
import { retratoDe } from '../store/content.ts';
import { useMesa } from '../store/mesa.tsx';
import './Grupo.css';

function estadoDePersonaje(entrada: CharacterView): string {
  const estado = entrada.character.status;
  if (estado === 'dead') return 'Muerto';
  if (estado === 'down') return 'Caído';
  if (estado === 'retired') return 'Retirado';
  return '';
}

export function Grupo() {
  const { view } = useMesa();
  const [abiertoId, setAbiertoId] = useState<string | null>(null);
  const personajes = view?.characters ?? [];
  const seleccionado = abiertoId
    ? personajes.find((entrada) => entrada.character.id === abiertoId) ?? null
    : null;

  if (personajes.length === 0) {
    return (
      <section className="grupo" aria-label="Grupo">
          <p className="grupo__vacio">Todavía no hay personajes en la mesa.</p>
      </section>
    );
  }

  return (
    <section className="grupo" aria-label="Grupo">
      <div className="grupo__lista">
        {personajes.map((entrada) => {
          const { character, sheet } = entrada;
          const estado = estadoDePersonaje(entrada);
          return (
            <button
              key={character.id}
              type="button"
              className="grupo__personaje"
              onClick={() => setAbiertoId(character.id)}
              aria-label={`Abrir hoja de ${character.name}`}
            >
              <Retrato
                src={retratoDe(character)}
                nombre={character.name}
                tam={40}
                alt={`Retrato de ${character.name}`}
              />
              <span className="grupo__datos">
                <span className="grupo__nombre">
                  {character.name}
                  {estado ? <span className="grupo__estado">{estado}</span> : null}
                </span>
                <span className="grupo__recursos">
                  <span className="grupo__recurso">
                    <span className="grupo__rotulo">PV</span>
                    <Casillas tipo="pv" total={sheet.hpMax} marcadas={character.marks.hp} compacta />
                  </span>
                  <span className="grupo__recurso">
                    <span className="grupo__rotulo">Estrés</span>
                    <Casillas tipo="estres" total={sheet.stressMax} marcadas={character.marks.stress} compacta />
                  </span>
                  <span className="grupo__recurso">
                    <span className="grupo__rotulo">Esperanza</span>
                    <Casillas tipo="esperanza" total={sheet.hopeMax} marcadas={character.hope} compacta />
                  </span>
                  <span className="grupo__recurso">
                    <span className="grupo__rotulo">Armadura</span>
                    <Casillas tipo="armadura" total={sheet.armorMax} marcadas={character.marks.armor} compacta />
                  </span>
                </span>
                {character.conditions.length > 0 ? (
                  <span className="grupo__condiciones">
                    {character.conditions.map((condicion) => (
                      <span key={condicion.id} className="grupo__condicion">
                        {condicion.name}
                      </span>
                    ))}
                  </span>
                ) : null}
              </span>
            </button>
          );
        })}
      </div>
      <Hoja
        abierto={Boolean(seleccionado)}
        onCerrar={() => setAbiertoId(null)}
        titulo={seleccionado ? seleccionado.character.name : undefined}
      >
        {seleccionado ? <HojaPersonaje view={seleccionado} mesa /> : null}
      </Hoja>
    </section>
  );
}

