import type { UsageQueryResult } from "./protocol.js";
export interface CliRunSummary {
    exitCode: number | null;
    timedOut: boolean;
    spawnError: string | null;
    stderr: string;
}
/** 纯函数：把一次非成功的 CLI 子进程结果归类，便于覆盖 Windows cmd.exe 找不到命令的分支。 */
export declare function classifyCliFailure(run: CliRunSummary): UsageQueryResult | null;
/**
 * 查询一次 Token Plan 月额度。
 * 登录态过期时 CLI 以退出码 3 提示重新执行，下一次调用会尝试自动续期，所以这里最多重试一次。
 */
export declare function queryTokenPlanUsage(options?: {
    timeoutMs?: number;
}): Promise<UsageQueryResult>;
