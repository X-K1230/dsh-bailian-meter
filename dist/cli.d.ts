import type { UsageQueryResult } from "./protocol.js";
/**
 * 查询一次 Token Plan 月额度。
 * 登录态过期时 CLI 以退出码 3 提示重新执行，下一次调用会尝试自动续期，所以这里最多重试一次。
 */
export declare function queryTokenPlanUsage(options?: {
    timeoutMs?: number;
}): Promise<UsageQueryResult>;
