const base = '/materiel';

/** Adresses des pages ; les chemins relatifs du manifeste sont déclarés dans index.ts. */
export const paths = {
  home: base,
  equipment: `${base}/equipements`,
  newEquipment: `${base}/equipements/nouveau`,
  equipmentItem: (id: string) => `${base}/equipements/${id}`,
  editEquipment: (id: string) => `${base}/equipements/${id}/modifier`,
  components: `${base}/composants`,
  newComponent: `${base}/composants/nouveau`,
  component: (id: string) => `${base}/composants/${id}`,
  loans: `${base}/emprunts`,
  maintenance: `${base}/maintenance`,
  reportAnomaly: `${base}/maintenance/signaler`,
  anomaly: (id: string) => `${base}/maintenance/anomalies/${id}`,
  preventive: `${base}/maintenance/preventive`,
  requests: `${base}/demandes`,
  newRequest: `${base}/demandes/nouvelle`,
  requestsToProcess: `${base}/demandes/a-traiter`,
  request: (id: string) => `${base}/demandes/${id}`,
  members: `${base}/membres`,
  journal: `${base}/journal`,
};
