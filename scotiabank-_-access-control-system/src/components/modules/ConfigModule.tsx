import React, { useState } from 'react';
import { RotateCcw, Save, ShieldCheck } from 'lucide-react';
import { apiFetch, ApiError, setAuthToken } from '../../api/client';
import type { PermissionKey, SystemConfig } from '../../types';
import type { AuthSuccessPayload } from '../LoginView';
import { Modal } from '../ui/Common';

export function ConfigModule({
  config,
  permissions,
  onConfigUpdated,
  onResetComplete,
  onNotify,
}: {
  config: SystemConfig;
  permissions: PermissionKey[];
  onConfigUpdated: (next: SystemConfig) => void;
  onResetComplete: (payload: AuthSuccessPayload) => void;
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', title: string, detail?: string) => void;
}) {
  const canManage = permissions.includes('config.manage');
  const [mfaRequired, setMfaRequired] = useState(config.mfaRequired);
  const [maxFailedAttempts, setMaxFailedAttempts] = useState(config.maxFailedAttempts);
  const [sessionTimeoutMinutes, setSessionTimeoutMinutes] = useState(config.sessionTimeoutMinutes);
  const [enforceSeparation, setEnforceSeparation] = useState(config.enforceSeparationOfDuties);
  const [saving, setSaving] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ config: SystemConfig }>('/api/config', {
        method: 'PUT',
        body: JSON.stringify({
          mfaRequired,
          maxFailedAttempts,
          sessionTimeoutMinutes,
          enforceSeparationOfDuties: enforceSeparation,
        }),
      });
      onConfigUpdated(res.config);
      onNotify('success', 'Configuración guardada', 'Políticas de seguridad actualizadas y registradas en auditoría.');
    } catch (err) {
      if (err instanceof ApiError) {
        onNotify('error', 'No se pudo actualizar', err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleResetDemo = async () => {
    setResetting(true);
    try {
      const res = await apiFetch<AuthSuccessPayload & { ok: boolean }>('/api/config/reset-demo', {
        method: 'POST',
      });
      setAuthToken(res.token);
      setResetOpen(false);
      onResetComplete(res);
      onNotify('info', 'Entorno restablecido', 'Todos los datos ficticios y bitácoras volvieron a su estado inicial.');
    } catch (err) {
      if (err instanceof ApiError) {
        onNotify('error', 'No se pudo restablecer', err.message);
      }
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex items-center gap-2 mb-1">
          <ShieldCheck className="w-5 h-5 text-[#EC111A]" />
          <h3 className="text-base font-bold text-slate-900">Parámetros de seguridad y control de accesos</h3>
        </div>
        <p className="text-xs text-slate-500 mb-6">
          Sucursal asignada: {config.branchName} ({config.branchCode})
        </p>

        <form onSubmit={handleSave} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <label className="flex items-start gap-3 p-4 border border-slate-200 rounded-md cursor-pointer">
              <input
                type="checkbox"
                checked={mfaRequired}
                disabled={!canManage}
                onChange={(e) => setMfaRequired(e.target.checked)}
                className="mt-0.5 accent-[#EC111A]"
              />
              <div className="text-xs">
                <span className="font-semibold text-slate-900 block">Autenticación multifactor simulada (MFA)</span>
                <span className="text-slate-500 mt-0.5 block">
                  Exige verificación de código temporal de 6 dígitos en cada inicio de sesión.
                </span>
              </div>
            </label>

            <label className="flex items-start gap-3 p-4 border border-slate-200 rounded-md cursor-pointer">
              <input
                type="checkbox"
                checked={enforceSeparation}
                disabled={!canManage}
                onChange={(e) => setEnforceSeparation(e.target.checked)}
                className="mt-0.5 accent-[#EC111A]"
              />
              <div className="text-xs">
                <span className="font-semibold text-slate-900 block">Separación estricta de funciones</span>
                <span className="text-slate-500 mt-0.5 block">
                  Impide auto-aprobaciones de eliminación y auto-modificación de permisos propios.
                </span>
              </div>
            </label>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Intentos fallidos antes de bloqueo automático
              </label>
              <input
                type="number"
                min={3}
                max={10}
                disabled={!canManage}
                value={maxFailedAttempts}
                onChange={(e) => setMaxFailedAttempts(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md disabled:bg-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tiempo máximo de inactividad de sesión (minutos)
              </label>
              <input
                type="number"
                min={5}
                max={120}
                disabled={!canManage}
                value={sessionTimeoutMinutes}
                onChange={(e) => setSessionTimeoutMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md disabled:bg-slate-100"
              />
            </div>
          </div>

          {canManage && (
            <div className="flex items-center justify-between pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setResetOpen(true)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restablecer datos de demostración</span>
              </button>

              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm font-semibold text-white bg-[#EC111A] hover:bg-[#C80D15] rounded-md inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Guardando...' : 'Guardar configuración'}</span>
              </button>
            </div>
          )}
        </form>
      </div>

      {/* Academic Architecture Transparency */}
      <div className="bg-white border border-slate-200 rounded-lg p-6 text-xs text-slate-600 space-y-2 leading-relaxed">
        <h4 className="text-sm font-bold text-slate-900">Arquitectura de seguridad del prototipo académico</h4>
        <p>
          Este sistema implementa verificación real de sesiones y permisos RBAC en un servidor Node.js + Express: las contraseñas se almacenan mediante hash <code className="font-mono text-slate-800 bg-slate-100 px-1 rounded">scrypt</code> con sal aleatoria por usuario, los tokens de sesión residen en memoria de servidor con revocación inmediata y el registro de actividades utiliza encadenamiento HMAC-SHA256 de solo lectura.
        </p>
        <p>
          Al tratarse de un prototipo universitario con almacenamiento local en archivo para demostración, en un entorno bancario de producción estos controles se complementarían con Directorio Activo / SSO corporativo, base de datos relacional endurecida, HSM para llaves criptográficas y envío de bitácoras a un SIEM centralizado inmutable.
        </p>
      </div>

      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Restablecer escenario académico inicial"
        subtitle="Reinicia usuarios, registros, alertas y bitácoras a su estado base."
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-700">
            ¿Desea restaurar todos los datos ficticios iniciales del Caso 4? Esto es ideal antes de iniciar una nueva exposición o prueba de escenarios.
          </p>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setResetOpen(false)}
              className="px-4 py-2 text-sm border border-slate-300 rounded-md cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleResetDemo}
              disabled={resetting}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#EC111A] hover:bg-[#C80D15] rounded-md cursor-pointer"
            >
              {resetting ? 'Restableciendo...' : 'Restablecer ahora'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
