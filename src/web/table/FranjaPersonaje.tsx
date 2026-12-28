import { useEffect, useState } from 'react';
import { UserPlus } from 'lucide-react';
import type { CharacterView } from '../../shared/types.ts';
import { ApiError, getCharacters, seatCharacter } from '../api.ts';
import { Enlace } from '../router.ts';
import { retratoDe } from '../store/content.ts';
import { useMesa } from '../store/mesa.tsx';
import { Boton } from '../kit/Boton.tsx';
import { Casillas } from '../kit/Casillas.tsx';
import { Hoja } from '../kit/Hoja.tsx';
import { Retrato } from '../kit/Retrato.tsx';
import { avisar } from '../kit/Avisos.tsx';
import { HojaPersonaje } from '../sheet/HojaPersonaje.tsx';
import './FranjaPersonaje.css';

function mensajeDeError(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return 'No se pudo completar la acción. Revisa tu red e inténtalo de nuevo.';
}

export function ElegirPersonaje() {
  const { view, ix } = useMesa();
  const [personajes, setPersonajes] = useState<CharacterView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recarga, setRecarga] = useState(0);
  const [sentandoId, setSentandoId] = useState<string | null>(null);
  const viewId = view?.id ?? null;

  useEffect(() => {
    if (!viewId) return undefined;
    let vivo = true;
    getCharacters()
      .then((lista) => {
        if (vivo) {
          setPersonajes(lista);
          setError(null);
        }
      })
      .catch((fallo: unknown) => {
        if (vivo) setError(mensajeDeError(fallo));
      });
    return () => {
      vivo = false;
    };
  }, [viewId, recarga]);

  if (!view) return null;
  const libres = (personajes ?? []).filter((entrada) => entrada.character.campaignId === null);

  const sentar = async (characterId: string): Promise<void> => {
    if (sentandoId) return;
    setSentandoId(characterId);
    try {
      await seatCharacter(view.id, characterId);
      setPersonajes((previos) =>
        previos
          ? previos.map((entrada) =>
              entrada.character.id === characterId
                ? { ...entrada, character: { ...entrada.character, campaignId: view.id } }
                : entrada,
            )
          : previos,
      );
    } catch (fallo) {
      avisar(mensajeDeError(fallo), { tono: 'error' });
    } finally {
      setSentandoId(null);
    }
  };

  return (
    <section className="elegir" aria-label="Elegir personaje">
      <div className="elegir__cabecera">
        <h2 className="elegir__titulo">Elige con quién juegas</h2>
        <Enlace
          to={`/personajes/nuevo?partida=${encodeURIComponent(view.id)}`}
          className="boton boton--secundario elegir__crear"
        >
          <UserPlus size={20} strokeWidth={1.75} aria-hidden="true" />
          <span>Crear personaje</span>
        </Enlace>
      </div>
      {error ? (
        <div className="elegir__aviso" role="alert">
          <p>{error}</p>
          <Boton
            variante="secundario"
            onClick={() => {
              setError(null);
              setRecarga((valor) => valor + 1);
            }}
          >
            Reintentar
          </Boton>
        </div>
      ) : personajes === null ? (
        <p className="elegir__nota">Cargando tus personajes…</p>
      ) : libres.length === 0 ? (
        <p className="elegir__nota">
          No tienes personajes libres para sentar. Crea uno para entrar a la mesa.
        </p>
      ) : (
        <ul className="elegir__lista">
          {libres.map((entrada) => {
            const personaje = entrada.character;
            const clase = ix?.cls(personaje.classId)?.name ?? null;
            return (
              <li key={personaje.id} className="elegir__fila">
                <Retrato
                  src={retratoDe(personaje)}
                  nombre={personaje.name}
                  alt={`Retrato de ${personaje.name}`}
                  tam={44}
                />
                <div className="elegir__info">
                  <p className="elegir__nombre">{personaje.name}</p>
                  <p className="elegir__datos">
                    {clase ? `${clase}, ` : ''}nivel {personaje.level}
                  </p>
                </div>
                <Boton
                  variante="secundario"
                  busy={sentandoId === personaje.id ? 'Sentando…' : false}
                  disabled={sentandoId !== null}
                  onClick={() => void sentar(personaje.id)}
                >
                  Sentar
                </Boton>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function FranjaPersonaje() {
  const { mine } = useMesa();
  const [abierto, setAbierto] = useState(false);

  if (!mine) return null;
  const { character, sheet } = mine;
  const condiciones = character.conditions ?? [];
  const nivelPendiente = character.level + (character.levelsPending ?? 0);

  return (
    <>
      <section className="franja" aria-label={`Personaje ${character.name}`}>
        <button
          type="button"
          className="franja__boton"
          onClick={() => setAbierto(true)}
          aria-label={`Abrir hoja de ${character.name}`}
        >
          <Retrato src={retratoDe(character)} nombre={character.name} tam={32} />
          <span className="franja__identidad">
            <span className="franja__linea-superior">
              <span className="franja__nombre">{character.name}</span>
              {character.levelsPending > 0 ? (
                <span className="franja__nivel">Sube a nivel {nivelPendiente}</span>
              ) : null}
            </span>
            {condiciones.length > 0 ? (
              <span className="franja__condiciones">
                {condiciones.map((condicion) => (
                  <span key={condicion.id} className="franja__condicion" title={condicion.until || condicion.name}>
                    {condicion.name}
                  </span>
                ))}
              </span>
            ) : null}
          </span>
          <span className="franja__recursos">
            <span className="franja__recurso" title="PV">
              <Casillas tipo="pv" total={sheet.hpMax} marcadas={character.marks.hp} compacta />
            </span>
            <span className="franja__recurso" title="Estrés">
              <Casillas tipo="estres" total={sheet.stressMax} marcadas={character.marks.stress} compacta />
            </span>
            <span className="franja__recurso" title="Esperanza">
              <Casillas tipo="esperanza" total={sheet.hopeMax} marcadas={character.hope} compacta />
            </span>
            {sheet.armorMax > 0 ? (
              <span className="franja__recurso" title="Armadura">
                <Casillas
                  tipo="armadura"
                  total={sheet.armorMax}
                  marcadas={character.marks.armor}
                  compacta
                />
              </span>
            ) : null}
          </span>
        </button>
      </section>
      <Hoja abierto={abierto} onCerrar={() => setAbierto(false)} titulo="Hoja de personaje">
        <HojaPersonaje view={mine} mesa />
      </Hoja>
    </>
  );
}

export default FranjaPersonaje;
