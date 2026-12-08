import "dotenv/config";

import { eq } from "drizzle-orm";
import { z } from "zod";

import { hashPassword } from "../src/features/auth/password";
import { getConfig } from "../src/platform/config";
import { createDatabaseConnection } from "../src/platform/db/connection";
import { adminConfig } from "../src/platform/db/schema";

const envInputSchema = z.object({
  ADMIN_USERNAME: z.string().trim().min(1).max(64).default("soman"),
  ADMIN_PASSWORD: z.string().min(6).max(128),
});

function main(): void {
  const input = envInputSchema.parse(process.env);
  const config = getConfig();
  const connection = createDatabaseConnection(config.databasePath);
  try {
    const now = Date.now();
    const passwordHash = hashPassword(input.ADMIN_PASSWORD);
    const existing = connection.db.select().from(adminConfig).where(eq(adminConfig.id, "default")).get();

    if (existing) {
      connection.db
        .update(adminConfig)
        .set({
          username: input.ADMIN_USERNAME,
          passwordHash,
          sessionVersion: existing.sessionVersion + 1,
          updatedAt: now,
        })
        .where(eq(adminConfig.id, "default"))
        .run();
      process.stdout.write(`已重置管理员密码（用户名: ${input.ADMIN_USERNAME}），旧会话已全部失效\n`);
    } else {
      connection.db
        .insert(adminConfig)
        .values({
          id: "default",
          username: input.ADMIN_USERNAME,
          passwordHash,
          sessionVersion: 1,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      process.stdout.write(`已创建管理员账户（用户名: ${input.ADMIN_USERNAME}）\n`);
    }
  } finally {
    connection.close();
  }
}

main();
