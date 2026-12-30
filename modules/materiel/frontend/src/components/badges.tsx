import { m } from '../i18n';
import type { AnomalyStatus, EquipmentState, RequestStatus } from '../types';
import { Badge, type Tone } from '../ui';

const STATE: Record<EquipmentState, Tone> = {
  available: 'success',
  in_use: 'info',
  broken: 'danger',
  under_maintenance: 'warning',
  retired: 'neutral',
};
const REQUEST: Record<RequestStatus, Tone> = {
  pending: 'neutral',
  approved: 'info',
  in_progress: 'warning',
  delivered: 'success',
  refused: 'danger',
};
const ANOMALY: Record<AnomalyStatus, Tone> = {
  reported: 'danger',
  in_progress: 'warning',
  resolved: 'success',
};

export const StateBadge = ({ state }: { state: EquipmentState }) => (
  <Badge tone={STATE[state]}>{m.equipment.states[state]}</Badge>
);
export const RequestBadge = ({ status }: { status: RequestStatus }) => (
  <Badge tone={REQUEST[status]}>{m.requests.statuses[status]}</Badge>
);
export const AnomalyBadge = ({ status }: { status: AnomalyStatus }) => (
  <Badge tone={ANOMALY[status]}>{m.maintenance.statuses[status]}</Badge>
);
export const StockBadge = ({ low }: { low: boolean }) => (
  <Badge tone={low ? 'warning' : 'success'}>{low ? m.components.low : m.components.ok}</Badge>
);

export const optionsOf = <K extends string>(labels: Record<K, string>) =>
  (Object.entries(labels) as [K, string][]).map(([value, label]) => ({ value, label }));
