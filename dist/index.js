import z from "@deepseek-ai/schemastery";
import { TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { queryTokenPlanUsage } from "./cli.js";
import { DEFAULT_CACHE_MS, DEFAULT_TIMEOUT_MS, SUBSCRIPTION_PAGE, tokenPlanIdsFromEditor, tokenPlanIdsFromForms, } from "./config.js";
const PROVIDER_IDS_CACHE_MS = 60 * 1000;
export const Config = z.object({
    timeoutMs: z.number().default(DEFAULT_TIMEOUT_MS),
    cacheMs: z.number().default(DEFAULT_CACHE_MS),
    providerIds: z.array(z.string()).default([]),
});
function numberOr(value, fallback) {
    return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
}
function isRecord(value) {
    return value !== null && typeof value === "object";
}
export class BailianMeterGateway extends TypertRemoteService {
    static Config = Config;
    config;
    cache = null;
    inflight = null;
    idsCache = null;
    constructor(ctx, config = {}) {
        super(ctx, "bailianMeter");
        this.config = config;
    }
    // provider id 由用户自定义，因此只按 profile 中的 baseURL 判断是否属于百炼套餐。
    async providerIds() {
        const now = Date.now();
        if (this.idsCache !== null && now - this.idsCache.at < PROVIDER_IDS_CACHE_MS)
            return this.idsCache.value;
        try {
            return await this.collectProviderIds(now);
        }
        catch {
            const value = { fetchedAt: now, ids: [...(this.config.providerIds ?? [])] };
            this.idsCache = { at: now, value };
            return value;
        }
    }
    async collectProviderIds(now) {
        const ids = new Set(Array.isArray(this.config.providerIds)
            ? this.config.providerIds.filter((id) => typeof id === "string" && id.trim() !== "")
            : []);
        let editor;
        try {
            editor = typeof this.ctx.get === "function" ? this.ctx.get("configEditor") : undefined;
        }
        catch {
            editor = undefined;
        }
        if (isRecord(editor) && typeof editor.configuration === "function") {
            try {
                for (const id of tokenPlanIdsFromEditor(editor.configuration()))
                    ids.add(id);
            }
            catch {
                // 某个来源不可用时继续尝试下一来源。
            }
        }
        let settings;
        try {
            settings = typeof this.ctx.get === "function" ? this.ctx.get("settings") : undefined;
        }
        catch {
            settings = undefined;
        }
        if (isRecord(settings) && typeof settings.describe === "function") {
            try {
                for (const id of tokenPlanIdsFromForms(settings.describe()))
                    ids.add(id);
            }
            catch {
                // settings 只是 configEditor 的补充来源。
            }
        }
        const value = { fetchedAt: now, ids: [...ids] };
        this.idsCache = { at: now, value };
        return value;
    }
    async read() {
        const cacheMs = typeof this.config.cacheMs === "number" && this.config.cacheMs >= 0
            ? this.config.cacheMs
            : DEFAULT_CACHE_MS;
        if (this.cache !== null && Date.now() - this.cache.at < cacheMs)
            return this.cache.payload;
        if (this.inflight !== null)
            return this.inflight;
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
    async refresh() {
        this.cache = null;
        return this.read();
    }
    async collect() {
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
