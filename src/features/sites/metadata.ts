import "server-only";

import { lookup } from "node:dns/promises";
import { request as httpRequest, type ClientRequest, type IncomingHttpHeaders, type IncomingMessage } from "node:http";
import { request as httpsRequest, type RequestOptions } from "node:https";
import net from "node:net";
import tls from "node:tls";
import zlib from "node:zlib";

import ipaddr from "ipaddr.js";
import { parse, type DefaultTreeAdapterTypes } from "parse5";
import { z } from "zod";

import { getConfig } from "@/platform/config";
import { processLogoBuffer } from "@/platform/storage";
import { AppError, normalizeHttpUrl } from "@/shared/kernel";

const HTML_LIMIT = 1024 * 1024;
const IMAGE_LIMIT = 2 * 1024 * 1024;
const HTML_TIMEOUT_MS = 15_000;
const DIRECT_FIRST_HTML_TIMEOUT_MS = 5_000;
const ICON_TIMEOUT_MS = 10_000;
const DIRECT_FIRST_ICON_TIMEOUT_MS = 4_000;
const HAPPY_EYEBALLS_DELAY_MS = 350;
const MAX_ADDRESS_ATTEMPTS = 4;
const MAX_REDIRECTS = 4;
const MAX_SITE_ICON_ATTEMPTS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const ALLOWED_HTML_TYPES = new Set(["text/html", "application/xhtml+xml"]);
const DISALLOWED_ICON_TYPES = new Set([
  "text/html",
  "application/xhtml+xml",
  "image/svg+xml",
  "application/json",
  "application/javascript",
  "text/javascript",
  "text/css",
]);
const BLOCKED_INTERNAL_SUFFIXES = [".localhost", ".local", ".internal", ".lan", ".home.arpa"];
const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";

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
type IconCandidate = Readonly<{
  href: string;
  priority: number;
}>;

function normalizedHostname(url: URL): string {
  return url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
}

export function isPublicAddress(address: string): boolean {
  if (!ipaddr.isValid(address)) return false;
  return ipaddr.process(address).range() === "unicast";
}

function assertSafeTargetUrl(url: URL, requireQualifiedDomain = false): void {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new AppError("SSRF_BLOCKED", "仅支持抓取 HTTP 或 HTTPS 网址", 400);
  }
  const hostname = normalizedHostname(url);
  if (!hostname || hostname === "localhost" || BLOCKED_INTERNAL_SUFFIXES.some((suffix) => hostname.endsWith(suffix))) {
    throw new AppError("SSRF_BLOCKED", "仅支持抓取公网网址", 400);
  }
  if (url.port && url.port !== (url.protocol === "https:" ? "443" : "80")) {
    throw new AppError("SSRF_BLOCKED", "仅支持标准 HTTP(S) 端口抓取", 400);
  }
  if (ipaddr.isValid(hostname)) {
    if (!isPublicAddress(hostname)) {
      throw new AppError("SSRF_BLOCKED", "仅支持抓取公网网址", 400);
    }
    return;
  }
  if (requireQualifiedDomain && !hostname.includes(".")) {
    throw new AppError("SSRF_BLOCKED", "仅支持抓取公网网址", 400);
  }
}

/** 将 IPv4 与 IPv6 地址交错排列，优先尝试 IPv4，减少单栈不可达导致的延迟 */
function interleaveAddresses(addresses: readonly ResolvedAddress[]): readonly ResolvedAddress[] {
  const ipv4 = addresses.filter((item) => item.family === 4);
  const ipv6 = addresses.filter((item) => item.family === 6);
  const ordered: ResolvedAddress[] = [];
  const maxLen = Math.max(ipv4.length, ipv6.length);
  for (let i = 0; i < maxLen; i += 1) {
    const v4 = ipv4[i];
    if (v4) ordered.push(v4);
    const v6 = ipv6[i];
    if (v6) ordered.push(v6);
  }
  return ordered.slice(0, MAX_ADDRESS_ATTEMPTS);
}

async function resolvePublicAddresses(url: URL): Promise<readonly ResolvedAddress[]> {
  assertSafeTargetUrl(url);
  const hostname = normalizedHostname(url);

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
    throw new AppError("SSRF_BLOCKED", "仅支持抓取公网网址", 400);
  }

  const unique = new Map<string, ResolvedAddress>();
  for (const item of addresses) {
    unique.set(`${item.family}:${item.address}`, item);
  }
  return interleaveAddresses([...unique.values()]);
}

function defaultPortForProtocol(protocol: string): number {
  return protocol === "https:" ? 443 : 80;
}

function readProxyAuthHeader(proxyUrl: URL): string | undefined {
  if (!proxyUrl.username && !proxyUrl.password) return undefined;
  const user = decodeURIComponent(proxyUrl.username);
  const pass = decodeURIComponent(proxyUrl.password);
  return `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}`;
}

function readExactBytes(socket: net.Socket, length: number, deadline: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    const cleanup = () => {
      clearTimeout(timer);
      socket.off("data", onData);
      socket.off("error", onError);
      socket.off("close", onClose);
    };
    const finish = (err: unknown, result?: Buffer) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (err) reject(err);
      else resolve(result!);
    };

    const onData = (chunk: Buffer) => {
      chunks.push(chunk);
      total += chunk.length;
      if (total >= length) {
        const merged = Buffer.concat(chunks, total);
        const exact = merged.subarray(0, length);
        const rest = merged.subarray(length);
        if (rest.length > 0) {
          socket.unshift(rest);
        }
        finish(null, exact);
      }
    };
    const onError = (error: Error) => finish(error);
    const onClose = () => finish(new AppError("INVALID_INPUT", "代理连接意外中断", 400));

    const remainingMs = Math.max(1, deadline - Date.now());
    const timer = setTimeout(() => {
      socket.destroy();
      finish(new AppError("INVALID_INPUT", "目标站点响应超时", 400));
    }, remainingMs);

    socket.on("data", onData);
    socket.on("error", onError);
    socket.on("close", onClose);
  });
}

/** 通过 SOCKS5 代理建立目标隧道（使用域名直传模式 ATYP=0x03，避免本机 DNS 污染） */
async function openSocks5Tunnel(proxyUrl: URL, targetHost: string, targetPort: number, deadline: number): Promise<net.Socket> {
  const proxyHost = normalizedHostname(proxyUrl);
  const proxyPort = proxyUrl.port ? Number(proxyUrl.port) : 1080;
  const socket = await new Promise<net.Socket>((resolve, reject) => {
    const remainingMs = Math.max(1, deadline - Date.now());
    const conn = net.connect({ host: proxyHost, port: proxyPort });
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      conn.destroy();
      reject(new AppError("INVALID_INPUT", "代理服务器连接超时", 400));
    }, remainingMs);

    conn.once("connect", () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(conn);
    });
    conn.once("error", () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      conn.destroy();
      reject(new AppError("INVALID_INPUT", "无法连接代理服务器", 400));
    });
  });

  try {
    const hasAuth = Boolean(proxyUrl.username || proxyUrl.password);
    socket.write(hasAuth ? Buffer.from([0x05, 0x02, 0x00, 0x02]) : Buffer.from([0x05, 0x01, 0x00]));
    const greeting = await readExactBytes(socket, 2, deadline);
    if (greeting[0] !== 0x05) {
      throw new AppError("INVALID_INPUT", "代理协议响应异常", 400);
    }

    if (greeting[1] === 0x02) {
      if (!hasAuth) throw new AppError("INVALID_INPUT", "代理服务器要求认证", 400);
      const userBuf = Buffer.from(decodeURIComponent(proxyUrl.username), "utf8");
      const passBuf = Buffer.from(decodeURIComponent(proxyUrl.password), "utf8");
      if (userBuf.length > 255 || passBuf.length > 255) {
        throw new AppError("INVALID_INPUT", "代理认证信息过长", 400);
      }
      socket.write(Buffer.concat([Buffer.from([0x01, userBuf.length]), userBuf, Buffer.from([passBuf.length]), passBuf]));
      const authRes = await readExactBytes(socket, 2, deadline);
      if (authRes[1] !== 0x00) {
        throw new AppError("INVALID_INPUT", "代理服务器认证失败", 400);
      }
    } else if (greeting[1] !== 0x00) {
      throw new AppError("INVALID_INPUT", "代理服务器拒绝认证方式", 400);
    }

    const hostBuf = Buffer.from(targetHost, "utf8");
    if (hostBuf.length > 255) {
      throw new AppError("INVALID_INPUT", "目标域名过长", 400);
    }
    const portBuf = Buffer.alloc(2);
    portBuf.writeUInt16BE(targetPort, 0);
    socket.write(Buffer.concat([Buffer.from([0x05, 0x01, 0x00, 0x03, hostBuf.length]), hostBuf, portBuf]));

    const head = await readExactBytes(socket, 4, deadline);
    if (head[0] !== 0x05 || head[1] !== 0x00) {
      throw new AppError("INVALID_INPUT", "代理无法连接到目标站点", 400);
    }
    const atyp = head[3];
    if (atyp === 0x01) {
      await readExactBytes(socket, 6, deadline);
    } else if (atyp === 0x04) {
      await readExactBytes(socket, 18, deadline);
    } else if (atyp === 0x03) {
      const lenBuf = await readExactBytes(socket, 1, deadline);
      await readExactBytes(socket, (lenBuf[0] ?? 0) + 2, deadline);
    } else {
      throw new AppError("INVALID_INPUT", "代理返回了无效的地址类型", 400);
    }
    return socket;
  } catch (error) {
    socket.destroy();
    throw error;
  }
}

/** 通过 HTTP/HTTPS 代理发起 CONNECT 隧道 */
function openHttpConnectTunnel(proxyUrl: URL, targetHost: string, targetPort: number, deadline: number): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const remainingMs = Math.max(1, deadline - Date.now());
    const proxyAuth = readProxyAuthHeader(proxyUrl);
    const proxyHost = normalizedHostname(proxyUrl);
    const proxyPort = proxyUrl.port ? Number(proxyUrl.port) : defaultPortForProtocol(proxyUrl.protocol);
    const authority = targetHost.includes(":") ? `[${targetHost}]:${targetPort}` : `${targetHost}:${targetPort}`;

    const send = proxyUrl.protocol === "https:" ? httpsRequest : httpRequest;
    const req = send({
      hostname: proxyHost,
      port: proxyPort,
      method: "CONNECT",
      path: authority,
      headers: {
        Host: authority,
        ...(proxyAuth ? { "Proxy-Authorization": proxyAuth } : {}),
      },
    });

    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      req.destroy();
      reject(new AppError("INVALID_INPUT", "目标站点响应超时", 400));
    }, remainingMs);

    req.once("connect", (res, socket, head) => {
      if (settled) {
        socket.destroy();
        return;
      }
      settled = true;
      clearTimeout(timer);
      if ((res.statusCode ?? 0) !== 200) {
        socket.destroy();
        reject(new AppError("INVALID_INPUT", `代理建立隧道失败 (${res.statusCode ?? 0})`, 400));
        return;
      }
      if (head.length > 0) {
        socket.unshift(head);
      }
      resolve(socket);
    });

    req.once("error", () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new AppError("INVALID_INPUT", "无法连接代理服务器", 400));
    });

    req.end();
  });
}

/** 读取并按需安全解压 HTTP 响应体（同时限制压缩前和解压后的字节上限，防 Zip Bomb） */
function readDecompressedResponse(
  response: IncomingMessage,
  maxBytes: number,
): Promise<Omit<ResourceResponse, "url">> {
  return new Promise((resolve, reject) => {
    const status = response.statusCode ?? 0;
    if (REDIRECT_STATUSES.has(status)) {
      response.destroy();
      resolve({ status, headers: response.headers, body: Buffer.alloc(0) });
      return;
    }

    const declaredLength = Number(response.headers["content-length"] ?? 0);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      response.destroy();
      reject(new AppError("INVALID_INPUT", "目标站点响应内容过大", 400));
      return;
    }

    let rawBytes = 0;
    let decodedBytes = 0;
    const chunks: Buffer[] = [];
    let settled = false;

    const fail = (error: unknown) => {
      if (settled) return;
      settled = true;
      response.destroy();
      reject(error);
    };

    const encoding = String(response.headers["content-encoding"] ?? "")
      .split(",", 1)[0]
      ?.trim()
      .toLowerCase();

    let stream: NodeJS.ReadableStream = response;
    if (encoding === "gzip" || encoding === "x-gzip") {
      const gunzip = zlib.createGunzip();
      response.on("data", (chunk: Buffer) => {
        rawBytes += chunk.length;
        if (rawBytes > maxBytes) {
          gunzip.destroy();
          fail(new AppError("INVALID_INPUT", "目标站点响应内容过大", 400));
        }
      });
      response.pipe(gunzip);
      stream = gunzip;
    } else if (encoding === "deflate") {
      const inflate = zlib.createInflate();
      response.on("data", (chunk: Buffer) => {
        rawBytes += chunk.length;
        if (rawBytes > maxBytes) {
          inflate.destroy();
          fail(new AppError("INVALID_INPUT", "目标站点响应内容过大", 400));
        }
      });
      response.pipe(inflate);
      stream = inflate;
    } else if (encoding === "br") {
      const brotli = zlib.createBrotliDecompress();
      response.on("data", (chunk: Buffer) => {
        rawBytes += chunk.length;
        if (rawBytes > maxBytes) {
          brotli.destroy();
          fail(new AppError("INVALID_INPUT", "目标站点响应内容过大", 400));
        }
      });
      response.pipe(brotli);
      stream = brotli;
    }

    response.on("error", fail);
    stream.on("error", () => fail(new AppError("INVALID_INPUT", "目标站点响应解压失败", 400)));
    stream.on("data", (chunk: Buffer) => {
      decodedBytes += chunk.length;
      if (decodedBytes > maxBytes) {
        fail(new AppError("INVALID_INPUT", "目标站点响应内容过大", 400));
        return;
      }
      chunks.push(chunk);
    });
    stream.on("end", () => {
      if (settled) return;
      settled = true;
      resolve({ status, headers: response.headers, body: Buffer.concat(chunks, decodedBytes) });
    });
  });
}

function buildRequestHeaders(url: URL, accept: string): Record<string, string> {
  return {
    Host: url.host,
    Accept: accept,
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    "Accept-Encoding": "gzip, deflate, br",
    "Cache-Control": "no-cache",
    "User-Agent": BROWSER_USER_AGENT,
  };
}

function requestViaOptions(
  protocol: string,
  requestOptions: RequestOptions,
  options: Readonly<{ maxBytes: number; timeoutMs: number }>,
  onRegisterAbort?: (abort: () => void) => void,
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

    const send = protocol === "https:" ? httpsRequest : httpRequest;
    const request: ClientRequest = send(requestOptions, (response) => {
      readDecompressedResponse(response, options.maxBytes).then(succeed, fail);
    });

    onRegisterAbort?.(() => {
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        request.destroy();
      }
    });

    const timeout = setTimeout(() => {
      request.destroy(new AppError("INVALID_INPUT", "目标站点响应超时", 400));
    }, Math.max(1, options.timeoutMs));

    request.on("error", (error) => {
      fail(error instanceof AppError ? error : new AppError("INVALID_INPUT", "无法连接目标站点", 400));
    });
    request.end();
  });
}

function requestPinnedAddress(
  url: URL,
  address: ResolvedAddress,
  options: Readonly<{ accept: string; maxBytes: number; timeoutMs: number }>,
  onRegisterAbort?: (abort: () => void) => void,
): Promise<Omit<ResourceResponse, "url">> {
  const hostname = normalizedHostname(url);
  const requestOptions: RequestOptions = {
    protocol: url.protocol,
    hostname: address.address,
    family: address.family,
    port: url.port ? Number(url.port) : defaultPortForProtocol(url.protocol),
    path: `${url.pathname}${url.search}`,
    method: "GET",
    headers: buildRequestHeaders(url, options.accept),
    ...(url.protocol === "https:" && !ipaddr.isValid(hostname) ? { servername: hostname } : {}),
  };
  return requestViaOptions(url.protocol, requestOptions, options, onRegisterAbort);
}

/** 在已有代理隧道 socket 上完成端到端 TLS 握手 */
function upgradeSocketToTls(socket: net.Socket, targetHost: string, deadline: number): Promise<tls.TLSSocket> {
  return new Promise((resolve, reject) => {
    const remainingMs = Math.max(1, deadline - Date.now());
    const tlsSocket = tls.connect({
      socket,
      ...(ipaddr.isValid(targetHost) ? {} : { servername: targetHost }),
    });
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      tlsSocket.destroy();
      reject(new AppError("INVALID_INPUT", "目标站点响应超时", 400));
    }, remainingMs);

    tlsSocket.once("secureConnect", () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(tlsSocket);
    });
    tlsSocket.once("error", () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      tlsSocket.destroy();
      reject(new AppError("INVALID_INPUT", "无法建立安全连接", 400));
    });
  });
}

/** 在已就绪的隧道 socket（明文 TCP 或已完成握手的 TLS）上发送 HTTP/1.1 请求 */
function requestOverTunnelSocket(
  streamSocket: net.Socket,
  url: URL,
  headers: Record<string, string>,
  options: Readonly<{ maxBytes: number; deadline: number }>,
): Promise<Omit<ResourceResponse, "url">> {
  const targetHost = normalizedHostname(url);
  const targetPort = url.port ? Number(url.port) : defaultPortForProtocol(url.protocol);
  const timeoutMs = Math.max(1, options.deadline - Date.now());

  // 注意：不要传 agent: false，否则 Node.js 会构造默认 Agent 并忽略 createConnection
  return requestViaOptions(
    "http:",
    {
      hostname: targetHost,
      port: targetPort,
      path: `${url.pathname}${url.search}`,
      method: "GET",
      headers: {
        ...headers,
        Connection: "close",
      },
      createConnection: () => streamSocket,
    },
    { maxBytes: options.maxBytes, timeoutMs },
  ).catch((error) => {
    streamSocket.destroy();
    throw error;
  });
}

/** 通过已配置的代理服务器发起单跳请求 */
async function requestViaProxy(
  url: URL,
  proxyUrl: URL,
  options: Readonly<{ accept: string; maxBytes: number; deadline: number }>,
): Promise<Omit<ResourceResponse, "url">> {
  const targetHost = normalizedHostname(url);
  const targetPort = url.port ? Number(url.port) : defaultPortForProtocol(url.protocol);
  const headers = buildRequestHeaders(url, options.accept);

  if (proxyUrl.protocol === "socks5:" || proxyUrl.protocol === "socks5h:") {
    const rawSocket = await openSocks5Tunnel(proxyUrl, targetHost, targetPort, options.deadline);
    const streamSocket =
      url.protocol === "https:" ? await upgradeSocketToTls(rawSocket, targetHost, options.deadline) : rawSocket;
    return requestOverTunnelSocket(streamSocket, url, headers, options);
  }

  // HTTP / HTTPS 代理
  if (url.protocol === "https:") {
    const tunnelSocket = await openHttpConnectTunnel(proxyUrl, targetHost, targetPort, options.deadline);
    const tlsSocket = await upgradeSocketToTls(tunnelSocket, targetHost, options.deadline);
    return requestOverTunnelSocket(tlsSocket, url, headers, options);
  }

  // 目标为明文 HTTP 时直接走代理转发完整 URL
  const proxyAuth = readProxyAuthHeader(proxyUrl);
  const proxyHost = normalizedHostname(proxyUrl);
  const proxyPort = proxyUrl.port ? Number(proxyUrl.port) : defaultPortForProtocol(proxyUrl.protocol);
  const timeoutMs = Math.max(1, options.deadline - Date.now());
  return requestViaOptions(
    proxyUrl.protocol,
    {
      protocol: proxyUrl.protocol,
      hostname: proxyHost,
      port: proxyPort,
      path: url.href,
      method: "GET",
      headers: {
        ...headers,
        Connection: "close",
        ...(proxyAuth ? { "Proxy-Authorization": proxyAuth } : {}),
      },
      agent: false,
    },
    { maxBytes: options.maxBytes, timeoutMs },
  );
}

/** 错峰并发竞速连接多个公网 IP（Happy Eyeballs 风格），任意一路成功即取消其余连接 */
async function racePinnedAddresses(
  url: URL,
  addresses: readonly ResolvedAddress[],
  options: Readonly<{ accept: string; maxBytes: number; deadline: number }>,
): Promise<Omit<ResourceResponse, "url">> {
  if (addresses.length === 1) {
    const remainingMs = options.deadline - Date.now();
    if (remainingMs <= 0) throw new AppError("INVALID_INPUT", "目标站点响应超时", 400);
    return requestPinnedAddress(url, addresses[0]!, {
      accept: options.accept,
      maxBytes: options.maxBytes,
      timeoutMs: remainingMs,
    });
  }

  return new Promise((resolve, reject) => {
    const aborters: Array<() => void> = [];
    const timers: NodeJS.Timeout[] = [];
    const launched = new Set<number>();
    let settled = false;
    let failedCount = 0;
    let lastError: unknown;

    const cleanupAll = (skipIndex?: number) => {
      for (const timer of timers) clearTimeout(timer);
      aborters.forEach((abort, idx) => {
        if (idx !== skipIndex) abort();
      });
    };

    const launch = (index: number) => {
      if (settled || launched.has(index)) return;
      launched.add(index);
      const address = addresses[index];
      if (!address) return;
      const remainingMs = options.deadline - Date.now();
      if (remainingMs <= 0) {
        failedCount += 1;
        lastError = new AppError("INVALID_INPUT", "目标站点响应超时", 400);
        if (failedCount >= addresses.length && !settled) {
          settled = true;
          cleanupAll();
          reject(lastError);
        }
        return;
      }

      requestPinnedAddress(
        url,
        address,
        {
          accept: options.accept,
          maxBytes: options.maxBytes,
          timeoutMs: remainingMs,
        },
        (abort) => {
          aborters[index] = abort;
        },
      ).then(
        (response) => {
          if (settled) return;
          settled = true;
          cleanupAll(index);
          resolve(response);
        },
        (error) => {
          if (settled) return;
          lastError = error;
          failedCount += 1;
          if (failedCount >= addresses.length) {
            settled = true;
            cleanupAll();
            reject(lastError instanceof AppError ? lastError : new AppError("INVALID_INPUT", "无法连接目标站点", 400));
            return;
          }
          // 当前通道失败后立刻加速启动下一个尚未开始的候选地址
          for (let next = 0; next < addresses.length; next += 1) {
            if (!launched.has(next)) {
              launch(next);
              break;
            }
          }
        },
      );
    };

    addresses.forEach((_, index) => {
      if (index === 0) {
        launch(0);
      } else {
        const timer = setTimeout(() => launch(index), HAPPY_EYEBALLS_DELAY_MS * index);
        timers.push(timer);
      }
    });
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

function getConfiguredProxyUrl(): URL | null {
  try {
    const raw = getConfig().fetchProxyUrl;
    return raw ? new URL(raw) : null;
  } catch {
    return null;
  }
}

function isFaviconFallbackEnabled(): boolean {
  try {
    return getConfig().fetchFaviconFallback;
  } catch {
    return true;
  }
}

async function fetchPublicResourceByMode(
  initialUrl: URL,
  options: Readonly<{ accept: string; maxBytes: number; timeoutMs: number; proxyUrl: URL | null }>,
): Promise<ResourceResponse> {
  const deadline = Date.now() + options.timeoutMs;
  const proxyUrl = options.proxyUrl;
  let currentUrl = initialUrl;

  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
    assertSafeTargetUrl(currentUrl, Boolean(proxyUrl));

    let response: Omit<ResourceResponse, "url">;
    if (proxyUrl) {
      response = await withTimeout(
        requestViaProxy(currentUrl, proxyUrl, { accept: options.accept, maxBytes: options.maxBytes, deadline }),
        deadline - Date.now(),
      );
    } else {
      const addresses = await withTimeout(resolvePublicAddresses(currentUrl), deadline - Date.now());
      response = await withTimeout(
        racePinnedAddresses(currentUrl, addresses, { accept: options.accept, maxBytes: options.maxBytes, deadline }),
        deadline - Date.now(),
      );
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

/** 优先直连抓取；若配置了 FETCH_PROXY_URL 且直连失败或返回异常状态码，则自动回退代理重试 */
async function fetchPublicResource(
  initialUrl: URL,
  options: Readonly<{ accept: string; maxBytes: number; timeoutMs: number; directTimeoutMs?: number }>,
): Promise<ResourceResponse> {
  const proxyUrl = getConfiguredProxyUrl();
  if (!proxyUrl) {
    return fetchPublicResourceByMode(initialUrl, { ...options, proxyUrl: null });
  }

  // 先执行公网硬校验（拦截私网 IP 字面量、localhost 与非法端口），绝不经代理探测内网
  assertSafeTargetUrl(initialUrl, true);

  let directError: unknown;
  try {
    const directRes = await fetchPublicResourceByMode(initialUrl, {
      accept: options.accept,
      maxBytes: options.maxBytes,
      timeoutMs: options.directTimeoutMs ?? Math.min(options.timeoutMs, DIRECT_FIRST_HTML_TIMEOUT_MS),
      proxyUrl: null,
    });
    if (directRes.status >= 200 && directRes.status < 300) {
      return directRes;
    }
    // 若直连返回 403/5xx 等受阻状态码，继续尝试通过代理访问
    try {
      const proxyRes = await fetchPublicResourceByMode(initialUrl, {
        accept: options.accept,
        maxBytes: options.maxBytes,
        timeoutMs: options.timeoutMs,
        proxyUrl,
      });
      if (proxyRes.status >= 200 && proxyRes.status < 300) {
        return proxyRes;
      }
      return directRes;
    } catch {
      return directRes;
    }
  } catch (error) {
    // 注意：本地 Clash/代理的 Fake-IP（如 198.18.0.0/15）会在直连 DNS 阶段抛出 SSRF_BLOCKED，
    // 此时若目标主机是合法公网域名（非 IP 字面量且非内网后缀），应允许交由代理远程解析重试
    const host = normalizedHostname(initialUrl);
    const isDirectIpOrInternal =
      ipaddr.isValid(host) ||
      host === "localhost" ||
      BLOCKED_INTERNAL_SUFFIXES.some((suffix) => host.endsWith(suffix));
    if (error instanceof AppError && error.code === "SSRF_BLOCKED" && isDirectIpOrInternal) {
      throw error;
    }
    directError = error;
  }

  try {
    return await fetchPublicResourceByMode(initialUrl, {
      accept: options.accept,
      maxBytes: options.maxBytes,
      timeoutMs: options.timeoutMs,
      proxyUrl,
    });
  } catch (proxyError) {
    throw proxyError instanceof AppError ? proxyError : directError;
  }
}

function contentType(headers: IncomingHttpHeaders): string {
  const value = headers["content-type"];
  return (Array.isArray(value) ? value[0] : value)?.split(";", 1)[0]?.trim().toLowerCase() ?? "";
}

function detectHtmlCharset(body: Buffer, headers: IncomingHttpHeaders): string {
  const header = headers["content-type"];
  const headerValue = Array.isArray(header) ? header[0] : header;
  const headerCharset = headerValue?.match(/charset\s*=\s*["']?([^;"'\s]+)/i)?.[1];
  if (headerCharset) return headerCharset;

  // 若 HTTP 头未声明字符集，从前 4KB HTML 探测 <meta charset>（兼容 GBK/GB2312 中文站点）
  const headAscii = body.subarray(0, 4096).toString("latin1");
  const metaCharset =
    headAscii.match(/<meta\s+[^>]*charset\s*=\s*["']?\s*([a-z0-9._-]+)/i)?.[1] ??
    headAscii.match(/content\s*=\s*["'][^"']*charset\s*=\s*([a-z0-9._-]+)/i)?.[1];
  return metaCharset ?? "utf-8";
}

function decodeHtml(body: Buffer, headers: IncomingHttpHeaders): string {
  const charset = detectHtmlCharset(body, headers);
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

function scoreIconCandidate(relTokens: ReadonlySet<string>, href: string, typeAttr: string, sizesAttr: string): number {
  const lowerHref = href.toLowerCase();
  const lowerType = typeAttr.toLowerCase();
  // 明显是 SVG 或 data URI 的优先级放最低（后续由处理层安全拦截）
  if (lowerType.includes("svg") || /\.svg(?:$|[?#])/i.test(lowerHref) || lowerHref.startsWith("data:")) {
    return -10;
  }

  let score = 0;
  if (relTokens.has("apple-touch-icon") || relTokens.has("apple-touch-icon-precomposed")) {
    score += 40;
  } else if (relTokens.has("icon")) {
    score += 20;
  } else if (relTokens.has("shortcut")) {
    score += 10;
  }

  if (lowerType.includes("png") || /\.png(?:$|[?#])/i.test(lowerHref)) score += 15;
  else if (lowerType.includes("webp") || /\.webp(?:$|[?#])/i.test(lowerHref)) score += 12;
  else if (lowerType.includes("jpeg") || /\.jpe?g(?:$|[?#])/i.test(lowerHref)) score += 8;

  const sizeMatches = sizesAttr.match(/\d+/g);
  if (sizeMatches && sizeMatches.length > 0) {
    const maxDim = Math.max(...sizeMatches.map((n) => Number(n) || 0));
    if (maxDim >= 128) score += 25;
    else if (maxDim >= 64) score += 18;
    else if (maxDim >= 32) score += 10;
  }

  return score;
}

export function extractSiteMetadata(html: string) {
  const document = parse(html);
  let title = "";
  let description = "";
  let openGraphDescription = "";
  let faviconHref: string | null = null;
  let baseHref: string | null = null;
  const candidates: IconCandidate[] = [];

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
      if (node.tagName === "link") {
        const rel = new Set((attrs.get("rel") ?? "").toLowerCase().split(/\s+/).filter(Boolean));
        const href = attrs.get("href")?.trim() || "";
        if (
          href &&
          (rel.has("icon") ||
            rel.has("shortcut") ||
            rel.has("apple-touch-icon") ||
            rel.has("apple-touch-icon-precomposed"))
        ) {
          if (!faviconHref) faviconHref = href;
          const priority = scoreIconCandidate(rel, href, attrs.get("type") ?? "", attrs.get("sizes") ?? "");
          if (priority >= 0) {
            candidates.push({ href, priority });
          }
        }
      }
    }
    if ("childNodes" in node) node.childNodes.forEach(visit);
  };
  visit(document);

  candidates.sort((left, right) => right.priority - left.priority);
  const iconCandidates = [...new Set(candidates.map((item) => item.href))];

  return {
    title: limitChars(title, 100),
    description: limitChars(description || openGraphDescription, 2000),
    faviconHref,
    iconCandidates,
    baseHref,
  };
}

/** 尝试从单个候选 URL 下载并经 sharp 校验重编码为本地 WebP */
async function tryFetchAndStoreLogo(candidateUrl: URL): Promise<string | null> {
  try {
    const imageResponse = await fetchPublicResource(candidateUrl, {
      accept: "image/avif,image/webp,image/png,image/jpeg,image/x-icon,image/*;q=0.8,*/*;q=0.5",
      maxBytes: IMAGE_LIMIT,
      timeoutMs: ICON_TIMEOUT_MS,
      directTimeoutMs: DIRECT_FIRST_ICON_TIMEOUT_MS,
    });
    if (imageResponse.status < 200 || imageResponse.status >= 300 || imageResponse.body.length === 0) {
      return null;
    }
    const mime = contentType(imageResponse.headers);
    if (mime && DISALLOWED_ICON_TYPES.has(mime)) {
      return null;
    }
    return await processLogoBuffer(imageResponse.body);
  } catch {
    return null;
  }
}

/** 通过公开 Favicon 聚合缓存服务兜底获取目标域名图标（仍经本地 sharp 安全转码入库） */
async function tryFetchFallbackFavicon(hostname: string): Promise<string | null> {
  if (!isFaviconFallbackEnabled() || ipaddr.isValid(hostname)) {
    return null;
  }

  const fallbackUrls = [
    `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=128`,
    `https://icons.duckduckgo.com/ip3/${encodeURIComponent(hostname)}.ico`,
  ];

  for (const rawUrl of fallbackUrls) {
    const key = await tryFetchAndStoreLogo(new URL(rawUrl));
    if (key) return key;
  }
  return null;
}

export async function fetchSiteMetadata(rawUrl: unknown): Promise<FetchedSiteMetadata> {
  const parsed = metadataRequestSchema.safeParse({ url: rawUrl });
  if (!parsed.success) {
    throw new AppError("INVALID_INPUT", parsed.error.issues[0]?.message ?? "网址格式有误", 400);
  }
  const normalized = normalizeHttpUrl(parsed.data.url);
  const targetUrl = new URL(normalized.url);
  const proxyConfigured = Boolean(getConfiguredProxyUrl());

  // 入口先执行协议、端口与内网域名/IP 硬校验，任何非法地址不发外网请求也不触发兜底
  assertSafeTargetUrl(targetUrl, proxyConfigured);

  let htmlResponse: ResourceResponse | null = null;
  let htmlFailureReason: string | null = null;

  try {
    const res = await fetchPublicResource(targetUrl, {
      accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      maxBytes: HTML_LIMIT,
      timeoutMs: HTML_TIMEOUT_MS,
      directTimeoutMs: DIRECT_FIRST_HTML_TIMEOUT_MS,
    });
    if (res.status < 200 || res.status >= 300) {
      htmlFailureReason = `目标站点返回状态码 ${res.status}`;
    } else if (!ALLOWED_HTML_TYPES.has(contentType(res.headers))) {
      htmlFailureReason = "目标站点未返回 HTML 页面";
    } else {
      htmlResponse = res;
    }
  } catch (error) {
    if (error instanceof AppError && error.code === "SSRF_BLOCKED") {
      throw error;
    }
    htmlFailureReason = error instanceof Error ? error.message : "目标站点无法连接";
  }

  // 当首页抓取受阻（如超时、被盾拦截或需代理）时，尝试用 Favicon 缓存源兜底抓取图标
  if (!htmlResponse) {
    const fallbackLogoKey = await tryFetchFallbackFavicon(normalized.host);
    if (fallbackLogoKey) {
      return {
        name: "",
        description: "",
        logoKey: fallbackLogoKey,
        warnings: [`未能直接抓取网页正文（${htmlFailureReason ?? "连接受阻"}），已通过 Favicon 缓存源获取站点图标`],
      };
    }

    const hint = proxyConfigured
      ? "可检查 FETCH_PROXY_URL 代理连通性或手动上传图标"
      : "若本地需通过代理访问该站，可在 .env 配置 FETCH_PROXY_URL 后重试，或直接手动上传图标";
    throw new AppError("BAD_GATEWAY", `${htmlFailureReason ?? "抓取站点信息失败"}（${hint}）`, 502);
  }

  const extracted = extractSiteMetadata(decodeHtml(htmlResponse.body, htmlResponse.headers));
  const warnings: string[] = [];
  if (!extracted.title) warnings.push("未检测到网页标题，已用域名填充");
  if (!extracted.description) warnings.push("目标网页未提供描述信息");

  let baseUrl = htmlResponse.url;
  if (extracted.baseHref) {
    try {
      baseUrl = new URL(extracted.baseHref, htmlResponse.url);
    } catch {
      baseUrl = htmlResponse.url;
    }
  }

  const siteIconUrls: URL[] = [];
  const seenIconUrls = new Set<string>();
  const appendIconUrl = (href: string, base: URL) => {
    try {
      const resolved = new URL(href, base);
      if (resolved.protocol !== "http:" && resolved.protocol !== "https:") return;
      if (seenIconUrls.has(resolved.href)) return;
      seenIconUrls.add(resolved.href);
      siteIconUrls.push(resolved);
    } catch {
      // 忽略页面中的非法图标链接
    }
  };

  for (const href of extracted.iconCandidates) {
    appendIconUrl(href, baseUrl);
  }
  appendIconUrl("/apple-touch-icon.png", htmlResponse.url);
  appendIconUrl("/favicon.ico", htmlResponse.url);

  let logoKey: string | null = null;
  for (const candidateUrl of siteIconUrls.slice(0, MAX_SITE_ICON_ATTEMPTS)) {
    logoKey = await tryFetchAndStoreLogo(candidateUrl);
    if (logoKey) break;
  }

  if (!logoKey) {
    logoKey = await tryFetchFallbackFavicon(normalized.host);
    if (logoKey) {
      warnings.push("站点原图标无法直接读取，已通过 Favicon 缓存源自动补全图标");
    } else {
      warnings.push("未能获取到受支持的图标，可手动上传 PNG / JPEG / WebP / ICO 图标");
    }
  }

  return {
    name: extracted.title || normalized.host,
    description: extracted.description,
    logoKey,
    warnings,
  };
}
