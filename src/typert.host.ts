// Typert Host 清单：声明 bailianMeter 的 direct 调用。
// strict codec 的 typeSymbol 必须与 client.ts 的 REMOTE 描述符逐字一致。
// DSH 0.4 的 typert-loader 要求 mode/typeSymbol/create 以及可选的 encode/decode 为函数。
const PACKAGE = "@x-k1230/dsh-bailian-meter";

export type ValueParser = (value: unknown) => unknown;

export interface ResultSchema {
  parse: ValueParser;
}

export interface ResultCodec {
  mode: "strict";
  typeSymbol: string;
  create: () => ResultSchema;
  encode?: (value: unknown) => unknown;
  decode?: (value: unknown) => unknown;
}

export interface ParameterCodec extends ResultCodec {
  jsonSchema: Record<string, unknown>;
}

export interface ParameterDescriptor {
  name: string;
  wire: string;
  source: "json";
  codec: ParameterCodec;
  strictCodec: ParameterCodec;
}

export interface Invocation {
  id: string;
  service: "bailianMeter";
  namespace: "bailianMeter";
  method: string;
  invocation: { kind: "direct" };
  parameters: ParameterDescriptor[];
  result: ResultCodec;
}

export interface HostManifest {
  package: string;
  face: "host";
  schemas: unknown[];
  invocations: Invocation[];
  model: { services: unknown[]; events: unknown[]; objects: unknown[] };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function fail(field: string, expected: string): never {
  throw new Error(`${PACKAGE} ${field}: 需要 ${expected}`);
}

function nullableString(field: string, value: unknown): void {
  if (value !== null && typeof value !== "string") fail(field, "字符串或 null");
}

function nullableNumber(field: string, value: unknown): void {
  if (value !== null && (typeof value !== "number" || !Number.isFinite(value))) fail(field, "有限数字或 null");
}

function codec(typeSymbol: string, parse: ValueParser): ResultCodec {
  return {
    mode: "strict",
    typeSymbol,
    create: () => ({ parse }),
    encode: parse,
    decode: parse,
  };
}

const result = (name: string, parse: ValueParser): ResultCodec =>
  codec(`${PACKAGE}#BailianMeter${name}Result`, parse);

function parseUsage(value: unknown): Record<string, unknown> | null {
  if (value === null) return null;
  if (!isRecord(value)) return fail("usage", "对象或 null");
  if (typeof value.usedPercent !== "number" || !Number.isFinite(value.usedPercent)) {
    fail("usage.usedPercent", "有限数字");
  }
  nullableNumber("usage.resetAt", value.resetAt ?? null);
  return value;
}

function parsePayload(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) fail("result", "对象");
  if (typeof value.fetchedAt !== "number" || !Number.isFinite(value.fetchedAt)) fail("fetchedAt", "有限数字");
  nullableString("error", value.error);
  nullableString("detail", value.detail ?? null);
  if (typeof value.link !== "string" && value.link !== null) fail("link", "字符串");
  parseUsage(value.usage === undefined ? null : value.usage);
  return value;
}

function parseProviderList(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) fail("providers", "对象");
  if (typeof value.fetchedAt !== "number" || !Number.isFinite(value.fetchedAt)) fail("providers.fetchedAt", "有限数字");
  if (!Array.isArray(value.ids)) fail("providers.ids", "字符串数组");
  for (const id of value.ids) if (typeof id !== "string") fail("providers.ids[]", "字符串");
  return value;
}

function parseDesktopState(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) fail("desktop", "对象");
  if (typeof value.ok !== "boolean") fail("desktop.ok", "布尔值");
  if (typeof value.enabled !== "boolean") fail("desktop.enabled", "布尔值");
  if (typeof value.running !== "boolean") fail("desktop.running", "布尔值");
  if (typeof value.available !== "boolean") fail("desktop.available", "布尔值");
  nullableString("desktop.reason", value.reason);
  return value;
}

function booleanParam(name: string): ParameterDescriptor {
  const schema = (): ParameterCodec => ({
    ...codec(`${PACKAGE}#BailianMeter${name}Param`, (value: unknown) => {
      if (typeof value !== "boolean") fail(name, "布尔值");
      return value;
    }),
    jsonSchema: { type: "boolean" },
  });
  return {
    name,
    wire: name,
    source: "json",
    codec: schema(),
    strictCodec: schema(),
  };
}

function stringParam(name: string, maxLength: number): ParameterDescriptor {
  const schema = (): ParameterCodec => ({
    ...codec(`${PACKAGE}#BailianMeter${name[0]!.toUpperCase()}${name.slice(1)}Param`, (value: unknown) => {
      if (typeof value !== "string") fail(name, "字符串");
      if (value.length > maxLength) fail(name, `长度不超过 ${maxLength} 的字符串`);
      return value;
    }),
    jsonSchema: { type: "string", maxLength },
  });
  return { name, wire: name, source: "json", codec: schema(), strictCodec: schema() };
}

const invocation = (method: string, parameters: ParameterDescriptor[], resultCodec: ResultCodec): Invocation => ({
  id: `${PACKAGE}#bailianMeter/${method}`,
  service: "bailianMeter",
  namespace: "bailianMeter",
  method,
  invocation: { kind: "direct" },
  parameters,
  result: resultCodec,
});

export const TYPERT: HostManifest = {
  package: PACKAGE,
  face: "host",
  schemas: [],
  invocations: [
    invocation("read", [], result("Read", parsePayload)),
    invocation("refresh", [], result("Read", parsePayload)),
    invocation("providerIds", [], result("Providers", parseProviderList)),
    invocation("desktopState", [], result("DesktopState", parseDesktopState)),
    invocation("setDesktopMode", [booleanParam("enabled")], result("DesktopModeState", parseDesktopState)),
    invocation("reportClientDiag", [stringParam("payload", 24000)], result("Diag", (value: unknown) => {
      if (typeof value !== "boolean") fail("result", "布尔值");
      return value;
    })),
  ],
  model: { services: [], events: [], objects: [] },
};
