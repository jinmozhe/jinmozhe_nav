import "server-only";

import fs from "node:fs";

import { getConfig } from "@/platform/config";
import { getDatabaseConnection, runIntegrityCheck } from "@/platform/db";

export function checkSystemReadiness(): void {
  const config = getConfig();
  const connection = getDatabaseConnection();
  runIntegrityCheck(connection.sqlite);
  fs.accessSync(config.uploadsPath, fs.constants.R_OK | fs.constants.W_OK);
}
