import { z } from "zod";

/** 系统保留的一级路径，禁止配置为独立导航页后缀以免覆盖前台、后台或保留 404 红线路由 */
export const RESERVED_PRIVATE_SLUGS = new Set([
  "top",
  "soman",
  "login",
  "admin",
  "api",
  "robots.txt",
  "sitemap.xml",
  "favicon.ico",
  "_next",
  "manifest.json",
  "manifest.webmanifest",
  "icon",
  "apple-icon",
  "opengraph-image",
  "twitter-image",
]);

export const privateNavSlugSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/^\/+/, "").toLowerCase())
  .refine(
    (value) => value === "" || /^[a-z0-9][a-z0-9_-]{0,63}$/.test(value),
    "独立页路径仅支持字母、数字、下划线或连字符，长度 1 至 64 位（留空表示关闭）",
  )
  .refine((value) => !RESERVED_PRIVATE_SLUGS.has(value), "该路径为系统保留路径，请更换其他名称");

export const siteSettingsInputSchema = z.object({
  siteName: z.string().trim().min(1, "请输入站点名称").max(80, "站点名称最多 80 个字符"),
  siteTitle: z.string().trim().min(1, "请输入浏览器标题").max(160, "浏览器标题最多 160 个字符"),
  siteDescription: z.string().trim().max(500, "站点描述最多 500 个字符").default(""),
  siteKeywords: z.string().trim().max(300, "关键词最多 300 个字符").default(""),
  footerCopyright: z.string().trim().max(120, "页脚版权后缀最多 120 个字符").default(""),
  privateNavSlug: privateNavSlugSchema.default("x"),
});

export type SiteSettingsInput = z.infer<typeof siteSettingsInputSchema>;
