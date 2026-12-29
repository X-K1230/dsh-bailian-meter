/** 我的订阅页，用量条点开可以跳过去核对。 */
export declare const SUBSCRIPTION_PAGE = "https://bailian.console.aliyun.com/cn-beijing/subscription/token-plan/personal";
/** 首次查询可能要等 CLI 自动续期控制台会话，留足两分钟以上。 */
export declare const DEFAULT_TIMEOUT_MS = 180000;
export declare const DEFAULT_CACHE_MS = 60000;
/** 按常见命名兜底识别百炼/Token Plan 供应商，用于配置读取不可用时的降级判断。 */
export declare function looksLikeBailianProviderId(id: unknown): boolean;
/** 这个 baseURL 是不是百炼 Token Plan 的套餐端点。 */
export declare function isTokenPlanBaseUrl(url: unknown): url is string;
/** 从一个 Config 形状的对象里挑出指向百炼套餐端点的 provider id。 */
export declare function tokenPlanIdsFromConfig(value: unknown): string[];
/**
 * 从 configEditor.configuration() 的行里挑出百炼套餐 provider id。
 * 这是首选来源：override/inherited 是 profile patch 里的原始 config，
 * 不经 settings 表单投影，所以一定带着 baseURL。
 */
export declare function tokenPlanIdsFromEditor(rows: unknown): string[];
/**
 * 从 settings.describe() 的表单里挑出指向百炼套餐端点的 provider id。
 * DSH 0.2 的 settings 服务按 profile 里每个插件的 Config 提供表单：`[{ns, value, ...}]`。
 * 这里不写死某一节的 ns，而是按形状扫 `value.providers.<id>.baseURL`，只认 token-plan 端点。
 */
export declare function tokenPlanIdsFromForms(forms: unknown): string[];
