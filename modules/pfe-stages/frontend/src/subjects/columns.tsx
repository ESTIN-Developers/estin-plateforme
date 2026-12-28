import type { DataTableColumn } from '@estin/shell-ui';
import { pagePath } from '../lib/paths';
import { specialtiesText } from './labels';
import { SubjectStatusBadge } from './status-badge';
import type { Subject } from './types';

export const titleColumn: DataTableColumn<Subject> = {
  key: 'title',
  header: 'Titre',
  render: (subject) => <a href={pagePath(`/sujets/${subject.id}`)}>{subject.title}</a>,
};

export const statusColumn: DataTableColumn<Subject> = {
  key: 'status',
  header: 'État',
  render: (subject) => <SubjectStatusBadge status={subject.status} />,
};

export const specialtiesColumn: DataTableColumn<Subject> = {
  key: 'specialties',
  header: 'Spécialités',
  render: (subject) => specialtiesText(subject.specialties),
};

export const capacityColumn: DataTableColumn<Subject> = {
  key: 'capacity',
  header: 'Places',
  align: 'right',
};

export const supervisorColumn = (name: (id: string) => string): DataTableColumn<Subject> => ({
  key: 'supervisorId',
  header: 'Encadrant',
  render: (subject) => name(subject.supervisorId),
});
