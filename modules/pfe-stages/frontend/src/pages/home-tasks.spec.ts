import { describe, expect, it } from 'vitest';
import { application } from '../testing/application';
import { internship } from '../testing/internship';
import { completeFile, defense, FILE_ID, pfeFile } from '../testing/pfe';
import { subject } from '../testing/subject';
import { inboxTasks, officeTasks, studentTasks, teacherTasks } from './home-tasks';

const none = { items: [] };
const list = <T>(...items: T[]) => ({ items });
const texts = (tasks: { text: string }[]) => tasks.map((task) => task.text);

describe('à faire : étudiant', () => {
  const nothing = { applications: none, files: none, internships: none, defenses: none };
  const declared = list(internship({ assignmentId: FILE_ID }));

  it('sans affectation : choisir un sujet, ou attendre les réponses', () => {
    const [choose] = studentTasks({
      ...nothing,
      applications: list(application({ status: 'rejected' })),
    });
    expect(choose).toMatchObject({ to: '/sujets', link: 'Choisir un sujet' });
    const applications = list(application(), application({ id: 'b' }));
    expect(texts(studentTasks({ ...nothing, applications }))).toEqual([
      '2 candidatures en attente de réponse.',
    ]);
  });

  it('affecté : son stage et ses pièces, pas l’autorisation de l’encadrant', () => {
    expect(texts(studentTasks({ ...nothing, files: list(pfeFile()) }))).toEqual([
      'Votre stage de PFE n’est pas déclaré.',
      'À déposer : mémoire final et rapport de plagiat.',
    ]);
  });

  it('une déclaration refusée ne compte pas', () => {
    const files = list(completeFile());
    expect(studentTasks({ ...nothing, files, internships: declared })).toEqual([]);
    const refused = list(internship({ assignmentId: FILE_ID, status: 'rejected' }));
    expect(texts(studentTasks({ ...nothing, files, internships: refused }))).toEqual([
      'Votre stage de PFE n’est pas déclaré.',
    ]);
  });

  it('soutenance programmée : sa date', () => {
    const files = list(completeFile({ defenseId: 'd' }));
    expect(texts(studentTasks({ ...nothing, files, defenses: list(defense()) }))).toEqual([
      'Votre soutenance : 20/06/2099 à 09:00.',
    ]);
  });
});

describe('à faire : enseignant', () => {
  it('candidatures, sujets, autorisations et rapports qui lui reviennent', () => {
    const chaired = { teacherId: 'ens-0010', role: 'president' } as const;
    const tasks = teacherTasks('ens-0010', {
      pendingApplications: list(application()),
      subjects: list(
        subject({ status: 'draft' }),
        subject({ status: 'changes_requested' }),
        subject({ status: 'submitted' }),
      ),
      files: list(pfeFile(), completeFile({ id: 'b' })),
      defenses: list(
        defense({ status: 'held', examiners: [chaired] }),
        defense({ id: 'b', status: 'held' }),
      ),
    });
    expect(texts(tasks)).toEqual([
      '1 candidature à examiner.',
      '1 sujet à corriger puis soumettre à nouveau.',
      '1 brouillon de sujet à terminer.',
      '1 autorisation de soutenance à déposer.',
      '1 rapport de soutenance à déposer.',
    ]);
  });
});

describe('à faire : scolarité', () => {
  it('sujets, déclarations, soutenances et archives', () => {
    const tasks = officeTasks({
      subjects: list(subject({ status: 'submitted' }), subject({ status: 'in_review' })),
      submittedInternships: list(internship()),
      files: list(completeFile(), completeFile({ id: 'b', defenseId: 'd' }), pfeFile({ id: 'c' })),
      defenses: list(defense({ status: 'report_submitted' }), defense({ id: 'b' })),
    });
    expect(texts(tasks)).toEqual([
      '2 sujets à examiner.',
      '1 déclaration de stage à examiner.',
      '1 dossier complet à programmer.',
      '1 dossier à archiver.',
    ]);
  });
});

it('les avis non lus sont une tâche', () => {
  expect(inboxTasks(0)).toEqual([]);
  expect(texts(inboxTasks(2))).toEqual(['2 avis non lus.']);
});
