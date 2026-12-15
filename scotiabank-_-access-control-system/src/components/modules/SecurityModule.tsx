import React, { useEffect, useState } from 'react';
import { CheckCircle2, LockOpen, LogOut, ShieldAlert, UserX } from 'lucide-react';
import { apiFetch, ApiError, formatDateTimeEs } from '../../api/client';
import type {
  ActiveSession,
  ActivityEvent,
  AlertSeverity,
  PermissionKey,
  RoleDefinition,
  RoleId,
  SecurityAlert,
  UserPublic,
} from '../../types';
import { SemanticTag } from '../ui/Common';

export function SecurityModule({
  permissions,
  roles,
  onNotify,
  onDataChanged,
}: {
  permissions: PermissionKey[];
  roles: Record<RoleId, RoleDefinition>;
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', title: string, detail?: string) => void;
  onDataChanged: () => void;
}) {
  const [alerts, setAlerts] = useState<SecurityAlert[]>([]);
  const [sessions, setSessions] = useState<ActiveSession[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<UserPublic[]>([]);
  const [failedEvents, setFailedEvents] = useState<ActivityEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [severityFilter, setSeverityFilter] = useState<'ALL' | AlertSeverity>('ALL');

  const canManageSessions = permissions.includes('security.manage_sessions');

  const loadSecurity = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        alerts: SecurityAlert[];
        sessions: ActiveSession[];
        blockedUsers: UserPublic[];
        failedEvents: ActivityEvent[];
      }>('/api/security');
      setAlerts(res.alerts);
      setSessions(res.sessions);
      setBlockedUsers(res.blockedUsers);
      setFailedEvents(res.failedEvents);
    } catch (err) {
      if (err instanceof ApiError) {
        onNotify('error', 'No se pudo cargar Seguridad', err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSecurity();
  }, []);

  const handleAlertStatus = async (alertId: string, status: 'REVISADA' | 'RESUELTA') => {
    try {
      await apiFetch(`/api/security/alerts/${alertId}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      onNotify('success', 'Alerta actualizada', `Marcada como ${status}.`);
      await loadSecurity();
      onDataChanged();
    } catch (err) {
      if (err instanceof ApiError) {
        onNotify('error', 'No se pudo actualizar', err.message);
      }
    }
  };

  const handleRevokeSession = async (session: ActiveSession) => {
    try {
      await apiFetch(`/api/security/sessions/${session.id}`, { method: 'DELETE' });
      onNotify(
        'warning',
        `Sesión cerrada remotamente: ${session.username}`,
        'El token de acceso quedó invalidado en el servidor.'
      );
      await loadSecurity();
      onDataChanged();
    } catch (err) {
      if (err instanceof ApiError) {
        onNotify('error', 'Error al revocar sesión', err.message);
      }
    }
  };

  const handleUnlockUser = async (user: UserPublic) => {
    try {
      await apiFetch(`/api/users/${user.id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: 'ACTIVO' }),
      });
      onNotify('success', `Cuenta desbloqueada: ${user.username}`, 'Contador de fallos reiniciado a 0.');
      await loadSecurity();
      onDataChanged();
    } catch (err) {
      if (err instanceof ApiError) {
        onNotify('error', 'No se pudo desbloquear', err.message);
      }
    }
  };

  const visibleAlerts = alerts.filter((a) => severityFilter === 'ALL' || a.severity === severityFilter);

  return (
    <div className="space-y-6">
      {/* Top 2 columns: Sesiones Activas + Cuentas Bloqueadas */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Sesiones Activas */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Sesiones activas en servidor</h3>
              <p className="text-xs text-slate-500 mt-0.5">Control de sesiones individuales con cierre remoto inmediato</p>
            </div>
            <span className="font-mono text-xs font-semibold text-slate-700">{sessions.length} activa(s)</span>
          </div>
          <div className="divide-y divide-slate-200">
            {loading ? (
              <div className="p-6 text-center text-xs text-slate-500">Cargando sesiones...</div>
            ) : sessions.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">No hay sesiones activas.</div>
            ) : (
              sessions.map((ses) => (
                <div key={ses.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="text-xs space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900">{ses.userFullName}</span>
                      <span className="font-mono text-slate-500">({ses.username})</span>
                      {ses.isCurrent && (
                        <span className="text-[11px] font-semibold text-emerald-700">Sesión actual</span>
                      )}
                    </div>
                    <p className="text-slate-600">
                      Rol: {roles[ses.role]?.name || ses.role} · IP: <span className="font-mono">{ses.ipAddress}</span>
                    </p>
                    <p className="text-slate-500">
                      {ses.deviceLabel} · MFA verificado · Última actividad: {formatDateTimeEs(ses.lastActivity)}
                    </p>
                  </div>
                  {canManageSessions && (
                    <button
                      type="button"
                      onClick={() => handleRevokeSession(ses)}
                      className="px-3 py-1.5 text-xs font-semibold text-[#B91C1C] bg-red-50 hover:bg-red-100 border border-red-200 rounded-md inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Cerrar sesión</span>
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Cuentas Bloqueadas y Fallos */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Cuentas bloqueadas y protección por fuerza bruta</h3>
              <p className="text-xs text-slate-500 mt-0.5">Bloqueo automático tras 5 intentos fallidos consecutivos</p>
            </div>
            <UserX className="w-4 h-4 text-[#EC111A]" />
          </div>
          <div className="divide-y divide-slate-200">
            {blockedUsers.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No existen cuentas bloqueadas o con intentos fallidos acumulados.
              </div>
            ) : (
              blockedUsers.map((u) => (
                <div key={u.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="text-xs space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900">{u.fullName}</span>
                      <span className="font-mono text-slate-500">{u.username}</span>
                      <SemanticTag
                        tone={u.status === 'BLOQUEADO' ? 'danger' : 'warning'}
                        label={u.status === 'BLOQUEADO' ? 'Bloqueado' : `${u.failedAttempts}/5 fallos`}
                        icon="lock"
                      />
                    </div>
                    <p className="text-slate-500">
                      {u.department} · Último intento: {formatDateTimeEs(u.lastAccess)}
                    </p>
                  </div>
                  {canManageSessions && u.status === 'BLOQUEADO' && (
                    <button
                      type="button"
                      onClick={() => handleUnlockUser(u)}
                      className="px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <LockOpen className="w-3.5 h-3.5" />
                      <span>Desbloquear</span>
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Alertas de Seguridad */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-[#EC111A]" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Centro de alertas de seguridad</h3>
              <p className="text-xs text-slate-500">Monitoreo en tiempo real de accesos denegados, bloqueos y cambios RBAC</p>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {[
              { id: 'ALL', label: 'Todas' },
              { id: 'CRITICO', label: 'Crítico' },
              { id: 'ALTO', label: 'Alto' },
              { id: 'ADVERTENCIA', label: 'Advertencia' },
              { id: 'INFORMATIVO', label: 'Informativo' },
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSeverityFilter(s.id as typeof severityFilter)}
                className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                  severityFilter === s.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div className="divide-y divide-slate-200">
          {visibleAlerts.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">Sin alertas en esta categoría.</div>
          ) : (
            visibleAlerts.map((alert) => {
              const tone =
                alert.severity === 'CRITICO' || alert.severity === 'ALTO'
                  ? 'danger'
                  : alert.severity === 'ADVERTENCIA'
                  ? 'warning'
                  : 'info';
              return (
                <div key={alert.id} className="p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                  <div className="space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold text-slate-700">{alert.code}</span>
                      <SemanticTag tone={tone} label={alert.severity} icon="shield" />
                      <span className="font-mono text-slate-500">{formatDateTimeEs(alert.timestamp)}</span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900">{alert.title}</p>
                    <p className="text-slate-600">{alert.description}</p>
                    <p className="text-slate-500">
                      Usuario: <strong className="font-mono">{alert.username}</strong> · IP: <span className="font-mono">{alert.ipAddress}</span> · Estado: <strong>{alert.status}</strong>
                    </p>
                  </div>

                  {alert.status !== 'RESUELTA' && (
                    <div className="flex items-center gap-2 shrink-0">
                      {alert.status === 'PENDIENTE' && (
                        <button
                          type="button"
                          onClick={() => handleAlertStatus(alert.id, 'REVISADA')}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                        >
                          Marcar revisada
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleAlertStatus(alert.id, 'RESUELTA')}
                        className="px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Resolver</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Intentos Denegados Recientes */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Historial de intentos fallidos y operaciones denegadas</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <th className="py-2.5 px-4">Evento</th>
                <th className="py-2.5 px-4">Usuario</th>
                <th className="py-2.5 px-4">Acción intentada</th>
                <th className="py-2.5 px-4">Fecha / Hora</th>
                <th className="py-2.5 px-4">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {failedEvents.slice(0, 8).map((ev) => (
                <tr key={ev.id}>
                  <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">{ev.eventCode}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-800">{ev.username}</td>
                  <td className="py-2.5 px-4 text-[#B91C1C] font-medium">{ev.action}</td>
                  <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">{ev.date} {ev.time}</td>
                  <td className="py-2.5 px-4 text-slate-600">{ev.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
