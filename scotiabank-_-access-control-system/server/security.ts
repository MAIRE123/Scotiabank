import crypto from 'node:crypto';
import type { UserPublic, RoleId, UserStatus } from '../src/types.ts';

export interface StoredUser {
  id: string;
  fullName: string;
  username: string;
  email: string;
  department: string;
  position: string;
  role: RoleId;
  status: UserStatus;
  avatarUrl: string;
  passwordHash: string;
  lastAccess: string | null;
  failedAttempts: number;
  createdAt: string;
  mfaEnabled: boolean;
}

const RUNTIME_HMAC_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length > 0
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 999999));
}

export function computeIntegrityHash(prevHash: string, payload: unknown): string {
  const hmac = crypto.createHmac('sha256', RUNTIME_HMAC_SECRET);
  hmac.update(prevHash);
  hmac.update('|');
  hmac.update(JSON.stringify(payload));
  return hmac.digest('hex').slice(0, 16);
}

export function sanitizeUser(user: StoredUser): UserPublic {
  return {
    id: user.id,
    fullName: user.fullName,
    username: user.username,
    email: user.email,
    department: user.department,
    position: user.position,
    role: user.role,
    status: user.status,
    avatarUrl: user.avatarUrl,
    lastAccess: user.lastAccess,
    failedAttempts: user.failedAttempts,
    createdAt: user.createdAt,
    mfaEnabled: user.mfaEnabled,
  };
}
