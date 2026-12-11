import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import Database from "better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { hashPassword, verifyPassword } from "@/features/auth/password";
import {
  checkAndIncrementRateLimit,
  clearRateLimit,
  createSession,
  deleteOtherSessions,
  deleteSessionById,
  findValidSessionByTokenHash,
  listActiveSessions,
  updateAdminPasswordAndBumpVersion,
  upsertAdminAccount,
} from "@/features/auth/repository";
import { createCategoryRecord } from "@/features/categories/repository";
import { readSiteSettings, savePrivateNavSlugRecord, saveSiteSettingsRecord } from "@/features/settings/repository";
import { privateNavSlugSchema } from "@/features/settings/validators";
import { listAdminSites, saveSiteRecord, softDeleteSitesRecord } from "@/features/sites/repository";
import {
  deletePrivateSiteAccountRecord,
  deletePrivateSiteRecord,
  deletePrivateTagRecord,
  importPrivateSitesRecord,
  listAdminPrivateSitesRecord,
  listAdminPrivateTagsRecord,
  listPrivateSiteAccountsRecord,
  listPublicPrivateSitesRecord,
  listPublicPrivateTagsRecord,
  savePrivateSiteAccountRecord,
  savePrivateSiteRecord,
  savePrivateTagRecord,
  togglePrivateSiteAccountActiveRecord,
  togglePrivateSiteActiveRecord,
  togglePrivateTagActiveRecord,
} from "@/features/sites/x-sites";
import { resetConfigForTests } from "@/platform/config";
import { closeDatabaseForTests, getDatabaseConnection } from "@/platform/db";

type BackupModule = {
  backupDatabase: (opts: { databasePath: string; outputPath?: string }) => Promise<{
    sourcePath: string;
    outputPath: string;
    sizeBytes: number;
  }>;
};

type RestoreModule = {
  restoreDatabase: (opts: {
    databasePath: string;
    backupPath: string;
    safetyBackupDir?: string;
  }) => Promise<{
    databasePath: string;
    restoredFrom: string;
    preRestoreBackupPath: string | null;
  }>;
};

type AdminInitRuntimeModule = {
  initAdminAccount: (opts: {
    databasePath: string;
    username?: string;
    password: string;
  }) => { mode: "created" | "updated"; username: string; sessionVersion: number };
};

type CleanupLogosModule = {
  cleanupOrphanLogos: (opts: {
    databasePath: string;
    uploadsPath: string;
    dryRun?: boolean;
    minAgeMs?: number;
  }) => {
    scanned: number;
    referenced: number;
    orphans: string[];
    removed: string[];
    skippedRecent: string[];
  };
};

describe("认证会话、限流、设置持久化与 SQLite 备份恢复", () => {
  let tempDir = "";
  let dbPath = "";

  beforeAll(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "nav-auth-ops-test-"));
    dbPath = path.join(tempDir, "db", "nav.db");
    process.env.DATABASE_PATH = dbPath;
    resetConfigForTests();
    closeDatabaseForTests();
    const conn = getDatabaseConnection();
    migrate(conn.db, { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
  });

  afterAll(() => {
    closeDatabaseForTests();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("支持多会话管理，且修改密码自增版本后旧会话全部失效", () => {
    const admin = upsertAdminAccount({
      username: "soman",
      passwordHash: hashPassword("InitialPass#2026"),
    });
    expect(admin.sessionVersion).toBe(1);

    const expiresAt = Date.now() + 60 * 60 * 1000;
    const s1 = createSession({
      tokenHash: "token-hash-1",
      sessionVersion: admin.sessionVersion,
      ipAddress: "127.0.0.1",
      userAgent: "Browser-1",
      expiresAt,
    });
    const s2 = createSession({
      tokenHash: "token-hash-2",
      sessionVersion: admin.sessionVersion,
      ipAddress: "127.0.0.2",
      userAgent: "Browser-2",
      expiresAt,
    });
    createSession({
      tokenHash: "token-hash-3",
      sessionVersion: admin.sessionVersion,
      ipAddress: "127.0.0.3",
      userAgent: "Browser-3",
      expiresAt,
    });

    expect(findValidSessionByTokenHash("token-hash-1")?.session.id).toBe(s1.id);
    expect(listActiveSessions()).toHaveLength(3);

    expect(deleteSessionById(s2.id)).toBe(true);
    expect(listActiveSessions()).toHaveLength(2);

    expect(deleteOtherSessions(s1.id)).toBe(1);
    expect(findValidSessionByTokenHash("token-hash-3")).toBeNull();
    expect(findValidSessionByTokenHash("token-hash-1")).not.toBeNull();

    const nextHash = hashPassword("RotatedPass#2026");
    updateAdminPasswordAndBumpVersion(nextHash);

    expect(findValidSessionByTokenHash("token-hash-1")).toBeNull();
    expect(listActiveSessions()).toHaveLength(0);
    expect(verifyPassword("RotatedPass#2026", nextHash)).toBe(true);
  });

  it("登录失败限流持久化至 SQLite，超限后拦截并在清理后恢复", () => {
    const key = "login:203.0.113.10";
    expect(checkAndIncrementRateLimit(key, 3, 60_000).allowed).toBe(true);
    expect(checkAndIncrementRateLimit(key, 3, 60_000).allowed).toBe(true);
    expect(checkAndIncrementRateLimit(key, 3, 60_000).allowed).toBe(true);

    const blocked = checkAndIncrementRateLimit(key, 3, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);

    clearRateLimit(key);
    expect(checkAndIncrementRateLimit(key, 3, 60_000).allowed).toBe(true);
  });

  it("支持保存并读取包含页脚版权后缀与独立页路径的全局站点设置", () => {
    const saved = saveSiteSettingsRecord({
      siteName: "拾径导航",
      siteTitle: "拾径导航测试标题",
      siteDescription: "测试描述",
      siteKeywords: "测试,导航",
      footerCopyright: "个人效率工作台",
      privateNavSlug: "x",
    });
    expect(saved.footerCopyright).toBe("个人效率工作台");
    expect(saved.privateNavSlug).toBe("x");
    expect(readSiteSettings().footerCopyright).toBe("个人效率工作台");

    // 路径校验：拒绝系统保留路径与非法字符，支持自定义路径或留空关闭
    expect(privateNavSlugSchema.safeParse("soman").success).toBe(false);
    expect(privateNavSlugSchema.safeParse("login").success).toBe(false);
    expect(privateNavSlugSchema.safeParse("admin").success).toBe(false);
    expect(privateNavSlugSchema.safeParse("top").success).toBe(false);
    expect(privateNavSlugSchema.safeParse("a/b").success).toBe(false);
    expect(privateNavSlugSchema.parse("  /My-Priv_1  ")).toBe("my-priv_1");
    expect(privateNavSlugSchema.parse("   ")).toBe("");

    savePrivateNavSlugRecord("custom-x");
    expect(readSiteSettings().privateNavSlug).toBe("custom-x");
    savePrivateNavSlugRecord("x");
  });

  it("支持独立私密导航站点入库 CRUD、启停过滤与批量 JSON 导入去重", () => {
    const first = savePrivateSiteRecord({
      name: "私密站一",
      url: "https://priv-one.example.com/",
      description: "测试简介一",
      sortOrder: 1,
      isActive: true,
    });
    const second = savePrivateSiteRecord({
      name: "私密站二",
      url: "https://priv-two.example.com/",
      description: "测试简介二",
      sortOrder: 2,
      isActive: true,
    });

    expect(listPublicPrivateSitesRecord().map((s) => s.name)).toEqual(["私密站一", "私密站二"]);

    togglePrivateSiteActiveRecord(second.id, false);
    expect(listPublicPrivateSitesRecord().map((s) => s.name)).toEqual(["私密站一"]);
    expect(listAdminPrivateSitesRecord("私密站二")).toHaveLength(1);

    const imported = importPrivateSitesRecord([
      { name: "重复站", url: "https://priv-one.example.com/", description: "应被跳过" },
      { name: "新导入站", url: "https://priv-three.example.com/", description: "导入成功" },
    ]);
    expect(imported).toEqual({ imported: 1, skipped: 1 });
    expect(listPublicPrivateSitesRecord().map((s) => s.name)).toEqual(["私密站一", "新导入站"]);

    deletePrivateSiteRecord(first.id);
    expect(listAdminPrivateSitesRecord()).toHaveLength(2);
  });

  it("支持独立私密导航站点账号资料 CRUD、启停统计与删站级联清理", () => {
    const site = savePrivateSiteRecord({
      name: "带账号私密站",
      url: "https://priv-accounts.example.com/",
      description: "测试账号管理",
      sortOrder: 50,
      isActive: true,
    });

    const acc1 = savePrivateSiteAccountRecord(site.id, {
      email: "a@example.com",
      username: "user_a",
      password: "pass_a_plain",
      notes: "主力号",
      sortOrder: 0,
      isActive: true,
    });
    const acc2 = savePrivateSiteAccountRecord(site.id, {
      email: "",
      username: "user_b",
      password: "pass_b_plain",
      notes: "",
      sortOrder: 1,
      isActive: true,
    });

    expect(listPrivateSiteAccountsRecord(site.id)).toHaveLength(2);
    expect(listAdminPrivateSitesRecord("带账号私密站")[0]?.accountCount).toBe(2);

    // 编辑与切换状态
    const updatedAcc = savePrivateSiteAccountRecord(
      site.id,
      {
        email: "a-reset@example.com",
        username: "user_a",
        password: "pass_a_new",
        notes: "已更换密码",
        sortOrder: 0,
        isActive: true,
      },
      acc1.id,
    );
    expect(updatedAcc.password).toBe("pass_a_new");
    expect(updatedAcc.email).toBe("a-reset@example.com");

    togglePrivateSiteAccountActiveRecord(site.id, acc2.id, false);
    expect(listPrivateSiteAccountsRecord(site.id).find((a) => a.id === acc2.id)?.isActive).toBe(false);

    deletePrivateSiteAccountRecord(site.id, acc2.id);
    expect(listPrivateSiteAccountsRecord(site.id)).toHaveLength(1);
    expect(listAdminPrivateSitesRecord("带账号私密站")[0]?.accountCount).toBe(1);

    // 删除独立站点时应级联清理关联账号表记录
    deletePrivateSiteRecord(site.id);
    const verifyConn = new Database(dbPath, { readonly: true });
    try {
      const remain = verifyConn
        .prepare("SELECT COUNT(*) AS total FROM private_site_accounts WHERE private_site_id = ?")
        .get(site.id) as { total: number };
      expect(remain.total).toBe(0);
    } finally {
      verifyConn.close();
    }
  });

  it("支持独立私密导航页专属标签 CRUD、站点绑定筛选与删除解绑", () => {
    const tagSearch = savePrivateTagRecord({ name: "搜索引擎", sortOrder: 1, isActive: true });
    const tagBackup = savePrivateTagRecord({ name: "备用资源", sortOrder: 2, isActive: true });

    // 拒绝忽略大小写的重名标签
    expect(() => savePrivateTagRecord({ name: "搜索引擎", sortOrder: 3, isActive: true })).toThrow();

    const siteWithTag = savePrivateSiteRecord({
      name: "带标签独立站",
      url: "https://tagged-priv.example.com/",
      description: "测试独立标签关联",
      tagIds: [tagSearch.id, tagBackup.id],
      sortOrder: 60,
      isActive: true,
    });
    expect(siteWithTag.tags.map((t) => t.name)).toEqual(["搜索引擎", "备用资源"]);
    expect(listAdminPrivateTagsRecord().find((t) => t.id === tagSearch.id)?.siteCount).toBe(1);
    expect(listAdminPrivateSitesRecord(undefined, tagSearch.id).map((s) => s.id)).toEqual([siteWithTag.id]);

    // 停用标签后前台标签列表与站点标签水合自动隐藏该标签
    togglePrivateTagActiveRecord(tagBackup.id, false);
    expect(listPublicPrivateTagsRecord().map((t) => t.name)).toEqual(["搜索引擎"]);
    const publicSite = listPublicPrivateSitesRecord().find((s) => s.id === siteWithTag.id);
    expect(publicSite?.tags?.map((t) => t.name)).toEqual(["搜索引擎"]);

    // 删除标签只解除关联，不删除独立站点本身
    deletePrivateTagRecord(tagBackup.id);
    expect(listAdminPrivateSitesRecord("带标签独立站")[0]?.tags.map((t) => t.name)).toEqual(["搜索引擎"]);

    deletePrivateSiteRecord(siteWithTag.id);
    deletePrivateTagRecord(tagSearch.id);
  });

  it("支持后台站点列表按已发布、草稿与已置顶状态准确筛选", () => {
    const cat = createCategoryRecord({
      name: "状态筛选分类",
      iconKey: "app",
      description: "",
      sortOrder: 10,
      isActive: true,
      requiresLogin: false,
    });
    saveSiteRecord({
      name: "普通发布站",
      url: "https://published.example.com/",
      description: "",
      categoryId: cat.id,
      tagIds: [],
      logoKey: null,
      sortOrder: 1,
      isPublished: true,
      isPinned: false,
    });
    saveSiteRecord({
      name: "草稿站",
      url: "https://draft.example.com/",
      description: "",
      categoryId: cat.id,
      tagIds: [],
      logoKey: null,
      sortOrder: 2,
      isPublished: false,
      isPinned: false,
    });
    saveSiteRecord({
      name: "置顶发布站",
      url: "https://pinned.example.com/",
      description: "",
      categoryId: cat.id,
      tagIds: [],
      logoKey: null,
      sortOrder: 3,
      isPublished: true,
      isPinned: true,
    });

    const published = listAdminSites({ page: 1, pageSize: 20, categoryId: cat.id, status: "published", deleted: false });
    const drafts = listAdminSites({ page: 1, pageSize: 20, categoryId: cat.id, status: "draft", deleted: false });
    const pinned = listAdminSites({ page: 1, pageSize: 20, categoryId: cat.id, status: "pinned", deleted: false });

    expect(published.items.map((s) => s.name)).toEqual(["普通发布站", "置顶发布站"]);
    expect(drafts.items.map((s) => s.name)).toEqual(["草稿站"]);
    expect(pinned.items.map((s) => s.name)).toEqual(["置顶发布站"]);
  });

  it("容器运行态管理员初始化脚本可安全重置密码并清理旧会话，孤儿图标脚本仅清理未引用目录", async () => {
    const adminScriptPath = path.resolve(process.cwd(), "scripts/admin-init-runtime.mjs");
    const cleanupScriptPath = path.resolve(process.cwd(), "scripts/cleanup-logos.mjs");
    const { initAdminAccount } = (await import(pathToFileURL(adminScriptPath).href)) as AdminInitRuntimeModule;
    const { cleanupOrphanLogos } = (await import(pathToFileURL(cleanupScriptPath).href)) as CleanupLogosModule;

    // 1. 准备被引用图标（活跃站点、回收站站点、独立导航站点、站点设置）与一个未引用孤儿图标
    const uploadsDir = path.join(tempDir, "uploads");
    const logosDir = path.join(uploadsDir, "logos");
    const activeLogoKey = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const trashedLogoKey = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const brandLogoKey = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const privateSiteLogoKey = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    const orphanLogoKey = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

    for (const k of [activeLogoKey, trashedLogoKey, brandLogoKey, privateSiteLogoKey, orphanLogoKey]) {
      fs.mkdirSync(path.join(logosDir, k), { recursive: true });
      fs.writeFileSync(path.join(logosDir, k, "64.webp"), "fake");
    }

    const cat = createCategoryRecord({
      name: "图标测试分类",
      iconKey: "image",
      description: "",
      sortOrder: 20,
      isActive: true,
      requiresLogin: false,
    });
    saveSiteRecord({
      name: "活跃带图标站",
      url: "https://active-logo.example.com/",
      description: "",
      categoryId: cat.id,
      tagIds: [],
      logoKey: activeLogoKey,
      sortOrder: 1,
      isPublished: true,
      isPinned: false,
    });
    const toTrash = saveSiteRecord({
      name: "回收站带图标站",
      url: "https://trashed-logo.example.com/",
      description: "",
      categoryId: cat.id,
      tagIds: [],
      logoKey: trashedLogoKey,
      sortOrder: 2,
      isPublished: false,
      isPinned: false,
    });
    softDeleteSitesRecord([toTrash.siteId]);
    savePrivateSiteRecord({
      name: "带图标独立站",
      url: "https://private-logo.example.com/",
      description: "",
      logoKey: privateSiteLogoKey,
      sortOrder: 99,
      isActive: true,
    });
    saveSiteSettingsRecord(
      {
        siteName: "拾径导航",
        siteTitle: "拾径导航",
        siteDescription: "",
        siteKeywords: "",
        footerCopyright: "",
        privateNavSlug: "x",
      },
      brandLogoKey,
    );

    const preview = cleanupOrphanLogos({
      databasePath: dbPath,
      uploadsPath: uploadsDir,
      dryRun: true,
      minAgeMs: 0,
    });
    expect(preview.orphans).toEqual([orphanLogoKey]);
    expect(preview.removed).toEqual([]);
    expect(fs.existsSync(path.join(logosDir, orphanLogoKey))).toBe(true);

    const cleaned = cleanupOrphanLogos({
      databasePath: dbPath,
      uploadsPath: uploadsDir,
      dryRun: false,
      minAgeMs: 0,
    });
    expect(cleaned.removed).toEqual([orphanLogoKey]);
    expect(fs.existsSync(path.join(logosDir, orphanLogoKey))).toBe(false);
    expect(fs.existsSync(path.join(logosDir, activeLogoKey))).toBe(true);
    expect(fs.existsSync(path.join(logosDir, trashedLogoKey))).toBe(true);
    expect(fs.existsSync(path.join(logosDir, brandLogoKey))).toBe(true);
    expect(fs.existsSync(path.join(logosDir, privateSiteLogoKey))).toBe(true);

    // 2. 验证纯 Node 管理员初始化脚本能重置密码且通过 verifyPassword
    const resetResult = initAdminAccount({
      databasePath: dbPath,
      username: "soman",
      password: "ContainerPass#2026",
    });
    expect(resetResult.mode).toBe("updated");
    const rawConn = new Database(dbPath, { readonly: true });
    try {
      const row = rawConn
        .prepare("SELECT password_hash FROM admin_config WHERE id = 'default'")
        .get() as { password_hash: string };
      expect(verifyPassword("ContainerPass#2026", row.password_hash)).toBe(true);
    } finally {
      rawConn.close();
    }
  });

  it("支持在线一致性备份并在数据变更后完整恢复", async () => {
    createCategoryRecord({
      name: "备份前分类",
      iconKey: "database",
      description: "用于验证备份恢复",
      sortOrder: 1,
      isActive: true,
      requiresLogin: false,
    });

    const backupScriptPath = path.resolve(process.cwd(), "scripts/backup.mjs");
    const restoreScriptPath = path.resolve(process.cwd(), "scripts/restore.mjs");
    const { backupDatabase } = (await import(pathToFileURL(backupScriptPath).href)) as BackupModule;
    const { restoreDatabase } = (await import(pathToFileURL(restoreScriptPath).href)) as RestoreModule;

    const backupFile = path.join(tempDir, "backups", "snapshot.db");
    const backupResult = await backupDatabase({ databasePath: dbPath, outputPath: backupFile });
    expect(fs.existsSync(backupResult.outputPath)).toBe(true);
    expect(backupResult.sizeBytes).toBeGreaterThan(0);

    // 写入备份后新增的数据，用于验证恢复能精准回到快照点
    createCategoryRecord({
      name: "备份后脏数据",
      iconKey: "tool",
      description: "",
      sortOrder: 2,
      isActive: true,
      requiresLogin: false,
    });

    // 关闭当前连接模拟停服恢复
    closeDatabaseForTests();
    const restoreResult = await restoreDatabase({
      databasePath: dbPath,
      backupPath: backupFile,
      safetyBackupDir: path.join(tempDir, "backups"),
    });
    expect(restoreResult.preRestoreBackupPath).not.toBeNull();
    expect(fs.existsSync(restoreResult.preRestoreBackupPath!)).toBe(true);

    const verifyConn = new Database(dbPath, { readonly: true });
    try {
      const names = (verifyConn.prepare("SELECT name FROM categories ORDER BY sort_order ASC").all() as Array<{ name: string }>).map(
        (r) => r.name,
      );
      expect(names).toContain("备份前分类");
      expect(names).not.toContain("备份后脏数据");
    } finally {
      verifyConn.close();
    }
  });
});
