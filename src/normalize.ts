// 纯函数：解析 bailian-cli 的用量输出与错误信封。
import type { Usage } from "./protocol.js";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** 数字或数字字符串 → 有限数字；其余一律 null。 */
export function toNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function clampPercent(value: unknown): number | null {
  const number = toNumber(value);
  if (number === null) return null;
  return Math.min(100, Math.max(0, number));
}

export type UsageParseResult =
  | { ok: true; usage: Usage }
  | { ok: false; error: "bad-output" | "no-data" };

/**
 * 解析 `bl usage token-plan --output json --quiet` 的 stdout。
 * JSON 保留接口的原始比例（0.21 表示 21%），而界面使用 0..100 的百分数，因此这里乘 100。
 */
export function parseUsageOutput(stdout: unknown): UsageParseResult {
  const text = typeof stdout === "string" ? stdout.replace(/^\uFEFF/, "").trim() : "";
  if (text === "") return { ok: false, error: "bad-output" };
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    return { ok: false, error: "bad-output" };
  }
  if (!isRecord(payload)) return { ok: false, error: "bad-output" };
  if (payload.hasQuotaData === false) return { ok: false, error: "no-data" };
  const ratio = toNumber(payload.per1MonthPercentage);
  if (ratio === null) return { ok: false, error: "no-data" };
  const usedPercent = clampPercent(ratio * 100);
  if (usedPercent === null) return { ok: false, error: "no-data" };
  return {
    ok: true,
    usage: {
      usedPercent,
      resetAt: toNumber(payload.per1MonthResetTime),
    },
  };
}

export interface CliErrorInfo {
  code: number | null;
  apiCode: string | null;
  message: string | null;
  hint: string | null;
}

export interface LoginErrorInfo {
  readonly code?: number | null;
  readonly apiCode?: string | null;
  readonly message?: string | null;
}

const emptyCliError = (): CliErrorInfo => ({ code: null, apiCode: null, message: null, hint: null });

/** CLI 的 stderr 是 JSON 错误信封，可能夹在 warning 之后；解析失败时只保留退出码。 */
export function parseCliError(stderr: unknown): CliErrorInfo {
  const text = typeof stderr === "string" ? stderr.trim() : "";
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return emptyCliError();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    return emptyCliError();
  }
  if (!isRecord(parsed)) return emptyCliError();
  const error = isRecord(parsed.error) ? parsed.error : parsed;
  const stringOrNull = (value: unknown): string | null =>
    typeof value === "string" && value.trim() !== "" ? value.trim() : null;
  return {
    code: toNumber(error.code),
    apiCode: stringOrNull(error.api_code),
    message: stringOrNull(error.message),
    hint: stringOrNull(error.hint),
  };
}

export function isLoginRequired(exitCode: number | null, info: LoginErrorInfo | null = null): boolean {
  if (exitCode === 3 || info?.code === 3) return true;
  const text = `${info?.apiCode ?? ""} ${info?.message ?? ""}`.toLowerCase();
  return (
    text.includes("notloggedin") ||
    text.includes("notlogined") ||
    text.includes("not logged in") ||
    text.includes("not login") ||
    text.includes("session is not logged in") ||
    text.includes("expired")
  );
}
