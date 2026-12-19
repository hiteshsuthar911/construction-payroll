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
