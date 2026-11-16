import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { formatDate, portalCatalogue } from './catalogue';
import { PortalFrame } from './portal-frame';
import { PortalHome } from './portal-home';

const page = (id: string) => ({ path: '', title: id, component: () => null });

describe('catalogue du portail', () => {
  it('liste les modules attendus, « Bientôt » tant qu’ils ne sont pas branchés', () => {
    const entries = portalCatalogue([]);
    expect(entries.map((e) => e.id)).toEqual(['scolarite', 'emploi-du-temps', 'stages', 'pfe']);
    expect(entries.every((e) => !e.available)).toBe(true);
  });

  it('marque disponible un module attendu une fois branché, avec son libellé', () => {
    const entries = portalCatalogue([
      { id: 'stages', label: 'Stages et alternance', pages: [page('Stages')] },
    ]);
    expect(entries.find((e) => e.id === 'stages')).toMatchObject({
      available: true,
      label: 'Stages et alternance',
    });
  });

  it('ajoute à la fin les autres modules branchés (ex. hello)', () => {
    const entries = portalCatalogue();
    expect(entries.at(-1)).toMatchObject({ id: 'hello', available: true, icon: 'module' });
  });

  it('formate les dates en français', () => {
    expect(formatDate('2026-10-29')).toBe('29 octobre 2026');
  });
});

describe('page d’accueil du portail', () => {
  const out = renderToStaticMarkup(
    <PortalFrame>
      <PortalHome entries={portalCatalogue()} />
    </PortalFrame>,
  );

  it('a un seul titre de niveau 1', () => {
    expect(out.match(/<h1/g)).toHaveLength(1);
  });

  it('propose la connexion et le lien d’évitement', () => {
    expect(out).toContain('href="/connexion"');
    expect(out).toContain('href="#contenu"');
  });

  it('relie les modules disponibles à leur page, les autres à leur fiche', () => {
    expect(out).toContain('href="/hello"');
    expect(out).toContain('href="#module-stages"');
    expect(out).not.toContain('href="/stages"');
  });
});
