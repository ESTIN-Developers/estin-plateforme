'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import { Alert, PageHeader } from '@estin/shell-ui';
import { get } from '../api';
import { useLoaded } from '../hooks';
import { m } from '../i18n';
import type { Me, Permission } from '../types';
import { Await, css } from '../ui';
import { NAVIGATION, type NavKey } from './navigation';

const MeContext = createContext<Me | undefined>(undefined);

/** Membre connecté ; toujours défini dans une page, que LabFrame n'affiche qu'une fois l'adhésion lue. */
export function useMe(): Me & { can(permission: Permission): boolean } {
  const me = useContext(MeContext);
  if (!me) throw new Error('useMe() hors de LabFrame');
  return { ...me, can: (permission) => me.permissions.includes(permission) };
}

const loadMe = () => get<Me>('/me');

/**
 * Cadre de chaque page : lit l'adhésion, affiche la navigation permise par le rôle, et ne rend pas une
 * page réservée à d'autres. Confort d'affichage seulement : l'API vérifie chaque appel.
 */
export function LabFrame({
  title,
  section,
  permission,
  children,
}: {
  title: string;
  section: NavKey;
  permission?: Permission | undefined;
  children: ReactNode;
}) {
  const { state, reload } = useLoaded(loadMe);
  if (state.status !== 'ready') {
    return (
      <>
        <PageHeader title={title} />
        <Await of={state} reload={reload}>
          {() => null}
        </Await>
      </>
    );
  }
  const me = state.data;
  const allowed = !permission || me.permissions.includes(permission);
  return (
    <MeContext.Provider value={me}>
      <LabNav me={me} section={section} />
      {allowed ? (
        children
      ) : (
        <>
          <PageHeader title={title} />
          <Alert tone="warning">{m.common.forbiddenPage}</Alert>
        </>
      )}
    </MeContext.Provider>
  );
}

function LabNav({ me, section }: { me: Me; section: NavKey }) {
  const [open, setOpen] = useState(false);
  const links = NAVIGATION.filter(
    (link) => !link.permission || me.permissions.includes(link.permission),
  );
  return (
    <nav className={css.nav} aria-label={m.nav.label}>
      <button
        type="button"
        className={css.navToggle}
        aria-expanded={open}
        aria-controls="navigation-materiel"
        onClick={() => setOpen(!open)}
      >
        ☰ {m.nav.menu} · {m.nav[section]}
      </button>
      <ul id="navigation-materiel" className={`${css.navList} ${open ? '' : css.navClosed}`}>
        {links.map((link) => (
          <li key={link.key}>
            <a
              href={link.href}
              className={css.navLink}
              aria-current={link.key === section ? 'page' : undefined}
            >
              {m.nav[link.key]}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
