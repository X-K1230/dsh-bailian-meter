import z from "@deepseek-ai/schemastery";
import { TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { queryTokenPlanUsage } from "./cli.js";
import { DEFAULT_CACHE_MS, DEFAULT_TIMEOUT_MS, SUBSCRIPTION_PAGE, tokenPlanIdsFromConfig, tokenPlanIdsFromEditor, tokenPlanIdsFromForms, } from "./config.js";
import { DESKTOP_ROUTE, DesktopManager, isSameOriginRequest, readJsonBody, } from "./desktop.js";
const PROVIDER_IDS_CACHE_MS = 60 * 1000;
export const Config = z.object({
    timeoutMs: z.number().default(DEFAULT_TIMEOUT_MS),
    cacheMs: z.number().default(DEFAULT_CACHE_MS),
    providerIds: z.array(z.string()).default([]),
    electronPath: z.string().default(""),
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
    desktop;
    constructor(ctx, config = {}) {
        super(ctx, "bailianMeter");
        this.config = config;
        const logger = ctx.logger;
        this.desktop = new DesktopManager({
            configuredElectronPath: config.electronPath,
            refresh: () => this.refresh(),
            getCached: () => this.cache?.payload ?? null,
            logger: { warn: (message) => { try {
                    logger?.warn?.(message);
                }
                catch { /* 日志失败不影响服务 */ } } },
        });
        this.ctx.effect(() => () => { this.desktop.dispose(); }, "dsh-bailian-meter: desktop window");
        this.ctx.inject(["webServer"], (child) => {
            const scope = child;
            const server = scope.webServer;
            if (!server)
                return;
            scope.effect(() => server.register({
                kind: "exact",
                path: DESKTOP_ROUTE,
                handler: (req, res) => { void this.handleDesktopHttp(req, res); },
            }), "dsh-bailian-meter: desktop mode route");
        });
        void this.desktop.resume();
    }
    async handleDesktopHttp(req, res) {
        const send = (status, payload, extra = {}) => {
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
            if (!isSameOriginRequest(req.headers)) {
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
            let body;
            try {
                body = await readJsonBody(req);
            }
            catch {
                send(400, { ...this.desktop.state(), ok: false, reason: "请求体不是合法的 JSON" });
                return;
            }
            const enabled = body !== null && typeof body === "object" ? body.enabled : undefined;
            if (typeof enabled !== "boolean") {
                send(400, { ...this.desktop.state(), ok: false, reason: "enabled 必须是布尔值" });
                return;
            }
            send(200, await this.desktop.setEnabled(enabled));
        }
        catch (error) {
            send(500, {
                ...this.desktop.state(),
                ok: false,
                reason: error instanceof Error ? error.message : String(error),
            });
        }
    }
    // provider id 由用户自定义，因此按 profile 中的 baseURL 与命名判断是否属于百炼供应商。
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
        let loader;
        try {
            loader = typeof this.ctx.get === "function" ? this.ctx.get("loader") : undefined;
        }
        catch {
            loader = undefined;
        }
        if (isRecord(loader) && typeof loader.entries === "function") {
            try {
                const entries = loader.entries.call(loader);
                for (const entry of Array.isArray(entries) ? entries : []) {
                    if (!isRecord(entry) || !isRecord(entry.options))
                        continue;
                    for (const id of tokenPlanIdsFromConfig(entry.options.config))
                        ids.add(id);
                }
            }
            catch {
                // loader 只是其中一个来源，继续尝试其它来源。
            }
        }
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
            this.desktop.publish(payload);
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
    desktopState() {
        return this.desktop.state();
    }
    setDesktopMode(enabled) {
        return this.desktop.setEnabled(enabled);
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
