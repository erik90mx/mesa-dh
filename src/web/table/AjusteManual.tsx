import { Minus, Plus } from 'lucide-react';
import type { CharacterView } from '../../shared/types.ts';
import { BotonIcono } from '../kit/BotonIcono.tsx';
import { Casillas } from '../kit/Casillas.tsx';
import type { TipoCasillas } from '../kit/Casillas.tsx';
import { useMesa } from '../store/mesa.tsx';
import './AjusteManual.css';

type RecursoAjuste = 'hp' | 'stress' | 'hope' | 'armor';

interface FilaRecurso {
  res: RecursoAjuste;
  tipo: TipoCasillas;
  etiqueta: string;
  valor: number;
  max: number;
  marcadas: number;
}

function filasDe(entrada: CharacterView): FilaRecurso[] {
  const { character, sheet } = entrada;
  return [
    {
      res: 'hp',
      tipo: 'pv',
      etiqueta: 'PV',
      valor: Math.max(0, sheet.hpMax - character.marks.hp),
      max: sheet.hpMax,
      marcadas: character.marks.hp,
    },
    {
      res: 'stress',
      tipo: 'estres',
      etiqueta: 'Estrés',
      valor: Math.max(0, sheet.stressMax - character.marks.stress),
      max: sheet.stressMax,
      marcadas: character.marks.stress,
    },
    {
      res: 'hope',
      tipo: 'esperanza',
      etiqueta: 'Esperanza',
      valor: character.hope,
      max: sheet.hopeMax,
      marcadas: character.hope,
    },
    {
      res: 'armor',
      tipo: 'armadura',
      etiqueta: 'Armadura',
      valor: Math.max(0, sheet.armorMax - character.marks.armor),
      max: sheet.armorMax,
      marcadas: character.marks.armor,
    },
  ];
}

export function AjusteManual() {
  const { view, mine, sending, act } = useMesa();
  const objetivo = mine ?? view?.characters[0] ?? null;

  if (!objetivo) {
    return <p className="ajuste__vacio">No hay un personaje para ajustar.</p>;
  }

  const nombre = objetivo.character.name;
  const filas = filasDe(objetivo);

  return (
    <div className="ajuste" role="group" aria-label={`Ajuste manual de ${nombre}`}>
      <p className="ajuste__quien">Corrige los recursos de {nombre}.</p>
      {filas.map((fila) => (
        <div key={fila.res} className="ajuste__fila">
          <div className="ajuste__datos">
            <span className="ajuste__etiqueta">{fila.etiqueta}</span>
            <Casillas tipo={fila.tipo} total={fila.max} marcadas={fila.marcadas} compacta />
            <span className="ajuste__valor">
              {fila.valor} de {fila.max}
            </span>
          </div>
          <div className="ajuste__botones">
            <BotonIcono
              label={`Quitar 1 de ${fila.etiqueta} a ${nombre}`}
              variante="secundario"
              icono={<Minus size={20} strokeWidth={1.75} aria-hidden="true" />}
              disabled={sending || fila.valor <= 0}
              onClick={() => void act.adjust(objetivo.character.id, fila.res, -1)}
            />
            <BotonIcono
              label={`Sumar 1 de ${fila.etiqueta} a ${nombre}`}
              variante="secundario"
              icono={<Plus size={20} strokeWidth={1.75} aria-hidden="true" />}
              disabled={sending || fila.valor >= fila.max}
              onClick={() => void act.adjust(objetivo.character.id, fila.res, 1)}
            />
          </div>
        </div>
      ))}
      <p className="ajuste__nota">Cada cambio queda anotado en la crónica.</p>
    </div>
  );
}

export default AjusteManual;
