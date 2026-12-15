import React, { useEffect, useMemo, useState } from 'react';
import { Lock, Search } from 'lucide-react';
import { apiFetch, ApiError } from '../../api/client';
import type { ActivityEvent, RoleDefinition, RoleId } from '../../types';
import { SemanticTag } from '../ui/Common';

export function ActivityLogModule({
  roles,
  onNotify,
}: {
  roles: Record<RoleId, RoleDefinition>;
  onNotify: (type: 'success' | 'error' | 'warning' | 'info', title: string, detail?: string) => void;
}) {
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [userFilter, setUserFilter] = useState('ALL');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [moduleFilter, setModuleFilter] = useState('ALL');
  const [resultFilter, setResultFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState('');

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const res = await apiFetch<{ events: ActivityEvent[] }>('/api/activity');
        setEvents(res.events);
      } catch (err) {
        if (err instanceof ApiError) {
          onNotify('error', 'No se pudo cargar la bitácora', err.message);
        }
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const uniqueUsers = useMemo(() => Array.from(new Set(events.map((e) => e.username))).sort(), [events]);
  const uniqueActions = useMemo(() => Array.from(new Set(events.map((e) => e.action))).sort(), [events]);
  const uniqueModules = useMemo(() => Array.from(new Set(events.map((e) => e.module))).sort(), [events]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((e) => {
      if (userFilter !== 'ALL' && e.username !== userFilter) return false;
      if (actionFilter !== 'ALL' && e.action !== actionFilter) return false;
      if (moduleFilter !== 'ALL' && e.module !== moduleFilter) return false;
      if (resultFilter !== 'ALL' && e.result !== resultFilter) return false;
      if (dateFilter && e.date !== dateFilter) return false;
      if (q) {
        const hay = `${e.eventCode} ${e.username} ${e.userFullName} ${e.action} ${e.module} ${e.targetRecord} ${e.description} ${e.ipAddress}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [events, search, userFilter, actionFilter, moduleFilter, resultFilter, dateFilter]);

  return (
    <div className="space-y-5">
      {/* Immutability Notice */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3 text-xs text-slate-700">
          <Lock className="w-4 h-4 text-slate-500 mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold text-slate-900">Registro de solo lectura protegido contra alteraciones (Activity Log)</p>
            <p className="text-slate-500 mt-0.5">
              Cada evento incorpora firma encadenada de integridad en servidor. No existen controles de edición ni eliminación desde la interfaz.
            </p>
          </div>
        </div>
        <span className="font-mono text-xs text-slate-600 whitespace-nowrap">
          {filtered.length} de {events.length} eventos
        </span>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar evento, IP, descripción..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md"
          />
        </div>
        <select value={userFilter} onChange={(e) => setUserFilter(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white" aria-label="Filtrar por usuario">
          <option value="ALL">Todos los usuarios</option>
          {uniqueUsers.map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
        <select value={actionFilter} onChange={(e) => setActionFilter(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white" aria-label="Filtrar por acción">
          <option value="ALL">Todas las acciones</option>
          {uniqueActions.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <select value={moduleFilter} onChange={(e) => setModuleFilter(e.target.value)} className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white" aria-label="Filtrar por módulo">
          <option value="ALL">Todos los módulos</option>
          {uniqueModules.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <div className="flex gap-2">
          <select value={resultFilter} onChange={(e) => setResultFilter(e.target.value)} className="flex-1 px-2.5 py-2 text-sm border border-slate-300 rounded-md bg-white" aria-label="Filtrar por resultado">
            <option value="ALL">Resultado</option>
            <option value="EXITOSO">Exitoso</option>
            <option value="DENEGADO">Denegado</option>
          </select>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="px-2 py-2 text-xs border border-slate-300 rounded-md bg-white"
            aria-label="Filtrar por fecha"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-3">ID Evento</th>
                <th className="py-3 px-3">Usuario</th>
                <th className="py-3 px-3">Rol</th>
                <th className="py-3 px-3">Acción</th>
                <th className="py-3 px-3">Módulo</th>
                <th className="py-3 px-3">Registro afectado</th>
                <th className="py-3 px-3">Fecha</th>
                <th className="py-3 px-3">Hora</th>
                <th className="py-3 px-3">IP Ficticia</th>
                <th className="py-3 px-3">Resultado</th>
                <th className="py-3 px-3">Descripción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-slate-500">Cargando bitácora...</td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-slate-500">Sin registros para los filtros seleccionados.</td>
                </tr>
              ) : (
                filtered.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">{ev.eventCode}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900">{ev.username}</div>
                      <div className="text-slate-500 whitespace-nowrap">{ev.userFullName}</div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-slate-700">{roles[ev.role]?.name || ev.role}</td>
                    <td className="py-2.5 px-3 font-medium text-slate-900 whitespace-nowrap">{ev.action}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-slate-600">{ev.module}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-800 whitespace-nowrap">{ev.targetRecord}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">{ev.date}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">{ev.time}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">{ev.ipAddress}</td>
                    <td className="py-2.5 px-3">
                      <SemanticTag
                        tone={ev.result === 'EXITOSO' ? 'success' : ev.result === 'DENEGADO' ? 'danger' : 'warning'}
                        label={ev.result === 'EXITOSO' ? 'Exitoso' : ev.result === 'DENEGADO' ? 'Denegado' : 'Advertencia'}
                      />
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 min-w-[240px]">{ev.description}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
