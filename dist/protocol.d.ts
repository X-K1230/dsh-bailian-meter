export interface Usage {
    usedPercent: number;
    resetAt: number | null;
}
export interface MeterPayload {
    fetchedAt: number;
    error: string | null;
    detail: string | null;
    usage: Usage | null;
    link: string;
}
export interface ProviderList {
    fetchedAt: number;
    ids: string[];
}
export type UsageQueryResult = {
    usage: Usage;
    error: null;
    detail: null;
} | {
    usage: null;
    error: string;
    detail: string | null;
};
