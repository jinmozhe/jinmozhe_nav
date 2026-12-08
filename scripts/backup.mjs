import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import Database from "better-sqlite3";

/** 读取项目根目录 .env 中的指定配置项（仅当环境变量未显式设置时作为兜底） */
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

/** 生成可读的时间戳文件名片段 */
function formatTimestamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    "-",
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join("");
}

/** 对 SQLite 数据库执行在线一致性热备并校验备份完整性 */
export async function backupDatabase({ databasePath, outputPath }) {
  const resolvedSource = path.resolve(databasePath);
  if (!fs.existsSync(resolvedSource)) {
    throw new Error(`源数据库不存在: ${resolvedSource}`);
  }

  const defaultOutDir = path.resolve(path.dirname(resolvedSource), "../backups");
  const resolvedTarget = path.resolve(
    outputPath || path.join(defaultOutDir, `nav-${formatTimestamp()}.db`),
  );

  if (resolvedSource === resolvedTarget) {
    throw new Error("备份输出路径不能与源数据库路径相同");
  }

  fs.mkdirSync(path.dirname(resolvedTarget), { recursive: true });
  const tempTarget = `${resolvedTarget}.tmp-${process.pid}-${Date.now()}`;

  const source = new Database(resolvedSource, { readonly: true, fileMustExist: true });
  try {
    source.pragma("busy_timeout = 5000");
    await source.backup(tempTarget);
  } catch (error) {
    fs.rmSync(tempTarget, { force: true });
    throw error;
  } finally {
    source.close();
  }

  // 只读打开备份快照并校验完整性，防止产出损坏备份
  const verifyDb = new Database(tempTarget, { readonly: true, fileMustExist: true });
  try {
    const integrity = verifyDb.pragma("integrity_check", { simple: true });
    if (integrity !== "ok") {
      throw new Error(`备份文件完整性校验失败: ${String(integrity)}`);
    }
  } catch (error) {
    verifyDb.close();
    fs.rmSync(tempTarget, { force: true });
    throw error;
  }
  verifyDb.close();

  fs.renameSync(tempTarget, resolvedTarget);
  const stat = fs.statSync(resolvedTarget);
  return {
    sourcePath: resolvedSource,
    outputPath: resolvedTarget,
    sizeBytes: stat.size,
  };
}

function parseCliArgs(argv) {
  let outPath = "";
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--out" && argv[i + 1]) {
      outPath = argv[i + 1];
      i += 1;
    } else if (arg && !arg.startsWith("-")) {
      outPath = arg;
    }
  }
  return { outPath };
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  const { outPath } = parseCliArgs(process.argv.slice(2));
  const databasePath =
    process.env.DATABASE_PATH?.trim() || readEnvFallback("DATABASE_PATH") || "./data/db/nav.db";

  backupDatabase({ databasePath, outputPath: outPath || undefined })
    .then((result) => {
      process.stdout.write(
        `SQLite 备份完成: ${result.outputPath} (${result.sizeBytes} bytes)\n`,
      );
    })
    .catch((error) => {
      process.stderr.write(`SQLite 备份失败: ${error instanceof Error ? error.message : String(error)}\n`);
      process.exitCode = 1;
    });
}
