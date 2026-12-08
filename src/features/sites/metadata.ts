import "server-only";

import { lookup } from "node:dns/promises";
import { request as httpRequest, type IncomingHttpHeaders } from "node:http";
import { request as httpsRequest, type RequestOptions } from "node:https";

import ipaddr from "ipaddr.js";
import { parse, type DefaultTreeAdapterTypes } from "parse5";
import { z } from "zod";

import { processLogoBuffer } from "@/platform/storage";
import { AppError, normalizeHttpUrl } from "@/shared/kernel";

const HTML_LIMIT = 1024 * 1024;
const IMAGE_LIMIT = 2 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 8_000;
const MAX_REDIRECTS = 3;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const ALLOWED_HTML_TYPES = new Set(["text/html", "application/xhtml+xml"]);
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const metadataRequestSchema = z.object({
  url: z.string().trim().min(1, "请输入网址").max(2000, "网址最多 2000 个字符"),
});

export type FetchedSiteMetadata = Readonly<{
  name: string;
  description: string;
  logoKey: string | null;
  warnings: string[];
}>;

type ResolvedAddress = Readonly<{ address: string; family: 4 | 6 }>;
type ResourceResponse = Readonly<{
  status: number;
  headers: IncomingHttpHeaders;
  body: Buffer;
  url: URL;
}>;

function normalizedHostname(url: URL): string {
  return url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
}

export function isPublicAddress(address: string): boolean {
  if (!ipaddr.isValid(address)) return false;
  return ipaddr.process(address).range() === "unicast";
}

async function resolvePublicAddresses(url: URL): Promise<readonly ResolvedAddress[]> {
  const hostname = normalizedHostname(url);
  if (!hostname || hostname === "localhost" || hostname.endsWith(".localhost")) {
    throw new AppError("INVALID_INPUT", "仅支持抓取公网网址", 400);
  }
  if (url.port && url.port !== (url.protocol === "https:" ? "443" : "80")) {
    throw new AppError("INVALID_INPUT", "仅支持标准 HTTP(S) 端口抓取", 400);
  }

  let addresses: ResolvedAddress[];
  if (ipaddr.isValid(hostname)) {
    const parsed = ipaddr.process(hostname);
    addresses = [{ address: parsed.toString(), family: parsed.kind() === "ipv4" ? 4 : 6 }];
  } else {
    try {
      const resolved = await lookup(hostname, { all: true, verbatim: true });
      addresses = resolved.flatMap(({ address, family }) =>
        family === 4 || family === 6 ? [{ address, family }] : [],
      );
    } catch {
      throw new AppError("INVALID_INPUT", "目标站点域名无法解析", 400);
    }
  }

  if (addresses.length === 0 || addresses.some(({ address }) => !isPublicAddress(address))) {
    throw new AppError("INVALID_INPUT", "仅支持抓取公网网址", 400);
  }

  const unique = new Map<string, ResolvedAddress>();
  for (const item of addresses) {
    unique.set(`${item.family}:${item.address}`, item);
  }
  return [...unique.values()].sort((left, right) => left.family - right.family);
}

function requestPinnedAddress(
  url: URL,
  address: ResolvedAddress,
  options: Readonly<{ accept: string; maxBytes: number; timeoutMs: number }>,
): Promise<Omit<ResourceResponse, "url">> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const succeed = (response: Omit<ResourceResponse, "url">): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve(response);
    };
    const fail = (error: unknown): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      reject(error);
    };

    const hostname = normalizedHostname(url);
    const requestOptions: RequestOptions = {
      protocol: url.protocol,
      hostname: address.address,
      family: address.family,
      port: url.port || (url.protocol === "https:" ? 443 : 80),
      path: `${url.pathname}${url.search}`,
      method: "GET",
      headers: {
        Host: url.host,
        Accept: options.accept,
        "User-Agent": "ShijingNavMetadataFetcher/1.0",
      },
      ...(url.protocol === "https:" && !ipaddr.isValid(hostname) ? { servername: hostname } : {}),
    };

    const send = url.protocol === "https:" ? httpsRequest : httpRequest;
    const request = send(requestOptions, (response) => {
      const status = response.statusCode ?? 0;
      if (REDIRECT_STATUSES.has(status)) {
        succeed({ status, headers: response.headers, body: Buffer.alloc(0) });
        response.destroy();
        return;
      }

      const declaredLength = Number(response.headers["content-length"] ?? 0);
      if (Number.isFinite(declaredLength) && declaredLength > options.maxBytes) {
        response.destroy();
        fail(new AppError("INVALID_INPUT", "目标站点响应内容过大", 400));
        return;
      }

      const chunks: Buffer[] = [];
      let totalBytes = 0;
      response.on("data", (chunk: Buffer) => {
        totalBytes += chunk.length;
        if (totalBytes > options.maxBytes) {
          response.destroy();
          fail(new AppError("INVALID_INPUT", "目标站点响应内容过大", 400));
          return;
        }
        chunks.push(chunk);
      });
      response.on("end", () => {
        succeed({ status, headers: response.headers, body: Buffer.concat(chunks, totalBytes) });
      });
      response.on("error", fail);
    });

    const timeout = setTimeout(() => {
      request.destroy(new AppError("INVALID_INPUT", "目标站点响应超时", 400));
    }, options.timeoutMs);

    request.on("error", (error) => {
      fail(error instanceof AppError ? error : new AppError("INVALID_INPUT", "无法连接目标站点", 400));
    });
    request.end();
  });
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  if (timeoutMs <= 0) {
    throw new AppError("INVALID_INPUT", "目标站点响应超时", 400);
  }
  let timeout: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new AppError("INVALID_INPUT", "目标站点响应超时", 400)), timeoutMs);
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

async function fetchPublicResource(
  initialUrl: URL,
  options: Readonly<{ accept: string; maxBytes: number }>,
): Promise<ResourceResponse> {
  const deadline = Date.now() + REQUEST_TIMEOUT_MS;
  let currentUrl = initialUrl;

  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
    if (currentUrl.protocol !== "http:" && currentUrl.protocol !== "https:") {
      throw new AppError("INVALID_INPUT", "仅支持抓取 HTTP 或 HTTPS 网址", 400);
    }

    const addresses = await withTimeout(resolvePublicAddresses(currentUrl), deadline - Date.now());
    let response: Omit<ResourceResponse, "url"> | undefined;
    let lastError: unknown;

    for (const [index, address] of addresses.entries()) {
      const remainingMs = deadline - Date.now();
      const timeoutMs = Math.floor(remainingMs / (addresses.length - index));
      if (timeoutMs <= 0) break;
      try {
        response = await withTimeout(requestPinnedAddress(currentUrl, address, { ...options, timeoutMs }), timeoutMs);
        break;
      } catch (error) {
        lastError = error;
      }
    }

    if (!response) {
      throw lastError instanceof AppError ? lastError : new AppError("INVALID_INPUT", "无法连接目标站点", 400);
    }
    if (!REDIRECT_STATUSES.has(response.status)) {
      return { ...response, url: currentUrl };
    }
    if (redirectCount === MAX_REDIRECTS) {
      throw new AppError("INVALID_INPUT", "目标站点重定向次数过多", 400);
    }
    const location = response.headers.location;
    if (!location) {
      throw new AppError("INVALID_INPUT", "目标站点返回了无效重定向", 400);
    }
    try {
      currentUrl = new URL(location, currentUrl);
    } catch {
      throw new AppError("INVALID_INPUT", "目标站点返回了无效重定向", 400);
    }
  }

  throw new AppError("INVALID_INPUT", "目标站点重定向次数过多", 400);
}

function contentType(headers: IncomingHttpHeaders): string {
  const value = headers["content-type"];
  return (Array.isArray(value) ? value[0] : value)?.split(";", 1)[0]?.trim().toLowerCase() ?? "";
}

function decodeHtml(body: Buffer, headers: IncomingHttpHeaders): string {
  const header = headers["content-type"];
  const value = Array.isArray(header) ? header[0] : header;
  const charset = value?.match(/charset\s*=\s*["']?([^;"'\s]+)/i)?.[1] ?? "utf-8";
  try {
    return new TextDecoder(charset, { fatal: false }).decode(body);
  } catch {
    return new TextDecoder("utf-8", { fatal: false }).decode(body);
  }
}

function isElement(node: DefaultTreeAdapterTypes.Node): node is DefaultTreeAdapterTypes.Element {
  return "tagName" in node;
}

function nodeText(node: DefaultTreeAdapterTypes.Node): string {
  if ("value" in node) return node.value;
  if (!("childNodes" in node)) return "";
  return node.childNodes.map(nodeText).join("");
}

function attributes(node: DefaultTreeAdapterTypes.Element): ReadonlyMap<string, string> {
  return new Map(node.attrs.map(({ name, value }) => [name.toLowerCase(), value]));
}

function cleanText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function limitChars(value: string, limit: number): string {
  return [...value].slice(0, limit).join("");
}

export function extractSiteMetadata(html: string) {
  const document = parse(html);
  let title = "";
  let description = "";
  let openGraphDescription = "";
  let faviconHref: string | null = null;
  let baseHref: string | null = null;

  const visit = (node: DefaultTreeAdapterTypes.Node): void => {
    if (isElement(node)) {
      const attrs = attributes(node);
      if (node.tagName === "title" && !title) title = cleanText(nodeText(node));
      if (node.tagName === "base" && !baseHref) baseHref = attrs.get("href")?.trim() || null;
      if (node.tagName === "meta") {
        const key = (attrs.get("name") ?? attrs.get("property") ?? "").toLowerCase();
        const value = cleanText(attrs.get("content") ?? "");
        if (key === "description" && !description) description = value;
        if ((key === "og:description" || key === "twitter:description") && !openGraphDescription) {
          openGraphDescription = value;
        }
      }
      if (node.tagName === "link" && !faviconHref) {
        const rel = new Set((attrs.get("rel") ?? "").toLowerCase().split(/\s+/));
        if (rel.has("icon") || rel.has("apple-touch-icon") || rel.has("shortcut")) {
          faviconHref = attrs.get("href")?.trim() || null;
        }
      }
    }
    if ("childNodes" in node) node.childNodes.forEach(visit);
  };
  visit(document);

  return {
    title: limitChars(title, 100),
    description: limitChars(description || openGraphDescription, 2000),
    faviconHref,
    baseHref,
  };
}

export async function fetchSiteMetadata(rawUrl: unknown): Promise<FetchedSiteMetadata> {
  const parsed = metadataRequestSchema.safeParse({ url: rawUrl });
  if (!parsed.success) {
    throw new AppError("INVALID_INPUT", parsed.error.issues[0]?.message ?? "网址格式有误", 400);
  }
  const normalized = normalizeHttpUrl(parsed.data.url);
  const targetUrl = new URL(normalized.url);
  const htmlResponse = await fetchPublicResource(targetUrl, {
    accept: "text/html,application/xhtml+xml;q=0.9",
    maxBytes: HTML_LIMIT,
  });

  if (htmlResponse.status < 200 || htmlResponse.status >= 300) {
    throw new AppError("BAD_GATEWAY", `目标站点返回状态码 ${htmlResponse.status}`, 502);
  }
  if (!ALLOWED_HTML_TYPES.has(contentType(htmlResponse.headers))) {
    throw new AppError("BAD_GATEWAY", "目标站点未返回 HTML 页面", 502);
  }

  const extracted = extractSiteMetadata(decodeHtml(htmlResponse.body, htmlResponse.headers));
  const warnings: string[] = [];
  if (!extracted.title) warnings.push("未检测到网页标题，已用域名填充");
  if (!extracted.description) warnings.push("目标网页未提供描述信息");

  let logoKey: string | null = null;
  let baseUrl = htmlResponse.url;
  if (extracted.baseHref) {
    try {
      baseUrl = new URL(extracted.baseHref, htmlResponse.url);
    } catch {
      baseUrl = htmlResponse.url;
    }
  }

  try {
    const faviconUrl = new URL(extracted.faviconHref ?? "/favicon.ico", baseUrl);
    const imageResponse = await fetchPublicResource(faviconUrl, {
      accept: "image/png,image/jpeg,image/webp",
      maxBytes: IMAGE_LIMIT,
    });
    if (
      imageResponse.status >= 200 &&
      imageResponse.status < 300 &&
      ALLOWED_IMAGE_TYPES.has(contentType(imageResponse.headers))
    ) {
      logoKey = await processLogoBuffer(imageResponse.body);
    } else {
      warnings.push("未能获取到受支持的 PNG/JPEG/WebP 图标，可手动上传");
    }
  } catch {
    warnings.push("抓取站点图标失败，可手动上传图标");
  }

  return {
    name: extracted.title || normalized.host,
    description: extracted.description,
    logoKey,
    warnings,
  };
}
