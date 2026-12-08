import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "管理控制台",
  robots: "noindex, nofollow",
};

export default function SomanLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
