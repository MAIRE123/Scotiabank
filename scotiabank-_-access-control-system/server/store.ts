import fs from 'node:fs';
import path from 'node:path';
import type {
  ActiveSession,
  ActivityEvent,
  ActivityResult,
  AlertSeverity,
  RoleId,
  SecurityAlert,
} from '../src/types.ts';
import { createInitialSeed, type DatabaseState } from './seed.ts';
import { computeIntegrityHash } from './security.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'bank-access-db.json');

if (!DB_FILE.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid database storage path');
}

export interface SessionRecord {
  id: string;
  token: string;
  userId: string;
  username: string;
  userFullName: string;
  role: RoleId;
  ipAddress: string;
  deviceLabel: string;
  createdAt: string;
  lastActivity: string;
  mfaVerified: boolean;
}

export interface MfaChallenge {
  challengeId: string;
  userId: string;
  username: string;
  otpCode: string;
  expiresAt: number;
  ipAddress: string;
  deviceLabel: string;
}

class BankAccessStore {
  private state: DatabaseState;
  private sessions = new Map<string, SessionRecord>();
  private mfaChallenges = new Map<string, MfaChallenge>();

  constructor() {
    this.state = this.loadOrSeed();
  }

  private loadOrSeed(): DatabaseState {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as DatabaseState;
        if (parsed && Array.isArray(parsed.users) && parsed.roles && Array.isArray(parsed.records)) {
          return parsed;
        }
      }
    } catch {
      // Fallback to fresh seed if persisted file is unreadable
    }
    const seed = createInitialSeed();
    this.persist(seed);
    return seed;
  }

  private persist(nextState: DatabaseState = this.state): void {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpFile = path.resolve(DATA_DIR, `bank-access-db.${process.pid}.tmp`);
    fs.writeFileSync(tmpFile, JSON.stringify(nextState, null, 2), 'utf-8');
    fs.renameSync(tmpFile, DB_FILE);
  }

  public save(): void {
    this.persist(this.state);
  }

  public getState(): DatabaseState {
    return this.state;
  }

  public resetDemo(): void {
    this.state = createInitialSeed();
    this.sessions.clear();
    this.mfaChallenges.clear();
    this.persist(this.state);
  }

  public appendActivity(params: {
    userId: string;
    username: string;
    userFullName: string;
    role: RoleId;
    action: string;
    module: string;
    targetRecord: string;
    ipAddress: string;
    result: ActivityResult;
    description: string;
    beforeValue?: Record<string, unknown> | null;
    afterValue?: Record<string, unknown> | null;
  }): ActivityEvent {
    this.state.eventCounter += 1;
    const seq = this.state.eventCounter;
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    const sec = String(now.getSeconds()).padStart(2, '0');
    const eventCode = `EVT-${String(seq).padStart(4, '0')}`;
    const lastEvent = this.state.activityLogs[this.state.activityLogs.length - 1];
    const prevHash = lastEvent ? lastEvent.integrityHash : 'GENESIS_SCOTIABANK_RD_CASO4';

    const payload = {
      eventCode,
      userId: params.userId,
      username: params.username,
      action: params.action,
      module: params.module,
      targetRecord: params.targetRecord,
      result: params.result,
      timestamp: now.toISOString(),
      beforeValue: params.beforeValue ?? null,
      afterValue: params.afterValue ?? null,
    };

    const event: ActivityEvent = {
      id: `evt-${seq}`,
      eventCode,
      userId: params.userId,
      username: params.username,
      userFullName: params.userFullName,
      role: params.role,
      action: params.action,
      module: params.module,
      targetRecord: params.targetRecord,
      date: `${yyyy}-${mm}-${dd}`,
      time: `${hh}:${min}:${sec}`,
      timestamp: now.toISOString(),
      ipAddress: params.ipAddress,
      result: params.result,
      description: params.description,
      beforeValue: params.beforeValue ?? null,
      afterValue: params.afterValue ?? null,
      integrityHash: computeIntegrityHash(prevHash, payload),
    };

    this.state.activityLogs.push(event);
    this.save();
    return event;
  }

  public addAlert(params: {
    title: string;
    description: string;
    severity: AlertSeverity;
    category: SecurityAlert['category'];
    username: string;
    userFullName: string;
    ipAddress: string;
  }): SecurityAlert {
    this.state.alertCounter += 1;
    const seq = this.state.alertCounter;
    const alert: SecurityAlert = {
      id: `alt-${seq}`,
      code: `ALT-${String(seq).padStart(4, '0')}`,
      title: params.title,
      description: params.description,
      severity: params.severity,
      category: params.category,
      username: params.username,
      userFullName: params.userFullName,
      ipAddress: params.ipAddress,
      timestamp: new Date().toISOString(),
      status: 'PENDIENTE',
    };
    this.state.alerts.unshift(alert);
    this.save();
    return alert;
  }

  public createMfaChallenge(challenge: MfaChallenge): void {
    this.mfaChallenges.set(challenge.challengeId, challenge);
  }

  public consumeMfaChallenge(challengeId: string): MfaChallenge | undefined {
    const ch = this.mfaChallenges.get(challengeId);
    if (!ch) return undefined;
    if (Date.now() > ch.expiresAt) {
      this.mfaChallenges.delete(challengeId);
      return undefined;
    }
    return ch;
  }

  public deleteMfaChallenge(challengeId: string): void {
    this.mfaChallenges.delete(challengeId);
  }

  public addSession(session: SessionRecord): void {
    this.sessions.set(session.token, session);
  }

  public getSessionByToken(token: string): SessionRecord | undefined {
    const session = this.sessions.get(token);
    if (!session) return undefined;
    const timeoutMs = this.state.config.sessionTimeoutMinutes * 60 * 1000;
    if (Date.now() - new Date(session.lastActivity).getTime() > timeoutMs) {
      this.sessions.delete(token);
      return undefined;
    }
    session.lastActivity = new Date().toISOString();
    return session;
  }

  public revokeSessionByToken(token: string): boolean {
    return this.sessions.delete(token);
  }

  public revokeSessionById(sessionId: string): SessionRecord | undefined {
    for (const [token, session] of this.sessions.entries()) {
      if (session.id === sessionId) {
        this.sessions.delete(token);
        return session;
      }
    }
    return undefined;
  }

  public revokeUserSessions(userId: string): number {
    let count = 0;
    for (const [token, session] of this.sessions.entries()) {
      if (session.userId === userId) {
        this.sessions.delete(token);
        count += 1;
      }
    }
    return count;
  }

  public listActiveSessions(currentToken?: string): ActiveSession[] {
    const now = Date.now();
    const timeoutMs = this.state.config.sessionTimeoutMinutes * 60 * 1000;
    const list: ActiveSession[] = [];
    for (const [token, session] of this.sessions.entries()) {
      if (now - new Date(session.lastActivity).getTime() > timeoutMs) {
        this.sessions.delete(token);
        continue;
      }
      list.push({
        id: session.id,
        userId: session.userId,
        username: session.username,
        userFullName: session.userFullName,
        role: session.role,
        ipAddress: session.ipAddress,
        deviceLabel: session.deviceLabel,
        createdAt: session.createdAt,
        lastActivity: session.lastActivity,
        mfaVerified: session.mfaVerified,
        isCurrent: currentToken ? token === currentToken : false,
      });
    }
    return list;
  }
}

export const store = new BankAccessStore();
