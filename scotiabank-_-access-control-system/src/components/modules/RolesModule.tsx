import React, { useMemo, useState } from 'react';
import { Check, Lock, Save, Shield, ShieldAlert } from 'lucide-react';
import { apiFetch, ApiError, formatDateTimeEs } from '../../api/client';
import type { PermissionKey, PermissionMeta, RoleDefinition, RoleId, UserPublic } from '../../types';
import { Modal, SemanticTag } from '../ui/Common';

const ROLE_ORDER: RoleId[] = ['GERENTE', 'SUPERVISOR', 'CAJERO', 'AUDITOR', 'ADMIN_TECNICO'];

export function RolesModule({
  currentUser,
  permissions,
  roles,
  permissionCatalog,
  onRolesUpdated,
  onNotify,
}: {
  currentUser: UserPublic;
  permissions: PermissionKey[];
  roles: Record<RoleId, RoleDefinition>;
  permissionCatalog: PermissionMeta[];
  onRolesUpdated: (nextRoles: Record<RoleId, RoleDefinition>) => void;
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', title: string, detail?: string) => void;
}) {
  const canManageRoles = permissions.includes('roles.manage');
  const [selectedRole, setSelectedRole] = useState<RoleId>('SUPERVISOR');
  const [draftPerms, setDraftPerms] = useState<PermissionKey[]>(roles.SUPERVISOR.permissions);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [justification, setJustification] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSelectRole = (rId: RoleId) => {
    setSelectedRole(rId);
    setDraftPerms([...roles[rId].permissions]);
  };

  const isOwnRole = selectedRole === currentUser.role;
  const activeRoleDef = roles[selectedRole];

  const hasChanges = useMemo(() => {
    const a = [...activeRoleDef.permissions].sort().join(',');
    const b = [...draftPerms].sort().join(',');
    return a !== b;
  }, [activeRoleDef, draftPerms]);

  const groupedCatalog = useMemo(() => {
    const map = new Map<string, PermissionMeta[]>();
    for (const p of permissionCatalog) {
      const list = map.get(p.category) || [];
      list.push(p);
      map.set(p.category, list);
    }
    return Array.from(map.entries());
  }, [permissionCatalog]);

  const togglePermission = (permKey: PermissionKey) => {
    if (!canManageRoles || isOwnRole) return;
    setDraftPerms((prev) =>
      prev.includes(permKey) ? prev.filter((k) => k !== permKey) : [...prev, permKey]
    );
  };

  const handleSavePermissions = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ role: RoleDefinition }>(`/api/roles/${selectedRole}/permissions`, {
        method: 'PUT',
        body: JSON.stringify({
          permissions: draftPerms,
          justification: justification.trim() || 'Revisión de matriz de privilegios RBAC',
        }),
      });
      const updated = { ...roles, [selectedRole]: res.role };
      onRolesUpdated(updated);
      setDraftPerms([...res.role.permissions]);
      setConfirmOpen(false);
      setJustification('');
      onNotify(
        'success',
        `Permisos actualizados para ${res.role.name}`,
        'Cambio registrado en auditoría con detalle antes/después.'
      );
    } catch (err) {
      if (err instanceof ApiError) {
        onNotify('error', 'Cambio de permisos rechazado', err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Roles overview cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-4">
        {ROLE_ORDER.map((rId) => {
          const role = roles[rId];
          const isSelected = selectedRole === rId;
          const isMine = currentUser.role === rId;
          return (
            <button
              key={rId}
              type="button"
              onClick={() => handleSelectRole(rId)}
              className={`text-left p-4 rounded-lg border transition-colors cursor-pointer flex flex-col justify-between ${
                isSelected
                  ? 'bg-white border-[#EC111A] ring-1 ring-[#EC111A]'
                  : 'bg-white border-slate-200 hover:border-slate-300'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900">{role.name}</span>
                  <span className="text-xs font-mono text-slate-500">N{role.level}</span>
                </div>
                <p className="text-xs text-slate-600 mt-1.5 line-clamp-3 leading-relaxed">
                  {role.description}
                </p>
              </div>
              <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="font-mono font-semibold text-slate-700">
                  {role.permissions.length} permisos
                </span>
                {isMine && <span className="text-[#EC111A] font-medium">Tu rol actual</span>}
              </div>
            </button>
          );
        })}
      </div>

      {/* Interactive Matrix & Role Editor */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#EC111A]" />
              <h3 className="text-base font-bold text-slate-900">
                Matriz interactiva de permisos — Rol: {activeRoleDef.name}
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Última actualización: {formatDateTimeEs(activeRoleDef.updatedAt)} · Autorizado por: {activeRoleDef.updatedBy}
            </p>
          </div>

          <div className="flex items-center gap-3">
            {isOwnRole && canManageRoles && (
              <SemanticTag
                tone="warning"
                label="Separación de funciones: no puedes editar tu propio rol"
                icon="lock"
              />
            )}
            {canManageRoles && !isOwnRole && (
              <button
                type="button"
                disabled={!hasChanges}
                onClick={() => setConfirmOpen(true)}
                className="px-4 py-2 bg-[#EC111A] hover:bg-[#C80D15] disabled:bg-slate-200 disabled:text-slate-500 text-white text-sm font-semibold rounded-md transition-colors flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>Guardar cambios de permisos</span>
              </button>
            )}
          </div>
        </div>

        {/* Full Comparison Matrix */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4 min-w-[260px]">Permiso / Operación</th>
                {ROLE_ORDER.map((rId) => (
                  <th
                    key={rId}
                    className={`py-3 px-3 text-center whitespace-nowrap ${
                      rId === selectedRole ? 'bg-red-50/60 text-slate-900' : ''
                    }`}
                  >
                    {roles[rId].name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {groupedCatalog.map(([category, perms]) => (
                <React.Fragment key={category}>
                  <tr className="bg-slate-50/70">
                    <td colSpan={6} className="py-2 px-4 font-semibold text-slate-700">
                      {category}
                    </td>
                  </tr>
                  {perms.map((perm) => (
                    <tr key={perm.key} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-slate-900">{perm.label}</span>
                          {perm.sensitive && (
                            <span className="text-[11px] font-medium text-[#B91C1C]">(Sensible)</span>
                          )}
                        </div>
                        <p className="text-slate-500 mt-0.5">{perm.description}</p>
                      </td>
                      {ROLE_ORDER.map((rId) => {
                        const isTargetCol = rId === selectedRole;
                        const active = isTargetCol
                          ? draftPerms.includes(perm.key)
                          : roles[rId].permissions.includes(perm.key);
                        const editable = isTargetCol && canManageRoles && !isOwnRole;

                        return (
                          <td
                            key={rId}
                            className={`py-2.5 px-3 text-center ${
                              isTargetCol ? 'bg-red-50/30' : ''
                            }`}
                          >
                            {editable ? (
                              <button
                                type="button"
                                onClick={() => togglePermission(perm.key)}
                                aria-label={`${active ? 'Revocar' : 'Asignar'} ${perm.label} para ${roles[rId].name}`}
                                className={`w-7 h-7 rounded border inline-flex items-center justify-center transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-[#EC111A] border-[#EC111A] text-white'
                                    : 'bg-white border-slate-300 text-slate-400 hover:border-slate-500'
                                }`}
                              >
                                {active ? <Check className="w-4 h-4" /> : null}
                              </button>
                            ) : (
                              <span
                                className={`inline-flex items-center justify-center w-6 h-6 rounded ${
                                  active ? 'text-emerald-700 bg-emerald-50' : 'text-slate-300'
                                }`}
                                title={active ? 'Permitido' : 'No autorizado'}
                              >
                                {active ? <Check className="w-4 h-4" /> : <Lock className="w-3.5 h-3.5" />}
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirmation Modal */}
      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={`Autorizar cambio de permisos: ${activeRoleDef.name}`}
        subtitle="Principio de mínimo privilegio y trazabilidad obligatoria"
      >
        <form onSubmit={handleSavePermissions} className="space-y-4">
          <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-md flex items-start gap-2.5 text-xs text-amber-900">
            <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" />
            <span>
              Esta modificación afectará a todos los empleados con el rol <strong>{activeRoleDef.name}</strong> y generará un evento inmutable en Auditoría y Seguridad.
            </span>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Justificación de auditoría
            </label>
            <textarea
              rows={3}
              required
              value={justification}
              onChange={(e) => setJustification(e.target.value)}
              placeholder="Ej. Ajuste trimestral de privilegios según revisión de sucursal."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#EC111A] hover:bg-[#C80D15] rounded-md cursor-pointer"
            >
              {saving ? 'Autorizando...' : 'Confirmar y registrar'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
