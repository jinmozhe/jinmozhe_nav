import path from "node:path";

import { z } from "zod";

const publicPlaceholder = "replace-with-a-random-secret-of-at-least-32-characters";
const ALLOWED_PROXY_PROTOCOLS = new Set(["http:", "https:", "socks5:", "socks5h:"]);

const envSchema = z
  .object({
    APP_ENV: z.enum(["development", "test", "production"]).default("development"),
    APP_ORIGIN: z.url(),
    AUTH_SECRET: z.string().min(32).max(512),
    DATABASE_PATH: z.string().min(1),
    UPLOADS_PATH: z.string().min(1),
    LOG_LEVEL: z.enum(["silent", "fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
    FETCH_PROXY_URL: z
      .string()
      .trim()
      .optional()
      .transform((value) => (value ? value : undefined)),
    FETCH_FAVICON_FALLBACK: z
      .string()
      .trim()
      .optional()
      .transform((value) => {
        if (!value) return true;
        return !["0", "false", "no", "off"].includes(value.toLowerCase());
      }),
  })
  .superRefine((value, context) => {
    const origin = new URL(value.APP_ORIGIN);
    if (origin.pathname !== "/" || origin.search || origin.hash) {
      context.addIssue({
        code: "custom",
        path: ["APP_ORIGIN"],
        message: "APP_ORIGIN 只能包含协议、主机和可选端口",
      });
    }
    if (value.FETCH_PROXY_URL) {
      try {
        const proxy = new URL(value.FETCH_PROXY_URL);
        if (!ALLOWED_PROXY_PROTOCOLS.has(proxy.protocol) || !proxy.hostname) {
          context.addIssue({
            code: "custom",
            path: ["FETCH_PROXY_URL"],
            message: "FETCH_PROXY_URL 仅支持 http/https/socks5/socks5h 协议",
          });
        }
      } catch {
        context.addIssue({
          code: "custom",
          path: ["FETCH_PROXY_URL"],
          message: "FETCH_PROXY_URL 必须是合法的代理地址",
        });
      }
    }
    if (value.APP_ENV === "production") {
      if (origin.protocol !== "https:") {
        context.addIssue({
          code: "custom",
          path: ["APP_ORIGIN"],
          message: "生产环境 APP_ORIGIN 必须使用 HTTPS",
        });
      }
      if (value.AUTH_SECRET === publicPlaceholder) {
        context.addIssue({
          code: "custom",
          path: ["AUTH_SECRET"],
          message: "生产环境 AUTH_SECRET 不能使用模板占位符",
        });
      }
    }
  });

export type AppConfig = Readonly<{
  appEnv: "development" | "test" | "production";
  appOrigin: string;
  authSecret: string;
  databasePath: string;
  uploadsPath: string;
  logLevel: "silent" | "fatal" | "error" | "warn" | "info" | "debug" | "trace";
  isProduction: boolean;
  fetchProxyUrl: string | undefined;
  fetchFaviconFallback: boolean;
}>;

function resolveLocalPath(value: string, cwd: string): string {
  return path.isAbsolute(value) ? path.normalize(value) : path.resolve(cwd, value);
}

export function loadConfig(environment: NodeJS.ProcessEnv = process.env, cwd = process.cwd()): AppConfig {
  const parsed = envSchema.safeParse(environment);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "environment"}: ${issue.message}`)
      .join("; ");
    throw new Error(`应用配置校验失败: ${details}`);
  }

  return Object.freeze({
    appEnv: parsed.data.APP_ENV,
    appOrigin: new URL(parsed.data.APP_ORIGIN).origin,
    authSecret: parsed.data.AUTH_SECRET,
    databasePath: resolveLocalPath(parsed.data.DATABASE_PATH, cwd),
    uploadsPath: resolveLocalPath(parsed.data.UPLOADS_PATH, cwd),
    logLevel: parsed.data.LOG_LEVEL,
    isProduction: parsed.data.APP_ENV === "production",
    fetchProxyUrl: parsed.data.FETCH_PROXY_URL,
    fetchFaviconFallback: parsed.data.FETCH_FAVICON_FALLBACK,
  });
}

let cachedConfig: AppConfig | undefined;

export function getConfig(): AppConfig {
  cachedConfig ??= loadConfig();
  return cachedConfig;
}

export function resetConfigForTests(): void {
  if (process.env.APP_ENV !== "test") {
    throw new Error("仅允许在测试环境重置配置缓存");
  }
  cachedConfig = undefined;
}
