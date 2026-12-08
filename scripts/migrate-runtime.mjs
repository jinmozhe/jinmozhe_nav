import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import Database from "better-sqlite3";

const databasePath = process.env.DATABASE_PATH?.trim();
if (!databasePath) {
  throw new Error("必须设置 DATABASE_PATH 环境变量");
}

const migrationsDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../drizzle");
const journalPath = path.join(migrationsDirectory, "meta", "_journal.json");
const journal = JSON.parse(fs.readFileSync(journalPath, "utf8"));

if (!Array.isArray(journal.entries)) {
  throw new Error("无效的 Drizzle 迁移日志");
}

fs.mkdirSync(path.dirname(databasePath), { recursive: true });
const sqlite = new Database(databasePath);

try {
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("synchronous = FULL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS "__drizzle_migrations" (
      id SERIAL PRIMARY KEY,
      hash text NOT NULL,
      created_at numeric
    )
  `);

  const lastMigration = sqlite
    .prepare('SELECT id, hash, created_at FROM "__drizzle_migrations" ORDER BY created_at DESC LIMIT 1')
    .get();
  const lastAppliedAt = Number(lastMigration?.created_at ?? 0);

  sqlite.exec("BEGIN");
  try {
    for (const entry of journal.entries) {
      if (typeof entry?.tag !== "string" || !Number.isFinite(entry?.when)) {
        throw new Error("无效的 Drizzle 迁移记录");
      }
      if (entry.when <= lastAppliedAt) continue;

      const migrationPath = path.resolve(migrationsDirectory, `${entry.tag}.sql`);
      if (path.dirname(migrationPath) !== migrationsDirectory) {
        throw new Error(`非法迁移文件名: ${entry.tag}`);
      }

      const migrationSql = fs.readFileSync(migrationPath, "utf8");
      for (const statement of migrationSql.split("--> statement-breakpoint")) {
        sqlite.exec(statement);
      }

      const hash = crypto.createHash("sha256").update(migrationSql).digest("hex");
      sqlite.prepare('INSERT INTO "__drizzle_migrations" (hash, created_at) VALUES (?, ?)').run(hash, entry.when);
    }

    sqlite.exec("COMMIT");
  } catch (error) {
    if (sqlite.inTransaction) sqlite.exec("ROLLBACK");
    throw error;
  }

  const integrity = sqlite.pragma("quick_check", { simple: true });
  if (integrity !== "ok") {
    throw new Error(`SQLite 完整性校验失败: ${String(integrity)}`);
  }

  process.stdout.write(`数据库迁移完成: ${databasePath}\n`);
} finally {
  sqlite.close();
}
