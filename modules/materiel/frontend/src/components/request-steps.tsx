import { formatDay, personLabel } from '../format';
import { fill, m } from '../i18n';
import type { RequestStatus, SupplyRequest } from '../types';
import { css } from '../ui';

const CYCLE: RequestStatus[] = ['pending', 'approved', 'in_progress', 'delivered'];

/** Étapes d'E13 : date de chaque statut atteint, « à venir » sinon ; un refus termine le cycle. */
export function RequestSteps({ request }: { request: SupplyRequest }) {
  const steps: RequestStatus[] = request.status === 'refused' ? ['pending', 'refused'] : CYCLE;
  return (
    <ol className={css.steps} aria-label={m.requests.progress}>
      {steps.map((status) => {
        const event = request.events.find((candidate) => candidate.status === status);
        const tone = event ? (status === 'refused' ? css.stepRefused : css.stepDone) : '';
        return (
          <li
            key={status}
            className={`${css.step} ${tone}`}
            aria-current={status === request.status ? 'step' : undefined}
          >
            <strong>{m.requests.statuses[status]}</strong>
            {event ? formatDay(event.at) : m.requests.upcoming}
            {event && <div>{fill(m.requests.by, { name: personLabel(event.author) })}</div>}
          </li>
        );
      })}
    </ol>
  );
}
