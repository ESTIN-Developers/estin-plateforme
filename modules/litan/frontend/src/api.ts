import { apiGet, apiSend } from '@estin/shell-ui';

const BASE = '/api/v1/litan';

export interface PersonRef {
  id: string;
  fullName: string | null;
  email: string | null;
  kind: string;
}

export interface DashboardSummary {
  actor: { personId: string; litanRole: string; teamId: string | null };
  equipment: { total: number; byStatus: Record<string, number> };
  loans: { active: number; pending: number; overdue: number };
  components: { total: number; lowStock: number };
  maintenance: { openInterventions: number; duePlans: number };
  requests: { open: number };
}

export interface RefItem {
  id: string;
  name: string;
  isArchived: boolean;
  roomId?: string | null;
  contact?: string | null;
  departmentId?: string | null;
  _count?: Record<string, number>;
}

export interface EquipmentItem {
  id: string;
  reference: string;
  designation: string;
  categoryId: string;
  category: { id: string; name: string };
  locationId: string | null;
  location: { id: string; name: string; roomId?: string | null } | null;
  supplierId: string | null;
  supplier: { id: string; name: string } | null;
  acquisitionDate: string | null;
  status: string;
  currentPersonId: string | null;
  currentPerson: PersonRef | null;
  assignedTeamId: string | null;
  assignedTeam: { id: string; name: string } | null;
  isArchived: boolean;
  notes: string | null;
}

export interface EquipmentHistoryResponse {
  equipment: { id: string; reference: string; designation: string };
  entries: Array<{
    id: string;
    kind: 'AUDIT' | 'LOAN' | 'INTERVENTION';
    date: string;
    action: string;
    actor: PersonRef | null;
    detail: unknown;
  }>;
}

export interface ComponentItem {
  id: string;
  name: string;
  type: string;
  quantity: number;
  minThreshold: number;
  lowStock: boolean;
  locationId: string | null;
  location: { id: string; name: string } | null;
  entryDate: string;
  exitDate: string | null;
}

export interface LoanItem {
  id: string;
  equipmentId: string;
  equipment: { id: string; reference: string; designation: string; status: string };
  requesterPersonId: string;
  requester: PersonRef | null;
  startDate: string;
  endDate: string;
  status: string;
  rejectReason: string | null;
  validatedByPersonId: string | null;
  validatedBy: PersonRef | null;
  returnedAt: string | null;
  returnCondition: string | null;
  createdAt: string;
}

export interface InterventionItem {
  id: string;
  equipmentId: string;
  equipment: { id: string; reference: string; designation: string; status: string };
  type: string;
  status: string;
  date: string;
  technician: string | null;
  cost: number | null;
  result: string | null;
  description: string | null;
  reportedByPersonId: string | null;
  reportedBy: PersonRef | null;
  closedAt: string | null;
}

export interface MaintenancePlanItem {
  id: string;
  equipmentId: string;
  equipment: { id: string; reference: string; designation: string; status: string };
  intervalMonths: number;
  lastDoneAt: string | null;
  nextDueAt: string;
  isActive: boolean;
  isDue: boolean;
}

export interface RequestItem {
  id: string;
  requesterPersonId: string;
  requester: PersonRef | null;
  type: string;
  itemLabel: string;
  componentId: string | null;
  component: { id: string; name: string } | null;
  justification: string;
  quantity: number;
  status: string;
  statusHistory: Array<{ status: string; at: string; by: string; note?: string | null }>;
  createdAt: string;
}

export interface LabMemberItem {
  personId: string;
  role: string;
  teamId: string | null;
  team: { id: string; name: string } | null;
  isActive: boolean;
  person: PersonRef;
}

export interface AuditLogItem {
  id: string;
  actorPersonId: string | null;
  actor: PersonRef | null;
  action: string;
  entityType: string;
  entityId: string | null;
  payload: unknown;
  createdAt: string;
}

export const litanApi = {
  getDashboard: () => apiGet<DashboardSummary>(`${BASE}/dashboard`),

  listEquipment: (params: Record<string, string | undefined> = {}) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v) qs.set(k, v);
    }
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiGet<{ items: EquipmentItem[]; total: number; page: number; pageSize: number }>(
      `${BASE}/equipment${suffix}`,
    );
  },
  getEquipment: (id: string) => apiGet<EquipmentItem>(`${BASE}/equipment/${id}`),
  createEquipment: (body: unknown) => apiSend<EquipmentItem>('POST', `${BASE}/equipment`, body),
  updateEquipment: (id: string, body: unknown) =>
    apiSend<EquipmentItem>('PATCH', `${BASE}/equipment/${id}`, body),
  archiveEquipment: (id: string) => apiSend<EquipmentItem>('DELETE', `${BASE}/equipment/${id}`),
  restoreEquipment: (id: string) =>
    apiSend<EquipmentItem>('POST', `${BASE}/equipment/${id}/restore`),
  assignEquipment: (id: string, body: unknown) =>
    apiSend<EquipmentItem>('POST', `${BASE}/equipment/${id}/assign`, body),
  getEquipmentHistory: (id: string) =>
    apiGet<EquipmentHistoryResponse>(`${BASE}/equipment/${id}/history`),
  getEquipmentQr: (id: string) =>
    apiGet<{
      equipmentId: string;
      reference: string;
      designation: string;
      url: string;
      svg: string;
    }>(`${BASE}/equipment/${id}/qr`),

  listComponents: (lowStockOnly = false) =>
    apiGet<{ items: ComponentItem[] }>(
      `${BASE}/components${lowStockOnly ? '?lowStockOnly=true' : ''}`,
    ),
  createComponent: (body: unknown) => apiSend<ComponentItem>('POST', `${BASE}/components`, body),
  recordMovement: (id: string, body: unknown) =>
    apiSend<unknown>('POST', `${BASE}/components/${id}/movements`, body),

  listLoans: (status?: string) =>
    apiGet<{ items: LoanItem[] }>(`${BASE}/loans${status ? `?status=${status}` : ''}`),
  createLoan: (body: unknown) => apiSend<LoanItem>('POST', `${BASE}/loans`, body),
  approveLoan: (id: string) => apiSend<LoanItem>('POST', `${BASE}/loans/${id}/approve`),
  rejectLoan: (id: string, reason: string) =>
    apiSend<LoanItem>('POST', `${BASE}/loans/${id}/reject`, { reason }),
  returnLoan: (id: string, condition: 'GOOD' | 'BROKEN', note?: string) =>
    apiSend<LoanItem>('POST', `${BASE}/loans/${id}/return`, { condition, note }),

  listInterventions: (status?: string) =>
    apiGet<{ items: InterventionItem[] }>(
      `${BASE}/interventions${status ? `?status=${status}` : ''}`,
    ),
  reportFailure: (body: unknown) =>
    apiSend<InterventionItem>('POST', `${BASE}/interventions`, body),
  recordIntervention: (body: unknown) =>
    apiSend<InterventionItem>('POST', `${BASE}/interventions/records`, body),
  closeIntervention: (id: string, body: unknown) =>
    apiSend<InterventionItem>('POST', `${BASE}/interventions/${id}/close`, body),

  listMaintenancePlans: () => apiGet<{ items: MaintenancePlanItem[] }>(`${BASE}/maintenance-plans`),
  createMaintenancePlan: (body: unknown) =>
    apiSend<MaintenancePlanItem>('POST', `${BASE}/maintenance-plans`, body),
  updateMaintenancePlan: (id: string, body: unknown) =>
    apiSend<MaintenancePlanItem>('PATCH', `${BASE}/maintenance-plans/${id}`, body),

  listRequests: (status?: string) =>
    apiGet<{ items: RequestItem[] }>(`${BASE}/requests${status ? `?status=${status}` : ''}`),
  createRequest: (body: unknown) => apiSend<RequestItem>('POST', `${BASE}/requests`, body),
  transitionRequest: (id: string, status: string, note?: string) =>
    apiSend<RequestItem>('POST', `${BASE}/requests/${id}/transition`, { status, note }),

  listReferential: (kind: 'categories' | 'locations' | 'suppliers' | 'teams') =>
    apiGet<{ items: RefItem[] }>(`${BASE}/${kind}`),
  createReferential: (kind: 'categories' | 'locations' | 'suppliers' | 'teams', body: unknown) =>
    apiSend<RefItem>('POST', `${BASE}/${kind}`, body),
  deleteReferential: (kind: 'categories' | 'locations' | 'suppliers' | 'teams', id: string) =>
    apiSend<unknown>('DELETE', `${BASE}/${kind}/${id}`),
  syncEstinRooms: () =>
    apiSend<{ totalRooms: number; created: number; linked: number }>(
      'POST',
      `${BASE}/locations/sync-estin`,
    ),

  listMembers: () => apiGet<{ items: LabMemberItem[] }>(`${BASE}/members`),
  upsertMember: (body: unknown) => apiSend<LabMemberItem>('POST', `${BASE}/members`, body),
  updateMember: (personId: string, body: unknown) =>
    apiSend<LabMemberItem>('PATCH', `${BASE}/members/${personId}`, body),
  searchDirectory: (q: string) =>
    apiGet<{ items: PersonRef[] }>(`${BASE}/members/directory?q=${encodeURIComponent(q)}`),

  listAudit: (params: Record<string, string | undefined> = {}) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v) qs.set(k, v);
    }
    return apiGet<{ items: AuditLogItem[]; total: number; page: number; pageSize: number }>(
      `${BASE}/audit${qs.toString() ? `?${qs.toString()}` : ''}`,
    );
  },
};
