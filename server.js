require("dotenv").config();
const express  = require("express");
const mongoose = require("mongoose");
const cors     = require("cors");
const path     = require("path");

const Labour     = require("./models/Labour");
const Attendance = require("./models/Attendance");
const Advance    = require("./models/Advance");
const Transfer   = require("./models/Transfer");

const app  = express();
const { clerkMiddleware, getAuth, clerkClient } = require("@clerk/express");
if (process.env.CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY) {
  app.use(clerkMiddleware());
} else {
  console.warn("⚠️  CLERK_PUBLISHABLE_KEY / CLERK_SECRET_KEY not set. Clerk middleware disabled.");
}
const PORT = process.env.PORT || 3000;
const MONGODB_URI = (process.env.MONGODB_URI || "").trim();

app.use(cors());
app.use(express.json());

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

// ─── CLERK PUBLIC CONFIG & PORTAL ALLOWLIST ──────────────────────────────────
function normalizePhone(p) {
  const digits = String(p || "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function parseCsvList(val, transform) {
  return String(val || "")
    .split(",")
    .map((s) => transform(s.trim()))
    .filter(Boolean);
}

const PORTAL_ALLOWLIST = {
  admin: {
    phones: Array.from(new Set(["9867728154", ...parseCsvList(process.env.ADMIN_ALLOWED_PHONES, normalizePhone)])),
    emails: parseCsvList(process.env.ADMIN_ALLOWED_EMAILS, (s) => s.toLowerCase())
  },
  supervisor: {
    phones: Array.from(new Set(["9768440000", "9867728154", ...parseCsvList(process.env.SUPERVISOR_ALLOWED_PHONES, normalizePhone)])),
    emails: parseCsvList(process.env.SUPERVISOR_ALLOWED_EMAILS, (s) => s.toLowerCase())
  }
};

app.get("/api/clerk-config", (req, res) => {
  res.json({ publishableKey: process.env.CLERK_PUBLISHABLE_KEY || "" });
});

app.get("/api/auth/verify", async (req, res) => {
  const portal = req.query.portal === "supervisor" ? "supervisor" : "admin";
  if (!process.env.CLERK_SECRET_KEY) {
    return res.status(503).json({ allowed: false, reason: "Clerk is not configured on the server." });
  }
  try {
    const auth = getAuth(req);
    if (!auth || !auth.userId) {
      return res.status(401).json({ allowed: false, reason: "Not signed in." });
    }
    const user = await clerkClient.users.getUser(auth.userId);
    const userPhones = (user.phoneNumbers || []).map((p) => normalizePhone(p.phoneNumber)).filter(Boolean);
    const userEmails = (user.emailAddresses || []).map((e) => String(e.emailAddress || "").toLowerCase()).filter(Boolean);

    const rules = PORTAL_ALLOWLIST[portal];
    const phoneMatch = userPhones.some((p) => rules.phones.includes(p));
    const emailMatch = userEmails.some((e) => rules.emails.includes(e));

    if (phoneMatch || emailMatch) {
      return res.json({ allowed: true, portal, identifier: userPhones[0] || userEmails[0] || "" });
    }
    return res.status(403).json({
      allowed: false,
      portal,
      identifier: userPhones[0] || userEmails[0] || "unknown",
      reason: "This phone number / email is not authorized for the " + portal + " portal."
    });
  } catch (err) {
    return res.status(500).json({ allowed: false, reason: err.message });
  }
});

// ─── HEALTH CHECK ─────────────────────────────────────────────────────────────
app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    dbConnected: dbConnected && mongoose.connection.readyState === 1,
    database: dbConnected ? "MongoDB Atlas Cloud" : "Not configured (using localStorage)"
  });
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
