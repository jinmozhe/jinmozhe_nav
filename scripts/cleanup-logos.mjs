import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import Database from "better-sqlite3";

const UUID_PATTERN = /^[0-9a-f-]{36}$/i;
const DEFAULT_MIN_AGE_MS = 10 * 60 * 1000;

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

/** 扫描 uploads/logos/ 中未被数据库（含回收站站点与全局站点设置）引用的孤儿图标目录 */
export function cleanupOrphanLogos({
  databasePath,
  uploadsPath,
  dryRun = false,
  minAgeMs = DEFAULT_MIN_AGE_MS,
}) {
  const resolvedDb = path.resolve(databasePath);
  const logosRoot = path.join(path.resolve(uploadsPath), "logos");

  if (!fs.existsSync(resolvedDb)) {
    throw new Error(`数据库文件不存在: ${resolvedDb}`);
  }
  if (!fs.existsSync(logosRoot)) {
    return { scanned: 0, referenced: 0, orphans: [], removed: [], skippedRecent: [] };
  }

  const sqlite = new Database(resolvedDb, { readonly: true, fileMustExist: true });
  const referencedKeys = new Set();
  try {
    // 保留所有站点（含回收站）、独立私密导航站点以及全局品牌图标引用
    const siteRows = sqlite
      .prepare("SELECT DISTINCT logo_key FROM sites WHERE logo_key IS NOT NULL AND logo_key != ''")
      .all();
    for (const row of siteRows) {
      if (typeof row.logo_key === "string") referencedKeys.add(row.logo_key.toLowerCase());
    }
    const privateSiteRows = sqlite
      .prepare("SELECT DISTINCT logo_key FROM private_sites WHERE logo_key IS NOT NULL AND logo_key != ''")
      .all();
    for (const row of privateSiteRows) {
      if (typeof row.logo_key === "string") referencedKeys.add(row.logo_key.toLowerCase());
    }
    const settingRows = sqlite
      .prepare("SELECT DISTINCT site_logo_key FROM site_settings WHERE site_logo_key IS NOT NULL AND site_logo_key != ''")
      .all();
    for (const row of settingRows) {
      if (typeof row.site_logo_key === "string") referencedKeys.add(row.site_logo_key.toLowerCase());
    }
  } finally {
    sqlite.close();
  }

  const now = Date.now();
  const entries = fs.readdirSync(logosRoot, { withFileTypes: true });
  let scanned = 0;
  const orphans = [];
  const removed = [];
  const skippedRecent = [];

  for (const entry of entries) {
    if (!entry.isDirectory() || !UUID_PATTERN.test(entry.name)) continue;
    scanned += 1;
    const keyLower = entry.name.toLowerCase();
    if (referencedKeys.has(keyLower)) continue;

    const dirPath = path.join(logosRoot, entry.name);
    const stat = fs.statSync(dirPath);
    if (minAgeMs > 0 && now - stat.mtimeMs < minAgeMs) {
      skippedRecent.push(entry.name);
      continue;
    }

    orphans.push(entry.name);
    if (!dryRun) {
      fs.rmSync(dirPath, { recursive: true, force: true });
      removed.push(entry.name);
    }
  }

  return {
    scanned,
    referenced: referencedKeys.size,
    orphans,
    removed,
    skippedRecent,
  };
}

function parseCliArgs(argv) {
  let dryRun = false;
  let force = false;
  for (const arg of argv) {
    if (arg === "--dry-run") dryRun = true;
    if (arg === "--force") force = true;
  }
  return { dryRun, force };
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  try {
    const { dryRun, force } = parseCliArgs(process.argv.slice(2));
    const databasePath =
      process.env.DATABASE_PATH?.trim() || readEnvFallback("DATABASE_PATH") || "./data/db/nav.db";
    const uploadsPath =
      process.env.UPLOADS_PATH?.trim() || readEnvFallback("UPLOADS_PATH") || "./data/uploads";

    const result = cleanupOrphanLogos({
      databasePath,
      uploadsPath,
      dryRun,
      minAgeMs: force ? 0 : DEFAULT_MIN_AGE_MS,
    });

    process.stdout.write(
      `图标扫描完成: 共 ${result.scanned} 组，数据库引用 ${result.referenced} 组，孤儿 ${result.orphans.length} 组${
        result.skippedRecent.length > 0 ? `，保护期内跳过 ${result.skippedRecent.length} 组` : ""
      }${dryRun ? "（仅预览未删除）" : `，已清理 ${result.removed.length} 组`}\n`,
    );
  } catch (error) {
    process.stderr.write(`孤儿图标清理失败: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
