import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createCategoryRecord, listVisibleCategories } from "@/features/categories/repository";
import { savePrivateNavSlugRecord } from "@/features/settings/repository";
import {
  canAccessLogoKey,
  countVisibleSitesInCategory,
  findVisibleSiteById,
  isLogoKeyReferenced,
  listCrossTagsForCategory,
  listPublicSiteGroups,
  listPublicSites,
  listSiteAccountsRecord,
  purgeSitesRecord,
  saveSiteAccountRecord,
  saveSiteRecord,
  softDeleteSitesRecord,
} from "@/features/sites/repository";
import { createTagRecord } from "@/features/tags/repository";
import {
  deletePrivateSiteRecord,
  listPublicPrivateSitesRecord,
  savePrivateSiteRecordWithLogo,
  togglePrivateSiteActiveRecord,
} from "@/features/sites/x-sites";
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
      email: "ops@example.com",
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
    expect(listSiteAccountsRecord(privSite.siteId)[0]?.email).toBe("ops@example.com");

    // 软删除后必须先在回收站才能永久删除，且禁止直接对未删除站点永久删除
    expect(() => purgeSitesRecord([pubSite.siteId])).toThrow();
    expect(softDeleteSitesRecord([pubSite.siteId])).toBe(1);
    expect(findVisibleSiteById(pubSite.siteId, true)).toBeNull();
    const purged = purgeSitesRecord([pubSite.siteId]);
    expect(purged.purgedCount).toBe(1);
  });

  it("独立私密导航站点图标仅管理员登录后可访问，并正确追踪引用", () => {
    const logoA = "33333333-3333-4333-8333-333333333333";
    const logoB = "44444444-4444-4444-8444-444444444444";

    const created = savePrivateSiteRecordWithLogo({
      name: "带图标独立站",
      url: "https://x-logo.example.com/",
      description: "测试独立站点图标",
      logoKey: logoA,
      sortOrder: 1,
      isActive: true,
    });
    expect(created.record.logoKey).toBe(logoA);
    expect(created.oldLogoKeyToClean).toBeNull();
    expect(listPublicPrivateSitesRecord()[0]?.logoKey).toBe(logoA);
    expect(isLogoKeyReferenced(logoA)).toBe(true);

    // 独立私密导航页仅管理员登录后可访问，未登录即使路径开启且站点启用也禁止读取图标
    savePrivateNavSlugRecord("x");
    expect(canAccessLogoKey(logoA, false)).toBe(false);
    expect(canAccessLogoKey(logoA, true)).toBe(true);

    // 停用后未登录仍禁止访问，管理员可继续访问
    togglePrivateSiteActiveRecord(created.record.id, false);
    expect(canAccessLogoKey(logoA, false)).toBe(false);
    expect(canAccessLogoKey(logoA, true)).toBe(true);

    // 关闭独立页访问路径（留空）后同样仅管理员可读
    togglePrivateSiteActiveRecord(created.record.id, true);
    savePrivateNavSlugRecord("");
    expect(canAccessLogoKey(logoA, false)).toBe(false);
    expect(canAccessLogoKey(logoA, true)).toBe(true);
    savePrivateNavSlugRecord("x");

    // 更换图标应返回待清理的旧 logoKey
    const updated = savePrivateSiteRecordWithLogo(
      {
        name: "带图标独立站",
        url: "https://x-logo.example.com/",
        description: "已更新图标",
        logoKey: logoB,
        sortOrder: 1,
        isActive: true,
      },
      created.record.id,
    );
    expect(updated.record.logoKey).toBe(logoB);
    expect(updated.oldLogoKeyToClean).toBe(logoA);
    expect(isLogoKeyReferenced(logoA)).toBe(false);
    expect(isLogoKeyReferenced(logoB)).toBe(true);

    // 删除记录应返回当前 logoKey 便于清理磁盘文件
    expect(deletePrivateSiteRecord(created.record.id)).toBe(logoB);
    expect(isLogoKeyReferenced(logoB)).toBe(false);
  });

  it("仅管理员登录后可见分类准确统计分类内全部标签并支持按标签筛选站点", () => {
    const restrictedCat = createCategoryRecord({
      name: "私密工具",
      iconKey: "security",
      description: "仅管理员可见的工具分类",
      sortOrder: 3,
      isActive: true,
      requiresLogin: true,
    });
    const otherCat = createCategoryRecord({
      name: "其他公开分类",
      iconKey: "tool",
      description: "",
      sortOrder: 4,
      isActive: true,
      requiresLogin: false,
    });

    const tagOps = createTagRecord({
      name: "运维监控",
      description: "",
      sortOrder: 1,
      isActive: true,
    });
    const tagDb = createTagRecord({
      name: "数据库",
      description: "",
      sortOrder: 2,
      isActive: true,
    });
    const tagDisabled = createTagRecord({
      name: "已停用标签",
      description: "",
      sortOrder: 3,
      isActive: false,
    });
    const tagOther = createTagRecord({
      name: "仅其他分类标签",
      description: "",
      sortOrder: 4,
      isActive: true,
    });

    saveSiteRecord({
      name: "Grafana",
      url: "https://grafana.internal.test",
      description: "监控面板",
      categoryId: restrictedCat.id,
      tagIds: [tagOps.id, tagDisabled.id],
      logoKey: null,
      sortOrder: 1,
      isPublished: true,
      isPinned: false,
    });
    saveSiteRecord({
      name: "Prometheus & DB",
      url: "https://prom-db.internal.test",
      description: "双标签站点",
      categoryId: restrictedCat.id,
      tagIds: [tagOps.id, tagDb.id],
      logoKey: null,
      sortOrder: 2,
      isPublished: true,
      isPinned: false,
    });
    // 未发布草稿不应计入前台标签与总数
    saveSiteRecord({
      name: "未发布内部站",
      url: "https://draft.internal.test",
      description: "草稿",
      categoryId: restrictedCat.id,
      tagIds: [tagOther.id],
      logoKey: null,
      sortOrder: 3,
      isPublished: false,
      isPinned: false,
    });
    // 其他分类使用同一标签的站点不应混入当前分类筛选结果
    saveSiteRecord({
      name: "公开监控工具",
      url: "https://public-ops.example.com",
      description: "其他分类站点",
      categoryId: otherCat.id,
      tagIds: [tagOps.id, tagOther.id],
      logoKey: null,
      sortOrder: 1,
      isPublished: true,
      isPinned: false,
    });

    // 未登录不得读取该受限分类的标签与总数
    expect(listCrossTagsForCategory(restrictedCat.id, false)).toEqual([]);
    expect(countVisibleSitesInCategory(restrictedCat.id, false)).toBe(0);

    // 管理员已登录可读取该分类下全部启用标签及准确站点数
    expect(countVisibleSitesInCategory(restrictedCat.id, true)).toBe(2);
    expect(listCrossTagsForCategory(restrictedCat.id, true)).toEqual([
      { id: tagOps.id, name: "运维监控", siteCount: 2 },
      { id: tagDb.id, name: "数据库", siteCount: 1 },
    ]);

    // 点击“运维监控”仅显示当前分类下带该标签的 2 个站点（不包含其他分类站点）
    const opsFiltered = listPublicSites({
      isAuthenticated: true,
      page: 1,
      pageSize: 24,
      categoryId: restrictedCat.id,
      tagId: tagOps.id,
    });
    expect(opsFiltered.total).toBe(2);
    expect(opsFiltered.items.map((item) => item.name)).toEqual(["Grafana", "Prometheus & DB"]);

    // 点击“数据库”仅显示当前分类下带该标签的 1 个站点
    const dbFiltered = listPublicSites({
      isAuthenticated: true,
      page: 1,
      pageSize: 24,
      categoryId: restrictedCat.id,
      tagId: tagDb.id,
    });
    expect(dbFiltered.total).toBe(1);
    expect(dbFiltered.items.map((item) => item.name)).toEqual(["Prometheus & DB"]);
  });
});
