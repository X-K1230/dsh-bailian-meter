import { type ChildProcess, type SpawnOptions } from "node:child_process";
import type { MeterPayload } from "./protocol.js";
export declare const DESKTOP_ROUTE = "/dsh-bailian-meter-4b7d/desktop-mode";
export declare const DESKTOP_DIAG_ROUTE = "/dsh-bailian-meter-4b7d/diag";
export declare const DESKTOP_ROUTE_PREFIX = "/dsh-bailian-meter-4b7d";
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
export declare function defaultDshHome(env?: NodeJS.ProcessEnv): string;
export declare function desktopStoragePath(homeDir: string): string;
export declare function resolveElectronPath(options?: {
    homeDir?: string;
    env?: NodeJS.ProcessEnv;
    platform?: NodeJS.Platform;
    configured?: string;
    existsFile?: (file: string) => boolean;
}): string | null;
export declare function defaultHelperMain(moduleUrl?: string): string;
export declare class DesktopManager {
    private readonly homeDir;
    private readonly statePath;
    private readonly helperMain;
    private readonly env;
    private readonly platform;
    private readonly configuredElectronPath;
    private readonly spawnChild;
    private readonly existsFile;
    private readonly refresh;
    private readonly getCached;
    private readonly logger;
    private readonly autoRefreshMs;
    private child;
    private enabled;
    private paused;
    private reason;
    private latest;
    private stderrTail;
    private refreshing;
    private timer;
    private bridge;
    private bridgeToken;
    private bridgeBase;
    private starting;
    constructor(options?: DesktopManagerOptions);
    private warn;
    private readPersisted;
    private writePersisted;
    private electronPath;
    private available;
    state(): DesktopState;
    resume(): Promise<DesktopState>;
    setEnabled(enabled: boolean): Promise<DesktopState>;
    private start;
    private doStart;
    private ensureBridge;
    private closeBridge;
    private handleBridgeRequest;
    private stopChild;
    dispose(): void;
    publish(payload: MeterPayload): void;
    triggerRefresh(): Promise<void>;
}
export declare function isSameOriginRequest(headers: Record<string, string | string[] | undefined> | undefined): boolean;
export declare function readJsonBody(req: AsyncIterable<Buffer | string>, limit?: number): Promise<unknown>;
