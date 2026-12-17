import type { Usage } from "./protocol.js";
/** 数字或数字字符串 → 有限数字；其余一律 null。 */
export declare function toNumber(value: unknown): number | null;
export declare function clampPercent(value: unknown): number | null;
export type UsageParseResult = {
    ok: true;
    usage: Usage;
} | {
    ok: false;
    error: "bad-output" | "no-data";
};
/**
 * 解析 `bl usage token-plan --output json --quiet` 的 stdout。
 * JSON 保留接口的原始比例（0.21 表示 21%），而界面使用 0..100 的百分数，因此这里乘 100。
 */
export declare function parseUsageOutput(stdout: unknown): UsageParseResult;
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
/** CLI 的 stderr 是 JSON 错误信封，可能夹在 warning 之后；解析失败时只保留退出码。 */
export declare function parseCliError(stderr: unknown): CliErrorInfo;
export declare function isLoginRequired(exitCode: number | null, info?: LoginErrorInfo | null): boolean;
