// The small, safe set of desktop abilities the map page can use.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("bevDesktop", {
  platform: process.platform,
  ready: () => ipcRenderer.send("ready"),
  docState: s => ipcRenderer.send("doc-state", s),
  closeNow: () => ipcRenderer.send("close-now"),
  installUpdate: () => ipcRenderer.send("install-update"),
  saveMap: (bytes, name, path) => ipcRenderer.invoke("save-map", { bytes, name, path }),
  openMap: () => ipcRenderer.invoke("open-map"),
  readMap: path => ipcRenderer.invoke("read-map", path),
  saveFile: (bytes, name) => ipcRenderer.invoke("save-file", { bytes, name }),
  onMenu: cb => ipcRenderer.on("menu", (e, cmd, arg) => cb(cmd, arg))
});
