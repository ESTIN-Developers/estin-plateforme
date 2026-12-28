import type { DataTableColumn } from '@estin/shell-ui';
import { formatDate } from '../lib/format';
import { pagePath } from '../lib/paths';
import { periodText } from './model';
import { InternshipStatusBadge } from './status-badge';
import type { Internship } from './types';

export const organizationColumn: DataTableColumn<Internship> = {
  key: 'organizationName',
  header: 'Organisme d’accueil',
  render: (internship) => (
    <a href={pagePath(`/stages/${internship.id}`)}>{internship.organizationName}</a>
  ),
};

export const periodColumn: DataTableColumn<Internship> = {
  key: 'period',
  header: 'Période',
  render: (internship) => periodText(internship, formatDate),
};

export const statusColumn: DataTableColumn<Internship> = {
  key: 'status',
  header: 'État',
  render: (internship) => <InternshipStatusBadge status={internship.status} />,
};

export const declaredColumn: DataTableColumn<Internship> = {
  key: 'createdAt',
  header: 'Déclarée le',
  render: (internship) => formatDate(internship.createdAt),
};

export const studentColumn = (name: (id: string) => string): DataTableColumn<Internship> => ({
  key: 'studentId',
  header: 'Étudiant',
  render: (internship) => name(internship.studentId),
});
