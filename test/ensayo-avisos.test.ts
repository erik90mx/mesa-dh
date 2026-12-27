import { describe, expect, test } from 'vitest';
import {
  detectarEspanolDeEspana,
  idiomaExtranjero,
  secretoCopiado,
  textosSecretos,
  tieneEspanolDeEspana,
  tieneVoseo,
} from '../tools/ensayo.ts';

describe('avisos del ensayo', () => {
  test('idiomaExtranjero no confunde palabras españolas con otro idioma', () => {
    expect(
      idiomaExtranjero('Con dos pasos más, los tres hombres sueltan la soga y el bien común pesa.'),
    ).toBe(false);
    expect(idiomaExtranjero('The door opens slowly and you see the forest')).toBe(true);
  });

  test('detecta Español de España sin confundir sustantivos', () => {
    const ejemplo = 'Bajada abajo, mirad el agua y no toquéis nada';
    const aviso = detectarEspanolDeEspana(ejemplo);
    expect(aviso).not.toBeNull();
    expect(tieneEspanolDeEspana(ejemplo)).toBe(true);
    expect(aviso?.palabra.toLowerCase()).toBe('mirad');
    expect(aviso?.contexto).toContain('agua');
    const sinAviso = 'La verdad es que la ciudad y la pared tienen sed, usted dirá';
    expect(tieneEspanolDeEspana(sinAviso)).toBe(false);
    expect(detectarEspanolDeEspana(sinAviso)).toBeNull();
  });

  test('ignora nombres propios con mayúscula que no abren oración y los nombres siempre ignorados', () => {
    expect(tieneEspanolDeEspana('Al pie de la torre, Ingrid extiende…')).toBe(false);
    expect(detectarEspanolDeEspana('Al pie de la torre, Ingrid extiende…')).toBeNull();
    expect(tieneEspanolDeEspana('Al pie de la torre, Sigrid extiende…')).toBe(false);
    expect(tieneEspanolDeEspana('Venid, mirad el agua')).toBe(true);
    for (const nombre of ['Ingrid', 'Astrid', 'David', 'Madrid']) {
      expect(tieneEspanolDeEspana(`${nombre} extiende el mapa`)).toBe(false);
    }
  });

  test('tieneVoseo no confunde palabras con acentos y detecta voseo real', () => {
    expect(tieneVoseo('Mientras hablábamos de la vida, el sol caía.')).toBe(false);
    expect(tieneVoseo('Mirá lo que encontré entre las raíces.')).toBe(true);
    expect(tieneVoseo('Tenés que venir con nosotros.')).toBe(true);
  });

  test('detecta un secreto de secretos copiado en una nota pública pero no desde escena_inicial', () => {
    const frase = 'una puerta antigua duerme bajo el claro';
    const nota = `La leyenda dice: ${frase}, y nadie recuerda más.`;
    const plan = JSON.stringify({
      titulo: 'Ensayo',
      secretos: [frase],
      situacion: 'Los viajeros se pierden.',
      pnj: ['Una guardabosques. Esconde una llave bajo el musgo.'],
      escena_inicial: 'Empieza junto al sendero.',
    });
    const secretos = textosSecretos(plan);
    expect(secretos).toContain(frase);
    expect(secretos).toContain('Esconde una llave bajo el musgo.');
    expect(secretos.join(' ')).not.toContain('Empieza junto al sendero');
    const copia = secretoCopiado(secretos, nota);
    expect(copia).not.toBeNull();
    expect(copia).toContain(frase);
    expect(copia!.split(' ').length).toBeGreaterThanOrEqual(7);

    const planSoloEscena = JSON.stringify({
      secretos: ['otra frase secreta distinta de siete palabras'],
      situacion: 'Otra situación cualquiera.',
      pnj: [],
      escena_inicial: frase,
    });
    const secretosEscena = textosSecretos(planSoloEscena);
    expect(secretosEscena).not.toContain(frase);
    expect(secretoCopiado(secretosEscena, nota)).toBeNull();
  });

  test('un plan que no es JSON no se compara y la coincidencia exige siete palabras', () => {
    const frase = 'una puerta antigua duerme bajo el claro';
    expect(textosSecretos('La puerta antigua duerme bajo el claro')).toEqual([]);
    expect(secretoCopiado([frase], 'una puerta antigua duerme bajo el')).toBeNull();
    expect(secretoCopiado([frase], `texto ${frase} final`)).toBe(frase);
  });
});
