import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createCategoryRecord, listVisibleCategories } from "@/features/categories/repository";
import {
  canAccessLogoKey,
  findVisibleSiteById,
  listPublicSiteGroups,
  listPublicSites,
  listSiteAccountsRecord,
  purgeSitesRecord,
  saveSiteAccountRecord,
  saveSiteRecord,
  softDeleteSitesRecord,
} from "@/features/sites/repository";
import { resetConfigForTests } from "@/platform/config";
import { closeDatabaseForTests, getDatabaseConnection } from "@/platform/db";

describe("SQLite 数据隔离与可见性控制", () => {
  let tempDir = "";

  beforeAll(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "nav-db-test-"));
    process.env.DATABASE_PATH = path.join(tempDir, "test.db");
    resetConfigForTests();
    closeDatabaseForTests();
    const conn = getDatabaseConnection();
    migrate(conn.db, { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
  });

  afterAll(() => {
    closeDatabaseForTests();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("未登录用户无法读取仅登录可见分类、受限站点、受限图标及账号资料", () => {
    const publicCat = createCategoryRecord({
      name: "公开开发",
      iconKey: "code",
      description: "",
      sortOrder: 1,
      isActive: true,
      requiresLogin: false,
    });
    const privateCat = createCategoryRecord({
      name: "内部系统",
      iconKey: "security",
      description: "",
      sortOrder: 2,
      isActive: true,
      requiresLogin: true,
    });

    const pubSite = saveSiteRecord({
      name: "GitHub",
      url: "https://github.com",
      description: "开源代码平台",
      categoryId: publicCat.id,
      tagIds: [],
      logoKey: "11111111-1111-4111-8111-111111111111",
      sortOrder: 10,
      isPublished: true,
      isPinned: true,
    });

    const privSite = saveSiteRecord({
      name: "1Panel 面板",
      url: "https://panel.internal.test",
      description: "服务器运维",
      categoryId: privateCat.id,
      tagIds: [],
      logoKey: "22222222-2222-4222-8222-222222222222",
      sortOrder: 10,
      isPublished: true,
      isPinned: true,
    });

    saveSiteAccountRecord(privSite.siteId, {
      label: "运维主号",
      username: "admin",
      password: "secret-password",
      notes: "内部备注",
      sortOrder: 0,
      isActive: true,
    });

    // 公开身份检查
    expect(listVisibleCategories(false).map((c) => c.id)).toEqual([publicCat.id]);
    expect(listPublicSiteGroups(false).map((g) => g.category.id)).toEqual([publicCat.id]);
    expect(listPublicSites({ isAuthenticated: false, page: 1, pageSize: 24, pinnedOnly: true }).total).toBe(1);
    expect(findVisibleSiteById(privSite.siteId, false)).toBeNull();
    expect(canAccessLogoKey("11111111-1111-4111-8111-111111111111", false)).toBe(true);
    expect(canAccessLogoKey("22222222-2222-4222-8222-222222222222", false)).toBe(false);

    // 管理员已登录身份检查
    expect(listVisibleCategories(true)).toHaveLength(2);
    expect(listPublicSiteGroups(true)).toHaveLength(2);
    expect(listPublicSites({ isAuthenticated: true, page: 1, pageSize: 24, pinnedOnly: true }).total).toBe(2);
    expect(findVisibleSiteById(privSite.siteId, true)?.name).toBe("1Panel 面板");
    expect(canAccessLogoKey("22222222-2222-4222-8222-222222222222", true)).toBe(true);
    expect(listSiteAccountsRecord(privSite.siteId)[0]?.password).toBe("secret-password");

    // 软删除后必须先在回收站才能永久删除，且禁止直接对未删除站点永久删除
    expect(() => purgeSitesRecord([pubSite.siteId])).toThrow();
    expect(softDeleteSitesRecord([pubSite.siteId])).toBe(1);
    expect(findVisibleSiteById(pubSite.siteId, true)).toBeNull();
    const purged = purgeSitesRecord([pubSite.siteId]);
    expect(purged.purgedCount).toBe(1);
  });
});
