import type { Subject } from '../subjects/types';
import type { Assignment } from './types';

export const freePlaces = (subject: Pick<Subject, 'id' | 'capacity'>, assignments: Assignment[]) =>
  Math.max(
    0,
    subject.capacity -
      assignments.filter((a) => a.status === 'active' && a.subjectId === subject.id).length,
  );
