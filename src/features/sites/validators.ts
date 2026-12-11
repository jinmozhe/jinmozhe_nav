import { z } from "zod";

export const siteInputSchema = z.object({
  name: z.string().trim().min(1, "请输入站点名称").max(100, "站点名称最多 100 个字符"),
  url: z.string().trim().min(1, "请输入网址").max(2000, "网址最多 2000 个字符"),
  description: z.string().trim().max(2000, "简介最多 2000 个字符").default(""),
  categoryId: z
    .union([z.string().uuid(), z.literal(""), z.null(), z.undefined()])
    .transform((value) => (value ? value : null)),
  tagIds: z.array(z.string().uuid()).max(100, "最多关联 100 个标签").default([]),
  logoKey: z
    .union([z.string().uuid(), z.literal(""), z.null(), z.undefined()])
    .transform((value) => (value ? value : null)),
  sortOrder: z.coerce.number().int().min(-1_000_000).max(1_000_000).default(1_000_000),
  isPublished: z.boolean().default(false),
  isPinned: z.boolean().default(false),
});

export const siteAccountInputSchema = z.object({
  username: z.string().trim().min(1, "请输入用户名").max(500, "用户名最多 500 个字符"),
  password: z
    .string()
    .min(1, "请输入密码")
    .max(10000, "密码长度超出限制")
    .refine((value) => value.trim().length > 0, { message: "请输入密码" }),
  email: z
    .string()
    .trim()
    .max(320, "邮箱最多 320 个字符")
    .refine((value) => !value || z.email().safeParse(value).success, {
      message: "请输入有效的邮箱地址",
    })
    .default(""),
  notes: z.string().max(10000, "备注长度超出限制").default(""),
  sortOrder: z.coerce.number().int().min(-1_000_000).max(1_000_000).default(0),
  isActive: z.boolean().default(true),
});

export type SiteInput = z.infer<typeof siteInputSchema>;
export type SiteAccountInput = z.infer<typeof siteAccountInputSchema>;
