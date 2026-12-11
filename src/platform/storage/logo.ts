import "server-only";

import fs from "node:fs";
import path from "node:path";

import sharp, { type Metadata } from "sharp";

import { getConfig } from "@/platform/config";
import { AppError, newId } from "@/shared/kernel";

import { decodeBestIcoFrame, isIcoSignature } from "./ico";

const MAX_FILE_SIZE = 2 * 1024 * 1024;
const MAX_DIMENSION = 4096;
const MAX_PIXELS = 16_777_216;
const UUID_PATTERN = /^[0-9a-f-]{36}$/i;

function hasAllowedBitmapSignature(buffer: Buffer): boolean {
  const jpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const png = buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const webp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP";
  return jpeg || png || webp;
}

function removeDirectory(directory: string): void {
  try {
    fs.rmSync(directory, { recursive: true, force: true });
  } catch {
    // 清理异常可由 scripts/cleanup-logos.mjs 定期回收
  }
}

/** 校验并重编码上传或抓取的位图（支持 JPEG/PNG/WebP/ICO），生成 64x64 与 128x128 两个 WebP 版本 */
export async function processLogoBuffer(buffer: Buffer): Promise<string> {
  if (buffer.length === 0 || buffer.length > MAX_FILE_SIZE) {
    throw new AppError("INVALID_INPUT", "Logo 文件必须小于或等于 2 MiB", 400);
  }

  let bitmapBuffer: Buffer | null = null;
  let rawFrame: Readonly<{ data: Buffer; width: number; height: number }> | null = null;

  if (hasAllowedBitmapSignature(buffer)) {
    bitmapBuffer = buffer;
  } else if (isIcoSignature(buffer)) {
    const decoded = decodeBestIcoFrame(buffer);
    if (!decoded) {
      throw new AppError("INVALID_INPUT", "ICO 图标文件无法安全解码", 400);
    }
    if (decoded.kind === "png") {
      bitmapBuffer = decoded.buffer;
    } else {
      rawFrame = { data: decoded.data, width: decoded.width, height: decoded.height };
    }
  } else {
    throw new AppError("INVALID_INPUT", "Logo 只接受 JPEG、PNG、WebP 或 ICO 图标", 400);
  }

  if (bitmapBuffer) {
    const image = sharp(bitmapBuffer, { animated: false, failOn: "error", limitInputPixels: MAX_PIXELS });
    let metadata: Metadata;
    try {
      metadata = await image.metadata();
    } catch {
      throw new AppError("INVALID_INPUT", "Logo 文件无法安全解码", 400);
    }
    if (!metadata.width || !metadata.height || metadata.width > MAX_DIMENSION || metadata.height > MAX_DIMENSION) {
      throw new AppError("INVALID_INPUT", "Logo 宽高均不能超过 4096 像素", 400);
    }
    if ((metadata.pages ?? 1) > 1) {
      throw new AppError("INVALID_INPUT", "Logo 不接受动画或多帧图片", 400);
    }
  }

  const key = newId();
  const logosRoot = path.join(getConfig().uploadsPath, "logos");
  const stagingPath = path.join(logosRoot, ".staging", key);
  const finalPath = path.join(logosRoot, key);
  fs.mkdirSync(stagingPath, { recursive: true });

  try {
    await Promise.all(
      [64, 128].map((size) => {
        const pipeline = bitmapBuffer
          ? sharp(bitmapBuffer, { animated: false, failOn: "error", limitInputPixels: MAX_PIXELS }).rotate()
          : sharp(rawFrame!.data, {
              raw: { width: rawFrame!.width, height: rawFrame!.height, channels: 4 },
            });
        return pipeline
          .resize(size, size, {
            fit: "contain",
            background: { r: 0, g: 0, b: 0, alpha: 0 },
            withoutEnlargement: false,
          })
          .webp({ quality: 82 })
          .toFile(path.join(stagingPath, `${size}.webp`));
      }),
    );
    fs.mkdirSync(logosRoot, { recursive: true });
    fs.renameSync(stagingPath, finalPath);
    return key;
  } catch (error) {
    removeDirectory(stagingPath);
    removeDirectory(finalPath);
    throw new AppError("STORAGE_ERROR", "Logo 处理失败，请更换图片后重试", 500, {
      cause: error instanceof Error ? error.message : "unknown",
    });
  }
}

export async function processLogoUpload(file: File): Promise<string> {
  if (file.size === 0 || file.size > MAX_FILE_SIZE) {
    throw new AppError("INVALID_INPUT", "Logo 文件必须小于或等于 2 MiB", 400);
  }
  return processLogoBuffer(Buffer.from(await file.arrayBuffer()));
}

export function removeLogoFiles(key: string | null | undefined): void {
  if (!key || !UUID_PATTERN.test(key)) return;
  removeDirectory(path.join(getConfig().uploadsPath, "logos", key));
}

export function resolveLogoFile(key: string, size: 64 | 128): string {
  if (!UUID_PATTERN.test(key)) {
    throw new AppError("NOT_FOUND", "Logo 不存在", 404);
  }
  const resolved = path.join(getConfig().uploadsPath, "logos", key, `${size}.webp`);
  if (!fs.existsSync(resolved)) {
    throw new AppError("NOT_FOUND", "Logo 不存在", 404);
  }
  return resolved;
}
