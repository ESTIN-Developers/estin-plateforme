'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Alert, Button, DataTable, PageHeader, TextField, apiGet } from '@estin/shell-ui';
import { ExportBar } from '../follow-up/export-bar';
import { getErrorMessage } from '../lib/api-errors';
import { formatDate } from '../lib/format';
import { isAdmin, isTeacher, useIdentity, type IdentityUser } from '../lib/use-identity';
import { ModuleNav } from '../ui/module-nav';
import { EmptyState, ErrorState, LoadingState } from '../ui/page-states';
import { SelectField } from '../ui/select';
import styles from '../ui/ui.module.css';
import {
  DEFAULT_MAX_SUBJECTS,
  RECOMMENDED_MIN_SUBJECTS,
  SUBJECT_STATUS_OPTIONS,
  canTeacherEdit,
  countQuotaSubjects,
  formatAvailability,
  formatCapacity,
} from './labels';
import { SubjectStatusBadge } from './status-badge';
import type { Subject, SubjectListResponse, SubjectStatus } from './types';

export interface SubjectFilterValues {
  q: string;
  status: string;
  domain: string;
  supervisorId: string;
}

export function subjectsNavItems(user: IdentityUser, activePath: string) {
  const items = [
    { href: '/pfe-iris', label: 'Accueil', active: activePath === '' },
    { href: '/pfe-iris/sujets', label: 'Sujets', active: activePath === 'sujets' },
    {
      href: '/pfe-iris/candidatures',
      label: 'Candidatures',
      active: activePath === 'candidatures',
    },
    {
      href: '/pfe-iris/affectations',
      label: 'Affectations',
      active: activePath === 'affectations',
    },
    {
      href: '/pfe-iris/dossiers',
      label: 'Dossiers',
      active: activePath === 'dossiers',
    },
    {
      href: '/pfe-iris/soutenances',
      label: 'Soutenances',
      active: activePath === 'soutenances',
    },
  ];
  if (isAdmin(user)) {
    items.push({
      href: '/pfe-iris/planification',
      label: 'Planification',
      active: activePath === 'planification',
    });
  }
  if (isTeacher(user)) {
    items.push({
      href: '/pfe-iris/autorisations',
      label: 'Autorisations',
      active: activePath === 'autorisations',
    });
    items.push({
      href: '/pfe-iris/sujets/nouveau',
      label: 'Proposer un sujet',
      active: activePath === 'sujets/nouveau',
    });
  }
  items.push({ href: '/pfe-iris/aide', label: 'Aide', active: activePath === 'aide' });
  return items;
}

export function StudentSubjectsView({
  subjects,
  emptyFiltered,
  onReset,
}: {
  subjects: Subject[];
  emptyFiltered: boolean;
  onReset: () => void;
}) {
  if (subjects.length === 0) {
    return (
      <EmptyState
        title={emptyFiltered ? 'Aucun sujet ne correspond à votre recherche' : 'Aucun sujet publié'}
        description={
          emptyFiltered
            ? 'Modifiez vos critères de recherche ou réinitialisez les filtres.'
            : "Les sujets validés par l'administration apparaîtront ici."
        }
        action={
          emptyFiltered ? (
            <Button variant="secondary" onClick={onReset}>
              Réinitialiser les filtres
            </Button>
          ) : undefined
        }
      />
    );
  }

  return (
    <div className={styles['cardGrid']}>
      {subjects.map((subject) => (
        <article key={subject.id} className={styles['card']}>
          <div className={styles['cardHeader']}>
            <SubjectStatusBadge status={subject.status} />
            <span className={styles['cardMeta']}>{subject.domain}</span>
          </div>
          <h2 className={styles['cardTitle']}>{subject.title}</h2>
          <p className={styles['cardMeta']}>
            Encadrant : {subject.supervisorId} ·{' '}
            {formatAvailability(subject.capacity, subject.activeAssignmentsCount)}
          </p>
          <p className={styles['cardBody']}>
            {subject.description.length > 160
              ? `${subject.description.slice(0, 157)}…`
              : subject.description}
          </p>
          {subject.technologies.length > 0 && (
            <ul className={styles['tagList']} aria-label="Technologies">
              {subject.technologies.map((tech) => (
                <li key={tech} className={styles['tag']}>
                  {tech}
                </li>
              ))}
            </ul>
          )}
          <div className={styles['actions']}>
            <a className={styles['inlineLink']} href={`/pfe-iris/sujets/${subject.id}`}>
              Voir les détails
            </a>
          </div>
        </article>
      ))}
    </div>
  );
}

export function TeacherSubjectsView({
  subjects,
  allOwnSubjects,
  emptyFiltered,
  onReset,
}: {
  subjects: Subject[];
  allOwnSubjects: Subject[];
  emptyFiltered: boolean;
  onReset: () => void;
}) {
  const quotaCount = countQuotaSubjects(allOwnSubjects);
  const toReviseCount = allOwnSubjects.filter((s) => s.status === 'to_revise').length;

  return (
    <>
      <div className={styles['kpiRow']}>
        <div className={styles['kpiCard']}>
          <p className={styles['kpiValue']}>
            {quotaCount} / {DEFAULT_MAX_SUBJECTS}
          </p>
          <p className={styles['kpiLabel']}>Sujets soumis / actifs cette année</p>
        </div>
        <div className={styles['kpiCard']}>
          <p className={styles['kpiValue']}>{toReviseCount}</p>
          <p className={styles['kpiLabel']}>Sujet(s) à modifier</p>
        </div>
      </div>

      {quotaCount < RECOMMENDED_MIN_SUBJECTS && (
        <Alert tone="warning" title="Objectif de propositions">
          Vous avez actuellement {quotaCount} sujet(s) soumis sur {DEFAULT_MAX_SUBJECTS} maximum. Il
          est recommandé de soumettre au moins {RECOMMENDED_MIN_SUBJECTS} sujets (règle à valider).
        </Alert>
      )}

      {toReviseCount > 0 && (
        <Alert tone="warning" title="Corrections demandées">
          {toReviseCount} sujet(s) attendent des modifications de votre part avant nouvelle
          soumission.
        </Alert>
      )}

      {subjects.length === 0 ? (
        <EmptyState
          title={emptyFiltered ? 'Aucun sujet trouvé' : 'Aucune proposition pour le moment'}
          description={
            emptyFiltered
              ? 'Essayez de modifier ou réinitialiser vos filtres.'
              : 'Créez un brouillon pour proposer votre premier sujet de PFE.'
          }
          action={
            emptyFiltered ? (
              <Button variant="secondary" onClick={onReset}>
                Réinitialiser les filtres
              </Button>
            ) : (
              <a className="ds-button ds-button--primary" href="/pfe-iris/sujets/nouveau">
                Proposer un sujet
              </a>
            )
          }
        />
      ) : (
        <DataTable<Subject>
          caption="Mes sujets de PFE"
          rows={subjects}
          getRowKey={(row) => row.id}
          columns={[
            {
              key: 'title',
              header: 'Titre',
              render: (row) => (
                <a className={styles['inlineLink']} href={`/pfe-iris/sujets/${row.id}`}>
                  {row.title}
                </a>
              ),
            },
            { key: 'domain', header: 'Domaine' },
            {
              key: 'capacity',
              header: 'Capacité',
              render: (row) => formatCapacity(row.capacity),
            },
            {
              key: 'status',
              header: 'Statut',
              render: (row) => <SubjectStatusBadge status={row.status} />,
            },
            {
              key: 'updatedAt',
              header: 'Mis à jour le',
              render: (row) => formatDate(row.updatedAt),
            },
            {
              key: 'actions',
              header: 'Actions',
              render: (row) => (
                <div className={styles['actions']}>
                  <a className={styles['inlineLink']} href={`/pfe-iris/sujets/${row.id}`}>
                    Consulter
                  </a>
                  {canTeacherEdit(row.status) && (
                    <a
                      className={styles['inlineLink']}
                      href={`/pfe-iris/sujets/${row.id}/modifier`}
                    >
                      Modifier
                    </a>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}
    </>
  );
}

export function AdminSubjectsView({
  subjects,
  total,
  emptyFiltered,
  onReset,
}: {
  subjects: Subject[];
  total: number;
  emptyFiltered: boolean;
  onReset: () => void;
}) {
  const pendingReview = subjects.filter(
    (s) => s.status === 'submitted' || s.status === 'in_review',
  ).length;
  const validatedCount = subjects.filter((s) => s.status === 'validated').length;

  return (
    <>
      <div className={styles['kpiRow']}>
        <div className={styles['kpiCard']}>
          <p className={styles['kpiValue']}>{total}</p>
          <p className={styles['kpiLabel']}>Sujets affichés (total)</p>
        </div>
        <div className={styles['kpiCard']}>
          <p className={styles['kpiValue']}>{pendingReview}</p>
          <p className={styles['kpiLabel']}>À examiner (sur cette page)</p>
        </div>
        <div className={styles['kpiCard']}>
          <p className={styles['kpiValue']}>{validatedCount}</p>
          <p className={styles['kpiLabel']}>Validés (sur cette page)</p>
        </div>
      </div>

      {subjects.length === 0 ? (
        <EmptyState
          title={emptyFiltered ? 'Aucun sujet trouvé' : 'Aucun sujet proposé'}
          description={
            emptyFiltered
              ? 'Modifiez les filtres pour afficher d’autres propositions.'
              : 'Les propositions soumises par les enseignants apparaîtront dans cette file.'
          }
          action={
            emptyFiltered ? (
              <Button variant="secondary" onClick={onReset}>
                Réinitialiser les filtres
              </Button>
            ) : undefined
          }
        />
      ) : (
        <DataTable<Subject>
          caption="File de validation des sujets"
          rows={subjects}
          getRowKey={(row) => row.id}
          columns={[
            {
              key: 'title',
              header: 'Titre',
              render: (row) => (
                <a className={styles['inlineLink']} href={`/pfe-iris/sujets/${row.id}`}>
                  {row.title}
                </a>
              ),
            },
            { key: 'supervisorId', header: 'Enseignant' },
            { key: 'domain', header: 'Domaine' },
            {
              key: 'createdAt',
              header: 'Date',
              render: (row) => formatDate(row.createdAt),
            },
            {
              key: 'status',
              header: 'Statut',
              render: (row) => <SubjectStatusBadge status={row.status} />,
            },
            {
              key: 'actions',
              header: 'Action',
              render: (row) => (
                <a className={styles['inlineLink']} href={`/pfe-iris/sujets/${row.id}`}>
                  Consulter
                </a>
              ),
            },
          ]}
        />
      )}
    </>
  );
}

const EMPTY_FILTERS: SubjectFilterValues = { q: '', status: '', domain: '', supervisorId: '' };

export function SubjectListPage() {
  const identity = useIdentity();
  const [draftFilters, setDraftFilters] = useState<SubjectFilterValues>(EMPTY_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<SubjectFilterValues>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<
    | { kind: 'loading' }
    | { kind: 'ready'; response: SubjectListResponse }
    | { kind: 'error'; message: string }
  >({ kind: 'loading' });
  const [ownSubjects, setOwnSubjects] = useState<Subject[]>([]);

  const user = identity.kind === 'ready' ? identity.user : null;
  const admin = user ? isAdmin(user) : false;
  const teacher = user ? isTeacher(user) : false;

  useEffect(() => {
    if (!user) return;
    let active = true;
    const params = new URLSearchParams({ page: String(page), pageSize: '20' });
    if (appliedFilters.q.trim()) params.set('q', appliedFilters.q.trim());
    if (appliedFilters.status) params.set('status', appliedFilters.status);
    if (appliedFilters.domain.trim()) params.set('domain', appliedFilters.domain.trim());
    if (admin && appliedFilters.supervisorId.trim()) {
      params.set('supervisorId', appliedFilters.supervisorId.trim());
    } else if (teacher && !admin) {
      params.set('supervisorId', user.personId);
    }

    apiGet<SubjectListResponse>(`/api/v1/pfe-iris/subjects?${params.toString()}`)
      .then((response) => {
        if (active) setResult({ kind: 'ready', response });
      })
      .catch((error: unknown) => {
        if (active) setResult({ kind: 'error', message: getErrorMessage(error) });
      });

    return () => {
      active = false;
    };
  }, [user, admin, teacher, page, appliedFilters]);

  useEffect(() => {
    if (!user || !teacher || admin) return;
    let active = true;
    const params = new URLSearchParams({ supervisorId: user.personId, pageSize: '100' });
    apiGet<SubjectListResponse>(`/api/v1/pfe-iris/subjects?${params.toString()}`)
      .then((response) => {
        if (active) setOwnSubjects(response.data);
      })
      .catch(() => {
        if (active) setOwnSubjects([]);
      });
    return () => {
      active = false;
    };
  }, [user, teacher, admin]);

  const handleSearch = (event: FormEvent) => {
    event.preventDefault();
    setResult({ kind: 'loading' });
    setPage(1);
    setAppliedFilters({ ...draftFilters });
  };

  const handleReset = () => {
    setResult({ kind: 'loading' });
    setDraftFilters(EMPTY_FILTERS);
    setAppliedFilters(EMPTY_FILTERS);
    setPage(1);
  };

  const hasActiveFilters = Boolean(
    appliedFilters.q ||
    appliedFilters.status ||
    appliedFilters.domain ||
    appliedFilters.supervisorId,
  );

  if (identity.kind === 'loading') {
    return (
      <>
        <PageHeader title="Sujets de PFE" />
        <LoadingState />
      </>
    );
  }

  if (identity.kind === 'error') {
    return (
      <>
        <PageHeader title="Sujets de PFE" />
        <ErrorState message={identity.message} />
      </>
    );
  }

  const title = admin ? 'Validation des sujets' : teacher ? 'Mes sujets' : 'Catalogue des sujets';
  const description = admin
    ? 'Examinez les propositions soumises par les enseignants et suivez leur cycle de vie.'
    : teacher
      ? 'Gérez vos propositions de sujets et suivez les retours de l’administration.'
      : 'Consultez les sujets validés et ouverts pour cette année universitaire.';

  return (
    <>
      <ModuleNav items={subjectsNavItems(identity.user, 'sujets')} />
      <PageHeader
        title={title}
        description={description}
        actions={
          teacher && !admin ? (
            <a className="ds-button ds-button--primary" href="/pfe-iris/sujets/nouveau">
              Proposer un sujet
            </a>
          ) : undefined
        }
      />

      <form className={styles['filters']} onSubmit={handleSearch} role="search">
        <TextField
          label="Recherche"
          name="q"
          placeholder="Titre, domaine, technologie ou enseignant…"
          value={draftFilters.q}
          onChange={(e) => setDraftFilters((prev) => ({ ...prev, q: e.target.value }))}
        />
        <TextField
          label="Domaine"
          name="domain"
          placeholder="Ex. Génie logiciel"
          value={draftFilters.domain}
          onChange={(e) => setDraftFilters((prev) => ({ ...prev, domain: e.target.value }))}
        />
        {(admin || teacher) && (
          <SelectField
            label="Statut"
            name="status"
            placeholder="Tous les statuts"
            options={SUBJECT_STATUS_OPTIONS}
            value={draftFilters.status as SubjectStatus | ''}
            onChange={(e) => setDraftFilters((prev) => ({ ...prev, status: e.target.value }))}
          />
        )}
        {admin && (
          <TextField
            label="Identifiant enseignant"
            name="supervisorId"
            placeholder="Ex. ens-0009"
            value={draftFilters.supervisorId}
            onChange={(e) => setDraftFilters((prev) => ({ ...prev, supervisorId: e.target.value }))}
          />
        )}
        <div className={styles['filterActions']}>
          <Button type="submit">Filtrer</Button>
          <Button variant="secondary" onClick={handleReset}>
            Réinitialiser
          </Button>
        </div>
      </form>

      {admin && (
        <ExportBar
          reportType="subjects"
          filters={{
            status: appliedFilters.status || undefined,
            q: appliedFilters.q || undefined,
          }}
        />
      )}

      {result.kind === 'loading' && <LoadingState message="Chargement des sujets…" />}
      {result.kind === 'error' && <ErrorState message={result.message} />}
      {result.kind === 'ready' && (
        <>
          {admin ? (
            <AdminSubjectsView
              subjects={result.response.data}
              total={result.response.pagination.total}
              emptyFiltered={hasActiveFilters}
              onReset={handleReset}
            />
          ) : teacher ? (
            <TeacherSubjectsView
              subjects={result.response.data}
              allOwnSubjects={ownSubjects.length > 0 ? ownSubjects : result.response.data}
              emptyFiltered={hasActiveFilters}
              onReset={handleReset}
            />
          ) : (
            <StudentSubjectsView
              subjects={result.response.data}
              emptyFiltered={hasActiveFilters}
              onReset={handleReset}
            />
          )}

          {result.response.pagination.totalPages > 1 && (
            <div className={styles['pagination']}>
              <span>
                Page {result.response.pagination.page} sur {result.response.pagination.totalPages} (
                {result.response.pagination.total} sujet(s))
              </span>
              <div className={styles['actions']}>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => {
                    setResult({ kind: 'loading' });
                    setPage((p) => Math.max(1, p - 1));
                  }}
                >
                  Précédent
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page >= result.response.pagination.totalPages}
                  onClick={() => {
                    setResult({ kind: 'loading' });
                    setPage((p) => Math.min(result.response.pagination.totalPages, p + 1));
                  }}
                >
                  Suivant
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
