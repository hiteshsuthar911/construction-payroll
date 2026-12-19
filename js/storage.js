/**
 * storage.js
 * Shared data layer for Construction Payroll System.
 * Syncs with MongoDB Atlas Backend API when connected, with automatic localStorage fallback.
 */

var API_BASE = (window.location.protocol === "http:" || window.location.protocol === "https:")
  ? (window.location.origin + "/api")
  : "http://localhost:3000/api";

var BACKEND_STATUS = { serverReachable: false, dbConnected: null, label: "Checking connection..." };

// ─── TOP-RIGHT NOTIFICATION BAR ───────────────────────────────────────────────

function showNotification(message, type) {
  if (typeof document === "undefined" || !document.body) return;
  var container = document.getElementById("toastContainer");
  if (!container) {
    container = document.createElement("div");
    container.id = "toastContainer";
    document.body.appendChild(container);
  }

  var toast = document.createElement("div");
  var kind = (type === "error" || type === "red") ? "toast-error" : ((type === "success" || type === "green") ? "toast-success" : "toast-info");
  toast.className = "toast-item " + kind;

  var textSpan = document.createElement("span");
  textSpan.innerText = message;

  var closeBtn = document.createElement("button");
  closeBtn.className = "toast-close";
  closeBtn.type = "button";
  closeBtn.innerHTML = "&times;";
  closeBtn.onclick = function () {
    if (toast.parentNode) toast.parentNode.removeChild(toast);
  };

  toast.appendChild(textSpan);
  toast.appendChild(closeBtn);
  container.appendChild(toast);

  setTimeout(function () {
    if (toast.parentNode) toast.parentNode.removeChild(toast);
  }, 3500);
}

// ─── BACKEND SYNC ─────────────────────────────────────────────────────────────

function syncFromBackend(onDone) {
  fetch(API_BASE + "/health")
    .then(function (r) { return r.json(); })
    .then(function (health) {
      BACKEND_STATUS.serverReachable = true;
      BACKEND_STATUS.dbConnected = !!health.dbConnected;
      BACKEND_STATUS.label = health.dbConnected
        ? "Connected: MongoDB Atlas Cloud"
        : "Backend Running (MongoDB Atlas URI not set in .env — using localStorage)";

      if (!health.dbConnected) {
        if (onDone) onDone(BACKEND_STATUS);
        return;
      }

      return Promise.all([
        fetch(API_BASE + "/labours").then(function (r) { return r.json(); }),
        fetch(API_BASE + "/attendance").then(function (r) { return r.json(); }),
        fetch(API_BASE + "/advances").then(function (r) { return r.json(); }),
        fetch(API_BASE + "/transfers").then(function (r) { return r.json(); })
      ]).then(function (results) {
        if (Array.isArray(results[0])) saveLabours(results[0]);
        if (results[1] && typeof results[1] === "object") saveAttendance(results[1]);
        if (Array.isArray(results[2])) saveAdvances(results[2]);
        if (Array.isArray(results[3])) saveTransfers(results[3]);
        if (onDone) onDone(BACKEND_STATUS);
      });
    })
    .catch(function () {
      BACKEND_STATUS.serverReachable = false;
      BACKEND_STATUS.dbConnected = false;
      BACKEND_STATUS.label = "LocalStorage Mode (Start backend with 'npm start' to sync)";
      if (onDone) onDone(BACKEND_STATUS);
    });
}

function apiRequest(method, path, body) {
  if (BACKEND_STATUS.dbConnected === false) return;
  fetch(API_BASE + path, {
    method: method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined
  }).then(function (r) {
    if (!r.ok) {
      showNotification("Cloud sync failed (" + r.status + ")", "error");
    }
  }).catch(function (err) {
    console.warn("Backend sync error:", err);
    showNotification("Cloud sync offline — saved locally", "info");
  });
}

function safeGetJSON(key, fallback) {
  try {
    var raw = localStorage.getItem(key);
    if (!raw || raw === "undefined" || raw === "null") return fallback;
    var parsed = JSON.parse(raw);
    return (parsed !== null && parsed !== undefined) ? parsed : fallback;
  } catch (e) {
    return fallback;
  }
}

// ─── LABOUR ───────────────────────────────────────────────────────────────────

function getAllLabours() {
  var data = safeGetJSON("payroll_labours", []);
  return Array.isArray(data) ? data : [];
}

function getActiveLabours() {
  return getAllLabours().filter(function (l) { return l.status === "Active"; });
}

function saveLabours(list) {
  localStorage.setItem("payroll_labours", JSON.stringify(list));
}

function getLabourById(id) {
  return getAllLabours().find(function (l) { return l.id === id; }) || null;
}

function apiCreateLabour(labour)   { apiRequest("POST",   "/labours", labour); }
function apiUpdateLabour(labour)   { apiRequest("PUT",    "/labours/" + encodeURIComponent(labour.id), labour); }
function apiDeleteLabour(labourId) { apiRequest("DELETE", "/labours/" + encodeURIComponent(labourId)); }

// ─── ATTENDANCE ───────────────────────────────────────────────────────────────

function getAttendance() {
  var data = safeGetJSON("payroll_attendance", {});
  return (data && typeof data === "object" && !Array.isArray(data)) ? data : {};
}

function saveAttendance(data) {
  localStorage.setItem("payroll_attendance", JSON.stringify(data));
}

function apiSaveAttendanceDay(date, dayRecords) {
  apiRequest("POST", "/attendance/bulk", { date: date, records: dayRecords });
}

// ─── ADVANCES ─────────────────────────────────────────────────────────────────

function getAdvances() {
  var data = safeGetJSON("payroll_advances", []);
  return Array.isArray(data) ? data : [];
}

function saveAdvances(list) {
  localStorage.setItem("payroll_advances", JSON.stringify(list));
}

function apiCreateAdvance(adv) {
  apiRequest("POST", "/advances", adv);
}

// ─── BANK / UPI TRANSFERS ─────────────────────────────────────────────────────

function getTransfers() {
  var data = safeGetJSON("payroll_transfers", []);
  return Array.isArray(data) ? data : [];
}

function saveTransfers(list) {
  localStorage.setItem("payroll_transfers", JSON.stringify(list));
}

function apiCreateTransfer(transfer) {
  apiRequest("POST", "/transfers", transfer);
}

function apiDeleteTransfer(transferId) {
  apiRequest("DELETE", "/transfers/" + encodeURIComponent(transferId));
}

function clearAllLocalAndCloudData() {
  localStorage.removeItem("payroll_labours");
  localStorage.removeItem("payroll_attendance");
  localStorage.removeItem("payroll_advances");
  localStorage.removeItem("payroll_transfers");
  localStorage.setItem("payroll_seed_cleared", "true");
  apiRequest("DELETE", "/reset-all");
}

function resetTransactionsKeepLabours() {
  localStorage.removeItem("payroll_attendance");
  localStorage.removeItem("payroll_advances");
  localStorage.removeItem("payroll_transfers");
  apiRequest("DELETE", "/reset-transactions");
}

// ─── HELPERS ──────────────────────────────────────────────────────────────────

function generateId(prefix) {
  return (prefix || "ID") + Date.now() + Math.floor(Math.random() * 1000);
}

function todayString() {
  var d = new Date();
  var y = d.getFullYear();
  var m = String(d.getMonth() + 1).padStart(2, "0");
  var day = String(d.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + day;
}

function thisMonthString() {
  return todayString().substring(0, 7);
}

function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

var DAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
var DAYS_FULL  = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];

function formatDateDisplay(dateStr) {
  if (!dateStr) return "";
  var d = new Date(dateStr + "T00:00:00");
  return DAYS_FULL[d.getDay()] + ", " + d.getDate() + "/" + (d.getMonth() + 1) + "/" + d.getFullYear();
}

function getHourlyRate(wage12hr) {
  return (Number(wage12hr) || 0) / 12;
}

function getEightHourRate(wage12hr) {
  return ((Number(wage12hr) || 0) * 8) / 12;
}

/**
 * Normalize an attendance record using the 12-hour wage base:
 * - Stored dailyWage = 12-hour rate (1.5 Day)
 * - Hourly rate = dailyWage / 12
 * - Half Day = 4 hrs (0.5 of 8h day) = 4 * hourlyRate
 * - Full Day = 8 hrs (1.0 of 8h day) = 8 * hourlyRate
 * - 1.5 Day  = 12 hrs (1.5 of 8h day) = 12 * hourlyRate (= dailyWage)
 * - Absent   = 0 hrs (0 day)
 */
function resolveAttendanceRecord(rec, wage12hr) {
  var hrRate = getHourlyRate(wage12hr);
  if (!rec) {
    return { shift: "Not Marked", status: "Not Marked", dayValue: 0, baseHours: 0, otHours: 0, totalHours: 0, baseWage: 0, otWage: 0, totalWage: 0, note: "-" };
  }

  var shift = rec.shift;
  if (!shift) {
    if (rec.status === "Present" && rec.halfDay) shift = "Half Day";
    else if (rec.status === "Present")           shift = "Full Day";
    else                                         shift = "Absent";
  }

  var dayValue = 0;
  var baseHours = 0;
  var status = "Absent";
  if (shift === "Half Day") {
    dayValue = 0.5; baseHours = 4; status = "Present";
  } else if (shift === "Full Day") {
    dayValue = 1; baseHours = 8; status = "Present";
  } else if (shift === "1.5 Day") {
    dayValue = 1.5; baseHours = 12; status = "Present";
  }

  var otHours  = (status === "Present") ? (Number(rec.otHours) || 0) : 0;
  var baseWage = Math.round(hrRate * baseHours * 100) / 100;
  var otWage   = (status === "Present") ? Math.round(hrRate * otHours * 100) / 100 : 0;

  return {
    shift: shift,
    status: status,
    dayValue: dayValue,
    baseHours: baseHours,
    otHours: otHours,
    totalHours: baseHours + otHours,
    baseWage: baseWage,
    otWage: otWage,
    totalWage: Math.round((baseWage + otWage) * 100) / 100,
    note: rec.note || "-"
  };
}

function calcMonthStats(labourId, month, dailyWage) {
  var attendance = getAttendance();
  var present = 0;
  var halfDay = 0;
  var oneAndHalfDay = 0;
  var absent = 0;
  var totalDaysEquivalent = 0;
  var totalHours = 0;
  var otHours = 0;
  var regularGross = 0;
  var otGross = 0;

  for (var date in attendance) {
    if (date.startsWith(month)) {
      var rec = attendance[date][labourId];
      if (rec) {
        var r = resolveAttendanceRecord(rec, dailyWage);
        if (r.shift === "Half Day")      halfDay++;
        else if (r.shift === "Full Day") present++;
        else if (r.shift === "1.5 Day")  oneAndHalfDay++;
        else                             absent++;

        totalDaysEquivalent += r.dayValue;
        totalHours += r.totalHours;
        otHours += r.otHours;
        regularGross += r.baseWage;
        otGross += r.otWage;
      }
    }
  }

  var gross = regularGross + otGross;
  return {
    present: present,
    halfDay: halfDay,
    oneAndHalfDay: oneAndHalfDay,
    absent: absent,
    totalDaysEquivalent: totalDaysEquivalent,
    totalHours: totalHours,
    otHours: otHours,
    regularGross: regularGross,
    otGross: otGross,
    gross: gross
  };
}

function calcMonthAdvance(labourId, month) {
  return getAdvances()
    .filter(function (a) { return a.labourId === labourId && a.date && a.date.startsWith(month); })
    .reduce(function (sum, a) { return sum + Number(a.amount); }, 0);
}
