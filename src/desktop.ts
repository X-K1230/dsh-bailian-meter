// 桌面模式：在 DSH 窗口之外常驻一个透明置顶的月额度胶囊。
// Host 负责开关状态、刷新与 Electron helper 生命周期；helper 是独立的 Electron 子进程，
// 通过本机回环地址上的临时 HTTP 桥（随机端口 + 随机令牌）拉取额度与发送右键命令，不暴露到外网。
import { spawn, type ChildProcess, type SpawnOptions } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { MeterPayload } from "./protocol.js";

export const DESKTOP_ROUTE = "/dsh-bailian-meter-4b7d/desktop-mode";
export const DESKTOP_DIAG_ROUTE = "/dsh-bailian-meter-4b7d/diag";
export const DESKTOP_ROUTE_PREFIX = "/dsh-bailian-meter-4b7d";
const DEFAULT_REFRESH_MS = 10 * 60 * 1000;

export interface DesktopState {
  ok: boolean;
  enabled: boolean;
  running: boolean;
  available: boolean;
  reason: string | null;
}

export interface DesktopLogger {
  warn(message: string): void;
  info?(message: string): void;
}

export interface DesktopManagerOptions {
  homeDir?: string;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  configuredElectronPath?: string;
  helperMain?: string;
  spawnChild?: (command: string, args: string[], options: SpawnOptions) => ChildProcess;
  existsFile?: (file: string) => boolean;
  refresh?: () => Promise<MeterPayload>;
  getCached?: () => MeterPayload | null;
  logger?: DesktopLogger;
  autoRefreshMs?: number;
}

interface PersistedDesktopState {
  version: 1;
  enabled: boolean;
}

export function defaultDshHome(env: NodeJS.ProcessEnv = process.env): string {
  const fromEnv = typeof env.DSH_HOME === "string" && env.DSH_HOME.trim() !== "" ? env.DSH_HOME.trim() : "";
  return fromEnv || path.join(os.homedir(), ".dsh");
}

export function desktopStoragePath(homeDir: string): string {
  return path.join(homeDir, "storages", "dsh-bailian-meter-desktop.json");
}

function electronRelativePath(platform: NodeJS.Platform): string {
  if (platform === "win32") return "electron.exe";
  if (platform === "darwin") return path.join("Electron.app", "Contents", "MacOS", "Electron");
  return "electron";
}

export function resolveElectronPath(options: {
  homeDir?: string;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  configured?: string;
  existsFile?: (file: string) => boolean;
} = {}): string | null {
  const env = options.env ?? process.env;
  const homeDir = options.homeDir ?? defaultDshHome(env);
  const platform = options.platform ?? process.platform;
  const exists = options.existsFile ?? ((file: string) => {
    try { return fs.statSync(file).isFile(); } catch { return false; }
  });
  const candidates = [
    options.configured?.trim(),
    env.DSH_METER_ELECTRON_PATH?.trim(),
    env.DSH_PET_ELECTRON_PATH?.trim(),
    path.join(homeDir, "electron", electronRelativePath(platform)),
  ];
  for (const candidate of candidates) {
    if (candidate && exists(candidate)) return candidate;
  }
  return null;
}

export function defaultHelperMain(moduleUrl: string = import.meta.url): string {
  return fileURLToPath(new URL("./desktop-helper/main.js", moduleUrl));
}

function sendJson(res: ServerResponse, status: number, payload: unknown, extra: Record<string, string> = {}): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
    ...extra,
  });
  res.end(body);
}

export class DesktopManager {
  private readonly homeDir: string;
  private readonly statePath: string;
  private readonly helperMain: string;
  private readonly env: NodeJS.ProcessEnv;
  private readonly platform: NodeJS.Platform;
  private readonly configuredElectronPath: string;
  private readonly spawnChild: (command: string, args: string[], options: SpawnOptions) => ChildProcess;
  private readonly existsFile: (file: string) => boolean;
  private readonly refresh: (() => Promise<MeterPayload>) | undefined;
  private readonly getCached: (() => MeterPayload | null) | undefined;
  private readonly logger: DesktopLogger | undefined;
  private readonly autoRefreshMs: number;
  private child: ChildProcess | null = null;
  private enabled = false;
  private paused = false;
  private reason: string | null = null;
  private latest: MeterPayload | null = null;
  private stderrTail = "";
  private refreshing = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private bridge: Server | null = null;
  private bridgeToken = "";
  private bridgeBase = "";
  private starting: Promise<DesktopState> | null = null;

  constructor(options: DesktopManagerOptions = {}) {
    this.env = options.env ?? process.env;
    this.platform = options.platform ?? process.platform;
    this.homeDir = options.homeDir ?? defaultDshHome(this.env);
    this.statePath = desktopStoragePath(this.homeDir);
    this.helperMain = options.helperMain ?? defaultHelperMain();
    this.configuredElectronPath = options.configuredElectronPath ?? "";
    this.spawnChild = options.spawnChild ?? ((command, args, spawnOptions) => spawn(command, args, spawnOptions));
    this.existsFile = options.existsFile ?? ((file) => { try { return fs.statSync(file).isFile(); } catch { return false; } });
    this.refresh = options.refresh;
    this.getCached = options.getCached;
    this.logger = options.logger;
    this.autoRefreshMs = options.autoRefreshMs ?? DEFAULT_REFRESH_MS;
    this.enabled = this.readPersisted();
    if (this.autoRefreshMs > 0) {
      this.timer = setInterval(() => {
        if (this.enabled && this.child) void this.triggerRefresh();
      }, this.autoRefreshMs);
      this.timer.unref?.();
    }
  }

  private warn(message: string): void {
    try { this.logger?.warn(`dsh-bailian-meter: ${message}`); } catch { /* 日志失败不影响桌面窗口 */ }
  }

  private readPersisted(): boolean {
    try {
      const raw = JSON.parse(fs.readFileSync(this.statePath, "utf8")) as Partial<PersistedDesktopState>;
      return raw.version === 1 && raw.enabled === true;
    } catch {
      return false;
    }
  }

  private writePersisted(): void {
    try {
      fs.mkdirSync(path.dirname(this.statePath), { recursive: true });
      const tmp = `${this.statePath}.${process.pid}.tmp`;
      const value: PersistedDesktopState = { version: 1, enabled: this.enabled };
      fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, "utf8");
      fs.renameSync(tmp, this.statePath);
    } catch (error) {
      this.warn(`无法保存桌面模式状态：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private electronPath(): string | null {
    return resolveElectronPath({
      homeDir: this.homeDir,
      env: this.env,
      platform: this.platform,
      configured: this.configuredElectronPath,
      existsFile: this.existsFile,
    });
  }

  private available(): boolean {
    return this.electronPath() !== null && this.existsFile(this.helperMain);
  }

  state(): DesktopState {
    const available = this.available();
    const running = this.child !== null && this.child.exitCode === null && this.child.killed !== true;
    let reason = this.reason;
    if (reason === null && !available) {
      reason = this.electronPath() === null
        ? "未找到 Electron 运行时：可将 electron.exe 放到 DSH_HOME/electron，或设置 DSH_METER_ELECTRON_PATH"
        : "桌面模式辅助文件缺失，请重新安装插件";
    }
    return {
      ok: (!this.enabled || running) && available,
      enabled: this.enabled,
      running,
      available,
      reason,
    };
  }

  async resume(): Promise<DesktopState> {
    if (!this.paused && this.enabled && this.child === null && this.available()) return this.start();
    if (!this.enabled || !this.available()) {
      if (this.enabled) {
        this.enabled = false;
        this.writePersisted();
      }
    }
    return this.state();
  }

  async setEnabled(enabled: boolean): Promise<DesktopState> {
    if (!enabled) {
      this.enabled = false;
      this.reason = null;
      this.writePersisted();
      this.stopChild();
      return this.state();
    }
    return this.start();
  }

  private start(): Promise<DesktopState> {
    if (this.starting !== null) return this.starting;
    this.starting = this.doStart().finally(() => { this.starting = null; });
    return this.starting;
  }

  private async doStart(): Promise<DesktopState> {
    this.paused = false;
    const electron = this.electronPath();
    if (electron === null) {
      this.enabled = false;
      this.reason = "未找到 Electron 运行时：可将 electron.exe 放到 DSH_HOME/electron，或设置 DSH_METER_ELECTRON_PATH";
      this.writePersisted();
      return { ...this.state(), ok: false };
    }
    if (!this.existsFile(this.helperMain)) {
      this.enabled = false;
      this.reason = "桌面模式辅助文件缺失，请重新安装插件";
      this.writePersisted();
      return { ...this.state(), ok: false };
    }
    if (this.child !== null && this.child.exitCode === null && this.child.killed !== true) {
      this.enabled = true;
      return this.state();
    }

    let bridgeBase: string;
    try {
      bridgeBase = await this.ensureBridge();
    } catch (error) {
      this.enabled = false;
      this.reason = `无法启动桌面模式通信桥：${error instanceof Error ? error.message : String(error)}`;
      this.writePersisted();
      return { ...this.state(), ok: false };
    }

    const env: NodeJS.ProcessEnv = { ...this.env };
    delete env.ELECTRON_RUN_AS_NODE;
    env.DSH_METER_HOST_PID = String(process.pid);
    env.DSH_METER_BRIDGE_URL = bridgeBase;
    env.DSH_METER_BRIDGE_TOKEN = this.bridgeToken;
    let child: ChildProcess;
    try {
      child = this.spawnChild(electron, [this.helperMain], { env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true, cwd: this.homeDir });
    } catch (error) {
      this.enabled = false;
      this.reason = `桌面窗口启动失败：${error instanceof Error ? error.message : String(error)}`;
      this.writePersisted();
      return { ...this.state(), ok: false };
    }

    this.child = child;
    this.stderrTail = "";
    this.reason = null;
    this.enabled = true;
    this.writePersisted();

    child.stdout?.on("data", () => { /* 保留日志读取端避免管道堵塞 */ });
    child.stderr?.on("data", (chunk: Buffer | string) => {
      this.stderrTail = `${this.stderrTail}${String(chunk)}`.slice(-400);
    });
    child.on("error", (error: Error) => {
      if (this.child !== child) return;
      this.child = null;
      this.enabled = false;
      this.reason = `桌面窗口启动失败：${error.message}`;
      this.writePersisted();
      this.warn(this.reason);
    });
    child.on("exit", (code: number | null) => {
      if (this.child !== child) return;
      this.child = null;
      if (!this.enabled) return;
      this.enabled = false;
      const detail = this.stderrTail.trim();
      this.reason = `桌面窗口已退出（${code === null ? "未知" : String(code)}）${detail ? `：${detail.slice(-160)}` : ""}`;
      this.writePersisted();
      this.warn(this.reason);
    });

    const cached = this.getCached?.() ?? null;
    if (cached !== null) {
      this.publish(cached);
      if (Date.now() - cached.fetchedAt > 60 * 1000) void this.triggerRefresh();
    } else {
      void this.triggerRefresh();
    }
    return this.state();
  }

  private async ensureBridge(): Promise<string> {
    if (this.bridge !== null && this.bridgeBase !== "") return this.bridgeBase;
    const token = randomBytes(24).toString("hex");
    const server = createServer((req, res) => { this.handleBridgeRequest(token, req, res); });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => {
        server.removeListener("error", reject);
        resolve();
      });
    });
    const address = server.address();
    if (address === null || typeof address !== "object") {
      server.close();
      throw new Error("无法分配本机回环端口");
    }
    this.bridge = server;
    this.bridgeToken = token;
    this.bridgeBase = `http://127.0.0.1:${address.port}`;
    return this.bridgeBase;
  }

  private closeBridge(): void {
    const server = this.bridge;
    this.bridge = null;
    this.bridgeToken = "";
    this.bridgeBase = "";
    if (server === null) return;
    try { server.close(); } catch { /* 已关闭 */ }
    try { (server as Server & { closeAllConnections?: () => void }).closeAllConnections?.(); } catch { /* 忽略 */ }
  }

  private handleBridgeRequest(token: string, req: IncomingMessage, res: ServerResponse): void {
    const provided = req.headers["x-meter-token"];
    if (typeof provided !== "string" || provided !== token) {
      sendJson(res, 403, { ok: false });
      return;
    }
    const pathname = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
    const method = req.method ?? "GET";
    if (pathname === "/state" && method === "GET") {
      sendJson(res, 200, { ok: true, payload: this.latest, pending: this.refreshing, enabled: this.enabled });
      return;
    }
    if (pathname === "/command" && method === "POST") {
      void readJsonBody(req).then((body) => {
        const action = body !== null && typeof body === "object" ? (body as { action?: unknown }).action : undefined;
        if (action === "refresh") {
          sendJson(res, 200, { ok: true });
          void this.triggerRefresh();
          return;
        }
        if (action === "disable") {
          sendJson(res, 200, { ok: true });
          setTimeout(() => { void this.setEnabled(false); }, 120);
          return;
        }
        sendJson(res, 400, { ok: false, reason: "unknown-action" });
      }).catch(() => { sendJson(res, 400, { ok: false, reason: "bad-request" }); });
      return;
    }
    sendJson(res, 404, { ok: false });
  }

  private stopChild(): void {
    const child = this.child;
    this.child = null;
    this.closeBridge();
    if (!child) return;
    try {
      child.kill();
    } catch { /* 已退出 */ }
    const timer = setTimeout(() => {
      try { if (child.exitCode === null && !child.killed) child.kill(); } catch { /* 已退出 */ }
    }, 900);
    timer.unref?.();
  }

  dispose(): void {
    this.paused = true;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.enabled = false;
    this.stopChild();
  }

  publish(payload: MeterPayload): void {
    this.latest = payload;
  }

  async triggerRefresh(): Promise<void> {
    if (this.refreshing || !this.refresh || this.child === null) return;
    this.refreshing = true;
    try {
      const payload = await this.refresh();
      if (payload) this.publish(payload);
    } catch (error) {
      this.warn(`桌面模式刷新失败：${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.refreshing = false;
    }
  }
}

export function isSameOriginRequest(headers: Record<string, string | string[] | undefined> | undefined): boolean {
  try {
    const rawHost = headers?.host;
    const host = (Array.isArray(rawHost) ? rawHost[0] : rawHost)?.trim();
    if (!host) return false;
    const hostname = new URL(`http://${host}`).hostname.toLowerCase();
    if (!["localhost", "127.0.0.1", "::1", "[::1]"].includes(hostname)) return false;
    const rawSite = headers?.["sec-fetch-site"];
    if ((Array.isArray(rawSite) ? rawSite[0] : rawSite) === "cross-site") return false;
    const rawOrigin = headers?.origin;
    const origin = Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin;
    if (origin === undefined || origin === "null") return true;
    if (origin === "dsh-app://app") return true;
    return new URL(origin).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

export async function readJsonBody(req: AsyncIterable<Buffer | string>, limit = 4096): Promise<unknown> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    const buffer = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
    size += buffer.length;
    if (size > limit) throw new Error("请求体过大");
    chunks.push(buffer);
  }
  const text = Buffer.concat(chunks).toString("utf8").trim();
  if (!text) return {};
  return JSON.parse(text);
}
