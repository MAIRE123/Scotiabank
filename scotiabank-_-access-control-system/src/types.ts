export type RoleId =
  | 'GERENTE'
  | 'SUPERVISOR'
  | 'CAJERO'
  | 'AUDITOR'
  | 'ADMIN_TECNICO';

export type UserStatus = 'ACTIVO' | 'BLOQUEADO' | 'INACTIVO';

export type PermissionKey =
  | 'dashboard.view'
  | 'records.read'
  | 'records.create'
  | 'records.update'
  | 'records.request_delete'
  | 'records.approve_delete'
  | 'users.read'
  | 'users.manage'
  | 'roles.read'
  | 'roles.manage'
  | 'activity.read'
  | 'audit.read'
  | 'audit.export'
  | 'security.read'
  | 'security.manage_sessions'
  | 'reviews.read'
  | 'reviews.execute'
  | 'reports.generate'
  | 'config.manage';

export interface PermissionMeta {
  key: PermissionKey;
  label: string;
  category: string;
  description: string;
  sensitive?: boolean;
}

export interface RoleDefinition {
  id: RoleId;
  name: string;
  description: string;
  level: number;
  permissions: PermissionKey[];
  updatedAt: string;
  updatedBy: string;
}

export interface UserPublic {
  id: string;
  fullName: string;
  username: string;
  email: string;
  department: string;
  position: string;
  role: RoleId;
  status: UserStatus;
  avatarUrl: string;
  lastAccess: string | null;
  failedAttempts: number;
  createdAt: string;
  mfaEnabled: boolean;
}

export type RecordStatus = 'ACTIVO' | 'EN_REVISION' | 'ELIMINACION_SOLICITADA' | 'ARCHIVADO';

export interface BankRecord {
  id: string;
  code: string;
  description: string;
  category: 'Cuenta Corriente' | 'Préstamo Hipotecario' | 'Transferencia Corporativa' | 'Línea de Crédito' | 'Custodia Valores';
  branch: string;
  amountDop: number;
  responsibleUsername: string;
  responsibleName: string;
  createdAt: string;
  updatedAt: string;
  status: RecordStatus;
}

export interface ApprovalRequest {
  id: string;
  recordId: string;
  recordCode: string;
  recordDescription: string;
  actionType: 'ELIMINACION_REGISTRO';
  reason: string;
  requestedById: string;
  requestedByUsername: string;
  requestedByName: string;
  requestedAt: string;
  status: 'PENDIENTE' | 'APROBADA' | 'RECHAZADA';
  reviewedById?: string;
  reviewedByUsername?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  reviewNotes?: string;
}

export type ActivityResult = 'EXITOSO' | 'DENEGADO' | 'ADVERTENCIA';

export interface ActivityEvent {
  id: string;
  eventCode: string;
  userId: string;
  username: string;
  userFullName: string;
  role: RoleId;
  action: string;
  module: string;
  targetRecord: string;
  date: string;
  time: string;
  timestamp: string;
  ipAddress: string;
  result: ActivityResult;
  description: string;
  beforeValue?: Record<string, unknown> | null;
  afterValue?: Record<string, unknown> | null;
  integrityHash: string;
}

export type AlertSeverity = 'INFORMATIVO' | 'ADVERTENCIA' | 'ALTO' | 'CRITICO';

export interface SecurityAlert {
  id: string;
  code: string;
  title: string;
  description: string;
  severity: AlertSeverity;
  category: 'ACCESO_DENEGADO' | 'AUTENTICACION' | 'CAMBIO_PERMISOS' | 'CUENTA_BLOQUEADA' | 'SESION_REVOCADA' | 'COMPORTAMIENTO_INUSUAL';
  username: string;
  userFullName: string;
  ipAddress: string;
  timestamp: string;
  status: 'PENDIENTE' | 'REVISADA' | 'RESUELTA';
  resolvedBy?: string;
  resolvedAt?: string;
}

export interface ActiveSession {
  id: string;
  userId: string;
  username: string;
  userFullName: string;
  role: RoleId;
  ipAddress: string;
  deviceLabel: string;
  createdAt: string;
  lastActivity: string;
  mfaVerified: boolean;
  isCurrent?: boolean;
}

export type ReviewCycle = 'DIARIA' | 'MENSUAL' | 'TRIMESTRAL' | 'EXTRAORDINARIA';
export type ReviewStatus = 'PENDIENTE' | 'APROBADO' | 'REQUIERE_MODIFICACION' | 'ACCESO_REVOCADO';

export interface AccessReviewItem {
  id: string;
  userId: string;
  username: string;
  userFullName: string;
  department: string;
  role: RoleId;
  permissionsCount: number;
  permissionsSnapshot: PermissionKey[];
  cycle: ReviewCycle;
  lastReviewAt: string | null;
  reviewerUsername: string | null;
  reviewerName: string | null;
  status: ReviewStatus;
  observations: string;
}

export interface SystemConfig {
  mfaRequired: boolean;
  maxFailedAttempts: number;
  sessionTimeoutMinutes: number;
  enforceSeparationOfDuties: boolean;
  immutableAuditTrail: boolean;
  branchName: string;
  branchCode: string;
}

export interface DashboardMetrics {
  totalEmployees: number;
  activeUsers: number;
  blockedUsers: number;
  operationsToday: number;
  deniedAttempts: number;
  pendingAlerts: number;
  activitiesByDay: { day: string; exitosas: number; denegadas: number }[];
  allowedVsDenied: { name: string; value: number; color: string }[];
  topActiveUsers: { username: string; fullName: string; count: number }[];
  usersByRole: { role: string; count: number; color: string }[];
}

export type NavSectionId =
  | 'dashboard'
  | 'users'
  | 'roles'
  | 'records'
  | 'activity'
  | 'audit'
  | 'security'
  | 'reviews'
  | 'reports'
  | 'config';
