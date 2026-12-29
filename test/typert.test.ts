import test from "node:test";
import assert from "node:assert/strict";
import { TYPERT, type Invocation } from "../src/typert.host.js";

const PACKAGE = "@x-k1230/dsh-bailian-meter";
function byMethod(method: string): Invocation {
  const item = TYPERT.invocations.find((entry) => entry.method === method);
  assert.ok(item, `缺少 ${method} 调用`);
  return item;
}

test("Host 清单只暴露六个 bailianMeter direct 调用", () => {
  assert.equal(TYPERT.package, PACKAGE);
  assert.equal(TYPERT.face, "host");
  assert.deepEqual(TYPERT.invocations.map((item) => item.method), ["read", "refresh", "providerIds", "desktopState", "setDesktopMode", "reportClientDiag"]);
  for (const item of TYPERT.invocations) {
    assert.equal(item.id, `${PACKAGE}#bailianMeter/${item.method}`);
    assert.equal(item.service, "bailianMeter");
    assert.equal(item.namespace, "bailianMeter");
    assert.deepEqual(item.invocation, { kind: "direct" });
  }
});

test("strict codec 提供 create() 工厂，且类型符号与客户端逐字一致", () => {
  assert.equal(byMethod("read").result.mode, "strict");
  assert.equal(byMethod("read").result.typeSymbol, `${PACKAGE}#BailianMeterReadResult`);
  assert.equal(byMethod("refresh").result.typeSymbol, `${PACKAGE}#BailianMeterReadResult`);
  assert.equal(byMethod("providerIds").result.typeSymbol, `${PACKAGE}#BailianMeterProvidersResult`);
  assert.deepEqual(byMethod("setDesktopMode").parameters.map((p) => p.wire), ["enabled"]);
  assert.equal(byMethod("setDesktopMode").parameters[0]?.source, "json");
  assert.throws(() => byMethod("setDesktopMode").parameters[0]!.codec.create().parse("yes"), /enabled/);
  for (const item of TYPERT.invocations) {
    assert.equal(typeof item.result.create, "function");
    assert.equal(typeof item.result.create().parse, "function");
    assert.equal(typeof item.result.encode, "function");
    assert.equal(typeof item.result.decode, "function");
  }
});

test("read 结果校验有效载荷、null 用量与错误结果", () => {
  const parse = byMethod("read").result.create().parse;
  const valid = {
    fetchedAt: Date.now(), error: null, detail: null,
    usage: { usedPercent: 21.02, resetAt: 1799856000000 },
    link: "https://bailian.console.aliyun.com/token-plan",
  };
  assert.deepEqual(parse(valid), valid);
  const failed = { fetchedAt: Date.now(), error: "login-required", detail: "请重试", usage: null, link: valid.link };
  assert.deepEqual(parse(failed), failed);
  assert.throws(() => parse(null), /对象/);
  assert.throws(() => parse({ fetchedAt: "today" }), /fetchedAt/);
  assert.throws(() => parse({ fetchedAt: 1, error: null, link: null, usage: { usedPercent: Infinity } }), /usedPercent/);
  assert.throws(() => parse({ fetchedAt: 1, error: 42, link: null, usage: null }), /error/);
});

test("providerIds 结果只接受字符串数组", () => {
  const parse = byMethod("providerIds").result.create().parse;
  const valid = { fetchedAt: 1, ids: ["my-token-plan"] };
  assert.deepEqual(parse(valid), valid);
  assert.throws(() => parse({ fetchedAt: 1, ids: [42] }), /ids/);
  assert.throws(() => parse({ fetchedAt: 1, ids: "my-token-plan" }), /ids/);
});
