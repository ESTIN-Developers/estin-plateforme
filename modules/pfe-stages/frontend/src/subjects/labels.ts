import type { Tone } from '../ui/badge';
import type { Domain, Specialty, SubjectStatus } from './types';

export const STATUS_LABELS: Record<SubjectStatus, { label: string; tone: Tone }> = {
  draft: { label: 'Brouillon', tone: 'neutral' },
  submitted: { label: 'Soumis', tone: 'info' },
  in_review: { label: 'En vérification', tone: 'info' },
  approved: { label: 'Validé', tone: 'success' },
  rejected: { label: 'Refusé', tone: 'danger' },
  changes_requested: { label: 'À modifier', tone: 'warning' },
  closed: { label: 'Complet', tone: 'neutral' },
};

export const DOMAIN_LABELS: Record<Domain, string> = {
  ai: 'Intelligence artificielle',
  cybersecurity: 'Cybersécurité',
  networks: 'Réseaux et systèmes',
  software: 'Génie logiciel',
  embedded: 'Systèmes embarqués et IoT',
  other: 'Autre',
};

export const SPECIALTY_LABELS: Record<Specialty, string> = {
  ai_data_science: 'Intelligence Artificielle et Data Science',
  cybersecurity: 'Cybersécurité',
  smart_connected_systems: 'Ingénierie des Systèmes Intelligents et Connectés',
};

/** Options d'une liste déroulante à partir d'une table de libellés. */
export const optionsOf = (labels: Record<string, string>) =>
  Object.entries(labels).map(([value, label]) => ({ value, label }));

export const specialtiesText = (specialties: readonly Specialty[]) =>
  specialties.map((specialty) => SPECIALTY_LABELS[specialty]).join(', ');
