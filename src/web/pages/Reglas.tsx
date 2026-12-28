import { useEffect, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import type { Domain } from '../../shared/types.ts';
import type { ContentIndex } from '../../engine/content.ts';
import { useContent } from '../store/content.ts';
import {
  NOMBRE_DANO,
  NOMBRE_DISTANCIA,
  NOMBRE_DOMINIO,
  NOMBRE_RANGO,
  NOMBRE_RASGO,
  DOMINIOS,
} from '../labels.ts';
import { Boton, Campo, Cargando, Carta, Dado, Encabezado, Plegado, Texto } from '../kit/index.ts';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import './Reglas.css';

export const AVISO_LICENCIA =
  'This product includes materials from the Daggerheart System Reference Document 2.0, © Critical Role, LLC. All rights reserved, under the terms of the Darrington Press Community Gaming (DPCGL) License. More information can be found at https://www.daggerheart.com. The material has been modified: translated into Spanish and converted into structured data, building on previous modifications by Foundryborne, erizocosmico and JHerrin00.';

type PestanaReglas = 'juego' | 'cartas' | 'clases' | 'herencia' | 'equipo';

const PESTANAS: { value: PestanaReglas; label: string }[] = [
  { value: 'juego', label: 'Cómo se juega' },
  { value: 'cartas', label: 'Cartas' },
  { value: 'clases', label: 'Clases' },
  { value: 'herencia', label: 'Herencia' },
  { value: 'equipo', label: 'Equipo' },
];

const CLAVES_PESTANA: readonly PestanaReglas[] = PESTANAS.map((pestana) => pestana.value);
const DOMINIOS_LISTA = Object.keys(DOMINIOS) as Domain[];
const NIVELES = Array.from({ length: 10 }, (_, indice) => indice + 1);
const LIMITE = 20;

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function esPestana(valor: string | null): valor is PestanaReglas {
  return valor !== null && (CLAVES_PESTANA as readonly string[]).includes(valor);
}

function pestanaDeUrl(): PestanaReglas {
  if (typeof window === 'undefined') return 'juego';
  const valor = new URLSearchParams(window.location.search).get('ver');
  return esPestana(valor) ? valor : 'juego';
}

function etiquetaNombre(nombre: string, nombreEn?: string) {
  return (
    <span className="reglas__plegado-titulo">
      <span>{nombre}</span>
      {nombreEn && nombreEn !== nombre ? <span className="reglas__en">{nombreEn}</span> : null}
    </span>
  );
}

interface UnidadLista {
  singular: string;
  plural: string;
}

interface ListaBuscableProps<T> {
  id: string;
  etiqueta: string;
  placeholder: string;
  elementos: readonly T[];
  textoDe: (item: T) => string;
  render: (item: T) => ReactNode;
  vacio: string;
  unidad: UnidadLista;
  claseLista?: string;
}

function ListaBuscable<T>({
  id,
  etiqueta,
  placeholder,
  elementos,
  textoDe,
  render,
  vacio,
  unidad,
  claseLista = 'reglas__rejilla',
}: ListaBuscableProps<T>) {
  const [consulta, setConsulta] = useState('');
  const [limite, setLimite] = useState(LIMITE);
  const consultaNormalizada = normalizar(consulta.trim());
  const filtrados = consultaNormalizada
    ? elementos.filter((item) => normalizar(textoDe(item)).includes(consultaNormalizada))
    : elementos;
  const visibles = filtrados.slice(0, limite);
  const restantes = filtrados.length - visibles.length;

  return (
    <div className="reglas__lista">
      <Campo
        id={id}
        etiqueta={etiqueta}
        tipo="search"
        valor={consulta}
        onChange={(evento) => {
          setConsulta(evento.target.value);
          setLimite(LIMITE);
        }}
        placeholder={placeholder}
        autoComplete="off"
      />
      <div className="reglas__resultado">
        <p role="status" aria-live="polite" className="reglas__cuenta">
          {filtrados.length} {filtrados.length === 1 ? unidad.singular : unidad.plural}
        </p>
        {consulta.trim() ? (
          <Boton
            variante="discreto"
            onClick={() => {
              setConsulta('');
              setLimite(LIMITE);
            }}
          >
            Limpiar búsqueda
          </Boton>
        ) : null}
      </div>
      {filtrados.length === 0 ? (
        <p className="reglas__nota">{vacio}</p>
      ) : (
        <>
          <div className={claseLista}>{visibles.map(render)}</div>
          {restantes > 0 ? (
            <div className="reglas__mas">
              <Boton variante="secundario" onClick={() => setLimite((valor) => valor + LIMITE)}>
                Ver más
              </Boton>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

function ContenidoJuego() {
  return (
    <section className="reglas__seccion" aria-labelledby="reglas-rapido">
      <h2 id="reglas-rapido" className="reglas__titulo">
        Las reglas en dos minutos
      </h2>

      <div className="reglas__dados">
        <div className="reglas__dado">
          <Dado tono="esperanza" valor={9} tam={88} />
          <span className="reglas__dado-nombre">Esperanza</span>
        </div>
        <div className="reglas__dado">
          <Dado tono="miedo" valor={4} tam={88} />
          <span className="reglas__dado-nombre">Miedo</span>
        </div>
        <p className="reglas__dados-texto">
          En cada acción tiras los dos dados y sumas el rasgo que toque. En el ejemplo, 9 de Esperanza, 4 de Miedo y 2 de
          Agilidad dan 15 contra la dificultad.
        </p>
      </div>

      <div className="reglas__bloques">
        <article className="reglas__bloque">
          <h3>Los dados</h3>
          <p>
            Cada acción se resuelve con dos dados de doce caras: uno de Esperanza y otro de Miedo. Suma los dos al rasgo
            que toque y compáralo con la dificultad. Si los dados salen iguales es un crítico: aciertas, ganas 1 de
            Esperanza y liberas 1 de Estrés.
          </p>
        </article>
        <article className="reglas__bloque">
          <h3>Esperanza</h3>
          <p>
            Empiezas con 2 y puedes tener hasta 6. Ganas 1 cuando tu dado de Esperanza supera al de Miedo o cuando haces
            un crítico. La gastas para ayudar a alguien, para sumar una Experiencia o para pagar habilidades.
          </p>
        </article>
        <article className="reglas__bloque">
          <h3>Miedo</h3>
          <p>
            Cuando el dado de Miedo supera al de Esperanza, el DJ gana 1 de Miedo aunque tengas éxito. Empieza con 1 por
            personaje y llega hasta 12. El DJ lo gasta para interrumpir, activar adversarios o endurecer la escena.
          </p>
        </article>
        <article className="reglas__bloque">
          <h3>Daño</h3>
          <p>
            Con el arma tiras tantos dados como tu Competencia y sumas el fijo. Compara el total con tus umbrales Mayor y
            Grave: desde Mayor marcas 2 puntos de vida, PV, y desde Grave 3; por debajo, 1. La armadura o el Estrés pueden
            bajar la gravedad un paso.
          </p>
        </article>
        <article className="reglas__bloque">
          <h3>Combate</h3>
          <p>
            No hay orden de turnos: actúa quien quiera, y el DJ responde cuando fallas o sale Miedo. En el tablero, 1
            casilla es cuerpo a cuerpo; hasta 3, muy cerca; hasta 6, cerca; hasta 12, lejos. Entre una acción y otra
            caminas hasta 6 casillas sin tirar. Toca una casilla para ver el camino, o a un adversario para atacarlo.
          </p>
        </article>
        <article className="reglas__bloque">
          <h3>Tu equipo</h3>
          <p>
            Tu hoja muestra lo que llevas y, en la figura, lo que traes puesto. Toca un lugar del cuerpo para ver qué va
            ahí y ponértelo, guardarlo o soltarlo; también puedes decírselo al DJ. En peligro, empuñar un arma guardada
            cuesta 1 de Estrés y la armadura no se cambia.
          </p>
        </article>
        <article className="reglas__bloque">
          <h3>Descanso</h3>
          <p>
            Un descanso corto da 2 acciones de descanso para curar 1d4 + rango de PV o Estrés, reparar armadura o
            prepararse y ganar 1 de Esperanza. Después de tres cortos seguidos hace falta uno largo: ahí se recupera todo
            y se avanza un proyecto.
          </p>
        </article>
        <article className="reglas__bloque">
          <h3>Muerte</h3>
          <p>
            Al marcar el último PV eliges: Gloria, una última acción crítica antes de despedirte; Evitar la muerte, que
            te deja inconsciente y puede darte una cicatriz; o Arriesgarlo todo, una tirada de dualidad donde Esperanza
            mayor te levanta y Miedo mayor te lleva.
          </p>
        </article>
        <article className="reglas__bloque">
          <h3>Mapa, historia y notas</h3>
          <p>
            El mapa, las misiones, los capítulos y la gente que conocen se llenan solos mientras juegan. En Grupo están
            las hojas y los vínculos. En Notas escribes lo que quieras recordar: el DJ lee las del grupo; las privadas
            solo las ves tú.
          </p>
        </article>
      </div>
    </section>
  );
}

function ContenidoCartas({ ix }: { ix: ContentIndex | null }) {
  const [consulta, setConsulta] = useState('');
  const [dominio, setDominio] = useState<'todos' | Domain>('todos');
  const [nivel, setNivel] = useState<'todos' | string>('todos');
  const [limite, setLimite] = useState(LIMITE);

  const consultaNormalizada = normalizar(consulta.trim());
  const cartas = ix
    ? ix.pack.cards
        .filter((card) => {
          if (dominio !== 'todos' && card.domain !== dominio) return false;
          if (nivel !== 'todos' && String(card.level) !== nivel) return false;
          if (!consultaNormalizada) return true;
          const texto = `${card.name} ${card.nameEn} ${card.text} ${NOMBRE_DOMINIO[card.domain]}`;
          return normalizar(texto).includes(consultaNormalizada);
        })
        .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name, 'es'))
    : [];
  const filtrosActivos = consulta.trim() !== '' || dominio !== 'todos' || nivel !== 'todos';
  const visibles = cartas.slice(0, limite);
  const restantes = cartas.length - visibles.length;

  const limpiarFiltros = (): void => {
    setConsulta('');
    setDominio('todos');
    setNivel('todos');
    setLimite(LIMITE);
  };

  return (
    <section className="reglas__seccion" aria-labelledby="reglas-cartas">
      <h2 id="reglas-cartas" className="reglas__titulo">
        Buscador de cartas
      </h2>

      <div className="reglas__filtros">
        <Campo
          id="reglas-buscar"
          etiqueta="Buscar"
          tipo="search"
          valor={consulta}
          onChange={(evento) => {
            setConsulta(evento.target.value);
            setLimite(LIMITE);
          }}
          placeholder="Nombre o texto de la carta"
          autoComplete="off"
        />
        <label className="reglas__filtro" htmlFor="reglas-dominio">
          <span className="reglas__filtro-etiqueta">Dominio</span>
          <select
            id="reglas-dominio"
            className="reglas__select"
            value={dominio}
            onChange={(evento) => {
              setDominio(evento.target.value as 'todos' | Domain);
              setLimite(LIMITE);
            }}
          >
            <option value="todos">Todos</option>
            {DOMINIOS_LISTA.map((clave) => (
              <option key={clave} value={clave}>
                {DOMINIOS[clave].nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="reglas__filtro" htmlFor="reglas-nivel">
          <span className="reglas__filtro-etiqueta">Nivel</span>
          <select
            id="reglas-nivel"
            className="reglas__select"
            value={nivel}
            onChange={(evento) => {
              setNivel(evento.target.value);
              setLimite(LIMITE);
            }}
          >
            <option value="todos">Todos</option>
            {NIVELES.map((numero) => (
              <option key={numero} value={String(numero)}>
                Nivel {numero}
              </option>
            ))}
          </select>
        </label>
      </div>

      {!ix ? (
        <Cargando texto="Cargando las cartas…" />
      ) : (
        <>
          <div className="reglas__resultado">
            <p role="status" aria-live="polite" className="reglas__cuenta">
              {cartas.length === 1 ? '1 carta' : `${cartas.length} cartas`}
            </p>
            {filtrosActivos ? (
              <Boton variante="discreto" onClick={limpiarFiltros}>
                Limpiar filtros
              </Boton>
            ) : null}
          </div>

          {cartas.length === 0 ? (
            <p className="reglas__nota">
              No hay cartas con esos filtros. Prueba con otro dominio, otro nivel o una búsqueda más corta.
            </p>
          ) : (
            <>
              <div className="reglas__cartas">
                {visibles.map((card) => (
                  <Carta key={card.id} carta={card} />
                ))}
              </div>
              {restantes > 0 ? (
                <div className="reglas__mas">
                  <Boton variante="secundario" onClick={() => setLimite((valor) => valor + LIMITE)}>
                    Ver más
                  </Boton>
                </div>
              ) : null}
            </>
          )}
        </>
      )}
    </section>
  );
}

function ContenidoClases({ ix }: { ix: ContentIndex | null }) {
  return (
    <section className="reglas__seccion" aria-labelledby="reglas-clases">
      <h2 id="reglas-clases" className="reglas__titulo">
        Clases
      </h2>
      <p className="reglas__nota">Cada clase indica sus puntos de vida, PV, y su Evasión.</p>
      {!ix ? (
        <Cargando texto="Cargando las clases…" />
      ) : (
        <ListaBuscable
          id="reglas-buscar-clases"
          etiqueta="Buscar clases"
          placeholder="Nombre, dominio o descripción"
          elementos={ix.pack.classes}
          textoDe={(clase) =>
            `${clase.name} ${clase.nameEn} ${clase.text} ${clase.domains
              .map((dominio) => NOMBRE_DOMINIO[dominio])
              .join(' ')} ${clase.hope.name} ${clase.hope.text}`
          }
          vacio="No hay clases con esa búsqueda."
          unidad={{ singular: 'clase', plural: 'clases' }}
          render={(clase) => (
            <article key={clase.id} className="reglas__tarjeta">
              <h3 className="reglas__tarjeta-titulo">{etiquetaNombre(clase.name, clase.nameEn)}</h3>
              <div className="reglas__dominios">
                {clase.domains.map((dominioClase) => {
                  const info = DOMINIOS[dominioClase];
                  const Icono = info.icono;
                  return (
                    <span
                      key={dominioClase}
                      className="reglas__dominio"
                      style={{ '--dominio-color': info.color } as CSSProperties}
                    >
                      <Icono size={16} strokeWidth={1.75} aria-hidden="true" />
                      <span>{info.nombre}</span>
                    </span>
                  );
                })}
              </div>
              <p className="reglas__datos">
                {clase.hp} PV, Evasión {clase.evasion}
              </p>
              <Texto texto={clase.text} className="reglas__texto" />
              <p className="reglas__rasgo-nombre">{clase.hope.name}</p>
              <Texto texto={clase.hope.text} className="reglas__texto" />
            </article>
          )}
        />
      )}
    </section>
  );
}

function ContenidoHerencia({ ix }: { ix: ContentIndex | null }) {
  return (
    <>
      <section className="reglas__seccion" aria-labelledby="reglas-ascendencias">
        <h2 id="reglas-ascendencias" className="reglas__titulo">
          Ascendencias
        </h2>
        {!ix ? (
          <Cargando texto="Cargando las ascendencias…" />
        ) : (
          <ListaBuscable
            id="reglas-buscar-ascendencias"
            etiqueta="Buscar ascendencias"
            placeholder="Nombre o rasgo"
            elementos={ix.pack.ancestries}
            textoDe={(ascendencia) =>
              `${ascendencia.name} ${ascendencia.nameEn} ${ascendencia.text} ${ascendencia.first.name} ${ascendencia.first.text} ${ascendencia.second.name} ${ascendencia.second.text}`
            }
            vacio="No hay ascendencias con esa búsqueda."
            unidad={{ singular: 'ascendencia', plural: 'ascendencias' }}
            claseLista="reglas__plegables"
            render={(ascendencia) => (
              <Plegado key={ascendencia.id} titulo={etiquetaNombre(ascendencia.name, ascendencia.nameEn)}>
                <div className="reglas__ficha">
                  <Texto texto={ascendencia.text} />
                  <p className="reglas__rasgo-nombre">{ascendencia.first.name}</p>
                  <Texto texto={ascendencia.first.text} />
                  <p className="reglas__rasgo-nombre">{ascendencia.second.name}</p>
                  <Texto texto={ascendencia.second.text} />
                </div>
              </Plegado>
            )}
          />
        )}
      </section>

      <section className="reglas__seccion" aria-labelledby="reglas-comunidades">
        <h2 id="reglas-comunidades" className="reglas__titulo">
          Comunidades
        </h2>
        {!ix ? (
          <Cargando texto="Cargando las comunidades…" />
        ) : (
          <ListaBuscable
            id="reglas-buscar-comunidades"
            etiqueta="Buscar comunidades"
            placeholder="Nombre o rasgo"
            elementos={ix.pack.communities}
            textoDe={(comunidad) =>
              `${comunidad.name} ${comunidad.nameEn} ${comunidad.text} ${comunidad.feature.name} ${comunidad.feature.text}`
            }
            vacio="No hay comunidades con esa búsqueda."
            unidad={{ singular: 'comunidad', plural: 'comunidades' }}
            claseLista="reglas__plegables"
            render={(comunidad) => (
              <Plegado key={comunidad.id} titulo={etiquetaNombre(comunidad.name, comunidad.nameEn)}>
                <div className="reglas__ficha">
                  <Texto texto={comunidad.text} />
                  <p className="reglas__rasgo-nombre">{comunidad.feature.name}</p>
                  <Texto texto={comunidad.feature.text} />
                </div>
              </Plegado>
            )}
          />
        )}
      </section>
    </>
  );
}

function ContenidoEquipo({ ix }: { ix: ContentIndex | null }) {
  return (
    <>
      <section className="reglas__seccion" aria-labelledby="reglas-armas">
        <h2 id="reglas-armas" className="reglas__titulo">
          Armas
        </h2>
        {!ix ? (
          <Cargando texto="Cargando las armas…" />
        ) : (
          <ListaBuscable
            id="reglas-buscar-armas"
            etiqueta="Buscar armas"
            placeholder="Nombre, rasgo o daño"
            elementos={ix.pack.weapons}
            textoDe={(arma) =>
              `${arma.name} ${arma.nameEn} ${NOMBRE_RASGO[arma.trait]} ${NOMBRE_DISTANCIA[arma.range]} ${arma.damage} ${arma.features
                .map((rasgo) => `${rasgo.name} ${rasgo.text}`)
                .join(' ')}`
            }
            vacio="No hay armas con esa búsqueda."
            unidad={{ singular: 'arma', plural: 'armas' }}
            claseLista="reglas__plegables"
            render={(arma) => (
              <Plegado key={arma.id} titulo={etiquetaNombre(arma.name, arma.nameEn)}>
                <div className="reglas__ficha">
                  <p className="reglas__datos">
                    {NOMBRE_RANGO[arma.tier]}, {NOMBRE_RASGO[arma.trait]}, {NOMBRE_DISTANCIA[arma.range]}, {arma.damage}{' '}
                    de daño {arma.types.map((tipo) => NOMBRE_DANO[tipo]).join(' y ')},{' '}
                    {arma.hands === 1 ? 'una mano' : 'dos manos'}
                    {arma.secondary ? ', arma secundaria' : ''}
                  </p>
                  {arma.features.map((rasgo) => (
                    <div key={rasgo.id}>
                      <p className="reglas__rasgo-nombre">{rasgo.name}</p>
                      <Texto texto={rasgo.text} />
                    </div>
                  ))}
                </div>
              </Plegado>
            )}
          />
        )}
      </section>

      <section className="reglas__seccion" aria-labelledby="reglas-armaduras">
        <h2 id="reglas-armaduras" className="reglas__titulo">
          Armaduras
        </h2>
        {!ix ? (
          <Cargando texto="Cargando las armaduras…" />
        ) : (
          <ListaBuscable
            id="reglas-buscar-armaduras"
            etiqueta="Buscar armaduras"
            placeholder="Nombre o rasgo"
            elementos={ix.pack.armors}
            textoDe={(armadura) =>
              `${armadura.name} ${armadura.nameEn} ${armadura.features
                .map((rasgo) => `${rasgo.name} ${rasgo.text}`)
                .join(' ')}`
            }
            vacio="No hay armaduras con esa búsqueda."
            unidad={{ singular: 'armadura', plural: 'armaduras' }}
            claseLista="reglas__plegables"
            render={(armadura) => (
              <Plegado key={armadura.id} titulo={etiquetaNombre(armadura.name, armadura.nameEn)}>
                <div className="reglas__ficha">
                  <p className="reglas__datos">
                    {NOMBRE_RANGO[armadura.tier]}, armadura {armadura.score}, umbrales {armadura.major} y{' '}
                    {armadura.severe}
                  </p>
                  {armadura.features.map((rasgo) => (
                    <div key={rasgo.id}>
                      <p className="reglas__rasgo-nombre">{rasgo.name}</p>
                      <Texto texto={rasgo.text} />
                    </div>
                  ))}
                </div>
              </Plegado>
            )}
          />
        )}
      </section>
    </>
  );
}

export default function Reglas() {
  const ix = useContent();
  const [pestana, setPestana] = useState<PestanaReglas>(() => pestanaDeUrl());

  useEffect(() => {
    const alVolver = (): void => setPestana(pestanaDeUrl());
    window.addEventListener('popstate', alVolver);
    return () => window.removeEventListener('popstate', alVolver);
  }, []);

  const cambiarPestana = (id: PestanaReglas): void => {
    if (id === pestana) return;
    setPestana(id);
    if (typeof window !== 'undefined') {
      window.history.pushState(null, '', `${window.location.pathname}?ver=${id}`);
      try {
        window.scrollTo(0, 0);
      } catch {
        // En entornos de prueba puede no existir scrollTo.
      }
    }
  };

  return (
    <div className="reglas">
      <div className="reglas__contenido">
        <Encabezado
          titulo="Cómo se juega"
          volver="/"
          subtitulo="Una lectura de dos minutos y todas las consultas para jugar."
        />

        <SegmentedControl
          options={PESTANAS}
          value={pestana}
          onChange={cambiarPestana}
          label="Secciones de reglas"
          className="reglas__pestanas"
          optionClassName="reglas__pestana"
        />

        <div className="reglas__paneles">
          {PESTANAS.map((entrada) => (
            <div
              key={entrada.value}
              id={`reglas-panel-${entrada.value}`}
              className="reglas__panel"
              role="region"
              aria-label={entrada.label}
              hidden={pestana !== entrada.value}
            >
              {pestana === entrada.value ? (
                entrada.value === 'juego' ? (
                  <ContenidoJuego />
                ) : entrada.value === 'cartas' ? (
                  <ContenidoCartas ix={ix} />
                ) : entrada.value === 'clases' ? (
                  <ContenidoClases ix={ix} />
                ) : entrada.value === 'herencia' ? (
                  <ContenidoHerencia ix={ix} />
                ) : (
                  <ContenidoEquipo ix={ix} />
                )
              ) : null}
            </div>
          ))}
        </div>

        <footer className="reglas__licencia">
          <h2 className="reglas__titulo">Licencia</h2>
          <p className="reglas__licencia-texto" lang="en">
            {AVISO_LICENCIA}
          </p>
          <p className="reglas__licencia-texto">
            Mesa DH es un proyecto de aficionados, sin fines de lucro. No es oficial ni lo respaldan Darrington Press o Critical Role.
          </p>
          <p className="reglas__licencia-texto">
            <a href="https://darringtonpress.com/license" target="_blank" rel="noreferrer">
              Leer la licencia DPCGL
            </a>
          </p>
          <p className="reglas__licencia-texto">
            <a href="https://www.daggerheart.com/srd" target="_blank" rel="noreferrer">
              Ver el documento de reglas (SRD)
            </a>
          </p>
        </footer>
      </div>
    </div>
  );
}
