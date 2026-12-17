// Host 半：经由本机 bailian-cli 读取阿里云百炼 Token Plan 的月用量。
// 认证、续期与凭据存储由 CLI 负责；插件只解析归一化后的月已用比例与重置时间。
import type { Context } from "@deepseek-ai/cordis";
import z from "@deepseek-ai/schemastery";
import { TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { queryTokenPlanUsage } from "./cli.js";
import {
  DEFAULT_CACHE_MS,
  DEFAULT_TIMEOUT_MS,
  SUBSCRIPTION_PAGE,
  tokenPlanIdsFromEditor,
  tokenPlanIdsFromForms,
} from "./config.js";
import type { MeterPayload, ProviderList } from "./protocol.js";

const PROVIDER_IDS_CACHE_MS = 60 * 1000;

export const Config = z.object({
  timeoutMs: z.number().default(DEFAULT_TIMEOUT_MS),
  cacheMs: z.number().default(DEFAULT_CACHE_MS),
  providerIds: z.array(z.string()).default([]),
});

export interface MeterConfig {
  timeoutMs?: number;
  cacheMs?: number;
  providerIds?: string[];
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

  constructor(ctx: Context, config: MeterConfig = {}) {
    super(ctx, "bailianMeter");
    this.config = config;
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
