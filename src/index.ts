// Host 半：经由本机 bailian-cli 读取阿里云百炼 Token Plan 的月用量。
// 认证、续期与凭据存储由 CLI 负责；插件只解析归一化后的月已用比例与重置时间。
import fs from "node:fs";
import { IncomingMessage, type ServerResponse } from "node:http";
import os from "node:os";
import path from "node:path";
import type { Context } from "@deepseek-ai/cordis";
import z from "@deepseek-ai/schemastery";
import { TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { queryTokenPlanUsage } from "./cli.js";
import {
  DEFAULT_CACHE_MS,
  DEFAULT_TIMEOUT_MS,
  SUBSCRIPTION_PAGE,
  tokenPlanIdsFromConfig,
  tokenPlanIdsFromEditor,
  tokenPlanIdsFromForms,
} from "./config.js";
import {
  DESKTOP_DIAG_ROUTE,
  DESKTOP_ROUTE,
  DesktopManager,
  isSameOriginRequest,
  readJsonBody,
} from "./desktop.js";
import type { DesktopState } from "./desktop.js";
import type { MeterPayload, ProviderList } from "./protocol.js";

const PROVIDER_IDS_CACHE_MS = 60 * 1000;

export const Config = z.object({
  timeoutMs: z.number().default(DEFAULT_TIMEOUT_MS),
  cacheMs: z.number().default(DEFAULT_CACHE_MS),
  providerIds: z.array(z.string()).default([]),
  electronPath: z.string().default(""),
});

export interface MeterConfig {
  timeoutMs?: number;
  cacheMs?: number;
  providerIds?: string[];
  electronPath?: string;
}

interface Timed<T> {
  at: number;
  value: T;
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object";
}

export class BailianMeterGateway extends TypertRemoteService {
  static Config = Config;
  private readonly config: MeterConfig;
  private cache: { at: number; payload: MeterPayload } | null = null;
  private inflight: Promise<MeterPayload> | null = null;
  private idsCache: Timed<ProviderList> | null = null;
  private readonly desktop: DesktopManager;

  constructor(ctx: Context, config: MeterConfig = {}) {
    super(ctx, "bailianMeter");
    this.config = config;
    const logger = (ctx as unknown as { logger?: { warn?(message: string): void } }).logger;
    this.desktop = new DesktopManager({
      configuredElectronPath: config.electronPath,
      refresh: () => this.refresh(),
      getCached: () => this.cache?.payload ?? null,
      logger: { warn: (message) => { try { logger?.warn?.(message); } catch { /* 日志失败不影响服务 */ } } },
    });
    this.ctx.effect(() => () => { this.desktop.dispose(); }, "dsh-bailian-meter: desktop window");
    this.ctx.inject(["webServer"], (child: unknown) => {
      const scope = child as {
        webServer?: { register(route: { kind: "exact"; path: string; handler: (req: IncomingMessage, res: ServerResponse) => unknown }): () => void };
        effect(callback: () => unknown, label?: string): unknown;
      };
      const server = scope.webServer;
      if (!server) return;
      scope.effect(() => server.register({
        kind: "exact",
        path: DESKTOP_ROUTE,
        handler: (req, res) => { void this.handleDesktopHttp(req, res); },
      }), "dsh-bailian-meter: desktop mode route");
      scope.effect(() => server.register({
        kind: "exact",
        path: DESKTOP_DIAG_ROUTE,
        handler: (req, res) => { void this.handleDiagHttp(req, res); },
      }), "dsh-bailian-meter: client diagnostics route");
    });
    void this.desktop.resume();
    this.ctx.inject(["clientModules"], (child: unknown) => {
      const scope = child as {
        clientModules?: { graph?: () => unknown };
        get?: (name: string) => unknown;
        effect?: (callback: () => unknown, label?: string) => unknown;
      };
      const modules = (scope.clientModules ?? scope.get?.("clientModules")) as { graph?: () => unknown } | undefined;
      const dump = (): void => {
        try {
          const graph = modules?.graph?.() as { entries?: unknown[] } | undefined;
          const rows = Array.isArray(graph?.entries) ? graph.entries : [];
          const pick = (row: unknown): Record<string, unknown> | null => {
            if (!isRecord(row)) return null;
            return {
              id: row.id, rev: row.rev, url: row.url, inject: row.inject, external: row.external, phase: row.phase,
            };
          };
          const related = rows
            .filter((row) => isRecord(row) && typeof row.id === "string" && /bailian|meter/.test(row.id))
            .map(pick);
          const rawRows = rows.filter((row) => isRecord(row) && typeof row.id === "string" && /bailian|meter/.test(row.id));
          this.writeClientDiag(JSON.stringify({ kind: "host-client-graph", count: rows.length, related, raw: rawRows.map((r) => JSON.stringify(r).slice(0, 800)) }));
        } catch (error) {
          this.writeClientDiag(JSON.stringify({ kind: "host-client-graph-error", message: error instanceof Error ? error.message : String(error) }));
        }
      };
      try {
        const mod = modules as { onGraphChanged?: (cb: () => void) => () => void; onRebuilt?: (cb: (id: string, rev: string) => void) => () => void } | undefined;
        if (typeof mod?.onGraphChanged === "function") {
          const off = mod.onGraphChanged(() => { setTimeout(dump, 50); });
          scope.effect?.(() => off, "dsh-bailian-meter: client graph changed diag");
        }
      } catch { /* 诊断监听失败不影响主流程 */ }
      const timer = setTimeout(dump, 1800);
      timer.unref?.();
      scope.effect?.(() => () => { clearTimeout(timer); }, "dsh-bailian-meter: client graph diag");
    });
  }

  private async handleDesktopHttp(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const send = (status: number, payload: unknown, extra: Record<string, string> = {}): void => {
      const body = JSON.stringify(payload);
      res.writeHead(status, {
        "content-type": "application/json; charset=utf-8",
        "content-length": Buffer.byteLength(body),
        "cache-control": "no-store",
        ...extra,
      });
      res.end(body);
    };
    try {
      if (!isSameOriginRequest(req.headers as Record<string, string | string[] | undefined>)) {
        send(403, { ...this.desktop.state(), ok: false, reason: "forbidden-origin" });
        return;
      }
      const method = req.method ?? "GET";
      if (method === "GET") {
        send(200, this.desktop.state());
        return;
      }
      if (method !== "POST") {
        send(405, { ...this.desktop.state(), ok: false, reason: "仅支持 GET 或 POST" }, { allow: "GET, POST" });
        return;
      }
      let body: unknown;
      try {
        body = await readJsonBody(req);
      } catch {
        send(400, { ...this.desktop.state(), ok: false, reason: "请求体不是合法的 JSON" });
        return;
      }
      const enabled = body !== null && typeof body === "object" ? (body as { enabled?: unknown }).enabled : undefined;
      if (typeof enabled !== "boolean") {
        send(400, { ...this.desktop.state(), ok: false, reason: "enabled 必须是布尔值" });
        return;
      }
      send(200, await this.desktop.setEnabled(enabled));
    } catch (error) {
      send(500, {
        ...this.desktop.state(),
        ok: false,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private writeClientDiag(text: string): void {
    try {
      const home = (process.env.DSH_HOME ?? "").trim() || path.join(os.homedir(), ".dsh");
      const dir = path.join(home, "storages");
      fs.mkdirSync(dir, { recursive: true });
      fs.appendFileSync(path.join(dir, "dsh-bailian-meter-client-diag.log"), `${new Date().toISOString()} ${text}\n`, "utf8");
    } catch {
      // 诊断写入失败不能影响主流程。
    }
  }

  reportClientDiag(payload: string): boolean {
    if (typeof payload !== "string") return false;
    this.writeClientDiag(payload.length > 24000 ? `${payload.slice(0, 24000)}…` : payload);
    return true;
  }

  private async handleDiagHttp(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const send = (status: number, payload: unknown): void => {
      const body = JSON.stringify(payload);
      res.writeHead(status, { "content-type": "application/json; charset=utf-8", "content-length": Buffer.byteLength(body), "cache-control": "no-store" });
      res.end(body);
    };
    try {
      if (!isSameOriginRequest(req.headers as Record<string, string | string[] | undefined>)) {
        send(403, { ok: false });
        return;
      }
      if ((req.method ?? "GET") !== "POST") {
        send(405, { ok: false });
        return;
      }
      const body = await readJsonBody(req, 32768);
      this.writeClientDiag(JSON.stringify(body));
      send(200, { ok: true });
    } catch (error) {
      send(500, { ok: false, reason: error instanceof Error ? error.message : String(error) });
    }
  }

  // provider id 由用户自定义，因此只按 profile 中的 baseURL 判断是否属于百炼套餐。
  async providerIds(): Promise<ProviderList> {
    const now = Date.now();
    if (this.idsCache !== null && now - this.idsCache.at < PROVIDER_IDS_CACHE_MS) return this.idsCache.value;
    try {
      return await this.collectProviderIds(now);
    } catch {
      const value: ProviderList = { fetchedAt: now, ids: [...(this.config.providerIds ?? [])] };
      this.idsCache = { at: now, value };
      return value;
    }
  }

  private async collectProviderIds(now: number): Promise<ProviderList> {
    const ids = new Set<string>(
      Array.isArray(this.config.providerIds)
        ? this.config.providerIds.filter((id) => typeof id === "string" && id.trim() !== "")
        : [],
    );
    let loader: unknown;
    try {
      loader = typeof this.ctx.get === "function" ? this.ctx.get("loader") : undefined;
    } catch {
      loader = undefined;
    }
    if (isRecord(loader) && typeof loader.entries === "function") {
      try {
        const entries: unknown = loader.entries.call(loader);
        for (const entry of Array.isArray(entries) ? entries : []) {
          if (!isRecord(entry) || !isRecord(entry.options)) continue;
          for (const id of tokenPlanIdsFromConfig(entry.options.config)) ids.add(id);
        }
      } catch {
        // loader 只是其中一个来源，继续尝试其它来源。
      }
    }
    let editor: unknown;
    try {
      editor = typeof this.ctx.get === "function" ? this.ctx.get("configEditor") : undefined;
    } catch {
      editor = undefined;
    }
    if (isRecord(editor) && typeof editor.configuration === "function") {
      try {
        for (const id of tokenPlanIdsFromEditor(editor.configuration())) ids.add(id);
      } catch {
        // 某个来源不可用时继续尝试下一来源。
      }
    }
    let settings: unknown;
    try {
      settings = typeof this.ctx.get === "function" ? this.ctx.get("settings") : undefined;
    } catch {
      settings = undefined;
    }
    if (isRecord(settings) && typeof settings.describe === "function") {
      try {
        for (const id of tokenPlanIdsFromForms(settings.describe())) ids.add(id);
      } catch {
        // settings 只是 configEditor 的补充来源。
      }
    }
    const value: ProviderList = { fetchedAt: now, ids: [...ids] };
    this.idsCache = { at: now, value };
    return value;
  }

  async read(): Promise<MeterPayload> {
    const cacheMs =
      typeof this.config.cacheMs === "number" && this.config.cacheMs >= 0
        ? this.config.cacheMs
        : DEFAULT_CACHE_MS;
    if (this.cache !== null && Date.now() - this.cache.at < cacheMs) return this.cache.payload;
    if (this.inflight !== null) return this.inflight;
    this.inflight = this.collect()
      .then((payload) => {
        this.cache = { at: Date.now(), payload };
        this.desktop.publish(payload);
        return payload;
      })
      .finally(() => {
        this.inflight = null;
      });
    return this.inflight;
  }

  async refresh(): Promise<MeterPayload> {
    this.cache = null;
    return this.read();
  }

  desktopState(): DesktopState {
    return this.desktop.state();
  }

  setDesktopMode(enabled: boolean): Promise<DesktopState> {
    return this.desktop.setEnabled(enabled);
  }

  private async collect(): Promise<MeterPayload> {
    const timeoutMs = numberOr(this.config.timeoutMs, DEFAULT_TIMEOUT_MS);
    const result = await queryTokenPlanUsage({ timeoutMs });
    return {
      fetchedAt: Date.now(),
      error: result.error,
      detail: result.detail,
      usage: result.usage,
      link: SUBSCRIPTION_PAGE,
    };
  }
}

export default BailianMeterGateway;
