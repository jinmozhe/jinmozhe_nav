import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { extractSiteMetadata, fetchSiteMetadata, isPublicAddress } from "@/features/sites/metadata";
import { resetConfigForTests } from "@/platform/config";
import { processLogoBuffer, removeLogoFiles, resolveLogoFile } from "@/platform/storage";

describe("SSRF 防护与网页元信息解析", () => {
  it("阻断私网、环回与链路本地地址，仅放行公网单播地址", () => {
    expect(isPublicAddress("127.0.0.1")).toBe(false);
    expect(isPublicAddress("10.0.0.1")).toBe(false);
    expect(isPublicAddress("172.16.12.5")).toBe(false);
    expect(isPublicAddress("192.168.1.10")).toBe(false);
    expect(isPublicAddress("169.254.169.254")).toBe(false);
    expect(isPublicAddress("::1")).toBe(false);
    expect(isPublicAddress("fc00::1")).toBe(false);
    expect(isPublicAddress("fe80::1")).toBe(false);
    expect(isPublicAddress("not-an-ip")).toBe(false);

    expect(isPublicAddress("1.1.1.1")).toBe(true);
    expect(isPublicAddress("8.8.8.8")).toBe(true);
    expect(isPublicAddress("2606:4700:4700::1111")).toBe(true);
  });

  it("抓取入口应拒绝内网主机、localhost 及非标准端口", async () => {
    await expect(fetchSiteMetadata("http://localhost/admin")).rejects.toThrow("仅支持抓取公网网址");
    await expect(fetchSiteMetadata("http://127.0.0.1/status")).rejects.toThrow("仅支持抓取公网网址");
    await expect(fetchSiteMetadata("http://10.0.0.1/internal")).rejects.toThrow("仅支持抓取公网网址");
    await expect(fetchSiteMetadata("https://example.com:8443/")).rejects.toThrow("仅支持标准 HTTP(S) 端口抓取");
    await expect(fetchSiteMetadata("file:///etc/passwd")).rejects.toThrow();
  });

  it("正确解析 HTML 标题、描述回退、Base 与 Favicon", () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <base href="https://assets.example.com/" />
          <title>  示例   工具箱  </title>
          <meta property="og:description" content="来自 OpenGraph 的简介" />
          <link rel="shortcut icon" href="/icons/app.png" />
        </head>
        <body></body>
      </html>
    `;
    const meta = extractSiteMetadata(html);
    expect(meta.title).toBe("示例 工具箱");
    expect(meta.description).toBe("来自 OpenGraph 的简介");
    expect(meta.faviconHref).toBe("/icons/app.png");
    expect(meta.baseHref).toBe("https://assets.example.com/");
  });
});

describe("图片安全校验与 WebP 重编码管道", () => {
  let tempDir = "";

  beforeAll(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "nav-logo-test-"));
    process.env.UPLOADS_PATH = tempDir;
    resetConfigForTests();
  });

  afterAll(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("将合法 PNG 重编码为 64x64 与 128x128 WebP 并支持安全清理", async () => {
    const pngBuffer = await sharp({
      create: {
        width: 160,
        height: 160,
        channels: 4,
        background: { r: 185, g: 71, b: 28, alpha: 1 },
      },
    })
      .png()
      .toBuffer();

    const key = await processLogoBuffer(pngBuffer);
    const file64 = resolveLogoFile(key, 64);
    const file128 = resolveLogoFile(key, 128);
    expect(fs.existsSync(file64)).toBe(true);
    expect(fs.existsSync(file128)).toBe(true);

    const meta64 = await sharp(fs.readFileSync(file64)).metadata();
    const meta128 = await sharp(fs.readFileSync(file128)).metadata();
    expect(meta64.format).toBe("webp");
    expect(meta64.width).toBe(64);
    expect(meta64.height).toBe(64);
    expect(meta128.format).toBe("webp");
    expect(meta128.width).toBe(128);
    expect(meta128.height).toBe(128);

    removeLogoFiles(key);
    expect(() => resolveLogoFile(key, 64)).toThrow("Logo 不存在");
  });

  it("拒绝 SVG、空文件、伪造魔数以及非法路径穿越键", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    await expect(processLogoBuffer(svg)).rejects.toThrow("Logo 只接受 JPEG、PNG 或 WebP 位图");
    await expect(processLogoBuffer(Buffer.alloc(0))).rejects.toThrow("Logo 文件必须小于或等于 2 MiB");

    // 伪造 PNG 文件头但正文损坏
    const fakePng = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.from("corrupted")]);
    await expect(processLogoBuffer(fakePng)).rejects.toThrow("Logo 文件无法安全解码");

    expect(() => resolveLogoFile("../etc/passwd", 64)).toThrow("Logo 不存在");
  });
});
