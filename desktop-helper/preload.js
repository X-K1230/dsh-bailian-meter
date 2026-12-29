"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
// 最小 preload：只暴露状态订阅与右键菜单，不开放 Node 能力。
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("meterDesktop", {
    onState(callback) {
        const listener = (_event, state) => callback(state);
        ipcRenderer.on("meter-state", listener);
        return () => ipcRenderer.removeListener("meter-state", listener);
    },
    openMenu() {
        ipcRenderer.send("meter-context-menu");
    },
});
