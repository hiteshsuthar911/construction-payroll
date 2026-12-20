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

const app  = express();
const PORT = process.env.PORT || 3000;
const MONGODB_URI = (process.env.MONGODB_URI || "").trim();

app.use(cors());
app.use(express.json({ limit: "5mb" }));

// Prevent browser caching of HTML & JS files during development
app.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  next();
});

// Serve static HTML & JS frontend files
app.use(express.static(path.join(__dirname)));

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
      Transfer.deleteMany({})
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
      Transfer.deleteMany({})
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
