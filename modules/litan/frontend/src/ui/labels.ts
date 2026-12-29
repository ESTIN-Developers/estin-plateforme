export const EQUIPMENT_STATUS_LABELS: Record<string, string> = {
  AVAILABLE: 'Disponible',
  LOANED: 'Emprunté',
  ASSIGNED: 'Affecté',
  MAINTENANCE: 'En maintenance',
  BROKEN: 'En panne',
  ARCHIVED: 'Archivé',
};

export const LOAN_STATUS_LABELS: Record<string, string> = {
  PENDING: 'En attente',
  APPROVED: 'Validé',
  REJECTED: 'Refusé',
  RETURNED: 'Retourné',
  CANCELLED: 'Annulé',
};

export const REQUEST_STATUS_LABELS: Record<string, string> = {
  PENDING: 'En attente',
  APPROVED: 'Validée',
  IN_PROGRESS: 'En cours',
  DELIVERED: 'Livrée',
  REJECTED: 'Refusée',
};

export const REQUEST_TYPE_LABELS: Record<string, string> = {
  NEW_EQUIPMENT: 'Nouveau matériel',
  REPLENISHMENT: 'Réapprovisionnement',
};

export const INTERVENTION_TYPE_LABELS: Record<string, string> = {
  CORRECTIVE: 'Corrective',
  PREVENTIVE: 'Préventive',
};

export const INTERVENTION_STATUS_LABELS: Record<string, string> = {
  OPEN: 'Ouverte',
  CLOSED: 'Clôturée',
};

export const LITAN_ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Administrateur',
  TEAM_LEAD: "Responsable d'équipe",
  MEMBER: 'Membre permanent',
  ASSOCIATE: 'Membre associé',
  GUEST: 'Invité',
};

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('fr-FR', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString('fr-FR', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatPerson(
  person?: { id: string; fullName: string | null } | null,
  fallbackId?: string | null,
): string {
  if (person?.fullName) return `${person.fullName} (${person.id})`;
  if (person?.id) return person.id;
  if (fallbackId) return fallbackId;
  return '—';
}
