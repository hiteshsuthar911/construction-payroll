require("dotenv").config();
const express  = require("express");
const mongoose = require("mongoose");
const cors     = require("cors");
const path     = require("path");
const os       = require("os");

const Labour     = require("./models/Labour");
const Attendance = require("./models/Attendance");
const Advance    = require("./models/Advance");
const Transfer   = require("./models/Transfer");
const SiteConfig = require("./models/SiteConfig");
const MiscExpense = require("./models/MiscExpense");
const Challan    = require("./models/Challan");

const app  = express();
app.disable("x-powered-by");
const PORT = process.env.PORT || 3000;
const MONGODB_URI = (process.env.MONGODB_URI || "").trim();

// ─── SECURITY HEADERS & CORS ──────────────────────────────────────────────────
const ALLOWED_ORIGINS = [
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "https://construction-payroll.onrender.com"
];
if (process.env.ALLOWED_ORIGIN) {
  ALLOWED_ORIGINS.push(process.env.ALLOWED_ORIGIN.trim());
}

app.use(cors({
  origin: function (origin, callback) {
    if (!origin) return callback(null, true);
    if (
      ALLOWED_ORIGINS.includes(origin) ||
      /^http:\/\/(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)\d+\.\d+:\d+$/.test(origin)
    ) {
      return callback(null, true);
    }
    return callback(new Error("CORS not allowed for origin: " + origin));
  }
}));

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(self), geolocation=(self), microphone=()");
  if (req.secure || req.headers["x-forwarded-proto"] === "https") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});

app.use(express.json({ limit: "5mb" }));

// ─── BASIC NOSQL SANITIZATION & API RATE LIMITER ──────────────────────────────
function stripDollarKeys(obj) {
  if (!obj || typeof obj !== "object") return obj;
  if (Array.isArray(obj)) return obj.map(stripDollarKeys);
  const clean = {};
  Object.keys(obj).forEach((k) => {
    if (k.startsWith("$") || k.includes(".")) return;
    clean[k] = stripDollarKeys(obj[k]);
  });
  return clean;
}

const apiHits = new Map();
app.use("/api", (req, res, next) => {
  if (req.body && typeof req.body === "object") {
    req.body = stripDollarKeys(req.body);
  }
  const ip = req.ip || req.connection.remoteAddress || "unknown";
  const now = Date.now();
  const entry = apiHits.get(ip) || { count: 0, resetAt: now + 60000 };
  if (now > entry.resetAt) {
    entry.count = 0;
    entry.resetAt = now + 60000;
  }
  entry.count++;
  apiHits.set(ip, entry);
  if (entry.count > 300) {
    return res.status(429).json({ error: "Too many requests. Please slow down." });
  }
  next();
});

// Prevent browser caching of HTML & JS files during development
app.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  next();
});

// Block sensitive files & backend directories from static serving
app.use((req, res, next) => {
  const p = decodeURIComponent(req.path || "").toLowerCase();
  if (
    p.includes("/.") ||
    p === "/server.js" ||
    p === "/package.json" ||
    p === "/package-lock.json" ||
    p === "/render.yaml" ||
    p === "/readme.md" ||
    p.startsWith("/models/") ||
    p.startsWith("/node_modules/") ||
    p.startsWith("/desktop/")
  ) {
    return res.status(404).send("Not Found");
  }
  next();
});

// Serve static HTML & JS frontend files
app.use(express.static(path.join(__dirname), { dotfiles: "deny" }));

let dbConnected = false;

async function connectDB() {
  if (!MONGODB_URI) {
    console.warn("⚠️  MONGODB_URI is empty in .env — running without MongoDB Atlas (frontend localStorage fallback active).");
    console.warn("👉 Paste your MongoDB Atlas URI in .env and restart to enable cloud database sync.");
    return;
  }
  try {
    await mongoose.connect(MONGODB_URI);
    dbConnected = true;
    console.log("✅ Connected to MongoDB Atlas Cloud!");
  } catch (err) {
    dbConnected = false;
    console.error("❌ MongoDB Atlas connection failed:", err.message);
  }
}

function requireDB(req, res, next) {
  if (!dbConnected || mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      error: "Database not connected",
      message: "Configure MONGODB_URI in .env to enable MongoDB Atlas Cloud sync."
    });
  }
  next();
}

// ─── HEALTH CHECK ─────────────────────────────────────────────────────────────
app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    dbConnected: dbConnected && mongoose.connection.readyState === 1,
    database: dbConnected ? "MongoDB Atlas Cloud" : "Not configured (using localStorage)"
  });
});

// ─── DIRECT PHONE CAMERA UPLOAD (NO LOGIN) ────────────────────────────────────
const pendingPhonePhotos = new Map();

function cleanExpiredPhonePhotos() {
  const now = Date.now();
  for (const [k, v] of pendingPhonePhotos.entries()) {
    if (now - v.createdAt > 10 * 60 * 1000) pendingPhonePhotos.delete(k);
  }
}

app.get("/api/server-info", (req, res) => {
  const nets = os.networkInterfaces();
  const ips = [];
  Object.keys(nets).forEach((name) => {
    (nets[name] || []).forEach((net) => {
      if (net.family === "IPv4" && !net.internal) ips.push(net.address);
    });
  });
  res.json({ port: PORT, localIps: ips });
});

app.post("/api/photo-upload/:code", (req, res) => {
  cleanExpiredPhonePhotos();
  const code = String(req.params.code || "").replace(/[^a-zA-Z0-9_-]/g, "");
  const photo = req.body && req.body.photo;
  if (!code || !photo) {
    return res.status(400).json({ error: "code and photo are required" });
  }
  pendingPhonePhotos.set(code, { photo, createdAt: Date.now() });
  res.json({ uploaded: true, code });
});

app.get("/api/photo-upload/:code", (req, res) => {
  cleanExpiredPhonePhotos();
  const code = String(req.params.code || "").replace(/[^a-zA-Z0-9_-]/g, "");
  const entry = pendingPhonePhotos.get(code);
  if (!entry) return res.json({ ready: false });
  res.json({ ready: true, photo: entry.photo });
});

// ─── LABOURS API ──────────────────────────────────────────────────────────────
app.get("/api/labours", requireDB, async (req, res) => {
  try {
    const list = await Labour.find().sort({ id: 1 }).lean();
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/labours", requireDB, async (req, res) => {
  try {
    const labour = new Labour(req.body);
    await labour.save();
    res.status(201).json(labour);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post("/api/labours/bulk", requireDB, async (req, res) => {
  try {
    const list = Array.isArray(req.body) ? req.body : [];
    const ops = list.map((l) => ({
      updateOne: {
        filter: { id: l.id },
        update: { $set: l },
        upsert: true
      }
    }));
    if (ops.length > 0) await Labour.bulkWrite(ops);
    res.json({ imported: ops.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put("/api/labours/:id", requireDB, async (req, res) => {
  try {
    const updated = await Labour.findOneAndUpdate(
      { id: req.params.id },
      req.body,
      { new: true, runValidators: true }
    );
    if (!updated) return res.status(404).json({ error: "Labour not found" });
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete("/api/labours/:id", requireDB, async (req, res) => {
  try {
    await Labour.findOneAndDelete({ id: req.params.id });
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── ATTENDANCE API ───────────────────────────────────────────────────────────
app.get("/api/attendance", requireDB, async (req, res) => {
  try {
    const records = await Attendance.find().lean();
    const grouped = {};
    records.forEach((r) => {
      if (!grouped[r.date]) grouped[r.date] = {};
      grouped[r.date][r.labourId] = {
        status: r.status,
        shift: r.shift,
        dayValue: r.dayValue,
        hoursWorked: r.hoursWorked,
        halfDay: r.halfDay,
        otHours: r.otHours,
        otWage: r.otWage,
        wageEarned: r.wageEarned,
        note: r.note
      };
    });
    res.json(grouped);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/attendance/bulk", requireDB, async (req, res) => {
  try {
    const { date, records } = req.body; // records: { [labourId]: { status, halfDay, otHours, otWage, wageEarned, note } }
    if (!date || !records) return res.status(400).json({ error: "date and records are required" });

    const ops = Object.keys(records).map((labourId) => ({
      updateOne: {
        filter: { date, labourId },
        update: { $set: { date, labourId, ...records[labourId] } },
        upsert: true
      }
    }));

    if (ops.length > 0) await Attendance.bulkWrite(ops);
    res.json({ saved: true, count: ops.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── SITE CONFIG & GEOFENCED SELFIE CHECK-IN/OUT API ──────────────────────────
function haversineMeters(lat1, lng1, lat2, lng2) {
  const toRad = (v) => (v * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function formatTimeShort(isoStr) {
  try {
    return new Date(isoStr).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
  } catch (e) {
    return "";
  }
}

async function getSiteConfigDoc() {
  let cfg = await SiteConfig.findOne({ key: "default" }).lean();
  if (!cfg) {
    cfg = {
      key: "default",
      siteName: "MTS DECOR Construction Site",
      latitude: null,
      longitude: null,
      radiusMeters: 150,
      requireLocation: true
    };
  }
  return cfg;
}

async function checkSiteGeofence(lat, lng) {
  const cfg = await getSiteConfigDoc();
  if (!cfg.requireLocation || cfg.latitude === null || cfg.longitude === null) {
    return { allowed: true, distanceMeters: null, radiusMeters: cfg.radiusMeters || 150, siteName: cfg.siteName };
  }
  if (typeof lat !== "number" || typeof lng !== "number" || isNaN(lat) || isNaN(lng)) {
    return { allowed: false, distanceMeters: null, radiusMeters: cfg.radiusMeters, error: "GPS location is required. Please allow location access." };
  }
  const dist = haversineMeters(lat, lng, Number(cfg.latitude), Number(cfg.longitude));
  const radius = Number(cfg.radiusMeters) || 150;
  if (dist > radius) {
    return {
      allowed: false,
      distanceMeters: dist,
      radiusMeters: radius,
      error: "Outside site radius (" + dist + "m away, allowed " + radius + "m). Move closer to site."
    };
  }
  return { allowed: true, distanceMeters: dist, radiusMeters: radius, siteName: cfg.siteName };
}

app.get("/api/site-config", requireDB, async (req, res) => {
  try {
    res.json(await getSiteConfigDoc());
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put("/api/site-config", requireDB, async (req, res) => {
  try {
    const { siteName, latitude, longitude, radiusMeters, requireLocation } = req.body || {};
    const update = {
      key: "default",
      siteName: siteName || "MTS DECOR Construction Site",
      latitude: (latitude === null || latitude === "" || latitude === undefined) ? null : Number(latitude),
      longitude: (longitude === null || longitude === "" || longitude === undefined) ? null : Number(longitude),
      radiusMeters: Math.max(10, Number(radiusMeters) || 150),
      requireLocation: requireLocation !== false,
      updatedAt: new Date().toISOString()
    };
    const saved = await SiteConfig.findOneAndUpdate(
      { key: "default" },
      { $set: update },
      { new: true, upsert: true }
    ).lean();
    res.json(saved);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get("/api/checkin/status", requireDB, async (req, res) => {
  try {
    const date = req.query.date || new Date().toISOString().split("T")[0];
    const [labours, records, siteConfig] = await Promise.all([
      Labour.find({ status: "Active" }).sort({ name: 1 }).lean(),
      Attendance.find({ date }).lean(),
      getSiteConfigDoc()
    ]);
    const recMap = {};
    records.forEach((r) => { recMap[r.labourId] = r; });

    res.json({
      date,
      siteConfig,
      labours: labours.map((l) => {
        const r = recMap[l.id];
        return {
          id: l.id,
          name: l.name,
          type: l.type,
          photo: l.photo || "",
          inTime: r ? (r.inTime || "") : "",
          outTime: r ? (r.outTime || "") : "",
          shift: r ? (r.shift || "") : ""
        };
      })
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/attendance/punch-in", requireDB, async (req, res) => {
  try {
    const { labourId, date, lat, lng, photo } = req.body || {};
    if (!labourId || !date || !photo) {
      return res.status(400).json({ error: "labourId, date, and live photo are required." });
    }
    const geo = await checkSiteGeofence(Number(lat), Number(lng));
    if (!geo.allowed) return res.status(403).json({ error: geo.error, ...geo });

    const labour = await Labour.findOne({ id: labourId }).lean();
    if (!labour) return res.status(404).json({ error: "Labour not found." });

    const nowIso = new Date().toISOString();
    const hrRate = (Number(labour.dailyWage) || 0) / 12;
    const baseWage = Math.round(hrRate * 8 * 100) / 100;

    const updated = await Attendance.findOneAndUpdate(
      { date, labourId },
      {
        $set: {
          date,
          labourId,
          status: "Present",
          shift: "Full Day",
          dayValue: 1,
          hoursWorked: 8,
          halfDay: false,
          otHours: 0,
          otWage: 0,
          wageEarned: baseWage,
          inTime: nowIso,
          inPhoto: photo,
          inLocation: {
            lat: isNaN(Number(lat)) ? null : Number(lat),
            lng: isNaN(Number(lng)) ? null : Number(lng),
            distanceMeters: geo.distanceMeters
          },
          note: "Selfie IN " + formatTimeShort(nowIso)
        }
      },
      { new: true, upsert: true }
    ).lean();

    res.json({ ok: true, inTime: updated.inTime, distanceMeters: geo.distanceMeters });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/attendance/punch-out", requireDB, async (req, res) => {
  try {
    const { labourId, date, lat, lng, photo } = req.body || {};
    if (!labourId || !date || !photo) {
      return res.status(400).json({ error: "labourId, date, and live photo are required." });
    }
    const geo = await checkSiteGeofence(Number(lat), Number(lng));
    if (!geo.allowed) return res.status(403).json({ error: geo.error, ...geo });

    const [labour, existing] = await Promise.all([
      Labour.findOne({ id: labourId }).lean(),
      Attendance.findOne({ date, labourId }).lean()
    ]);
    if (!labour) return res.status(404).json({ error: "Labour not found." });

    const nowIso = new Date().toISOString();
    let workedHrs = 8;
    if (existing && existing.inTime) {
      workedHrs = Math.max(0, (new Date(nowIso) - new Date(existing.inTime)) / 3600000);
    }

    let shift = "Full Day";
    let status = "Present";
    let dayValue = 1;
    let baseHours = 8;
    let halfDay = false;
    let otHours = 0;

    if (workedHrs < 2) {
      shift = "Absent"; status = "Absent"; dayValue = 0; baseHours = 0;
    } else if (workedHrs < 6) {
      shift = "Half Day"; dayValue = 0.5; baseHours = 4; halfDay = true;
    } else if (workedHrs < 10.5) {
      shift = "Full Day"; dayValue = 1; baseHours = 8;
    } else {
      shift = "1.5 Day"; dayValue = 1.5; baseHours = 12;
      otHours = Math.max(0, Math.round((workedHrs - 12) * 2) / 2);
    }

    const hrRate = (Number(labour.dailyWage) || 0) / 12;
    const baseWage = Math.round(hrRate * baseHours * 100) / 100;
    const otWage = (status === "Present") ? Math.round(hrRate * otHours * 100) / 100 : 0;
    const wageEarned = Math.round((baseWage + otWage) * 100) / 100;
    const inLabel = (existing && existing.inTime) ? formatTimeShort(existing.inTime) : "-";
    const outLabel = formatTimeShort(nowIso);
    const hrsLabel = Math.round(workedHrs * 10) / 10;

    const updated = await Attendance.findOneAndUpdate(
      { date, labourId },
      {
        $set: {
          date,
          labourId,
          status,
          shift,
          dayValue,
          hoursWorked: baseHours,
          halfDay,
          otHours,
          otWage,
          wageEarned,
          outTime: nowIso,
          outPhoto: photo,
          outLocation: {
            lat: isNaN(Number(lat)) ? null : Number(lat),
            lng: isNaN(Number(lng)) ? null : Number(lng),
            distanceMeters: geo.distanceMeters
          },
          note: "IN " + inLabel + " - OUT " + outLabel + " (" + hrsLabel + "h)"
        }
      },
      { new: true, upsert: true }
    ).lean();

    res.json({
      ok: true,
      shift: updated.shift,
      workedHrs: hrsLabel,
      outTime: updated.outTime,
      distanceMeters: geo.distanceMeters
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── ADVANCES API ─────────────────────────────────────────────────────────────
app.get("/api/advances", requireDB, async (req, res) => {
  try {
    const list = await Advance.find().sort({ date: -1 }).lean();
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/advances", requireDB, async (req, res) => {
  try {
    const adv = new Advance(req.body);
    await adv.save();
    res.status(201).json(adv);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put("/api/advances/:id", requireDB, async (req, res) => {
  try {
    const updated = await Advance.findOneAndUpdate(
      { id: req.params.id },
      req.body,
      { new: true, runValidators: true }
    );
    if (!updated) return res.status(404).json({ error: "Advance not found" });
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete("/api/advances/:id", requireDB, async (req, res) => {
  try {
    await Advance.findOneAndDelete({ id: req.params.id });
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── MISCELLANEOUS EXPENSES API (CHAI, FARE, FOOD, OTHER) ─────────────────────
app.get("/api/misc-expenses", requireDB, async (req, res) => {
  try {
    const list = await MiscExpense.find().sort({ date: -1 }).lean();
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/misc-expenses", requireDB, async (req, res) => {
  try {
    const item = new MiscExpense(req.body);
    await item.save();
    res.status(201).json(item);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete("/api/misc-expenses/:id", requireDB, async (req, res) => {
  try {
    await MiscExpense.findOneAndDelete({ id: req.params.id });
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── CHALLAN API (DELIVERY / SITE MATERIAL CHALLANS) ──────────────────────────
app.get("/api/challans", requireDB, async (req, res) => {
  try {
    const list = await Challan.find().sort({ date: -1, createdAt: -1 }).lean();
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/challans", requireDB, async (req, res) => {
  try {
    const item = new Challan(req.body);
    await item.save();
    res.status(201).json(item);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put("/api/challans/:id", requireDB, async (req, res) => {
  try {
    const updated = await Challan.findOneAndUpdate(
      { id: req.params.id },
      req.body,
      { new: true, runValidators: true }
    );
    if (!updated) return res.status(404).json({ error: "Challan not found" });
    res.json(updated);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete("/api/challans/:id", requireDB, async (req, res) => {
  try {
    await Challan.findOneAndDelete({ id: req.params.id });
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── BANK / UPI TRANSFERS API ─────────────────────────────────────────────────
app.get("/api/transfers", requireDB, async (req, res) => {
  try {
    const list = await Transfer.find().sort({ date: -1, createdAt: -1 }).lean();
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/transfers", requireDB, async (req, res) => {
  try {
    const transfer = new Transfer(req.body);
    await transfer.save();
    res.status(201).json(transfer);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete("/api/transfers/:id", requireDB, async (req, res) => {
  try {
    await Transfer.findOneAndDelete({ id: req.params.id });
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── RESET TRANSACTIONS (KEEP LABOURS) ──────────────────────────────────────
app.delete("/api/reset-transactions", requireDB, async (req, res) => {
  try {
    await Promise.all([
      Attendance.deleteMany({}),
      Advance.deleteMany({}),
      Transfer.deleteMany({}),
      MiscExpense.deleteMany({}),
      Challan.deleteMany({})
    ]);
    res.json({ resetTransactions: true, laboursKept: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── RESET ALL DATA API ───────────────────────────────────────────────────────
app.delete("/api/reset-all", requireDB, async (req, res) => {
  try {
    await Promise.all([
      Labour.deleteMany({}),
      Attendance.deleteMany({}),
      Advance.deleteMany({}),
      Transfer.deleteMany({}),
      MiscExpense.deleteMany({}),
      Challan.deleteMany({})
    ]);
    res.json({ reset: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── START SERVER ─────────────────────────────────────────────────────────────
connectDB().then(() => {
  app.listen(PORT, () => {
    console.log(`🚀 Server running at http://localhost:${PORT}`);
  });
});
