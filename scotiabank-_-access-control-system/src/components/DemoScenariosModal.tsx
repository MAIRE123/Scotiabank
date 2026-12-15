import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, Play, ShieldAlert, XCircle } from 'lucide-react';
import { apiFetch, ApiError, setAuthToken } from '../api/client';
import type { BankRecord, NavSectionId } from '../types';
import type { AuthSuccessPayload } from './LoginView';
import { Modal, SemanticTag } from './ui/Common';

interface ScenarioResult {
  id: number;
  ok: boolean;
  steps: { label: string; status: 'ok' | 'denied'; detail: string }[];
  targetSection: NavSectionId;
}

const SCENARIOS = [
  {
    id: 1,
    code: 'ESCENARIO 1',
    title: 'Acceso correcto (Pedro Sánchez – Cajero)',
    summary: 'Inicia sesión como Pedro Sánchez (Cajero) y consulta un registro operativo dentro de su alcance autorizado.',
    expected: 'Operación permitida (HTTP 200) y registrada en Activity Log.',
  },
  {
    id: 2,
    code: 'ESCENARIO 2',
    title: 'Operación no autorizada (Pedro Sánchez intenta eliminar)',
    summary: 'Con la sesión del Cajero Pedro Sánchez, intenta eliminar un registro bancario directamente.',
    expected: 'Operación denegada (HTTP 403), alerta de seguridad generada y evento guardado.',
  },
  {
    id: 3,
    code: 'ESCENARIO 3',
    title: 'Modificación autorizada (Laura Rodríguez – Supervisora)',
    summary: 'Inicia sesión como Laura Rodríguez (Supervisora) y modifica un registro guardando valores anteriores y nuevos.',
    expected: 'Operación exitosa (HTTP 200) con trazabilidad completa de la supervisora.',
  },
  {
    id: 4,
    code: 'ESCENARIO 4',
    title: 'Auditoría integral (Ana Martínez – Auditora)',
    summary: 'Inicia sesión como Ana Martínez (Auditora) y consulta el historial completo para identificar responsables.',
    expected: 'Visualización de intentos denegados, modificaciones y marcas de tiempo exactas.',
  },
  {
    id: 5,
    code: 'ESCENARIO 5',
    title: 'Administración de usuarios (Carlos Méndez – Gerente)',
    summary: 'Inicia sesión como Carlos Méndez (Gerente), crea un empleado ficticio individual y verifica sus permisos.',
    expected: 'Cuenta creada con rol asignado y registrada automáticamente en auditoría.',
  },
];

export function DemoScenariosModal({
  open,
  onClose,
  onSessionSwitched,
  onNavigate,
  onDataChanged,
}: {
  open: boolean;
  onClose: () => void;
  onSessionSwitched: (payload: AuthSuccessPayload) => void;
  onNavigate: (section: NavSectionId) => void;
  onDataChanged: () => void;
}) {
  const [runningId, setRunningId] = useState<number | null>(null);
  const [results, setResults] = useState<Record<number, ScenarioResult>>({});

  const switchToDemoUser = async (username: string): Promise<AuthSuccessPayload> => {
    const payload = await apiFetch<AuthSuccessPayload>('/api/auth/demo-switch', {
      method: 'POST',
      body: JSON.stringify({ username }),
    });
    setAuthToken(payload.token);
    onSessionSwitched(payload);
    return payload;
  };

  const runScenario = async (scenarioId: number) => {
    setRunningId(scenarioId);
    const steps: ScenarioResult['steps'] = [];

    try {
      if (scenarioId === 1) {
        const auth = await switchToDemoUser('PSanchez');
        steps.push({
          label: 'Sesión autenticada: Pedro Sánchez (PSanchez)',
          status: 'ok',
          detail: `Rol activo: ${auth.roles[auth.user.role].name}`,
        });
        const recList = await apiFetch<{ records: BankRecord[] }>('/api/records');
        const target = recList.records[0];
        await apiFetch(`/api/records/${target.id}/consult`, { method: 'POST' });
        steps.push({
          label: `Consulta de registro ${target.code}`,
          status: 'ok',
          detail: 'HTTP 200 OK · Consulta autorizada y registrada en bitácora.',
        });
        setResults((prev) => ({
          ...prev,
          [1]: { id: 1, ok: true, steps, targetSection: 'records' },
        }));
      } else if (scenarioId === 2) {
        const auth = await switchToDemoUser('PSanchez');
        steps.push({
          label: 'Sesión autenticada: Pedro Sánchez (PSanchez)',
          status: 'ok',
          detail: `Rol activo: ${auth.roles[auth.user.role].name}`,
        });
        const recList = await apiFetch<{ records: BankRecord[] }>('/api/records');
        const target = recList.records[0];
        try {
          await apiFetch(`/api/records/${target.id}`, { method: 'DELETE' });
        } catch (err) {
          if (err instanceof ApiError && err.status === 403) {
            steps.push({
              label: `Intento de eliminación sobre ${target.code}`,
              status: 'denied',
              detail: `HTTP 403 Forbidden · ${err.message} Se generó alerta y evento en Activity Log.`,
            });
          } else {
            throw err;
          }
        }
        setResults((prev) => ({
          ...prev,
          [2]: { id: 2, ok: true, steps, targetSection: 'security' },
        }));
      } else if (scenarioId === 3) {
        const auth = await switchToDemoUser('LRodriguez');
        steps.push({
          label: 'Sesión autenticada: Laura Rodríguez (LRodriguez)',
          status: 'ok',
          detail: `Rol activo: ${auth.roles[auth.user.role].name}`,
        });
        const recList = await apiFetch<{ records: BankRecord[] }>('/api/records');
        const target = recList.records[1] || recList.records[0];
        const nextAmount = target.amountDop + 25000;
        await apiFetch(`/api/records/${target.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            amountDop: nextAmount,
            description: target.description,
            category: target.category,
            status: 'ACTIVO',
          }),
        });
        steps.push({
          label: `Modificación autorizada de ${target.code}`,
          status: 'ok',
          detail: `HTTP 200 OK · Monto actualizado de RD$${target.amountDop.toLocaleString('es-DO')} a RD$${nextAmount.toLocaleString('es-DO')} con valores antes/después guardados.`,
        });
        setResults((prev) => ({
          ...prev,
          [3]: { id: 3, ok: true, steps, targetSection: 'records' },
        }));
      } else if (scenarioId === 4) {
        const auth = await switchToDemoUser('AMartinez');
        steps.push({
          label: 'Sesión autenticada: Ana Martínez (AMartinez)',
          status: 'ok',
          detail: `Rol activo: ${auth.roles[auth.user.role].name}`,
        });
        const auditRes = await apiFetch<{
          summary: { totalActivities: number; rejectedOps: number; modificationsCount: number };
        }>('/api/audit?logVisit=1');
        steps.push({
          label: 'Inspección de auditoría ejecutada',
          status: 'ok',
          detail: `HTTP 200 OK · ${auditRes.summary.totalActivities} eventos trazados, ${auditRes.summary.rejectedOps} intentos rechazados y ${auditRes.summary.modificationsCount} cambios con antes/después.`,
        });
        setResults((prev) => ({
          ...prev,
          [4]: { id: 4, ok: true, steps, targetSection: 'audit' },
        }));
      } else if (scenarioId === 5) {
        const auth = await switchToDemoUser('CMendez');
        steps.push({
          label: 'Sesión autenticada: Carlos Méndez (CMendez)',
          status: 'ok',
          detail: `Rol activo: ${auth.roles[auth.user.role].name}`,
        });
        const suffix = String(Math.floor(100 + Math.random() * 900));
        const username = `EDemo${suffix}`;
        await apiFetch('/api/users', {
          method: 'POST',
          body: JSON.stringify({
            fullName: `Elena Morales ${suffix}`,
            username,
            email: `emorales${suffix}.demo@scotiabank-rd.edu.do`,
            department: 'Operaciones',
            position: 'Oficial de Servicio',
            role: 'SUPERVISOR',
            status: 'ACTIVO',
            tempPassword: 'Demo123!',
          }),
        });
        steps.push({
          label: `Cuenta individual creada: ${username}`,
          status: 'ok',
          detail: 'HTTP 201 Created · Usuario asignado al rol Supervisora y auditado automáticamente.',
        });
        setResults((prev) => ({
          ...prev,
          [5]: { id: 5, ok: true, steps, targetSection: 'users' },
        }));
      }
      onDataChanged();
    } catch (err) {
      steps.push({
        label: 'Error durante la ejecución',
        status: 'denied',
        detail: err instanceof ApiError ? err.message : 'Fallo inesperado.',
      });
      setResults((prev) => ({
        ...prev,
        [scenarioId]: { id: scenarioId, ok: false, steps, targetSection: 'dashboard' },
      }));
    } finally {
      setRunningId(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Demostración interactiva de casos — Scotiabank RD (Caso 4)"
      subtitle="Cada escenario autentica la cuenta correspondiente en el servidor y ejecuta operaciones reales sobre la API."
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-4">
        {SCENARIOS.map((sc) => {
          const res = results[sc.id];
          const isRunning = runningId === sc.id;
          return (
            <div key={sc.id} className="border border-slate-200 rounded-lg p-4 bg-white">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#EC111A]">{sc.code}</span>
                    <span className="text-sm font-bold text-slate-900">{sc.title}</span>
                  </div>
                  <p className="text-xs text-slate-600">{sc.summary}</p>
                  <p className="text-[11px] text-slate-500">
                    Resultado esperado: <strong className="text-slate-700">{sc.expected}</strong>
                  </p>
                </div>

                <button
                  type="button"
                  disabled={runningId !== null}
                  onClick={() => runScenario(sc.id)}
                  className="px-4 py-2 bg-[#EC111A] hover:bg-[#C80D15] disabled:opacity-50 text-white text-xs font-semibold rounded-md inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{isRunning ? 'Ejecutando...' : 'Ejecutar escenario'}</span>
                </button>
              </div>

              {res && (
                <div className="mt-3 pt-3 border-t border-slate-100 space-y-2">
                  {res.steps.map((st, i) => (
                    <div key={i} className="flex items-start justify-between gap-3 text-xs bg-slate-50 p-2.5 rounded border border-slate-200">
                      <div className="flex items-start gap-2">
                        {st.status === 'ok' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-4 h-4 text-[#EC111A] shrink-0 mt-0.5" />
                        )}
                        <div>
                          <p className="font-semibold text-slate-900">{st.label}</p>
                          <p className="text-slate-600 mt-0.5">{st.detail}</p>
                        </div>
                      </div>
                      <SemanticTag
                        tone={st.status === 'ok' ? 'success' : 'danger'}
                        label={st.status === 'ok' ? 'Permitido' : 'Denegado'}
                      />
                    </div>
                  ))}
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate(res.targetSection);
                        onClose();
                      }}
                      className="text-xs font-semibold text-[#EC111A] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>Ver resultado en el módulo</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}

        <div className="p-3 bg-slate-50 border border-slate-200 rounded-md flex items-start gap-2 text-xs text-slate-600">
          <ShieldAlert className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
          <span>
            Todos los escenarios son repetibles. Puede reiniciar el entorno en cualquier momento desde el módulo <strong>Configuración</strong>.
          </span>
        </div>
      </div>
    </Modal>
  );
}
