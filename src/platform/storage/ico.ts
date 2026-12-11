import "server-only";

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const MAX_ICO_ENTRIES = 64;
const MAX_ICO_DIMENSION = 1024;

export type DecodedIcoFrame =
  | Readonly<{ kind: "png"; buffer: Buffer }>
  | Readonly<{ kind: "rgba"; data: Buffer; width: number; height: number }>;

type IcoEntry = Readonly<{
  width: number;
  height: number;
  bitCount: number;
  bytesInRes: number;
  imageOffset: number;
}>;

/** 判断缓冲区是否具备标准 Windows ICO 文件头签名 */
export function isIcoSignature(buffer: Buffer): boolean {
  if (buffer.length < 22) return false;
  if (buffer.readUInt16LE(0) !== 0 || buffer.readUInt16LE(2) !== 1) return false;
  const count = buffer.readUInt16LE(4);
  return count >= 1 && count <= MAX_ICO_ENTRIES;
}

function decodeDibFrame(slice: Buffer, fallbackWidth: number, fallbackHeight: number): DecodedIcoFrame | null {
  if (slice.length < 40) return null;

  const headerSize = slice.readUInt32LE(0);
  if (headerSize < 40 || headerSize > slice.length) return null;

  const dibWidth = slice.readInt32LE(4);
  const dibHeightRaw = slice.readInt32LE(8);
  const planes = slice.readUInt16LE(12);
  const bitCount = slice.readUInt16LE(14);
  const compression = slice.readUInt32LE(16);
  const colorsUsed = slice.readUInt32LE(32);

  // 仅支持无压缩 BI_RGB(0) 标准位图帧（兼容部分工具将 planes 写为 0 的情况）
  if ((planes !== 0 && planes !== 1) || compression !== 0) return null;
  if (![1, 4, 8, 24, 32].includes(bitCount)) return null;

  const width = dibWidth > 0 ? dibWidth : fallbackWidth;
  // ICO 中的 DIB 高度通常是实际图像高度的两倍（包含 XOR 颜色图与 AND 透明掩码）
  const isTopDown = dibHeightRaw < 0;
  const absDibHeight = Math.abs(dibHeightRaw);
  const height =
    absDibHeight === fallbackHeight * 2
      ? fallbackHeight
      : absDibHeight > 0 && absDibHeight % 2 === 0
        ? absDibHeight / 2
        : fallbackHeight;

  if (width <= 0 || height <= 0 || width > MAX_ICO_DIMENSION || height > MAX_ICO_DIMENSION) {
    return null;
  }

  const paletteCount = bitCount <= 8 ? (colorsUsed > 0 ? Math.min(colorsUsed, 1 << bitCount) : 1 << bitCount) : 0;
  const paletteOffset = headerSize;
  const paletteBytes = paletteCount * 4;
  if (paletteOffset + paletteBytes > slice.length) return null;

  const xorRowStride = Math.floor((width * bitCount + 31) / 32) * 4;
  const xorOffset = paletteOffset + paletteBytes;
  const xorBytes = xorRowStride * height;
  if (xorOffset + xorBytes > slice.length) return null;

  const andRowStride = Math.floor((width + 31) / 32) * 4;
  const andOffset = xorOffset + xorBytes;
  const hasAndMask = andOffset + andRowStride * height <= slice.length;

  const rgba = Buffer.alloc(width * height * 4);
  let hasAnyNonZeroAlpha = false;

  for (let y = 0; y < height; y += 1) {
    const srcRow = isTopDown ? y : height - 1 - y;
    const xorRowBase = xorOffset + srcRow * xorRowStride;
    const andRowBase = andOffset + srcRow * andRowStride;

    for (let x = 0; x < width; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 255;

      if (bitCount === 32) {
        const px = xorRowBase + x * 4;
        b = slice[px] ?? 0;
        g = slice[px + 1] ?? 0;
        r = slice[px + 2] ?? 0;
        a = slice[px + 3] ?? 0;
        if (a !== 0) hasAnyNonZeroAlpha = true;
      } else if (bitCount === 24) {
        const px = xorRowBase + x * 3;
        b = slice[px] ?? 0;
        g = slice[px + 1] ?? 0;
        r = slice[px + 2] ?? 0;
      } else {
        let colorIndex = 0;
        if (bitCount === 8) {
          colorIndex = slice[xorRowBase + x] ?? 0;
        } else if (bitCount === 4) {
          const byte = slice[xorRowBase + (x >> 1)] ?? 0;
          colorIndex = x % 2 === 0 ? (byte >> 4) & 0x0f : byte & 0x0f;
        } else {
          const byte = slice[xorRowBase + (x >> 3)] ?? 0;
          colorIndex = (byte >> (7 - (x & 7))) & 1;
        }
        if (colorIndex < paletteCount) {
          const entryOffset = paletteOffset + colorIndex * 4;
          b = slice[entryOffset] ?? 0;
          g = slice[entryOffset + 1] ?? 0;
          r = slice[entryOffset + 2] ?? 0;
        }
      }

      if (bitCount !== 32 && hasAndMask) {
        const maskByte = slice[andRowBase + (x >> 3)] ?? 0;
        const transparent = ((maskByte >> (7 - (x & 7))) & 1) === 1;
        if (transparent) a = 0;
      }

      const dst = (y * width + x) * 4;
      rgba[dst] = r;
      rgba[dst + 1] = g;
      rgba[dst + 2] = b;
      rgba[dst + 3] = a;
    }
  }

  // 部分老旧 32-bit ICO 全部 alpha 位写 0 并依赖 AND 掩码控制透明区域
  if (bitCount === 32 && !hasAnyNonZeroAlpha) {
    for (let y = 0; y < height; y += 1) {
      const srcRow = isTopDown ? y : height - 1 - y;
      const andRowBase = andOffset + srcRow * andRowStride;
      for (let x = 0; x < width; x += 1) {
        const dst = (y * width + x) * 4;
        if (hasAndMask) {
          const maskByte = slice[andRowBase + (x >> 3)] ?? 0;
          const transparent = ((maskByte >> (7 - (x & 7))) & 1) === 1;
          rgba[dst + 3] = transparent ? 0 : 255;
        } else {
          rgba[dst + 3] = 255;
        }
      }
    }
  }

  return { kind: "rgba", data: rgba, width, height };
}

/** 从 ICO 缓冲区中选择分辨率与色深最优的一帧并安全解码 */
export function decodeBestIcoFrame(buffer: Buffer): DecodedIcoFrame | null {
  if (!isIcoSignature(buffer)) return null;

  const count = buffer.readUInt16LE(4);
  if (6 + count * 16 > buffer.length) return null;

  const entries: IcoEntry[] = [];
  for (let index = 0; index < count; index += 1) {
    const base = 6 + index * 16;
    const width = buffer[base] === 0 ? 256 : (buffer[base] ?? 0);
    const height = buffer[base + 1] === 0 ? 256 : (buffer[base + 1] ?? 0);
    const bitCount = buffer.readUInt16LE(base + 6);
    const bytesInRes = buffer.readUInt32LE(base + 8);
    const imageOffset = buffer.readUInt32LE(base + 12);

    if (bytesInRes === 0 || imageOffset < 6 + count * 16 || imageOffset >= buffer.length) {
      continue;
    }
    const clampedBytes = Math.min(bytesInRes, buffer.length - imageOffset);
    entries.push({ width, height, bitCount, bytesInRes: clampedBytes, imageOffset });
  }

  // 按清晰度（像素面积）和色深从高到低排序，优先提取高清图像
  entries.sort((left, right) => {
    const areaDiff = right.width * right.height - left.width * left.height;
    if (areaDiff !== 0) return areaDiff;
    return right.bitCount - left.bitCount;
  });

  for (const entry of entries) {
    const slice = buffer.subarray(entry.imageOffset, entry.imageOffset + entry.bytesInRes);
    if (slice.length >= 8 && slice.subarray(0, 8).equals(PNG_SIGNATURE)) {
      return { kind: "png", buffer: slice };
    }
    const decoded = decodeDibFrame(slice, entry.width, entry.height);
    if (decoded) {
      return decoded;
    }
  }

  return null;
}
