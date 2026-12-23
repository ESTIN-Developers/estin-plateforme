/**
 * Vue minimale de la réponse HTTP suffisante pour poser un en-tête `Location` en `201`.
 * Évite d'importer les types Express (non dépendance directe du service).
 */
export interface HeaderWriter {
  header(name: string, value: string): void;
}
