import React, { useEffect, useMemo, useState } from 'react';
import { ClipboardCheck, Eye } from 'lucide-react';
import { apiFetch, ApiError, formatDateTimeEs } from '../../api/client';
import type {
  AccessReviewItem,
  PermissionKey,
  PermissionMeta,
  ReviewCycle,
  ReviewStatus,
  RoleDefinition,
  RoleId,
} from '../../types';
import { Modal, SemanticTag } from '../ui/Common';

const CYCLES: { id: 'ALL' | ReviewCycle; label: string; desc: string }[] = [
  { id: 'ALL', label: 'Todas', desc: 'Vista consolidada' },
  { id: 'DIARIA', label: 'Diarias', desc: 'Alertas y actividades sospechosas' },
  { id: 'MENSUAL', label: 'Mensuales', desc: 'Cuentas privilegiadas' },
  { id: 'TRIMESTRAL', label: 'Trimestrales', desc: 'Todos los empleados y permisos' },
  { id: 'EXTRAORDINARIA', label: 'Extraordinarias', desc: 'Cambios de puesto y salidas' },
];

export function AccessReviewModule({
  permissions,
  roles,
  permissionCatalog,
  onNotify,
  onDataChanged,
}: {
  permissions: PermissionKey[];
  roles: Record<RoleId, RoleDefinition>;
  permissionCatalog: PermissionMeta[];
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', title: string, detail?: string) => void;
  onDataChanged: () => void;
}) {
  const [reviews, setReviews] = useState<AccessReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [cycleFilter, setCycleFilter] = useState<'ALL' | ReviewCycle>('ALL');
  const [inspectPerms, setInspectPerms] = useState<AccessReviewItem | null>(null);
  const [reviewTarget, setReviewTarget] = useState<AccessReviewItem | null>(null);

  const [nextStatus, setNextStatus] = useState<ReviewStatus>('APROBADO');
  const [nextCycle, setNextCycle] = useState<ReviewCycle>('MENSUAL');
  const [observations, setObservations] = useState('');
  const [saving, setSaving] = useState(false);

  const canExecute = permissions.includes('reviews.execute');

  const loadReviews = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ reviews: AccessReviewItem[] }>('/api/reviews');
      setReviews(res.reviews);
    } catch (err) {
      if (err instanceof ApiError) {
        onNotify('error', 'No se pudo cargar revisiones', err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReviews();
  }, []);

  const filtered = useMemo(() => {
    if (cycleFilter === 'ALL') return reviews;
    return reviews.filter((r) => r.cycle === cycleFilter);
  }, [reviews, cycleFilter]);

  const openReviewModal = (item: AccessReviewItem) => {
    setReviewTarget(item);
    setNextStatus('APROBADO');
    setNextCycle(item.cycle);
    setObservations('');
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setSaving(true);
    try {
      await apiFetch(`/api/reviews/${reviewTarget.id}/execute`, {
        method: 'POST',
        body: JSON.stringify({
          status: nextStatus,
          cycle: nextCycle,
          observations,
        }),
      });
      onNotify(
        nextStatus === 'ACCESO_REVOCADO' ? 'warning' : 'success',
        `Revisión guardada: ${reviewTarget.username}`,
        `Resultado: ${nextStatus}. Registrado con revisor, fecha y observaciones.`
      );
      setReviewTarget(null);
      await loadReviews();
      onDataChanged();
    } catch (err) {
      if (err instanceof ApiError) {
        onNotify('error', 'No se pudo registrar la revisión', err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Cycle Selector Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {CYCLES.map((c) => {
          const active = cycleFilter === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => setCycleFilter(c.id)}
              className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                active ? 'bg-white border-[#EC111A] ring-1 ring-[#EC111A]' : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <p className="text-xs font-bold text-slate-900">{c.label}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">{c.desc}</p>
            </button>
          );
        })}
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                <th className="py-3 px-4">Empleado</th>
                <th className="py-3 px-4">Rol actual</th>
                <th className="py-3 px-4">Ciclo</th>
                <th className="py-3 px-4">Permisos asignados</th>
                <th className="py-3 px-4">Última revisión</th>
                <th className="py-3 px-4">Responsable revisión</th>
                <th className="py-3 px-4">Estado</th>
                <th className="py-3 px-4 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">Cargando revisiones de acceso...</td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">Sin revisiones en este ciclo.</td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const tone =
                    item.status === 'APROBADO'
                      ? 'success'
                      : item.status === 'PENDIENTE'
                      ? 'warning'
                      : item.status === 'REQUIERE_MODIFICACION'
                      ? 'info'
                      : 'danger';
                  const statusLabel =
                    item.status === 'APROBADO'
                      ? 'Aprobado'
                      : item.status === 'PENDIENTE'
                      ? 'Pendiente'
                      : item.status === 'REQUIERE_MODIFICACION'
                      ? 'Requiere modificación'
                      : 'Acceso revocado';

                  return (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{item.userFullName}</div>
                        <div className="font-mono text-slate-500">{item.username} · {item.department}</div>
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">{roles[item.role]?.name || item.role}</td>
                      <td className="py-3 px-4 text-slate-700">{item.cycle}</td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => setInspectPerms(item)}
                          className="font-mono text-[#EC111A] hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{item.permissionsCount} permisos</span>
                        </button>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatDateTimeEs(item.lastReviewAt)}
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {item.reviewerName ? `${item.reviewerName} (${item.reviewerUsername})` : 'Sin revisar'}
                      </td>
                      <td className="py-3 px-4">
                        <SemanticTag tone={tone} label={statusLabel} />
                      </td>
                      <td className="py-3 px-4 text-right">
                        {canExecute && (
                          <button
                            type="button"
                            onClick={() => openReviewModal(item)}
                            className="px-3 py-1.5 bg-[#EC111A] hover:bg-[#C80D15] text-white font-semibold rounded-md inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                          >
                            <ClipboardCheck className="w-3.5 h-3.5" />
                            <span>Revisar acceso</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Inspect Permissions Snapshot Modal */}
      <Modal
        open={Boolean(inspectPerms)}
        onClose={() => setInspectPerms(null)}
        title={`Permisos asignados: ${inspectPerms?.userFullName || ''}`}
        subtitle={inspectPerms ? `Observaciones: ${inspectPerms.observations}` : ''}
      >
        {inspectPerms && (
          <div className="max-h-72 overflow-y-auto border border-slate-200 rounded-md divide-y divide-slate-200 text-xs">
            {inspectPerms.permissionsSnapshot.map((key) => {
              const meta = permissionCatalog.find((p) => p.key === key);
              return (
                <div key={key} className="px-3 py-2">
                  <div className="font-semibold text-slate-900">{meta?.label || key}</div>
                  <div className="text-slate-500">{meta?.description}</div>
                </div>
              );
            })}
          </div>
        )}
      </Modal>

      {/* Execute Access Review Modal */}
      <Modal
        open={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title={`Revisar acceso de ${reviewTarget?.userFullName || ''}`}
        subtitle="Se registrará automáticamente el revisor, fecha, hora y observaciones."
      >
        <form onSubmit={handleSubmitReview} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tipo de revisión</label>
              <select
                value={nextCycle}
                onChange={(e) => setNextCycle(e.target.value as ReviewCycle)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="DIARIA">Diaria (Alertas y sospechosos)</option>
                <option value="MENSUAL">Mensual (Cuentas privilegiadas)</option>
                <option value="TRIMESTRAL">Trimestral (Todos los empleados)</option>
                <option value="EXTRAORDINARIA">Extraordinaria (Cambio de puesto / salida)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Resultado de revisión</label>
              <select
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value as ReviewStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="APROBADO">Aprobado</option>
                <option value="REQUIERE_MODIFICACION">Requiere modificación</option>
                <option value="ACCESO_REVOCADO">Acceso revocado (bloquea cuenta)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Observaciones de revisión</label>
            <textarea
              rows={3}
              required
              value={observations}
              onChange={(e) => setObservations(e.target.value)}
              placeholder="Ej. Privilegios verificados conforme a funciones actuales en sucursal."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setReviewTarget(null)}
              className="px-4 py-2 text-sm border border-slate-300 rounded-md cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#EC111A] hover:bg-[#C80D15] rounded-md cursor-pointer"
            >
              {saving ? 'Registrando...' : 'Guardar revisión'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
