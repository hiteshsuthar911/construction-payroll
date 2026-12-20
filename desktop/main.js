const { app, BrowserWindow, Menu, session } = require("electron");

const APP_URL = process.env.APP_URL || "https://construction-payroll.onrender.com";

function createMainWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 800,
    minHeight: 600,
    title: "MTS Decor - Construction Payroll",
    backgroundColor: "#f4f6f9",
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  // Allow camera (live photo) and geolocation (site radius) inside Electron
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const allowed = ["media", "geolocation", "notifications"];
    callback(allowed.includes(permission));
  });

  // Allow print & profile popups (window.open("", "_blank"))
  win.webContents.setWindowOpenHandler(() => ({
    action: "allow",
    overrideBrowserWindowOptions: {
      width: 960,
      height: 760,
      autoHideMenuBar: true,
      backgroundColor: "#ffffff"
    }
  }));

  win.webContents.on("did-fail-load", () => {
    const offlineHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8"/>
        <title>Connection Error - MTS Decor Payroll</title>
        <style>
          body{font-family:Segoe UI,Arial,sans-serif;background:#f4f6f9;color:#1e293b;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;}
          .box{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:28px;max-width:440px;text-align:center;box-shadow:0 8px 24px rgba(15,23,42,.06);}
          button{padding:10px 18px;border-radius:8px;border:none;background:#2563eb;color:#fff;font-weight:600;cursor:pointer;margin:6px;}
          button.sec{background:#ffffff;color:#1e293b;border:1px solid #cbd5e1;}
        </style>
      </head>
      <body>
        <div class="box">
          <h2>Unable to Connect</h2>
          <p>Could not reach <b>${APP_URL}</b>. Check your internet connection or wait a moment if Render is waking up.</p>
          <button onclick="location.href='${APP_URL}'">Retry Cloud App</button>
          <button class="sec" onclick="location.href='http://localhost:3000'">Try Localhost:3000</button>
        </div>
      </body>
      </html>
    `;
    win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(offlineHtml));
  });

  const menu = Menu.buildFromTemplate([
    {
      label: "Navigation",
      submenu: [
        { label: "Home", click: () => win.loadURL(APP_URL) },
        { label: "Admin Portal", click: () => win.loadURL(APP_URL + "/pages/admin.html") },
        { label: "Supervisor Portal", click: () => win.loadURL(APP_URL + "/pages/supervisor.html") },
        { label: "Live Selfie Check-In", click: () => win.loadURL(APP_URL + "/checkin.html") },
        { type: "separator" },
        { label: "Reload", accelerator: "CmdOrCtrl+R", click: () => win.reload() },
        { label: "Print Page", accelerator: "CmdOrCtrl+P", click: () => win.webContents.print() },
        { type: "separator" },
        { role: "quit" }
      ]
    },
    {
      label: "View",
      submenu: [
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
        { role: "toggleDevTools" }
      ]
    }
  ]);
  Menu.setApplicationMenu(menu);

  win.loadURL(APP_URL);
}

app.whenReady().then(() => {
  createMainWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
