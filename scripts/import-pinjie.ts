import "dotenv/config";

import fs from "node:fs";
import path from "node:path";

import { eq } from "drizzle-orm";
import sharp from "sharp";

import { getConfig } from "../src/platform/config";
import { createDatabaseConnection, runIntegrityCheck } from "../src/platform/db/connection";
import {
  categories,
  siteAccounts,
  sites,
  siteSettings,
  siteTags,
  tags,
} from "../src/platform/db/schema";
import { newId, normalizeHttpUrl } from "../src/shared/kernel";

interface ExportPayload {
  categories: Array<{
    id: string;
    name: string;
    icon_key: string | null;
    description: string;
    sort_order: number;
    is_active: boolean;
    requires_login: boolean;
    created_at_ms: number;
    updated_at_ms: number;
  }>;
  tags: Array<{
    id: string;
    name: string;
    description: string;
    sort_order: number;
    is_active: boolean;
    created_at_ms: number;
    updated_at_ms: number;
  }>;
  sites: Array<{
    id: string;
    name: string;
    url: string;
    description: string;
    category_id: string | null;
    icon_source_path: string | null;
    sort_order: number;
    is_published: boolean;
    is_pinned: boolean;
    deleted_at_ms: number | null;
    created_at_ms: number;
    updated_at_ms: number;
  }>;
  site_tags: Array<{ site_id: string; tag_id: string }>;
  site_accounts: Array<{
    id: string;
    site_id: string;
    label: string;
    username: string;
    password: string;
    notes: string;
    sort_order: number;
    is_active: boolean;
    created_at_ms: number;
    updated_at_ms: number;
  }>;
  site_settings: {
    name?: string;
    title?: string;
    description?: string;
    keywords?: string;
    logo_source_path?: string | null;
  } | null;
}

async function encodeWebpLogo(sourcePath: string, logosRoot: string): Promise<string> {
  const buffer = fs.readFileSync(sourcePath);
  const key = newId();
  const targetDir = path.join(logosRoot, key);
  fs.mkdirSync(targetDir, { recursive: true });

  await Promise.all(
    [64, 128].map((size) =>
      sharp(buffer, { animated: false, failOn: "error", limitInputPixels: 16_777_216 })
        .rotate()
        .resize(size, size, {
          fit: "contain",
          background: { r: 0, g: 0, b: 0, alpha: 0 },
          withoutEnlargement: false,
        })
        .webp({ quality: 82 })
        .toFile(path.join(targetDir, `${size}.webp`)),
    ),
  );
  return key;
}

async function main(): Promise<void> {
  const exportFilePath = process.argv[2];
  if (!exportFilePath) {
    throw new Error("请传入导出 JSON 文件路径作为参数");
  }

  const raw = fs.readFileSync(exportFilePath, "utf8");
  const payload = JSON.parse(raw) as ExportPayload;
  const config = getConfig();
  const logosRoot = path.join(config.uploadsPath, "logos");
  fs.mkdirSync(logosRoot, { recursive: true });

  // 对源图标按文件路径去重转换，避免重复生成多份 WebP
  const uniqueSources = new Set<string>();
  for (const site of payload.sites) {
    if (site.icon_source_path) uniqueSources.add(site.icon_source_path);
  }
  if (payload.site_settings?.logo_source_path) {
    uniqueSources.add(payload.site_settings.logo_source_path);
  }

  const sourceToLogoKey = new Map<string, string>();
  const failedIcons: string[] = [];

  for (const srcPath of uniqueSources) {
    if (!fs.existsSync(srcPath)) {
      failedIcons.push(`文件不存在: ${srcPath}`);
      continue;
    }
    try {
      const key = await encodeWebpLogo(srcPath, logosRoot);
      sourceToLogoKey.set(srcPath, key);
    } catch (error) {
      failedIcons.push(`转换失败 ${path.basename(srcPath)}: ${error instanceof Error ? error.message : "unknown"}`);
    }
  }

  const connection = createDatabaseConnection(config.databasePath);
  try {
    connection.sqlite.transaction(() => {
      const db = connection.db;
      // 幂等清理现有导航业务数据（保留 admin_config / admin_sessions / rate_limits）
      db.delete(siteAccounts).run();
      db.delete(siteTags).run();
      db.delete(sites).run();
      db.delete(tags).run();
      db.delete(categories).run();

      if (payload.categories.length > 0) {
        db.insert(categories)
          .values(
            payload.categories.map((c) => ({
              id: c.id,
              name: c.name,
              iconKey: c.icon_key,
              description: c.description,
              sortOrder: c.sort_order,
              isActive: c.is_active,
              requiresLogin: c.requires_login,
              createdAt: c.created_at_ms,
              updatedAt: c.updated_at_ms,
            })),
          )
          .run();
      }

      if (payload.tags.length > 0) {
        db.insert(tags)
          .values(
            payload.tags.map((t) => ({
              id: t.id,
              name: t.name,
              description: t.description,
              sortOrder: t.sort_order,
              isActive: t.is_active,
              createdAt: t.created_at_ms,
              updatedAt: t.updated_at_ms,
            })),
          )
          .run();
      }

      if (payload.sites.length > 0) {
        const siteRows = payload.sites.map((s) => {
          const normalized = normalizeHttpUrl(s.url);
          const logoKey = s.icon_source_path ? (sourceToLogoKey.get(s.icon_source_path) ?? null) : null;
          return {
            id: s.id,
            name: s.name,
            nameSearch: s.name.trim().toLowerCase(),
            url: normalized.url,
            host: normalized.host,
            description: s.description,
            categoryId: s.category_id,
            logoKey,
            sortOrder: s.sort_order,
            isPublished: s.is_published,
            isPinned: s.is_pinned,
            deletedAt: s.deleted_at_ms,
            createdAt: s.created_at_ms,
            updatedAt: s.updated_at_ms,
          };
        });
        for (let i = 0; i < siteRows.length; i += 40) {
          db.insert(sites).values(siteRows.slice(i, i + 40)).run();
        }
      }

      if (payload.site_tags.length > 0) {
        for (let i = 0; i < payload.site_tags.length; i += 200) {
          db.insert(siteTags)
            .values(payload.site_tags.slice(i, i + 200).map((st) => ({ siteId: st.site_id, tagId: st.tag_id })))
            .run();
        }
      }

      if (payload.site_accounts.length > 0) {
        db.insert(siteAccounts)
          .values(
            payload.site_accounts.map((a) => ({
              id: a.id,
              siteId: a.site_id,
              label: a.label,
              username: a.username,
              password: a.password,
              notes: a.notes,
              sortOrder: a.sort_order,
              isActive: a.is_active,
              createdAt: a.created_at_ms,
              updatedAt: a.updated_at_ms,
            })),
          )
          .run();
      }

      if (payload.site_settings) {
        const brand = payload.site_settings;
        const brandLogoKey = brand.logo_source_path ? (sourceToLogoKey.get(brand.logo_source_path) ?? null) : null;
        const existingSetting = db.select().from(siteSettings).where(eq(siteSettings.id, "default")).get();
        const now = Date.now();
        const siteName = typeof brand.name === "string" && brand.name ? brand.name : "拾径导航";
        const siteTitle = typeof brand.title === "string" && brand.title ? brand.title : "拾径导航 · 实用网站与在线工具导航";
        const siteDescription = typeof brand.description === "string" ? brand.description : "";
        const siteKeywords = Array.isArray(brand.keywords)
          ? (brand.keywords as unknown[]).map((v) => String(v)).join(",")
          : typeof brand.keywords === "string"
            ? brand.keywords
            : "";

        if (existingSetting) {
          db.update(siteSettings)
            .set({
              siteName,
              siteTitle,
              siteDescription,
              siteKeywords,
              siteLogoKey: brandLogoKey ?? existingSetting.siteLogoKey,
              updatedAt: now,
            })
            .where(eq(siteSettings.id, "default"))
            .run();
        } else {
          db.insert(siteSettings)
            .values({
              id: "default",
              siteName,
              siteTitle,
              siteDescription,
              siteKeywords,
              siteLogoKey: brandLogoKey,
              updatedAt: now,
            })
            .run();
        }
      }
    })();

    runIntegrityCheck(connection.sqlite);
    process.stdout.write(
      JSON.stringify(
        {
          importedCategories: payload.categories.length,
          importedTags: payload.tags.length,
          importedSites: payload.sites.length,
          importedSiteTags: payload.site_tags.length,
          importedAccounts: payload.site_accounts.length,
          convertedLogos: sourceToLogoKey.size,
          failedIcons,
        },
        null,
        2,
      ) + "\n",
    );
  } finally {
    connection.close();
  }
}

await main();
