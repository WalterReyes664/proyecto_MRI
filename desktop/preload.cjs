const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("mri", {
  call: (action, arg) => ipcRenderer.invoke("mri", action, arg),
  onSessionEnded: (callback) => {
    ipcRenderer.on("session-ended", () => callback());
  },
});
