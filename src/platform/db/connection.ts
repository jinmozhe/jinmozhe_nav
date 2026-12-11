import fs from "node:fs";
import path from "node:path";

import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";

import { getConfig } from "@/platform/config";
import { AppError } from "@/shared/kernel";

import { schema } from "./schema";

export type DatabaseConnection = Readonly<{
  sqlite: Database.Database;
  db: ReturnType<typeof drizzle<typeof schema>>;
  path: string;
  close: () => void;
}>;

function ensureParentDirectory(databasePath: string): void {
  fs.mkdirSync(path.dirname(databasePath), { recursive: true });
}

function verifyPragma(sqlite: Database.Database, name: string, expected: string | number): void {
  const rows = sqlite.pragma(name) as Array<Record<string, string | number>>;
  const row = rows[0];
  const actual = row ? Object.values(row)[0] : undefined;
  if (String(actual).toLowerCase() !== String(expected).toLowerCase()) {
    throw new AppError("DATABASE_ERROR", `SQLite PRAGMA ${name} 校验失败`, 500, {
      expected,
      actual,
    });
  }
}

export function createDatabaseConnection(databasePath: string): DatabaseConnection {
  ensureParentDirectory(databasePath);
  const sqlite = new Database(databasePath);

  try {
    sqlite.pragma("journal_mode = WAL");
    sqlite.pragma("synchronous = FULL");
    sqlite.pragma("foreign_keys = ON");
    sqlite.pragma("busy_timeout = 5000");
    verifyPragma(sqlite, "journal_mode", "wal");
    verifyPragma(sqlite, "synchronous", 2);
    verifyPragma(sqlite, "foreign_keys", 1);
    verifyPragma(sqlite, "busy_timeout", 5000);
  } catch (error) {
    sqlite.close();
    throw error;
  }

  return {
    sqlite,
    db: drizzle(sqlite, { schema }),
    path: databasePath,
    close: () => sqlite.close(),
  };
}

const globalForDb = globalThis as typeof globalThis & {
  __navSqliteConnection?: DatabaseConnection | undefined;
};

let singleton: DatabaseConnection | undefined;

export function getDatabaseConnection(): DatabaseConnection {
  if (process.env.APP_ENV === "test") {
    singleton ??= createDatabaseConnection(getConfig().databasePath);
    return singleton;
  }
  const targetPath = getConfig().databasePath;
  if (!globalForDb.__navSqliteConnection || globalForDb.__navSqliteConnection.path !== targetPath) {
    globalForDb.__navSqliteConnection?.close();
    globalForDb.__navSqliteConnection = createDatabaseConnection(targetPath);
  }
  return globalForDb.__navSqliteConnection;
}

export function getDb(): DatabaseConnection["db"] {
  return getDatabaseConnection().db;
}

export function closeDatabaseForTests(): void {
  if (process.env.APP_ENV !== "test") {
    throw new Error("仅允许在测试环境关闭数据库单例");
  }
  singleton?.close();
  singleton = undefined;
}

export function runIntegrityCheck(sqlite = getDatabaseConnection().sqlite): void {
  const result = sqlite.pragma("quick_check") as Array<Record<string, string>>;
  const value = result[0] ? Object.values(result[0])[0] : undefined;
  if (value !== "ok") {
    throw new AppError("DATABASE_ERROR", "SQLite 完整性校验失败", 500);
  }
}
