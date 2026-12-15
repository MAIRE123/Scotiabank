import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  ArrowRight,
  Lock,
  ShieldAlert,
  UserCheck,
  Users,
  XOctagon,
} from 'lucide-react';
import type { ActivityEvent, DashboardMetrics, NavSectionId, SecurityAlert } from '../../types';
import { formatDateTimeEs } from '../../api/client';
import { SemanticTag } from '../ui/Common';

export function DashboardModule({
  metrics,
  recentActivity,
  recentAlerts,
  loading,
  onNavigate,
  canNavigate,
}: {
  metrics: DashboardMetrics | null;
  recentActivity: ActivityEvent[];
  recentAlerts: SecurityAlert[];
  loading: boolean;
  onNavigate: (section: NavSectionId) => void;
  canNavigate: (section: NavSectionId) => boolean;
}) {
  if (loading && !metrics) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-lg animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-72 bg-white border border-slate-200 rounded-lg animate-pulse" />
          <div className="h-72 bg-white border border-slate-200 rounded-lg animate-pulse" />
        </div>
      </div>
    );
  }

  if (!metrics) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-sm text-slate-600">
        No se pudieron cargar las métricas del panel.
      </div>
    );
  }

  const statCards = [
    { label: 'Total de empleados', value: metrics.totalEmployees, icon: Users, tone: 'text-slate-900' },
    { label: 'Usuarios activos', value: metrics.activeUsers, icon: UserCheck, tone: 'text-emerald-700' },
    { label: 'Usuarios bloqueados', value: metrics.blockedUsers, icon: Lock, tone: 'text-[#EC111A]' },
    { label: 'Operaciones hoy', value: metrics.operationsToday, icon: Activity, tone: 'text-slate-900' },
    { label: 'Accesos denegados', value: metrics.deniedAttempts, icon: XOctagon, tone: 'text-[#EC111A]' },
    { label: 'Alertas pendientes', value: metrics.pendingAlerts, icon: ShieldAlert, tone: 'text-amber-700' },
  ];

  return (
    <div className="space-y-6">
      {/* 6 KPI Stat Cards */}
      <section aria-label="Indicadores principales">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          {statCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-500">{card.label}</span>
                  <Icon className="w-4 h-4 text-slate-400 shrink-0" />
                </div>
                <p className={`text-2xl font-bold font-mono tabular-nums mt-2 ${card.tone}`}>
                  {card.value}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4 Interactive Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6" aria-label="Gráficos operativos">
        {/* Chart 1: Actividades por día */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900">Actividades por día (últimos 7 días)</h3>
            <p className="text-xs text-slate-500 mt-0.5">Comparativa de operaciones exitosas y denegadas</p>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.activitiesByDay} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E2E8F0',
                    borderRadius: '6px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="exitosas" name="Exitosas" fill="#15803D" radius={[3, 3, 0, 0]} />
                <Bar dataKey="denegadas" name="Denegadas" fill="#EC111A" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Operaciones permitidas y rechazadas */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900">Operaciones permitidas vs. rechazadas</h3>
            <p className="text-xs text-slate-500 mt-0.5">Efectividad del control de acceso basado en roles</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 items-center gap-4 h-60">
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={metrics.allowedVsDenied}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={76}
                    paddingAngle={3}
                  >
                    {metrics.allowedVsDenied.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#FFFFFF',
                      borderColor: '#E2E8F0',
                      borderRadius: '6px',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-3 pr-2">
              {metrics.allowedVsDenied.map((item) => {
                const total = metrics.allowedVsDenied.reduce((acc, x) => acc + x.value, 0) || 1;
                const pct = Math.round((item.value / total) * 100);
                return (
                  <div key={item.name} className="border border-slate-200 rounded-md p-3">
                    <div className="flex items-center justify-between text-xs text-slate-600">
                      <span className="font-medium">{item.name}</span>
                      <span className="font-mono font-semibold text-slate-900">{pct}%</span>
                    </div>
                    <p className="text-lg font-bold font-mono tabular-nums mt-1" style={{ color: item.color }}>
                      {item.value} eventos
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Chart 3: Usuarios con más actividad */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900">Usuarios con más actividad</h3>
            <p className="text-xs text-slate-500 mt-0.5">Trazabilidad individual por empleado</p>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={metrics.topActiveUsers}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 20, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis
                  type="category"
                  dataKey="username"
                  width={90}
                  tick={{ fontSize: 12, fill: '#0F172A' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value) => [`${value} acciones`, 'Actividad']}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E2E8F0',
                    borderRadius: '6px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name="Acciones" fill="#1E293B" radius={[0, 3, 3, 0]} barSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 4: Distribución de usuarios por rol */}
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-slate-900">Distribución de usuarios por rol</h3>
            <p className="text-xs text-slate-500 mt-0.5">Segregación de cuentas según nivel de privilegio</p>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.usersByRole} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="role" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(value) => [`${value} empleados`, 'Asignados']}
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E2E8F0',
                    borderRadius: '6px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name="Empleados" radius={[3, 3, 0, 0]} barSize={34}>
                  {metrics.usersByRole.map((entry) => (
                    <Cell key={entry.role} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Actividad Reciente + Alertas de Seguridad */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* ACTIVIDAD RECIENTE */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Actividad reciente</h3>
              <p className="text-xs text-slate-500 mt-0.5">Últimas operaciones registradas en la sucursal</p>
            </div>
            {canNavigate('activity') && (
              <button
                type="button"
                onClick={() => onNavigate('activity')}
                className="text-xs font-semibold text-[#EC111A] hover:underline flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <span>Ver bitácora</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Usuario</th>
                  <th className="py-2.5 px-4">Acción</th>
                  <th className="py-2.5 px-4">Fecha</th>
                  <th className="py-2.5 px-4">Hora</th>
                  <th className="py-2.5 px-4">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {recentActivity.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-slate-900">{ev.userFullName}</div>
                      <div className="font-mono text-slate-500">{ev.username}</div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">
                      <div className="font-medium text-slate-900">{ev.action}</div>
                      <div className="text-slate-500 truncate max-w-[210px]">{ev.targetRecord}</div>
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">{ev.date}</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600 whitespace-nowrap">{ev.time}</td>
                    <td className="py-2.5 px-4">
                      <SemanticTag
                        tone={ev.result === 'EXITOSO' ? 'success' : ev.result === 'DENEGADO' ? 'danger' : 'warning'}
                        label={ev.result === 'EXITOSO' ? 'Exitoso' : ev.result === 'DENEGADO' ? 'Denegado' : 'Advertencia'}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* ALERTAS DE SEGURIDAD */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Alertas de seguridad</h3>
              <p className="text-xs text-slate-500 mt-0.5">Eventos de riesgo y rechazos recientes</p>
            </div>
            {canNavigate('security') && (
              <button
                type="button"
                onClick={() => onNavigate('security')}
                className="text-xs font-semibold text-[#EC111A] hover:underline flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <span>Ir a seguridad</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="divide-y divide-slate-200">
            {recentAlerts.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">Sin alertas registradas.</div>
            ) : (
              recentAlerts.map((alert) => {
                const tone =
                  alert.severity === 'CRITICO' || alert.severity === 'ALTO'
                    ? 'danger'
                    : alert.severity === 'ADVERTENCIA'
                    ? 'warning'
                    : 'info';
                const label =
                  alert.severity === 'CRITICO'
                    ? 'Crítico'
                    : alert.severity === 'ALTO'
                    ? 'Alto'
                    : alert.severity === 'ADVERTENCIA'
                    ? 'Advertencia'
                    : 'Informativo';

                return (
                  <div key={alert.id} className="p-4 hover:bg-slate-50">
                    <div className="flex items-center justify-between gap-2">
                      <SemanticTag tone={tone} label={label} icon="shield" />
                      <span className="text-xs font-mono text-slate-500">
                        {formatDateTimeEs(alert.timestamp)}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900 mt-2">{alert.title}</p>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">{alert.description}</p>
                    <div className="mt-2 text-xs text-slate-500 flex items-center gap-2">
                      <span>Usuario: <strong className="font-mono text-slate-700">{alert.username}</strong></span>
                      <span aria-hidden="true">·</span>
                      <span>Estado: {alert.status}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
