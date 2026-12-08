import "server-only";

import { and, desc, eq, gt, lt, ne } from "drizzle-orm";

import { adminConfig, adminSessions, getDatabaseConnection, getDb, rateLimits } from "@/platform/db";
import { newId } from "@/shared/kernel";

export type AdminAccountRecord = typeof adminConfig.$inferSelect;
export type AdminSessionRecord = typeof adminSessions.$inferSelect;

export function getAdminAccount(): AdminAccountRecord | undefined {
  return getDb().select().from(adminConfig).where(eq(adminConfig.id, "default")).get();
}

export function upsertAdminAccount(input: { username: string; passwordHash: string }): AdminAccountRecord {
  const db = getDb();
  const now = Date.now();
  const existing = getAdminAccount();
  if (existing) {
    db.update(adminConfig)
      .set({
        username: input.username,
        passwordHash: input.passwordHash,
        sessionVersion: existing.sessionVersion + 1,
        updatedAt: now,
      })
      .where(eq(adminConfig.id, "default"))
      .run();
  } else {
    db.insert(adminConfig)
      .values({
        id: "default",
        username: input.username,
        passwordHash: input.passwordHash,
        sessionVersion: 1,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  }
  return getAdminAccount()!;
}

export function updateAdminPasswordAndBumpVersion(passwordHash: string): void {
  const db = getDb();
  const existing = getAdminAccount();
  if (!existing) return;
  const now = Date.now();
  getDatabaseConnection().sqlite.transaction(() => {
    db.update(adminConfig)
      .set({
        passwordHash,
        sessionVersion: existing.sessionVersion + 1,
        updatedAt: now,
      })
      .where(eq(adminConfig.id, "default"))
      .run();
    db.delete(adminSessions).run();
  })();
}

export function createSession(input: {
  tokenHash: string;
  sessionVersion: number;
  ipAddress: string;
  userAgent: string;
  expiresAt: number;
}): AdminSessionRecord {
  const db = getDb();
  const now = Date.now();
  const id = newId();
  db.insert(adminSessions)
    .values({
      id,
      tokenHash: input.tokenHash,
      sessionVersion: input.sessionVersion,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
      expiresAt: input.expiresAt,
      createdAt: now,
      lastSeenAt: now,
    })
    .run();
  return db.select().from(adminSessions).where(eq(adminSessions.id, id)).get()!;
}

export function findValidSessionByTokenHash(tokenHash: string): {
  session: AdminSessionRecord;
  admin: AdminAccountRecord;
} | null {
  const db = getDb();
  const now = Date.now();
  const admin = getAdminAccount();
  if (!admin) return null;

  const session = db
    .select()
    .from(adminSessions)
    .where(
      and(
        eq(adminSessions.tokenHash, tokenHash),
        eq(adminSessions.sessionVersion, admin.sessionVersion),
        gt(adminSessions.expiresAt, now),
      ),
    )
    .get();
  if (!session) return null;

  // 每 5 分钟才更新一次 lastSeenAt，减少频繁 SQLite 写操作
  if (now - session.lastSeenAt > 5 * 60 * 1000) {
    db.update(adminSessions).set({ lastSeenAt: now }).where(eq(adminSessions.id, session.id)).run();
  }
  return { session, admin };
}

export function deleteSessionByTokenHash(tokenHash: string): void {
  getDb().delete(adminSessions).where(eq(adminSessions.tokenHash, tokenHash)).run();
}

export function deleteOtherSessions(currentSessionId: string): number {
  const result = getDb().delete(adminSessions).where(ne(adminSessions.id, currentSessionId)).run();
  return result.changes;
}

export function deleteSessionById(sessionId: string): boolean {
  const result = getDb().delete(adminSessions).where(eq(adminSessions.id, sessionId)).run();
  return result.changes > 0;
}

export function listActiveSessions(): AdminSessionRecord[] {
  const now = Date.now();
  getDb().delete(adminSessions).where(lt(adminSessions.expiresAt, now)).run();
  return getDb().select().from(adminSessions).orderBy(desc(adminSessions.lastSeenAt)).all();
}

export function checkAndIncrementRateLimit(key: string, maxAttempts: number, windowMs: number): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const db = getDb();
  const now = Date.now();
  const sqlite = getDatabaseConnection().sqlite;

  return sqlite.transaction(() => {
    const existing = db.select().from(rateLimits).where(eq(rateLimits.key, key)).get();
    if (!existing || existing.resetAt <= now) {
      db.insert(rateLimits)
        .values({ key, count: 1, resetAt: now + windowMs })
        .onConflictDoUpdate({
          target: rateLimits.key,
          set: { count: 1, resetAt: now + windowMs },
        })
        .run();
      return { allowed: true, retryAfterSeconds: 0 };
    }
    if (existing.count >= maxAttempts) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      };
    }
    db.update(rateLimits)
      .set({ count: existing.count + 1 })
      .where(eq(rateLimits.key, key))
      .run();
    return { allowed: true, retryAfterSeconds: 0 };
  })();
}

export function clearRateLimit(key: string): void {
  getDb().delete(rateLimits).where(eq(rateLimits.key, key)).run();
}
