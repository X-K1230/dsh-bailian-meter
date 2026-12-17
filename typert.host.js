// Typert Host 清单：声明 bailianMeter 的 3 个 direct 调用。
// strict codec 的 typeSymbol 必须与 client.ts 的 REMOTE 描述符逐字一致。
const PACKAGE = "@x-k1230/dsh-bailian-meter";
const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
function fail(field, expected) {
    throw new Error(`${PACKAGE} ${field}: 需要 ${expected}`);
}
function nullableString(field, value) {
    if (value !== null && typeof value !== "string")
        fail(field, "字符串或 null");
}
function nullableNumber(field, value) {
    if (value !== null && (typeof value !== "number" || !Number.isFinite(value)))
        fail(field, "有限数字或 null");
}
function codec(typeSymbol, parse) {
    return { mode: "strict", typeSymbol, create: () => ({ parse }) };
}
const result = (name, parse) => codec(`${PACKAGE}#BailianMeter${name}Result`, parse);
function parseUsage(value) {
    if (value === null)
        return null;
    if (!isRecord(value))
        return fail("usage", "对象或 null");
    nullableNumber("usage.usedPercent", value.usedPercent);
    nullableNumber("usage.resetAt", value.resetAt);
    return value;
}
function parsePayload(value) {
    if (!isRecord(value))
        fail("result", "对象");
    if (typeof value.fetchedAt !== "number" || !Number.isFinite(value.fetchedAt))
        fail("fetchedAt", "有限数字");
    nullableString("error", value.error);
    nullableString("detail", value.detail ?? null);
    nullableString("link", value.link);
    parseUsage(value.usage === undefined ? null : value.usage);
    return value;
}
function parseProviderList(value) {
    if (!isRecord(value))
        fail("providers", "对象");
    if (typeof value.fetchedAt !== "number" || !Number.isFinite(value.fetchedAt))
        fail("providers.fetchedAt", "有限数字");
    if (!Array.isArray(value.ids))
        fail("providers.ids", "字符串数组");
    for (const id of value.ids)
        if (typeof id !== "string")
            fail("providers.ids[]", "字符串");
    return value;
}
const invocation = (method, parameters, resultCodec) => ({
    id: `${PACKAGE}#bailianMeter/${method}`,
    service: "bailianMeter",
    namespace: "bailianMeter",
    method,
    invocation: { kind: "direct" },
    parameters,
    result: resultCodec,
});
export const TYPERT = {
    package: PACKAGE,
    face: "host",
    schemas: [],
    invocations: [
        invocation("read", [], result("Read", parsePayload)),
        invocation("refresh", [], result("Read", parsePayload)),
        invocation("providerIds", [], result("Providers", parseProviderList)),
    ],
    model: { services: [], events: [], objects: [] },
};
