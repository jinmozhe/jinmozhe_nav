import { z } from "zod";

export const tagInputSchema = z.object({
  name: z.string().trim().min(1, "请输入标签名称").max(100, "标签名称最多 100 个字符"),
  description: z.string().trim().max(1000, "标签说明最多 1000 个字符").default(""),
  sortOrder: z.coerce.number().int().min(-1_000_000).max(1_000_000).default(0),
  isActive: z.boolean().default(true),
});

export type TagInput = z.infer<typeof tagInputSchema>;
