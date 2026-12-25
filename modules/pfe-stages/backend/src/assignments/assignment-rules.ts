import { reasonErrors } from '../applications/application-rules.js';
import { BodyReader } from '../common/body.js';

export type AssignmentStatus = 'active' | 'cancelled';

/** La scolarité justifie toujours une annulation ou un changement. */
const REASON_MIN = 10;

export function readAcceptance(body: unknown): { applicationId: string } {
  const reader = new BodyReader(body, ['applicationId']);
  const applicationId = reader.text('applicationId');
  if (applicationId === '') {
    reader.errors.push({
      path: 'applicationId',
      rule: 'REQUIRED',
      message: 'Choisissez une candidature.',
    });
  }
  reader.done();
  return { applicationId };
}

export function readCancellation(body: unknown): { reason: string } {
  const reader = new BodyReader(body, ['reason']);
  const reason = reader.text('reason');
  reader.errors.push(...reasonErrors(reason, REASON_MIN));
  reader.done();
  return { reason };
}

/** `subjectId` en minuscules, comme PostgreSQL l'écrit, pour le comparer à celui de l'affectation. */
export function readChange(body: unknown): { subjectId: string; reason: string } {
  const reader = new BodyReader(body, ['subjectId', 'reason']);
  const subjectId = reader.text('subjectId').toLowerCase();
  const reason = reader.text('reason');
  if (subjectId === '') {
    reader.errors.push({ path: 'subjectId', rule: 'REQUIRED', message: 'Choisissez un sujet.' });
  }
  reader.errors.push(...reasonErrors(reason, REASON_MIN));
  reader.done();
  return { subjectId, reason };
}
