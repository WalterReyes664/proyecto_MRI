"use strict";
const {
  app,
  BrowserWindow,
  ipcMain,
  protocol,
  net,
  dialog,
  safeStorage,
  powerMonitor,
} = require("electron");
const fs = require("node:fs"),
  path = require("node:path"),
  crypto = require("node:crypto");
const { pathToFileURL } = require("node:url");
const { Store } = require("./store.cjs"),
  { modules } = require("./schema.cjs"),
  { fail, passwordPolicy } = require("./security.cjs"),
  files = require("./files.cjs");
const profile =
  (!app.isPackaged && process.env.MRI_TEST_DATA) ||
  path.join(process.env.LOCALAPPDATA || app.getPath("userData"), "RegistroMRI");
app.setPath("userData", profile);
protocol.registerSchemesAsPrivileged([
  {
    scheme: "mri",
    privileges: { standard: true, secure: true, supportFetchAPI: true },
  },
]);
const ownsLock = app.requestSingleInstanceLock();
if (!ownsLock) app.quit();
let win,
  store,
  user,
  lastActivity = 0,
  queue = Promise.resolve(),
  backupError = "";
const dataDir = path.join(profile, "data");
function sealKey(key) {
  if (!safeStorage.isEncryptionAvailable())
    fail(503, "Windows no ofrece protección de claves en este perfil.");
  return safeStorage.encryptString(key.toString("base64"));
}
function openStore() {
  fs.mkdirSync(dataDir, { recursive: true });
  const keyFile = path.join(dataDir, "key.bin");
  let key;
  if (fs.existsSync(keyFile)) {
    key = Buffer.from(
      safeStorage.decryptString(fs.readFileSync(keyFile)),
      "base64",
    );
  } else {
    if (fs.existsSync(path.join(dataDir, "mri.sqlite")))
      fail(
        503,
        "Falta la clave de esta base. Restaure un respaldo en un perfil limpio.",
      );
    key = crypto.randomBytes(32);
    fs.writeFileSync(keyFile, sealKey(key), { flag: "wx" });
  }
  if (key.length !== 32) fail(503, "Clave local inválida.");
  return new Store(dataDir, key);
}
const pending = new Map();
function preview(file, bytes) {
  if (!/\.(png|jpe?g|webp)$/i.test(file)) return "";
  const img = require("electron").nativeImage.createFromBuffer(bytes);
  if (img.isEmpty())
    fail(400, "Imagen ilegible. Seleccione una captura PNG o JPEG válida.");
  return img.resize({ width: Math.min(420, img.getSize().width) }).toDataURL();
}
function endSession(reason = "CIERRE_SESION") {
  pending.clear();
  require("./exchange.cjs").clear();
  if (user) {
    store.audit(user, reason);
    user = null;
  }
  win?.webContents.send("session-ended");
}
function current() {
  if (!user) fail(401, "Inicie sesión para continuar.");
  if (Date.now() - lastActivity > store.setting("idleMinutes", 15) * 60000) {
    endSession("SESION_INACTIVA");
    fail(401, "Sesión cerrada por inactividad.");
  }
  const u = store.user(user.id);
  if (!u?.active || u.version !== user.version) {
    endSession("SESION_REVOCADA");
    fail(401, "La sesión terminó.");
  }
  return user;
}
function settings() {
  return {
    idleMinutes: store.setting("idleMinutes", 15),
    backupEnabled: store.setting("backupEnabled", false),
    backupDirectory: store.setting(
      "backupDirectory",
      path.join(profile, "backups"),
    ),
    retention: store.setting("retention", 10),
    backupHours: store.setting("backupHours", 24),
    lastBackup: store.setting("lastBackup", null),
    backupError,
    dataDirectory: dataDir,
  };
}
function metadata() {
  const result = {};
  for (const [kind, schema] of Object.entries(modules)) {
    result[kind] = {
      ...schema,
      fields: schema.fields.map((f) => ({
        ...f,
        options: store.options(f, kind),
      })),
    };
  }
  return result;
}
async function handle(action, arg = {}) {
  if (
    typeof action !== "string" ||
    !arg ||
    typeof arg !== "object" ||
    JSON.stringify(arg).length > 300000
  )
    fail(400, "Solicitud inválida.");
  if (action === "status")
    return { initialized: store.initialized(), version: app.getVersion() };
  if (action === "setup")
    return store.setup(arg.password, arg.username, arg.name ?? "");
  if (action === "login") {
    user = null;
    const logged = await store.login(arg.username, arg.password);
    user = logged;
    lastActivity = Date.now();
    return logged;
  }
  if (action === "recover") {
    user = null;
    return store.recover(arg.code, arg.password);
  }
  if (action === "restore" && !store.initialized()) return restore(arg);
  if (action === "logout") {
    endSession();
    return true;
  }
  const actor = current();
  if (action === "heartbeat") {
    lastActivity = Date.now();
    return true;
  }
  if (action === "password") {
    await store.changePassword(actor, arg.current, arg.password);
    endSession("SESION_CAMBIO_CONTRASENA");
    return true;
  }
  store.authorize(actor, "sesion");
  if (action === "bootstrap")
    return {
      modules: metadata(),
      users: store.users(),
      incidents: store
        .all("incidentes")
        .map((r) => ({ id: r.id, title: r.code + " · " + r.titulo })),
      contacts: store
        .all("contactos")
        .map((r) => ({ id: r.id, title: r.titulo })),
      settings: actor.role === "ADMIN" ? settings() : null,
    };
  if (action === "list") return store.list(actor, arg.kind, arg.filters);
  if (action === "get") return store.get(actor, arg.kind, arg.id);
  if (action === "discardProofs") {
    pending.clear();
    return true;
  }
  if (action === "removeProof") {
    pending.delete(arg.token);
    return true;
  }
  if (action === "save") {
    const batch = [],
      items = arg.proofs || [];
    if (!Array.isArray(items) || items.length > 20)
      fail(400, "Máximo 20 pruebas por guardado.");
    try {
      const result = store.save(
        actor,
        arg.kind,
        arg.record,
        arg.operationKey,
        (record) => {
          for (const item of items) {
            const selected = pending.get(item.token);
            if (
              !selected ||
              selected.actor !== actor.id ||
              !item.label?.trim() ||
              !item.proofType?.trim()
            )
              fail(400, "Revise el nombre y el tipo de cada prueba.");
            files.addEvidence(
              store,
              actor,
              record.id,
              selected.file,
              item.description,
              { ...item, digest: selected.digest },
              batch,
            );
          }
        },
      );
      pending.clear();
      return result;
    } catch (e) {
      for (const file of batch) if (fs.existsSync(file)) fs.unlinkSync(file);
      throw e;
    }
  }
  if (action === "previewProof") {
    const { meta, bytes } = files.readEvidence(store, actor, arg.id);
    return preview(meta.name, bytes);
  }
  if (action === "archive")
    return store.archive(actor, arg.kind, arg.id, arg.rev);
  if (action === "convert") return store.convert(actor, arg.id);
  if (action === "dashboard") return store.dashboard(actor, arg.filters);
  if (action === "audit") return store.auditList(actor, arg.filters);
  if (action === "saveUser") return store.saveUser(actor, arg);
  if (action === "evidenceList") return store.evidenceList(actor, arg.id);
  if (action === "addEvidence" || action === "pickProof") {
    store.authorize(actor, "evidencias", true);
    const choice = await dialog.showOpenDialog(win, {
      title: "Incorporar evidencia (máximo 25 MB)",
      properties:
        action === "pickProof" ? ["openFile", "multiSelections"] : ["openFile"],
      filters: [
        {
          name: "Documentos y evidencias",
          extensions: [
            "pdf",
            "txt",
            "log",
            "csv",
            "json",
            "png",
            "jpg",
            "jpeg",
            "webp",
            "docx",
            "xlsx",
            "pptx",
            "pcap",
            "pcapng",
            "zip",
          ],
        },
      ],
    });
    if (choice.canceled) return { canceled: true };
    if (current().id !== actor.id) fail(401, "Sesión cerrada.");
    if (action === "pickProof") {
      if (pending.size + choice.filePaths.length > 20)
        fail(400, "Puede adjuntar hasta 20 archivos por guardado.");
      const selections = choice.filePaths.map((file) => {
        const stat = fs.lstatSync(file);
        if (!stat.isFile() || stat.size > 25 * 1024 * 1024)
          fail(400, "Seleccione archivos de hasta 25 MB.");
        const bytes = fs.readFileSync(file),
          token = crypto.randomUUID(),
          name = path.basename(file);
        return {
          file,
          token,
          digest: files.sha(bytes),
          name,
          preview: preview(file, bytes),
        };
      });
      for (const x of selections)
        pending.set(x.token, {
          file: x.file,
          digest: x.digest,
          actor: actor.id,
        });
      return selections.map(({ token, name, preview }) => ({
        token,
        name,
        preview,
      }));
    }
    if (!arg.label?.trim() || !arg.proofType?.trim())
      fail(400, "Indique nombre y tipo de prueba.");
    const selected = choice.filePaths[0];
    if (fs.statSync(selected).size > 25 * 1024 * 1024)
      fail(400, "Máximo 25 MB.");
    preview(selected, fs.readFileSync(selected));
    return files.addEvidence(
      store,
      actor,
      arg.id,
      choice.filePaths[0],
      arg.description,
      { label: arg.label, proofType: arg.proofType },
    );
  }
  if (action === "verifyEvidence" || action === "exportEvidence") {
    const item = files.readEvidence(store, actor, arg.id);
    if (action === "exportEvidence") {
      const choice = await dialog.showSaveDialog(win, {
        title: "Exportar copia de evidencia",
        defaultPath: item.meta.name,
      });
      if (choice.canceled) return { canceled: true };
      fs.writeFileSync(choice.filePath, item.bytes);
    }
    store.audit(
      actor,
      action === "verifyEvidence"
        ? "EVIDENCIA_VERIFICADA"
        : "EVIDENCIA_EXPORTADA",
      "evidencias",
      arg.id,
      { sha256: item.meta.sha256 },
    );
    return { verified: true };
  }
  if (action === "shareCase")
    return require("./exchange.cjs").share(store, actor, arg, win, current);
  if (["openCase", "closeCase", "saveProof", "casePdf"].includes(action))
    return require("./exchange.cjs").view(
      store,
      actor,
      action,
      arg,
      win,
      current,
    );
  if (action === "export") {
    const { exportReport } = require("./reports.cjs");
    return exportReport(store, actor, arg, win);
  }
  if (action === "settings") {
    store.authorize(actor, "configuracion");
    return settings();
  }
  if (action === "saveSettings") {
    store.authorize(actor, "configuracion", true);
    const idle = Number(arg.idleMinutes),
      hours = Number(arg.backupHours),
      retention = Number(arg.retention);
    if (
      !Number.isInteger(idle) ||
      idle < 1 ||
      idle > 120 ||
      !Number.isInteger(hours) ||
      hours < 1 ||
      hours > 168 ||
      !Number.isInteger(retention) ||
      retention < 1 ||
      retention > 100
    )
      fail(
        400,
        "Inactividad: 1–120 minutos; respaldo: 1–168 horas; retención: 1–100.",
      );
    if (arg.backupPassword) {
      passwordPolicy(arg.backupPassword);
      store.setSetting(
        "backupPassword",
        safeStorage.encryptString(arg.backupPassword).toString("base64"),
      );
    }
    if (arg.backupEnabled && !store.setting("backupPassword", null))
      fail(400, "Defina una contraseña para los respaldos automáticos.");
    store.tx(() => {
      for (const [k, v] of Object.entries({
        idleMinutes: idle,
        backupHours: hours,
        retention,
        backupEnabled: !!arg.backupEnabled,
      }))
        store.setSetting(k, v);
      store.audit(actor, "CONFIGURACION_ACTUALIZADA");
    });
    return settings();
  }
  if (action === "chooseBackupDirectory") {
    store.authorize(actor, "respaldos", true);
    const choice = await dialog.showOpenDialog(win, {
      title: "Carpeta de respaldos automáticos",
      properties: ["openDirectory", "createDirectory"],
    });
    if (!choice.canceled) {
      const selected = path.resolve(choice.filePaths[0]);
      if (
        selected === path.resolve(dataDir) ||
        selected.startsWith(path.resolve(dataDir) + path.sep)
      )
        fail(400, "Seleccione una carpeta fuera de los datos activos.");
      store.setSetting("backupDirectory", selected);
      store.audit(actor, "CARPETA_RESPALDOS_ACTUALIZADA");
    }
    return settings();
  }
  if (action === "backup") {
    store.authorize(actor, "respaldos", true);
    passwordPolicy(arg.password);
    const choice = await dialog.showSaveDialog(win, {
      title: "Guardar respaldo cifrado",
      defaultPath: "MRI-" + new Date().toISOString().slice(0, 10) + ".mribak",
      filters: [{ name: "Respaldo MRI", extensions: ["mribak"] }],
    });
    if (choice.canceled) return { canceled: true };
    return files.createBackup(store, arg.password, choice.filePath, actor);
  }
  if (action === "restore") {
    store.authorize(actor, "respaldos", true);
    return restore(arg, actor);
  }
  fail(400, "Operación desconocida.");
}
async function restore(arg, actor) {
  const choice = await dialog.showOpenDialog(win, {
    title: "Seleccionar respaldo MRI",
    properties: ["openFile"],
    filters: [{ name: "Respaldo MRI", extensions: ["mribak"] }],
  });
  if (choice.canceled) return { canceled: true };
  const confirm = await dialog.showMessageBox(win, {
    type: "warning",
    title: "Restaurar respaldo",
    message:
      "Se reemplazarán los registros y usuarios locales por el respaldo seleccionado.",
    detail:
      "Se creará una copia preventiva cifrada con la contraseña introducida. Después deberá iniciar sesión con una cuenta del respaldo.",
    buttons: ["Cancelar", "Restaurar"],
    defaultId: 0,
    cancelId: 0,
  });
  if (confirm.response !== 1) return { canceled: true };
  try {
    const result = await files.restoreBackup(
      store,
      choice.filePaths[0],
      arg.password,
      sealKey,
      path.join(profile, "backups"),
      actor,
    );
    store = result.store;
    user = null;
    win.webContents.send("session-ended");
    return { restored: true, preventive: result.preventive };
  } catch (e) {
    if (e.reopen) store = openStore();
    throw e;
  }
}
async function automaticBackup() {
  if (!store || !store.initialized() || !store.setting("backupEnabled", false))
    return;
  const last = Date.parse(store.setting("lastAutoBackup", "")) || 0;
  if (Date.now() - last < store.setting("backupHours", 24) * 3600000) return;
  try {
    const directory = store.setting(
        "backupDirectory",
        path.join(profile, "backups"),
      ),
      password = safeStorage.decryptString(
        Buffer.from(store.setting("backupPassword", ""), "base64"),
      );
    const target = path.join(
      directory,
      "MRI-auto-" + new Date().toISOString().replace(/[:.]/g, "-") + ".mribak",
    );
    await files.createBackup(store, password, target, null);
    store.setSetting("lastAutoBackup", new Date().toISOString());
    backupError = "";
    const names = fs
      .readdirSync(directory)
      .filter((n) => /^MRI-auto-\d{4}-\d{2}-\d{2}T[\d-]+Z\.mribak$/.test(n))
      .sort()
      .reverse();
    for (const name of names.slice(store.setting("retention", 10))) {
      const resolved = path.resolve(directory, name);
      if (
        path.dirname(resolved) === path.resolve(directory) &&
        fs.lstatSync(resolved).isFile()
      )
        fs.unlinkSync(resolved);
    }
  } catch {
    backupError =
      "No se pudo crear el respaldo automático. Revise carpeta y contraseña en Configuración.";
    store.audit(null, "RESPALDO_AUTOMATICO_FALLIDO");
  }
}
if (ownsLock)
  app
    .whenReady()
    .then(() => {
      store = openStore();
      const ui = path.resolve(
        __dirname,
        "../frontend/dist/registro-mri/browser",
      );
      protocol.handle("mri", (request) => {
        try {
          const url = new URL(request.url);
          if (url.host !== "app") return new Response("", { status: 403 });
          const file = path.resolve(
            ui,
            "." +
              decodeURIComponent(
                url.pathname === "/" ? "/index.html" : url.pathname,
              ),
          );
          if (!file.startsWith(ui + path.sep))
            return new Response("", { status: 403 });
          return net.fetch(pathToFileURL(file).href);
        } catch {
          return new Response("", { status: 400 });
        }
      });
      win = new BrowserWindow({
        width: 1366,
        height: 850,
        minWidth: 1000,
        minHeight: 650,
        title: "FEMSA Salud - MRI",
        autoHideMenuBar: true,
        backgroundColor: "#edf2f7",
        webPreferences: {
          preload: path.join(__dirname, "preload.cjs"),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      });
      win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
      win.webContents.on("will-navigate", (event, url) => {
        if (!url.startsWith("mri://app/")) event.preventDefault();
      });
      win.webContents.session.setPermissionRequestHandler((_w, _p, cb) =>
        cb(false),
      );
      win.webContents.session.webRequest.onBeforeRequest((details, cb) =>
        cb({
          cancel: !["mri:", "file:", "data:", "blob:", "devtools:"].includes(
            new URL(details.url).protocol,
          ),
        }),
      );
      win.webContents.session.webRequest.onHeadersReceived((details, cb) =>
        cb({
          responseHeaders: {
            ...details.responseHeaders,
            "Content-Security-Policy": [
              "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-src 'none'",
            ],
          },
        }),
      );
      ipcMain.handle("mri", (event, action, arg) => {
        if (
          event.sender !== win.webContents ||
          event.senderFrame !== win.webContents.mainFrame ||
          !event.senderFrame.url.startsWith("mri://app/")
        )
          return { error: { status: 403, message: "Origen no autorizado." } };
        const task = queue
          .then(() => handle(action, arg))
          .then(
            (data) => ({ data }),
            (e) => ({
              error: {
                status: e.status || 500,
                message: e.status
                  ? e.message
                  : "No se pudo completar la operación. Compruebe espacio disponible y permisos de archivos.",
              },
            }),
          );
        queue = task.then(() => undefined);
        return task;
      });
      powerMonitor.on("lock-screen", () => endSession("BLOQUEO_WINDOWS"));
      setInterval(() => {
        if (
          user &&
          Date.now() - lastActivity > store.setting("idleMinutes", 15) * 60000
        )
          endSession("SESION_INACTIVA");
      }, 10000).unref();
      setInterval(() => {
        queue = queue.then(automaticBackup).catch(() => {});
      }, 60000).unref();
      win.loadURL("mri://app/");
    })
    .catch((err) => {
      if (!app.isPackaged && process.env.MRI_TEST_DATA) {
        console.error(err.message);
        app.quit();
        return;
      }
      dialog.showErrorBox(
        "Registro MRI",
        "No se pudieron abrir los datos locales protegidos. No borre la carpeta de datos. Consulte SEGURIDAD y RESPALDO-Y-RESTAURACION.",
      );
      app.quit();
    });
app.on("second-instance", () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});
app.on("window-all-closed", () => app.quit());
app.on("before-quit", () => {
  if (store) {
    try {
      if (user) store.audit(user, "CIERRE_APLICACION");
      store.close();
    } catch {}
  }
});
