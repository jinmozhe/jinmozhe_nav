import { sql } from "drizzle-orm";
import { check, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/** 一级导航分类表 */
export const categories = sqliteTable(
  "categories",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    iconKey: text("icon_key"),
    description: text("description").notNull().default(""),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    requiresLogin: integer("requires_login", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("categories_name_unique").on(sql`lower(${table.name})`),
    index("categories_sort_idx").on(table.sortOrder),
  ],
);

/** 导航标签表 */
export const tags = sqliteTable(
  "tags",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("tags_name_unique").on(sql`lower(${table.name})`),
    index("tags_sort_idx").on(table.sortOrder),
  ],
);

/** 导航站点表 */
export const sites = sqliteTable(
  "sites",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    nameSearch: text("name_search").notNull(),
    url: text("url").notNull(),
    host: text("host").notNull(),
    description: text("description").notNull().default(""),
    categoryId: text("category_id").references(() => categories.id, { onDelete: "restrict" }),
    logoKey: text("logo_key"),
    sortOrder: integer("sort_order").notNull().default(1_000_000),
    isPublished: integer("is_published", { mode: "boolean" }).notNull().default(false),
    isPinned: integer("is_pinned", { mode: "boolean" }).notNull().default(false),
    deletedAt: integer("deleted_at"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    index("sites_public_idx").on(table.deletedAt, table.isPublished, table.categoryId, table.sortOrder),
    index("sites_name_search_idx").on(table.nameSearch),
    index("sites_host_idx").on(table.host),
    index("sites_logo_key_idx").on(table.logoKey),
  ],
);

/** 站点与标签多对多关联表 */
export const siteTags = sqliteTable(
  "site_tags",
  {
    siteId: text("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    tagId: text("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.siteId, table.tagId] }),
    index("site_tags_tag_id_idx").on(table.tagId),
  ],
);

/** 站点外网账号与明文密码备注表 */
export const siteAccounts = sqliteTable(
  "site_accounts",
  {
    id: text("id").primaryKey(),
    siteId: text("site_id")
      .notNull()
      .references(() => sites.id, { onDelete: "cascade" }),
    label: text("label").notNull().default(""),
    email: text("email").notNull().default(""),
    username: text("username").notNull().default(""),
    password: text("password").notNull().default(""),
    notes: text("notes").notNull().default(""),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    index("site_accounts_site_id_idx").on(table.siteId),
    check("site_accounts_nonempty", sql`length(${table.username}) + length(${table.password}) + length(${table.notes}) > 0`),
  ],
);

/** 独立私密导航站点表（替代原 x-sites.json，完全入库管理） */
export const privateSites = sqliteTable(
  "private_sites",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    url: text("url").notNull(),
    description: text("description").notNull().default(""),
    logoKey: text("logo_key"),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("private_sites_url_unique").on(table.url),
    index("private_sites_sort_idx").on(table.isActive, table.sortOrder),
    index("private_sites_logo_key_idx").on(table.logoKey),
  ],
);

/** 独立私密导航站点外网账号与明文密码备注表 */
export const privateSiteAccounts = sqliteTable(
  "private_site_accounts",
  {
    id: text("id").primaryKey(),
    privateSiteId: text("private_site_id")
      .notNull()
      .references(() => privateSites.id, { onDelete: "cascade" }),
    label: text("label").notNull().default(""),
    email: text("email").notNull().default(""),
    username: text("username").notNull().default(""),
    password: text("password").notNull().default(""),
    notes: text("notes").notNull().default(""),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    index("private_site_accounts_site_id_idx").on(table.privateSiteId),
    check(
      "private_site_accounts_nonempty",
      sql`length(${table.username}) + length(${table.password}) + length(${table.notes}) > 0`,
    ),
  ],
);

/** 独立私密导航专属标签表 */
export const privateTags = sqliteTable(
  "private_tags",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("private_tags_name_unique").on(sql`lower(${table.name})`),
    index("private_tags_sort_idx").on(table.sortOrder),
  ],
);

/** 独立私密导航站点与专属标签多对多关联表 */
export const privateSiteTags = sqliteTable(
  "private_site_tags",
  {
    privateSiteId: text("private_site_id")
      .notNull()
      .references(() => privateSites.id, { onDelete: "cascade" }),
    tagId: text("tag_id")
      .notNull()
      .references(() => privateTags.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.privateSiteId, table.tagId] }),
    index("private_site_tags_tag_id_idx").on(table.tagId),
  ],
);

/** 全局站点资料设置表 */
export const siteSettings = sqliteTable("site_settings", {
  id: text("id").primaryKey(),
  siteName: text("site_name").notNull().default("拾径导航"),
  siteTitle: text("site_title").notNull().default("拾径导航 · 实用网站与在线工具导航"),
  siteDescription: text("site_description")
    .notNull()
    .default("拾径导航汇集实用网站与在线工具，通过分类、标签和名称搜索，快速找到所需资源，让日常上网更省心。"),
  siteKeywords: text("site_keywords").notNull().default("拾径导航,网址导航,实用网站,在线工具,资源导航"),
  footerCopyright: text("footer_copyright").notNull().default(""),
  privateNavSlug: text("private_nav_slug").notNull().default("x"),
  siteLogoKey: text("site_logo_key"),
  updatedAt: integer("updated_at").notNull(),
});
