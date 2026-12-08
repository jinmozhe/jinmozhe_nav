import {
  Blocks,
  BookOpen,
  ChartColumn,
  Cloud,
  Code,
  Database,
  Folder,
  Gamepad2,
  Globe,
  GraduationCap,
  Image,
  MessageCircle,
  Music,
  Newspaper,
  Palette,
  Plug,
  Shield,
  ShoppingBag,
  Sparkles,
  Video,
  Wrench,
  type LucideIcon,
} from "lucide-react";

import { isCategoryIconKey, type CategoryIconKey } from "@/shared/constants/category-icons";

const ICON_MAP: Record<CategoryIconKey, LucideIcon> = {
  code: Code,
  book: BookOpen,
  tool: Wrench,
  app: Blocks,
  globe: Globe,
  cloud: Cloud,
  database: Database,
  api: Plug,
  design: Palette,
  image: Image,
  video: Video,
  music: Music,
  ai: Sparkles,
  chart: ChartColumn,
  education: GraduationCap,
  news: Newspaper,
  community: MessageCircle,
  shopping: ShoppingBag,
  game: Gamepad2,
  security: Shield,
};

export function CategoryIcon({
  value,
  size = 18,
}: {
  value: string | null | undefined;
  size?: number;
}) {
  const Icon = value && isCategoryIconKey(value) ? ICON_MAP[value] : Folder;
  return <Icon size={size} aria-hidden="true" />;
}
