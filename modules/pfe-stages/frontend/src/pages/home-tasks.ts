import type { Application } from '../applications/types';
import { isPresident } from '../defenses/labels';
import type { Defense } from '../defenses/types';
import { DOCUMENTS } from '../files/labels';
import type { PfeFile } from '../files/types';
import { isOpen } from '../internships/model';
import type { Internship } from '../internships/types';
import { countOf, formatDateTime } from '../lib/format';
import type { List } from '../lib/use-api';
import { isPending } from '../subjects/rules';
import type { Subject } from '../subjects/types';
import type { Task } from '../ui/task-list';

const taskWhen = (condition: boolean, task: Task): Task[] => (condition ? [task] : []);

const having = <T extends { status: string }>({ items }: List<T>, status: T['status']): number =>
  items.filter((item) => item.status === status).length;

export const inboxTasks = (unread: number) =>
  taskWhen(unread > 0, {
    text: `${countOf(unread, 'avis non lu', 'avis non lus')}.`,
    to: '/avis',
    link: 'Lire mes avis',
  });

/** Avant l'affectation, le choix d'un sujet ; ensuite, le stage, les pièces et la soutenance. */
export function studentTasks({
  applications,
  files,
  internships,
  defenses,
}: {
  applications: List<Application>;
  files: List<PfeFile>;
  internships: List<Internship>;
  defenses: List<Defense>;
}): Task[] {
  const file = files.items[0];
  if (!file) {
    const pending = having(applications, 'pending');
    return pending > 0
      ? [
          {
            text: `${countOf(pending, 'candidature')} en attente de réponse.`,
            to: '/candidatures',
            link: 'Voir mes candidatures',
          },
        ]
      : [
          {
            text: 'Vous n’avez aucune candidature en cours.',
            to: '/sujets',
            link: 'Choisir un sujet',
          },
        ];
  }
  const due = file.missingDocuments
    .filter((type) => DOCUMENTS[type].from === 'student')
    .map((type) => DOCUMENTS[type].title.toLowerCase());
  const declared = internships.items.some(
    ({ assignmentId, status }) => assignmentId === file.id && isOpen(status),
  );
  const next = defenses.items.find((defense) => defense.status === 'scheduled');
  return [
    ...taskWhen(!declared && !file.defenseId, {
      text: 'Votre stage de PFE n’est pas déclaré.',
      to: '/stages',
      link: 'Déclarer mon stage',
    }),
    ...taskWhen(due.length > 0, {
      text: `À déposer : ${new Intl.ListFormat('fr').format(due)}.`,
      to: '/dossiers',
      link: 'Ouvrir mon dossier',
    }),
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

export function teacherTasks(
  personId: string,
  {
    pendingApplications,
    subjects,
    files,
    defenses,
  }: {
    pendingApplications: List<Application>;
    subjects: List<Subject>;
    files: List<PfeFile>;
    defenses: List<Defense>;
  },
): Task[] {
  const pending = pendingApplications.items.length;
  const returned = having(subjects, 'changes_requested');
  const drafts = having(subjects, 'draft');
  const authorizations = files.items.filter(
    (file) => file.supervisorId === personId && file.missingDocuments.includes('authorization'),
  ).length;
  const reports = defenses.items.filter(
    (defense) => defense.status === 'held' && isPresident(defense, personId),
  ).length;
  return [
    ...taskWhen(pending > 0, {
      text: `${countOf(pending, 'candidature')} à examiner.`,
      to: '/candidatures',
      link: 'Examiner les candidatures',
    }),
    ...taskWhen(returned > 0, {
      text: `${countOf(returned, 'sujet')} à corriger puis soumettre à nouveau.`,
      to: '/sujets',
      link: 'Voir mes sujets',
    }),
    ...taskWhen(drafts > 0, {
      text: `${countOf(drafts, 'brouillon')} de sujet à terminer.`,
      to: '/sujets',
      link: 'Voir mes sujets',
    }),
    ...taskWhen(authorizations > 0, {
      text: `${countOf(authorizations, 'autorisation')} de soutenance à déposer.`,
      to: '/dossiers',
      link: 'Voir les dossiers',
    }),
    ...taskWhen(reports > 0, {
      text: `${countOf(reports, 'rapport')} de soutenance à déposer.`,
      to: '/soutenances',
      link: 'Voir les soutenances',
    }),
  ];
}

export function officeTasks({
  subjects,
  submittedInternships,
  files,
  defenses,
}: {
  subjects: List<Subject>;
  submittedInternships: List<Internship>;
  files: List<PfeFile>;
  defenses: List<Defense>;
}): Task[] {
  const toDecide = subjects.items.filter((subject) => isPending(subject.status)).length;
  const declarations = submittedInternships.items.length;
  const ready = files.items.filter((file) => file.status === 'complete' && !file.defenseId).length;
  const closable = having(defenses, 'report_submitted');
  return [
    ...taskWhen(toDecide > 0, {
      text: `${countOf(toDecide, 'sujet')} à examiner.`,
      to: '/sujets',
      link: 'Examiner les sujets',
    }),
    ...taskWhen(declarations > 0, {
      text: `${countOf(declarations, 'déclaration')} de stage à examiner.`,
      to: '/stages',
      link: 'Examiner les déclarations',
    }),
    ...taskWhen(ready > 0, {
      text: `${countOf(ready, 'dossier complet', 'dossiers complets')} à programmer.`,
      to: '/dossiers',
      link: 'Voir les dossiers',
    }),
    ...taskWhen(closable > 0, {
      text: `${countOf(closable, 'dossier')} à archiver.`,
      to: '/soutenances',
      link: 'Voir les soutenances',
    }),
  ];
}
