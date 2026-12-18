'use client';

import { useEffect, useRef } from 'react';

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

/**
 * Menu du compte dans l'en-tête (ancienne application : `MenuCompte`) : le nom ouvre le menu (nom,
 * rôle, « Se déconnecter »). Disclosure native (details/summary) : elle s'ouvre sans script ; Échap
 * ou un clic ailleurs la ferment, le focus revient à son bouton. La déconnexion est un formulaire
 * (POST `/auth/logout`), qui ferme aussi la session Keycloak.
 */
export function AccountMenu({ name, role }: { name: string; role?: string }) {
  const menu = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const click = (event: MouseEvent) => {
      const details = menu.current;
      if (details?.open && !details.contains(event.target as Node)) details.open = false;
    };
    const key = (event: KeyboardEvent) => {
      const details = menu.current;
      if (event.key !== 'Escape' || !details?.open) return;
      details.open = false;
      details.querySelector('summary')?.focus();
    };
    document.addEventListener('click', click);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('click', click);
      document.removeEventListener('keydown', key);
    };
  }, []);

  return (
    <details className="compte" ref={menu}>
      <summary>
        <span className="compte-nom">{name}</span>
        <span className="compte-init" aria-hidden="true">
          {initials(name)}
        </span>
        <svg className="ico chevron" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </summary>
      <div className="compte-menu">
        <p className="compte-qui">
          <b>{name}</b>
          {role && <span>{role}</span>}
        </p>
        <form action="/auth/logout" method="post">
          <button type="submit" className="menu-item">
            Se déconnecter
          </button>
        </form>
      </div>
    </details>
  );
}
