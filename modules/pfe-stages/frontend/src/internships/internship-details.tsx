import { Fragment } from 'react';
import { formatDate } from '../lib/format';
import styles from '../ui/ui.module.css';
import { countryName, formatLongDay, periodText } from './model';
import type { Internship } from './types';

const lines = (...values: string[]) => values.filter(Boolean).join('\n');
const contacts = (...values: string[]) => values.filter(Boolean).join(' · ');

/** Tout ce qui est déclaré, tel que le lisent l'étudiant, l'encadrant et la scolarité. */
export function InternshipDetails({
  internship,
  name,
}: {
  internship: Internship;
  name: (id: string) => string;
}) {
  const rows = [
    ['Étudiant', name(internship.studentId)],
    ['Sujet du PFE', internship.subjectTitle],
    ['Encadrant académique', name(internship.supervisorId)],
    [
      'Organisme d’accueil',
      lines(
        internship.organizationName,
        internship.organizationAddress,
        countryName(internship.organizationCountry),
        contacts(internship.organizationPhone, internship.organizationEmail),
      ),
    ],
    ['Représenté par', internship.representativeName],
    [
      'Co-encadrant',
      lines(
        contacts(internship.coSupervisorName, internship.coSupervisorPosition),
        contacts(internship.coSupervisorEmail, internship.coSupervisorPhone),
      ),
    ],
    ['Thème', internship.topic],
    ['Période', periodText(internship, formatLongDay)],
    ['Programme de travail', internship.workProgram],
    ['Rapport confidentiel', internship.confidentialReport ? 'Oui' : 'Non'],
    ['Accord de partenariat', internship.partnershipConfirmed && 'Confirmé par la scolarité'],
    ['Déclarée le', formatDate(internship.createdAt)],
    ['Décision le', internship.decidedAt && formatDate(internship.decidedAt)],
  ] as const;

  return (
    <dl className={styles.details}>
      {rows.map(
        ([term, value]) =>
          value && (
            <Fragment key={term}>
              <dt>{term}</dt>
              <dd className={styles.text}>{value}</dd>
            </Fragment>
          ),
      )}
    </dl>
  );
}
