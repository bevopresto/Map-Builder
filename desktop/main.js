// Bev's Map Builder — desktop shell for Windows and Mac.
// The map app itself is app/index.html, the same page as the browser version. This file gives it a
// proper window, a native File menu, real Save / Save As to any folder (OneDrive included), Open Recent,
// and double-click to open a .bevmap file.
const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require("electron");
const path = require("path");
const fs = require("fs");
let autoUpdater = null; try { ({ autoUpdater } = require("electron-updater")); } catch (e) {}
let updateReady = null, macUpdate = null;
// On a Mac without a paid Apple certificate, an app can't replace itself, so there the app offers the new version as a download instead
const macDmg = v => "https://github.com/bevopresto/Map-Builder/releases/download/v" + v + "/MapBuilder-" + v + "-mac.dmg";
function offerMacUpdate(v, ask) {
  if (!ask) return;
  dialog.showMessageBox(win, { type: "info", buttons: ["Download it", "Later"], defaultId: 0, cancelId: 1, message: "Version " + v + " of Bev's Map Builder is out",
    detail: "You're on " + app.getVersion() + ". Download the new version, open it, and drag the app into Applications to replace this one. Your maps aren't touched." })
    .then(r => { if (r.response === 0) shell.openExternal(macDmg(v)); });
}

const isMac = process.platform === "darwin";
const SETTINGS = () => path.join(app.getPath("userData"), "settings.json");
let settings = { recent: [], lastFolder: null, bounds: null, maximized: true };
let splash = null, win = null, docState = { name: "Untitled map", dirty: false, path: null }, closingOK = false, pendingOpen = null, rendererReady = false;

function loadSettings() { try { settings = { ...settings, ...JSON.parse(fs.readFileSync(SETTINGS(), "utf8")) }; } catch (e) {} }
function saveSettings() { try { fs.writeFileSync(SETTINGS(), JSON.stringify(settings, null, 2)); } catch (e) {} }

// where Save and Open dialogs start: the last folder used, else OneDrive, else Documents
function startFolder() {
  if (settings.lastFolder && fs.existsSync(settings.lastFolder)) return settings.lastFolder;
  const od = process.env.OneDrive || process.env.OneDriveConsumer || process.env.OneDriveCommercial;
  if (od && fs.existsSync(od)) return od;
  if (isMac) { const cs = path.join(app.getPath("home"), "Library", "CloudStorage"); try { const d = fs.readdirSync(cs).find(n => n.startsWith("OneDrive")); if (d) return path.join(cs, d); } catch (e) {} }
  return app.getPath("documents");
}
function addRecent(p) {
  settings.recent = [p, ...settings.recent.filter(r => r.toLowerCase() !== p.toLowerCase())].slice(0, 10);
  settings.lastFolder = path.dirname(p); saveSettings(); buildMenu();
  if (!isMac) app.addRecentDocument(p);
}

// write next to the real file first, then swap it in, so OneDrive never syncs a half-written map
async function writeSafely(target, bytes) {
  const tmp = target + ".saving";
  await fs.promises.writeFile(tmp, bytes);
  for (let i = 0; ; i++) {
    try { await fs.promises.rename(tmp, target); return; }
    catch (e) { if (i >= 8) { try { await fs.promises.unlink(tmp); } catch (_) {} throw e; } await new Promise(r => setTimeout(r, 250)); } // OneDrive can hold a file for a moment
  }
}

function send(cmd, arg) { if (win) win.webContents.send("menu", cmd, arg); }
function openPath(p) { if (!p) return; if (rendererReady) { send("open-path", p); win.show(); win.focus(); } else pendingOpen = p; }
const fileArg = argv => argv.slice(1).find(a => /\.bevmap$/i.test(a) && fs.existsSync(a));

function buildMenu() {
  const recent = settings.recent.filter(p => fs.existsSync(p));
  // the page handles its own shortcuts, so the menu shows them without taking them over (registerAccelerator: false)
  const item = (label, cmd, accel) => ({ label, accelerator: accel, registerAccelerator: false, click: () => send(cmd) });
  const template = [
    ...(isMac ? [{ role: "appMenu" }] : []),
    { label: "File", submenu: [
      { label: "New Map", accelerator: "CmdOrCtrl+N", click: () => send("new") },
      { label: "Open…", accelerator: "CmdOrCtrl+O", click: () => send("open") },
      { label: "Open Recent", submenu: recent.length ? [
          ...recent.map(p => ({ label: path.basename(p, ".bevmap") + "   —   " + path.dirname(p), click: () => send("open-path", p) })),
          { type: "separator" }, { label: "Clear list", click: () => { settings.recent = []; saveSettings(); buildMenu(); } }
        ] : [{ label: "No recent maps", enabled: false }] },
      { type: "separator" },
      item("Save", "save", "CmdOrCtrl+S"),
      { label: "Save As…", accelerator: "CmdOrCtrl+Shift+S", click: () => send("save-as") },
      { label: "Show in Folder", enabled: !!docState.path, click: () => docState.path && shell.showItemInFolder(docState.path) },
      { type: "separator" },
      { label: "Export Image (4K)…", click: () => send("export4") },
      { label: "Export Image (8K)…", click: () => send("export8") },
      ...(isMac ? [] : [{ type: "separator" }, { label: "Exit", click: () => win && win.close() }])
    ] },
    { label: "Edit", submenu: [
      item("Undo", "undo", "CmdOrCtrl+Z"), item("Redo", "redo", isMac ? "Shift+Cmd+Z" : "Ctrl+Y"),
      { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }
    ] },
    { label: "View", submenu: [{ role: "togglefullscreen" }, { type: "separator" }, { role: "reload", label: "Reload the app" }] },
    { label: "Help", submenu: [
      ...(updateReady ? [{ label: "Restart to update to version " + updateReady, click: () => send("update-install") }, { type: "separator" }] : []),
      ...(macUpdate ? [{ label: "Download version " + macUpdate + "…", click: () => shell.openExternal(macDmg(macUpdate)) }, { type: "separator" }] : []),
      { label: "Check for updates…", enabled: !!autoUpdater && app.isPackaged && !updateReady, click: () => { manualCheck = true; autoUpdater.checkForUpdates().catch(() => {}); } },
      { label: "Show update log", click: () => { if (fs.existsSync(LOG())) shell.showItemInFolder(LOG()); else dialog.showMessageBox(win, { type: "info", message: "No update log yet" }); } },
      { type: "separator" },
      { label: "About Bev's Map Builder", click: () => dialog.showMessageBox(win, { type: "info", title: "Bev's Map Builder", message: "Bev's Map Builder", detail: "Version " + app.getVersion() + "\nElectron " + process.versions.electron + " · Chrome " + process.versions.chrome }) },
      { label: "Developer tools", accelerator: "CmdOrCtrl+Shift+I", click: () => win && win.webContents.toggleDevTools() }
    ] }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function setTitle() {
  if (!win) return;
  win.setTitle((docState.dirty ? "• " : "") + docState.name + " — Bev's Map Builder");
  if (isMac) { win.setDocumentEdited(docState.dirty); if (docState.path) win.setRepresentedFilename(docState.path); }
}

// a small start-up card, so the first launch after an install or update (when Windows prepares the
// map's graphics, about 15 seconds) never looks like a frozen blank window
function showSplash() {
  splash = new BrowserWindow({ width: 360, height: 240, frame: false, resizable: false, movable: true, show: false, skipTaskbar: false,
    backgroundColor: "#181b1f", title: "Bev's Map Builder", webPreferences: { sandbox: true } });
  const icon = "data:image/png;base64," + fs.readFileSync(path.join(__dirname, "assets", "icon.png")).toString("base64");
  const html = `<!doctype html><html><body style="margin:0;height:100vh;display:grid;place-items:center;background:#181b1f;color:#e6e3dc;
    font:13px system-ui,Segoe UI,sans-serif;-webkit-user-select:none;-webkit-app-region:drag;border:1px solid #2e333a;box-sizing:border-box;border-radius:10px">
    <div style="text-align:center"><img src="${icon}" width="84" height="84"><div style="font-size:16px;font-weight:600;margin:12px 0 4px">Bev's Map Builder</div>
    <div style="color:#959a9f">Getting the map ready…</div>
    <div style="margin:14px auto 0;width:140px;height:3px;border-radius:2px;background:#2e333a;overflow:hidden"><div style="width:40%;height:100%;background:#d9a35b;border-radius:2px;animation:s 1.2s ease-in-out infinite"></div></div></div>
    <style>@keyframes s{0%{transform:translateX(-100%)}100%{transform:translateX(250%)}}</style></body></html>`;
  splash.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
  splash.once("ready-to-show", () => splash && splash.show());
}
function revealMain() {
  if (!win || win.isVisible()) return;
  if (settings.maximized) win.maximize(); else win.show();
  if (splash) { splash.destroy(); splash = null; }
}

function createWindow() {
  const b = settings.bounds || {};
  win = new BrowserWindow({
    width: b.width || 1600, height: b.height || 1000, x: b.x, y: b.y, minWidth: 1100, minHeight: 700,
    backgroundColor: "#121417", show: false, title: "Bev's Map Builder",
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false }
  });
  setTimeout(revealMain, 90000); // never stay hidden if something goes wrong while starting
  win.loadFile(path.join(__dirname, "app", "index.html"));
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", e => e.preventDefault()); // dropping a file on the window must not replace the app
  const remember = () => { if (!win.isMaximized() && !win.isMinimized()) settings.bounds = win.getBounds(); settings.maximized = win.isMaximized(); };
  win.on("resize", remember); win.on("move", remember);
  win.on("close", e => {
    if (docState.dirty && !closingOK) { e.preventDefault(); send("close-request"); return; }
    saveSettings();
  });
  win.on("closed", () => { win = null; });
}

// ---- messages from the page ----
ipcMain.on("ready", () => { rendererReady = true; revealMain(); if (pendingOpen) { send("open-path", pendingOpen); pendingOpen = null; } });
ipcMain.on("doc-state", (e, s) => { docState = s; setTitle(); buildMenu(); });
ipcMain.on("close-now", () => { closingOK = true; if (win) win.close(); });
ipcMain.on("install-update", () => { closingOK = true; ulog("info", "Restarting to install " + updateReady); if (autoUpdater) autoUpdater.quitAndInstall(false, true); });

// new versions come from the app's GitHub releases, download quietly, and install on the next close (or Restart to update).
// Everything the updater does is written to updates.log in the app's settings folder, so a failed update can be traced
const LOG = () => path.join(app.getPath("userData"), "updates.log");
function ulog(level, ...a) {
  const line = new Date().toISOString() + " [" + level + "] " + a.map(x => x instanceof Error ? (x.stack || x.message) : typeof x === "string" ? x : JSON.stringify(x)).join(" ") + "\n";
  try { const f = LOG(); if (fs.existsSync(f) && fs.statSync(f).size > 512 * 1024) fs.renameSync(f, f + ".old"); fs.appendFileSync(f, line); } catch (e) {}
}
let manualCheck = false;
function checkForUpdates() {
  if (!autoUpdater || !app.isPackaged) return;
  autoUpdater.logger = { info: (...a) => ulog("info", ...a), warn: (...a) => ulog("warn", ...a), error: (...a) => ulog("error", ...a), debug: () => {} };
  autoUpdater.autoDownload = !isMac; autoUpdater.autoInstallOnAppQuit = !isMac;
  ulog("info", "App " + app.getVersion() + " started; checking for updates");
  autoUpdater.on("update-available", info => {
    if (isMac) {
      const first = macUpdate !== info.version; macUpdate = info.version; buildMenu();
      send("update-status", "Version " + info.version + " is out. Help → Download version " + info.version + " gets it.");
      offerMacUpdate(info.version, manualCheck || first); manualCheck = false; return;
    }
    send("update-status", "Downloading version " + info.version + " of the app…"); if (manualCheck) { manualCheck = false; dialog.showMessageBox(win, { type: "info", message: "Version " + info.version + " is available", detail: "It's downloading now. You'll be told when it's ready to install." }); } });
  autoUpdater.on("update-not-available", () => { if (manualCheck) { manualCheck = false; dialog.showMessageBox(win, { type: "info", message: "You're up to date", detail: "Bev's Map Builder " + app.getVersion() + " is the newest version." }); } });
  autoUpdater.on("update-downloaded", info => { updateReady = info.version; buildMenu(); send("update-ready", info.version); });
  autoUpdater.on("error", err => {
    ulog("error", "Update failed:", err);
    // a new version whose Mac build hasn't been added yet: GitHub builds Windows first, the Mac version follows. Not an error worth a fuss
    if (isMac && /latest-mac\.yml/.test(String(err && err.message || err)) && /404/.test(String(err && err.message || err))) {
      send("update-status", "A new version is on its way: its Mac build isn't ready yet. The app checks again by itself.");
      if (manualCheck) { manualCheck = false; dialog.showMessageBox(win, { type: "info", message: "A new version is nearly ready", detail: "GitHub has built the Windows version and is still building the Mac one. Try Help → Check for updates again a little later." }); }
      setTimeout(() => autoUpdater.checkForUpdates().catch(() => {}), 20 * 60 * 1000);
      return;
    }
    send("update-status", "The app couldn't update itself (" + String(err && err.message || err).split("\n")[0].slice(0, 120) + "). Help → Check for updates tries again.");
    if (manualCheck) { manualCheck = false; dialog.showMessageBox(win, { type: "warning", message: "The update check didn't work", detail: String(err && err.message || err).split("\n")[0] + "\n\nDetails are in updates.log (Help → Show update log)." }); }
  });
  autoUpdater.checkForUpdates().catch(() => {});
  setInterval(() => autoUpdater.checkForUpdates().catch(() => {}), 6 * 60 * 60 * 1000);
}

ipcMain.handle("save-map", async (e, { bytes, name, path: p }) => {
  let target = p;
  if (!target) {
    const r = await dialog.showSaveDialog(win, { title: "Save map", defaultPath: path.join(startFolder(), name), filters: [{ name: "Bev's Map", extensions: ["bevmap"] }] });
    if (r.canceled || !r.filePath) return null;
    target = /\.bevmap$/i.test(r.filePath) ? r.filePath : r.filePath + ".bevmap";
  }
  await writeSafely(target, Buffer.from(bytes));
  addRecent(target);
  return { path: target };
});
ipcMain.handle("open-map", async () => {
  const r = await dialog.showOpenDialog(win, { title: "Open map", defaultPath: startFolder(), properties: ["openFile"], filters: [{ name: "Bev's Map", extensions: ["bevmap", "json"] }] });
  if (r.canceled || !r.filePaths[0]) return null;
  return readMap(r.filePaths[0]);
});
async function readMap(p) {
  const bytes = await fs.promises.readFile(p); // OneDrive downloads an online-only file as it is read
  if (/\.bevmap$/i.test(p)) addRecent(p);
  return { path: p, bytes: new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) };
}
ipcMain.handle("read-map", (e, p) => readMap(p).catch(() => null));
ipcMain.handle("save-file", async (e, { bytes, name }) => {
  const ext = path.extname(name).slice(1) || "png";
  const r = await dialog.showSaveDialog(win, { title: "Save " + name, defaultPath: path.join(settings.exportFolder && fs.existsSync(settings.exportFolder) ? settings.exportFolder : startFolder(), name), filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
  if (r.canceled || !r.filePath) return null;
  await writeSafely(r.filePath, Buffer.from(bytes)); settings.exportFolder = path.dirname(r.filePath); saveSettings();
  return { path: r.filePath };
});

// ---- start-up ----
if (!app.requestSingleInstanceLock()) { app.quit(); }
else {
  app.on("second-instance", (e, argv) => { const f = fileArg(argv); if (win) { if (win.isMinimized()) win.restore(); win.focus(); } if (f) openPath(f); });
  app.on("open-file", (e, p) => { e.preventDefault(); openPath(p); }); // Mac: double-clicked file
  app.whenReady().then(() => {
    loadSettings(); buildMenu(); showSplash(); createWindow(); checkForUpdates();
    const f = fileArg(process.argv); if (f) pendingOpen = f;
    app.on("activate", () => { if (!win) createWindow(); });
  });
  app.on("window-all-closed", () => { app.quit(); });
}
