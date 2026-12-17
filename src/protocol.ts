// Host、CLI 与客户端共享的消息形状。这里只有类型，不会进入客户端运行时产物。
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

export type UsageQueryResult =
  | { usage: Usage; error: null; detail: null }
  | { usage: null; error: string; detail: string | null };
