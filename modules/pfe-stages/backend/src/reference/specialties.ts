/**
 * Spécialités du 2nd cycle de l'ESTIN, chacune menant au double diplôme « Ingénieur & Master » :
 * IA et data science (arrêté n°1453 du 30 décembre 2021), cybersécurité (arrêté n°1454 du
 * 30 décembre 2021), systèmes intelligents et connectés (offre de 2025).
 */
export const SPECIALTIES = ['ai_data_science', 'cybersecurity', 'smart_connected_systems'] as const;
export type Specialty = (typeof SPECIALTIES)[number];

export const isSpecialty = (value: string): value is Specialty =>
  (SPECIALTIES as readonly string[]).includes(value);
