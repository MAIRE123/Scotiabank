import React, { useEffect, useMemo, useState } from 'react';
import { Download, Eye, FileDiff, Search } from 'lucide-react';
import { apiFetch, ApiError, exportCsvFile, formatDateTimeEs } from '../../api/client';
import type { ActivityEvent, PermissionKey, RoleDefinition, RoleId } from '../../types';
import { Modal, SemanticTag } from '../ui/Common';

interface AuditSummary {
  totalActivities: number;
  successfulOps: number;
  rejectedOps: number;
  permissionChanges: number;
  modificationsCount: number;
  suspiciousAttempts: number;
}

export function AuditModule({
  permissions,
  roles,
  onNotify,
}: {
  permissions: PermissionKey[];
  roles: Record<RoleId, RoleDefinition>;
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', title: string, detail?: string) => void;
}) {
  const [summary, setSummary] = useState<AuditSummary | null>(null);
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterMode, setFilterMode] = useState<'ALL' | 'DENEGADO' | 'DIFF' | 'PERMISOS'>('ALL');
  const [search, setSearch] = useState('');
  const [inspectEvent, setInspectEvent] = useState<ActivityEvent | null>(null);

  const canExport = permissions.includes('audit.export');

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const res = await apiFetch<{ summary: AuditSummary; events: ActivityEvent[] }>('/api/audit?logVisit=1');
        setSummary(res.summary);
        setEvents(res.events);
      } catch (err) {
        if (err instanceof ApiError) {
          onNotify('error', 'Acceso restringido a Auditoría', err.message);
        }
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((e) => {
      if (filterMode === 'DENEGADO' && e.result !== 'DENEGADO') return false;
      if (filterMode === 'DIFF' && !e.beforeValue && !e.afterValue) return false;
      if (filterMode === 'PERMISOS' && e.module !== 'Roles y Permisos') return false;
      if (q) {
        const hay = `${e.eventCode} ${e.username} ${e.userFullName} ${e.action} ${e.targetRecord} ${e.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [events, filterMode, search]);

  const handleExportCsv = () => {
    const columns = [
      'ID Evento',
      'Usuario',
      'Nombre Completo',
      'Rol',
      'Acción',
      'Módulo',
      'Registro Afectado',
      'Fecha',
      'Hora',
      'IP Ficticia',
      'Resultado',
      'Valor Anterior',
      'Valor Nuevo',
      'Hash Integridad',
      'Descripción',
    ];
    const rows = filtered.map((e) => [
      e.eventCode,
      e.username,
      e.userFullName,
      roles[e.role]?.name || e.role,
      e.action,
      e.module,
      e.targetRecord,
      e.date,
      e.time,
      e.ipAddress,
      e.result,
      e.beforeValue ? JSON.stringify(e.beforeValue) : '',
      e.afterValue ? JSON.stringify(e.afterValue) : '',
      e.integrityHash,
      e.description,
    ]);
    exportCsvFile(`auditoria_scotiabank_caso4_${new Date().toISOString().slice(0, 10)}.csv`, columns, rows);
    onNotify('success', 'Auditoría exportada en CSV', `${rows.length} registros exportados.`);
  };

  const summaryCards = summary
    ? [
        { label: 'Total de actividades', value: summary.totalActivities, tone: 'text-slate-900' },
        { label: 'Operaciones exitosas', value: summary.successfulOps, tone: 'text-emerald-700' },
        { label: 'Operaciones rechazadas', value: summary.rejectedOps, tone: 'text-[#EC111A]' },
        { label: 'Cambios de permisos', value: summary.permissionChanges, tone: 'text-amber-700' },
        { label: 'Modificaciones trazadas', value: summary.modificationsCount, tone: 'text-slate-900' },
        { label: 'Intentos sospechosos', value: summary.suspiciousAttempts, tone: 'text-[#EC111A]' },
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* Audit Summary KPIs */}
      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          {summaryCards.map((c) => (
            <div key={c.label} className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs font-medium text-slate-500">{c.label}</p>
              <p className={`text-2xl font-bold font-mono tabular-nums mt-2 ${c.tone}`}>{c.value}</p>
            </div>
          ))}
        </div>
      )}

      {/* Filter Bar + Export */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar responsable, código o acción..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            {[
              { id: 'ALL', label: 'Todo' },
              { id: 'DENEGADO', label: 'Rechazadas' },
              { id: 'DIFF', label: 'Con cambios antes/después' },
              { id: 'PERMISOS', label: 'Permisos RBAC' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id as typeof filterMode)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  filterMode === tab.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {canExport && (
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-md flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Exportar CSV</span>
          </button>
        )}
      </div>

      {/* Audit History Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Evento</th>
                <th className="py-3 px-4">Responsable</th>
                <th className="py-3 px-4">Acción y Objeto</th>
                <th className="py-3 px-4">Fecha / Hora</th>
                <th className="py-3 px-4">Resultado</th>
                <th className="py-3 px-4">Trazabilidad</th>
                <th className="py-3 px-4 text-right">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">Cargando expediente de auditoría...</td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">No hay eventos en esta vista.</td>
                </tr>
              ) : (
                filtered.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      <div>{ev.eventCode}</div>
                      <div className="text-[11px] font-normal text-slate-500">{ev.integrityHash}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{ev.userFullName}</div>
                      <div className="text-slate-500 font-mono">
                        {ev.username} · {roles[ev.role]?.name || ev.role}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{ev.action}</div>
                      <div className="text-slate-500">{ev.module} · <span className="font-mono">{ev.targetRecord}</span></div>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {ev.date} {ev.time}
                    </td>
                    <td className="py-3 px-4">
                      <SemanticTag
                        tone={ev.result === 'EXITOSO' ? 'success' : ev.result === 'DENEGADO' ? 'danger' : 'warning'}
                        label={ev.result === 'EXITOSO' ? 'Exitoso' : ev.result === 'DENEGADO' ? 'Denegado' : 'Advertencia'}
                      />
                    </td>
                    <td className="py-3 px-4">
                      {ev.beforeValue || ev.afterValue ? (
                        <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                          <FileDiff className="w-3.5 h-3.5 text-[#EC111A]" />
                          <span>Comparativa disponible</span>
                        </span>
                      ) : (
                        <span className="text-slate-400">Solo evento</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setInspectEvent(ev)}
                        className="px-3 py-1.5 rounded border border-slate-200 text-slate-700 hover:bg-slate-100 font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Inspeccionar</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audit Detail Inspector Modal */}
      <Modal
        open={Boolean(inspectEvent)}
        onClose={() => setInspectEvent(null)}
        title={`Evidencia de auditoría: ${inspectEvent?.eventCode || ''}`}
        subtitle={inspectEvent ? `${inspectEvent.action} · ${formatDateTimeEs(inspectEvent.timestamp)}` : ''}
        maxWidthClass="max-w-2xl"
      >
        {inspectEvent && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <span className="text-slate-500">Empleado responsable</span>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {inspectEvent.userFullName} ({inspectEvent.username})
                </p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <span className="text-slate-500">Rol al momento de la acción</span>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {roles[inspectEvent.role]?.name || inspectEvent.role}
                </p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <span className="text-slate-500">Dirección IP ficticia</span>
                <p className="font-mono text-slate-900 mt-0.5">{inspectEvent.ipAddress}</p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <span className="text-slate-500">Hash encadenado de integridad</span>
                <p className="font-mono text-slate-900 mt-0.5">{inspectEvent.integrityHash}</p>
              </div>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
              <span className="text-slate-500">Descripción del evento</span>
              <p className="text-sm text-slate-900 mt-1">{inspectEvent.description}</p>
            </div>

            {(inspectEvent.beforeValue || inspectEvent.afterValue) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="border border-slate-200 rounded-md overflow-hidden">
                  <div className="px-3 py-2 bg-slate-100 font-semibold text-slate-700 border-b border-slate-200">
                    Valor anterior
                  </div>
                  <pre className="p-3 font-mono text-[11px] text-slate-800 overflow-x-auto bg-white">
                    {inspectEvent.beforeValue ? JSON.stringify(inspectEvent.beforeValue, null, 2) : '— (Sin valor previo)'}
                  </pre>
                </div>
                <div className="border border-slate-200 rounded-md overflow-hidden">
                  <div className="px-3 py-2 bg-emerald-50 font-semibold text-emerald-900 border-b border-emerald-200">
                    Valor nuevo
                  </div>
                  <pre className="p-3 font-mono text-[11px] text-slate-800 overflow-x-auto bg-white">
                    {inspectEvent.afterValue ? JSON.stringify(inspectEvent.afterValue, null, 2) : '— (Eliminado / Sin valor posterior)'}
                  </pre>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
