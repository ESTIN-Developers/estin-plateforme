import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AccountHome, LoginForm, LogoutButton } from './index';

describe('LoginForm', () => {
  it('poste l’adresse vers la route de connexion', () => {
    const html = renderToStaticMarkup(<LoginForm returnTo="/stages" />);
    expect(html).toContain('action="/connexion/demarrer"');
    expect(html).toContain('method="post"');
    expect(html).toContain('name="email"');
    expect(html).toContain('name="retour" value="/stages"');
  });

  it('affiche le refus de domaine sous le champ', () => {
    const html = renderToStaticMarkup(<LoginForm error="domain" />);
    expect(html).toContain('Seules les adresses @estin.dz sont acceptées.');
    expect(html).toContain('aria-invalid="true"');
  });

  it('affiche les autres erreurs dans une alerte, ignore un code inconnu', () => {
    expect(renderToStaticMarkup(<LoginForm error="session-ended" />)).toContain(
      'Votre session a pris fin.',
    );
    expect(renderToStaticMarkup(<LoginForm error="<b>x</b>" />)).not.toContain('role="alert"');
  });
});

describe('AccountHome', () => {
  it('affiche nom, adresse et rôles en français, avec la déconnexion', () => {
    const html = renderToStaticMarkup(
      <AccountHome
        user={{
          personId: 'ens-0009',
          roles: ['teacher', 'department-head'],
          departmentId: 'dep-0002',
          username: 'ens-0009',
          name: 'Idir Saidi',
          email: 'ens-0009@estin.dz',
        }}
      />,
    );
    expect(html).toContain('Bienvenue, Idir Saidi');
    expect(html).toContain('ens-0009@estin.dz');
    expect(html).toContain('Enseignant, Chef de département');
    expect(html).toContain(renderToStaticMarkup(<LogoutButton />));
  });
});
