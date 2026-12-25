'use client';

import { Alert, PageHeader, type ModulePageProps } from '@estin/shell-ui';
import { ApplySection } from '../applications/apply-section';
import { SupervisorSection } from '../applications/supervisor-section';
import { formatDate } from '../lib/format';
import { apiPath, pagePath } from '../lib/paths';
import { isAdmin, isStudent, type Session } from '../lib/session';
import { useApi } from '../lib/use-api';
import { useNames } from '../lib/use-names';
import { Loaded } from '../ui/page-states';
import { Screen } from '../ui/screen';
import styles from '../ui/ui.module.css';
import { useNotice } from '../ui/use-notice';
import { DOMAIN_LABELS, specialtiesText } from './labels';
import { isAuthor, isPending } from './rules';
import { SubjectStatusBadge } from './status-badge';
import { SubjectActions } from './subject-actions';
import { SubjectHistory } from './subject-history';
import type { Subject } from './types';

const SECTIONS = [
  ['description', 'Description'],
  ['problem', 'Problématique'],
  ['objectives', 'Objectifs'],
  ['technologies', 'Technologies'],
  ['prerequisites', 'Prérequis'],
  ['constraints', 'Contraintes'],
] as const;

function Sheet({ subject, supervisor }: { subject: Subject; supervisor: string }) {
  return (
    <>
      <dl className={styles.details}>
        <dt>Encadrant</dt>
        <dd>{supervisor}</dd>
        <dt>Domaine</dt>
        <dd>{subject.domain ? DOMAIN_LABELS[subject.domain] : 'Non renseigné'}</dd>
        <dt>Spécialités</dt>
        <dd>{specialtiesText(subject.specialties) || 'Non renseigné'}</dd>
        <dt>Places</dt>
        <dd>{subject.capacity}</dd>
        <dt>Année universitaire</dt>
        <dd>{subject.academicYear}</dd>
        {subject.submittedAt && (
          <>
            <dt>Soumis le</dt>
            <dd>{formatDate(subject.submittedAt)}</dd>
          </>
        )}
        {subject.decidedAt && (
          <>
            <dt>Décision le</dt>
            <dd>{formatDate(subject.decidedAt)}</dd>
          </>
        )}
        {subject.sourceId && (
          <>
            <dt>Origine</dt>
            <dd>Repris d’un sujet d’une année précédente</dd>
          </>
        )}
      </dl>
      {SECTIONS.map(([field, heading]) => {
        const value = subject[field];
        const text = Array.isArray(value) ? value.join(', ') : value;
        return (
          <section key={field} className={styles.section}>
            <h2>{heading}</h2>
            <p className={text ? styles.text : styles.muted}>{text || 'Non renseigné'}</p>
          </section>
        );
      })}
    </>
  );
}

function Detail({
  session,
  subject,
  reload,
}: {
  session: Session;
  subject: Subject;
  reload: () => void;
}) {
  const name = useNames(session, [subject.supervisorId]);
  const author = isAuthor(session, subject);
  const insider = author || isAdmin(session);
  const published = subject.status === 'approved' || subject.status === 'closed';
  const { notice, announce } = useNotice();
  const done = (message: string) => {
    announce(message);
    reload();
  };

  return (
    <>
      <p>
        <a href={pagePath('/sujets')}>Retour aux sujets</a>
      </p>
      <PageHeader title={subject.title} />
      <p>
        <SubjectStatusBadge status={subject.status} />
      </p>
      {notice}
      {insider && subject.reason && subject.status === 'rejected' && (
        <Alert tone="error" title="Motif du refus">
          <p className={styles.text}>{subject.reason}</p>
        </Alert>
      )}
      {insider && subject.reason && subject.status === 'changes_requested' && (
        <Alert tone="warning" title="Modifications demandées par la scolarité">
          <p className={styles.text}>{subject.reason}</p>
        </Alert>
      )}
      {author && isPending(subject.status) && (
        <Alert>
          La scolarité examine ce sujet : il n’est plus modifiable, sauf s’il vous est renvoyé.
        </Alert>
      )}
      <SubjectActions session={session} subject={subject} onDone={done} />
      {author && published && (
        <SupervisorSection session={session} subject={subject} onDone={done} />
      )}
      <Sheet subject={subject} supervisor={name(subject.supervisorId)} />
      {isStudent(session) && published && <ApplySection subject={subject} onDone={done} />}
      {insider && (
        <SubjectHistory key={subject.updatedAt} session={session} subjectId={subject.id} />
      )}
    </>
  );
}

function SubjectLoader({ session, id }: { session: Session; id: string }) {
  const subject = useApi<Subject>(apiPath(`/subjects/${encodeURIComponent(id)}`));
  return (
    <Loaded resource={subject}>
      {(data) => <Detail session={session} subject={data} reload={subject.reload} />}
    </Loaded>
  );
}

export function SubjectPage({ params }: ModulePageProps) {
  return (
    <Screen section="/sujets">
      {(session) => <SubjectLoader session={session} id={params['id'] ?? ''} />}
    </Screen>
  );
}
