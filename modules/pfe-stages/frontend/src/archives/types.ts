/** Schéma `Archive` du contrat de l'API. */
import type { Defense } from '../defenses/types';
import type { DocumentVersion } from '../files/types';

export interface Archive extends Defense {
  /** Dernière version de chaque pièce. */
  documents: DocumentVersion[];
}
