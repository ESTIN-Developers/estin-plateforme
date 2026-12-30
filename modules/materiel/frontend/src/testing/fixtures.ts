import type { Component, Equipment, SupplyRequest } from '../types';

export const ID = '11111111-1111-4111-8111-111111111111';
export const OTHER_ID = '22222222-2222-4222-8222-222222222222';
export const rayan = { id: 'ens-0002', name: 'Rayan Yahiaoui' };
export const meriem = { id: 'ens-0010', name: 'Meriem Lounis' };

export const laptop: Equipment = {
  id: ID,
  designation: 'PC portable 15 pouces',
  reference: 'LIT-PC-014',
  category: { id: 'c1', label: 'Informatique' },
  location: { id: 'l1', label: 'Salle 2' },
  supplier: null,
  acquiredOn: '2026-11-03',
  state: 'in_use',
  currentUser: rayan,
};

export const sensor: Component = {
  id: ID,
  name: 'Capteur HC-SR04',
  type: { id: 't1', label: 'Capteur' },
  storage: { id: 's1', label: 'Tiroir B2' },
  quantity: 3,
  threshold: 5,
  low: true,
  enteredOn: '2026-10-01',
  lastExitOn: '2026-12-08',
};

export const request: SupplyRequest = {
  id: ID,
  type: 'new_equipment',
  designation: 'Oscilloscope numérique',
  quantity: 1,
  justification: 'Nécessaire aux essais.',
  requester: rayan,
  status: 'pending',
  decisionReason: null,
  createdAt: '2026-12-12T09:00:00.000Z',
  integratedQuantity: 0,
  events: [{ status: 'pending', at: '2026-12-12T09:00:00.000Z', author: rayan, reason: null }],
  integrations: [],
};

export const references = [
  { id: 'c1', kind: 'category', label: 'Informatique' },
  { id: 'l1', kind: 'location', label: 'Salle 2' },
  { id: 't1', kind: 'component_type', label: 'Capteur' },
  { id: 's1', kind: 'storage', label: 'Tiroir B2' },
];
