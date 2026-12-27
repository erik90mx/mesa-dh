import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
  BookOpen,
  ChevronRight,
  EyeOff,
  KeyRound,
  MoreVertical,
  Pencil,
  Play,
  Plus,
  Users,
} from 'lucide-react';
import type { CampaignCard, CampaignView, Character } from '../../shared/types.ts';
import {
  ApiError,
  deleteCampaign,
  getCampaign,
  getCampaigns,
  goLogin,
  patchCampaign,
} from '../api.ts';
import { Enlace, go } from '../router.ts';
import { appConfirm } from '@/components/ui/ConfirmDialog';
import { retratoDe } from '../store/content.ts';
import { useMe } from '../store/me.ts';
import {
  Boton,
  Campo,
  Cargando,
  Dado,
  Encabezado,
  Hoja,
  Retrato,
  SelectorJuego,
  avisar,
} from '../kit/index.ts';
import {
  codigoValido,
  datosPartida,
  fechaRelativa,
  limpiarCodigo,
  nivelDePartida,
  turnLabel,
} from '../textos.ts';
import { COMPATIBLE, NOMBRE_JUEGO } from '../../shared/ruta.ts';
import './Inicio.css';

function mensajeDeError(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return 'No se pudo completar la acción. Revisa tu red e inténtalo de nuevo.';
}

function fechaDe(valor: string): string {
  const texto = fechaRelativa(valor);
  return texto ? `, ${texto}` : '';
}

interface MiembroDestacado {
  id: string;
  nombre: string;
  avatar: string | null;
  personaje: Character | null;
  nombrePersonaje: string | null;
}

export default function Inicio() {
  const me = useMe();
  const [campaigns, setCampaigns] = useState<CampaignCard[] | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [recarga, setRecarga] = useState(0);
  const [vistaDestacada, setVistaDestacada] = useState<CampaignView | null>(null);
  const [menuAbierto, setMenuAbierto] = useState<string | null>(null);

  const [unirmeAbierto, setUnirmeAbierto] = useState(false);
  const [codigo, setCodigo] = useState('');
  const [errorCodigo, setErrorCodigo] = useState<string | undefined>(undefined);

  const [renombrando, setRenombrando] = useState<CampaignCard | null>(null);
  const [tituloNuevo, setTituloNuevo] = useState('');
  const [errorTitulo, setErrorTitulo] = useState<string | undefined>(undefined);
  const [guardandoTitulo, setGuardandoTitulo] = useState(false);

  const [ocultandoId, setOcultandoId] = useState<string | null>(null);
  const ocultandoRef = useRef(false);

  useEffect(() => {
    let vivo = true;
    getCampaigns()
      .then((lista) => {
        if (vivo) setCampaigns(lista);
      })
      .catch((error: unknown) => {
        if (vivo) setErrorCarga(mensajeDeError(error));
      });
    return () => {
      vivo = false;
    };
  }, [recarga]);

  const destacada = campaigns?.[0] ?? null;
  const idDestacada = destacada?.id ?? null;

  useEffect(() => {
    if (!idDestacada) return undefined;
    let vivo = true;
    getCampaign(idDestacada)
      .then((vista) => {
        if (vivo) setVistaDestacada(vista);
      })
      .catch(() => {
        if (vivo) setVistaDestacada(null);
      });
    return () => {
      vivo = false;
    };
  }, [idDestacada]);

  const cuenta = me ? (
    <span className="inicio__cuenta">
      <Retrato src={me.avatar} nombre={me.name} tam={36} alt={`Cuenta de ${me.name}`} />
      <span className="inicio__cuenta-nombre">{me.name}</span>
    </span>
  ) : me === null ? (
    <Boton variante="discreto" onClick={goLogin}>
      Entrar
    </Boton>
  ) : null;

  const abrirUnirme = (): void => {
    setCodigo('');
    setErrorCodigo(undefined);
    setUnirmeAbierto(true);
  };

  const enviarUnirme = (evento: FormEvent<HTMLFormElement>): void => {
    evento.preventDefault();
    const limpio = limpiarCodigo(codigo);
    if (!codigoValido(limpio)) {
      setErrorCodigo('El código tiene 6 letras, sin números ni espacios.');
      return;
    }
    setUnirmeAbierto(false);
    go(`/unirme/${limpio}`);
  };

  const abrirRenombrar = (card: CampaignCard): void => {
    setRenombrando(card);
    setTituloNuevo(card.title);
    setErrorTitulo(undefined);
  };

  const guardarTitulo = async (evento: FormEvent<HTMLFormElement>): Promise<void> => {
    evento.preventDefault();
    if (!renombrando || guardandoTitulo) return;
    const limpio = tituloNuevo.trim();
    if (!limpio) {
      setErrorTitulo('Escribe un título para la partida.');
      return;
    }
    setGuardandoTitulo(true);
    try {
      const vista = await patchCampaign(renombrando.id, { title: limpio });
      setCampaigns((previos) =>
        previos ? previos.map((card) => (card.id === renombrando.id ? { ...card, title: vista.title } : card)) : previos,
      );
      avisar('Título cambiado.', { tono: 'exito' });
      setRenombrando(null);
      setMenuAbierto(null);
    } catch (error) {
      setErrorTitulo(mensajeDeError(error));
    } finally {
      setGuardandoTitulo(false);
    }
  };

  const ocultar = async (card: CampaignCard): Promise<void> => {
    if (ocultandoId || ocultandoRef.current) return;
    ocultandoRef.current = true;
    try {
      const confirmado = await appConfirm(
        `«${card.title || 'Partida sin título'}» desaparecerá de tu lista. Las demás personas de la partida la conservan.`,
        { title: '¿Ocultar la partida?', actionLabel: 'Ocultar', tone: 'danger' },
      );
      if (!confirmado) return;
      setOcultandoId(card.id);
      await deleteCampaign(card.id);
      setCampaigns((previos) => (previos ? previos.filter((item) => item.id !== card.id) : previos));
      avisar('La partida se ocultó de tu lista.', { tono: 'exito' });
      setMenuAbierto(null);
    } catch (error) {
      avisar(mensajeDeError(error), { tono: 'error' });
    } finally {
      ocultandoRef.current = false;
      setOcultandoId(null);
    }
  };

  const restantes = campaigns ? campaigns.slice(1) : [];
  const vistaValida = vistaDestacada && vistaDestacada.id === idDestacada ? vistaDestacada : null;
  const nivel = vistaValida ? nivelDePartida(vistaValida.characters) : 1;
  const miembrosDestacada: MiembroDestacado[] = !destacada
    ? []
    : vistaValida
      ? vistaValida.members.map((miembro) => {
          const entrada = miembro.characterId
            ? vistaValida.characters.find((candidato) => candidato.character.id === miembro.characterId)
            : undefined;
          const personaje = entrada?.character ?? null;
          return {
            id: miembro.userId,
            nombre: miembro.name,
            avatar: miembro.avatar,
            personaje,
            nombrePersonaje: personaje?.name ?? null,
          };
        })
      : destacada.members.map((miembro, indice) => ({
          id: `${miembro.name}-${indice}`,
          nombre: miembro.name,
          avatar: miembro.avatar,
          personaje: null,
          nombrePersonaje: miembro.characterName,
        }));
  return (
    <div className="inicio">
      <Encabezado titulo={NOMBRE_JUEGO} subtitulo={COMPATIBLE} cuenta={cuenta} />
      <SelectorJuego nota={false} />

      {errorCarga && campaigns === null ? (
        <section className="inicio__estado" role="alert">
          <p>{errorCarga}</p>
          <Boton
            variante="secundario"
            onClick={() => {
              setErrorCarga(null);
              setRecarga((valor) => valor + 1);
            }}
          >
            Reintentar
          </Boton>
        </section>
      ) : campaigns === null ? (
        <Cargando texto="Cargando tus partidas…" />
      ) : campaigns.length === 0 ? (
        <>
          <section className="inicio__vacio" aria-labelledby="inicio-vacio-titulo">
            <div className="inicio__dados" aria-hidden="true">
              <Dado tono="esperanza" valor={null} tam={96} />
              <Dado tono="miedo" valor={null} tam={96} />
            </div>
            <h2 id="inicio-vacio-titulo" className="inicio__vacio-titulo">
              Todavía no hay partidas
            </h2>
            <p className="inicio__vacio-texto">
              Dos dados deciden todo: uno de Esperanza y uno de Miedo. Tú cuentas qué haces; el DJ responde.
            </p>
            <Enlace to="/nueva" className="boton boton--principal inicio__vacio-accion">
              <Plus size={20} strokeWidth={1.75} aria-hidden="true" />
              <span>Crear mi primera partida</span>
            </Enlace>
          </section>
          <section className="inicio__acciones inicio__acciones--vacio" aria-label="Acciones">
            <Boton
              variante="secundario"
              icono={<KeyRound size={20} strokeWidth={1.75} />}
              className="inicio__accion"
              onClick={abrirUnirme}
            >
              Unirme con un código
            </Boton>
            <Enlace to="/personajes" className="boton boton--secundario inicio__accion">
              <Users size={20} strokeWidth={1.75} aria-hidden="true" />
              <span>Mis personajes</span>
            </Enlace>
            <Enlace to="/reglas" className="boton boton--secundario inicio__accion">
              <BookOpen size={20} strokeWidth={1.75} aria-hidden="true" />
              <span>Cómo se juega</span>
            </Enlace>
          </section>
        </>
      ) : (
        <>
          {destacada ? (
            <section className="inicio__destacada" aria-labelledby="inicio-destacada-titulo">
              <div className="inicio__arte">
                {destacada.cover ? (
                  <img
                    className="inicio__arte-img"
                    src={destacada.cover}
                    alt=""
                    onError={(evento) => {
                      evento.currentTarget.style.display = 'none';
                    }}
                  />
                ) : null}
              </div>
              <div className="inicio__destacada-cuerpo">
                <h2 id="inicio-destacada-titulo" className="inicio__titulo">
                  {destacada.title || 'Partida sin título'}
                </h2>
                <p className="inicio__datos">
                  {datosPartida(destacada.chapter, nivel, turnLabel(vistaValida ?? destacada))}
                </p>

                {miembrosDestacada.length > 0 ? (
                  <div className="inicio__jugadores">
                    <span className="inicio__jugadores-etiqueta">Juegan</span>
                    <ul className="inicio__miembros">
                      {miembrosDestacada.map((miembro) => {
                        const nombreRetrato = miembro.personaje ? miembro.personaje.name : miembro.nombre;
                        const retrato = miembro.personaje
                          ? retratoDe(miembro.personaje)
                          : miembro.avatar;
                        return (
                          <li key={miembro.id} className="inicio__miembro">
                            <Retrato
                              src={retrato}
                              nombre={nombreRetrato}
                              alt={`Retrato de ${nombreRetrato}`}
                              tam={32}
                            />
                            <span>
                              {miembro.nombre}
                              {miembro.nombrePersonaje ? `, ${miembro.nombrePersonaje}` : ''}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : null}

                <div className="inicio__destacada-accion">
                  <Enlace to={`/partida/${destacada.id}`} className="boton boton--principal">
                    <Play size={20} strokeWidth={1.75} aria-hidden="true" />
                    <span>Seguir jugando</span>
                  </Enlace>
                </div>
              </div>
            </section>
          ) : null}

          <section className="inicio__acciones" aria-label="Acciones">
            <Enlace to="/nueva" className="boton boton--secundario inicio__accion">
              <Plus size={20} strokeWidth={1.75} aria-hidden="true" />
              <span>Nueva partida</span>
            </Enlace>
            <Boton variante="secundario" icono={<KeyRound size={20} strokeWidth={1.75} />} className="inicio__accion" onClick={abrirUnirme}>
              Unirme con un código
            </Boton>
            <Enlace to="/personajes" className="boton boton--secundario inicio__accion">
              <Users size={20} strokeWidth={1.75} aria-hidden="true" />
              <span>Mis personajes</span>
            </Enlace>
            <Enlace to="/reglas" className="boton boton--secundario inicio__accion">
              <BookOpen size={20} strokeWidth={1.75} aria-hidden="true" />
              <span>Cómo se juega</span>
            </Enlace>
          </section>

          {restantes.length > 0 ? (
            <section className="inicio__lista" aria-labelledby="inicio-otras">
              <h2 id="inicio-otras" className="inicio__subtitulo">
                Otras partidas
              </h2>
              <ul className="inicio__filas">
                {restantes.map((card) => (
                  <li key={card.id} className="inicio__fila">
                    <Enlace to={`/partida/${card.id}`} className="inicio__fila-principal">
                      <Retrato src={card.cover} nombre={card.title || 'Partida'} alt="" tam={48} />
                      <span className="inicio__fila-texto">
                        <span className="inicio__fila-titulo">{card.title || 'Partida sin título'}</span>
                        <span className="inicio__fila-meta">
                          Capítulo {card.chapter.number}
                          {card.chapter.title ? `, ${card.chapter.title}` : ''}
                        </span>
                        <span className="inicio__fila-meta">
                          {turnLabel(card)}
                          {fechaDe(card.updatedAt)}
                        </span>
                      </span>
                      <ChevronRight className="inicio__fila-flecha" size={20} strokeWidth={1.75} aria-hidden="true" />
                    </Enlace>
                    {card.isOwner ? (
                      <details
                        className="inicio__menu"
                        open={menuAbierto === card.id}
                        onToggle={(evento) => {
                          const abierto = evento.currentTarget.open;
                          setMenuAbierto((actual) => (abierto ? card.id : actual === card.id ? null : actual));
                        }}
                      >
                        <summary className="inicio__menu-boton" aria-label={`Opciones de ${card.title || 'la partida'}`}>
                          <MoreVertical size={20} strokeWidth={1.75} aria-hidden="true" />
                        </summary>
                        <div className="inicio__menu-panel">
                          <Boton
                            variante="discreto"
                            icono={<Pencil size={20} strokeWidth={1.75} />}
                            onClick={() => abrirRenombrar(card)}
                          >
                            Cambiar título
                          </Boton>
                          <Boton
                            variante="discreto"
                            icono={<EyeOff size={20} strokeWidth={1.75} />}
                            busy={ocultandoId === card.id ? 'Ocultando…' : false}
                            onClick={() => void ocultar(card)}
                          >
                            Ocultar partida
                          </Boton>
                        </div>
                      </details>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}

      <Hoja
        abierto={unirmeAbierto}
        onCerrar={() => setUnirmeAbierto(false)}
        titulo="Unirme con un código"
        pie={
          <div className="inicio__hoja-pie">
            <Boton
              variante="principal"
              type="submit"
              form="inicio-form-unirme"
              disabled={!codigoValido(codigo)}
            >
              Unirme
            </Boton>
            <Boton variante="discreto" onClick={() => setUnirmeAbierto(false)}>
              Cancelar
            </Boton>
          </div>
        }
      >
        <form id="inicio-form-unirme" className="inicio__formulario" onSubmit={enviarUnirme} noValidate>
          <Campo
            id="inicio-codigo"
            etiqueta="Código para invitar"
            ayuda="Son 6 letras, sin números. No importan las mayúsculas: las ponemos por ti."
            valor={codigo}
            onChange={(evento) => {
              setCodigo(limpiarCodigo(evento.target.value));
              setErrorCodigo(undefined);
            }}
            error={errorCodigo}
            maxLength={6}
            placeholder="ABCDEF"
            autoComplete="off"
          />
        </form>
      </Hoja>

      <Hoja
        abierto={renombrando !== null}
        onCerrar={() => {
          if (!guardandoTitulo) setRenombrando(null);
        }}
        titulo="Cambiar título"
        pie={
          <div className="inicio__hoja-pie">
            <Boton
              variante="principal"
              type="submit"
              form="inicio-form-titulo"
              busy={guardandoTitulo ? 'Guardando…' : false}
            >
              Guardar
            </Boton>
            <Boton variante="discreto" onClick={() => setRenombrando(null)} disabled={guardandoTitulo}>
              Cancelar
            </Boton>
          </div>
        }
      >
        {renombrando ? (
          <form id="inicio-form-titulo" className="inicio__formulario" onSubmit={guardarTitulo} noValidate>
            <Campo
              id="inicio-titulo"
              etiqueta="Título de la partida"
              valor={tituloNuevo}
              onChange={(evento) => {
                setTituloNuevo(evento.target.value);
                setErrorTitulo(undefined);
              }}
              error={errorTitulo}
              maxLength={60}
              contador
              required
            />
          </form>
        ) : null}
      </Hoja>

    </div>
  );
}
