import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = (path: string) => fileURLToPath(new URL(`../../${path}`, import.meta.url));

test("客户端产物保留 DSH 可执行脚本格式，不生成 ESM 模块标记", () => {
  const code = readFileSync(root("client.js"), "utf8");
  assert.match(code, /__ModuleLoader__\.load\(\{[\s\S]*id: '@x-k1230\/dsh-bailian-meter'[\s\S]*\}\);\s*$/);
  assert.match(code, /slots\.inject\('shell\.overlay'/);
  assert.doesNotMatch(code, /slots\.inject\('conversation\.composer\.dock'/);
  assert.match(code, /data-composer-card/);
  assert.doesNotMatch(code, /display:\s*'none'/);
  assert.doesNotMatch(code, /innerHeight - 44/);
  assert.match(code, /height: 24px/);
  assert.match(code, /BADGE_H = 24/);
  assert.match(code, /desktop-mode/);
  assert.match(code, /data-provider-id/);
  assert.match(code, /aria-haspopup="menu"\] \[data-provider-id\]/);
  assert.match(code, /data-dsh-claude-model/);
  assert.match(code, /dsh-claude-model-seat/);
  assert.doesNotMatch(code, /querySelectorAll<HTMLElement>\('\[data-selection-focus\]'\)/);
  assert.match(code, /isBailianProvider/);
  assert.match(code, /inject: \['slots', 'remote'\]/);
  assert.match(code, /桌面模式/);
  assert.doesNotMatch(code, /^\s*(?:import|export)\b/m);
  assert.doesNotMatch(code, /^const moduleLoader\b/m);
  assert.doesNotMatch(code, /data-bm-diag|供应商未识别|reportClientDiag/);
});

test("桌面模式辅助文件随包发布，Host 可由路径启动 Electron helper", () => {
  const pkg = JSON.parse(readFileSync(root("package.json"), "utf8")) as { files: string[] };
  assert.ok(pkg.files.some((pattern) => pattern.startsWith("desktop-helper/")), "files 应包含 desktop-helper");
  for (const file of ["desktop-helper/main.js", "desktop-helper/preload.js", "desktop-helper/index.html", "desktop-helper/package.json"]) {
    assert.ok(existsSync(root(file)), `缺少桌面模式文件：${file}`);
  }
  const helper = readFileSync(root("desktop-helper/main.js"), "utf8");
  assert.match(helper, /alwaysOnTop: true/);
  assert.match(helper, /transparent: true/);
  assert.match(helper, /preload\.js/);
  assert.match(helper, /index\.html/);
});

test("engines.dsh 声明适配 DSH 0.4.0-rc.1", () => {
  const pkg = JSON.parse(readFileSync(root("package.json"), "utf8")) as { engines: { dsh: string } };
  assert.match(pkg.engines.dsh, /\^0\.4\.0-rc\.1/);
  assert.doesNotMatch(pkg.engines.dsh, /0\.3\.0/);
});

test("包入口保留 DSH 要求的根目录布局，且全部指向已生成的编译产物", () => {
  const pkg = JSON.parse(readFileSync(root("package.json"), "utf8")) as {
    main: string;
    types: string;
    exports: Record<string, string | Record<string, string>>;
  };
  const targets = Object.values(pkg.exports).flatMap((entry) => (typeof entry === "string" ? [entry] : Object.values(entry)));
  assert.deepEqual([pkg.main, pkg.exports["./client"], pkg.exports["./typert"]], ["./index.js", "./client.js", "./typert.host.js"]);
  for (const runtimeEntry of [pkg.main, pkg.exports["./client"], pkg.exports["./typert"]]) {
    assert.ok(typeof runtimeEntry === "string" && existsSync(root(runtimeEntry)), `缺少 DSH 根目录入口：${runtimeEntry}`);
  }
  for (const target of [pkg.main, pkg.types, ...targets]) {
    if (target.includes("*")) continue;
    assert.ok(existsSync(root(target)), `缺少发布文件：${target}`);
  }
});
