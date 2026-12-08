import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import Database from "better-sqlite3";

const KEY_LEN = 64;

function readEnvFallback(key) {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return undefined;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;
    const name = line.slice(0, eqIndex).trim();
    if (name !== key) continue;
    return line.slice(eqIndex + 1).trim().replace(/^["']|["']$/g, "");
  }
  return undefined;
}

/** 与 src/features/auth/password.ts 保持完全一致的 scrypt 哈希格式 */
export function hashAdminPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, KEY_LEN).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

/** 在纯 Node 运行时初始化或重置单管理员账户（重置时同时递增会话版本并清理旧会话） */
export function initAdminAccount({ databasePath, username = "soman", password }) {
  const cleanUser = String(username ?? "").trim();
  const cleanPass = String(password ?? "");

  if (!cleanUser || cleanUser.length > 64) {
    throw new Error("管理员用户名长度必须为 1 至 64 个字符");
  }
  if (cleanPass.length < 6 || cleanPass.length > 128) {
    throw new Error("管理员密码长度必须为 6 至 128 个字符");
  }

  const resolvedDb = path.resolve(databasePath);
  if (!fs.existsSync(resolvedDb)) {
    throw new Error(`数据库文件不存在，请先执行迁移: ${resolvedDb}`);
  }

  const sqlite = new Database(resolvedDb);
  try {
    sqlite.pragma("foreign_keys = ON");
    sqlite.pragma("busy_timeout = 5000");

    const now = Date.now();
    const passwordHash = hashAdminPassword(cleanUser ? cleanPass : "");
    const existing = sqlite
      .prepare("SELECT id, username, session_version FROM admin_config WHERE id = 'default'")
      .get();

    const runTx = sqlite.transaction(() => {
      if (existing) {
        const nextVersion = Number(existing.session_version) + 1;
        sqlite
          .prepare(
            "UPDATE admin_config SET username = ?, password_hash = ?, session_version = ?, updated_at = ? WHERE id = 'default'",
          )
          .run(cleanUser, passwordHash, nextVersion, now);
        sqlite.prepare("DELETE FROM admin_sessions").run();
        return { mode: "updated", username: cleanUser, sessionVersion: nextVersion };
      }

      sqlite
        .prepare(
          "INSERT INTO admin_config (id, username, password_hash, session_version, created_at, updated_at) VALUES ('default', ?, ?, 1, ?, ?)",
        )
        .run(cleanUser, passwordHash, now, now);
      return { mode: "created", username: cleanUser, sessionVersion: 1 };
    });

    return runTx();
  } finally {
    sqlite.close();
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  try {
    const databasePath =
      process.env.DATABASE_PATH?.trim() || readEnvFallback("DATABASE_PATH") || "./data/db/nav.db";
    const username = process.env.ADMIN_USERNAME?.trim() || "soman";
    const password = process.env.ADMIN_PASSWORD ?? "";

    const result = initAdminAccount({ databasePath, username, password });
    if (result.mode === "updated") {
      process.stdout.write(
        `已重置管理员密码（用户名: ${result.username}，会话版本: ${result.sessionVersion}），旧会话已全部失效\n`,
      );
    } else {
      process.stdout.write(`已创建管理员账户（用户名: ${result.username}）\n`);
    }
  } catch (error) {
    process.stderr.write(`管理员初始化失败: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
