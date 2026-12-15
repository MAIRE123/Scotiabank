import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Edit3,
  Eye,
  Lock,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { apiFetch, ApiError, formatDateTimeEs } from '../../api/client';
import type { PermissionKey, PermissionMeta, RoleDefinition, RoleId, UserPublic, UserStatus } from '../../types';
import { Modal, SemanticTag, UserAvatar } from '../ui/Common';

export function UsersModule({
  currentUser,
  permissions,
  roles,
  permissionCatalog,
  onNotify,
  onDataChanged,
}: {
  currentUser: UserPublic;
  permissions: PermissionKey[];
  roles: Record<RoleId, RoleDefinition>;
  permissionCatalog: PermissionMeta[];
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', title: string, detail?: string) => void;
  onDataChanged: () => void;
}) {
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');

  // Modals
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<UserPublic | null>(null);
  const [viewTarget, setViewTarget] = useState<UserPublic | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserPublic | null>(null);

  // Form states
  const [formFullName, setFormFullName] = useState('');
  const [formUsername, setFormUsername] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formDepartment, setFormDepartment] = useState('Operaciones');
  const [formPosition, setFormPosition] = useState('');
  const [formRole, setFormRole] = useState<RoleId>('CAJERO');
  const [formStatus, setFormStatus] = useState<UserStatus>('ACTIVO');
  const [formPassword, setFormPassword] = useState('Demo123!');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const canManage = permissions.includes('users.manage');

  const loadUsers = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ users: UserPublic[] }>('/api/users');
      setUsers(res.users);
    } catch (err) {
      if (err instanceof ApiError) {
        onNotify('error', 'No se pudo cargar usuarios', err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (statusFilter !== 'ALL' && u.status !== statusFilter) return false;
      if (q) {
        const hay = `${u.fullName} ${u.username} ${u.department} ${u.position} ${u.email}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, search, roleFilter, statusFilter]);

  const openAddModal = () => {
    setFormFullName('');
    setFormUsername('');
    setFormEmail('');
    setFormDepartment('Operaciones');
    setFormPosition('');
    setFormRole('CAJERO');
    setFormStatus('ACTIVO');
    setFormPassword('Demo123!');
    setFormError(null);
    setAddModalOpen(true);
  };

  const openEditModal = (u: UserPublic) => {
    setFormFullName(u.fullName);
    setFormUsername(u.username);
    setFormEmail(u.email);
    setFormDepartment(u.department);
    setFormPosition(u.position);
    setFormRole(u.role);
    setFormStatus(u.status);
    setFormError(null);
    setEditTarget(u);
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!formFullName.trim() || !formUsername.trim() || !formEmail.trim() || !formDepartment.trim() || !formPosition.trim() || !formPassword) {
      setFormError('Complete todos los campos obligatorios.');
      return;
    }

    if (users.some((u) => u.username.toLowerCase() === formUsername.trim().toLowerCase())) {
      setFormError(`El usuario "${formUsername.trim()}" ya existe. No se permiten cuentas duplicadas.`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ user: UserPublic }>('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          fullName: formFullName.trim(),
          username: formUsername.trim(),
          email: formEmail.trim(),
          department: formDepartment.trim(),
          position: formPosition.trim(),
          role: formRole,
          status: formStatus,
          tempPassword: formPassword,
        }),
      });
      setAddModalOpen(false);
      onNotify('success', 'Cuenta individual creada', `${res.user.fullName} (${res.user.username}) registrado con rol ${roles[res.user.role].name}.`);
      await loadUsers();
      onDataChanged();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Error al crear el usuario.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setFormError(null);

    setSubmitting(true);
    try {
      const res = await apiFetch<{ user: UserPublic }>(`/api/users/${editTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: formFullName.trim(),
          email: formEmail.trim(),
          department: formDepartment.trim(),
          position: formPosition.trim(),
          role: formRole,
        }),
      });
      setEditTarget(null);
      onNotify('success', 'Usuario actualizado', `Cambios aplicados a ${res.user.fullName} (${res.user.username}).`);
      await loadUsers();
      onDataChanged();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Error al actualizar usuario.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (user: UserPublic, nextStatus: UserStatus) => {
    try {
      const res = await apiFetch<{ user: UserPublic; revokedSessions: number }>(`/api/users/${user.id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: nextStatus }),
      });
      const verb = nextStatus === 'BLOQUEADO' ? 'bloqueada' : nextStatus === 'INACTIVO' ? 'desactivada' : 'reactivada';
      onNotify(
        nextStatus === 'ACTIVO' ? 'success' : 'warning',
        `Cuenta ${verb}: ${res.user.username}`,
        res.revokedSessions > 0
          ? `Se revocaron ${res.revokedSessions} sesión(es) activa(s) inmediatamente.`
          : 'Estado actualizado y registrado en bitácora.'
      );
      await loadUsers();
      onDataChanged();
    } catch (err) {
      if (err instanceof ApiError) {
        onNotify('error', 'Operación rechazada', err.message);
      }
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteTarget) return;
    setSubmitting(true);
    try {
      await apiFetch(`/api/users/${deleteTarget.id}`, { method: 'DELETE' });
      onNotify('success', 'Cuenta de demostración eliminada', `${deleteTarget.fullName} (${deleteTarget.username}) fue removido.`);
      setDeleteTarget(null);
      await loadUsers();
      onDataChanged();
    } catch (err) {
      if (err instanceof ApiError) {
        onNotify('error', 'No se pudo eliminar', err.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre, usuario o cargo..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#EC111A]/20 focus:border-[#EC111A]"
            />
          </div>

          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-slate-700"
            aria-label="Filtrar por rol"
          >
            <option value="ALL">Todos los roles</option>
            {Object.values(roles).map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md text-slate-700"
            aria-label="Filtrar por estado"
          >
            <option value="ALL">Todos los estados</option>
            <option value="ACTIVO">Activo</option>
            <option value="BLOQUEADO">Bloqueado</option>
            <option value="INACTIVO">Inactivo</option>
          </select>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={openAddModal}
            className="px-4 py-2 bg-[#EC111A] hover:bg-[#C80D15] text-white text-sm font-semibold rounded-md transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Agregar usuario</span>
          </button>
        )}
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Empleado</th>
                <th className="py-3 px-4">Usuario</th>
                <th className="py-3 px-4">Departamento</th>
                <th className="py-3 px-4">Cargo</th>
                <th className="py-3 px-4">Rol</th>
                <th className="py-3 px-4">Estado</th>
                <th className="py-3 px-4">Último acceso</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    Cargando directorio de empleados...
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    No hay empleados que coincidan con los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <UserAvatar name={u.fullName} avatarUrl={u.avatarUrl} />
                        <div>
                          <div className="font-semibold text-slate-900">{u.fullName}</div>
                          <div className="text-slate-500">{u.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold text-slate-800">{u.username}</td>
                    <td className="py-3 px-4 text-slate-700">{u.department}</td>
                    <td className="py-3 px-4 text-slate-700">{u.position}</td>
                    <td className="py-3 px-4 font-medium text-slate-900">
                      {roles[u.role]?.name || u.role}
                    </td>
                    <td className="py-3 px-4">
                      <SemanticTag
                        tone={u.status === 'ACTIVO' ? 'success' : u.status === 'BLOQUEADO' ? 'danger' : 'neutral'}
                        label={u.status === 'ACTIVO' ? 'Activo' : u.status === 'BLOQUEADO' ? 'Bloqueado' : 'Inactivo'}
                        icon={u.status === 'BLOQUEADO' ? 'lock' : 'auto'}
                      />
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {formatDateTimeEs(u.lastAccess)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setViewTarget(u)}
                          title="Consultar usuario"
                          className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {canManage && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditModal(u)}
                              title="Editar usuario"
                              className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {u.status === 'ACTIVO' ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleStatusChange(u, 'BLOQUEADO')}
                                  disabled={u.id === currentUser.id}
                                  title="Bloquear cuenta"
                                  className="p-1.5 rounded border border-slate-200 text-[#EC111A] hover:bg-red-50 disabled:opacity-40 cursor-pointer"
                                >
                                  <Lock className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleStatusChange(u, 'INACTIVO')}
                                  disabled={u.id === currentUser.id}
                                  title="Desactivar cuenta"
                                  className="p-1.5 rounded border border-slate-200 text-amber-700 hover:bg-amber-50 disabled:opacity-40 cursor-pointer"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleStatusChange(u, 'ACTIVO')}
                                title="Reactivar cuenta"
                                className="p-1.5 rounded border border-emerald-200 text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(u)}
                              disabled={u.id === currentUser.id}
                              title="Eliminar cuenta de demostración"
                              className="p-1.5 rounded border border-slate-200 text-slate-500 hover:text-[#EC111A] hover:bg-red-50 disabled:opacity-40 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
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

      {/* Add User Modal */}
      <Modal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        title="Agregar usuario individual"
        subtitle="Cada empleado recibe credenciales independientes y trazables."
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
          {formError && (
            <div className="p-3 text-xs text-[#B91C1C] bg-red-50 border border-red-200 rounded-md">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nombre completo</label>
              <input
                type="text"
                value={formFullName}
                onChange={(e) => setFormFullName(e.target.value)}
                placeholder="Ej. María Gómez"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Usuario</label>
              <input
                type="text"
                value={formUsername}
                onChange={(e) => setFormUsername(e.target.value)}
                placeholder="Ej. MGomez"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Correo ficticio</label>
              <input
                type="email"
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
                placeholder="mgomez.demo@scotiabank-rd.edu.do"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Departamento</label>
              <input
                type="text"
                value={formDepartment}
                onChange={(e) => setFormDepartment(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Cargo</label>
              <input
                type="text"
                value={formPosition}
                onChange={(e) => setFormPosition(e.target.value)}
                placeholder="Ej. Oficial de Negocios"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Rol asignado</label>
              <select
                value={formRole}
                onChange={(e) => setFormRole(e.target.value as RoleId)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {Object.values(roles).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Estado inicial</label>
              <select
                value={formStatus}
                onChange={(e) => setFormStatus(e.target.value as UserStatus)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="ACTIVO">Activo</option>
                <option value="INACTIVO">Inactivo</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Contraseña temporal</label>
              <input
                type="text"
                value={formPassword}
                onChange={(e) => setFormPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#EC111A] hover:bg-[#C80D15] rounded-md flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{submitting ? 'Guardando...' : 'Crear cuenta'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit User Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Editar empleado: ${editTarget?.username || ''}`}
        subtitle="Los cambios quedan registrados en auditoría con valores anteriores y posteriores."
      >
        <form onSubmit={handleEditUser} className="space-y-4">
          {formError && (
            <div className="p-3 text-xs text-[#B91C1C] bg-red-50 border border-red-200 rounded-md">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nombre completo</label>
              <input
                type="text"
                value={formFullName}
                onChange={(e) => setFormFullName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Correo ficticio</label>
              <input
                type="email"
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Departamento</label>
              <input
                type="text"
                value={formDepartment}
                onChange={(e) => setFormDepartment(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Cargo</label>
              <input
                type="text"
                value={formPosition}
                onChange={(e) => setFormPosition(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Rol asignado</label>
              <select
                value={formRole}
                onChange={(e) => setFormRole(e.target.value as RoleId)}
                disabled={editTarget?.id === currentUser.id}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white disabled:bg-slate-100"
              >
                {Object.values(roles).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              {editTarget?.id === currentUser.id && (
                <p className="text-xs text-slate-500 mt-1">No puede cambiar su propio rol (separación de funciones).</p>
              )}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setEditTarget(null)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#EC111A] hover:bg-[#C80D15] rounded-md cursor-pointer"
            >
              {submitting ? 'Guardando...' : 'Guardar cambios'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Consult User Modal */}
      <Modal
        open={Boolean(viewTarget)}
        onClose={() => setViewTarget(null)}
        title="Ficha de cuenta individual"
        subtitle={viewTarget ? `${viewTarget.fullName} · ${viewTarget.username}` : ''}
      >
        {viewTarget && (
          <div className="space-y-5">
            <div className="flex items-center gap-4 pb-4 border-b border-slate-200">
              <UserAvatar name={viewTarget.fullName} avatarUrl={viewTarget.avatarUrl} size="lg" />
              <div>
                <h4 className="text-base font-bold text-slate-900">{viewTarget.fullName}</h4>
                <p className="text-xs text-slate-600">
                  {viewTarget.position} · {viewTarget.department}
                </p>
                <p className="text-xs font-mono text-slate-500 mt-0.5">{viewTarget.email}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <span className="text-slate-500">Rol RBAC</span>
                <p className="font-semibold text-slate-900 mt-0.5">{roles[viewTarget.role]?.name}</p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <span className="text-slate-500">Estado de cuenta</span>
                <p className="font-semibold text-slate-900 mt-0.5">{viewTarget.status}</p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <span className="text-slate-500">Último acceso</span>
                <p className="font-mono text-slate-900 mt-0.5">{formatDateTimeEs(viewTarget.lastAccess)}</p>
              </div>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <span className="text-slate-500">Intentos fallidos</span>
                <p className="font-mono text-slate-900 mt-0.5">{viewTarget.failedAttempts} / 5</p>
              </div>
            </div>
            <div>
              <h5 className="text-xs font-semibold text-slate-700 mb-2">
                Permisos efectivos heredados del rol ({roles[viewTarget.role]?.permissions.length || 0})
              </h5>
              <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-md divide-y divide-slate-200">
                {(roles[viewTarget.role]?.permissions || []).map((permKey) => {
                  const meta = permissionCatalog.find((p) => p.key === permKey);
                  return (
                    <div key={permKey} className="px-3 py-2 flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800">{meta?.label || permKey}</span>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Confirmar eliminación de cuenta de demostración"
        subtitle="Esta acción elimina la cuenta ficticia del directorio."
      >
        {deleteTarget && (
          <div className="space-y-4">
            <p className="text-sm text-slate-700">
              ¿Confirma eliminar la cuenta de demostración de{' '}
              <strong className="text-slate-900">{deleteTarget.fullName}</strong> (
              <span className="font-mono">{deleteTarget.username}</span>)? La acción quedará registrada en auditoría.
            </p>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleDeleteUser}
                disabled={submitting}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#EC111A] hover:bg-[#C80D15] rounded-md cursor-pointer"
              >
                {submitting ? 'Eliminando...' : 'Eliminar cuenta'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
