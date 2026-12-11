import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { extractSiteMetadata, fetchSiteMetadata, isPublicAddress } from "@/features/sites/metadata";
import { loadConfig, resetConfigForTests } from "@/platform/config";
import { processLogoBuffer, removeLogoFiles, resolveLogoFile } from "@/platform/storage";

/** 构造包含嵌入式 PNG 帧的标准 ICO 缓冲区 */
function buildPngIco(pngBuffer: Buffer, width: number, height: number): Buffer {
  const header = Buffer.alloc(6 + 16);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header[6] = width >= 256 ? 0 : width;
  header[7] = height >= 256 ? 0 : height;
  header[8] = 0;
  header[9] = 0;
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(pngBuffer.length, 14);
  header.writeUInt32LE(22, 18);
  return Buffer.concat([header, pngBuffer]);
}

/** 构造包含 32-bit BGRA DIB 帧的标准 ICO 缓冲区 */
function build32BitDibIco(width: number, height: number): Buffer {
  const dibHeader = Buffer.alloc(40);
  dibHeader.writeUInt32LE(40, 0);
  dibHeader.writeInt32LE(width, 4);
  dibHeader.writeInt32LE(height * 2, 8);
  dibHeader.writeUInt16LE(1, 12);
  dibHeader.writeUInt16LE(32, 14);
  dibHeader.writeUInt32LE(0, 16);

  const xorBytes = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    xorBytes[i * 4] = 28; // B
    xorBytes[i * 4 + 1] = 71; // G
    xorBytes[i * 4 + 2] = 185; // R
    xorBytes[i * 4 + 3] = 255; // A
  }
  const andStride = Math.floor((width + 31) / 32) * 4;
  const andBytes = Buffer.alloc(andStride * height);
  const frame = Buffer.concat([dibHeader, xorBytes, andBytes]);

  const header = Buffer.alloc(6 + 16);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header[6] = width;
  header[7] = height;
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(frame.length, 14);
  header.writeUInt32LE(22, 18);
  return Buffer.concat([header, frame]);
}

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
    expect(meta.iconCandidates).toEqual(["/icons/app.png"]);
    expect(meta.baseHref).toBe("https://assets.example.com/");
  });

  it("多图标候选应按清晰度排序并自动跳过 SVG", () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <link rel="icon" type="image/svg+xml" href="/logo.svg" />
          <link rel="icon" sizes="16x16" href="/small.ico" />
          <link rel="apple-touch-icon" sizes="180x180" href="/apple-180.png" />
          <link rel="icon" type="image/png" sizes="64x64" href="/icon-64.png" />
        </head>
      </html>
    `;
    const meta = extractSiteMetadata(html);
    expect(meta.iconCandidates).toEqual(["/apple-180.png", "/icon-64.png", "/small.ico"]);
  });

  it("抓取代理与 Favicon 兜底配置项正确解析并拦截非法协议", () => {
    const baseEnv: NodeJS.ProcessEnv = {
      NODE_ENV: "test",
      APP_ENV: "test",
      APP_ORIGIN: "http://127.0.0.1:3000",
      AUTH_SECRET: "a".repeat(40),
      DATABASE_PATH: "./data/db/test.db",
      UPLOADS_PATH: "./data/uploads",
      LOG_LEVEL: "silent",
    };

    const defaultCfg = loadConfig(baseEnv);
    expect(defaultCfg.fetchProxyUrl).toBeUndefined();
    expect(defaultCfg.fetchFaviconFallback).toBe(true);

    const proxyCfg = loadConfig({
      ...baseEnv,
      FETCH_PROXY_URL: "socks5h://127.0.0.1:7890",
      FETCH_FAVICON_FALLBACK: "false",
    });
    expect(proxyCfg.fetchProxyUrl).toBe("socks5h://127.0.0.1:7890");
    expect(proxyCfg.fetchFaviconFallback).toBe(false);

    expect(() =>
      loadConfig({
        ...baseEnv,
        FETCH_PROXY_URL: "ftp://127.0.0.1:21",
      }),
    ).toThrow("FETCH_PROXY_URL");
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

  it("支持安全解码嵌入式 PNG 与 32-bit DIB 格式 ICO 并重编码为 WebP", async () => {
    const pngBuffer = await sharp({
      create: {
        width: 64,
        height: 64,
        channels: 4,
        background: { r: 242, g: 107, b: 56, alpha: 1 },
      },
    })
      .png()
      .toBuffer();

    const pngIcoKey = await processLogoBuffer(buildPngIco(pngBuffer, 64, 64));
    const pngIcoMeta = await sharp(fs.readFileSync(resolveLogoFile(pngIcoKey, 64))).metadata();
    expect(pngIcoMeta.format).toBe("webp");
    expect(pngIcoMeta.width).toBe(64);
    removeLogoFiles(pngIcoKey);

    const dibIcoKey = await processLogoBuffer(build32BitDibIco(32, 32));
    const dibIcoMeta = await sharp(fs.readFileSync(resolveLogoFile(dibIcoKey, 128))).metadata();
    expect(dibIcoMeta.format).toBe("webp");
    expect(dibIcoMeta.width).toBe(128);
    removeLogoFiles(dibIcoKey);

    // 畸形 ICO 头部应安全拒绝
    const brokenIco = Buffer.from([0x00, 0x00, 0x01, 0x00, 0x01, 0x00, ...new Array(16).fill(0xff)]);
    await expect(processLogoBuffer(brokenIco)).rejects.toThrow("ICO 图标文件无法安全解码");
  });

  it("拒绝 SVG、空文件、伪造魔数以及非法路径穿越键", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    await expect(processLogoBuffer(svg)).rejects.toThrow("Logo 只接受 JPEG、PNG、WebP 或 ICO 图标");
    await expect(processLogoBuffer(Buffer.alloc(0))).rejects.toThrow("Logo 文件必须小于或等于 2 MiB");

    // 伪造 PNG 文件头但正文损坏
    const fakePng = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.from("corrupted")]);
    await expect(processLogoBuffer(fakePng)).rejects.toThrow("Logo 文件无法安全解码");

    expect(() => resolveLogoFile("../etc/passwd", 64)).toThrow("Logo 不存在");
  });
});
