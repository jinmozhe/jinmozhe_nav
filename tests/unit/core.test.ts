import { describe, expect, it } from "vitest";

import { hashPassword, verifyPassword } from "@/features/auth/password";
import { siteAccountInputSchema } from "@/features/sites/validators";
import { parseXSites, XSitesError } from "@/features/sites/x-sites";
import { buildPaginationItems, clampPage, normalizeHttpUrl } from "@/shared/kernel";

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

describe("标准分页页码序列计算", () => {
  it("总页数不超过 7 页时应返回完整页码", () => {
    expect(buildPaginationItems(1, 4)).toEqual([
      { type: "page", page: 1 },
      { type: "page", page: 2 },
      { type: "page", page: 3 },
      { type: "page", page: 4 },
    ]);
    expect(buildPaginationItems(4, 7)).toHaveLength(7);
  });

  it("总页数超过 7 页时应在开头、中间、末尾正确折叠省略号", () => {
    expect(buildPaginationItems(2, 12)).toEqual([
      { type: "page", page: 1 },
      { type: "page", page: 2 },
      { type: "page", page: 3 },
      { type: "page", page: 4 },
      { type: "page", page: 5 },
      { type: "ellipsis", key: "right" },
      { type: "page", page: 12 },
    ]);

    expect(buildPaginationItems(6, 12)).toEqual([
      { type: "page", page: 1 },
      { type: "ellipsis", key: "left" },
      { type: "page", page: 5 },
      { type: "page", page: 6 },
      { type: "page", page: 7 },
      { type: "ellipsis", key: "right" },
      { type: "page", page: 12 },
    ]);

    expect(buildPaginationItems(11, 12)).toEqual([
      { type: "page", page: 1 },
      { type: "ellipsis", key: "left" },
      { type: "page", page: 8 },
      { type: "page", page: 9 },
      { type: "page", page: 10 },
      { type: "page", page: 11 },
      { type: "page", page: 12 },
    ]);
  });

  it("越界页码应安全收敛到有效范围", () => {
    expect(clampPage(0, 4)).toBe(1);
    expect(clampPage(99, 4)).toBe(4);
    expect(clampPage(Number.NaN, 4)).toBe(1);
  });
});

describe("外网账号输入校验", () => {
  it("仅用户名与密码为必填项，邮箱选填且需符合邮箱格式", () => {
    const minimal = siteAccountInputSchema.safeParse({
      username: "demo_user",
      password: "plain-password",
    });
    expect(minimal.success).toBe(true);
    if (minimal.success) {
      expect(minimal.data.email).toBe("");
      expect(minimal.data.notes).toBe("");
    }

    const withEmail = siteAccountInputSchema.safeParse({
      username: "demo_user",
      password: "plain-password",
      email: "reset@example.com",
    });
    expect(withEmail.success).toBe(true);

    expect(siteAccountInputSchema.safeParse({ username: "", password: "123" }).success).toBe(false);
    expect(siteAccountInputSchema.safeParse({ username: "demo", password: "" }).success).toBe(false);
    expect(siteAccountInputSchema.safeParse({ username: "demo", password: "   " }).success).toBe(false);
    expect(
      siteAccountInputSchema.safeParse({
        username: "demo",
        password: "123",
        email: "not-an-email",
      }).success,
    ).toBe(false);
  });
});
