"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
// Electron 桌面悬浮窗主进程：一个透明、无边框、始终置顶的小胶囊。
// 通过 Host 在 127.0.0.1 上开的临时 HTTP 桥（随机端口 + 随机令牌）同步额度、发送右键命令。
/* eslint-disable @typescript-eslint/no-require-imports */
const electron = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { app, BrowserWindow, Menu, ipcMain, screen } = electron;
app.disableHardwareAcceleration();
app.setName("dsh-bailian-meter-desktop");
try {
    app.setPath("userData", path.join(app.getPath("appData"), "dsh-bailian-meter-desktop"));
}
catch { /* 使用 Electron 默认目录 */ }
const WINDOW_WIDTH = 146;
const WINDOW_HEIGHT = 44;
const EDGE_MARGIN = 18;
const POLL_MS = 1000;
const MAX_POLL_FAILURES = 10;
let win = null;
let latest = { payload: null, pending: true };
let latestSerialized = "";
let quitting = false;
let pollTimer = null;
let pollInFlight = false;
let pollFailures = 0;
const bridgeUrl = process.env.DSH_METER_BRIDGE_URL ?? "";
const bridgeToken = process.env.DSH_METER_BRIDGE_TOKEN ?? "";
function boundsFile() {
    return path.join(app.getPath("userData"), "window-state.json");
}
function readBounds() {
    try {
        const value = JSON.parse(fs.readFileSync(boundsFile(), "utf8"));
        if (typeof value.x === "number" && Number.isFinite(value.x) && typeof value.y === "number" && Number.isFinite(value.y)) {
            return { x: Math.round(value.x), y: Math.round(value.y) };
        }
    }
    catch { /* 首次运行或文件损坏 */ }
    return null;
}
function writeBounds() {
    if (!win || win.isDestroyed())
        return;
    try {
        const bounds = win.getBounds();
        fs.mkdirSync(path.dirname(boundsFile()), { recursive: true });
        fs.writeFileSync(boundsFile(), JSON.stringify({ x: bounds.x, y: bounds.y }), "utf8");
    }
    catch { /* 记住位置失败不影响显示 */ }
}
function initialBounds() {
    const work = screen.getPrimaryDisplay().workArea;
    const fallbackX = work.x + work.width - WINDOW_WIDTH - EDGE_MARGIN;
    const fallbackY = work.y + work.height - WINDOW_HEIGHT - EDGE_MARGIN;
    const saved = readBounds();
    let x = saved ? saved.x : fallbackX;
    let y = saved ? saved.y : fallbackY;
    const visible = x + WINDOW_WIDTH > work.x && x < work.x + work.width && y + WINDOW_HEIGHT > work.y && y < work.y + work.height;
    if (!visible) {
        x = fallbackX;
        y = fallbackY;
    }
    return { x, y, width: WINDOW_WIDTH, height: WINDOW_HEIGHT };
}
function sendState(force = false) {
    if (!win || win.isDestroyed())
        return;
    const serialized = JSON.stringify(latest);
    if (!force && serialized === latestSerialized)
        return;
    latestSerialized = serialized;
    win.webContents.send("meter-state", latest);
}
function quit() {
    if (quitting)
        return;
    quitting = true;
    if (pollTimer !== null) {
        clearInterval(pollTimer);
        pollTimer = null;
    }
    try {
        app.quit();
    }
    catch {
        process.exit(0);
    }
}
async function bridgeFetch(pathname, init = {}) {
    if (!bridgeUrl || !bridgeToken)
        return null;
    try {
        const response = await fetch(`${bridgeUrl}${pathname}`, {
            method: init.method ?? "GET",
            headers: {
                "x-meter-token": bridgeToken,
                ...(init.body === undefined ? {} : { "content-type": "application/json" }),
            },
            body: init.body,
            signal: AbortSignal.timeout(2500),
        });
        if (!response.ok)
            return null;
        return response;
    }
    catch {
        return null;
    }
}
async function poll() {
    if (pollInFlight || quitting)
        return;
    if (!bridgeUrl || !bridgeToken) {
        quit();
        return;
    }
    pollInFlight = true;
    try {
        const response = await bridgeFetch("/state");
        if (response === null) {
            pollFailures += 1;
            if (pollFailures >= MAX_POLL_FAILURES)
                quit();
            return;
        }
        pollFailures = 0;
        const state = await response.json();
        if (state.enabled === false) {
            quit();
            return;
        }
        latest = { payload: state.payload ?? null, pending: Boolean(state.pending) };
        sendState();
    }
    catch {
        pollFailures += 1;
        if (pollFailures >= MAX_POLL_FAILURES)
            quit();
    }
    finally {
        pollInFlight = false;
    }
}
async function sendCommand(action) {
    await bridgeFetch("/command", { method: "POST", body: JSON.stringify({ action }) });
    if (action === "disable")
        quit();
}
function handleMenu() {
    const menu = Menu.buildFromTemplate([
        { label: "刷新额度", click: () => { void sendCommand("refresh"); } },
        { type: "separator" },
        { label: "关闭桌面模式", click: () => { void sendCommand("disable"); } },
    ]);
    menu.popup({ window: win });
}
app.whenReady().then(() => {
    win = new BrowserWindow({
        ...initialBounds(),
        frame: false,
        transparent: true,
        backgroundColor: "#00000000",
        resizable: false,
        maximizable: false,
        minimizable: false,
        fullscreenable: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        hasShadow: false,
        show: false,
        title: "百炼月额度",
        webPreferences: {
            preload: path.join(__dirname, "preload.js"),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: false,
            backgroundThrottling: false,
        },
    });
    try {
        win.setAlwaysOnTop(true, "floating");
    }
    catch { /* Windows 某些环境不支持层级 */ }
    try {
        win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
    }
    catch { /* 非 macOS 可忽略 */ }
    try {
        win.setMenuBarVisibility(false);
    }
    catch { /* 忽略 */ }
    win.once("ready-to-show", () => {
        win.showInactive();
        sendState(true);
        void poll();
    });
    win.webContents.on("did-finish-load", () => sendState(true));
    win.on("moved", writeBounds);
    win.on("close", writeBounds);
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.loadFile(path.join(__dirname, "index.html"));
    ipcMain.on("meter-context-menu", handleMenu);
    pollTimer = setInterval(() => { void poll(); }, POLL_MS);
    pollTimer.unref?.();
    const parentPid = Number(process.env.DSH_METER_HOST_PID ?? "0");
    if (Number.isFinite(parentPid) && parentPid > 0) {
        const watchdog = setInterval(() => {
            try {
                process.kill(parentPid, 0);
            }
            catch {
                quit();
            }
        }, 4000);
        watchdog.unref?.();
    }
});
app.on("window-all-closed", () => quit());
process.on("uncaughtException", (error) => {
    try {
        process.stderr.write(`[dsh-bailian-meter-desktop] ${error?.stack || String(error)}\n`);
    }
    catch { /* 忽略 */ }
});
