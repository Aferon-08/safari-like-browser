const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("desktop", {
  call: (action, ...args) => ipcRenderer.invoke("lume", action, ...args),
  listen: (fn) =>
    ipcRenderer.on("event", (_, action, ...args) => fn(action, ...args)),
});
