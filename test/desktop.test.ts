import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ChildProcess } from "node:child_process";
import {
  DesktopManager,
  desktopStoragePath,
  isSameOriginRequest,
  readJsonBody,
  resolveElectronPath,
} from "../src/desktop.js";
import { looksLikeBailianProviderId, tokenPlanIdsFromConfig } from "../src/config.js";
import type { MeterPayload } from "../src/protocol.js";

class FakeChild extends EventEmitter {
  stdin: null = null;
  stdout = new EventEmitter();
  stderr = new EventEmitter();
  exitCode: number | null = null;
  killed = false;
  pid = 4242;
  kill(): boolean {
    this.killed = true;
    this.exitCode = 0;
    this.emit("exit", 0, null);
    return true;
  }
}

const payload = (percent: number): MeterPayload => ({
  fetchedAt: Date.now(),
  error: null,
  detail: null,
  usage: { usedPercent: percent, resetAt: Date.now() + 86400000 },
  link: "https://bailian.console.aliyun.com/",
});

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

test("resolveElectronPath 优先显式路径，并支持 DSH_HOME/electron 默认位置", () => {
  const exists = (file: string) => file === "C:\\explicit\\electron.exe" || file.endsWith(path.join("electron", "electron.exe"));
  assert.equal(resolveElectronPath({ homeDir: "C:\\home", platform: "win32", configured: "C:\\explicit\\electron.exe", existsFile: exists }), "C:\\explicit\\electron.exe");
  assert.equal(resolveElectronPath({ homeDir: "C:\\home", platform: "win32", env: {}, existsFile: exists }), path.join("C:\\home", "electron", "electron.exe"));
  assert.equal(resolveElectronPath({ homeDir: "C:\\home", platform: "win32", env: {}, existsFile: () => false }), null);
});

test("looksLikeBailianProviderId 识别常见百炼/Token Plan 命名但不误判 DeepSeek", () => {
  assert.equal(looksLikeBailianProviderId("qwen-token-plan-individual-cn"), true);
  assert.equal(looksLikeBailianProviderId("bailian"), true);
  assert.equal(looksLikeBailianProviderId("my-dashscope"), true);
  assert.equal(looksLikeBailianProviderId("deepseek-account"), false);
  assert.equal(looksLikeBailianProviderId("custom-provider"), false);
  assert.deepEqual(tokenPlanIdsFromConfig({
    providers: {
      "qwen-token-plan-individual-cn": { baseURL: "https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1" },
      "dashscope": { baseURL: "https://dashscope.aliyuncs.com/compatible-mode/v1" },
      "deepseek": { baseURL: "https://api.deepseek.com/v1" },
    },
  }), ["qwen-token-plan-individual-cn", "dashscope"]);
});

test("DesktopManager 无 Electron 时明确不可用且不拉起进程", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "bm-desktop-"));
  try {
    let spawned = 0;
    const manager = new DesktopManager({
      homeDir: home, platform: "win32", env: {}, existsFile: () => false,
      spawnChild: () => { spawned += 1; return new FakeChild() as unknown as ChildProcess; },
      autoRefreshMs: 0,
    });
    const initial = manager.state();
    assert.equal(initial.available, false);
    assert.equal(initial.enabled, false);
    assert.match(initial.reason ?? "", /Electron/);
    const result = await manager.setEnabled(true);
    assert.equal(result.ok, false);
    assert.equal(result.enabled, false);
    assert.equal(spawned, 0);
    manager.dispose();
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("DesktopManager 通过回环桥向 helper 提供额度与命令，重启后恢复，dispose 保留开启偏好", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "bm-desktop-"));
  const electron = "C:\\fake\\electron.exe";
  const helper = "C:\\fake\\desktop-helper\\main.js";
  const existsFile = (file: string) => file === electron || file === helper;
  const children: FakeChild[] = [];
  const spawns: { command: string; args: string[]; options: any }[] = [];
  let refreshCount = 0;
  const options = {
    homeDir: home,
    platform: "win32" as const,
    env: { DSH_HOME: home, ELECTRON_RUN_AS_NODE: "1", PATH: "C:\\Windows" },
    configuredElectronPath: electron,
    helperMain: helper,
    existsFile,
    refresh: async () => { refreshCount += 1; return payload(60.1); },
    getCached: () => null,
    autoRefreshMs: 0,
    spawnChild: (command: string, args: string[], spawnOptions: any) => {
      const child = new FakeChild();
      children.push(child);
      spawns.push({ command, args, options: spawnOptions });
      return child as unknown as ChildProcess;
    },
  };
  const getBridge = (childIndex: number) => {
    const env = spawns[childIndex]!.options.env;
    return { base: String(env.DSH_METER_BRIDGE_URL), token: String(env.DSH_METER_BRIDGE_TOKEN) };
  };
  try {
    const manager = new DesktopManager(options);
    const enabled = await manager.setEnabled(true);
    assert.equal(enabled.ok, true);
    assert.equal(enabled.enabled, true);
    assert.equal(enabled.running, true);
    assert.equal(spawns.length, 1);
    assert.equal(spawns[0]!.command, electron);
    assert.deepEqual(spawns[0]!.args, [helper]);
    assert.equal(spawns[0]!.options.env.ELECTRON_RUN_AS_NODE, undefined);
    assert.equal(spawns[0]!.options.env.DSH_METER_HOST_PID, String(process.pid));
    const bridge = getBridge(0);
    assert.match(bridge.base, /^http:\/\/127\.0\.0\.1:\d+$/);

    // 无令牌或错误令牌应被拒绝
    assert.equal((await fetch(`${bridge.base}/state`)).status, 403);
    // 开启后触发了一次刷新，等待缓存写入
    await wait(40);
    const res = await fetch(`${bridge.base}/state`, { headers: { "x-meter-token": bridge.token } });
    assert.equal(res.status, 200);
    const body = await res.json() as { enabled: boolean; payload: MeterPayload };
    assert.equal(body.enabled, true);
    assert.equal(body.payload.usage?.usedPercent, 60.1);

    // 右键刷新命令触发 refresh
    const before = refreshCount;
    const cmd = await fetch(`${bridge.base}/command`, {
      method: "POST", headers: { "x-meter-token": bridge.token, "content-type": "application/json" }, body: JSON.stringify({ action: "refresh" }),
    });
    assert.equal(cmd.status, 200);
    await wait(30);
    assert.ok(refreshCount > before);

    const disabled = await manager.setEnabled(false);
    assert.equal(disabled.enabled, false);
    assert.equal(disabled.running, false);
    assert.equal(children[0]!.killed, true);
    assert.equal(JSON.parse(fs.readFileSync(desktopStoragePath(home), "utf8")).enabled, false);

    // 再次开启后模拟 Host 退出：dispose 只停 helper 并关桥，不清掉持久化的“开启”偏好。
    await manager.setEnabled(true);
    assert.equal(getBridge(1).base !== bridge.base || getBridge(1).token !== bridge.token, true);
    manager.dispose();
    assert.equal(children[1]!.killed, true);
    assert.equal(JSON.parse(fs.readFileSync(desktopStoragePath(home), "utf8")).enabled, true);

    const manager2 = new DesktopManager(options);
    const resumed = await manager2.resume();
    assert.equal(resumed.enabled, true);
    assert.equal(resumed.running, true);
    assert.equal(children.length, 3);
    manager2.dispose();
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("DesktopManager 子进程异常退出时更新状态并持久化为关闭", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "bm-desktop-"));
  try {
    const children: FakeChild[] = [];
    const manager = new DesktopManager({
      homeDir: home, platform: "win32", env: {},
      configuredElectronPath: "C:\\fake\\electron.exe",
      helperMain: "C:\\fake\\main.js",
      existsFile: () => true,
      autoRefreshMs: 0,
      spawnChild: () => { const c = new FakeChild(); children.push(c); return c as unknown as ChildProcess; },
    });
    await manager.setEnabled(true);
    const child = children[0]!;
    child.exitCode = 1;
    child.emit("exit", 1, null);
    const state = manager.state();
    assert.equal(state.enabled, false);
    assert.equal(state.running, false);
    assert.match(state.reason ?? "", /已退出/);
    assert.equal(JSON.parse(fs.readFileSync(desktopStoragePath(home), "utf8")).enabled, false);
    manager.dispose();
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("isSameOriginRequest 与 readJsonBody 的边界校验", async () => {
  assert.equal(isSameOriginRequest({ host: "127.0.0.1:14259" }), true);
  assert.equal(isSameOriginRequest({ host: "127.0.0.1:14259", origin: "dsh-app://app" }), true);
  assert.equal(isSameOriginRequest({ host: "127.0.0.1:14259", origin: "https://evil.example" }), false);
  assert.equal(isSameOriginRequest({ host: "evil.example" }), false);
  async function* body(text: string) { yield Buffer.from(text); }
  assert.deepEqual(await readJsonBody(body('{"enabled":true}')), { enabled: true });
  assert.deepEqual(await readJsonBody(body("")), {});
  await assert.rejects(() => readJsonBody(body("x".repeat(5000))), /请求体过大/);
});
