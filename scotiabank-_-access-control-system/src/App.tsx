import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Bell,
  ClipboardCheck,
  FileBarChart2,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  PlayCircle,
  RefreshCw,
  SearchCheck,
  Settings,
  Shield,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, ApiError, formatDateTimeEs, setAuthToken, setUnauthorizedHandler } from './api/client';
import { DemoScenariosModal } from './components/DemoScenariosModal';
import { LoginView, type AuthSuccessPayload } from './components/LoginView';
import { AccessReviewModule } from './components/modules/AccessReviewModule';
import { ActivityLogModule } from './components/modules/ActivityLogModule';
import { AuditModule } from './components/modules/AuditModule';
import { ConfigModule } from './components/modules/ConfigModule';
import { DashboardModule } from './components/modules/DashboardModule';
import { RecordsModule } from './components/modules/RecordsModule';
import { ReportsModule } from './components/modules/ReportsModule';
import { RolesModule } from './components/modules/RolesModule';
import { SecurityModule } from './components/modules/SecurityModule';
import { UsersModule } from './components/modules/UsersModule';
import { ToastStack, UserAvatar, type FeedbackMessage } from './components/ui/Common';
import type {
  ActivityEvent,
  DashboardMetrics,
  NavSectionId,
  PermissionKey,
  PermissionMeta,
  RoleDefinition,
  RoleId,
  SecurityAlert,
  SystemConfig,
  UserPublic,
} from './types';

interface NavItem {
  id: NavSectionId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  requiredPermission: PermissionKey;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, requiredPermission: 'dashboard.view' },
  { id: 'records', label: 'Gestión de registros', icon: FolderKanban, requiredPermission: 'records.read' },
  { id: 'users', label: 'Gestión de usuarios', icon: Users, requiredPermission: 'users.read' },
  { id: 'roles', label: 'Roles y permisos', icon: Shield, requiredPermission: 'roles.read' },
  { id: 'activity', label: 'Registro de actividades', icon: Activity, requiredPermission: 'activity.read' },
  { id: 'audit', label: 'Auditoría', icon: SearchCheck, requiredPermission: 'audit.read' },
  { id: 'security', label: 'Seguridad y alertas', icon: ShieldAlert, requiredPermission: 'security.read' },
  { id: 'reviews', label: 'Revisión de accesos', icon: ClipboardCheck, requiredPermission: 'reviews.read' },
  { id: 'reports', label: 'Reportes', icon: FileBarChart2, requiredPermission: 'reports.generate' },
  { id: 'config', label: 'Configuración', icon: Settings, requiredPermission: 'config.manage' },
];

export default function App() {
  const [auth, setAuth] = useState<{
    user: UserPublic;
    permissions: PermissionKey[];
    roles: Record<RoleId, RoleDefinition>;
    permissionCatalog: PermissionMeta[];
    config: SystemConfig;
  } | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Dashboard / Header live state
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [recentActivity, setRecentActivity] = useState<ActivityEvent[]>([]);
  const [recentAlerts, setRecentAlerts] = useState<SecurityAlert[]>([]);
  const [dashboardLoading, setDashboardLoading] = useState(false);

  // Popovers & Modals
  const [notifOpen, setNotifOpen] = useState(false);
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [toasts, setToasts] = useState<FeedbackMessage[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);

  const notify = useCallback((type: FeedbackMessage['type'], title: string, detail?: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, type, title, detail }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 6500);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler((reason) => {
      setAuth(null);
      setSessionNotice(reason || 'Su sesión fue finalizada o revocada.');
      setActiveSection('dashboard');
    });
  }, []);

  const loadDashboard = useCallback(async () => {
    if (!auth) return;
    setDashboardLoading(true);
    try {
      const res = await apiFetch<{
        metrics: DashboardMetrics;
        recentActivity: ActivityEvent[];
        recentAlerts: SecurityAlert[];
      }>('/api/dashboard');
      setMetrics(res.metrics);
      setRecentActivity(res.recentActivity);
      setRecentAlerts(res.recentAlerts);
    } catch (err) {
      if (err instanceof ApiError && err.status !== 401) {
        notify('error', 'Error al actualizar métricas', err.message);
      }
    } finally {
      setDashboardLoading(false);
    }
  }, [auth, notify]);

  useEffect(() => {
    if (auth) {
      loadDashboard();
    }
  }, [auth, refreshKey, loadDashboard]);

  const handleAuthenticated = (payload: AuthSuccessPayload) => {
    setSessionNotice(null);
    setAuth({
      user: payload.user,
      permissions: payload.permissions,
      roles: payload.roles,
      permissionCatalog: payload.permissionCatalog,
      config: payload.config,
    });
    setActiveSection('dashboard');
    notify('success', `Bienvenido, ${payload.user.fullName}`, `Sesión iniciada con rol ${payload.roles[payload.user.role].name}.`);
  };

  const handleSessionSwitched = (payload: AuthSuccessPayload) => {
    setAuth({
      user: payload.user,
      permissions: payload.permissions,
      roles: payload.roles,
      permissionCatalog: payload.permissionCatalog,
      config: payload.config,
    });
    setRefreshKey((k) => k + 1);
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore if already invalidated
    }
    setAuthToken(null);
    setAuth(null);
    setSessionNotice(null);
    setActiveSection('dashboard');
  };

  const authorizedNav = useMemo(() => {
    if (!auth) return [];
    return NAV_ITEMS.filter((item) => auth.permissions.includes(item.requiredPermission));
  }, [auth]);

  const canNavigate = useCallback(
    (section: NavSectionId) => authorizedNav.some((n) => n.id === section),
    [authorizedNav]
  );

  // If current activeSection becomes unauthorized after a role switch, snap back to dashboard
  useEffect(() => {
    if (auth && !canNavigate(activeSection)) {
      setActiveSection('dashboard');
    }
  }, [auth, activeSection, canNavigate]);

  const triggerRefresh = useCallback(() => {
    setRefreshKey((k) => k + 1);
  }, []);

  if (!auth) {
    return (
      <>
        <LoginView onAuthenticated={handleAuthenticated} sessionNotice={sessionNotice} />
        <ToastStack messages={toasts} onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))} />
      </>
    );
  }

  const currentNavMeta = NAV_ITEMS.find((i) => i.id === activeSection) || NAV_ITEMS[0];
  const pendingAlertsCount = metrics?.pendingAlerts ?? recentAlerts.filter((a) => a.status === 'PENDIENTE').length;

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-900 flex">
      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Fixed Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-block w-2 h-5 bg-[#EC111A] rounded-xs shrink-0" aria-hidden="true" />
              <span className="font-display text-sm font-bold tracking-tight text-slate-900 truncate">
                SCOTIABANK
              </span>
            </div>
            <p className="text-[11px] font-medium text-slate-500 mt-0.5 pl-4 truncate">
              Access Control · Caso 4
            </p>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 rounded text-slate-500 hover:bg-slate-100 cursor-pointer"
            aria-label="Cerrar menú"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1" aria-label="Módulos del sistema">
          {authorizedNav.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveSection(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer text-left ${
                  active
                    ? 'bg-[#EC111A] text-white font-semibold'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-500'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Active Employee Summary at Bottom of Sidebar */}
        <div className="p-4 border-t border-slate-200 bg-slate-50/70">
          <div className="flex items-center gap-3">
            <UserAvatar name={auth.user.fullName} avatarUrl={auth.user.avatarUrl} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-900 truncate">{auth.user.fullName}</p>
              <p className="text-[11px] text-slate-500 truncate">
                {auth.roles[auth.user.role]?.name} · <span className="font-mono">{auth.user.username}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-3 w-full py-1.5 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
              aria-label="Abrir navegación"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold tracking-tight text-slate-900 truncate">
                SCOTIABANK | ACCESS CONTROL SYSTEM
              </h1>
              <p className="text-[11px] font-medium text-slate-500 truncate">
                PROTOTIPO ACADÉMICO – DATOS FICTICIOS.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setDemoModalOpen(true)}
              className="px-3.5 py-2 bg-[#EC111A] hover:bg-[#C80D15] text-white text-xs font-semibold rounded-md transition-colors inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <PlayCircle className="w-4 h-4" />
              <span>DEMOSTRAR CASO</span>
            </button>

            {/* Notifications Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                className="p-2 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100 relative cursor-pointer"
                aria-label="Notificaciones y alertas de seguridad"
              >
                <Bell className="w-4 h-4" />
                {pendingAlertsCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded bg-[#EC111A] text-white text-[10px] font-mono font-bold flex items-center justify-center">
                    {pendingAlertsCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-lg shadow-xl z-40 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                    <span className="text-xs font-bold text-slate-900">Alertas recientes</span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-200">
                    {recentAlerts.length === 0 ? (
                      <div className="p-4 text-xs text-slate-500 text-center">Sin alertas pendientes.</div>
                    ) : (
                      recentAlerts.map((al) => (
                        <div key={al.id} className="p-3 text-xs hover:bg-slate-50">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#B91C1C]">{al.severity}</span>
                            <span className="font-mono text-[11px] text-slate-400">
                              {formatDateTimeEs(al.timestamp)}
                            </span>
                          </div>
                          <p className="font-semibold text-slate-900 mt-1">{al.title}</p>
                          <p className="text-slate-600 mt-0.5 line-clamp-2">{al.description}</p>
                        </div>
                      ))
                    )}
                  </div>
                  {canNavigate('security') && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSection('security');
                        setNotifOpen(false);
                      }}
                      className="w-full py-2.5 text-xs font-semibold text-[#EC111A] bg-slate-50 hover:bg-slate-100 border-t border-slate-200 cursor-pointer"
                    >
                      Abrir centro de seguridad
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Active User Identity Chip (Clean unboxed text + avatar) */}
            <div className="hidden md:flex items-center gap-2.5 pl-2 border-l border-slate-200">
              <UserAvatar name={auth.user.fullName} avatarUrl={auth.user.avatarUrl} size="sm" />
              <div className="text-xs leading-tight">
                <p className="font-semibold text-slate-900">{auth.user.fullName}</p>
                <p className="text-[11px] text-slate-500">{auth.roles[auth.user.role]?.name}</p>
              </div>
            </div>
          </div>
        </header>

        {/* Sub-header Context Bar */}
        <div className="px-4 sm:px-6 pt-5 pb-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 no-print">
          <div>
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">{currentNavMeta.label}</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Sucursal: {auth.config.branchName} · Sesión autenticada como{' '}
              <span className="font-mono font-semibold text-slate-700">{auth.user.username}</span> (
              {auth.roles[auth.user.role]?.name})
            </p>
          </div>
          <button
            type="button"
            onClick={triggerRefresh}
            className="self-start sm:self-auto px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Actualizar</span>
          </button>
        </div>

        {/* Main Viewport */}
        <main className="flex-1 px-4 sm:px-6 py-4 max-w-[1440px] w-full">
          {activeSection === 'dashboard' && (
            <DashboardModule
              metrics={metrics}
              recentActivity={recentActivity}
              recentAlerts={recentAlerts}
              loading={dashboardLoading}
              onNavigate={setActiveSection}
              canNavigate={canNavigate}
            />
          )}

          {activeSection === 'users' && (
            <UsersModule
              key={`users-${refreshKey}`}
              currentUser={auth.user}
              permissions={auth.permissions}
              roles={auth.roles}
              permissionCatalog={auth.permissionCatalog}
              onNotify={notify}
              onDataChanged={triggerRefresh}
            />
          )}

          {activeSection === 'roles' && (
            <RolesModule
              key={`roles-${refreshKey}`}
              currentUser={auth.user}
              permissions={auth.permissions}
              roles={auth.roles}
              permissionCatalog={auth.permissionCatalog}
              onRolesUpdated={(nextRoles) => {
                setAuth((prev) =>
                  prev
                    ? {
                        ...prev,
                        roles: nextRoles,
                        permissions: nextRoles[prev.user.role].permissions,
                      }
                    : null
                );
                triggerRefresh();
              }}
              onNotify={notify}
            />
          )}

          {activeSection === 'records' && (
            <RecordsModule
              key={`records-${refreshKey}`}
              currentUser={auth.user}
              permissions={auth.permissions}
              roles={auth.roles}
              onNotify={notify}
              onDataChanged={triggerRefresh}
            />
          )}

          {activeSection === 'activity' && (
            <ActivityLogModule key={`activity-${refreshKey}`} roles={auth.roles} onNotify={notify} />
          )}

          {activeSection === 'audit' && (
            <AuditModule
              key={`audit-${refreshKey}`}
              permissions={auth.permissions}
              roles={auth.roles}
              onNotify={notify}
            />
          )}

          {activeSection === 'security' && (
            <SecurityModule
              key={`security-${refreshKey}`}
              permissions={auth.permissions}
              roles={auth.roles}
              onNotify={notify}
              onDataChanged={triggerRefresh}
            />
          )}

          {activeSection === 'reviews' && (
            <AccessReviewModule
              key={`reviews-${refreshKey}`}
              permissions={auth.permissions}
              roles={auth.roles}
              permissionCatalog={auth.permissionCatalog}
              onNotify={notify}
              onDataChanged={triggerRefresh}
            />
          )}

          {activeSection === 'reports' && (
            <ReportsModule key={`reports-${refreshKey}`} onNotify={notify} />
          )}

          {activeSection === 'config' && (
            <ConfigModule
              config={auth.config}
              permissions={auth.permissions}
              onConfigUpdated={(nextCfg) =>
                setAuth((prev) => (prev ? { ...prev, config: nextCfg } : null))
              }
              onResetComplete={handleSessionSwitched}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Demostrar Caso Interactive Modal */}
      <DemoScenariosModal
        open={demoModalOpen}
        onClose={() => setDemoModalOpen(false)}
        onSessionSwitched={handleSessionSwitched}
        onNavigate={setActiveSection}
        onDataChanged={triggerRefresh}
      />

      {/* Toast Feedback Stack */}
      <ToastStack
        messages={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
