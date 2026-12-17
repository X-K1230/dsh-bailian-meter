// 纯函数与常量：查询参数与 provider 识别。这里不碰网络也不碰 DSH 运行时，方便直接测试。

/** 我的订阅页，用量条点开可以跳过去核对。 */
export const SUBSCRIPTION_PAGE = "https://bailian.console.aliyun.com/cn-beijing/subscription/token-plan/personal";

/** 首次查询可能要等 CLI 自动续期控制台会话，留足两分钟以上。 */
export const DEFAULT_TIMEOUT_MS = 180000;
export const DEFAULT_CACHE_MS = 60000;

// 百炼 Token Plan 的套餐专属端点：https://token-plan.<region>.maas.aliyuncs.com/...
// 只认端点、不认名字：provider 的 id 是用户自己在「添加供应商」时随手写的。
const TOKEN_PLAN_HOST = /^token-plan(\.[a-z0-9-]+)?\.maas\.aliyuncs\.com$/i;

/** 这个 baseURL 是不是百炼 Token Plan 的套餐端点。 */
export function isTokenPlanBaseUrl(url) {
  if (typeof url !== "string" || url.trim() === "") return false;
  try {
    return TOKEN_PLAN_HOST.test(new URL(url.trim()).host);
  } catch {
    return false;
  }
}

/**
 * 从一个 Config 形状的对象里挑出「指向百炼套餐端点」的 provider id。
 *
 * @param {unknown} value - 任意含 `providers.<id>.baseURL` 的对象。
 * @returns {string[]} 命中的 provider id。
 */
export function tokenPlanIdsFromConfig(value) {
  const providers =
    value !== null && typeof value === "object" && value.providers !== null && typeof value.providers === "object"
      ? value.providers
      : null;
  if (providers === null) return [];
  const ids = [];
  for (const [id, profile] of Object.entries(providers)) {
    if (profile !== null && typeof profile === "object" && isTokenPlanBaseUrl(profile.baseURL)) ids.push(id);
  }
  return ids;
}

/**
 * 从 configEditor.configuration() 的行里挑出百炼套餐 provider id。
 *
 * 这是首选来源：`override`/`inherited` 是 profile patch 里的原始 config，
 * 不经 settings 表单投影，所以一定带着 baseURL。
 *
 * @param {unknown} rows - configuration() 的返回值 `[{entry, inherited, override}]`。
 * @returns {string[]} 命中的 provider id（去重、保持出现顺序）。
 */
export function tokenPlanIdsFromEditor(rows) {
  const ids = [];
  const push = (list) => {
    for (const id of list) if (!ids.includes(id)) ids.push(id);
  };
  for (const row of Array.isArray(rows) ? rows : []) {
    if (row === null || typeof row !== "object") continue;
    push(tokenPlanIdsFromConfig(row.override));
    push(tokenPlanIdsFromConfig(row.inherited));
  }
  return ids;
}

/**
 * 从 settings.describe() 的表单里挑出「指向百炼套餐端点」的 provider id。
 *
 * DSH 0.2 的 settings 服务按 profile 里每个插件的 Config 提供表单：
 * `[{ns, value, ...}]`。这里不写死某一节的 ns，而是按形状扫
 * `value.providers.<id>.baseURL`，只认 token-plan 端点。
 *
 * @param {unknown} forms - settings.describe() 的返回值。
 * @returns {string[]} 命中的 provider id（去重、保持出现顺序）。
 */
export function tokenPlanIdsFromForms(forms) {
  const ids = [];
  for (const row of Array.isArray(forms) ? forms : []) {
    const value = row !== null && typeof row === "object" && row.value !== null && typeof row.value === "object" ? row.value : null;
    const providers = value !== null && value.providers !== null && typeof value.providers === "object" ? value.providers : null;
    if (providers === null) continue;
    for (const [id, profile] of Object.entries(providers)) {
      if (profile !== null && typeof profile === "object" && isTokenPlanBaseUrl(profile.baseURL) && !ids.includes(id)) {
        ids.push(id);
      }
    }
  }
  return ids;
}
