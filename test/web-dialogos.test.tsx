import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MensajeCronica } from '../src/web/table/Cronica.tsx';
import type { CampaignView, Message } from '../src/shared/types.ts';

vi.mock('../src/web/store/me.ts', () => ({ useVoice: () => false }));
const estilo = vi.hoisted(() => ({ valor: 'cards' }));
vi.mock('@/lib/dialogue-style', () => ({ useDialogueStyle: () => estilo.valor }));

const vista = {
  id: 'campana-prueba',
  characters: [{ character: { id: 'pj-1', userId: 'u-1', classId: 'guerrero', name: 'Aria', portrait: '/dh/heroe.webp' } }],
  members: [{ userId: 'u-1', characterId: 'pj-1', avatar: '/dh/cuenta.webp', name: 'Lucía' }],
  journal: [{ id: 'pnj-1', kind: 'npc', title: 'Nara', portrait: null, secret: false, text: '', hidden: 'NO MOSTRAR' }],
} as unknown as CampaignView;

function crearMensaje(parcial: Partial<Message>): Message {
  return { id: 'm-1', kind: 'player', seq: 1, text: '', userId: 'u-1', characterId: 'pj-1', data: null, at: '2024-01-01T00:00:00.000Z', ...parcial };
}

function render(mensaje: Message, view: CampaignView = vista): string {
  return renderToStaticMarkup(
    <MensajeCronica mensaje={mensaje} view={view} tramo="neutro" tramoAnterior="neutro" />,
  );
}

const contar = (html: string, texto: string): number => html.split(texto).length - 1;

describe('MensajeCronica', () => {
  it('pinta la burbuja del jugador con nombre, foto del personaje antes que el avatar y escapa HTML', () => {
    const html = render(crearMensaje({ text: '<b>Aria</b> ataca & <script>ríe</script>' }));
    expect(html).toContain('session-player');
    expect(html).toContain('session-bubble');
    expect(html).toContain('Aria');
    expect(html).toContain('/dh/heroe.webp');
    expect(html).not.toContain('/dh/cuenta.webp');
    expect(html).toContain('&lt;b&gt;Aria&lt;/b&gt; ataca &amp; &lt;script&gt;ríe&lt;/script&gt;');
    expect(html).not.toContain('<script>ríe</script>');
    expect(html).not.toContain('Nara');
  });

  it('distingue el turno del DJ con las clases de narración', () => {
    const html = render(crearMensaje({ id: 'm-2', kind: 'gm', seq: 2, text: 'La niebla se cierra.', userId: null, characterId: null }));
    expect(html).toContain('session-dm-head');
    expect(html).toContain('session-dm-body');
    expect(html).toContain('narration');
    expect(html).toContain('La niebla se cierra.');
  });

  it('muestra «Entre jugadores» y el texto en apartes', () => {
    const html = render(crearMensaje({ id: 'm-3', kind: 'aside', seq: 3, text: '¿Tú también lo oyes?' }));
    expect(html).toContain('Entre jugadores');
    expect(html).toContain('¿Tú también lo oyes?');
  });

  it('atribuye el habla del PNJ con inicial sola en un span, nombre en un p y texto una sola vez', () => {
    const html = render(crearMensaje({ id: 'm-4', kind: 'gm', seq: 4, text: 'Nara dice: “Vuelve mañana.”', userId: null, characterId: null }));
    expect(html).toMatch(/<span[^>]*>N<\/span>/);
    expect(html).toMatch(/<p[^>]*>Nara<\/p>/);
    expect(contar(html, 'Vuelve mañana.')).toBe(1);
  });

  it('respeta la forma española con raya y muestra la cara del PNJ sin duplicar palabras ni filtrar hidden', () => {
    const conRetrato = { ...vista, journal: [{ ...vista.journal[0], portrait: '/dh/nara.webp' }] } as unknown as CampaignView;
    const html = render(crearMensaje({ id: 'm-5', kind: 'gm', seq: 5, text: '—Alto ahí —dice Nara.', userId: null, characterId: null }), conRetrato);
    expect(html).toMatch(/<img(?=[^>]*speech-face)[^>]*\/dh\/nara\.webp/);
    expect(contar(html, 'Alto ahí')).toBe(1);
    expect(contar(html, 'dice Nara.')).toBe(1);
    expect(html).not.toContain('NO MOSTRAR');
  });

  it('dos personas que responden lo mismo conservan su orden y su nombre', () => {
    const dos = { ...vista, journal: [vista.journal[0], { ...vista.journal[0], id: 'pnj-2', title: 'Tobar' }] } as unknown as CampaignView;
    const texto = '—No —dice Nara.\n\nEl viento apaga la vela.\n\n—No —dice Tobar.';
    const html = render(crearMensaje({ id: 'm-7', kind: 'gm', seq: 7, text: texto, userId: null, characterId: null }), dos);
    const nombres = [...html.matchAll(/<p[^>]*>(Nara|Tobar)<\/p>/g)].map((x) => x[1]);
    expect(nombres).toEqual(['Nara', 'Tobar']);
    expect(html.indexOf('>Nara</p>')).toBeLessThan(html.indexOf('El viento apaga'));
    expect(html.indexOf('El viento apaga')).toBeLessThan(html.indexOf('>Tobar</p>'));
  });

  it('con «Tal como está escrito» no enmarca a quien habla', () => {
    const mensaje = crearMensaje({ id: 'm-8', kind: 'gm', seq: 8, text: '—Alto ahí —dice Nara.', userId: null, characterId: null });
    expect(render(mensaje)).toMatch(/<p[^>]*>Nara<\/p>/);
    estilo.valor = 'prose';
    try {
      const html = render(mensaje);
      expect(html).not.toMatch(/<p[^>]*>Nara<\/p>/);
      expect(html).toContain('—Alto ahí —dice Nara.');
    } finally {
      estilo.valor = 'cards';
    }
  });

  it('conserva sin atribuir el habla cuando no hay atribución segura', () => {
    const html = render(crearMensaje({ id: 'm-6', kind: 'gm', seq: 6, text: '—¿Hay alguien?', userId: null, characterId: null }));
    expect(html).toContain('—¿Hay alguien?');
    expect(html).not.toContain('Nara');
    expect(html).not.toContain('speech-face');
  });
});
