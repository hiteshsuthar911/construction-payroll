/**
 * supervisor.js
 * Advanced Supervisor Portal Logic for Construction Payroll System
 * Shift Rules: Half Day = 4 hrs (0.5 day), Full Day = 8 hrs (1.0 day), 1.5 Day = 12 hrs (1.5 day)
 * Depends on: js/storage.js
 */

// ─── CREDENTIALS ──────────────────────────────────────────────────────────────
var SUP_USER = "supervisor";
var SUP_PASS = "super123";

// ─── LOGIN / LOGOUT ───────────────────────────────────────────────────────────
function showSupDashboard() {
  document.getElementById("loginSection").style.display = "none";
  document.getElementById("supDashboard").style.display = "block";
  if (typeof seedPresetLaboursIfEmpty === "function") {
    seedPresetLaboursIfEmpty();
  }
  var today = todayString();
  var month = thisMonthString();
  document.getElementById("hajzriDate").value = today;
  document.getElementById("attMonth").value   = month;
  document.getElementById("wageMonth").value  = month;
  document.getElementById("sumMonth").value   = month;
  try {
    populateWageDropdown();
    showTab("hajzri");
    loadHajzri();
  } catch (e) { console.error(e); }
  syncFromBackend(function () {
    try {
      populateWageDropdown();
      if (!hajzriDirty) {
        loadHajzri();
      }
      var attPane = document.getElementById("tab_attendance");
      if (attPane && attPane.style.display === "block") loadAttendanceSheet();
      var sumPane = document.getElementById("tab_summary");
      if (sumPane && sumPane.style.display === "block") loadMonthlySummary();
    } catch (e) { console.error(e); }
  });
}

function supLogin() {
  var user = document.getElementById("supUser").value.trim().toLowerCase();
  var pass = document.getElementById("supPass").value.trim();
  if (user === SUP_USER && pass === SUP_PASS) {
    sessionStorage.setItem("supLoggedIn", "true");
    showSupDashboard();
  } else {
    document.getElementById("loginError").innerText = "Invalid username or password.";
  }
}

function supLogout() {
  sessionStorage.removeItem("supLoggedIn");
  document.getElementById("loginSection").style.display = "flex";
  document.getElementById("supDashboard").style.display = "none";
  document.getElementById("supUser").value = "";
  document.getElementById("supPass").value = "";
  document.getElementById("loginError").innerText = "";
}

window.addEventListener("DOMContentLoaded", function () {
  if (sessionStorage.getItem("supLoggedIn") === "true") {
    showSupDashboard();
  }
});

// ─── TAB NAVIGATION ───────────────────────────────────────────────────────────
var TABS = ["hajzri", "attendance", "wages", "summary"];

function showTab(name) {
  if (name !== "hajzri" && hajzriAutoSaveTimer) {
    saveHajzri(true);
  }
  TABS.forEach(function (t) {
    var pane = document.getElementById("tab_" + t);
    if (pane) pane.style.display = (t === name) ? "block" : "none";
    var navBtn = document.getElementById("nav_tab_" + t);
    if (navBtn) {
      if (t === name) navBtn.classList.add("active");
      else navBtn.classList.remove("active");
    }
  });
  if (name === "attendance") {
    var attMonth = document.getElementById("attMonth");
    if (attMonth && attMonth.value && getActiveLabours().length > 0) {
      loadAttendanceSheet();
    }
    syncFromBackend(function () {
      if (attMonth && attMonth.value && getActiveLabours().length > 0) {
        loadAttendanceSheet();
      }
    });
  } else if (name === "summary") {
    var sumMonth = document.getElementById("sumMonth");
    if (sumMonth && sumMonth.value && getActiveLabours().length > 0) {
      loadMonthlySummary();
    }
    syncFromBackend(function () {
      if (sumMonth && sumMonth.value && getActiveLabours().length > 0) {
        loadMonthlySummary();
      }
    });
  } else if (name === "wages") {
    syncFromBackend(function () {
      populateWageDropdown();
    });
  }
}

// ─── SHIFT HELPERS ────────────────────────────────────────────────────────────
// dailyWage is the 12-hour rate: hourly = dailyWage / 12
function getShiftDetails(shift, wage12hr, otHours) {
  var hrRate = getHourlyRate(wage12hr);
  var dayValue = 0, baseHours = 0, status = "Absent";
  if (shift === "Half Day") {
    dayValue = 0.5; baseHours = 4; status = "Present";
  } else if (shift === "Full Day") {
    dayValue = 1; baseHours = 8; status = "Present";
  } else if (shift === "1.5 Day") {
    dayValue = 1.5; baseHours = 12; status = "Present";
  }
  var ot       = (status === "Present") ? (Number(otHours) || 0) : 0;
  var baseWage = Math.round(hrRate * baseHours * 100) / 100;
  var otWage   = Math.round(hrRate * ot * 100) / 100;
  return {
    shift: shift,
    status: status,
    halfDay: (shift === "Half Day"),
    dayValue: dayValue,
    baseHours: baseHours,
    otHours: ot,
    totalHours: baseHours + ot,
    baseWage: baseWage,
    otWage: otWage,
    totalWage: Math.round((baseWage + otWage) * 100) / 100
  };
}

// ==============================================================================
// ─── 1. DAILY HAJZRI (ATTENDANCE & OVERTIME) ──────────────────────────────────
// ==============================================================================

var hajzriDirty = false;
var hajzriAutoSaveTimer = null;

function scheduleAutoSaveHajzri() {
  hajzriDirty = true;
  if (hajzriAutoSaveTimer) clearTimeout(hajzriAutoSaveTimer);
  hajzriAutoSaveTimer = setTimeout(function () {
    saveHajzri(true);
  }, 300);
}

function loadHajzri() {
  hajzriDirty = false;
  var date      = document.getElementById("hajzriDate").value;
  var labours   = getActiveLabours();
  var statusDiv = document.getElementById("hajzriStatus");
  var wrapper   = document.getElementById("hajzriTableWrapper");

  if (!date) {
    statusDiv.innerHTML = "<p>Please select a date.</p>";
    wrapper.style.display = "none";
    return;
  }
  if (labours.length === 0) {
    statusDiv.innerHTML = "<p>&#9888; No active labours found. Please add labours from Admin Portal first.</p>";
    wrapper.style.display = "none";
    return;
  }

  statusDiv.innerHTML = "";
  document.getElementById("displayDate").innerText = formatDateDisplay(date);
  wrapper.style.display = "block";

  var attendance = getAttendance();
  var dayData    = attendance[date] || {};

  var tbody = document.getElementById("hajzriBody");
  tbody.innerHTML = labours.map(function (l, i) {
    var rec = dayData[l.id];
    var resolved = rec
      ? resolveAttendanceRecord(rec, l.dailyWage)
      : getShiftDetails("Full Day", l.dailyWage, 0);
    var note = rec ? (rec.note || "") : "";
    var safeNote = String(note).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
    var hrRate = getHourlyRate(l.dailyWage);
    var rate8h = getEightHourRate(l.dailyWage);

    var isChecked = (resolved.shift !== "Absent");

    return '<tr id="row_hajzri_' + l.id + '" data-name="' + l.name.toLowerCase() + '" data-type="' + l.type + '">' +
      '<td align="center">' +
        '<input type="checkbox" class="hajzri-select" value="' + l.id + '"' + (isChecked ? ' checked' : '') + ' onchange="onHajzriCheckboxChange(\'' + l.id + '\', this.checked)"/>' +
      '</td>' +
      '<td>' + (i + 1) + '</td>' +
      '<td><b>' + l.name + '</b><br/><small>ID: ' + l.id + '</small></td>' +
      '<td>' + l.type + '</td>' +
      '<td>&#8377;' + l.dailyWage + ' <small>(12h)</small><br/><small>8h: &#8377;' + rate8h.toFixed(2) + ' | &#8377;' + hrRate.toFixed(2) + '/hr</small></td>' +
      '<td>' +
        '<select id="att_shift_' + l.id + '" onchange="onHajzriFieldChange(\'' + l.id + '\')">' +
          '<option value="Full Day"' + (resolved.shift === "Full Day" ? " selected" : "") + '>Full Day (8 hrs)</option>' +
          '<option value="Half Day"' + (resolved.shift === "Half Day" ? " selected" : "") + '>Half Day (4 hrs)</option>' +
          '<option value="1.5 Day"'  + (resolved.shift === "1.5 Day"  ? " selected" : "") + '>1.5 Day (12 hrs)</option>' +
          '<option value="Absent"'   + (resolved.shift === "Absent"   ? " selected" : "") + '>Absent (0 hrs)</option>' +
        '</select>' +
      '</td>' +
      '<td>' +
        '<input type="number" id="att_ot_' + l.id + '" value="' + resolved.otHours + '" min="0" max="16" step="0.5" style="width:60px;" oninput="onHajzriFieldChange(\'' + l.id + '\')"/> hrs' +
      '</td>' +
      '<td align="center">' +
        '<b><span id="att_total_hrs_' + l.id + '">' + resolved.totalHours + '</span> hrs</b>' +
      '</td>' +
      '<td>' +
        '<b>&#8377;<span id="att_est_wage_' + l.id + '">' + resolved.totalWage + '</span></b>' +
      '</td>' +
      '<td>' +
        '<input type="text" id="att_note_' + l.id + '" value="' + safeNote + '" placeholder="site / work details" oninput="scheduleAutoSaveHajzri()"/>' +
      '</td>' +
    '</tr>';
  }).join("");

  updateHajzriSelectionCount();
  recalculateHajzriSummaryStats();
}

function onHajzriCheckboxChange(labourId, isChecked) {
  var sel = document.getElementById("att_shift_" + labourId);
  if (sel) {
    if (!isChecked) {
      sel.value = "Absent";
      onHajzriFieldChange(labourId);
    } else if (sel.value === "Absent") {
      sel.value = "Full Day";
      onHajzriFieldChange(labourId);
    }
  }
  updateHajzriSelectionCount();
}

function onHajzriFieldChange(labourId, skipAutoSave) {
  var l = getLabourById(labourId);
  if (!l) return;

  var shiftEl  = document.getElementById("att_shift_" + labourId);
  var otEl     = document.getElementById("att_ot_"    + labourId);
  var hrsSpan  = document.getElementById("att_total_hrs_" + labourId);
  var wageSpan = document.getElementById("att_est_wage_"  + labourId);

  var shift   = shiftEl ? shiftEl.value : "Absent";
  var otHours = otEl ? (Number(otEl.value) || 0) : 0;
  var d = getShiftDetails(shift, l.dailyWage, otHours);

  var row = document.getElementById("row_hajzri_" + labourId);
  var cb = row ? row.querySelector(".hajzri-select") : null;
  if (cb) cb.checked = (shift !== "Absent");

  if (hrsSpan)  hrsSpan.innerText  = d.totalHours;
  if (wageSpan) wageSpan.innerText = d.totalWage;
  recalculateHajzriSummaryStats();
  if (!skipAutoSave) {
    updateHajzriSelectionCount();
    scheduleAutoSaveHajzri();
  }
}

function recalculateHajzriSummaryStats() {
  var labours = getActiveLabours();
  var full = 0, half = 0, oneHalf = 0, absent = 0, totalHours = 0, wageBill = 0;

  labours.forEach(function (l) {
    var shiftEl = document.getElementById("att_shift_" + l.id);
    var otEl    = document.getElementById("att_ot_"    + l.id);
    if (shiftEl) {
      var d = getShiftDetails(shiftEl.value, l.dailyWage, otEl ? otEl.value : 0);
      if (d.shift === "Full Day")     full++;
      else if (d.shift === "Half Day") half++;
      else if (d.shift === "1.5 Day")  oneHalf++;
      else                             absent++;

      totalHours += d.totalHours;
      wageBill   += d.totalWage;
    }
  });

  document.getElementById("statTotal").innerText      = labours.length;
  document.getElementById("statPresent").innerText    = full;
  document.getElementById("statHalf").innerText       = half;
  document.getElementById("statOneHalf").innerText    = oneHalf;
  document.getElementById("statAbsent").innerText     = absent;
  document.getElementById("statTotalHours").innerText = Math.round(totalHours * 10) / 10;
  document.getElementById("statWageBill").innerText   = Math.round(wageBill);
}

// ─── HAJZRI SEARCH & FILTERS ──────────────────────────────────────────────────
function filterHajzriRows() {
  var search = (document.getElementById("hajzriSearch").value || "").trim().toLowerCase();
  var filter = document.getElementById("hajzriFilterType").value;
  var rows   = document.querySelectorAll("#hajzriBody tr");

  rows.forEach(function (tr) {
    var name = tr.getAttribute("data-name") || "";
    var type = tr.getAttribute("data-type") || "";
    var matchName = !search || name.indexOf(search) !== -1;
    var matchType = (filter === "All") || (type === filter);
    tr.style.display = (matchName && matchType) ? "" : "none";
  });
  updateHajzriSelectionCount();
}

function resetHajzriFilters() {
  document.getElementById("hajzriSearch").value = "";
  document.getElementById("hajzriFilterType").value = "All";
  filterHajzriRows();
}

// ─── HAJZRI CHECKBOX SELECTION & BULK ACTIONS ──────────────────────────────────
function updateHajzriSelectionCount() {
  var allVisible = [];
  var checkedVisible = [];
  document.querySelectorAll(".hajzri-select").forEach(function (cb) {
    var tr = cb.closest("tr");
    if (!tr || tr.style.display !== "none") {
      allVisible.push(cb);
      if (cb.checked) checkedVisible.push(cb);
    }
  });
  var countEl = document.getElementById("selectedCount");
  if (countEl) countEl.innerText = checkedVisible.length;
  var selectAllCb = document.getElementById("selectAllCheckbox");
  if (selectAllCb) {
    selectAllCb.checked = (allVisible.length > 0 && checkedVisible.length === allVisible.length);
  }
}

function toggleSelectAllCheckbox(isChecked) {
  var changed = false;
  document.querySelectorAll(".hajzri-select").forEach(function (cb) {
    var tr = cb.closest("tr");
    if (tr && tr.style.display !== "none") {
      cb.checked = isChecked;
      var sel = document.getElementById("att_shift_" + cb.value);
      if (sel) {
        if (!isChecked && sel.value !== "Absent") {
          sel.value = "Absent";
          onHajzriFieldChange(cb.value, true);
          changed = true;
        } else if (isChecked && sel.value === "Absent") {
          sel.value = "Full Day";
          onHajzriFieldChange(cb.value, true);
          changed = true;
        }
      }
    }
  });
  updateHajzriSelectionCount();
  if (changed) {
    scheduleAutoSaveHajzri();
  }
}

function selectAllHajzri(bool) {
  document.getElementById("selectAllCheckbox").checked = bool;
  toggleSelectAllCheckbox(bool);
}

function getSelectedHajzriIds() {
  var ids = [];
  document.querySelectorAll(".hajzri-select:checked").forEach(function (cb) {
    ids.push(cb.value);
  });
  return ids;
}

function bulkSetShift(shift) {
  var ids = getSelectedHajzriIds();
  if (ids.length === 0) {
    showNotification("Please select at least one labour using checkboxes.", "error");
    return;
  }
  ids.forEach(function (id) {
    var sel = document.getElementById("att_shift_" + id);
    if (sel) {
      sel.value = shift;
      onHajzriFieldChange(id, true);
    }
  });
  scheduleAutoSaveHajzri();
  showNotification("Updated " + ids.length + " labours to " + shift, "info");
}

function markAllShift(shift) {
  getActiveLabours().forEach(function (l) {
    var sel = document.getElementById("att_shift_" + l.id);
    if (sel) {
      sel.value = shift;
      onHajzriFieldChange(l.id, true);
    }
  });
  scheduleAutoSaveHajzri();
  showNotification("Marked all labours as " + shift, "info");
}

function bulkSetOtPrompt() {
  var ids = getSelectedHajzriIds();
  if (ids.length === 0) {
    alert("Please select at least one labour using the checkboxes.");
    return;
  }
  var input = prompt("Enter Extra Overtime (OT) hours for selected " + ids.length + " labours:", "2");
  if (input === null) return;
  var ot = Number(input);
  if (isNaN(ot) || ot < 0) {
    alert("Please enter a valid number of hours.");
    return;
  }
  ids.forEach(function (id) {
    var otEl = document.getElementById("att_ot_" + id);
    if (otEl) {
      otEl.value = ot;
      onHajzriFieldChange(id, true);
    }
  });
  scheduleAutoSaveHajzri();
}

// ─── SAVE HAJZRI ──────────────────────────────────────────────────────────────
function saveHajzri(silent) {
  if (hajzriAutoSaveTimer) {
    clearTimeout(hajzriAutoSaveTimer);
    hajzriAutoSaveTimer = null;
  }
  var date    = document.getElementById("hajzriDate").value;
  var labours = getActiveLabours();
  var msg     = document.getElementById("hajzriMsg");

  if (!date) {
    if (!silent && msg) {
      msg.innerText = "ERROR: No date selected.";
      msg.style.color = "red";
    }
    return;
  }

  var attendance = getAttendance();
  attendance[date] = attendance[date] || {};

  labours.forEach(function (l) {
    var shiftEl = document.getElementById("att_shift_" + l.id);
    var otEl    = document.getElementById("att_ot_"    + l.id);
    var noteEl  = document.getElementById("att_note_"  + l.id);

    if (shiftEl) {
      var d = getShiftDetails(shiftEl.value, l.dailyWage, otEl ? otEl.value : 0);
      var note = noteEl ? noteEl.value.trim() : "";

      attendance[date][l.id] = {
        status:      d.status,
        shift:       d.shift,
        dayValue:    d.dayValue,
        hoursWorked: d.baseHours,
        halfDay:     d.halfDay,
        otHours:     d.otHours,
        otWage:      d.otWage,
        wageEarned:  d.totalWage,
        note:        note
      };
    }
  });

  saveAttendance(attendance);
  apiSaveAttendanceDay(date, attendance[date]);
  hajzriDirty = false;
  if (msg) {
    msg.innerText = (silent ? "Auto-saved for " : "SUCCESS: Hajzri saved for ") + formatDateDisplay(date) + "!";
    msg.style.color = "green";
  }
  if (!silent) {
    showNotification("Hajzri saved for " + formatDateDisplay(date), "success");
  }
  recalculateHajzriSummaryStats();
}

// ==============================================================================
// ─── 2. ATTENDANCE SHEET (MONTHLY CALENDAR VIEW & PRINTING) ───────────────────
// ==============================================================================

function getShiftSymbol(rec) {
  if (!rec) return "-";
  var r = resolveAttendanceRecord(rec, 0);
  if (r.shift === "Half Day") return "H";
  if (r.shift === "Full Day") return "P";
  if (r.shift === "1.5 Day")  return "1.5";
  return "A";
}

function loadAttendanceSheet() {
  var month = document.getElementById("attMonth").value;
  if (!month) { alert("Please select a month."); return; }

  var labours = getActiveLabours();
  if (labours.length === 0) { alert("No active labours found. Add labours in Admin Portal."); return; }

  var parts     = month.split("-");
  var year      = Number(parts[0]);
  var mon       = Number(parts[1]);
  var totalDays = daysInMonth(year, mon);
  var days      = [];
  for (var d = 1; d <= totalDays; d++) days.push(d);

  var headHtml = '<tr>' +
    '<th width="30"><input type="checkbox" id="selectAllAttCb" onchange="toggleSelectAllAttCheckbox(this.checked)"/></th>' +
    '<th>Labour Name</th><th>Type</th><th>Daily Wage</th>';

  days.forEach(function (d) {
    var dayOfWeek = DAYS_SHORT[new Date(year, mon - 1, d).getDay()];
    headHtml += '<th>' + d + '<br/><small>' + dayOfWeek + '</small></th>';
  });

  headHtml += '<th>Full (8h)</th><th>Half (4h)</th><th>1.5D (12h)</th><th>Equiv. Days</th><th>Total Hrs</th><th>Gross (&#8377;)</th><th>Print</th></tr>';
  document.getElementById("attSheetHead").innerHTML = headHtml;

  var attendance = getAttendance();
  var bodyHtml   = "";

  labours.forEach(function (l) {
    var pCount = 0, hCount = 0, ohCount = 0, equivDays = 0, totalHrs = 0, gross = 0;
    var cells = "";

    days.forEach(function (d) {
      var dateStr = month + "-" + String(d).padStart(2, "0");
      var rec     = attendance[dateStr] && attendance[dateStr][l.id];
      var symbol  = "-";
      if (rec) {
        var r = resolveAttendanceRecord(rec, l.dailyWage);
        symbol = getShiftSymbol(rec);
        if (r.shift === "Full Day")      pCount++;
        else if (r.shift === "Half Day") hCount++;
        else if (r.shift === "1.5 Day")  ohCount++;
        equivDays += r.dayValue;
        totalHrs  += r.totalHours;
        gross     += r.totalWage;
      }
      cells += '<td align="center">' + symbol + '</td>';
    });

    bodyHtml += '<tr id="att_row_' + l.id + '" data-name="' + l.name.toLowerCase() + '" data-type="' + l.type + '">' +
      '<td align="center"><input type="checkbox" class="att-row-select" value="' + l.id + '" onchange="updateAttSelectedCount()"/></td>' +
      '<td><b>' + l.name + '</b><br/><small>ID: ' + l.id + '</small></td>' +
      '<td>' + l.type + '</td>' +
      '<td>&#8377;' + l.dailyWage + '</td>' +
      cells +
      '<td align="center"><b>' + pCount + '</b></td>' +
      '<td align="center"><b>' + hCount + '</b></td>' +
      '<td align="center"><b>' + ohCount + '</b></td>' +
      '<td align="center"><b>' + (Math.round(equivDays * 10) / 10) + '</b></td>' +
      '<td align="center"><b>' + (Math.round(totalHrs * 10) / 10) + '</b></td>' +
      '<td><b>&#8377;' + Math.round(gross) + '</b></td>' +
      '<td><button onclick="printAttendanceSheet(\'single\', \'' + l.id + '\')">&#128438; Print</button></td>' +
    '</tr>';
  });

  document.getElementById("attSheetBody").innerHTML = bodyHtml;
  document.getElementById("attendanceSheetWrapper").style.display = "block";
  updateAttSelectedCount();
}

function filterAttSheetRows() {
  var search = (document.getElementById("attSearch").value || "").trim().toLowerCase();
  var filter = document.getElementById("attFilterType").value;
  var rows   = document.querySelectorAll("#attSheetBody tr");

  rows.forEach(function (tr) {
    var name = tr.getAttribute("data-name") || "";
    var type = tr.getAttribute("data-type") || "";
    var matchName = !search || name.indexOf(search) !== -1;
    var matchType = (filter === "All") || (type === filter);
    tr.style.display = (matchName && matchType) ? "" : "none";
  });
  updateAttSelectedCount();
}

function resetAttSheetFilter() {
  document.getElementById("attSearch").value = "";
  document.getElementById("attFilterType").value = "All";
  filterAttSheetRows();
}

function updateAttSelectedCount() {
  var checked = document.querySelectorAll(".att-row-select:checked");
  var el = document.getElementById("attSelectedCount");
  if (el) el.innerText = checked.length;
}

function toggleSelectAllAttCheckbox(isChecked) {
  document.querySelectorAll(".att-row-select").forEach(function (cb) {
    var tr = cb.closest("tr");
    if (tr && tr.style.display !== "none") {
      cb.checked = isChecked;
    }
  });
  updateAttSelectedCount();
}

function selectAllAttRows(bool) {
  var headCb = document.getElementById("selectAllAttCb");
  if (headCb) headCb.checked = bool;
  toggleSelectAllAttCheckbox(bool);
}

// ─── ATTENDANCE SHEET PRINTING (SINGLE, SELECTED, ALL) ────────────────────────
function printAttendanceSheet(mode, singleId) {
  var month = document.getElementById("attMonth").value;
  if (!month) { alert("Please select a month first."); return; }

  var labours = getActiveLabours();
  var targetLabours = [];

  if (mode === "single" && singleId) {
    var l = getLabourById(singleId);
    if (!l) { alert("Labour not found."); return; }
    targetLabours = [l];
  } else if (mode === "selected") {
    var checkedIds = [];
    document.querySelectorAll(".att-row-select:checked").forEach(function (cb) {
      checkedIds.push(cb.value);
    });
    if (checkedIds.length === 0) {
      alert("Please select at least one labour using checkboxes.");
      return;
    }
    targetLabours = labours.filter(function (l) { return checkedIds.indexOf(l.id) !== -1; });
  } else {
    targetLabours = labours;
  }

  if (targetLabours.length === 0) {
    alert("No labours to print.");
    return;
  }

  var parts      = month.split("-");
  var year       = Number(parts[0]);
  var mon        = Number(parts[1]);
  var totalDays  = daysInMonth(year, mon);
  var attendance = getAttendance();
  var advances   = getAdvances();
  var monthNames = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  var monthLabel = (monthNames[mon - 1] || month) + " " + year;

  var printWin = window.open("", "_blank");
  if (!printWin) { alert("Popup blocked! Please allow popups to print."); return; }

  var titleText = (targetLabours.length === 1)
    ? "Workman's Attendance Card - " + targetLabours[0].name + " (" + month + ")"
    : "Workman's Attendance Cards (" + month + ")";

  function escHtml(str) {
    return String(str || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function getCardMark(rec) {
    if (!rec) return { i: "", ii: "", remark: "" };
    var r = resolveAttendanceRecord(rec, 0);
    var remParts = [];
    if (r.otHours > 0) remParts.push("OT " + r.otHours + "h");
    if (r.note && r.note !== "-") remParts.push(r.note);
    var rem = escHtml(remParts.join(" | "));
    if (r.shift === "Full Day") return { i: "P", ii: "P", remark: rem };
    if (r.shift === "Half Day") return { i: "P", ii: "A", remark: rem };
    if (r.shift === "1.5 Day")  return { i: "P", ii: "1.5", remark: rem };
    return { i: "A", ii: "A", remark: rem };
  }

  var cardsHtml = targetLabours.map(function (l, idx) {
    var equivDays = 0, gross = 0;
    var advByDate = {};
    var monthAdvance = 0;
    advances.forEach(function (a) {
      if (a.labourId === l.id && String(a.date || "").indexOf(month) === 0) {
        var amt = Number(a.amount) || 0;
        monthAdvance += amt;
        advByDate[a.date] = (advByDate[a.date] || 0) + amt;
      }
    });

    for (var d = 1; d <= totalDays; d++) {
      var dateStr = month + "-" + String(d).padStart(2, "0");
      var rec = attendance[dateStr] && attendance[dateStr][l.id];
      if (rec) {
        var r = resolveAttendanceRecord(rec, l.dailyWage);
        equivDays += r.dayValue;
        gross += r.totalWage;
      }
    }

    var equivRounded = Math.round(equivDays * 10) / 10;
    var rate8h = Math.round(getEightHourRate(l.dailyWage) * 100) / 100;
    var totalAmt = Math.round(gross);
    var advRounded = Math.round(monthAdvance);
    var balPayable = totalAmt - advRounded;

    function buildHalfTable(startDay, endDay) {
      var rows = "";
      for (var d = startDay; d <= endDay; d++) {
        if (d > totalDays) {
          rows += '<tr><td class="c-date">' + d + '</td><td></td><td></td><td></td><td></td></tr>';
        } else {
          var ds = month + "-" + String(d).padStart(2, "0");
          var rec = attendance[ds] && attendance[ds][l.id];
          var mark = getCardMark(rec);
          var advCell = advByDate[ds] ? ('&#8377;' + advByDate[ds]) : '';
          rows += '<tr>' +
            '<td class="c-date">' + d + '</td>' +
            '<td class="c-mark">' + mark.i + '</td>' +
            '<td class="c-mark">' + mark.ii + '</td>' +
            '<td class="c-adv">' + advCell + '</td>' +
            '<td class="c-rem">' + mark.remark + '</td>' +
          '</tr>';
        }
      }
      return '<table class="reg-table">' +
        '<thead>' +
          '<tr><th rowspan="2" style="width:28px;">Date</th><th colspan="2">Present or Absent</th><th rowspan="2" style="width:52px;">Advance</th><th rowspan="2">Remarks</th></tr>' +
          '<tr><th style="width:26px;">I</th><th style="width:26px;">II</th></tr>' +
        '</thead>' +
        '<tbody>' + rows + '</tbody>' +
      '</table>';
    }

    var pageBreak = (idx < targetLabours.length - 1) ? ' page-break' : '';
    return '<div class="card-sheet' + pageBreak + '">' +
      '<div class="card-top">' +
        '<div class="top-left">' +
          '<div class="line-row"><span class="lbl">Total Days</span><span class="val">' + totalDays + '</span></div>' +
          '<div class="line-row"><span class="lbl">Present Days</span><span class="val">' + equivRounded + '</span></div>' +
          '<div class="line-row"><span class="lbl">Rate Rs.</span><span class="val">' + rate8h + '</span><span class="lbl-sm">P.</span><span class="val-sm">00</span></div>' +
          '<div class="line-row"><span class="lbl">Total Amt. Rs.</span><span class="val">' + totalAmt + '</span><span class="lbl-sm">P.</span><span class="val-sm">00</span></div>' +
          '<div class="line-row"><span class="lbl">Advance Rs.</span><span class="val">' + advRounded + '</span></div>' +
          '<div class="line-row"><span class="lbl">Deduction Rs.</span><span class="val">0</span></div>' +
          '<div class="line-row"><span class="lbl">Total Ded. Rs.</span><span class="val">' + advRounded + '</span></div>' +
          '<div class="line-row"><span class="lbl">Bal. Payable Rs.</span><span class="val"><b>' + balPayable + '</b></span><span class="lbl-sm">P.</span><span class="val-sm">00</span></div>' +
          '<div class="line-row"><span class="lbl">Paid Date</span><span class="val">&nbsp;</span></div>' +
          '<div class="line-row"><span class="lbl">Sign.</span><span class="val">&nbsp;</span></div>' +
        '</div>' +
        '<div class="top-right">' +
          '<div class="card-title">WORKMAN\'S<br/>ATTENDANCE<br/>CARD</div>' +
          '<div class="line-row"><span class="lbl">Name of the Factory</span><span class="val">MTS DECOR / Site</span></div>' +
          '<div class="line-row"><span class="lbl">Card No.</span><span class="val">' + escHtml(l.id) + '</span></div>' +
          '<div class="line-row"><span class="lbl">Name</span><span class="val"><b>' + escHtml(l.name) + '</b></span></div>' +
          '<div class="line-row"><span class="lbl">Category</span><span class="val">' + escHtml(l.type) + '</span><span class="lbl-sm">Ph.</span><span class="val">' + escHtml(l.phone || "-") + '</span></div>' +
          '<div class="line-row"><span class="lbl">For the month of</span><span class="val"><b>' + escHtml(monthLabel) + '</b></span></div>' +
          '<div class="line-row"><span class="lbl">Wages at the rate of Rs.</span><span class="val">&#8377;' + rate8h + ' (8h) / &#8377;' + l.dailyWage + ' (12h)</span></div>' +
        '</div>' +
      '</div>' +
      '<div class="card-bottom">' +
        '<div class="half-col">' + buildHalfTable(1, 16) + '</div>' +
        '<div class="half-col">' + buildHalfTable(17, 31) + '</div>' +
      '</div>' +
    '</div>';
  }).join("");

  printWin.document.write('<!DOCTYPE html><html><head><title>' + escHtml(titleText) + '</title>');
  printWin.document.write('<style>' +
    '@page{size:A4 portrait;margin:8mm;}' +
    '*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact;}' +
    'body{font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#111;margin:0;padding:0;}' +
    '.card-sheet{width:100%;max-width:760px;margin:0 auto 12px;}' +
    '.page-break{page-break-after:always;}' +
    '.card-top{display:flex;border:2px solid #111;background:#f8c8d8;margin-bottom:14px;}' +
    '.top-left,.top-right{flex:1;padding:12px 14px;}' +
    '.top-left{border-right:2px solid #111;}' +
    '.card-title{text-align:center;font-size:15px;font-weight:800;letter-spacing:0.6px;line-height:1.25;margin-bottom:12px;}' +
    '.line-row{display:flex;align-items:flex-end;margin-bottom:8px;font-size:11px;gap:6px;}' +
    '.lbl{font-weight:700;white-space:nowrap;}' +
    '.lbl-sm{font-weight:700;white-space:nowrap;margin-left:4px;}' +
    '.val{flex:1;border-bottom:1px solid #111;padding:0 4px 1px;min-height:15px;}' +
    '.val-sm{width:32px;border-bottom:1px solid #111;padding:0 4px 1px;text-align:center;min-height:15px;}' +
    '.card-bottom{display:flex;border:2px solid #111;background:#f8c8d8;padding:10px;gap:12px;}' +
    '.half-col{flex:1;}' +
    '.reg-table{width:100%;border-collapse:collapse;font-size:10px;background:#f8c8d8;}' +
    '.reg-table th,.reg-table td{border:1px solid #111;padding:3px 4px;text-align:center;height:19px;}' +
    '.reg-table th{font-weight:700;font-size:9.5px;}' +
    '.c-date{font-weight:700;}' +
    '.c-mark{font-weight:700;}' +
    '.c-adv{text-align:right;}' +
    '.c-rem{text-align:left;font-size:9px;}' +
  '</style>');
  printWin.document.write('</head><body>');
  printWin.document.write(cardsHtml);
  printWin.document.write('</body></html>');
  printWin.document.close();
  printWin.focus();
  setTimeout(function () {
    printWin.print();
  }, 300);
}

// ==============================================================================
// ─── 3. DETAILED INDIVIDUAL WAGE REPORT ───────────────────────────────────────
// ==============================================================================

var currentWageReportLabour = null;
var currentWageReportMonth  = null;

function populateWageDropdown() {
  var labours = getActiveLabours();
  var opts = labours.map(function (l) {
    return '<option value="' + l.id + '">' + l.name + ' (' + l.type + ')</option>';
  }).join("");
  document.getElementById("wageLabour").innerHTML = '<option value="">-- Select Labour --</option>' + opts;
}

function loadWageReport() {
  var labourId = document.getElementById("wageLabour").value;
  var month    = document.getElementById("wageMonth").value;

  if (!labourId) { alert("Please select a labour."); return; }
  if (!month)    { alert("Please select a month.");   return; }

  var l = getLabourById(labourId);
  if (!l) { alert("Labour not found."); return; }

  currentWageReportLabour = l;
  currentWageReportMonth  = month;

  var parts      = month.split("-");
  var year       = Number(parts[0]);
  var mon        = Number(parts[1]);
  var totalDays  = daysInMonth(year, mon);
  var attendance = getAttendance();
  var hrRate     = getHourlyRate(l.dailyWage);

  var pCount = 0, hCount = 0, ohCount = 0, aCount = 0;
  var equivDays = 0, totalBaseHrs = 0, totalOtHrs = 0;
  var regGross = 0, otGross = 0;
  var dayRows = "";

  for (var d = 1; d <= totalDays; d++) {
    var dateStr = month + "-" + String(d).padStart(2, "0");
    var rec     = attendance[dateStr] && attendance[dateStr][labourId];
    var r       = resolveAttendanceRecord(rec, l.dailyWage);

    if (rec) {
      if (r.shift === "Full Day")      pCount++;
      else if (r.shift === "Half Day") hCount++;
      else if (r.shift === "1.5 Day")  ohCount++;
      else                             aCount++;

      equivDays    += r.dayValue;
      totalBaseHrs += r.baseHours;
      totalOtHrs   += r.otHours;
      regGross     += r.baseWage;
      otGross      += r.otWage;
    }

    var dayName = DAYS_FULL[new Date(year, mon - 1, d).getDay()];
    dayRows += '<tr>' +
      '<td>' + dateStr + '</td>' +
      '<td>' + dayName + '</td>' +
      '<td>' + r.shift + '</td>' +
      '<td>' + (r.baseHours > 0 ? r.baseHours + ' hrs' : "-") + '</td>' +
      '<td>' + (r.otHours > 0 ? r.otHours + ' hrs' : "-") + '</td>' +
      '<td>' + (r.totalHours > 0 ? '<b>' + r.totalHours + ' hrs</b>' : "-") + '</td>' +
      '<td>' + (r.baseWage > 0 ? '&#8377;' + r.baseWage : "-") + '</td>' +
      '<td>' + (r.otWage > 0 ? '&#8377;' + r.otWage : "-") + '</td>' +
      '<td>' + (r.totalWage > 0 ? '<b>&#8377;' + r.totalWage + '</b>' : "-") + '</td>' +
      '<td>' + r.note + '</td>' +
    '</tr>';
  }

  var totalGross = regGross + otGross;
  var advance    = calcMonthAdvance(labourId, month);
  var netPayable = totalGross - advance;
  var totalHrs   = totalBaseHrs + totalOtHrs;

  document.getElementById("wr_id").innerText         = l.id;
  document.getElementById("wr_name").innerText       = l.name;
  document.getElementById("wr_type").innerText       = l.type;
  document.getElementById("wr_mobile").innerText     = l.mobile || "N/A";
  document.getElementById("wr_daily").innerText      = "\u20B9" + l.dailyWage + " (8 hrs)";
  document.getElementById("wr_otRate").innerText     = "\u20B9" + hrRate + "/hour";
  document.getElementById("wr_totalDays").innerText  = totalDays;
  document.getElementById("wr_present").innerText    = pCount;
  document.getElementById("wr_half").innerText       = hCount;
  document.getElementById("wr_oneHalf").innerText    = ohCount;
  document.getElementById("wr_equivDays").innerText  = equivDays + " days";
  document.getElementById("wr_absent").innerText     = aCount;
  document.getElementById("wr_totalHours").innerText = totalHrs + " hours";
  document.getElementById("wr_otHours").innerText    = totalOtHrs + " hours";
  document.getElementById("wr_otGross").innerText    = "\u20B9" + otGross;
  document.getElementById("wr_regGross").innerText   = "\u20B9" + regGross;
  document.getElementById("wr_gross").innerText      = "\u20B9" + totalGross;
  document.getElementById("wr_advance").innerText    = "\u20B9" + advance;
  document.getElementById("wr_net").innerText        = "\u20B9" + netPayable;

  document.getElementById("dayWiseBody").innerHTML = dayRows;
  document.getElementById("dayWiseFoot").innerHTML = '<tr>' +
    '<td colspan="3"><b>TOTALS (' + equivDays + ' Equiv. Days):</b></td>' +
    '<td><b>' + totalBaseHrs + ' hrs</b></td>' +
    '<td><b>' + totalOtHrs + ' hrs</b></td>' +
    '<td><b>' + totalHrs + ' hrs</b></td>' +
    '<td><b>&#8377;' + regGross + '</b></td>' +
    '<td><b>&#8377;' + otGross + '</b></td>' +
    '<td><b>&#8377;' + totalGross + '</b></td>' +
    '<td></td>' +
  '</tr>';

  document.getElementById("wageReportTitle").innerText = "Detailed Wage Slip: " + l.name + " (" + l.type + ") — " + month;
  document.getElementById("wageReportWrapper").style.display = "block";
}

// ─── PRINT INDIVIDUAL LABOUR WAGE SLIP ────────────────────────────────────────
function printIndividualWageSlip(labourId, month) {
  var l = labourId ? getLabourById(labourId) : currentWageReportLabour;
  var m = month || currentWageReportMonth;

  if (!l || !m) {
    alert("Please generate a wage report first.");
    return;
  }

  var parts     = m.split("-");
  var year      = Number(parts[0]);
  var mon       = Number(parts[1]);
  var totalDays = daysInMonth(year, mon);
  var stats     = calcMonthStats(l.id, m, l.dailyWage);
  var advance   = calcMonthAdvance(l.id, m);
  var rate8h    = Math.round(getEightHourRate(l.dailyWage) * 100) / 100;
  var rate4h    = Math.round((getHourlyRate(l.dailyWage) * 4) * 100) / 100;
  var hrRate    = Math.round(getHourlyRate(l.dailyWage) * 100) / 100;
  var gross     = Math.round(stats.gross * 100) / 100;
  var net       = Math.round((gross - advance) * 100) / 100;

  var fullAmt    = Math.round(stats.present * rate8h * 100) / 100;
  var halfAmt    = Math.round(stats.halfDay * rate4h * 100) / 100;
  var oneHalfAmt = Math.round(stats.oneAndHalfDay * l.dailyWage * 100) / 100;
  var otAmt      = Math.round(stats.otGross * 100) / 100;

  var advList = getAdvances()
    .filter(function (a) { return a.labourId === l.id && String(a.date || "").indexOf(m) === 0; })
    .sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });

  var savedMiscList = getMiscExpenses()
    .filter(function (x) { return x.labourId === l.id && String(x.date || "").indexOf(m) === 0; })
    .sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
  var savedMiscTotal = savedMiscList.reduce(function (s, x) { return s + (Number(x.amount) || 0); }, 0);
  net = Math.round((gross + savedMiscTotal - advance) * 100) / 100;

  var b = l.bankDetails || {};
  var bankSummary = (b.bankName || b.accountNumber)
    ? ((b.bankName || "-") + " | A/C: " + (b.accountNumber || "-") + " | IFSC: " + (b.ifscCode || "-"))
    : "-";

  function esc(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  var advRowsHtml = advList.length
    ? advList.map(function (a, idx) {
        return '<tr><td align="center">' + (idx + 1) + '</td><td>' + esc(a.date) + '</td><td>' + esc(a.paymentMode || "Cash") + '</td><td>' + esc(a.note || "-") + '</td><td align="right">&#8377;' + (Number(a.amount) || 0).toFixed(2) + '</td></tr>';
      }).join("")
    : '<tr><td colspan="5" align="center" style="color:#64748b;">No advances recorded in ' + esc(m) + '</td></tr>';

  var printWin = window.open("", "_blank");
  if (!printWin) { alert("Popup blocked! Please allow popups."); return; }

  printWin.document.write('<!DOCTYPE html><html><head><title>Labour Wage Slip - ' + esc(l.name) + '</title>');
  printWin.document.write('<style>' +
    '@page{size:A4 portrait;margin:10mm;}' +
    '*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact;}' +
    'body{font-family:Arial,Helvetica,sans-serif;font-size:11.5px;color:#111;margin:0;padding:10px;background:#fff;}' +
    '.slip-box{max-width:780px;margin:0 auto;}' +
    '.slip-head{border:2px solid #111;background:#f8fafc;padding:10px 14px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:center;}' +
    '.slip-head h2{margin:0;font-size:15px;letter-spacing:0.3px;}' +
    '.slip-head small{color:#475569;font-size:11px;}' +
    'h3{margin:12px 0 5px 0;font-size:12.5px;text-transform:uppercase;letter-spacing:0.3px;border-bottom:1px solid #cbd5e1;padding-bottom:3px;}' +
    'table{width:100%;border-collapse:collapse;margin-bottom:8px;}' +
    'th,td{border:1px solid #334155;padding:5px 7px;font-size:11px;}' +
    'th{background:#f1f5f9;text-align:left;font-weight:700;}' +
    '.num{text-align:right;}' +
    '.misc-input{width:100%;border:1px solid #cbd5e1;padding:3px 5px;font-size:11px;border-radius:3px;}' +
    '.misc-amt{text-align:right;width:90px;}' +
    '.summary-box{border:2px solid #111;background:#f8fafc;padding:8px 12px;margin-top:8px;}' +
    '.sum-line{display:flex;justify-content:space-between;padding:3px 0;font-size:12px;}' +
    '.sum-net{border-top:2px solid #111;margin-top:4px;padding-top:6px;font-size:14px;font-weight:800;}' +
    '.sigs{display:flex;justify-content:space-between;margin-top:34px;font-size:11.5px;font-weight:700;}' +
    '.toolbar{display:flex;gap:8px;justify-content:flex-end;margin-bottom:10px;}' +
    '.toolbar button{padding:7px 14px;border-radius:6px;border:1px solid #cbd5e1;background:#2563eb;color:#fff;font-weight:600;cursor:pointer;}' +
    '.toolbar button.sec{background:#fff;color:#111;}' +
    '@media print{body{padding:0;}.toolbar{display:none;}.misc-input{border:none;padding:0;background:transparent;}}' +
  '</style></head><body><div class="slip-box">');

  printWin.document.write('<div class="toolbar">' +
    '<button type="button" onclick="window.print()">&#128438; Print / Save PDF</button>' +
    '<button type="button" class="sec" onclick="window.close()">Close</button>' +
  '</div>');

  printWin.document.write('<div class="slip-head">' +
    '<div><h2>CONSTRUCTION SITE - LABOUR WAGE SLIP / HAJZRI PARCHI</h2><small>MTS DECOR &bull; Detailed Monthly Attendance, Advances &amp; Misc. Expenses Statement</small></div>' +
    '<div style="text-align:right;"><b>Month:</b> ' + esc(m) + '<br/><small>Printed: ' + todayString() + '</small></div>' +
  '</div>');

  printWin.document.write('<table>' +
    '<tr><td><b>Labour Name:</b></td><td><b>' + esc(l.name) + '</b></td><td><b>Labour ID:</b></td><td>' + esc(l.id) + '</td></tr>' +
    '<tr><td><b>Category:</b></td><td>' + esc(l.type) + '</td><td><b>Mobile:</b></td><td>' + esc(l.mobile || "-") + '</td></tr>' +
    '<tr><td><b>12-Hr Rate:</b></td><td>&#8377;' + l.dailyWage + ' / 12h</td><td><b>8-Hr / Hourly Rate:</b></td><td>&#8377;' + rate8h + ' (8h) &bull; &#8377;' + hrRate + '/hr</td></tr>' +
    '<tr><td><b>Payment Mode:</b></td><td>' + esc(l.paymentMode || "Cash") + (l.upiId ? ' (' + esc(l.upiId) + ')' : '') + '</td><td><b>Bank Details:</b></td><td>' + esc(bankSummary) + '</td></tr>' +
  '</table>');

  printWin.document.write('<h3>1. Attendance &amp; Earning Breakdown (' + totalDays + ' Days in Month)</h3>');
  printWin.document.write('<table>' +
    '<thead><tr><th>Description</th><th>Count / Hours</th><th class="num">Rate (&#8377;)</th><th class="num">Amount (&#8377;)</th></tr></thead>' +
    '<tbody>' +
      '<tr><td>Full Days (8 hrs)</td><td>' + stats.present + ' days (' + (stats.present * 8) + ' hrs)</td><td class="num">&#8377;' + rate8h.toFixed(2) + '</td><td class="num">&#8377;' + fullAmt.toFixed(2) + '</td></tr>' +
      '<tr><td>Half Days (4 hrs)</td><td>' + stats.halfDay + ' days (' + (stats.halfDay * 4) + ' hrs)</td><td class="num">&#8377;' + rate4h.toFixed(2) + '</td><td class="num">&#8377;' + halfAmt.toFixed(2) + '</td></tr>' +
      '<tr><td>1.5 Days (12 hrs)</td><td>' + stats.oneAndHalfDay + ' days (' + (stats.oneAndHalfDay * 12) + ' hrs)</td><td class="num">&#8377;' + Number(l.dailyWage).toFixed(2) + '</td><td class="num">&#8377;' + oneHalfAmt.toFixed(2) + '</td></tr>' +
      '<tr><td>Days Absent</td><td>' + stats.absent + ' days</td><td class="num">-</td><td class="num">&#8377;0.00</td></tr>' +
      '<tr><td>Extra Overtime (OT)</td><td>' + stats.otHours + ' hours</td><td class="num">&#8377;' + hrRate.toFixed(2) + '/hr</td><td class="num">&#8377;' + otAmt.toFixed(2) + '</td></tr>' +
    '</tbody>' +
    '<tfoot><tr><th colspan="3">Total Equiv. Days: ' + stats.totalDaysEquivalent + ' days (' + stats.totalHours + ' hrs) &mdash; GROSS EARNINGS</th><th class="num">&#8377;' + gross.toFixed(2) + '</th></tr></tfoot>' +
  '</table>');

  printWin.document.write('<h3>2. Advances / Kharcha Taken (' + esc(m) + ')</h3>');
  printWin.document.write('<table>' +
    '<thead><tr><th style="width:36px;">Sr.</th><th>Date</th><th>Mode</th><th>Note</th><th class="num">Amount (&#8377;)</th></tr></thead>' +
    '<tbody>' + advRowsHtml + '</tbody>' +
    '<tfoot><tr><th colspan="4" class="num">Total Advances / Kharcha</th><th class="num">&#8377;' + advance.toFixed(2) + '</th></tr></tfoot>' +
  '</table>');

  var savedMiscRowsHtml = savedMiscList.map(function (x, idx) {
    return '<tr><td align="center">' + (idx + 1) + '</td><td>' + esc(x.category) + ' <small>(' + esc(x.date) + ')</small></td><td>' + esc(x.note || "-") + '</td><td class="num"><input type="number" class="misc-input misc-amt" value="' + (Number(x.amount) || 0) + '" min="0" oninput="recalcSlip()"/></td></tr>';
  }).join("");

  var nextIdx = savedMiscList.length + 1;
  printWin.document.write('<h3>3. Miscellaneous Expenses (Chai, Fare, Food, etc.)</h3>');
  printWin.document.write('<table>' +
    '<thead><tr><th style="width:36px;">Sr.</th><th>Expense Item</th><th>Remarks / Details</th><th style="width:95px;" class="num">Amount (&#8377;)</th></tr></thead>' +
    '<tbody>' +
      savedMiscRowsHtml +
      '<tr><td align="center">' + nextIdx + '</td><td>Chai / Tea / Nashta</td><td><input type="text" class="misc-input" placeholder="e.g. Site chai / snacks"/></td><td class="num"><input type="number" class="misc-input misc-amt" value="0" min="0" oninput="recalcSlip()"/></td></tr>' +
      '<tr><td align="center">' + (nextIdx + 1) + '</td><td>Travel / Auto / Bus Fare</td><td><input type="text" class="misc-input" placeholder="e.g. Site travel fare"/></td><td class="num"><input type="number" class="misc-input misc-amt" value="0" min="0" oninput="recalcSlip()"/></td></tr>' +
    '</tbody>' +
    '<tfoot><tr><th colspan="3" class="num">Total Miscellaneous Expenses (Add / Reimburse)</th><th class="num">&#8377;<span id="miscTotalSpan">' + savedMiscTotal.toFixed(2) + '</span></th></tr></tfoot>' +
  '</table>');

  printWin.document.write('<div class="summary-box">' +
    '<div class="sum-line"><span>Gross Wage Earnings:</span><span>&#8377;' + gross.toFixed(2) + '</span></div>' +
    '<div class="sum-line"><span>Add: Miscellaneous Expenses (Chai / Fare / Other):</span><span>+ &#8377;<span id="sumMiscSpan">' + savedMiscTotal.toFixed(2) + '</span></span></div>' +
    '<div class="sum-line"><span>Less: Advances / Kharcha Paid:</span><span>- &#8377;' + advance.toFixed(2) + '</span></div>' +
    '<div class="sum-line sum-net"><span>NET PAYABLE AMOUNT:</span><span>&#8377;<span id="sumNetSpan">' + net.toFixed(2) + '</span></span></div>' +
  '</div>');

  printWin.document.write('<div class="sigs">' +
    '<span>Labour Signature / Thumb: _______________</span>' +
    '<span>Supervisor Sign: _______________</span>' +
    '<span>Admin / Incharge: _______________</span>' +
  '</div>');

  printWin.document.write('<script>' +
    'var baseGross=' + gross + ', baseAdv=' + advance + ';' +
    'function recalcSlip(){' +
      'var misc=0;' +
      'document.querySelectorAll(".misc-amt").forEach(function(el){misc+=Number(el.value)||0;});' +
      'document.getElementById("miscTotalSpan").innerText=misc.toFixed(2);' +
      'document.getElementById("sumMiscSpan").innerText=misc.toFixed(2);' +
      'document.getElementById("sumNetSpan").innerText=(baseGross+misc-baseAdv).toFixed(2);' +
    '}' +
  '</script>');

  printWin.document.write('</div></body></html>');
  printWin.document.close();
  printWin.focus();
}

// ==============================================================================
// ─── 4. MONTHLY SUMMARY & DISBURSEMENTS ───────────────────────────────────────
// ==============================================================================

var MONTH_NAMES_UPPER = [
  "JANUARY","FEBRUARY","MARCH","APRIL","MAY","JUNE",
  "JULY","AUGUST","SEPTEMBER","OCTOBER","NOVEMBER","DECEMBER"
];

function formatMonthLabourTitle(monthStr) {
  if (!monthStr) return "LABOUR";
  var parts = monthStr.split("-");
  var year = parts[0];
  var monIdx = Number(parts[1]) - 1;
  var mName = MONTH_NAMES_UPPER[monIdx] || monthStr;
  return mName + " " + year + " LABOUR";
}

function formatDayCount(totalHours) {
  var days = Number(totalHours || 0) / 8;
  return Number.isInteger(days) ? String(days) : String(Number(days.toFixed(2)));
}

function loadMonthlySummary() {
  var month = document.getElementById("sumMonth").value;
  if (!month) { alert("Please select a month."); return; }

  var labours = getActiveLabours();
  if (labours.length === 0) { alert("No active labours found."); return; }

  var titleEl = document.getElementById("summarySheetTitle");
  if (titleEl) titleEl.innerText = formatMonthLabourTitle(month);

  var grandPagar = 0, grandAdv = 0, grandBal = 0;

  var rows = labours.map(function (l, i) {
    var stats   = calcMonthStats(l.id, month, l.dailyWage);
    var advance = Number(calcMonthAdvance(l.id, month)) || 0;
    var rate8h  = getEightHourRate(l.dailyWage);
    var pagar   = Number(stats.gross) || 0;
    var balance = pagar - advance;
    var dayVal  = formatDayCount(stats.totalHours);

    grandPagar += pagar;
    grandAdv   += advance;
    grandBal   += balance;

    return '<tr id="sum_row_' + l.id + '" data-name="' + l.name.toLowerCase() + '" data-type="' + l.type + '">' +
      '<td align="center"><input type="checkbox" class="sum-row-select" value="' + l.id + '" onchange="updateSummarySelectionCount()"/></td>' +
      '<td align="center">' + (i + 1) + '</td>' +
      '<td>' + l.name.toUpperCase() + '</td>' +
      '<td align="center">' + dayVal + '</td>' +
      '<td align="right">' + rate8h.toFixed(2) + '</td>' +
      '<td align="right">' + pagar.toFixed(2) + '</td>' +
      '<td align="right">' + advance.toFixed(2) + '</td>' +
      '<td align="right"><b>' + balance.toFixed(2) + '</b></td>' +
      '<td align="center"><button onclick="printIndividualWageSlip(\'' + l.id + '\', \'' + month + '\')">&#128438; Slip</button></td>' +
    '</tr>';
  });

  document.getElementById("monthlySummaryBody").innerHTML = rows.join("");
  document.getElementById("monthlySummaryFoot").innerHTML = '<tr>' +
    '<td colspan="5" align="right"><b>TOTAL:</b></td>' +
    '<td align="right"><b>' + grandPagar.toFixed(2) + '</b></td>' +
    '<td align="right"><b>' + grandAdv.toFixed(2) + '</b></td>' +
    '<td align="right"><b>' + grandBal.toFixed(2) + '</b></td>' +
    '<td></td>' +
  '</tr>';

  document.getElementById("monthlySummaryWrapper").style.display = "block";
  document.getElementById("selectAllSummaryCheckbox").checked = false;
  updateSummarySelectionCount();
}

function filterSummaryRows() {
  var search = (document.getElementById("sumSearch").value || "").trim().toLowerCase();
  var filter = document.getElementById("sumFilterType").value;
  var rows   = document.querySelectorAll("#monthlySummaryBody tr");

  rows.forEach(function (tr) {
    var name = tr.getAttribute("data-name") || "";
    var type = tr.getAttribute("data-type") || "";
    var matchName = !search || name.indexOf(search) !== -1;
    var matchType = (filter === "All") || (type === filter);
    tr.style.display = (matchName && matchType) ? "" : "none";
  });
  updateSummarySelectionCount();
}

function resetSummaryFilter() {
  document.getElementById("sumSearch").value = "";
  document.getElementById("sumFilterType").value = "All";
  filterSummaryRows();
}

function updateSummarySelectionCount() {
  var checked = document.querySelectorAll(".sum-row-select:checked");
  var el = document.getElementById("sumSelectedCount");
  if (el) el.innerText = checked.length;
}

function toggleSelectAllSummaryCheckbox(isChecked) {
  document.querySelectorAll(".sum-row-select").forEach(function (cb) {
    var tr = cb.closest("tr");
    if (tr && tr.style.display !== "none") {
      cb.checked = isChecked;
    }
  });
  updateSummarySelectionCount();
}

function selectAllSummaryRows(bool) {
  var headCb = document.getElementById("selectAllSummaryCheckbox");
  if (headCb) headCb.checked = bool;
  toggleSelectAllSummaryCheckbox(bool);
}

// ─── PRINT MONTHLY SUMMARY (SELECTED OR ALL) ──────────────────────────────────
function printSummary(mode, singleId) {
  var month = document.getElementById("sumMonth").value;
  if (!month) { alert("Please select a month first."); return; }

  var labours = getActiveLabours();
  var targetLabours = [];

  if (mode === "single" && singleId) {
    var l = getLabourById(singleId);
    if (!l) { alert("Labour not found."); return; }
    targetLabours = [l];
  } else if (mode === "selected") {
    var checkedIds = [];
    document.querySelectorAll(".sum-row-select:checked").forEach(function (cb) {
      checkedIds.push(cb.value);
    });
    if (checkedIds.length === 0) {
      alert("Please select at least one labour using checkboxes.");
      return;
    }
    targetLabours = labours.filter(function (l) { return checkedIds.indexOf(l.id) !== -1; });
  } else {
    targetLabours = labours;
  }

  if (targetLabours.length === 0) {
    alert("No labours to print.");
    return;
  }

  var printWin = window.open("", "_blank");
  if (!printWin) { alert("Popup blocked! Please allow popups to print."); return; }

  var sheetTitle = formatMonthLabourTitle(month);
  var grandPagar = 0, grandAdv = 0, grandBal = 0;

  var tableRows = targetLabours.map(function (l, i) {
    var stats   = calcMonthStats(l.id, month, l.dailyWage);
    var advance = Number(calcMonthAdvance(l.id, month)) || 0;
    var rate8h  = getEightHourRate(l.dailyWage);
    var pagar   = Number(stats.gross) || 0;
    var balance = pagar - advance;
    var dayVal  = formatDayCount(stats.totalHours);

    grandPagar += pagar;
    grandAdv   += advance;
    grandBal   += balance;

    return '<tr>' +
      '<td align="center">' + (i + 1) + '</td>' +
      '<td>' + l.name.toUpperCase() + '</td>' +
      '<td align="center">' + dayVal + '</td>' +
      '<td align="right">' + rate8h.toFixed(2) + '</td>' +
      '<td align="right">' + pagar.toFixed(2) + '</td>' +
      '<td align="right">' + advance.toFixed(2) + '</td>' +
      '<td align="right">' + balance.toFixed(2) + '</td>' +
    '</tr>';
  }).join("");

  var footerRow = '<tr>' +
    '<td colspan="4" align="right"><b>TOTAL</b></td>' +
    '<td align="right"><b>' + grandPagar.toFixed(2) + '</b></td>' +
    '<td align="right"><b>' + grandAdv.toFixed(2) + '</b></td>' +
    '<td align="right"><b>' + grandBal.toFixed(2) + '</b></td>' +
  '</tr>';

  printWin.document.write('<!DOCTYPE html><html><head><title>' + sheetTitle + '</title></head><body>');
  printWin.document.write('<h3>' + sheetTitle + '</h3>');
  printWin.document.write('<table border="1" cellpadding="5" cellspacing="0" width="100%">');
  printWin.document.write('<thead><tr>' +
    '<th>SR.</th><th>NAME</th><th>DAY</th><th>RATE</th><th>PAGAR</th><th>ADVANCE</th><th>BALLENCE</th>' +
  '</tr></thead>');
  printWin.document.write('<tbody>' + tableRows + '</tbody>');
  printWin.document.write('<tfoot>' + footerRow + '</tfoot>');
  printWin.document.write('</table>');
  printWin.document.write('</body></html>');
  printWin.document.close();
  printWin.focus();
  setTimeout(function () {
    printWin.print();
  }, 300);
}
