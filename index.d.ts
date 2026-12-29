import type { Context } from "@deepseek-ai/cordis";
import z from "@deepseek-ai/schemastery";
import { TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import type { DesktopState } from "./desktop.js";
import type { MeterPayload, ProviderList } from "./protocol.js";
export declare const Config: z<Schemastery.ObjectS<NoInfer<{
    timeoutMs: z<number, number, "defined">;
    cacheMs: z<number, number, "defined">;
    providerIds: z<string[], string[], "defined">;
    electronPath: z<string, string, "defined">;
}>>, Schemastery.ObjectT<NoInfer<{
    timeoutMs: z<number, number, "defined">;
    cacheMs: z<number, number, "defined">;
    providerIds: z<string[], string[], "defined">;
    electronPath: z<string, string, "defined">;
}>>, "plain">;
export interface MeterConfig {
    timeoutMs?: number;
    cacheMs?: number;
    providerIds?: string[];
    electronPath?: string;
}
export declare class BailianMeterGateway extends TypertRemoteService {
    static Config: z<Schemastery.ObjectS<NoInfer<{
        timeoutMs: z<number, number, "defined">;
        cacheMs: z<number, number, "defined">;
        providerIds: z<string[], string[], "defined">;
        electronPath: z<string, string, "defined">;
    }>>, Schemastery.ObjectT<NoInfer<{
        timeoutMs: z<number, number, "defined">;
        cacheMs: z<number, number, "defined">;
        providerIds: z<string[], string[], "defined">;
        electronPath: z<string, string, "defined">;
    }>>, "plain">;
    private readonly config;
    private cache;
    private inflight;
    private idsCache;
    private readonly desktop;
    constructor(ctx: Context, config?: MeterConfig);
    private handleDesktopHttp;
    private writeClientDiag;
    reportClientDiag(payload: string): boolean;
    private handleDiagHttp;
    providerIds(): Promise<ProviderList>;
    private collectProviderIds;
    read(): Promise<MeterPayload>;
    refresh(): Promise<MeterPayload>;
    desktopState(): DesktopState;
    setDesktopMode(enabled: boolean): Promise<DesktopState>;
    private collect;
}
export default BailianMeterGateway;
