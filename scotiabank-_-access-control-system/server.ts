import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import type {
  ApprovalRequest,
  BankRecord,
  DashboardMetrics,
  PermissionKey,
  ReviewCycle,
  ReviewStatus,
  RoleId,
  UserStatus,
} from './src/types.ts';
import { PERMISSION_CATALOG } from './server/seed.ts';
import {
  generateOtpCode,
  generateSessionToken,
  hashPassword,
  sanitizeUser,
  verifyPassword,
  type StoredUser,
} from './server/security.ts';
import { store, type SessionRecord } from './server/store.ts';

interface AuthedRequest extends Request {
  authUser?: StoredUser;
  authSession?: SessionRecord;
  clientIp?: string;
}

const VALID_ROLES: RoleId[] = ['GERENTE', 'SUPERVISOR', 'CAJERO', 'AUDITOR', 'ADMIN_TECNICO'];
const VALID_CATEGORIES: BankRecord['category'][] = [
  'Cuenta Corriente',
  'Préstamo Hipotecario',
  'Transferencia Corporativa',
  'Línea de Crédito',
  'Custodia Valores',
];

function resolveSimulatedIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || '10.24.18.150';
}

function getUserPermissions(role: RoleId): PermissionKey[] {
  const roleDef = store.getState().roles[role];
  return roleDef ? roleDef.permissions : [];
}

function authenticate(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesión no autenticada. Inicie sesión para continuar.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const session = store.getSessionByToken(token);
  if (!session) {
    res.status(401).json({ error: 'Su sesión ha expirado o fue revocada por seguridad.' });
    return;
  }
  const user = store.getState().users.find((u) => u.id === session.userId);
  if (!user || user.status !== 'ACTIVO') {
    store.revokeSessionByToken(token);
    res.status(403).json({ error: 'Cuenta bloqueada o inactiva. Acceso revocado.' });
    return;
  }
  req.authUser = user;
  req.authSession = session;
  req.clientIp = resolveSimulatedIp(req);
  next();
}

function requirePermission(permission: PermissionKey, actionLabel: string, moduleName: string) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const user = req.authUser;
    if (!user) {
      res.status(401).json({ error: 'Sesión requerida.' });
      return;
    }
    const perms = getUserPermissions(user.role);
    if (!perms.includes(permission)) {
      const ip = req.clientIp || '10.24.18.150';
      const target = typeof req.params.id === 'string' ? req.params.id : moduleName;
      store.appendActivity({
        userId: user.id,
        username: user.username,
        userFullName: user.fullName,
        role: user.role,
        action: actionLabel,
        module: moduleName,
        targetRecord: target,
        ipAddress: ip,
        result: 'DENEGADO',
        description: `Acceso denegado a ${user.fullName} (${user.username}, rol ${user.role}): no posee permiso ${permission}.`,
      });
      store.addAlert({
        title: `Operación no autorizada: ${actionLabel}`,
        description: `El usuario ${user.fullName} (${user.username}) con rol ${user.role} intentó ejecutar "${actionLabel}" sin autorización.`,
        severity: 'ALTO',
        category: 'ACCESO_DENEGADO',
        username: user.username,
        userFullName: user.fullName,
        ipAddress: ip,
      });
      res.status(403).json({
        error: `Acceso denegado. Su rol (${store.getState().roles[user.role]?.name || user.role}) no tiene permiso para: ${actionLabel}.`,
        deniedUser: user.fullName,
        deniedUsername: user.username,
        requiredPermission: permission,
      });
      return;
    }
    next();
  };
}

function createSessionForUser(user: StoredUser, ipAddress: string, deviceLabel: string): { token: string; session: SessionRecord } {
  const token = generateSessionToken();
  const now = new Date().toISOString();
  const session: SessionRecord = {
    id: `ses-${crypto.randomUUID().slice(0, 8)}`,
    token,
    userId: user.id,
    username: user.username,
    userFullName: user.fullName,
    role: user.role,
    ipAddress,
    deviceLabel,
    createdAt: now,
    lastActivity: now,
    mfaVerified: true,
  };
  store.addSession(session);
  user.lastAccess = now;
  user.failedAttempts = 0;
  store.save();
  return { token, session };
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, mode: 'academic-prototype' });
  });

  // 1. Authentication & MFA
  app.post('/api/auth/login', (req, res) => {
    const { username, password, deviceLabel } = req.body as {
      username?: string;
      password?: string;
      deviceLabel?: string;
    };
    const ip = resolveSimulatedIp(req);
    const cleanUser = typeof username === 'string' ? username.trim() : '';
    const cleanPass = typeof password === 'string' ? password : '';

    if (!cleanUser || !cleanPass) {
      res.status(400).json({ error: 'Debe ingresar usuario y contraseña.' });
      return;
    }

    const state = store.getState();
    const user = state.users.find((u) => u.username.toLowerCase() === cleanUser.toLowerCase());
    if (!user) {
      res.status(401).json({ error: 'Credenciales inválidas. Verifique su usuario y contraseña.' });
      return;
    }

    if (user.status === 'BLOQUEADO') {
      store.appendActivity({
        userId: user.id,
        username: user.username,
        userFullName: user.fullName,
        role: user.role,
        action: 'Intento de acceso en cuenta bloqueada',
        module: 'Autenticación',
        targetRecord: user.username,
        ipAddress: ip,
        result: 'DENEGADO',
        description: `Intento de inicio de sesión rechazado porque la cuenta ${user.username} está bloqueada.`,
      });
      res.status(403).json({
        error: 'Cuenta bloqueada por seguridad. Contacte al Gerente o Administrador Técnico para desbloquearla.',
        status: 'BLOQUEADO',
      });
      return;
    }

    if (user.status === 'INACTIVO') {
      res.status(403).json({
        error: 'Cuenta desactivada. No puede iniciar sesión.',
        status: 'INACTIVO',
      });
      return;
    }

    const passwordOk = verifyPassword(cleanPass, user.passwordHash);
    if (!passwordOk) {
      user.failedAttempts += 1;
      const maxAttempts = state.config.maxFailedAttempts || 5;

      if (user.failedAttempts >= maxAttempts) {
        user.status = 'BLOQUEADO';
        store.revokeUserSessions(user.id);
        store.save();

        store.appendActivity({
          userId: user.id,
          username: user.username,
          userFullName: user.fullName,
          role: user.role,
          action: 'Bloqueo automático de cuenta',
          module: 'Seguridad',
          targetRecord: user.username,
          ipAddress: ip,
          result: 'DENEGADO',
          description: `Cuenta ${user.username} bloqueada automáticamente tras ${user.failedAttempts} intentos fallidos consecutivos.`,
        });

        store.addAlert({
          title: 'Cuenta bloqueada por múltiples fallos de acceso',
          description: `La cuenta ${user.fullName} (${user.username}) alcanzó ${user.failedAttempts} intentos fallidos consecutivos y fue bloqueada.`,
          severity: 'CRITICO',
          category: 'CUENTA_BLOQUEADA',
          username: user.username,
          userFullName: user.fullName,
          ipAddress: ip,
        });

        res.status(403).json({
          error: `Cuenta bloqueada automáticamente tras ${maxAttempts} intentos fallidos consecutivos.`,
          locked: true,
        });
        return;
      }

      store.save();
      store.appendActivity({
        userId: user.id,
        username: user.username,
        userFullName: user.fullName,
        role: user.role,
        action: 'Intento de inicio de sesión fallido',
        module: 'Autenticación',
        targetRecord: user.username,
        ipAddress: ip,
        result: 'DENEGADO',
        description: `Contraseña incorrecta para ${user.username} (intento ${user.failedAttempts} de ${maxAttempts}).`,
      });

      if (user.failedAttempts >= 3) {
        store.addAlert({
          title: 'Intentos fallidos reiterados de acceso',
          description: `Se detectaron ${user.failedAttempts} intentos fallidos en la cuenta ${user.username}.`,
          severity: 'ADVERTENCIA',
          category: 'AUTENTICACION',
          username: user.username,
          userFullName: user.fullName,
          ipAddress: ip,
        });
      }

      res.status(401).json({
        error: `Contraseña incorrecta. Intento ${user.failedAttempts} de ${maxAttempts} antes del bloqueo.`,
        attemptsRemaining: maxAttempts - user.failedAttempts,
      });
      return;
    }

    const safeDevice = typeof deviceLabel === 'string' && deviceLabel.trim() ? deviceLabel.trim() : 'Navegador Web Sucursal';

    if (state.config.mfaRequired && user.mfaEnabled) {
      const challengeId = `mfa-${crypto.randomUUID()}`;
      const otpCode = generateOtpCode();
      store.createMfaChallenge({
        challengeId,
        userId: user.id,
        username: user.username,
        otpCode,
        expiresAt: Date.now() + 5 * 60 * 1000,
        ipAddress: ip,
        deviceLabel: safeDevice,
      });

      res.json({
        mfaRequired: true,
        challengeId,
        simulatedOtpPreview: otpCode,
        user: sanitizeUser(user),
      });
      return;
    }

    const { token } = createSessionForUser(user, ip, safeDevice);
    store.appendActivity({
      userId: user.id,
      username: user.username,
      userFullName: user.fullName,
      role: user.role,
      action: 'Inicio de sesión',
      module: 'Autenticación',
      targetRecord: 'Sesión directa',
      ipAddress: ip,
      result: 'EXITOSO',
      description: `${user.username} inició sesión correctamente.`,
    });

    res.json({
      mfaRequired: false,
      token,
      user: sanitizeUser(user),
      permissions: getUserPermissions(user.role),
      roles: state.roles,
      permissionCatalog: PERMISSION_CATALOG,
      config: state.config,
    });
  });

  app.post('/api/auth/verify-mfa', (req, res) => {
    const { challengeId, code } = req.body as { challengeId?: string; code?: string };
    const ip = resolveSimulatedIp(req);

    if (!challengeId || !code) {
      res.status(400).json({ error: 'Debe ingresar el código de verificación MFA.' });
      return;
    }

    const challenge = store.consumeMfaChallenge(challengeId);
    if (!challenge) {
      res.status(401).json({ error: 'El desafío MFA ha expirado o es inválido. Inicie sesión nuevamente.' });
      return;
    }

    if (challenge.otpCode !== code.trim()) {
      const user = store.getState().users.find((u) => u.id === challenge.userId);
      if (user) {
        store.appendActivity({
          userId: user.id,
          username: user.username,
          userFullName: user.fullName,
          role: user.role,
          action: 'Verificación MFA fallida',
          module: 'Autenticación',
          targetRecord: user.username,
          ipAddress: ip,
          result: 'DENEGADO',
          description: `Código MFA incorrecto ingresado para ${user.username}.`,
        });
      }
      res.status(401).json({ error: 'Código MFA incorrecto. Verifique los 6 dígitos mostrados en la simulación.' });
      return;
    }

    store.deleteMfaChallenge(challengeId);
    const state = store.getState();
    const user = state.users.find((u) => u.id === challenge.userId);
    if (!user || user.status !== 'ACTIVO') {
      res.status(403).json({ error: 'La cuenta no está activa.' });
      return;
    }

    const { token } = createSessionForUser(user, challenge.ipAddress, challenge.deviceLabel);
    store.appendActivity({
      userId: user.id,
      username: user.username,
      userFullName: user.fullName,
      role: user.role,
      action: 'Inicio de sesión',
      module: 'Autenticación',
      targetRecord: 'MFA Verificado',
      ipAddress: challenge.ipAddress,
      result: 'EXITOSO',
      description: `${user.username} completó la autenticación multifactor simulada y abrió sesión.`,
    });

    res.json({
      token,
      user: sanitizeUser(user),
      permissions: getUserPermissions(user.role),
      roles: state.roles,
      permissionCatalog: PERMISSION_CATALOG,
      config: state.config,
    });
  });

  app.post('/api/auth/logout', authenticate, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const session = req.authSession!;
    store.revokeSessionByToken(session.token);
    store.appendActivity({
      userId: user.id,
      username: user.username,
      userFullName: user.fullName,
      role: user.role,
      action: 'Cierre de sesión',
      module: 'Autenticación',
      targetRecord: session.id,
      ipAddress: req.clientIp || '10.24.18.150',
      result: 'EXITOSO',
      description: `${user.username} cerró su sesión de manera segura.`,
    });
    res.json({ ok: true });
  });

  app.get('/api/auth/me', authenticate, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const state = store.getState();
    res.json({
      user: sanitizeUser(user),
      permissions: getUserPermissions(user.role),
      roles: state.roles,
      permissionCatalog: PERMISSION_CATALOG,
      config: state.config,
    });
  });

  // Demo account switcher for the academic "Demostrar Caso" runner (creates a real server session for the chosen demo user)
  app.post('/api/auth/demo-switch', authenticate, (req: AuthedRequest, res) => {
    const { username } = req.body as { username?: string };
    const allowedDemoUsernames = ['CMendez', 'LRodriguez', 'PSanchez', 'AMartinez', 'JRamirez'];
    if (!username || !allowedDemoUsernames.includes(username)) {
      res.status(400).json({ error: 'Cuenta de demostración no válida.' });
      return;
    }
    const state = store.getState();
    const target = state.users.find((u) => u.username === username);
    if (!target) {
      res.status(404).json({ error: 'Usuario de demostración no encontrado.' });
      return;
    }
    if (target.status !== 'ACTIVO') {
      target.status = 'ACTIVO';
      target.failedAttempts = 0;
    }
    const ip = req.clientIp || '10.24.18.199';
    const { token } = createSessionForUser(target, ip, 'Consola de Escenarios Caso 4');
    store.appendActivity({
      userId: target.id,
      username: target.username,
      userFullName: target.fullName,
      role: target.role,
      action: 'Inicio de sesión',
      module: 'Escenario de Demostración',
      targetRecord: target.username,
      ipAddress: ip,
      result: 'EXITOSO',
      description: `Cambio de sesión autenticada para demostración académica como ${target.fullName} (${target.username}).`,
    });

    res.json({
      token,
      user: sanitizeUser(target),
      permissions: getUserPermissions(target.role),
      roles: state.roles,
      permissionCatalog: PERMISSION_CATALOG,
      config: state.config,
    });
  });

  // 2. Dashboard Metrics
  app.get('/api/dashboard', authenticate, (req: AuthedRequest, res) => {
    const state = store.getState();
    const todayStr = new Date().toISOString().slice(0, 10);
    const totalEmployees = state.users.length;
    const activeUsers = state.users.filter((u) => u.status === 'ACTIVO').length;
    const blockedUsers = state.users.filter((u) => u.status === 'BLOQUEADO').length;
    const operationsToday = state.activityLogs.filter((e) => e.date === todayStr).length;
    const deniedAttempts = state.activityLogs.filter((e) => e.result === 'DENEGADO').length;
    const pendingAlerts = state.alerts.filter((a) => a.status === 'PENDIENTE').length;

    // Activities by day (last 7 days)
    const dayMap = new Map<string, { day: string; exitosas: number; denegadas: number }>();
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const isoDate = d.toISOString().slice(0, 10);
      const shortLabel = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
      dayMap.set(isoDate, { day: shortLabel, exitosas: 0, denegadas: 0 });
    }
    for (const ev of state.activityLogs) {
      const bucket = dayMap.get(ev.date);
      if (bucket) {
        if (ev.result === 'DENEGADO') bucket.denegadas += 1;
        else bucket.exitosas += 1;
      }
    }

    const totalExitosas = state.activityLogs.filter((e) => e.result === 'EXITOSO').length;
    const totalDenegadas = state.activityLogs.filter((e) => e.result === 'DENEGADO').length;

    const userActivityCounts = new Map<string, { username: string; fullName: string; count: number }>();
    for (const ev of state.activityLogs) {
      const existing = userActivityCounts.get(ev.username) || {
        username: ev.username,
        fullName: ev.userFullName,
        count: 0,
      };
      existing.count += 1;
      userActivityCounts.set(ev.username, existing);
    }

    const roleColors: Record<RoleId, string> = {
      GERENTE: '#EC111A',
      SUPERVISOR: '#1E293B',
      CAJERO: '#475569',
      AUDITOR: '#0F766E',
      ADMIN_TECNICO: '#B45309',
    };

    const roleCounts = VALID_ROLES.map((r) => ({
      role: state.roles[r].name,
      count: state.users.filter((u) => u.role === r).length,
      color: roleColors[r],
    })).filter((r) => r.count > 0);

    const metrics: DashboardMetrics = {
      totalEmployees,
      activeUsers,
      blockedUsers,
      operationsToday,
      deniedAttempts,
      pendingAlerts,
      activitiesByDay: Array.from(dayMap.values()),
      allowedVsDenied: [
        { name: 'Permitidas', value: totalExitosas, color: '#15803D' },
        { name: 'Rechazadas', value: totalDenegadas, color: '#EC111A' },
      ],
      topActiveUsers: Array.from(userActivityCounts.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 6),
      usersByRole: roleCounts,
    };

    const recentActivity = [...state.activityLogs].reverse().slice(0, 8);
    const recentAlerts = state.alerts.slice(0, 5);

    res.json({
      metrics,
      recentActivity,
      recentAlerts,
    });
  });

  // 3. Users Management
  app.get('/api/users', authenticate, requirePermission('users.read', 'Consulta de usuarios', 'Gestión de Usuarios'), (_req, res) => {
    const users = store.getState().users.map(sanitizeUser);
    res.json({ users });
  });

  app.post('/api/users', authenticate, requirePermission('users.manage', 'Creación de usuario', 'Gestión de Usuarios'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const ip = req.clientIp || '10.24.18.150';
    const { fullName, username, email, department, position, role, status, tempPassword } = req.body as {
      fullName?: string;
      username?: string;
      email?: string;
      department?: string;
      position?: string;
      role?: RoleId;
      status?: UserStatus;
      tempPassword?: string;
    };

    if (!fullName?.trim() || !username?.trim() || !email?.trim() || !department?.trim() || !position?.trim() || !tempPassword) {
      res.status(400).json({ error: 'Todos los campos obligatorios deben estar completos.' });
      return;
    }

    if (!role || !VALID_ROLES.includes(role)) {
      res.status(400).json({ error: 'El rol seleccionado no es válido.' });
      return;
    }

    if (tempPassword.length < 6) {
      res.status(400).json({ error: 'La contraseña temporal debe tener al menos 6 caracteres.' });
      return;
    }

    const state = store.getState();
    const cleanUsername = username.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (state.users.some((u) => u.username.toLowerCase() === cleanUsername.toLowerCase())) {
      res.status(409).json({ error: `El nombre de usuario "${cleanUsername}" ya existe. Cada empleado debe tener una cuenta individual.` });
      return;
    }

    if (state.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      res.status(409).json({ error: `El correo "${cleanEmail}" ya está asignado a otro empleado.` });
      return;
    }

    const finalStatus: UserStatus = status === 'INACTIVO' || status === 'BLOQUEADO' ? status : 'ACTIVO';
    const newUser: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      fullName: fullName.trim(),
      username: cleanUsername,
      email: cleanEmail,
      department: department.trim(),
      position: position.trim(),
      role,
      status: finalStatus,
      avatarUrl: '',
      passwordHash: hashPassword(tempPassword),
      lastAccess: null,
      failedAttempts: 0,
      createdAt: new Date().toISOString(),
      mfaEnabled: true,
    };

    state.users.push(newUser);

    const rolePerms = state.roles[role]?.permissions || [];
    state.reviews.unshift({
      id: `rev-${crypto.randomUUID().slice(0, 8)}`,
      userId: newUser.id,
      username: newUser.username,
      userFullName: newUser.fullName,
      department: newUser.department,
      role: newUser.role,
      permissionsCount: rolePerms.length,
      permissionsSnapshot: [...rolePerms],
      cycle: 'EXTRAORDINARIA',
      lastReviewAt: null,
      reviewerUsername: null,
      reviewerName: null,
      status: 'PENDIENTE',
      observations: 'Alta reciente de usuario individual; pendiente primera verificación de acceso.',
    });

    store.save();

    store.appendActivity({
      userId: actor.id,
      username: actor.username,
      userFullName: actor.fullName,
      role: actor.role,
      action: 'Gestión de usuarios',
      module: 'Gestión de Usuarios',
      targetRecord: newUser.username,
      ipAddress: ip,
      result: 'EXITOSO',
      description: `${actor.username} creó la cuenta individual ${newUser.username} (${newUser.fullName}) con rol ${role}.`,
      beforeValue: null,
      afterValue: { username: newUser.username, role: newUser.role, department: newUser.department, status: newUser.status },
    });

    res.status(201).json({ user: sanitizeUser(newUser) });
  });

  app.patch('/api/users/:id', authenticate, requirePermission('users.manage', 'Edición de usuario', 'Gestión de Usuarios'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const ip = req.clientIp || '10.24.18.150';
    const state = store.getState();
    const target = state.users.find((u) => u.id === req.params.id);

    if (!target) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }

    const { fullName, email, department, position, role } = req.body as {
      fullName?: string;
      email?: string;
      department?: string;
      position?: string;
      role?: RoleId;
    };

    if (target.id === actor.id && role && role !== target.role) {
      res.status(403).json({ error: 'No puede modificar su propio rol por principio de separación de funciones.' });
      return;
    }

    const beforeValue = {
      fullName: target.fullName,
      email: target.email,
      department: target.department,
      position: target.position,
      role: target.role,
    };

    if (fullName?.trim()) target.fullName = fullName.trim();
    if (email?.trim()) target.email = email.trim().toLowerCase();
    if (department?.trim()) target.department = department.trim();
    if (position?.trim()) target.position = position.trim();
    if (role && VALID_ROLES.includes(role)) target.role = role;

    store.save();

    const afterValue = {
      fullName: target.fullName,
      email: target.email,
      department: target.department,
      position: target.position,
      role: target.role,
    };

    store.appendActivity({
      userId: actor.id,
      username: actor.username,
      userFullName: actor.fullName,
      role: actor.role,
      action: 'Edición de usuario',
      module: 'Gestión de Usuarios',
      targetRecord: target.username,
      ipAddress: ip,
      result: 'EXITOSO',
      description: `${actor.username} actualizó los datos o rol del empleado ${target.username}.`,
      beforeValue,
      afterValue,
    });

    res.json({ user: sanitizeUser(target) });
  });

  app.post('/api/users/:id/status', authenticate, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const perms = getUserPermissions(actor.role);
    if (!perms.includes('users.manage') && !perms.includes('security.manage_sessions')) {
      requirePermission('users.manage', 'Cambio de estado de usuario', 'Gestión de Usuarios')(req, res, () => {});
      return;
    }

    const ip = req.clientIp || '10.24.18.150';
    const state = store.getState();
    const target = state.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }

    const { status } = req.body as { status?: UserStatus };
    if (!status || !['ACTIVO', 'BLOQUEADO', 'INACTIVO'].includes(status)) {
      res.status(400).json({ error: 'Estado no válido.' });
      return;
    }

    if (target.id === actor.id && status !== 'ACTIVO') {
      res.status(403).json({ error: 'No puede bloquear o desactivar su propia cuenta activa.' });
      return;
    }

    const previousStatus = target.status;
    target.status = status;
    let revokedCount = 0;

    if (status === 'BLOQUEADO' || status === 'INACTIVO') {
      revokedCount = store.revokeUserSessions(target.id);
    } else if (status === 'ACTIVO') {
      target.failedAttempts = 0;
    }

    store.save();

    const actionLabel =
      status === 'BLOQUEADO'
        ? 'Bloqueo de cuenta'
        : status === 'INACTIVO'
        ? 'Desactivación de cuenta'
        : 'Reactivación de cuenta';

    store.appendActivity({
      userId: actor.id,
      username: actor.username,
      userFullName: actor.fullName,
      role: actor.role,
      action: actionLabel,
      module: 'Gestión de Usuarios',
      targetRecord: target.username,
      ipAddress: ip,
      result: 'EXITOSO',
      description: `${actor.username} cambió el estado de ${target.username} a ${status}. Sesiones revocadas: ${revokedCount}.`,
      beforeValue: { status: previousStatus },
      afterValue: { status },
    });

    if (status === 'BLOQUEADO') {
      store.addAlert({
        title: `Cuenta bloqueada manualmente: ${target.username}`,
        description: `${actor.fullName} bloqueó la cuenta ${target.username} y revocó ${revokedCount} sesión(es) activa(s).`,
        severity: 'ALTO',
        category: 'CUENTA_BLOQUEADA',
        username: target.username,
        userFullName: target.fullName,
        ipAddress: ip,
      });
    }

    res.json({ user: sanitizeUser(target), revokedSessions: revokedCount });
  });

  app.delete('/api/users/:id', authenticate, requirePermission('users.manage', 'Eliminación de usuario', 'Gestión de Usuarios'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const ip = req.clientIp || '10.24.18.150';
    const state = store.getState();
    const index = state.users.findIndex((u) => u.id === req.params.id);
    if (index === -1) {
      res.status(404).json({ error: 'Usuario no encontrado.' });
      return;
    }

    const target = state.users[index];
    if (target.id === actor.id) {
      res.status(403).json({ error: 'No puede eliminar su propia cuenta en sesión.' });
      return;
    }

    if (target.role === 'GERENTE' && state.users.filter((u) => u.role === 'GERENTE' && u.status === 'ACTIVO').length <= 1) {
      res.status(400).json({ error: 'Debe existir al menos una cuenta activa con rol Gerente.' });
      return;
    }

    store.revokeUserSessions(target.id);
    state.users.splice(index, 1);
    store.save();

    store.appendActivity({
      userId: actor.id,
      username: actor.username,
      userFullName: actor.fullName,
      role: actor.role,
      action: 'Eliminación de cuenta de demostración',
      module: 'Gestión de Usuarios',
      targetRecord: target.username,
      ipAddress: ip,
      result: 'EXITOSO',
      description: `${actor.username} eliminó la cuenta de demostración ${target.username} (${target.fullName}).`,
      beforeValue: { username: target.username, role: target.role, department: target.department },
      afterValue: null,
    });

    res.json({ ok: true });
  });

  // 4. Roles & Permissions Matrix
  app.get('/api/roles', authenticate, (_req, res) => {
    const state = store.getState();
    res.json({
      roles: state.roles,
      permissionCatalog: PERMISSION_CATALOG,
    });
  });

  app.put('/api/roles/:roleId/permissions', authenticate, requirePermission('roles.manage', 'Modificación de permisos de rol', 'Roles y Permisos'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const ip = req.clientIp || '10.24.18.150';
    const roleId = req.params.roleId as RoleId;

    if (!VALID_ROLES.includes(roleId)) {
      res.status(400).json({ error: 'Rol no válido.' });
      return;
    }

    if (actor.role === roleId) {
      store.appendActivity({
        userId: actor.id,
        username: actor.username,
        userFullName: actor.fullName,
        role: actor.role,
        action: 'Intento de auto-modificación de permisos',
        module: 'Roles y Permisos',
        targetRecord: roleId,
        ipAddress: ip,
        result: 'DENEGADO',
        description: `${actor.username} intentó modificar los permisos de su propio rol (${roleId}). Bloqueado por separación de funciones.`,
      });
      res.status(403).json({
        error: 'Operación rechazada por separación de funciones: ningún usuario puede modificar los permisos de su propio rol.',
      });
      return;
    }

    const { permissions, justification } = req.body as {
      permissions?: PermissionKey[];
      justification?: string;
    };

    if (!Array.isArray(permissions)) {
      res.status(400).json({ error: 'Lista de permisos inválida.' });
      return;
    }

    const validPermSet = new Set(PERMISSION_CATALOG.map((p) => p.key));
    const filteredPerms = Array.from(new Set(permissions.filter((p) => validPermSet.has(p))));

    // Enforce hard invariant: Cajero cannot gain destructive or admin permissions unless explicitly audited,
    // and specifically block records.approve_delete or roles.manage on CAJERO to uphold banking least privilege
    if (roleId === 'CAJERO' && (filteredPerms.includes('records.approve_delete') || filteredPerms.includes('roles.manage') || filteredPerms.includes('users.manage'))) {
      res.status(403).json({
        error: 'Política de mínimo privilegio: el rol Cajero no puede recibir permisos administrativos ni de eliminación definitiva.',
      });
      return;
    }

    const state = store.getState();
    const roleDef = state.roles[roleId];
    const beforePerms = [...roleDef.permissions];

    roleDef.permissions = filteredPerms;
    roleDef.updatedAt = new Date().toISOString();
    roleDef.updatedBy = `${actor.fullName} (${actor.username})`;

    // Sync pending access reviews snapshot
    for (const rev of state.reviews) {
      if (rev.role === roleId) {
        rev.permissionsCount = filteredPerms.length;
        rev.permissionsSnapshot = [...filteredPerms];
      }
    }

    store.save();

    store.appendActivity({
      userId: actor.id,
      username: actor.username,
      userFullName: actor.fullName,
      role: actor.role,
      action: 'Cambio de permisos RBAC',
      module: 'Roles y Permisos',
      targetRecord: roleDef.name,
      ipAddress: ip,
      result: 'EXITOSO',
      description: `${actor.username} actualizó la matriz de permisos del rol ${roleDef.name}. Motivo: ${justification?.trim() || 'Ajuste autorizado'}.`,
      beforeValue: { permissions: beforePerms },
      afterValue: { permissions: filteredPerms },
    });

    store.addAlert({
      title: `Modificación de matriz RBAC: ${roleDef.name}`,
      description: `${actor.fullName} modificó los permisos asignados al rol ${roleDef.name}. Total permisos: ${filteredPerms.length}.`,
      severity: 'ADVERTENCIA',
      category: 'CAMBIO_PERMISOS',
      username: actor.username,
      userFullName: actor.fullName,
      ipAddress: ip,
    });

    res.json({ role: roleDef });
  });

  // 5. Banking Records & Operations (Core Demo Module)
  app.get('/api/records', authenticate, requirePermission('records.read', 'Consulta de registros', 'Gestión de Registros'), (_req, res) => {
    const state = store.getState();
    res.json({
      records: state.records,
      approvals: state.approvals,
    });
  });

  app.post('/api/records/:id/consult', authenticate, requirePermission('records.read', 'Consulta de registro', 'Gestión de Registros'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const ip = req.clientIp || '10.24.18.150';
    const record = store.getState().records.find((r) => r.id === req.params.id);
    if (!record) {
      res.status(404).json({ error: 'Registro no encontrado.' });
      return;
    }

    store.appendActivity({
      userId: actor.id,
      username: actor.username,
      userFullName: actor.fullName,
      role: actor.role,
      action: 'Consulta de registro',
      module: 'Gestión de Registros',
      targetRecord: record.code,
      ipAddress: ip,
      result: 'EXITOSO',
      description: `${actor.username} consultó el detalle del registro ${record.code}.`,
    });

    res.json({ record });
  });

  app.post('/api/records', authenticate, requirePermission('records.create', 'Creación de registro', 'Gestión de Registros'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const ip = req.clientIp || '10.24.18.150';
    const { description, category, amountDop } = req.body as {
      description?: string;
      category?: BankRecord['category'];
      amountDop?: number;
    };

    if (!description?.trim()) {
      res.status(400).json({ error: 'Debe indicar la descripción del registro.' });
      return;
    }

    const safeCategory = category && VALID_CATEGORIES.includes(category) ? category : 'Cuenta Corriente';
    const numericAmount = Number(amountDop);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      res.status(400).json({ error: 'El monto debe ser un valor numérico positivo.' });
      return;
    }

    const state = store.getState();
    state.recordCounter += 1;
    const now = new Date().toISOString();
    const newRecord: BankRecord = {
      id: `rec-${String(state.recordCounter).padStart(3, '0')}`,
      code: `REG-2026-${String(state.recordCounter).padStart(3, '0')}`,
      description: description.trim(),
      category: safeCategory,
      branch: state.config.branchName,
      amountDop: Math.round(numericAmount),
      responsibleUsername: actor.username,
      responsibleName: actor.fullName,
      createdAt: now,
      updatedAt: now,
      status: 'ACTIVO',
    };

    state.records.unshift(newRecord);
    store.save();

    store.appendActivity({
      userId: actor.id,
      username: actor.username,
      userFullName: actor.fullName,
      role: actor.role,
      action: 'Creación de registro',
      module: 'Gestión de Registros',
      targetRecord: newRecord.code,
      ipAddress: ip,
      result: 'EXITOSO',
      description: `${actor.username} creó el registro ${newRecord.code} (${newRecord.category}).`,
      beforeValue: null,
      afterValue: { code: newRecord.code, amountDop: newRecord.amountDop, status: newRecord.status },
    });

    res.status(201).json({ record: newRecord });
  });

  app.put('/api/records/:id', authenticate, requirePermission('records.update', 'Modificación de registro', 'Gestión de Registros'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const ip = req.clientIp || '10.24.18.150';
    const state = store.getState();
    const record = state.records.find((r) => r.id === req.params.id);

    if (!record) {
      res.status(404).json({ error: 'Registro no encontrado.' });
      return;
    }

    const { description, category, amountDop, status } = req.body as {
      description?: string;
      category?: BankRecord['category'];
      amountDop?: number;
      status?: BankRecord['status'];
    };

    const beforeValue = {
      description: record.description,
      category: record.category,
      amountDop: record.amountDop,
      status: record.status,
    };

    if (description?.trim()) record.description = description.trim();
    if (category && VALID_CATEGORIES.includes(category)) record.category = category;
    if (typeof amountDop === 'number' && Number.isFinite(amountDop) && amountDop > 0) {
      record.amountDop = Math.round(amountDop);
    }
    if (status && ['ACTIVO', 'EN_REVISION', 'ARCHIVADO'].includes(status)) {
      record.status = status;
    }

    record.updatedAt = new Date().toISOString();
    record.responsibleUsername = actor.username;
    record.responsibleName = actor.fullName;
    store.save();

    const afterValue = {
      description: record.description,
      category: record.category,
      amountDop: record.amountDop,
      status: record.status,
    };

    store.appendActivity({
      userId: actor.id,
      username: actor.username,
      userFullName: actor.fullName,
      role: actor.role,
      action: 'Modificación de registro',
      module: 'Gestión de Registros',
      targetRecord: record.code,
      ipAddress: ip,
      result: 'EXITOSO',
      description: `${actor.fullName} (${actor.username}) modificó el registro ${record.code}.`,
      beforeValue,
      afterValue,
    });

    res.json({ record });
  });

  // Direct delete is strictly denied for Cajeros and requires approval workflow (never direct unapproved deletion by ordinary roles)
  app.delete('/api/records/:id', authenticate, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const ip = req.clientIp || '10.24.18.150';
    const state = store.getState();
    const record = state.records.find((r) => r.id === req.params.id);
    const targetCode = record ? record.code : String(req.params.id);

    store.appendActivity({
      userId: actor.id,
      username: actor.username,
      userFullName: actor.fullName,
      role: actor.role,
      action: 'Intento de eliminación',
      module: 'Gestión de Registros',
      targetRecord: targetCode,
      ipAddress: ip,
      result: 'DENEGADO',
      description: `Operación denegada: el usuario ${actor.fullName} (${actor.username}, rol ${state.roles[actor.role].name}) no tiene permiso para eliminar registros directamente.`,
    });

    store.addAlert({
      title: `Intento de eliminación bloqueado (${actor.username})`,
      description: `El empleado ${actor.fullName} (${actor.username}, rol ${state.roles[actor.role].name}) intentó eliminar el registro ${targetCode}. La operación fue rechazada.`,
      severity: actor.role === 'CAJERO' ? 'ALTO' : 'ADVERTENCIA',
      category: 'ACCESO_DENEGADO',
      username: actor.username,
      userFullName: actor.fullName,
      ipAddress: ip,
    });

    res.status(403).json({
      error: `Acceso denegado. El rol ${state.roles[actor.role].name} no tiene autorización para eliminar registros directamente.`,
      responsibleUser: actor.fullName,
      username: actor.username,
      role: state.roles[actor.role].name,
      targetRecord: targetCode,
    });
  });

  // Request deletion (Dual control workflow)
  app.post('/api/records/:id/request-delete', authenticate, requirePermission('records.request_delete', 'Intento de eliminación', 'Gestión de Registros'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const ip = req.clientIp || '10.24.18.150';
    const state = store.getState();
    const record = state.records.find((r) => r.id === req.params.id);
    if (!record) {
      res.status(404).json({ error: 'Registro no encontrado.' });
      return;
    }

    const { reason } = req.body as { reason?: string };
    const cleanReason = reason?.trim() || 'Solicitud de baja operativa de registro ficticio';

    const approval: ApprovalRequest = {
      id: `apr-${crypto.randomUUID().slice(0, 8)}`,
      recordId: record.id,
      recordCode: record.code,
      recordDescription: record.description,
      actionType: 'ELIMINACION_REGISTRO',
      reason: cleanReason,
      requestedById: actor.id,
      requestedByUsername: actor.username,
      requestedByName: actor.fullName,
      requestedAt: new Date().toISOString(),
      status: 'PENDIENTE',
    };

    record.status = 'ELIMINACION_SOLICITADA';
    record.updatedAt = new Date().toISOString();
    state.approvals.unshift(approval);
    store.save();

    store.appendActivity({
      userId: actor.id,
      username: actor.username,
      userFullName: actor.fullName,
      role: actor.role,
      action: 'Solicitud de eliminación',
      module: 'Gestión de Registros',
      targetRecord: record.code,
      ipAddress: ip,
      result: 'EXITOSO',
      description: `${actor.username} solicitó eliminación controlada de ${record.code}. Pendiente de aprobación por usuario distinto.`,
      beforeValue: { status: 'ACTIVO' },
      afterValue: { status: 'ELIMINACION_SOLICITADA' },
    });

    res.status(201).json({ approval, record });
  });

  app.post('/api/approvals/:id/decide', authenticate, requirePermission('records.approve_delete', 'Aprobación de operación sensible', 'Gestión de Registros'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const ip = req.clientIp || '10.24.18.150';
    const state = store.getState();
    const approval = state.approvals.find((a) => a.id === req.params.id);
    if (!approval) {
      res.status(404).json({ error: 'Solicitud no encontrada.' });
      return;
    }

    if (approval.status !== 'PENDIENTE') {
      res.status(400).json({ error: 'Esta solicitud ya fue procesada.' });
      return;
    }

    if (state.config.enforceSeparationOfDuties && approval.requestedById === actor.id) {
      store.appendActivity({
        userId: actor.id,
        username: actor.username,
        userFullName: actor.fullName,
        role: actor.role,
        action: 'Auto-aprobación denegada',
        module: 'Gestión de Registros',
        targetRecord: approval.recordCode,
        ipAddress: ip,
        result: 'DENEGADO',
        description: `${actor.username} intentó aprobar su propia solicitud de eliminación (${approval.recordCode}). Bloqueado por separación de funciones.`,
      });
      res.status(403).json({
        error: 'Separación de funciones: un usuario no puede aprobar una operación sensible solicitada por sí mismo.',
      });
      return;
    }

    const { decision, notes } = req.body as { decision?: 'APROBADA' | 'RECHAZADA'; notes?: string };
    if (decision !== 'APROBADA' && decision !== 'RECHAZADA') {
      res.status(400).json({ error: 'Decisión inválida.' });
      return;
    }

    approval.status = decision;
    approval.reviewedById = actor.id;
    approval.reviewedByUsername = actor.username;
    approval.reviewedByName = actor.fullName;
    approval.reviewedAt = new Date().toISOString();
    approval.reviewNotes = notes?.trim() || (decision === 'APROBADA' ? 'Aprobado en control dual.' : 'Rechazado por Gerencia.');

    const record = state.records.find((r) => r.id === approval.recordId);
    if (record) {
      record.status = decision === 'APROBADA' ? 'ARCHIVADO' : 'ACTIVO';
      record.updatedAt = new Date().toISOString();
    }

    store.save();

    store.appendActivity({
      userId: actor.id,
      username: actor.username,
      userFullName: actor.fullName,
      role: actor.role,
      action: decision === 'APROBADA' ? 'Aprobación de eliminación' : 'Rechazo de eliminación',
      module: 'Gestión de Registros',
      targetRecord: approval.recordCode,
      ipAddress: ip,
      result: 'EXITOSO',
      description: `${actor.fullName} (${actor.username}) marcó como ${decision} la solicitud de ${approval.requestedByUsername} sobre ${approval.recordCode}.`,
      beforeValue: { status: 'ELIMINACION_SOLICITADA' },
      afterValue: { status: decision === 'APROBADA' ? 'ARCHIVADO' : 'ACTIVO' },
    });

    res.json({ approval, record });
  });

  // 6. Activity Log (Immutable / Read-Only)
  app.get('/api/activity', authenticate, requirePermission('activity.read', 'Consulta de registro de actividades', 'Activity Log'), (_req, res) => {
    const events = [...store.getState().activityLogs].reverse();
    res.json({ events });
  });

  // 7. Audit Module
  app.get('/api/audit', authenticate, requirePermission('audit.read', 'Consulta de auditoría', 'Auditoría'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const state = store.getState();
    const events = [...state.activityLogs].reverse();

    const summary = {
      totalActivities: events.length,
      successfulOps: events.filter((e) => e.result === 'EXITOSO').length,
      rejectedOps: events.filter((e) => e.result === 'DENEGADO').length,
      permissionChanges: events.filter((e) => e.module === 'Roles y Permisos' && e.result === 'EXITOSO').length,
      modificationsCount: events.filter((e) => e.beforeValue || e.afterValue).length,
      suspiciousAttempts: events.filter((e) => e.result === 'DENEGADO' || e.module === 'Seguridad').length,
    };

    // Only log explicit audit inspection when requested with ?logVisit=1 to avoid spam on background refreshes
    if (req.query.logVisit === '1') {
      store.appendActivity({
        userId: actor.id,
        username: actor.username,
        userFullName: actor.fullName,
        role: actor.role,
        action: 'Consulta de auditoría',
        module: 'Auditoría',
        targetRecord: 'Historial completo',
        ipAddress: req.clientIp || '10.24.18.150',
        result: 'EXITOSO',
        description: `${actor.username} inspeccionó el módulo de auditoría y trazabilidad.`,
      });
    }

    res.json({ summary, events });
  });

  // 8. Security & Alerts
  app.get('/api/security', authenticate, requirePermission('security.read', 'Consulta de seguridad', 'Seguridad y Alertas'), (req: AuthedRequest, res) => {
    const state = store.getState();
    const currentToken = req.authSession?.token;
    const blockedUsers = state.users.filter((u) => u.status === 'BLOQUEADO' || u.failedAttempts > 0).map(sanitizeUser);
    const failedEvents = [...state.activityLogs].reverse().filter((e) => e.result === 'DENEGADO');
    res.json({
      alerts: state.alerts,
      sessions: store.listActiveSessions(currentToken),
      blockedUsers,
      failedEvents,
    });
  });

  app.post('/api/security/alerts/:id/status', authenticate, requirePermission('security.read', 'Gestión de alerta de seguridad', 'Seguridad y Alertas'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const state = store.getState();
    const alert = state.alerts.find((a) => a.id === req.params.id);
    if (!alert) {
      res.status(404).json({ error: 'Alerta no encontrada.' });
      return;
    }

    const { status } = req.body as { status?: 'REVISADA' | 'RESUELTA' };
    if (status !== 'REVISADA' && status !== 'RESUELTA') {
      res.status(400).json({ error: 'Estado de alerta no válido.' });
      return;
    }

    alert.status = status;
    alert.resolvedBy = actor.username;
    alert.resolvedAt = new Date().toISOString();
    store.save();

    store.appendActivity({
      userId: actor.id,
      username: actor.username,
      userFullName: actor.fullName,
      role: actor.role,
      action: `Alerta marcada como ${status}`,
      module: 'Seguridad y Alertas',
      targetRecord: alert.code,
      ipAddress: req.clientIp || '10.24.18.150',
      result: 'EXITOSO',
      description: `${actor.username} actualizó la alerta ${alert.code} a estado ${status}.`,
    });

    res.json({ alert });
  });

  app.delete('/api/security/sessions/:id', authenticate, requirePermission('security.manage_sessions', 'Revocación de sesión activa', 'Seguridad y Alertas'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const ip = req.clientIp || '10.24.18.150';
    const revoked = store.revokeSessionById(String(req.params.id));
    if (!revoked) {
      res.status(404).json({ error: 'Sesión activa no encontrada.' });
      return;
    }

    store.appendActivity({
      userId: actor.id,
      username: actor.username,
      userFullName: actor.fullName,
      role: actor.role,
      action: 'Revocación de sesión activa',
      module: 'Seguridad y Alertas',
      targetRecord: `${revoked.username} (${revoked.id})`,
      ipAddress: ip,
      result: 'EXITOSO',
      description: `${actor.username} cerró remotamente la sesión activa de ${revoked.username}.`,
    });

    store.addAlert({
      title: `Sesión finalizada remotamente (${revoked.username})`,
      description: `${actor.fullName} revocó la sesión ${revoked.id} perteneciente a ${revoked.username}.`,
      severity: 'INFORMATIVO',
      category: 'SESION_REVOCADA',
      username: revoked.username,
      userFullName: revoked.userFullName,
      ipAddress: ip,
    });

    res.json({ ok: true, revokedSelf: revoked.token === req.authSession?.token });
  });

  // 9. Access Review
  app.get('/api/reviews', authenticate, requirePermission('reviews.read', 'Consulta de revisión de accesos', 'Access Review'), (_req, res) => {
    res.json({ reviews: store.getState().reviews });
  });

  app.post('/api/reviews/:id/execute', authenticate, requirePermission('reviews.execute', 'Ejecución de revisión de acceso', 'Access Review'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const ip = req.clientIp || '10.24.18.150';
    const state = store.getState();
    const review = state.reviews.find((r) => r.id === req.params.id);
    if (!review) {
      res.status(404).json({ error: 'Registro de revisión no encontrado.' });
      return;
    }

    const { status, cycle, observations } = req.body as {
      status?: ReviewStatus;
      cycle?: ReviewCycle;
      observations?: string;
    };

    if (!status || !['APROBADO', 'REQUIERE_MODIFICACION', 'ACCESO_REVOCADO'].includes(status)) {
      res.status(400).json({ error: 'Resultado de revisión no válido.' });
      return;
    }

    const previousStatus = review.status;
    review.status = status;
    if (cycle && ['DIARIA', 'MENSUAL', 'TRIMESTRAL', 'EXTRAORDINARIA'].includes(cycle)) {
      review.cycle = cycle;
    }
    review.lastReviewAt = new Date().toISOString();
    review.reviewerUsername = actor.username;
    review.reviewerName = actor.fullName;
    review.observations = observations?.trim() || 'Revisión ejecutada conforme a normativa interna.';

    if (status === 'ACCESO_REVOCADO') {
      const targetUser = state.users.find((u) => u.id === review.userId);
      if (targetUser && targetUser.id !== actor.id) {
        targetUser.status = 'BLOQUEADO';
        store.revokeUserSessions(targetUser.id);
        store.addAlert({
          title: `Acceso revocado en revisión periódica (${targetUser.username})`,
          description: `${actor.fullName} revocó el acceso de ${targetUser.username} durante la revisión ${review.cycle}.`,
          severity: 'ALTO',
          category: 'CUENTA_BLOQUEADA',
          username: targetUser.username,
          userFullName: targetUser.fullName,
          ipAddress: ip,
        });
      }
    }

    store.save();

    store.appendActivity({
      userId: actor.id,
      username: actor.username,
      userFullName: actor.fullName,
      role: actor.role,
      action: 'Revisión periódica de acceso',
      module: 'Revisión de Accesos',
      targetRecord: review.username,
      ipAddress: ip,
      result: 'EXITOSO',
      description: `${actor.fullName} revisó acceso de ${review.username} (${review.cycle}) con resultado: ${status}.`,
      beforeValue: { status: previousStatus },
      afterValue: { status, observations: review.observations },
    });

    res.json({ review });
  });

  // 10. Reports
  app.get('/api/reports/:type', authenticate, requirePermission('reports.generate', 'Generación de reporte', 'Reportes'), (req: AuthedRequest, res) => {
    const state = store.getState();
    const type = req.params.type;
    const generatedAt = new Date().toISOString();

    let title = '';
    let columns: string[] = [];
    let rows: (string | number)[][] = [];

    switch (type) {
      case 'users':
        title = 'Reporte de Usuarios y Cuentas Individuales';
        columns = ['Nombre Completo', 'Usuario', 'Departamento', 'Cargo', 'Rol', 'Estado', 'Último Acceso'];
        rows = state.users.map((u) => [
          u.fullName,
          u.username,
          u.department,
          u.position,
          state.roles[u.role].name,
          u.status,
          u.lastAccess || 'Sin registro',
        ]);
        break;
      case 'roles':
        title = 'Reporte de Roles y Matriz de Permisos RBAC';
        columns = ['Rol', 'Nivel', 'Total Permisos', 'Permisos Asignados', 'Última Actualización', 'Autorizado Por'];
        rows = VALID_ROLES.map((r) => {
          const role = state.roles[r];
          return [role.name, role.level, role.permissions.length, role.permissions.join('; '), role.updatedAt, role.updatedBy];
        });
        break;
      case 'activities':
        title = 'Reporte de Actividades del Sistema (Activity Log)';
        columns = ['ID Evento', 'Usuario', 'Rol', 'Acción', 'Módulo', 'Registro', 'Fecha', 'Hora', 'IP Ficticia', 'Resultado'];
        rows = [...state.activityLogs].reverse().map((e) => [
          e.eventCode,
          e.username,
          e.role,
          e.action,
          e.module,
          e.targetRecord,
          e.date,
          e.time,
          e.ipAddress,
          e.result,
        ]);
        break;
      case 'rejected':
        title = 'Reporte de Operaciones Rechazadas e Intentos No Autorizados';
        columns = ['ID Evento', 'Usuario', 'Rol', 'Acción Intentada', 'Registro', 'Fecha', 'Hora', 'IP Ficticia', 'Descripción'];
        rows = [...state.activityLogs]
          .reverse()
          .filter((e) => e.result === 'DENEGADO')
          .map((e) => [e.eventCode, e.username, e.role, e.action, e.targetRecord, e.date, e.time, e.ipAddress, e.description]);
        break;
      case 'audit':
        title = 'Reporte Integral de Auditoría y Trazabilidad';
        columns = ['ID Evento', 'Responsable', 'Módulo', 'Acción', 'Objeto', 'Resultado', 'Valor Anterior', 'Valor Nuevo', 'Hash Integridad'];
        rows = [...state.activityLogs].reverse().map((e) => [
          e.eventCode,
          `${e.userFullName} (${e.username})`,
          e.module,
          e.action,
          e.targetRecord,
          e.result,
          e.beforeValue ? JSON.stringify(e.beforeValue) : 'N/A',
          e.afterValue ? JSON.stringify(e.afterValue) : 'N/A',
          e.integrityHash,
        ]);
        break;
      case 'reviews':
        title = 'Reporte de Revisión Periódica de Accesos';
        columns = ['Empleado', 'Usuario', 'Rol Actual', 'Ciclo', 'Permisos', 'Última Revisión', 'Revisor', 'Estado', 'Observaciones'];
        rows = state.reviews.map((r) => [
          r.userFullName,
          r.username,
          state.roles[r.role].name,
          r.cycle,
          r.permissionsCount,
          r.lastReviewAt || 'Pendiente',
          r.reviewerName || 'Sin asignar',
          r.status,
          r.observations,
        ]);
        break;
      case 'alerts':
        title = 'Reporte de Alertas de Seguridad';
        columns = ['Código', 'Nivel', 'Título', 'Usuario Relacionado', 'IP Ficticia', 'Fecha/Hora', 'Estado'];
        rows = state.alerts.map((a) => [a.code, a.severity, a.title, a.username, a.ipAddress, a.timestamp, a.status]);
        break;
      default:
        res.status(400).json({ error: 'Tipo de reporte no reconocido.' });
        return;
    }

    res.json({
      type,
      title,
      generatedAt,
      generatedBy: `${req.authUser!.fullName} (${req.authUser!.username})`,
      columns,
      rows,
    });
  });

  // 11. Configuration & Demo Reset
  app.get('/api/config', authenticate, (_req, res) => {
    res.json({ config: store.getState().config });
  });

  app.put('/api/config', authenticate, requirePermission('config.manage', 'Actualización de configuración técnica', 'Configuración'), (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const ip = req.clientIp || '10.24.18.150';
    const state = store.getState();
    const { mfaRequired, maxFailedAttempts, sessionTimeoutMinutes, enforceSeparationOfDuties } = req.body as {
      mfaRequired?: boolean;
      maxFailedAttempts?: number;
      sessionTimeoutMinutes?: number;
      enforceSeparationOfDuties?: boolean;
    };

    const beforeValue = { ...state.config };
    if (typeof mfaRequired === 'boolean') state.config.mfaRequired = mfaRequired;
    if (typeof maxFailedAttempts === 'number' && maxFailedAttempts >= 3 && maxFailedAttempts <= 10) {
      state.config.maxFailedAttempts = Math.round(maxFailedAttempts);
    }
    if (typeof sessionTimeoutMinutes === 'number' && sessionTimeoutMinutes >= 5 && sessionTimeoutMinutes <= 120) {
      state.config.sessionTimeoutMinutes = Math.round(sessionTimeoutMinutes);
    }
    if (typeof enforceSeparationOfDuties === 'boolean') {
      state.config.enforceSeparationOfDuties = enforceSeparationOfDuties;
    }

    store.save();

    store.appendActivity({
      userId: actor.id,
      username: actor.username,
      userFullName: actor.fullName,
      role: actor.role,
      action: 'Cambio de configuración de seguridad',
      module: 'Configuración',
      targetRecord: 'Políticas Sucursal',
      ipAddress: ip,
      result: 'EXITOSO',
      description: `${actor.username} actualizó parámetros de seguridad del sistema.`,
      beforeValue,
      afterValue: { ...state.config },
    });

    res.json({ config: state.config });
  });

  app.post('/api/config/reset-demo', authenticate, (req: AuthedRequest, res) => {
    const actor = req.authUser!;
    const perms = getUserPermissions(actor.role);
    if (!perms.includes('config.manage') && !perms.includes('users.manage')) {
      requirePermission('config.manage', 'Restablecimiento de datos de demostración', 'Configuración')(req, res, () => {});
      return;
    }

    store.resetDemo();
    // Re-issue a fresh session for the current user so their screen stays logged in smoothly after reset
    const freshUser = store.getState().users.find((u) => u.username === actor.username) || store.getState().users[0];
    const ip = req.clientIp || '10.24.18.150';
    const { token } = createSessionForUser(freshUser, ip, 'Consola Principal');

    store.appendActivity({
      userId: freshUser.id,
      username: freshUser.username,
      userFullName: freshUser.fullName,
      role: freshUser.role,
      action: 'Restablecimiento de datos académicos',
      module: 'Configuración',
      targetRecord: 'Base de datos ficticia',
      ipAddress: ip,
      result: 'EXITOSO',
      description: `${freshUser.username} restableció los datos iniciales de demostración del Caso 4.`,
    });

    res.json({
      ok: true,
      token,
      user: sanitizeUser(freshUser),
      permissions: getUserPermissions(freshUser.role),
      roles: store.getState().roles,
      config: store.getState().config,
    });
  });

  // Vite Dev Middleware or Static Production Serve
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Scotiabank Academic Access Control Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
