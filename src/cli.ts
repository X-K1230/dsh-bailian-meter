// 通过本机 bailian-cli 查询月额度。认证与续期交给 CLI，插件只解析归一化后的月用量。
import { execFile } from "node:child_process";
import { DEFAULT_TIMEOUT_MS } from "./config.js";
import { isLoginRequired, parseCliError, parseUsageOutput } from "./normalize.js";
import type { UsageQueryResult } from "./protocol.js";

const CLI_COMMAND = "bl";
const CLI_ARGS = ["usage", "token-plan", "--output", "json", "--quiet"] as const;
const MAX_OUTPUT_BYTES = 1024 * 1024;

interface CliRun {
  exitCode: number | null;
  timedOut: boolean;
  spawnError: string | null;
  stdout: string;
  stderr: string;
}

function runCli(timeoutMs: number): Promise<CliRun> {
  const windows = process.platform === "win32";
  const env: NodeJS.ProcessEnv = { ...process.env };
  let file = CLI_COMMAND;
  let args: string[] = [...CLI_ARGS];
  if (windows) {
    // CLI 会启动 Windows PowerShell 5.1 校验 OAuth 文件 ACL；继承自 Node 的 PowerShell 7 模块路径会让它加载失败。
    const systemRoot = env.SystemRoot || env.windir || "C:\\Windows";
    env.PSModulePath = `${systemRoot}\\System32\\WindowsPowerShell\\v1.0\\Modules`;
    file = env.ComSpec || "cmd.exe";
    // 参数固定且不含用户输入，整条命令交给 cmd.exe，避免 Node 直接 spawn .cmd 时的 EINVAL。
    args = ["/d", "/s", "/c", [CLI_COMMAND, ...CLI_ARGS].join(" ")];
  }
  return new Promise((resolve) => {
    execFile(
      file,
      args,
      { encoding: "utf8", timeout: timeoutMs, windowsHide: true, maxBuffer: MAX_OUTPUT_BYTES, env },
      (error, stdout, stderr) => {
        if (error === null) {
          resolve({ exitCode: 0, timedOut: false, spawnError: null, stdout: stdout ?? "", stderr: stderr ?? "" });
          return;
        }
        resolve({
          exitCode: typeof error.code === "number" ? error.code : null,
          timedOut: error.killed === true || error.code === "ETIMEDOUT",
          spawnError: typeof error.code === "string" ? error.code : null,
          stdout: stdout ?? "",
          stderr: stderr ?? "",
        });
      },
    );
  });
}

export interface CliRunSummary {
  exitCode: number | null;
  timedOut: boolean;
  spawnError: string | null;
  stderr: string;
}

function failure(error: string, detail: string | null = null): UsageQueryResult {
  return { usage: null, error, detail };
}

/** 纯函数：把一次非成功的 CLI 子进程结果归类，便于覆盖 Windows cmd.exe 找不到命令的分支。 */
export function classifyCliFailure(run: CliRunSummary): UsageQueryResult | null {
  if (run.timedOut) return failure("cli-timeout");
  if (run.spawnError !== null) return failure("cli-not-found", `无法启动 ${CLI_COMMAND}（${run.spawnError}）`);
  const stderr = run.stderr.trim();
  // Windows 下经 cmd.exe 调用 .cmd 启动器时，PATH 中没有 bl 不会触发 spawn ENOENT，
  // 而是 cmd.exe 退出码 9009 并输出“不是内部或外部命令 / not recognized”。
  if (
    run.exitCode === 9009 ||
    (!stderr.startsWith("{") && /not recognized as an internal or external command|不是内部或外部命令|command not found|cannot find/i.test(stderr))
  ) {
    return failure("cli-not-found", stderr || "系统找不到 bl 命令");
  }
  return null;
}

/**
 * 查询一次 Token Plan 月额度。
 * 登录态过期时 CLI 以退出码 3 提示重新执行，下一次调用会尝试自动续期，所以这里最多重试一次。
 */
export async function queryTokenPlanUsage(options: { timeoutMs?: number } = {}): Promise<UsageQueryResult> {
  const timeoutMs =
    typeof options.timeoutMs === "number" && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_TIMEOUT_MS;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const run = await runCli(timeoutMs);
    const classified = classifyCliFailure(run);
    if (classified !== null) {
      if (classified.error === "cli-timeout") {
        return failure("cli-timeout", `bl 超过 ${Math.ceil(timeoutMs / 1000)} 秒未返回`);
      }
      return classified;
    }
    if (run.exitCode === 0) {
      const parsed = parseUsageOutput(run.stdout);
      if (!parsed.ok) return failure(parsed.error);
      return { usage: parsed.usage, error: null, detail: null };
    }
    const info = parseCliError(run.stderr);
    if (isLoginRequired(run.exitCode, info)) {
      if (attempt === 0) continue;
      return failure("login-required", info.hint ?? info.message ?? null);
    }
    const detail = info.message
      ? info.hint
        ? `${info.message}（${info.hint}）`
        : info.message
      : run.stderr.trim() || `bl 退出码 ${run.exitCode ?? "未知"}`;
    return failure("cli-failed", detail);
  }
  return failure("login-required", null);
}
