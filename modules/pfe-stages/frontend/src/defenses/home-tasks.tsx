'use client';

import { countOf, formatDateTime } from '../lib/format';
import { apiPath, pagePath } from '../lib/paths';
import { isAdmin, isStudent, type Session } from '../lib/session';
import { useApi, type List } from '../lib/use-api';
import { DOCUMENTS } from '../files/labels';
import type { PfeFile } from '../files/types';
import { LoadError } from '../ui/page-states';
import styles from '../ui/ui.module.css';
import { isPresident } from './labels';
import type { Defense } from './types';

interface Task {
  text: string;
  to: string;
  link: string;
}

function studentTasks(files: PfeFile[], defenses: Defense[]): Task[] {
  const due = files
    .filter((file) => !file.defenseId)
    .flatMap((file) => file.missingDocuments)
    .filter((type) => DOCUMENTS[type].from === 'student')
    .map((type) => DOCUMENTS[type].title.toLowerCase());
  const next = defenses.find((defense) => defense.status === 'scheduled');
  return [
    ...(due.length > 0
      ? [
          {
            text: `À déposer : ${new Intl.ListFormat('fr').format(due)}.`,
            to: '/dossiers',
            link: 'Ouvrir mon dossier',
          },
        ]
      : []),
    ...(next
      ? [
          {
            text: `Votre soutenance : ${formatDateTime(next.slot.startsAt)}.`,
            to: '/soutenances',
            link: 'Voir ma soutenance',
          },
        ]
      : []),
  ];
}

function officeTasks(files: PfeFile[], defenses: Defense[]): Task[] {
  const ready = files.filter((file) => file.status === 'complete' && !file.defenseId).length;
  const closable = defenses.filter((defense) => defense.status === 'report_submitted').length;
  return [
    ...(ready > 0
      ? [
          {
            text: `${countOf(ready, 'dossier complet', 'dossiers complets')} à programmer.`,
            to: '/dossiers',
            link: 'Voir les dossiers',
          },
        ]
      : []),
    ...(closable > 0
      ? [
          {
            text: `${countOf(closable, 'dossier')} à archiver.`,
            to: '/soutenances',
            link: 'Voir les soutenances',
          },
        ]
      : []),
  ];
}

function teacherTasks(session: Session, files: PfeFile[], defenses: Defense[]): Task[] {
  const authorizations = files.filter(
    (file) =>
      file.supervisorId === session.personId &&
      !file.defenseId &&
      file.missingDocuments.includes('authorization'),
  ).length;
  const reports = defenses.filter(
    (defense) => defense.status === 'held' && isPresident(defense, session.personId),
  ).length;
  return [
    ...(authorizations > 0
      ? [
          {
            text: `${countOf(authorizations, 'autorisation', 'autorisations')} de soutenance à déposer.`,
            to: '/dossiers',
            link: 'Voir les dossiers de mes étudiants',
          },
        ]
      : []),
    ...(reports > 0
      ? [
          {
            text: `${countOf(reports, 'rapport')} de soutenance à déposer.`,
            to: '/soutenances',
            link: 'Voir mes jurys',
          },
        ]
      : []),
  ];
}

function tasksOf(session: Session, files: PfeFile[], defenses: Defense[]): Task[] {
  if (isStudent(session)) return studentTasks(files, defenses);
  if (isAdmin(session)) return officeTasks(files, defenses);
  return teacherTasks(session, files, defenses);
}

/** Accueil : les dépôts et les soutenances qui attendent la personne ; rien s'il n'y en a pas. */
export function DefenseTasks({ session }: { session: Session }) {
  const files = useApi<List<PfeFile>>(apiPath('/files'));
  const defenses = useApi<List<Defense>>(apiPath('/defenses'));
  const error = files.error ?? defenses.error;
  if (error) {
    const retry = () => {
      files.reload();
      defenses.reload();
    };
    return <LoadError error={error} onRetry={retry} />;
  }
  if (!files.data || !defenses.data) return null;
  const tasks = tasksOf(session, files.data.items, defenses.data.items);
  if (tasks.length === 0) return null;
  return (
    <section className={styles.section}>
      <h2>Dossiers et soutenances</h2>
      <ul>
        {tasks.map((task) => (
          <li key={task.text}>
            {task.text} <a href={pagePath(task.to)}>{task.link}</a>
          </li>
        ))}
      </ul>
    </section>
  );
}
