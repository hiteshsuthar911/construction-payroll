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

// ─── MOBILE RIGHT-SLIDE NAVBAR DRAWER ─────────────────────────────────────────

function initMobileNavDrawer() {
  var navbars = document.querySelectorAll(".portal-navbar");
  if (!navbars.length) return;

  navbars.forEach(function (nav) {
    if (nav.getAttribute("data-drawer-init")) return;
    nav.setAttribute("data-drawer-init", "1");

    var navTop = nav.querySelector(".nav-top");
    var navLinks = nav.querySelector(".nav-links");
    var navActions = nav.querySelector(".nav-actions");
    if (!navTop || !navLinks) return;

    // 1. Add hamburger toggle button on the right of .nav-top
    var toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "nav-menu-toggle";
    toggleBtn.setAttribute("aria-label", "Open navigation menu");
    toggleBtn.innerHTML = "&#9776; Menu";
    navTop.appendChild(toggleBtn);

    // 2. Create backdrop
    var backdrop = document.createElement("div");
    backdrop.className = "nav-drawer-backdrop";
    nav.appendChild(backdrop);

    // 3. Create right-side drawer and move .nav-links into it
    var drawer = document.createElement("div");
    drawer.className = "nav-drawer";

    var header = document.createElement("div");
    header.className = "nav-drawer-header";
    var titleSpan = document.createElement("span");
    var brandTitle = nav.querySelector(".nav-brand-title");
    titleSpan.innerText = brandTitle ? brandTitle.innerText : "Menu";
    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "nav-drawer-close";
    closeBtn.setAttribute("aria-label", "Close navigation menu");
    closeBtn.innerHTML = "&times;";
    header.appendChild(titleSpan);
    header.appendChild(closeBtn);
    drawer.appendChild(header);

    navLinks.parentNode.insertBefore(drawer, navLinks);
    drawer.appendChild(navLinks);

    // 4. Mirror .nav-actions (Home, Logout, etc.) inside drawer footer for mobile
    if (navActions) {
      var footer = document.createElement("div");
      footer.className = "nav-drawer-footer";
      Array.prototype.forEach.call(navActions.children, function (child) {
        var clone = child.cloneNode(true);
        clone.addEventListener("click", function () {
          nav.classList.remove("drawer-open");
        });
        footer.appendChild(clone);
      });
      drawer.appendChild(footer);
    }

    function openDrawer() { nav.classList.add("drawer-open"); }
    function closeDrawer() { nav.classList.remove("drawer-open"); }

    toggleBtn.addEventListener("click", openDrawer);
    closeBtn.addEventListener("click", closeDrawer);
    backdrop.addEventListener("click", closeDrawer);

    navLinks.querySelectorAll(".nav-item").forEach(function (item) {
      item.addEventListener("click", closeDrawer);
    });
  });
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initMobileNavDrawer);
  } else {
    initMobileNavDrawer();
  }
}

// ─── SMART INPUT FORMATTING (PHONE +91, AADHAR 4-DIGIT, UPPERCASE BANK) ──────

function formatIndianMobile(val) {
  var raw = String(val || "").trim();
  if (raw.indexOf("+91") === 0) {
    raw = raw.slice(3);
  }
  var d = raw.replace(/\D/g, "");
  if (d.length === 12 && d.indexOf("91") === 0) {
    d = d.slice(2);
  }
  d = d.slice(0, 10);
  if (!d) return "";
  if (d.length <= 5) return "+91 " + d;
  return "+91 " + d.slice(0, 5) + " " + d.slice(5);
}

function formatAadharNumber(val) {
  var d = String(val || "").replace(/\D/g, "").slice(0, 12);
  return d.replace(/(\d{4})(?=\d)/g, "$1 ");
}

function initSmartFormFormatting() {
  ["mobileNo", "editMobile"].forEach(function (id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.removeAttribute("maxlength");
    el.setAttribute("placeholder", "+91 98765 43210");
    el.addEventListener("input", function () {
      el.value = formatIndianMobile(el.value);
    });
  });

  ["aadharNo", "editAadhar"].forEach(function (id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.setAttribute("maxlength", "14");
    el.setAttribute("placeholder", "1234 5678 9012");
    el.addEventListener("input", function () {
      el.value = formatAadharNumber(el.value);
    });
  });

  [
    "labourName", "editName", "labourAddress", "editAddress",
    "bankHolderName", "bankName", "bankAccountNo", "bankIfsc", "bankBranch",
    "editBankHolder", "editBankName", "editBankAccount", "editBankIfsc", "editBankBranch",
    "advanceUtr", "editAdvanceUtr", "transferUtr",
    "challanNo", "challanParty", "challanVehicle", "challanMaterial"
  ].forEach(function (id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.style.textTransform = "uppercase";
    el.addEventListener("input", function () {
      var pos = el.selectionStart;
      el.value = el.value.toUpperCase();
      if (typeof pos === "number") {
        try { el.setSelectionRange(pos, pos); } catch (e) {}
      }
    });
  });
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initSmartFormFormatting);
  } else {
    initSmartFormFormatting();
  }
}

// ─── SEARCHABLE SELECT DROPDOWNS ──────────────────────────────────────────────

function enhanceSelectWithSearch(sel) {
  if (!sel || sel.getAttribute("data-ss-init")) return;
  if (sel.closest && sel.closest("#hajzriBody")) return;
  sel.setAttribute("data-ss-init", "1");

  var nativeDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");

  var wrap = document.createElement("div");
  wrap.className = "ss-wrap";

  var control = document.createElement("button");
  control.type = "button";
  control.className = "ss-control";
  var labelSpan = document.createElement("span");
  labelSpan.className = "ss-label";
  var arrowSpan = document.createElement("span");
  arrowSpan.className = "ss-arrow";
  arrowSpan.innerHTML = "&#9662;";
  control.appendChild(labelSpan);
  control.appendChild(arrowSpan);

  var menu = document.createElement("div");
  menu.className = "ss-menu";

  var searchInput = document.createElement("input");
  searchInput.type = "text";
  searchInput.className = "ss-search";
  searchInput.placeholder = "Type to search...";

  var listEl = document.createElement("div");
  listEl.className = "ss-list";

  menu.appendChild(searchInput);
  menu.appendChild(listEl);
  wrap.appendChild(control);
  wrap.appendChild(menu);

  sel.style.display = "none";
  sel.parentNode.insertBefore(wrap, sel.nextSibling);

  function syncLabel() {
    var opt = sel.options[sel.selectedIndex];
    labelSpan.innerText = opt ? opt.text : "-- Select --";
  }

  function renderOptions() {
    var q = (searchInput.value || "").trim().toLowerCase();
    var currentVal = nativeDesc.get.call(sel);
    listEl.innerHTML = "";
    var count = 0;

    Array.prototype.forEach.call(sel.options, function (opt) {
      if (q && opt.text.toLowerCase().indexOf(q) === -1) return;
      count++;
      var item = document.createElement("div");
      item.className = "ss-option" + (opt.value === currentVal ? " selected" : "");
      item.innerText = opt.text;
      item.addEventListener("click", function (e) {
        e.stopPropagation();
        nativeDesc.set.call(sel, opt.value);
        syncLabel();
        wrap.classList.remove("open");
        sel.dispatchEvent(new Event("change", { bubbles: true }));
      });
      listEl.appendChild(item);
    });

    if (count === 0) {
      var empty = document.createElement("div");
      empty.className = "ss-empty";
      empty.innerText = "No matching option";
      listEl.appendChild(empty);
    }
  }

  Object.defineProperty(sel, "value", {
    configurable: true,
    get: function () { return nativeDesc.get.call(sel); },
    set: function (v) {
      nativeDesc.set.call(sel, v);
      syncLabel();
    }
  });

  control.addEventListener("click", function (e) {
    e.stopPropagation();
    var isOpen = wrap.classList.contains("open");
    document.querySelectorAll(".ss-wrap.open").forEach(function (w) {
      w.classList.remove("open");
    });
    if (!isOpen) {
      searchInput.value = "";
      renderOptions();
      wrap.classList.add("open");
      setTimeout(function () { searchInput.focus(); }, 10);
    }
  });

  searchInput.addEventListener("input", renderOptions);
  searchInput.addEventListener("click", function (e) { e.stopPropagation(); });
  searchInput.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      wrap.classList.remove("open");
    } else if (e.key === "Enter") {
      e.preventDefault();
      var firstOpt = listEl.querySelector(".ss-option");
      if (firstOpt) firstOpt.click();
    }
  });

  sel.addEventListener("change", syncLabel);

  var obs = new MutationObserver(function () {
    syncLabel();
    if (wrap.classList.contains("open")) renderOptions();
  });
  obs.observe(sel, { childList: true });

  syncLabel();
}

function initSearchableSelects() {
  document.querySelectorAll("select").forEach(enhanceSelectWithSearch);
  document.addEventListener("click", function () {
    document.querySelectorAll(".ss-wrap.open").forEach(function (w) {
      w.classList.remove("open");
    });
  });
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initSearchableSelects);
  } else {
    initSearchableSelects();
  }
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
        fetch(API_BASE + "/transfers").then(function (r) { return r.json(); }),
        fetch(API_BASE + "/misc-expenses").then(function (r) { return r.json(); }),
        fetch(API_BASE + "/challans").then(function (r) { return r.json(); })
      ]).then(function (results) {
        if (Array.isArray(results[0])) saveLabours(results[0]);
        if (results[1] && typeof results[1] === "object") saveAttendance(results[1]);
        if (Array.isArray(results[2])) saveAdvances(results[2]);
        if (Array.isArray(results[3])) saveTransfers(results[3]);
        if (Array.isArray(results[4])) saveMiscExpenses(results[4]);
        if (Array.isArray(results[5])) saveChallans(results[5]);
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

function apiUpdateAdvance(adv) {
  apiRequest("PUT", "/advances/" + encodeURIComponent(adv.id), adv);
}

function apiDeleteAdvance(advId) {
  apiRequest("DELETE", "/advances/" + encodeURIComponent(advId));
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
  localStorage.removeItem("payroll_misc_expenses");
  localStorage.removeItem("payroll_challans");
  apiRequest("DELETE", "/reset-transactions");
}

// ─── CHALLANS ─────────────────────────────────────────────────────────────────

function getChallans() {
  var data = safeGetJSON("payroll_challans", []);
  return Array.isArray(data) ? data : [];
}

function saveChallans(list) {
  localStorage.setItem("payroll_challans", JSON.stringify(list));
}

function apiCreateChallan(item) {
  apiRequest("POST", "/challans", item);
}

function apiDeleteChallan(id) {
  apiRequest("DELETE", "/challans/" + encodeURIComponent(id));
}

// ─── MISCELLANEOUS EXPENSES ───────────────────────────────────────────────────

function getMiscExpenses() {
  var data = safeGetJSON("payroll_misc_expenses", []);
  return Array.isArray(data) ? data : [];
}

function saveMiscExpenses(list) {
  localStorage.setItem("payroll_misc_expenses", JSON.stringify(list));
}

function apiCreateMiscExpense(item) {
  apiRequest("POST", "/misc-expenses", item);
}

function apiDeleteMiscExpense(id) {
  apiRequest("DELETE", "/misc-expenses/" + encodeURIComponent(id));
}

function calcMonthMiscExpense(labourId, month) {
  return getMiscExpenses()
    .filter(function (m) { return m.labourId === labourId && m.date && m.date.indexOf(month) === 0; })
    .reduce(function (sum, m) { return sum + (Number(m.amount) || 0); }, 0);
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
