import { describe, expect, it } from "vitest";

import { hashPassword, verifyPassword } from "@/features/auth/password";
import { parseXSites, XSitesError } from "@/features/sites/x-sites";
import { normalizeHttpUrl } from "@/shared/kernel";

describe("密码哈希与校验", () => {
  it("应正确生成加盐哈希并拒绝错误密码", () => {
    const hash = hashPassword("StrongPass#2026");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(verifyPassword("StrongPass#2026", hash)).toBe(true);
    expect(verifyPassword("WrongPass", hash)).toBe(false);
  });
});

describe("URL 与 X-Sites 校验", () => {
  it("只接受标准 HTTP(S) 且无内嵌凭据的网址", () => {
    const res = normalizeHttpUrl("  https://Docs.Example.com/path?a=1 ");
    expect(res.url).toBe("https://Docs.Example.com/path?a=1");
    expect(res.host).toBe("docs.example.com");
    expect(() => normalizeHttpUrl("javascript:alert(1)")).toThrow();
    expect(() => normalizeHttpUrl("https://user:pass@example.com")).toThrow();
  });

  it("解析合法 X-Sites JSON 并拒绝重复链接", () => {
    const parsed = parseXSites(
      JSON.stringify([{ name: "示例站", url: "https://example.com", description: "测试描述" }]),
    );
    expect(parsed).toHaveLength(1);
    expect(() =>
      parseXSites(
        JSON.stringify([
          { name: "A", url: "https://dup.com", description: "" },
          { name: "B", url: "https://dup.com", description: "" },
        ]),
      ),
    ).toThrow(XSitesError);
  });
});
