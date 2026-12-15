import React, { useState } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  Smartphone,
  UserCheck,
} from 'lucide-react';
import { apiFetch, ApiError, setAuthToken } from '../api/client';
import type { PermissionKey, PermissionMeta, RoleDefinition, RoleId, SystemConfig, UserPublic } from '../types';

export interface AuthSuccessPayload {
  token: string;
  user: UserPublic;
  permissions: PermissionKey[];
  roles: Record<RoleId, RoleDefinition>;
  permissionCatalog: PermissionMeta[];
  config: SystemConfig;
}

const DEMO_ACCOUNTS = [
  { username: 'CMendez', name: 'Carlos Méndez', role: 'Gerente', dept: 'Gerencia' },
  { username: 'LRodriguez', name: 'Laura Rodríguez', role: 'Supervisora', dept: 'Supervisión' },
  { username: 'PSanchez', name: 'Pedro Sánchez', role: 'Cajero', dept: 'Operaciones' },
  { username: 'AMartinez', name: 'Ana Martínez', role: 'Auditora', dept: 'Auditoría' },
  { username: 'JRamirez', name: 'José Ramírez', role: 'Admin. técnico', dept: 'Tecnología' },
];

export function LoginView({
  onAuthenticated,
  sessionNotice,
}: {
  onAuthenticated: (payload: AuthSuccessPayload) => void;
  sessionNotice?: string | null;
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(sessionNotice || null);

  // MFA step state
  const [mfaChallenge, setMfaChallenge] = useState<{
    challengeId: string;
    simulatedOtpPreview: string;
    user: UserPublic;
  } | null>(null);
  const [otpInput, setOtpInput] = useState('');

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setError('Ingrese su nombre de usuario individual y contraseña.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch<
        | { mfaRequired: true; challengeId: string; simulatedOtpPreview: string; user: UserPublic }
        | ({ mfaRequired: false } & AuthSuccessPayload)
      >('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          username: username.trim(),
          password,
          deviceLabel: 'Terminal Web Sucursal SDO-004',
        }),
      });

      if (res.mfaRequired) {
        setMfaChallenge({
          challengeId: res.challengeId,
          simulatedOtpPreview: res.simulatedOtpPreview,
          user: res.user,
        });
        setOtpInput('');
      } else {
        setAuthToken(res.token);
        onAuthenticated(res);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('No se pudo conectar con el servidor de autenticación.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaChallenge) return;
    setError(null);

    if (otpInput.trim().length !== 6) {
      setError('Ingrese el código de verificación de 6 dígitos.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch<AuthSuccessPayload>('/api/auth/verify-mfa', {
        method: 'POST',
        body: JSON.stringify({
          challengeId: mfaChallenge.challengeId,
          code: otpInput.trim(),
        }),
      });
      setAuthToken(res.token);
      onAuthenticated(res);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Error al validar el código multifactor.');
      }
    } finally {
      setLoading(false);
    }
  };

  const fillDemoAccount = (demoUser: string) => {
    setUsername(demoUser);
    setPassword('Demo123!');
    setError(null);
    setMfaChallenge(null);
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col justify-between p-4 sm:p-8">
      {/* Top Institutional Identification */}
      <div className="max-w-5xl w-full mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="inline-block w-2.5 h-6 bg-[#EC111A] rounded-xs" aria-hidden="true" />
            <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900">
              SCOTIABANK | ACCESS CONTROL SYSTEM
            </h1>
          </div>
          <p className="text-xs font-medium text-slate-500 mt-0.5 pl-5">
            PROTOTIPO ACADÉMICO – DATOS FICTICIOS.
          </p>
        </div>
        <div className="text-xs text-slate-500 pl-5 sm:pl-0">
          Caso 4 · Control de Accesos Bancarios · República Dominicana
        </div>
      </div>

      {/* Centered Auth Workspace */}
      <div className="max-w-5xl w-full mx-auto my-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left: Login / MFA Card */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-6 sm:p-8 flex flex-col justify-between">
          {!mfaChallenge ? (
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-[#EC111A] mb-2">
                <Lock className="w-3.5 h-3.5" />
                <span>Autenticación Individual Obligatoria</span>
              </div>
              <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
                Iniciar sesión en sucursal
              </h2>
              <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                Cada empleado accede con su cuenta personal verificada. Todas las operaciones quedan asociadas a su identidad y rol.
              </p>

              {error && (
                <div
                  role="alert"
                  className="mt-5 p-3.5 rounded-md border border-red-200 bg-red-50 flex items-start gap-2.5 text-sm text-[#B91C1C]"
                >
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
                <div>
                  <label htmlFor="login-username" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nombre de usuario
                  </label>
                  <input
                    id="login-username"
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Ej. CMendez, PSanchez, AMartinez"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#EC111A]/20 focus:border-[#EC111A]"
                  />
                </div>

                <div>
                  <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Contraseña
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Ingrese su contraseña"
                      className="w-full px-3.5 py-2.5 pr-10 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#EC111A]/20 focus:border-[#EC111A]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full mt-2 py-2.5 px-4 bg-[#EC111A] hover:bg-[#C80D15] disabled:opacity-60 text-white text-sm font-semibold rounded-md transition-colors cursor-pointer flex items-center justify-center gap-2"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{loading ? 'Validando credenciales...' : 'Iniciar sesión'}</span>
                </button>
              </form>
            </div>
          ) : (
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-[#EC111A] mb-2">
                <Smartphone className="w-3.5 h-3.5" />
                <span>Segundo Factor de Autenticación (Simulación MFA)</span>
              </div>
              <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
                Verificación multifactor
              </h2>
              <p className="text-sm text-slate-600 mt-1.5">
                Cuenta validada: <strong className="text-slate-900">{mfaChallenge.user.fullName}</strong> ({mfaChallenge.user.username}).
              </p>

              <div className="mt-4 p-3.5 rounded-md border border-slate-200 bg-slate-50">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-slate-600">
                      Token simulado generado por dispositivo MFA:
                    </p>
                    <p className="text-xl font-mono font-semibold tracking-widest text-slate-900 mt-1">
                      {mfaChallenge.simulatedOtpPreview}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOtpInput(mfaChallenge.simulatedOtpPreview)}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                  >
                    Completar código
                  </button>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mt-4 p-3.5 rounded-md border border-red-200 bg-red-50 flex items-start gap-2.5 text-sm text-[#B91C1C]"
                >
                  <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleMfaSubmit} className="mt-5 space-y-4">
                <div>
                  <label htmlFor="mfa-code" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Código de verificación (6 dígitos)
                  </label>
                  <input
                    id="mfa-code"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, ''))}
                    placeholder="000000"
                    className="w-full px-3.5 py-2.5 text-base font-mono tracking-widest bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#EC111A]/20 focus:border-[#EC111A]"
                  />
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setMfaChallenge(null);
                      setError(null);
                    }}
                    className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                  >
                    Volver
                  </button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="flex-1 py-2.5 px-4 bg-[#EC111A] hover:bg-[#C80D15] disabled:opacity-60 text-white text-sm font-semibold rounded-md transition-colors cursor-pointer flex items-center justify-center gap-2"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>{loading ? 'Verificando...' : 'Verificar e ingresar'}</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          <div className="mt-6 pt-4 border-t border-slate-200 text-xs text-slate-500 flex items-center justify-between gap-2">
            <span>Bloqueo automático tras 5 intentos fallidos</span>
            <span className="font-mono">scrypt + RBAC</span>
          </div>
        </div>

        {/* Right: Academic Demo Accounts Directory */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 mb-2">
              <UserCheck className="w-3.5 h-3.5 text-[#EC111A]" />
              <span>Cuentas Individuales de Demostración Local</span>
            </div>
            <h3 className="text-lg font-bold text-slate-900">
              Perfiles configurados para evaluación
            </h3>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Seleccione cualquier empleado ficticio para cargar sus credenciales (<code className="font-mono text-slate-800 bg-slate-100 px-1 py-0.5 rounded">Demo123!</code>) y comprobar sus permisos diferenciados en tiempo real.
            </p>

            <div className="mt-4 divide-y divide-slate-200 border border-slate-200 rounded-md overflow-hidden">
              {DEMO_ACCOUNTS.map((acc) => (
                <div
                  key={acc.username}
                  className="flex items-center justify-between gap-3 px-4 py-3 bg-white hover:bg-slate-50 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <span className="truncate">{acc.name}</span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="font-mono text-xs text-slate-600">{acc.username}</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Rol: <strong className="font-medium text-slate-700">{acc.role}</strong> · {acc.dept}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => fillDemoAccount(acc.username)}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Usar cuenta
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5 p-3.5 rounded-md bg-slate-50 border border-slate-200 text-xs text-slate-600 leading-relaxed">
            <strong className="text-slate-800">Nota académica:</strong> Esta aplicación utiliza una API REST en Node.js con verificación de permisos en servidor, hash criptográfico de contraseñas y registro de auditoría local para demostrar controles RBAC. No representa una plataforma oficial de Scotiabank.
          </div>
        </div>
      </div>

      {/* Subtle Footer */}
      <footer className="max-w-5xl w-full mx-auto pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-500">
        <span>Prototipo Académico de Ciberseguridad y Auditoría Informática – Datos Ficticios</span>
        <span>Principio de Mínimo Privilegio · Separación de Funciones</span>
      </footer>
    </div>
  );
}
