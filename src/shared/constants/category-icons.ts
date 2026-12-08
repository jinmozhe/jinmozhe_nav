export const CATEGORY_ICON_KEYS = [
  "code",
  "book",
  "tool",
  "app",
  "globe",
  "cloud",
  "database",
  "api",
  "design",
  "image",
  "video",
  "music",
  "ai",
  "chart",
  "education",
  "news",
  "community",
  "shopping",
  "game",
  "security",
] as const;

export type CategoryIconKey = (typeof CATEGORY_ICON_KEYS)[number];

export const CATEGORY_ICON_LABELS: Record<CategoryIconKey, string> = {
  code: "开发编程",
  book: "文档阅读",
  tool: "实用工具",
  app: "应用软件",
  globe: "综合门户",
  cloud: "云服务",
  database: "数据存储",
  api: "接口服务",
  design: "创意设计",
  image: "图片素材",
  video: "视频影音",
  music: "音乐音频",
  ai: "人工智能",
  chart: "数据分析",
  education: "学习教育",
  news: "新闻资讯",
  community: "社区论坛",
  shopping: "购物消费",
  game: "游戏娱乐",
  security: "安全隐私",
};

export function isCategoryIconKey(value: string): value is CategoryIconKey {
  return (CATEGORY_ICON_KEYS as readonly string[]).includes(value);
}
