/** Formes de l'API, d'après contracts/openapi.yaml. */
export type LabRole = 'admin' | 'team_lead' | 'permanent' | 'associate' | 'guest';
export type Permission =
  | 'viewEquipment'
  | 'manageEquipment'
  | 'viewEquipmentHistory'
  | 'viewComponents'
  | 'manageComponents'
  | 'borrowComponents'
  | 'reportAnomalies'
  | 'declareRequests'
  | 'decideRequests'
  | 'manageMaintenance'
  | 'manageMembers'
  | 'viewJournal';

export interface Person {
  id: string;
  name: string | null;
}
export interface Pagination {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}
export interface Page<T> {
  data: T[];
  pagination: Pagination;
}
export interface Me {
  personId: string;
  name: string;
  role: LabRole;
  permissions: Permission[];
}
export interface Member {
  person: Person;
  role: LabRole;
  active: boolean;
  createdAt: string;
}
export type ReferenceKind = 'category' | 'location' | 'component_type' | 'storage';
export interface ReferenceValue {
  id: string;
  kind: ReferenceKind;
  label: string;
}

export interface Labelled {
  id: string;
  label: string;
}
export type EquipmentState = 'available' | 'in_use' | 'broken' | 'under_maintenance' | 'retired';
export interface Equipment {
  id: string;
  designation: string;
  reference: string;
  category: Labelled;
  location: Labelled;
  supplier: string | null;
  acquiredOn: string | null;
  state: EquipmentState;
  currentUser: Person | null;
}
export interface EquipmentMovement {
  id: string;
  createdAt: string;
  type: 'assignment' | 'return' | 'relocation';
  user: Person | null;
  from: string | null;
  to: string | null;
  author: Person;
}
export interface EquipmentLabel {
  url: string;
  reference: string;
  designation: string;
}
export interface Component {
  id: string;
  name: string;
  type: Labelled;
  storage: Labelled;
  quantity: number;
  threshold: number;
  low: boolean;
  enteredOn: string;
  lastExitOn: string | null;
}
export interface StockMovement {
  id: string;
  createdAt: string;
  type: 'entry' | 'adjustment' | 'loan' | 'return' | 'delivery';
  delta: number;
  quantityAfter: number;
  author: Person;
}
export interface Loan {
  id: string;
  component: { id: string; name: string };
  borrower: Person;
  quantity: number;
  remaining: number;
  borrowedAt: string;
  closedAt: string | null;
}
export type RequestType = 'new_equipment' | 'restocking' | 'other';
export type RequestStatus = 'pending' | 'approved' | 'in_progress' | 'delivered' | 'refused';
export interface SupplyRequest {
  id: string;
  type: RequestType;
  designation: string;
  quantity: number;
  justification: string;
  requester: Person;
  status: RequestStatus;
  decisionReason: string | null;
  createdAt: string;
  integratedQuantity: number;
  events: { status: RequestStatus; at: string; author: Person; reason: string | null }[];
  integrations: {
    at: string;
    quantity: number;
    equipment: { id: string; reference: string } | null;
    component: { id: string; name: string } | null;
  }[];
}
export interface EquipmentRef {
  id: string;
  reference: string;
  designation: string;
  state: EquipmentState;
}
export type AnomalyStatus = 'reported' | 'in_progress' | 'resolved';
export interface Anomaly {
  id: string;
  equipment: EquipmentRef;
  description: string;
  reporter: Person;
  status: AnomalyStatus;
  createdAt: string;
  handledBy: Person | null;
  handledAt: string | null;
  resolvedBy: Person | null;
  resolvedAt: string | null;
  resolution: string | null;
}
export type InterventionType = 'diagnosis' | 'repair' | 'preventive' | 'other';
export interface Intervention {
  id: string;
  equipment: EquipmentRef;
  anomalyId: string | null;
  type: InterventionType;
  performedOn: string;
  description: string;
  technician: Person | null;
  provider: string | null;
  author: Person;
}
export interface MaintenancePlan {
  id: string;
  equipment: EquipmentRef;
  title: string;
  plannedOn: string;
  periodDays: number;
  reminderDays: number;
  active: boolean;
  due: 'suspended' | 'overdue' | 'soon' | 'planned';
  lastCompletedOn: string | null;
}
export interface Backup {
  at: string;
  fileName: string;
  sizeBytes: number;
}
export interface Dashboard {
  equipment: number;
  myLoans: number | null;
  myRequests: number | null;
  lead: {
    lowStock: number;
    pendingRequests: number;
    openAnomalies: number;
    dueMaintenance: number;
    alerts: Component[];
    toProcess: SupplyRequest[];
  } | null;
  admin: { activeMembers: number; lastBackup: Backup | null } | null;
}
export interface Notification {
  id: string;
  type:
    | 'low_stock'
    | 'anomaly_reported'
    | 'anomaly_updated'
    | 'request_submitted'
    | 'request_updated'
    | 'maintenance_due';
  subject: string;
  status: string | null;
  targetId: string;
  readAt: string | null;
  createdAt: string;
}
export interface JournalEntry {
  id: string;
  createdAt: string;
  actor: Person;
  action: string;
  object: string | null;
  outcome: 'success' | 'refused';
  detail: Record<string, unknown> | null;
}
