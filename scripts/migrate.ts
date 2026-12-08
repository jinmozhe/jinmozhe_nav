import "dotenv/config";

import fs from "node:fs";
import path from "node:path";

import { migrate } from "drizzle-orm/better-sqlite3/migrator";

import { getConfig } from "../src/platform/config";
import { createDatabaseConnection, runIntegrityCheck } from "../src/platform/db/connection";

function main(): void {
  const config = getConfig();
  fs.mkdirSync(path.dirname(config.databasePath), { recursive: true });

  const connection = createDatabaseConnection(config.databasePath);
  try {
    migrate(connection.db, { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
    runIntegrityCheck(connection.sqlite);
    process.stdout.write(`数据库迁移完成: ${connection.path}\n`);
  } finally {
    connection.close();
  }
}

main();
