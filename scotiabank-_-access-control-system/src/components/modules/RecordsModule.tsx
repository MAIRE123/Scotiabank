import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Eye,
  FilePlus2,
  Search,
  ShieldAlert,
  Trash2,
  XCircle,
} from 'lucide-react';
import { apiFetch, ApiError, formatCurrencyDop, formatDateTimeEs } from '../../api/client';
import type { ApprovalRequest, BankRecord, PermissionKey, RoleDefinition, RoleId, UserPublic } from '../../types';
import { Modal, SemanticTag } from '../ui/Common';

const CATEGORIES: BankRecord['category'][] = [
  'Cuenta Corriente',
  'Préstamo Hipotecario',
  'Transferencia Corporativa',
  'Línea de Crédito',
  'Custodia Valores',
];

export function RecordsModule({
  currentUser,
  permissions,
  roles,
  onNotify,
  onDataChanged,
}: {
  currentUser: UserPublic;
  permissions: PermissionKey[];
  roles: Record<RoleId, RoleDefinition>;
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', title: string, detail?: string) => void;
  onDataChanged: () => void;
}) {
  const [records, setRecords] = useState<BankRecord[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Prominent inline denial card when an unauthorized delete/action is attempted
  const [denialBanner, setDenialBanner] = useState<{
    message: string;
    user: string;
    role: string;
    target: string;
  } | null>(null);

  // Modals
  const [consultRecord, setConsultRecord] = useState<BankRecord | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editRecord, setEditRecord] = useState<BankRecord | null>(null);
  const [requestDeleteTarget, setRequestDeleteTarget] = useState<BankRecord | null>(null);

  // Form states
  const [desc, setDesc] = useState('');
  const [category, setCategory] = useState<BankRecord['category']>('Cuenta Corriente');
  const [amountDop, setAmountDop] = useState('500000');
  const [status, setStatus] = useState<BankRecord['status']>('ACTIVO');
  const [deleteReason, setDeleteReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const canCreate = permissions.includes('records.create');
  const canUpdate = permissions.includes('records.update');
  const canRequestDelete = permissions.includes('records.request_delete');
  const canApproveDelete = permissions.includes('records.approve_delete');

  const loadRecords = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ records: BankRecord[]; approvals: ApprovalRequest[] }>('/api/records');
      setRecords(res.records);
      setApprovals(res.approvals);
    } catch (err) {
      if (err instanceof ApiError) {
        onNotify('error', 'Error al cargar registros', err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRecords();
  }, []);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return records;
    return records.filter((r) =>
      `${r.code} ${r.description} ${r.category} ${r.responsibleName} ${r.responsibleUsername}`
        .toLowerCase()
        .includes(q)
    );
  }, [records, search]);

  const handleConsult = async (record: BankRecord) => {
    try {
      const res = await apiFetch<{ record: BankRecord }>(`/api/records/${record.id}/consult`, {
        method: 'POST',
      });
      setConsultRecord(res.record);
      onNotify('info', `Consulta registrada: ${record.code}`, `Operación autorizada para ${currentUser.username}.`);
      onDataChanged();
    } catch (err) {
      if (err instanceof ApiError) {
        onNotify('error', 'Consulta denegada', err.message);
      }
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await apiFetch<{ record: BankRecord }>('/api/records', {
        method: 'POST',
        body: JSON.stringify({
          description: desc,
          category,
          amountDop: Number(amountDop),
        }),
      });
      setCreateOpen(false);
      setDesc('');
      onNotify('success', `Registro creado: ${res.record.code}`, 'Operación registrada en bitácora.');
      await loadRecords();
      onDataChanged();
    } catch (err) {
      if (err instanceof ApiError) {
        onNotify('error', 'No se pudo crear el registro', err.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (r: BankRecord) => {
    setEditRecord(r);
    setDesc(r.description);
    setCategory(r.category);
    setAmountDop(String(r.amountDop));
    setStatus(r.status);
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editRecord) return;
    setSubmitting(true);
    try {
      const res = await apiFetch<{ record: BankRecord }>(`/api/records/${editRecord.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          description: desc,
          category,
          amountDop: Number(amountDop),
          status,
        }),
      });
      setEditRecord(null);
      onNotify(
        'success',
        `Registro modificado: ${res.record.code}`,
        `Valores anteriores y posteriores guardados para ${currentUser.fullName}.`
      );
      await loadRecords();
      onDataChanged();
    } catch (err) {
      if (err instanceof ApiError) {
        onNotify('error', 'Modificación denegada', err.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Deliberately sends DELETE /api/records/:id to demonstrate server-side RBAC denial & security alerting
  const handleAttemptDelete = async (record: BankRecord) => {
    try {
      await apiFetch(`/api/records/${record.id}`, { method: 'DELETE' });
    } catch (err) {
      if (err instanceof ApiError) {
        setDenialBanner({
          message: err.message,
          user: `${currentUser.fullName} (${currentUser.username})`,
          role: roles[currentUser.role]?.name || currentUser.role,
          target: record.code,
        });
        onNotify(
          'error',
          `Acceso denegado en ${record.code}`,
          `Responsable: ${currentUser.fullName} (${roles[currentUser.role]?.name}). Evento guardado y alerta generada.`
        );
        onDataChanged();
      }
    }
  };

  const handleRequestDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestDeleteTarget) return;
    setSubmitting(true);
    try {
      await apiFetch(`/api/records/${requestDeleteTarget.id}/request-delete`, {
        method: 'POST',
        body: JSON.stringify({ reason: deleteReason }),
      });
      setRequestDeleteTarget(null);
      setDeleteReason('');
      onNotify(
        'warning',
        `Solicitud de eliminación enviada: ${requestDeleteTarget.code}`,
        'Pendiente de aprobación por un Gerente distinto.'
      );
      await loadRecords();
      onDataChanged();
    } catch (err) {
      if (err instanceof ApiError) {
        onNotify('error', 'Solicitud denegada', err.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprovalDecision = async (approvalId: string, decision: 'APROBADA' | 'RECHAZADA') => {
    try {
      await apiFetch(`/api/approvals/${approvalId}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      onNotify(
        decision === 'APROBADA' ? 'success' : 'info',
        `Solicitud ${decision.toLowerCase()}`,
        'Decisión de control dual registrada en auditoría.'
      );
      await loadRecords();
      onDataChanged();
    } catch (err) {
      if (err instanceof ApiError) {
        onNotify('error', 'Aprobación bloqueada', err.message);
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Inline Access Denied Demonstration Alert */}
      {denialBanner && (
        <div
          role="alert"
          className="bg-red-50 border border-[#EC111A] rounded-lg p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-[#EC111A] mt-0.5 shrink-0" />
            <div className="text-xs space-y-1">
              <p className="text-sm font-bold text-[#991B1B]">
                Operación de eliminación denegada por el servidor RBAC
              </p>
              <p className="text-[#7F1D1D]">{denialBanner.message}</p>
              <p className="text-[#7F1D1D]">
                Usuario responsable: <strong>{denialBanner.user}</strong> · Rol: <strong>{denialBanner.role}</strong> · Registro: <strong className="font-mono">{denialBanner.target}</strong> · Alerta de seguridad y bitácora actualizadas.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDenialBanner(null)}
            className="px-3 py-1.5 text-xs font-semibold text-[#991B1B] bg-white border border-red-200 rounded-md hover:bg-red-100 cursor-pointer shrink-0"
          >
            Entendido
          </button>
        </div>
      )}

      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por código, descripción o responsable..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#EC111A]/20 focus:border-[#EC111A]"
          />
        </div>
        {canCreate && (
          <button
            type="button"
            onClick={() => {
              setDesc('');
              setCategory('Cuenta Corriente');
              setAmountDop('500000');
              setCreateOpen(true);
            }}
            className="px-4 py-2 bg-[#EC111A] hover:bg-[#C80D15] text-white text-sm font-semibold rounded-md flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>Crear registro</span>
          </button>
        )}
      </div>

      {/* Records Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Código</th>
                <th className="py-3 px-4">Descripción</th>
                <th className="py-3 px-4">Categoría</th>
                <th className="py-3 px-4 text-right">Monto</th>
                <th className="py-3 px-4">Responsable</th>
                <th className="py-3 px-4">Última mod.</th>
                <th className="py-3 px-4">Estado</th>
                <th className="py-3 px-4 text-right">Operaciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    Cargando registros operativos...
                  </td>
                </tr>
              ) : filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    No se encontraron registros.
                  </td>
                </tr>
              ) : (
                filteredRecords.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">{r.code}</td>
                    <td className="py-3 px-4 text-slate-800 max-w-xs">{r.description}</td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{r.category}</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-right font-medium text-slate-900 whitespace-nowrap">
                      {formatCurrencyDop(r.amountDop)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{r.responsibleName}</div>
                      <div className="font-mono text-slate-500">{r.responsibleUsername}</div>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {formatDateTimeEs(r.updatedAt)}
                    </td>
                    <td className="py-3 px-4">
                      <SemanticTag
                        tone={
                          r.status === 'ACTIVO'
                            ? 'success'
                            : r.status === 'EN_REVISION'
                            ? 'warning'
                            : r.status === 'ELIMINACION_SOLICITADA'
                            ? 'danger'
                            : 'neutral'
                        }
                        label={
                          r.status === 'ACTIVO'
                            ? 'Activo'
                            : r.status === 'EN_REVISION'
                            ? 'En revisión'
                            : r.status === 'ELIMINACION_SOLICITADA'
                            ? 'Baja solicitada'
                            : 'Archivado'
                        }
                      />
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleConsult(r)}
                          title="Consultar registro"
                          className="px-2.5 py-1.5 rounded border border-slate-200 text-slate-700 hover:bg-slate-100 font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Consultar</span>
                        </button>
                        {canUpdate && (
                          <button
                            type="button"
                            onClick={() => openEditModal(r)}
                            title="Modificar registro"
                            className="px-2.5 py-1.5 rounded border border-slate-200 text-slate-700 hover:bg-slate-100 font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Modificar</span>
                          </button>
                        )}
                        {canRequestDelete ? (
                          <button
                            type="button"
                            onClick={() => {
                              setRequestDeleteTarget(r);
                              setDeleteReason('');
                            }}
                            disabled={r.status === 'ELIMINACION_SOLICITADA' || r.status === 'ARCHIVADO'}
                            title="Solicitar eliminación con control dual"
                            className="px-2.5 py-1.5 rounded border border-amber-200 text-amber-800 bg-amber-50 hover:bg-amber-100 disabled:opacity-40 font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Solicitar baja</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleAttemptDelete(r)}
                            title="Intentar eliminar (controlado por RBAC en servidor)"
                            className="px-2.5 py-1.5 rounded border border-red-200 text-[#B91C1C] bg-red-50 hover:bg-red-100 font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Eliminar</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Dual-Control Approval Queue */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            Flujo de solicitudes sensibles y control dual (Separación de funciones)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Ningún empleado puede aprobar su propia solicitud. Solo Gerencia puede aprobar o rechazar bajas de otro usuario.
          </p>
        </div>
        <div className="divide-y divide-slate-200">
          {approvals.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">No hay solicitudes registradas.</div>
          ) : (
            approvals.map((apr) => {
              const isSelfRequest = apr.requestedById === currentUser.id;
              return (
                <div key={apr.id} className="p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                  <div className="space-y-1 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-slate-900">{apr.recordCode}</span>
                      <span aria-hidden="true">·</span>
                      <SemanticTag
                        tone={apr.status === 'PENDIENTE' ? 'warning' : apr.status === 'APROBADA' ? 'success' : 'danger'}
                        label={apr.status}
                      />
                    </div>
                    <p className="text-sm font-medium text-slate-900">{apr.recordDescription}</p>
                    <p className="text-slate-600">
                      Solicitado por: <strong>{apr.requestedByName}</strong> ({apr.requestedByUsername}) · Motivo: {apr.reason}
                    </p>
                    {apr.reviewedByName && (
                      <p className="text-slate-500">
                        Resuelto por: <strong>{apr.reviewedByName}</strong> ({apr.reviewedByUsername}) el {formatDateTimeEs(apr.reviewedAt)}
                      </p>
                    )}
                  </div>

                  {apr.status === 'PENDIENTE' && canApproveDelete && (
                    <div className="flex items-center gap-2 shrink-0">
                      {isSelfRequest ? (
                        <span className="text-xs text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-md">
                          Auto-aprobación bloqueada (debe aprobar otro Gerente)
                        </span>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => handleApprovalDecision(apr.id, 'RECHAZADA')}
                            className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Rechazar</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApprovalDecision(apr.id, 'APROBADA')}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md inline-flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Aprobar baja</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Consult Modal */}
      <Modal
        open={Boolean(consultRecord)}
        onClose={() => setConsultRecord(null)}
        title={`Detalle de registro ${consultRecord?.code || ''}`}
        subtitle="Consulta registrada automáticamente en Activity Log"
      >
        {consultRecord && (
          <div className="space-y-3 text-xs">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
              <span className="text-slate-500">Descripción</span>
              <p className="text-sm font-semibold text-slate-900 mt-1">{consultRecord.description}</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <span className="text-slate-500">Categoría</span>
                <p className="font-semibold text-slate-900 mt-0.5">{consultRecord.category}</p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <span className="text-slate-500">Monto Ficticio</span>
                <p className="font-mono font-semibold text-slate-900 mt-0.5">{formatCurrencyDop(consultRecord.amountDop)}</p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <span className="text-slate-500">Responsable</span>
                <p className="font-semibold text-slate-900 mt-0.5">{consultRecord.responsibleName} ({consultRecord.responsibleUsername})</p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <span className="text-slate-500">Fecha de creación</span>
                <p className="font-mono text-slate-900 mt-0.5">{formatDateTimeEs(consultRecord.createdAt)}</p>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Create Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Nuevo registro operativo">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Descripción</label>
            <input
              type="text"
              required
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder="Ej. Depósito corporativo cuenta ficticia #441"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Categoría</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as BankRecord['category'])}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Monto (DOP)</label>
              <input
                type="number"
                min={1}
                required
                value={amountDop}
                onChange={(e) => setAmountDop(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-md cursor-pointer">
              Cancelar
            </button>
            <button type="submit" disabled={submitting} className="px-4 py-2 text-sm font-semibold text-white bg-[#EC111A] rounded-md cursor-pointer">
              {submitting ? 'Creando...' : 'Guardar registro'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Modal */}
      <Modal
        open={Boolean(editRecord)}
        onClose={() => setEditRecord(null)}
        title={`Modificar registro ${editRecord?.code || ''}`}
        subtitle="Se conservará el estado anterior y nuevo para auditoría."
      >
        <form onSubmit={handleUpdate} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Descripción</label>
            <input
              type="text"
              required
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Categoría</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as BankRecord['category'])}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Monto (DOP)</label>
              <input
                type="number"
                min={1}
                required
                value={amountDop}
                onChange={(e) => setAmountDop(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Estado</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as BankRecord['status'])}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="ACTIVO">Activo</option>
                <option value="EN_REVISION">En revisión</option>
                <option value="ARCHIVADO">Archivado</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setEditRecord(null)} className="px-4 py-2 text-sm border border-slate-300 rounded-md cursor-pointer">
              Cancelar
            </button>
            <button type="submit" disabled={submitting} className="px-4 py-2 text-sm font-semibold text-white bg-[#EC111A] rounded-md cursor-pointer">
              {submitting ? 'Guardando...' : 'Aplicar modificación'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Request Delete Modal */}
      <Modal
        open={Boolean(requestDeleteTarget)}
        onClose={() => setRequestDeleteTarget(null)}
        title={`Solicitar eliminación controlada: ${requestDeleteTarget?.code || ''}`}
        subtitle="Requiere aprobación posterior de un Gerente distinto."
      >
        <form onSubmit={handleRequestDelete} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Motivo de la solicitud</label>
            <textarea
              rows={3}
              required
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
              placeholder="Indique la justificación operativa..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setRequestDeleteTarget(null)} className="px-4 py-2 text-sm border border-slate-300 rounded-md cursor-pointer">
              Cancelar
            </button>
            <button type="submit" disabled={submitting} className="px-4 py-2 text-sm font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-md cursor-pointer">
              Enviar solicitud
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
