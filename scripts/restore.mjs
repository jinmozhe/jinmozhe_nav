import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import Database from "better-sqlite3";

import { backupDatabase } from "./backup.mjs";

/** 读取项目根目录 .env 中的指定配置项 */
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

/** 校验目标 SQLite 文件完整性 */
function assertSqliteIntegrity(filePath) {
  const db = new Database(filePath, { readonly: true, fileMustExist: true });
  try {
    const integrity = db.pragma("integrity_check", { simple: true });
    if (integrity !== "ok") {
      throw new Error(`SQLite 完整性校验失败: ${String(integrity)}`);
    }
  } finally {
    db.close();
  }
}

/** 从已校验的备份快照恢复 SQLite 数据库（恢复前自动保留当前库的回滚副本） */
export async function restoreDatabase({ databasePath, backupPath, safetyBackupDir }) {
  const resolvedTarget = path.resolve(databasePath);
  const resolvedBackup = path.resolve(backupPath);

  if (!fs.existsSync(resolvedBackup)) {
    throw new Error(`备份文件不存在: ${resolvedBackup}`);
  }
  if (resolvedTarget === resolvedBackup) {
    throw new Error("备份文件与目标数据库路径相同，无需恢复");
  }

  // 先校验待恢复备份文件本身健康
  assertSqliteIntegrity(resolvedBackup);

  fs.mkdirSync(path.dirname(resolvedTarget), { recursive: true });

  let preRestoreBackupPath = null;
  if (fs.existsSync(resolvedTarget)) {
    const safeDir = safetyBackupDir
      ? path.resolve(safetyBackupDir)
      : path.resolve(path.dirname(resolvedTarget), "../backups");
    const safeFile = path.join(safeDir, `pre-restore-${Date.now()}.db`);
    const snapshot = await backupDatabase({
      databasePath: resolvedTarget,
      outputPath: safeFile,
    });
    preRestoreBackupPath = snapshot.outputPath;
  }

  // 拷贝到同目录临时文件后替换，并清理旧 WAL/SHM 残余避免状态错位
  const stagedPath = `${resolvedTarget}.restore-${process.pid}-${Date.now()}`;
  fs.copyFileSync(resolvedBackup, stagedPath);
  try {
    assertSqliteIntegrity(stagedPath);
    fs.rmSync(`${resolvedTarget}-wal`, { force: true });
    fs.rmSync(`${resolvedTarget}-shm`, { force: true });
    fs.renameSync(stagedPath, resolvedTarget);
  } catch (error) {
    fs.rmSync(stagedPath, { force: true });
    throw error;
  }

  // 恢复后以标准 WAL 配置重新打开并验证
  const verified = new Database(resolvedTarget);
  try {
    verified.pragma("journal_mode = WAL");
    verified.pragma("foreign_keys = ON");
    const check = verified.pragma("quick_check", { simple: true });
    if (check !== "ok") {
      throw new Error(`恢复后数据库校验失败: ${String(check)}`);
    }
  } finally {
    verified.close();
  }

  return {
    databasePath: resolvedTarget,
    restoredFrom: resolvedBackup,
    preRestoreBackupPath,
  };
}

function parseCliArgs(argv) {
  let backupFile = "";
  let confirmed = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--confirm") {
      confirmed = true;
    } else if (arg === "--from" && argv[i + 1]) {
      backupFile = argv[i + 1];
      i += 1;
    } else if (arg && !arg.startsWith("-")) {
      backupFile = arg;
    }
  }
  return { backupFile, confirmed };
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  const { backupFile, confirmed } = parseCliArgs(process.argv.slice(2));
  if (!backupFile) {
    process.stderr.write("用法: node scripts/restore.mjs <备份文件路径> --confirm\n");
    process.exitCode = 1;
  } else if (!confirmed) {
    process.stderr.write("安全拦截: 恢复操作将覆盖目标数据库，请先停止应用服务并显式追加 --confirm 参数。\n");
    process.exitCode = 1;
  } else {
    const databasePath =
      process.env.DATABASE_PATH?.trim() || readEnvFallback("DATABASE_PATH") || "./data/db/nav.db";
    restoreDatabase({ databasePath, backupPath: backupFile })
      .then((result) => {
        process.stdout.write(`SQLite 恢复完成: ${result.databasePath}\n`);
        process.stdout.write(`恢复来源: ${result.restoredFrom}\n`);
        if (result.preRestoreBackupPath) {
          process.stdout.write(`恢复前自动快照: ${result.preRestoreBackupPath}\n`);
        }
      })
      .catch((error) => {
        process.stderr.write(`SQLite 恢复失败: ${error instanceof Error ? error.message : String(error)}\n`);
        process.exitCode = 1;
      });
  }
}
