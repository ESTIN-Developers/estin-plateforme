'use client';

import { PageHeader } from '../../ui';
import { CampaignSection } from './settings/campaign-section';
import { DefenseSlotsSection } from './settings/defense-slots-section';
import { JuriesSection } from './settings/juries-section';
import { NotificationSettingsSection } from './settings/notification-settings-section';
import { RoomsSection } from './settings/rooms-section';

const SECTIONS = [
  { id: 'campagne', label: 'Campagne' },
  { id: 'plages', label: 'Plages de soutenance' },
  { id: 'salles', label: 'Salles' },
  { id: 'jurys', label: 'Jurys' },
  { id: 'avis', label: 'Avis' },
];

/**
 * Paramètres de la campagne (`administration/parametres`) : calendrier et règles, plages de
 * soutenance, salles, jurys, avis. Chaque section charge ses données et enregistre seule : l'échec
 * de l'une n'empêche pas les autres.
 */
export function AdminSettingsPage() {
  return (
    <>
      <PageHeader
        title="Paramètres de la campagne"
        description="Calendrier et règles de la campagne en cours, plages de soutenance, salles, jurys et avis."
      />
      <nav aria-label="Sections de la page">
        <ul>
          {SECTIONS.map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`}>{section.label}</a>
            </li>
          ))}
        </ul>
      </nav>
      <CampaignSection />
      <DefenseSlotsSection />
      <RoomsSection />
      <JuriesSection />
      <NotificationSettingsSection />
    </>
  );
}
