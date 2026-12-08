import { z } from "zod";

import { CATEGORY_ICON_KEYS } from "@/shared/constants/category-icons";

export const categoryInputSchema = z.object({
  name: z.string().trim().min(1, "请输入分类名称").max(100, "分类名称最多 100 个字符"),
  iconKey: z
    .union([z.enum(CATEGORY_ICON_KEYS), z.literal(""), z.null(), z.undefined()])
    .transform((value) => (value ? value : null)),
  description: z.string().trim().max(1000, "分类说明最多 1000 个字符").default(""),
  sortOrder: z.coerce.number().int().min(-1_000_000).max(1_000_000).default(0),
  isActive: z.boolean().default(true),
  requiresLogin: z.boolean().default(false),
});

export type CategoryInput = z.infer<typeof categoryInputSchema>;
