// 最小 preload：只暴露状态订阅与右键菜单，不开放 Node 能力。
const { contextBridge, ipcRenderer } = require("electron") as {
  contextBridge: { exposeInMainWorld(key: string, api: unknown): void };
  ipcRenderer: {
    on(channel: string, listener: (event: unknown, payload: unknown) => void): void;
    removeListener(channel: string, listener: (event: unknown, payload: unknown) => void): void;
    send(channel: string): void;
  };
};

contextBridge.exposeInMainWorld("meterDesktop", {
  onState(callback: (state: unknown) => void): () => void {
    const listener = (_event: unknown, state: unknown): void => callback(state);
    ipcRenderer.on("meter-state", listener);
    return () => ipcRenderer.removeListener("meter-state", listener);
  },
  openMenu(): void {
    ipcRenderer.send("meter-context-menu");
  },
});
