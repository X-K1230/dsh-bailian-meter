import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url));

test("客户端产物保留 DSH 可执行脚本格式，不生成 ESM 模块标记", () => {
  const code = readFileSync(root("dist/client.js"), "utf8");
  assert.match(code, /^const moduleLoader = window\.__ModuleLoader__;/);
  assert.match(code, /moduleLoader\.load\(\{[\s\S]*id: '@x-k1230\/dsh-bailian-meter'[\s\S]*\}\);\s*$/);
  assert.doesNotMatch(code, /^\s*(?:import|export)\b/m);
});

test("包入口全部指向已生成的编译产物", () => {
  const pkg = JSON.parse(readFileSync(root("package.json"), "utf8")) as {
    main: string;
    types: string;
    exports: Record<string, string | Record<string, string>>;
  };
  const targets = Object.values(pkg.exports).flatMap((entry) => (typeof entry === "string" ? [entry] : Object.values(entry)));
  for (const runtimeEntry of [pkg.main, pkg.exports["./client"], pkg.exports["./typert"]]) {
    assert.ok(typeof runtimeEntry === "string" && runtimeEntry.startsWith("./dist/"), `运行入口应位于 dist：${runtimeEntry}`);
  }
  for (const target of [pkg.main, pkg.types, ...targets]) {
    if (target.includes("*")) continue;
    assert.ok(existsSync(root(target)), `缺少发布文件：${target}`);
  }
});
