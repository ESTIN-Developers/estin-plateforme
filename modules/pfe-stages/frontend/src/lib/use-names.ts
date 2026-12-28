'use client';

import { useEffect, useState } from 'react';
import { apiGet } from '@estin/shell-ui';
import { isAdmin, isTeacher, type Session } from './session';

export interface Person {
  id: string;
  title?: string;
  firstName: string;
  lastName: string;
}
export interface Room {
  id: string;
  label: string;
}

const BATCH = 100;
export const personName = (person: Person) =>
  [person.title, person.firstName, person.lastName].filter(Boolean).join(' ');

/** Fiches du référentiel par préfixe d'identifiant ; il ne liste que les actives par défaut. */
const DIRECTORIES = [
  {
    prefix: 'ens-',
    path: 'teachers',
    filters: ['&active=true', '&active=false'],
    name: personName,
  },
  { prefix: 'etu-', path: 'students', filters: [''], name: personName },
  {
    prefix: 'sal-',
    path: 'rooms',
    filters: ['&active=true', '&active=false'],
    name: (room: Room) => room.label,
  },
] as const;

const cache = new Map<string, string>();

async function loadDirectory(directory: (typeof DIRECTORIES)[number], ids: string[]) {
  const requests: Promise<{ data: (Person & Room)[] }>[] = [];
  for (let start = 0; start < ids.length; start += BATCH) {
    const batch = ids.slice(start, start + BATCH).join(',');
    for (const filter of directory.filters) {
      requests.push(
        apiGet(`/api/v1/core-data/${directory.path}?ids=${batch}&pageSize=${BATCH}${filter}`),
      );
    }
  }
  const pages = await Promise.all(requests);
  for (const item of pages.flatMap((page) => page.data)) cache.set(item.id, directory.name(item));
  // Inconnu du référentiel : l'identifiant reste affiché, sans nouvelle demande.
  for (const id of ids) if (!cache.has(id)) cache.set(id, id);
}

/** Un étudiant n'a pas le droit de lister les étudiants. */
function mayRead(session: Session, id: string): boolean {
  if (id === session.personId) return false;
  if (id.startsWith('etu-')) return isTeacher(session) || isAdmin(session);
  return true;
}

const unknownIds = (session: Session, ids: Iterable<string | null | undefined>) =>
  [...new Set(ids)]
    .filter((id): id is string => !!id && !cache.has(id) && mayRead(session, id))
    .sort();

/** Une lecture par référentiel concerné. */
const loadUnknown = (ids: string[]) =>
  DIRECTORIES.flatMap((directory) => {
    const matching = ids.filter((id) => id.startsWith(directory.prefix));
    return matching.length === 0 ? [] : [loadDirectory(directory, matching)];
  });

const nameFinder = (session: Session) => (id: string) => {
  if (id === session.personId) return session.name;
  // La scolarité n'a pas de fiche dans le référentiel.
  if (id.startsWith('adm-')) return 'Scolarité';
  return cache.get(id) ?? id;
};

/**
 * Noms des enseignants, étudiants et salles désignés par `ids`, lus par lots. Renvoie une fonction
 * identifiant → nom, qui rend l'identifiant tant que le nom n'est pas connu.
 */
export function useNames(session: Session, ids: Iterable<string | null | undefined>) {
  const [, setLoaded] = useState(0);
  const missing = unknownIds(session, ids).join(',');

  useEffect(() => {
    if (!missing) return;
    let current = true;
    for (const request of loadUnknown(missing.split(','))) {
      request.then(
        () => {
          if (current) setLoaded((count) => count + 1);
        },
        // Référentiel indisponible : les identifiants restent, la page demeure utilisable.
        () => undefined,
      );
    }
    return () => {
      current = false;
    };
  }, [missing]);

  return nameFinder(session);
}

/**
 * Comme `useNames`, pour ce qui ne peut pas être écrit avant de connaître les noms, un fichier
 * exporté par exemple : échoue si le référentiel ne répond pas.
 */
export async function loadNames(session: Session, ids: Iterable<string | null | undefined>) {
  await Promise.all(loadUnknown(unknownIds(session, ids)));
  return nameFinder(session);
}
