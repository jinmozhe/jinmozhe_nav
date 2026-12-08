import { v7 as uuidv7 } from "uuid";

/** 生成按时间递增的 UUID v7 主键 */
export function newId(): string {
  return uuidv7();
}
