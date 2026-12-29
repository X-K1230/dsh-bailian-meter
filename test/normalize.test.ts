import test from "node:test";
import assert from "node:assert/strict";
import { clampPercent, isLoginRequired, parseCliError, parseUsageOutput, toNumber } from "../src/normalize.js";
import { classifyCliFailure } from "../src/cli.js";
import { tokenPlanIdsFromEditor } from "../src/config.js";

test("toNumber 与 clampPercent 只接受有限数字或数字字符串", () => {
  assert.equal(toNumber("0.21"), 0.21);
  assert.equal(toNumber(""), null);
  assert.equal(toNumber("NaN"), null);
  assert.equal(toNumber(Infinity), null);
  assert.equal(clampPercent(128), 100);
  assert.equal(clampPercent(-3), 0);
  assert.equal(clampPercent(null), null);
});

test("parseUsageOutput 把接口的 0..1 原始比例转成界面的 0..100 百分数", () => {
  const result = parseUsageOutput('\uFEFF{"hasQuotaData":true,"per1MonthPercentage":0.2102370284,"per1MonthResetTime":1799856000000}\n');
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.usage.usedPercent, 21.02370284);
  assert.equal(result.usage.resetAt, 1799856000000);
});

test("parseUsageOutput 不接受没有用量数据的输出", () => {
  assert.deepEqual(parseUsageOutput(""), { ok: false, error: "bad-output" });
  assert.deepEqual(parseUsageOutput("[]"), { ok: false, error: "bad-output" });
  assert.deepEqual(parseUsageOutput('{"hasQuotaData":false}'), { ok: false, error: "no-data" });
  assert.deepEqual(parseUsageOutput('{"hasQuotaData":true}'), { ok: false, error: "no-data" });
});

test("parseCliError 可以跳过 warning 找到真实的错误信封", () => {
  const stderr = 'warning: session renewed\n{"error":{"code":3,"message":"Console session is not logged in or has expired.","hint":"请重试","api_code":"BailianGateway.Login.NotLogined"}}';
  assert.deepEqual(parseCliError(stderr), {
    code: 3,
    apiCode: "BailianGateway.Login.NotLogined",
    message: "Console session is not logged in or has expired.",
    hint: "请重试",
  });
  assert.equal(parseCliError("not json").code, null);
});

test("isLoginRequired 识别退出码 3 和常见登录错误", () => {
  assert.equal(isLoginRequired(3, {}), true);
  assert.equal(isLoginRequired(1, { code: 3 }), true);
  assert.equal(isLoginRequired(1, { apiCode: "BailianGateway.Login.NotLogined", message: "" }), true);
  assert.equal(isLoginRequired(1, { message: "request timeout" }), false);
});

test("classifyCliFailure 识别 Windows cmd.exe 找不到 bl 的退出码与文案", () => {
  assert.deepEqual(
    classifyCliFailure({ exitCode: 9009, timedOut: false, spawnError: null, stderr: "'bl' 不是内部或外部命令，也不是可运行的程序" }),
    { usage: null, error: "cli-not-found", detail: "'bl' 不是内部或外部命令，也不是可运行的程序" },
  );
  assert.equal(
    classifyCliFailure({ exitCode: 1, timedOut: false, spawnError: null, stderr: "'bl' is not recognized as an internal or external command" })?.error,
    "cli-not-found",
  );
  assert.equal(
    classifyCliFailure({ exitCode: null, timedOut: false, spawnError: "ENOENT", stderr: "" })?.error,
    "cli-not-found",
  );
  assert.equal(
    classifyCliFailure({ exitCode: null, timedOut: true, spawnError: null, stderr: "" })?.error,
    "cli-timeout",
  );
  assert.equal(
    classifyCliFailure({ exitCode: 1, timedOut: false, spawnError: null, stderr: '{"error":{"code":1,"message":"OAuth session file access failed."}}' }),
    null,
  );
  assert.equal(
    classifyCliFailure({ exitCode: 3, timedOut: false, spawnError: null, stderr: '{"error":{"code":3}}' }),
    null,
  );
});

test("tokenPlanIdsFromEditor 支持 Loader entry.options.config 结构", () => {
  const rows = [
    { entry: { options: { config: { providers: { "my-plan": { baseURL: "https://token-plan.cn-beijing.maas.aliyuncs.com/v1" } } } } }, inherited: {}, override: {} },
  ];
  assert.deepEqual(tokenPlanIdsFromEditor(rows), ["my-plan"]);
});
