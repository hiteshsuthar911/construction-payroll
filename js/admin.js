/**
 * admin.js
 * Shared logic for all Admin Portal pages:
 * - pages/admin.html (Login + Overview)
 * - pages/admin-add-labour.html
 * - pages/admin-labours.html
 * - pages/admin-transfers.html
 * - pages/admin-transfer-history.html
 * - pages/admin-wage-summary.html
 * - pages/admin-advances.html
 * Depends on: js/storage.js, js/seed_labours.js
 */

// ─── CREDENTIALS ──────────────────────────────────────────────────────────────
var ADMIN_USER = "admin";
var ADMIN_PASS = "admin123";

function setElVal(id, val) {
  var el = document.getElementById(id);
  if (el) el.value = val;
}

// ─── LOGIN / LOGOUT & PAGE INIT ───────────────────────────────────────────────
function initAdminPageData() {
  if (typeof seedPresetLaboursIfEmpty === "function") {
    seedPresetLaboursIfEmpty();
  }

  var today = todayString();
  var month = thisMonthString();
  setElVal("joiningDate",   today);
  setElVal("advanceDate",   today);
  setElVal("miscDate",      today);
  setElVal("challanDate",   today);
  setElVal("transferDate",  today);
  setElVal("summaryMonth",  month);
  setElVal("transferMonth", month);
  setElVal("miscFilterMonth", month);
  setElVal("challanFilterMonth", month);

  try { refreshAllAdminViews(); } catch (e) { console.error(e); }
  if (document.getElementById("siteName")) {
    loadSiteConfig();
  }

  syncFromBackend(function (status) {
    var statusEl = document.getElementById("dbStatus");
    if (statusEl) statusEl.innerText = status.label;
    try { refreshAllAdminViews(); } catch (e) { console.error(e); }
  if (document.getElementById("siteName")) {
    loadSiteConfig();
  }
  });
}

function showAdminDashboard() {
  var loginSec = document.getElementById("loginSection");
  var dashSec  = document.getElementById("adminDashboard");
  if (loginSec) loginSec.style.display = "none";
  if (dashSec)  dashSec.style.display  = "block";
  initAdminPageData();
}

function adminLogin() {
  var userEl = document.getElementById("adminUser");
  var passEl = document.getElementById("adminPass");
  var errEl  = document.getElementById("loginError");
  var user = userEl ? userEl.value.trim().toLowerCase() : "";
  var pass = passEl ? passEl.value.trim() : "";

  if (user === ADMIN_USER && pass === ADMIN_PASS) {
    sessionStorage.setItem("adminLoggedIn", "true");
    if (errEl) errEl.innerText = "";
    showAdminDashboard();
  } else {
    if (errEl) errEl.innerText = "Invalid username or password. (Use: admin / admin123)";
  }
}

function refreshAllAdminViews() {
  refreshOverview();
  renderLabourList();
  populateLabourDropdowns();
  renderTransfers();
  renderMiscExpenses();
  renderChallans();
  if (document.getElementById("summaryBody")) {
    var sm = document.getElementById("summaryMonth");
    if (sm && sm.value) loadWageSummary();
  }
}

function adminLogout() {
  sessionStorage.removeItem("adminLoggedIn");
  var loginSec = document.getElementById("loginSection");
  var dashSec  = document.getElementById("adminDashboard");
  if (loginSec && dashSec) {
    loginSec.style.display = "flex";
    dashSec.style.display  = "none";
    setElVal("adminUser", "");
    setElVal("adminPass", "");
    var errEl = document.getElementById("loginError");
    if (errEl) errEl.innerText = "";
  } else {
    window.location.href = "admin.html";
  }
}

function resetAllSystemData() {
  if (!confirm("WARNING: This will reset all attendance, advances, and bank/UPI transfers while keeping labour names and assigned wages. Continue?")) {
    return;
  }
  resetTransactionsKeepLabours();
  refreshAllAdminViews();
  var ws = document.getElementById("wageSummarySection");
  if (ws) ws.style.display = "none";
  var al = document.getElementById("advanceList");
  if (al) al.innerHTML = "";
  showNotification("Transactions reset! Labours and wages kept.", "success");
}

function loadPresetLabours() {
  if (!confirm("Load all 52 Mistry & Helper labours from your list?")) return;
  var count = importAllPresetLabours();
  refreshAllAdminViews();
  showNotification("Loaded " + count + " labours successfully!", "success");
}

// ─── SITE GPS & RADIUS CONFIG ─────────────────────────────────────────────────
function loadSiteConfig() {
  fetch(API_BASE + "/site-config")
    .then(function (r) { return r.json(); })
    .then(function (cfg) {
      if (!cfg) return;
      setElVal("siteName", cfg.siteName || "MTS DECOR Construction Site");
      setElVal("siteRadius", cfg.radiusMeters || 150);
      setElVal("siteLat", (cfg.latitude !== null && cfg.latitude !== undefined) ? cfg.latitude : "");
      setElVal("siteLng", (cfg.longitude !== null && cfg.longitude !== undefined) ? cfg.longitude : "");
      var reqEl = document.getElementById("siteRequireLoc");
      if (reqEl) reqEl.checked = cfg.requireLocation !== false;
    })
    .catch(function () {});
}

function useCurrentSiteLocation() {
  var msg = document.getElementById("siteConfigMsg");
  if (!navigator.geolocation) {
    showMsg(msg, "Geolocation is not supported in this browser.", "red");
    return;
  }
  showMsg(msg, "Fetching current GPS coordinates...", "#2563eb");
  navigator.geolocation.getCurrentPosition(
    function (pos) {
      setElVal("siteLat", pos.coords.latitude.toFixed(6));
      setElVal("siteLng", pos.coords.longitude.toFixed(6));
      showMsg(msg, "Location captured! Click 'Save Site Settings' to save.", "green");
    },
    function (err) {
      showMsg(msg, "Could not get location: " + (err && err.message ? err.message : "Permission denied"), "red");
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

function saveSiteConfig() {
  var msg = document.getElementById("siteConfigMsg");
  var payload = {
    siteName: (document.getElementById("siteName").value || "").trim(),
    radiusMeters: Number(document.getElementById("siteRadius").value) || 150,
    latitude: document.getElementById("siteLat").value.trim(),
    longitude: document.getElementById("siteLng").value.trim(),
    requireLocation: !!document.getElementById("siteRequireLoc").checked
  };
  fetch(API_BASE + "/site-config", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  })
    .then(function (r) { return r.json(); })
    .then(function (res) {
      if (res && !res.error) {
        showMsg(msg, "SUCCESS: Site GPS & radius settings saved!", "green");
      } else {
        showMsg(msg, "ERROR: " + (res && res.error ? res.error : "Save failed"), "red");
      }
    })
    .catch(function () {
      showMsg(msg, "ERROR: Could not save site settings.", "red");
    });
}

window.addEventListener("DOMContentLoaded", function () {
  var isMainAdminPage = !!document.getElementById("loginSection");
  if (isMainAdminPage) {
    if (sessionStorage.getItem("adminLoggedIn") === "true") {
      showAdminDashboard();
    }
  } else {
    if (sessionStorage.getItem("adminLoggedIn") !== "true") {
      window.location.href = "admin.html";
      return;
    }
    initAdminPageData();
  }
});

// ─── OVERVIEW ─────────────────────────────────────────────────────────────────
function refreshOverview() {
  var totalEl   = document.getElementById("totalLabours");
  var mistryEl  = document.getElementById("totalMistry");
  var helperEl  = document.getElementById("totalHelpers");
  var paidEl    = document.getElementById("totalTransferred");
  if (!totalEl && !mistryEl && !helperEl && !paidEl) return;

  var allLabours = getAllLabours();
  var labours = allLabours.filter(function (l) { return l.status === "Active"; });
  var mistryList = labours.filter(function (l) { return l.type === "Mistry"; });
  var helperList = labours.filter(function (l) { return l.type === "Helper"; });

  if (totalEl)  totalEl.innerText  = labours.length;
  if (mistryEl) mistryEl.innerText = mistryList.length;
  if (helperEl) helperEl.innerText = helperList.length;

  var subLabEl = document.getElementById("subLabours");
  var subMisEl = document.getElementById("subMistry");
  var subHelEl = document.getElementById("subHelpers");
  if (subLabEl) subLabEl.innerText = allLabours.length + " total registered";
  if (subMisEl) {
    var avgM = mistryList.length ? Math.round(mistryList.reduce(function (s, l) { return s + (Number(l.dailyWage) || 0); }, 0) / mistryList.length) : 0;
    subMisEl.innerText = "Avg wage: \u20B9" + avgM;
  }
  if (subHelEl) {
    var avgH = helperList.length ? Math.round(helperList.reduce(function (s, l) { return s + (Number(l.dailyWage) || 0); }, 0) / helperList.length) : 0;
    subHelEl.innerText = "Avg wage: \u20B9" + avgH;
  }

  var transfers = getTransfers();
  var completedTransfers = transfers.filter(function (t) { return t.status === "Completed"; });
  if (paidEl) {
    var totalPaid = completedTransfers.reduce(function (s, t) { return s + Number(t.amount || 0); }, 0);
    paidEl.innerText = Math.round(totalPaid);
  }
  var subPaidEl = document.getElementById("subPaid");
  if (subPaidEl) subPaidEl.innerText = completedTransfers.length + " payouts";

  // Monthly & Today live stats
  var today = todayString();
  var month = thisMonthString();
  var attendance = getAttendance();
  var dayData = attendance[today] || {};

  var fullCnt = 0, halfCnt = 0, oneHalfCnt = 0, absCnt = 0, notMarkedCnt = 0;
  labours.forEach(function (l) {
    var rec = dayData[l.id];
    if (!rec) { notMarkedCnt++; return; }
    var r = resolveAttendanceRecord(rec, l.dailyWage);
    if (r.shift === "Full Day") fullCnt++;
    else if (r.shift === "Half Day") halfCnt++;
    else if (r.shift === "1.5 Day") oneHalfCnt++;
    else absCnt++;
  });
  var presentCnt = fullCnt + halfCnt + oneHalfCnt;
  var attRate = labours.length ? Math.round((presentCnt / labours.length) * 100) : 0;

  var tpEl = document.getElementById("dashTodayPresent");
  var trEl = document.getElementById("dashTodayRate");
  if (tpEl) tpEl.innerText = presentCnt + " / " + labours.length;
  if (trEl) trEl.innerText = attRate + "% attendance today";

  var monthEarned = 0;
  Object.keys(attendance).forEach(function (dateStr) {
    if (dateStr.indexOf(month) !== 0) return;
    var recs = attendance[dateStr] || {};
    Object.keys(recs).forEach(function (lid) {
      var lab = allLabours.find(function (x) { return x.id === lid; });
      var w = lab ? lab.dailyWage : 0;
      monthEarned += resolveAttendanceRecord(recs[lid], w).totalWage;
    });
  });

  var advances = getAdvances();
  var monthAdvancesList = advances.filter(function (a) { return String(a.date || "").indexOf(month) === 0; });
  var monthAdvances = monthAdvancesList.reduce(function (s, a) { return s + (Number(a.amount) || 0); }, 0);
  var monthPaid = completedTransfers
    .filter(function (t) { return String(t.month || t.date || "").indexOf(month) === 0; })
    .reduce(function (s, t) { return s + (Number(t.amount) || 0); }, 0);

  var meEl = document.getElementById("dashMonthEarned");
  var mlEl = document.getElementById("dashMonthLabel");
  var maEl = document.getElementById("dashMonthAdvances");
  var macEl = document.getElementById("dashMonthAdvCount");
  var npEl = document.getElementById("dashNetPayable");
  if (meEl) meEl.innerText = Math.round(monthEarned);
  if (mlEl) mlEl.innerText = "Month: " + month;
  if (maEl) maEl.innerText = Math.round(monthAdvances);
  if (macEl) macEl.innerText = monthAdvancesList.length + " entries in " + month;
  if (npEl) npEl.innerText = Math.round(monthEarned - monthAdvances - monthPaid);

  // Breakdown panel
  var bdEl = document.getElementById("dashAttendanceBreakdown");
  if (bdEl) {
    var totalActive = labours.length || 1;
    var withPhoto = labours.filter(function (l) { return l.photo && l.photo.length > 0; }).length;
    var upiBankCnt = labours.filter(function (l) { return l.paymentMode === "UPI" || l.paymentMode === "Bank Transfer"; }).length;
    var cashCnt = labours.length - upiBankCnt;

    function barRow(label, count, color) {
      var pct = Math.round((count / totalActive) * 100);
      return '<div class="dash-bar-row">' +
        '<div class="dash-bar-meta"><span>' + label + '</span><span>' + count + ' (' + pct + '%)</span></div>' +
        '<div class="dash-bar-track"><div class="dash-bar-fill" style="width:' + pct + '%;background:' + color + ';"></div></div>' +
      '</div>';
    }

    bdEl.innerHTML =
      barRow("Full Day (8h)", fullCnt, "#10b981") +
      barRow("Half Day (4h)", halfCnt, "#3b82f6") +
      barRow("1.5 Day (12h)", oneHalfCnt, "#6366f1") +
      barRow("Absent", absCnt, "#ef4444") +
      barRow("Not Marked", notMarkedCnt, "#94a3b8") +
      '<div class="dash-chips">' +
        '<span class="dash-chip">&#128248; Face Photo: <b>' + withPhoto + ' / ' + labours.length + '</b></span>' +
        '<span class="dash-chip">&#127974; UPI/Bank: <b>' + upiBankCnt + '</b></span>' +
        '<span class="dash-chip">&#128181; Cash: <b>' + cashCnt + '</b></span>' +
      '</div>';
  }

  // Recent Activity panel
  var actEl = document.getElementById("dashRecentActivity");
  if (actEl) {
    var combined = [];
    advances.forEach(function (a) {
      combined.push({ kind: "Advance", date: a.date || "", labourId: a.labourId, mode: a.paymentMode || "Cash", amount: Number(a.amount) || 0 });
    });
    transfers.forEach(function (t) {
      combined.push({ kind: "Payout", date: t.date || "", labourId: t.labourId, mode: t.paymentMode || "Bank", amount: Number(t.amount) || 0 });
    });
    combined.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });

    if (combined.length === 0) {
      actEl.innerHTML = '<p style="color:#64748b;font-size:13px;margin:8px 0;">No advances or payouts recorded yet.</p>';
    } else {
      actEl.innerHTML = combined.slice(0, 6).map(function (item) {
        var lab = allLabours.find(function (x) { return x.id === item.labourId; });
        var name = lab ? lab.name : item.labourId;
        var badge = item.kind === "Advance"
          ? '<span class="activity-badge badge-adv">Advance</span>'
          : '<span class="activity-badge badge-pay">Payout</span>';
        return '<div class="activity-item">' +
          '<div>' + badge + '<b>' + name + '</b> <small style="color:#64748b;">(' + item.mode + ' &bull; ' + item.date + ')</small></div>' +
          '<b>&#8377;' + item.amount + '</b>' +
        '</div>';
      }).join("");
    }
  }
}

// ─── ADD LABOUR (WITH BANK & UPI) ─────────────────────────────────────────────
function addLabour() {
  var name    = document.getElementById("labourName").value.trim();
  var type    = document.getElementById("labourType").value;
  var wage    = document.getElementById("dailyWage").value.trim();
  var mobile  = document.getElementById("mobileNo").value.trim();
  var address = document.getElementById("labourAddress").value.trim();
  var joining = document.getElementById("joiningDate").value;
  var aadhar  = document.getElementById("aadharNo").value.trim();

  var paymentMode = document.getElementById("paymentMode").value;
  var photoEl     = document.getElementById("labourPhotoData");
  var photo       = photoEl ? photoEl.value : "";
  var upiId       = document.getElementById("upiId").value.trim();
  var upiApp      = document.getElementById("upiApp").value;
  var bankHolder  = document.getElementById("bankHolderName").value.trim();
  var bankName    = document.getElementById("bankName").value.trim();
  var bankAcc     = document.getElementById("bankAccountNo").value.trim();
  var bankIfsc    = document.getElementById("bankIfsc").value.trim().toUpperCase();
  var bankBranch  = document.getElementById("bankBranch").value.trim();

  var msg = document.getElementById("formMsg");

  if (!name)                                     { showMsg(msg, "ERROR: Name is required.", "red");          return; }
  if (!type)                                     { showMsg(msg, "ERROR: Please select labour type.", "red"); return; }
  if (!wage || isNaN(wage) || Number(wage) < 0)  { showMsg(msg, "ERROR: Enter a valid daily wage.", "red");  return; }

  var labours = getAllLabours();
  var labour = {
    id:         generateId("LAB"),
    name:       name,
    type:       type,
    dailyWage:  Number(wage),
    mobile:     mobile,
    address:    address,
    joining:    joining,
    aadhar:     aadhar,
    photo:      photo,
    status:     "Active",
    paymentMode: paymentMode,
    upiId:       upiId,
    upiApp:      upiApp,
    bankDetails: {
      accountHolderName: bankHolder,
      bankName:          bankName,
      accountNumber:     bankAcc,
      ifscCode:          bankIfsc,
      branchName:        bankBranch
    },
    createdAt:  new Date().toISOString()
  };

  labours.push(labour);
  saveLabours(labours);
  apiCreateLabour(labour);

  showMsg(msg, "SUCCESS: Labour '" + name + "' added with Bank/UPI details!", "green");
  clearAddForm();
  refreshAllAdminViews();
}

function clearAddForm() {
  [
    "labourName","labourType","dailyWage","mobileNo","labourAddress","aadharNo",
    "upiId","upiApp","bankHolderName","bankName","bankAccountNo","bankIfsc","bankBranch"
  ].forEach(function (id) {
    setElVal(id, "");
  });
  setElVal("paymentMode", "Cash");
  removeLabourPhoto();
  stopLabourCamera();
  if (typeof stopPhoneCameraPoll === "function") stopPhoneCameraPoll();
}

// ─── DIRECT PHONE CAMERA LINK (NO LOGIN) ────────────────────────────────────
var phoneCameraPollTimer = null;

function stopPhoneCameraPoll() {
  if (phoneCameraPollTimer) {
    clearInterval(phoneCameraPollTimer);
    phoneCameraPollTimer = null;
  }
  var box = document.getElementById("phoneCameraBox");
  if (box) box.style.display = "none";
}

function startPhoneCameraLink() {
  stopPhoneCameraPoll();
  var code = "CAM" + Math.random().toString(36).substring(2, 8).toUpperCase();
  var box = document.getElementById("phoneCameraBox");
  var urlEl = document.getElementById("phoneCameraUrl");
  var qrEl = document.getElementById("phoneCameraQr");
  var statusEl = document.getElementById("phoneCameraStatus");

  var isLocal = (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");
  var originPromise = isLocal
    ? fetch("/api/server-info").then(function (r) { return r.json(); }).then(function (info) {
        var ip = info && info.localIps && info.localIps[0];
        return ip ? ("http://" + ip + ":" + (info.port || 3000)) : window.location.origin;
      }).catch(function () { return window.location.origin; })
    : Promise.resolve(window.location.origin);

  originPromise.then(function (baseOrigin) {
    var phoneUrl = baseOrigin + "/phone-camera.html?code=" + encodeURIComponent(code);
    if (urlEl) {
      urlEl.href = phoneUrl;
      urlEl.innerText = phoneUrl;
    }
    if (qrEl) {
      qrEl.src = "https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=" + encodeURIComponent(phoneUrl);
    }
    if (statusEl) {
      statusEl.style.color = "#2563eb";
      statusEl.innerText = "Waiting for photo from phone...";
    }
    if (box) box.style.display = "block";

    phoneCameraPollTimer = setInterval(function () {
      fetch("/api/photo-upload/" + encodeURIComponent(code))
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (res && res.ready && res.photo) {
            setPhotoPreview(res.photo);
            stopPhoneCameraPoll();
            showNotification("Photo received from phone!", "success");
          }
        })
        .catch(function () {});
    }, 2000);
  });
}

// ─── LIVE PHOTO CAMERA & UPLOAD ───────────────────────────────────────────────
var labourCameraStream = null;

function setPhotoPreview(dataUrl) {
  var dataEl = document.getElementById("labourPhotoData");
  var imgEl = document.getElementById("labourPhotoPreview");
  var remBtn = document.getElementById("removePhotoBtn");
  if (dataEl) dataEl.value = dataUrl || "";
  if (imgEl) {
    if (dataUrl) {
      imgEl.src = dataUrl;
      imgEl.style.display = "inline-block";
    } else {
      imgEl.removeAttribute("src");
      imgEl.style.display = "none";
    }
  }
  if (remBtn) remBtn.style.display = dataUrl ? "inline-block" : "none";
}

function startLabourCamera() {
  var video = document.getElementById("labourCameraVideo");
  var capBtn = document.getElementById("capturePhotoBtn");
  var stopBtn = document.getElementById("stopCameraBtn");
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showNotification("Camera API not supported in this browser. Use Upload / Mobile Camera instead.", "error");
    return;
  }
  stopLabourCamera();
  navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false })
    .then(function (stream) {
      labourCameraStream = stream;
      if (video) {
        video.srcObject = stream;
        video.style.display = "inline-block";
      }
      if (capBtn) capBtn.style.display = "inline-block";
      if (stopBtn) stopBtn.style.display = "inline-block";
    })
    .catch(function (err) {
      showNotification("Camera permission denied or unavailable: " + (err && err.message ? err.message : "Error"), "error");
    });
}

function stopLabourCamera() {
  if (labourCameraStream) {
    labourCameraStream.getTracks().forEach(function (t) { t.stop(); });
    labourCameraStream = null;
  }
  var video = document.getElementById("labourCameraVideo");
  var capBtn = document.getElementById("capturePhotoBtn");
  var stopBtn = document.getElementById("stopCameraBtn");
  if (video) {
    video.srcObject = null;
    video.style.display = "none";
  }
  if (capBtn) capBtn.style.display = "none";
  if (stopBtn) stopBtn.style.display = "none";
}

function captureLabourPhoto() {
  var video = document.getElementById("labourCameraVideo");
  var canvas = document.getElementById("labourPhotoCanvas");
  if (!video || !canvas || !video.videoWidth) {
    showNotification("Camera is still starting. Please wait a second.", "info");
    return;
  }
  var maxDim = 300;
  var w = video.videoWidth;
  var h = video.videoHeight;
  var scale = Math.min(1, maxDim / Math.max(w, h));
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  var ctx = canvas.getContext("2d");
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  var dataUrl = canvas.toDataURL("image/jpeg", 0.75);
  setPhotoPreview(dataUrl);
  stopLabourCamera();
  showNotification("Photo captured!", "success");
}

function removeLabourPhoto() {
  setPhotoPreview("");
  var fileEl = document.getElementById("labourPhotoFile");
  if (fileEl) fileEl.value = "";
}

function onLabourPhotoFile(input) {
  var file = input && input.files && input.files[0];
  if (!file) return;
  var reader = new FileReader();
  reader.onload = function (e) {
    var img = new Image();
    img.onload = function () {
      var canvas = document.getElementById("labourPhotoCanvas");
      if (!canvas) return;
      var maxDim = 300;
      var scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      var ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      setPhotoPreview(canvas.toDataURL("image/jpeg", 0.75));
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

// ─── RENDER LABOUR LIST ───────────────────────────────────────────────────────
function renderLabourList() {
  var tbody = document.getElementById("labourTableBody");
  if (!tbody) return;

  var filterEl = document.getElementById("filterType");
  var searchEl = document.getElementById("searchName");
  var filter = filterEl ? filterEl.value : "All";
  var search = searchEl ? searchEl.value.toLowerCase() : "";

  var labours = getAllLabours();
  if (filter !== "All") labours = labours.filter(function (l) { return l.type === filter; });
  if (search)           labours = labours.filter(function (l) { return l.name.toLowerCase().includes(search); });

  if (labours.length === 0) {
    tbody.innerHTML = '<tr><td colspan="10" align="center">No labours found.</td></tr>';
    return;
  }
  tbody.innerHTML = labours.map(function (l, i) {
    var b = l.bankDetails || {};
    var bankText = (b.bankName || b.accountNumber || b.ifscCode)
      ? ((b.bankName || "-") + " | A/C: " + (b.accountNumber || "-") + " | IFSC: " + (b.ifscCode || "-"))
      : "-";
    var upiText = l.upiId ? (l.upiId + (l.upiApp ? " (" + l.upiApp + ")" : "")) : "-";

    var photoThumb = l.photo
      ? '<img src="' + l.photo + '" alt="' + String(l.name || "").replace(/"/g, "&quot;") + '" onclick="openLabourProfileTab(\'' + l.id + '\')" title="Click to open full profile in new tab" style="width:40px;height:40px;object-fit:cover;border-radius:8px;border:1px solid #cbd5e1;vertical-align:middle;margin-right:8px;cursor:pointer;"/>'
      : '';

    return '<tr>' +
      '<td data-label="Sr.">' + (i + 1) + '</td>' +
      '<td data-label="Labour"><div style="display:flex;align-items:center;">' + photoThumb + '<div><b>' + l.name + '</b><br/><small>' + (l.address || "") + '</small></div></div></td>' +
      '<td data-label="Type">' + l.type + '</td>' +
      '<td data-label="12-Hr Wage">&#8377;' + l.dailyWage + '</td>' +
      '<td data-label="Mobile">' + (l.mobile || "-") + '</td>' +
      '<td data-label="Pref. Mode">' + (l.paymentMode || "Cash") + '</td>' +
      '<td data-label="UPI">' + upiText + '</td>' +
      '<td data-label="Bank">' + bankText + '</td>' +
      '<td data-label="Status">' + l.status + '</td>' +
      '<td data-label="Actions" class="td-actions"><div class="action-group">' +
        '<button class="btn-edit btn-icon" title="Edit Labour" aria-label="Edit" onclick="openEdit(\'' + l.id + '\')">' +
          '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>' +
        '</button>' +
        '<button class="btn-toggle btn-icon" title="' + (l.status === "Active" ? "Deactivate" : "Activate") + '" aria-label="' + (l.status === "Active" ? "Deactivate" : "Activate") + '" onclick="toggleStatus(\'' + l.id + '\')">' +
          (l.status === "Active"
            ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>'
            : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"/></svg>') +
        '</button>' +
        '<button class="btn-del btn-icon" title="Delete Labour" aria-label="Delete" onclick="deleteLabour(\'' + l.id + '\')">' +
          '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>' +
        '</button>' +
      '</div></td>' +
    '</tr>';
  }).join("");
}

function openLabourProfileTab(id) {
  var l = getLabourById(id);
  if (!l) return;
  var b = l.bankDetails || {};
  var rate8h = Math.round(getEightHourRate(l.dailyWage) * 100) / 100;
  var hrRate = Math.round(getHourlyRate(l.dailyWage) * 100) / 100;

  function esc(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  var win = window.open("", "_blank");
  if (!win) {
    alert("Popup blocked! Please allow popups to view the labour profile in a new tab.");
    return;
  }

  var photoHtml = l.photo
    ? '<img src="' + l.photo + '" alt="' + esc(l.name) + '" style="width:140px;height:140px;object-fit:cover;border-radius:14px;border:1px solid #cbd5e1;"/>'
    : '<div style="width:140px;height:140px;border-radius:14px;background:#eff6ff;color:#2563eb;display:flex;align-items:center;justify-content:center;font-size:44px;font-weight:700;border:1px solid #bfdbfe;">' + esc((l.name || "?").charAt(0).toUpperCase()) + '</div>';

  var statusBg = (l.status === "Active") ? "#dcfce7" : "#fee2e2";
  var statusColor = (l.status === "Active") ? "#166534" : "#991b1b";

  win.document.write('<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1.0"/><title>' + esc(l.name) + ' - Labour Profile</title>');
  win.document.write('<style>' +
    '*{box-sizing:border-box;}' +
    'body{font-family:"Inter",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;background:#f4f6f9;color:#1e293b;margin:0;padding:24px 16px;}' +
    '.card{max-width:760px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:24px;box-shadow:0 8px 24px rgba(15,23,42,0.06);}' +
    '.top{display:flex;align-items:center;gap:20px;flex-wrap:wrap;padding-bottom:18px;border-bottom:1px solid #e2e8f0;margin-bottom:18px;}' +
    '.badge{display:inline-block;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700;background:' + statusBg + ';color:' + statusColor + ';}' +
    '.type-pill{display:inline-block;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:600;background:#eff6ff;color:#1d4ed8;margin-left:6px;}' +
    'h1{margin:0 0 6px 0;font-size:24px;color:#0f172a;}' +
    '.sub{color:#64748b;font-size:13.5px;margin:0 0 10px 0;}' +
    'h3{font-size:15px;color:#0f172a;margin:18px 0 8px 0;}' +
    'table{width:100%;border-collapse:collapse;margin-bottom:12px;}' +
    'td{border:1px solid #e2e8f0;padding:9px 12px;font-size:13.5px;}' +
    '.lbl{width:34%;background:#f8fafc;font-weight:600;color:#334155;}' +
    '.actions{display:flex;gap:10px;margin-top:16px;}' +
    'button{padding:9px 16px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;cursor:pointer;font-size:13.5px;font-weight:600;}' +
    '.btn-primary{background:#2563eb;border-color:#2563eb;color:#fff;}' +
    '@media print{body{background:#fff;padding:0;}.card{box-shadow:none;border:none;}.actions{display:none;}}' +
  '</style></head><body>');
  win.document.write('<div class="card">' +
    '<div class="top">' +
      photoHtml +
      '<div style="flex:1;min-width:200px;">' +
        '<h1>' + esc(l.name) + '</h1>' +
        '<p class="sub">Labour ID: <b>' + esc(l.id) + '</b> &bull; Joined: ' + esc(l.joining || "-") + '</p>' +
        '<span class="badge">' + esc(l.status || "Active") + '</span>' +
        '<span class="type-pill">' + esc(l.type) + '</span>' +
      '</div>' +
    '</div>' +
    '<h3>Basic &amp; Wage Details</h3>' +
    '<table>' +
      '<tr><td class="lbl">Full Name</td><td><b>' + esc(l.name) + '</b></td></tr>' +
      '<tr><td class="lbl">Category / Type</td><td>' + esc(l.type) + '</td></tr>' +
      '<tr><td class="lbl">12-Hr Daily Wage</td><td><b>&#8377;' + esc(l.dailyWage) + '</b> (8h: &#8377;' + rate8h + ' | &#8377;' + hrRate + '/hr)</td></tr>' +
      '<tr><td class="lbl">Mobile Number</td><td>' + esc(l.mobile || "-") + '</td></tr>' +
      '<tr><td class="lbl">Address</td><td>' + esc(l.address || "-") + '</td></tr>' +
      '<tr><td class="lbl">Aadhar / ID No</td><td>' + esc(l.aadhar || "-") + '</td></tr>' +
    '</table>' +
    '<h3>Payment &amp; UPI Details</h3>' +
    '<table>' +
      '<tr><td class="lbl">Preferred Payment Mode</td><td>' + esc(l.paymentMode || "Cash") + '</td></tr>' +
      '<tr><td class="lbl">UPI ID</td><td>' + esc(l.upiId || "-") + '</td></tr>' +
      '<tr><td class="lbl">UPI App</td><td>' + esc(l.upiApp || "-") + '</td></tr>' +
    '</table>' +
    '<h3>Bank Account Details</h3>' +
    '<table>' +
      '<tr><td class="lbl">Account Holder Name</td><td>' + esc(b.accountHolderName || "-") + '</td></tr>' +
      '<tr><td class="lbl">Bank Name</td><td>' + esc(b.bankName || "-") + '</td></tr>' +
      '<tr><td class="lbl">Account Number</td><td>' + esc(b.accountNumber || "-") + '</td></tr>' +
      '<tr><td class="lbl">IFSC Code</td><td>' + esc(b.ifscCode || "-") + '</td></tr>' +
      '<tr><td class="lbl">Branch Name</td><td>' + esc(b.branchName || "-") + '</td></tr>' +
    '</table>' +
    '<div class="actions">' +
      '<button class="btn-primary" onclick="window.print()">&#128438; Print Profile</button>' +
      '<button onclick="window.close()">Close Tab</button>' +
    '</div>' +
  '</div></body></html>');
  win.document.close();
}

// ─── EDIT LABOUR ──────────────────────────────────────────────────────────────
var lastEditedLabourId = null;

function openEdit(id) {
  lastEditedLabourId = id;
  var l = getLabourById(id);
  if (!l) return;
  var b = l.bankDetails || {};

  setElVal("editId",          l.id);
  setElVal("editName",        l.name);
  setElVal("editType",        l.type);
  setElVal("editWage",        l.dailyWage);
  setElVal("editMobile",      (typeof formatIndianMobile === "function" && l.mobile) ? formatIndianMobile(l.mobile) : (l.mobile || ""));
  setElVal("editAddress",     l.address || "");
  setElVal("editJoining",     l.joining || "");
  setElVal("editAadhar",      (typeof formatAadharNumber === "function" && l.aadhar) ? formatAadharNumber(l.aadhar) : (l.aadhar || ""));
  setElVal("editStatus",      l.status);
  setElVal("editPaymentMode", l.paymentMode || "Cash");
  setElVal("editUpiId",       l.upiId || "");
  setElVal("editUpiApp",      l.upiApp || "");
  setElVal("editBankHolder",  b.accountHolderName || "");
  setElVal("editBankName",    b.bankName || "");
  setElVal("editBankAccount", b.accountNumber || "");
  setElVal("editBankIfsc",    b.ifscCode || "");
  setElVal("editBankBranch",  b.branchName || "");

  stopLabourCamera();
  stopPhoneCameraPoll();
  setPhotoPreview(l.photo || "");

  var editMsg = document.getElementById("editMsg");
  if (editMsg) editMsg.innerText = "";
  var editSec = document.getElementById("editSection");
  if (editSec) {
    editSec.style.display = "block";
    editSec.scrollTop = 0;
    setTimeout(function () {
      var nameEl = document.getElementById("editName");
      if (nameEl) nameEl.focus();
    }, 30);
  }
}

document.addEventListener("keydown", function (e) {
  if (e.key === "Escape") {
    var editSec = document.getElementById("editSection");
    if (editSec && editSec.style.display === "block") {
      cancelEdit();
    }
  }
});

function saveEdit() {
  var id      = document.getElementById("editId").value;
  var name    = document.getElementById("editName").value.trim();
  var type    = document.getElementById("editType").value;
  var wage    = document.getElementById("editWage").value;
  var mobile  = document.getElementById("editMobile").value.trim();
  var address = document.getElementById("editAddress").value.trim();
  var joining = document.getElementById("editJoining").value;
  var aadhar  = document.getElementById("editAadhar").value.trim();
  var status  = document.getElementById("editStatus").value;

  var paymentMode = document.getElementById("editPaymentMode").value;
  var upiId       = document.getElementById("editUpiId").value.trim();
  var upiApp      = document.getElementById("editUpiApp").value;
  var bankHolder  = document.getElementById("editBankHolder").value.trim();
  var bankName    = document.getElementById("editBankName").value.trim();
  var bankAccount = document.getElementById("editBankAccount").value.trim();
  var bankIfsc    = document.getElementById("editBankIfsc").value.trim().toUpperCase();
  var bankBranch  = document.getElementById("editBankBranch").value.trim();
  var photoEl     = document.getElementById("labourPhotoData");
  var photo       = photoEl ? photoEl.value : "";

  var msg = document.getElementById("editMsg");

  if (!name)                                    { showMsg(msg, "ERROR: Name is required.", "red");  return; }
  if (!wage || isNaN(wage) || Number(wage) < 0) { showMsg(msg, "ERROR: Enter valid wage.", "red"); return; }

  var labours = getAllLabours();
  var idx = labours.findIndex(function (x) { return x.id === id; });
  if (idx === -1) { showMsg(msg, "ERROR: Labour not found.", "red"); return; }

  labours[idx] = Object.assign({}, labours[idx], {
    name: name, type: type, dailyWage: Number(wage),
    mobile: mobile, address: address, joining: joining,
    aadhar: aadhar, photo: photo, status: status,
    paymentMode: paymentMode, upiId: upiId, upiApp: upiApp,
    bankDetails: {
      accountHolderName: bankHolder,
      bankName:          bankName,
      accountNumber:     bankAccount,
      ifscCode:          bankIfsc,
      branchName:        bankBranch
    }
  });

  saveLabours(labours);
  apiUpdateLabour(labours[idx]);
  stopLabourCamera();
  stopPhoneCameraPoll();
  showMsg(msg, "SUCCESS: Labour updated!", "green");
  refreshAllAdminViews();
  setTimeout(function () {
    cancelEdit();
  }, 600);
}

function cancelEdit() {
  stopLabourCamera();
  stopPhoneCameraPoll();
  var editSec = document.getElementById("editSection");
  if (editSec) editSec.style.display = "none";
  if (lastEditedLabourId) {
    var btn = document.querySelector('button[onclick="openEdit(\'' + lastEditedLabourId + '\')"]');
    if (btn) {
      btn.focus();
      var tr = btn.closest("tr");
      if (tr) {
        tr.classList.add("row-focus");
        setTimeout(function () { tr.classList.remove("row-focus"); }, 1200);
      }
    }
  }
}

function toggleStatus(id) {
  var labours = getAllLabours();
  var idx = labours.findIndex(function (x) { return x.id === id; });
  if (idx === -1) return;
  labours[idx].status = labours[idx].status === "Active" ? "Inactive" : "Active";
  saveLabours(labours);
  apiUpdateLabour(labours[idx]);
  refreshAllAdminViews();
  showNotification(labours[idx].name + " marked " + labours[idx].status, "info");
}

function deleteLabour(id) {
  if (!confirm("Are you sure you want to DELETE this labour? This cannot be undone.")) return;
  saveLabours(getAllLabours().filter(function (x) { return x.id !== id; }));
  apiDeleteLabour(id);
  refreshAllAdminViews();
  showNotification("Labour deleted", "success");
}

// ─── POPULATE DROPDOWNS ───────────────────────────────────────────────────────
function populateLabourDropdowns() {
  var labours = getActiveLabours();
  var opts = labours.map(function (l) {
    return '<option value="' + l.id + '">' + l.name + ' (' + l.type + ')</option>';
  }).join("");

  var advEl  = document.getElementById("advanceLabour");
  var viewEl = document.getElementById("viewAdvanceLabour");
  var miscEl = document.getElementById("miscLabour");
  var txEl   = document.getElementById("transferLabour");
  var fTxEl  = document.getElementById("filterTransferLabour");

  if (advEl)  advEl.innerHTML  = '<option value="">-- Select --</option>' + opts;
  if (viewEl) viewEl.innerHTML = '<option value="">-- Select Labour --</option>' + opts;
  if (miscEl) miscEl.innerHTML = '<option value="COMPANY">Company / Site Expense (General)</option>' + opts;
  if (txEl)   txEl.innerHTML   = '<option value="">-- Select Labour --</option>' + opts;
  if (fTxEl)  fTxEl.innerHTML  = '<option value="All">All Labours</option>' + opts;
}

// ─── BANK & UPI TRANSFERS ─────────────────────────────────────────────────────
function showSelectedLabourBankInfo() {
  var id = document.getElementById("transferLabour").value;
  var preview = document.getElementById("transferBankPreview");
  if (!preview) return;
  if (!id) {
    preview.innerHTML = "<i>Select a labour to view their Bank A/C &amp; UPI ID.</i>";
    return;
  }
  var l = getLabourById(id);
  if (!l) return;

  var b = l.bankDetails || {};
  var bankStr = (b.accountNumber || b.bankName)
    ? ("Bank: <b>" + (b.bankName || "-") + "</b> | A/C: <b>" + (b.accountNumber || "-") + "</b> | IFSC: <b>" + (b.ifscCode || "-") + "</b> | Holder: " + (b.accountHolderName || l.name))
    : "No Bank Account saved";
  var upiStr = l.upiId ? ("UPI ID: <b>" + l.upiId + "</b> (" + (l.upiApp || "UPI") + ")") : "No UPI ID saved";

  preview.innerHTML = "Preferred: <b>" + (l.paymentMode || "Cash") + "</b> &nbsp;|&nbsp; " + upiStr + " &nbsp;|&nbsp; " + bankStr;

  if (l.paymentMode === "UPI" || l.paymentMode === "Bank Transfer" || l.paymentMode === "Cash") {
    setElVal("transferMode", l.paymentMode);
  }
}

function recordTransfer() {
  var labourId = document.getElementById("transferLabour").value;
  var month    = document.getElementById("transferMonth").value;
  var mode     = document.getElementById("transferMode").value;
  var amount   = document.getElementById("transferAmount").value;
  var date     = document.getElementById("transferDate").value;
  var utr      = document.getElementById("transferUtr").value.trim();
  var status   = document.getElementById("transferStatus").value;
  var note     = document.getElementById("transferNote").value.trim();
  var msg      = document.getElementById("transferMsg");

  if (!labourId)                                     { showMsg(msg, "ERROR: Select a labour.", "red");      return; }
  if (!amount || isNaN(amount) || Number(amount) <= 0) { showMsg(msg, "ERROR: Enter valid amount.", "red"); return; }
  if (!date)                                         { showMsg(msg, "ERROR: Select transfer date.", "red"); return; }

  var l = getLabourById(labourId);
  var b = (l && l.bankDetails) ? l.bankDetails : {};
  var bankSnapshot = "Cash";
  if (mode === "UPI") {
    bankSnapshot = (l && l.upiId) ? l.upiId : "UPI";
  } else if (mode === "Bank Transfer") {
    bankSnapshot = (b.bankName || "Bank") + " A/C: " + (b.accountNumber || "-") + " (" + (b.ifscCode || "-") + ")";
  }

  var transfer = {
    id:           generateId("TXN"),
    labourId:     labourId,
    labourName:   l ? l.name : "",
    month:        month,
    amount:       Number(amount),
    date:         date,
    paymentMode:  mode,
    utrNumber:    utr,
    bankSnapshot: bankSnapshot,
    status:       status,
    note:         note,
    createdAt:    new Date().toISOString()
  };

  var transfers = getTransfers();
  transfers.unshift(transfer);
  saveTransfers(transfers);
  apiCreateTransfer(transfer);

  showMsg(msg, "SUCCESS: " + mode + " of \u20B9" + amount + " recorded for " + (l ? l.name : "labour") + "!", "green");
  setElVal("transferAmount", "");
  setElVal("transferUtr", "");
  setElVal("transferNote", "");
  renderTransfers();
  refreshOverview();
}

function renderTransfers() {
  var tbody = document.getElementById("transferTableBody");
  if (!tbody) return;

  var fLabourEl = document.getElementById("filterTransferLabour");
  var fModeEl   = document.getElementById("filterTransferMode");
  var filterLabour = fLabourEl ? fLabourEl.value : "All";
  var filterMode   = fModeEl   ? fModeEl.value   : "All";
  var transfers    = getTransfers();

  if (filterLabour !== "All") transfers = transfers.filter(function (t) { return t.labourId === filterLabour; });
  if (filterMode   !== "All") transfers = transfers.filter(function (t) { return t.paymentMode === filterMode; });

  if (transfers.length === 0) {
    tbody.innerHTML = '<tr><td colspan="11" align="center">No transfers recorded yet.</td></tr>';
    return;
  }

  tbody.innerHTML = transfers.map(function (t, i) {
    var l = getLabourById(t.labourId);
    var lName = t.labourName || (l ? l.name : t.labourId);
    return '<tr>' +
      '<td>' + (i + 1) + '</td>' +
      '<td>' + t.date + '</td>' +
      '<td>' + lName + '</td>' +
      '<td>' + (t.month || "-") + '</td>' +
      '<td>' + t.paymentMode + '</td>' +
      '<td>' + (t.bankSnapshot || "-") + '</td>' +
      '<td>' + (t.utrNumber || "-") + '</td>' +
      '<td><b>&#8377;' + t.amount + '</b></td>' +
      '<td>' + t.status + '</td>' +
      '<td>' + (t.note || "-") + '</td>' +
      '<td><button onclick="deleteTransfer(\'' + t.id + '\')">Delete</button></td>' +
    '</tr>';
  }).join("");
}

function deleteTransfer(id) {
  if (!confirm("Delete this transfer record?")) return;
  saveTransfers(getTransfers().filter(function (t) { return t.id !== id; }));
  apiDeleteTransfer(id);
  renderTransfers();
  refreshOverview();
  showNotification("Transfer record deleted", "success");
}

// ─── WAGE SUMMARY (ADMIN VIEW) ────────────────────────────────────────────────
function loadWageSummary() {
  var month = document.getElementById("summaryMonth").value;
  if (!month) { alert("Please select a month."); return; }

  var labours = getActiveLabours();
  var grandTotal = 0;

  var rows = labours.map(function (l, i) {
    var stats   = calcMonthStats(l.id, month, l.dailyWage);
    var advance = calcMonthAdvance(l.id, month);
    var net     = stats.gross - advance;
    grandTotal += net;
    return '<tr>' +
      '<td>' + (i + 1) + '</td>' +
      '<td>' + l.name + '</td>' +
      '<td>' + l.type + '</td>' +
      '<td>&#8377;' + l.dailyWage + '</td>' +
      '<td>' + stats.totalDaysEquivalent + ' days (' + stats.totalHours + ' hrs)</td>' +
      '<td>&#8377;' + stats.gross.toFixed(2) + '</td>' +
      '<td>&#8377;' + advance.toFixed(2) + '</td>' +
      '<td>&#8377;' + net.toFixed(2) + '</td>' +
    '</tr>';
  });

  document.getElementById("summaryBody").innerHTML = rows.join("") || '<tr><td colspan="8" align="center">No data.</td></tr>';
  document.getElementById("grandTotal").innerText = grandTotal.toFixed(2);
  document.getElementById("wageSummarySection").style.display = "block";
}

// ─── ADVANCES ─────────────────────────────────────────────────────────────────
function addAdvance() {
  var labourId = document.getElementById("advanceLabour").value;
  var amount   = document.getElementById("advanceAmt").value;
  var date     = document.getElementById("advanceDate").value;
  var mode     = document.getElementById("advanceMode").value;
  var utr      = document.getElementById("advanceUtr").value.trim();
  var note     = document.getElementById("advanceNote").value.trim();
  var msg      = document.getElementById("advanceMsg");

  if (!labourId)                                     { showMsg(msg, "ERROR: Select a labour.", "red");      return; }
  if (!amount || isNaN(amount) || Number(amount) <= 0) { showMsg(msg, "ERROR: Enter valid amount.", "red"); return; }
  if (!date)                                         { showMsg(msg, "ERROR: Select date.", "red");          return; }

  var adv = {
    id:          generateId("ADV"),
    labourId:    labourId,
    amount:      Number(amount),
    date:        date,
    paymentMode: mode,
    utrNumber:   utr,
    note:        note,
    createdAt:   new Date().toISOString()
  };

  var advances = getAdvances();
  advances.push(adv);
  saveAdvances(advances);
  apiCreateAdvance(adv);

  showMsg(msg, "SUCCESS: Advance of \u20B9" + amount + " (" + mode + ") recorded.", "green");
  setElVal("advanceAmt", "");
  setElVal("advanceUtr", "");
  setElVal("advanceNote", "");
  viewAdvances();
}

function viewAdvances() {
  var viewEl  = document.getElementById("viewAdvanceLabour");
  var monthEl = document.getElementById("viewAdvanceMonth");
  var div     = document.getElementById("advanceList");
  if (!viewEl || !div) return;

  var labourId = viewEl.value;
  var month    = monthEl ? monthEl.value : "";
  if (!labourId) { div.innerHTML = ""; return; }

  var advances = getAdvances().filter(function (a) {
    if (a.labourId !== labourId) return false;
    if (month && String(a.date || "").indexOf(month) !== 0) return false;
    return true;
  });
  if (advances.length === 0) { div.innerHTML = "<p>No advances recorded for this labour.</p>"; return; }

  var total = 0;
  var rows = advances.map(function (a, i) {
    total += Number(a.amount) || 0;
    return '<tr>' +
      '<td>' + (i + 1) + '</td>' +
      '<td>' + a.date + '</td>' +
      '<td>' + (a.paymentMode || "Cash") + '</td>' +
      '<td>' + (a.utrNumber || "-") + '</td>' +
      '<td>&#8377;' + a.amount + '</td>' +
      '<td>' + (a.note || "-") + '</td>' +
      '<td>' +
        '<button type="button" onclick="openEditAdvance(\'' + a.id + '\')">Edit</button> ' +
        '<button type="button" onclick="deleteAdvance(\'' + a.id + '\')">Delete</button>' +
      '</td>' +
    '</tr>';
  }).join("");

  div.innerHTML = '<br/><table border="1" cellpadding="6" cellspacing="0">' +
    '<thead><tr><th>Sr.</th><th>Date</th><th>Mode</th><th>UTR / Ref</th><th>Amount (&#8377;)</th><th>Note</th><th>Action</th></tr></thead>' +
    '<tbody>' + rows + '</tbody>' +
    '<tfoot><tr><td colspan="4"><b>Total</b></td><td><b>&#8377;' + total + '</b></td><td colspan="2"></td></tr></tfoot>' +
    '</table>';
}

function openEditAdvance(id) {
  var adv = getAdvances().find(function (a) { return a.id === id; });
  if (!adv) return;
  setElVal("editAdvanceId", adv.id);
  setElVal("editAdvanceAmt", adv.amount);
  setElVal("editAdvanceDate", adv.date || "");
  setElVal("editAdvanceMode", adv.paymentMode || "Cash");
  setElVal("editAdvanceUtr", adv.utrNumber || "");
  setElVal("editAdvanceNote", adv.note || "");
  var msg = document.getElementById("editAdvanceMsg");
  if (msg) msg.innerText = "";
  var sec = document.getElementById("editAdvanceSection");
  if (sec) {
    sec.style.display = "block";
    sec.scrollIntoView({ behavior: "smooth" });
  }
}

function saveEditAdvance() {
  var id     = document.getElementById("editAdvanceId").value;
  var amount = document.getElementById("editAdvanceAmt").value;
  var date   = document.getElementById("editAdvanceDate").value;
  var mode   = document.getElementById("editAdvanceMode").value;
  var utr    = document.getElementById("editAdvanceUtr").value.trim().toUpperCase();
  var note   = document.getElementById("editAdvanceNote").value.trim();
  var msg    = document.getElementById("editAdvanceMsg");

  if (!amount || isNaN(amount) || Number(amount) <= 0) { showMsg(msg, "ERROR: Enter valid amount.", "red"); return; }
  if (!date) { showMsg(msg, "ERROR: Select date.", "red"); return; }

  var advances = getAdvances();
  var idx = advances.findIndex(function (a) { return a.id === id; });
  if (idx === -1) { showMsg(msg, "ERROR: Advance record not found.", "red"); return; }

  advances[idx] = Object.assign({}, advances[idx], {
    amount: Number(amount),
    date: date,
    paymentMode: mode,
    utrNumber: utr,
    note: note
  });

  saveAdvances(advances);
  apiUpdateAdvance(advances[idx]);
  showMsg(msg, "SUCCESS: Advance updated!", "green");
  viewAdvances();
  setTimeout(cancelEditAdvance, 600);
}

function cancelEditAdvance() {
  var sec = document.getElementById("editAdvanceSection");
  if (sec) sec.style.display = "none";
}

function deleteAdvance(id) {
  if (!confirm("Delete this advance record?")) return;
  saveAdvances(getAdvances().filter(function (a) { return a.id !== id; }));
  apiDeleteAdvance(id);
  cancelEditAdvance();
  viewAdvances();
  showNotification("Advance record deleted!", "success");
}

// ─── MISCELLANEOUS EXPENSES (CHAI, FARE, FOOD, OTHER) ─────────────────────────
function addMiscExpense() {
  var labourId = (document.getElementById("miscLabour").value || "").trim() || "COMPANY";
  var category = document.getElementById("miscCategory").value;
  var amount   = document.getElementById("miscAmt").value;
  var date     = document.getElementById("miscDate").value;
  var note     = document.getElementById("miscNote").value.trim();
  var msg      = document.getElementById("miscMsg");

  if (!amount || isNaN(amount) || Number(amount) <= 0) { showMsg(msg, "ERROR: Enter valid amount.", "red"); return; }
  if (!date)                                         { showMsg(msg, "ERROR: Select date.", "red");          return; }

  var item = {
    id:        generateId("MISC"),
    labourId:  labourId,
    category:  category,
    amount:    Number(amount),
    date:      date,
    note:      note,
    createdAt: new Date().toISOString()
  };

  var list = getMiscExpenses();
  list.push(item);
  saveMiscExpenses(list);
  apiCreateMiscExpense(item);

  showMsg(msg, "SUCCESS: Misc expense of \u20B9" + amount + " (" + category + ") saved.", "green");
  setElVal("miscAmt", "");
  setElVal("miscNote", "");
  renderMiscExpenses();
}

function renderMiscExpenses() {
  var div = document.getElementById("miscExpenseList");
  if (!div) return;
  var monthEl = document.getElementById("miscFilterMonth");
  var month = monthEl ? monthEl.value : "";
  var labours = getAllLabours();
  var list = getMiscExpenses().filter(function (x) {
    return !month || String(x.date || "").indexOf(month) === 0;
  });

  if (list.length === 0) {
    div.innerHTML = "<p>No miscellaneous expenses recorded" + (month ? " for " + month : "") + ".</p>";
    return;
  }

  var total = 0;
  var rows = list.map(function (x, i) {
    var lab = (x.labourId && x.labourId !== "COMPANY") ? labours.find(function (l) { return l.id === x.labourId; }) : null;
    var who = (x.labourId === "COMPANY" || !x.labourId) ? "Company / Site" : (lab ? lab.name : x.labourId);
    var amt = Number(x.amount) || 0;
    total += amt;
    return '<tr>' +
      '<td>' + (i + 1) + '</td>' +
      '<td>' + x.date + '</td>' +
      '<td><b>' + who + '</b></td>' +
      '<td>' + (x.category || "Other") + '</td>' +
      '<td>' + (x.note || "-") + '</td>' +
      '<td><b>&#8377;' + amt + '</b></td>' +
      '<td><button type="button" onclick="deleteMiscExpense(\'' + x.id + '\')">Delete</button></td>' +
    '</tr>';
  }).join("");

  div.innerHTML = '<br/><table border="1" cellpadding="6" cellspacing="0">' +
    '<thead><tr><th>Sr.</th><th>Date</th><th>Labour</th><th>Category</th><th>Note</th><th>Amount (&#8377;)</th><th>Action</th></tr></thead>' +
    '<tbody>' + rows + '</tbody>' +
    '<tfoot><tr><td colspan="5"><b>Total</b></td><td><b>&#8377;' + total + '</b></td><td></td></tr></tfoot>' +
    '</table>';
}

function deleteMiscExpense(id) {
  if (!confirm("Delete this miscellaneous expense?")) return;
  saveMiscExpenses(getMiscExpenses().filter(function (x) { return x.id !== id; }));
  apiDeleteMiscExpense(id);
  renderMiscExpenses();
  showNotification("Miscellaneous expense deleted!", "success");
}

// ─── SITE CHALLANS ────────────────────────────────────────────────────────────
function addChallan() {
  var challanNo = document.getElementById("challanNo").value.trim().toUpperCase();
  var date      = document.getElementById("challanDate").value;
  var partyName = document.getElementById("challanParty").value.trim().toUpperCase();
  var vehicleNo = document.getElementById("challanVehicle").value.trim().toUpperCase();
  var material  = document.getElementById("challanMaterial").value.trim().toUpperCase();
  var quantity  = document.getElementById("challanQty").value.trim();
  var amount    = document.getElementById("challanAmt").value;
  var status    = document.getElementById("challanStatus").value;
  var note      = document.getElementById("challanNote").value.trim();
  var photoEl   = document.getElementById("labourPhotoData");
  var photo     = photoEl ? photoEl.value : "";
  var msg       = document.getElementById("challanMsg");

  if (!challanNo) { showMsg(msg, "ERROR: Challan No is required.", "red"); return; }
  if (!date)      { showMsg(msg, "ERROR: Date is required.", "red"); return; }
  if (!partyName) { showMsg(msg, "ERROR: Supplier / Party Name is required.", "red"); return; }
  if (!material)  { showMsg(msg, "ERROR: Material / Item is required.", "red"); return; }

  var item = {
    id:        generateId("CHL"),
    challanNo: challanNo,
    date:      date,
    partyName: partyName,
    vehicleNo: vehicleNo,
    material:  material,
    quantity:  quantity,
    amount:    Number(amount) || 0,
    status:    status || "Received",
    photo:     photo,
    note:      note,
    createdAt: new Date().toISOString()
  };

  var list = getChallans();
  list.unshift(item);
  saveChallans(list);
  apiCreateChallan(item);

  showMsg(msg, "SUCCESS: Challan '" + challanNo + "' saved!", "green");
  ["challanNo", "challanParty", "challanVehicle", "challanMaterial", "challanQty", "challanAmt", "challanNote"].forEach(function (id) {
    setElVal(id, "");
  });
  setElVal("challanStatus", "Received");
  removeLabourPhoto();
  stopLabourCamera();
  stopPhoneCameraPoll();
  renderChallans();
}

function renderChallans() {
  var div = document.getElementById("challanList");
  if (!div) return;
  var monthEl = document.getElementById("challanFilterMonth");
  var searchEl = document.getElementById("challanSearch");
  var month = monthEl ? monthEl.value : "";
  var q = searchEl ? searchEl.value.trim().toLowerCase() : "";

  var list = getChallans().filter(function (c) {
    if (month && String(c.date || "").indexOf(month) !== 0) return false;
    if (q) {
      var hay = (c.challanNo + " " + c.partyName + " " + c.material + " " + (c.vehicleNo || "")).toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }
    return true;
  });

  if (list.length === 0) {
    div.innerHTML = "<p>No challans recorded" + (month ? " for " + month : "") + ".</p>";
    return;
  }

  var total = 0;
  var rows = list.map(function (c, i) {
    var amt = Number(c.amount) || 0;
    total += amt;
    var photoCell = c.photo
      ? '<img src="' + c.photo + '" alt="Challan" onclick="openChallanPhotoTab(\'' + c.id + '\')" title="Click to view challan photo" style="width:38px;height:38px;object-fit:cover;border-radius:6px;border:1px solid #cbd5e1;cursor:pointer;"/>'
      : '-';
    return '<tr>' +
      '<td>' + (i + 1) + '</td>' +
      '<td>' + photoCell + '</td>' +
      '<td><b>' + c.challanNo + '</b></td>' +
      '<td>' + c.date + '</td>' +
      '<td>' + c.partyName + '</td>' +
      '<td>' + (c.vehicleNo || "-") + '</td>' +
      '<td>' + c.material + '</td>' +
      '<td>' + (c.quantity || "-") + '</td>' +
      '<td>&#8377;' + amt + '</td>' +
      '<td>' + (c.status || "Received") + '</td>' +
      '<td><div class="action-group">' +
        '<button type="button" class="btn-edit" onclick="printChallan(\'' + c.id + '\')">Print</button>' +
        '<button type="button" class="btn-del" onclick="deleteChallan(\'' + c.id + '\')">Delete</button>' +
      '</div></td>' +
    '</tr>';
  }).join("");

  div.innerHTML = '<br/><table border="1" cellpadding="6" cellspacing="0">' +
    '<thead><tr><th>Sr.</th><th>Photo</th><th>Challan No</th><th>Date</th><th>Party / Supplier</th><th>Vehicle</th><th>Material</th><th>Qty</th><th>Amount (&#8377;)</th><th>Status</th><th>Action</th></tr></thead>' +
    '<tbody>' + rows + '</tbody>' +
    '<tfoot><tr><td colspan="8"><b>Total (' + list.length + ' Challans)</b></td><td><b>&#8377;' + total + '</b></td><td colspan="2"></td></tr></tfoot>' +
    '</table>';
}

function openChallanPhotoTab(id) {
  var c = getChallans().find(function (x) { return x.id === id; });
  if (!c || !c.photo) return;
  var win = window.open("", "_blank");
  if (!win) { alert("Popup blocked! Please allow popups."); return; }
  win.document.write('<!DOCTYPE html><html><head><title>Challan Photo - ' + String(c.challanNo || "").replace(/</g, "&lt;") + '</title>' +
    '<style>body{font-family:Arial,sans-serif;background:#f4f6f9;margin:0;padding:20px;text-align:center;}img{max-width:100%;max-height:82vh;border-radius:10px;border:1px solid #cbd5e1;box-shadow:0 8px 24px rgba(0,0,0,.1);}</style>' +
    '</head><body>' +
    '<h3>Challan: ' + String(c.challanNo || "").replace(/</g, "&lt;") + ' &bull; ' + String(c.partyName || "").replace(/</g, "&lt;") + ' (' + String(c.date || "") + ')</h3>' +
    '<img src="' + c.photo + '" alt="Challan Photo"/>' +
    '</body></html>');
  win.document.close();
}

function deleteChallan(id) {
  if (!confirm("Delete this challan?")) return;
  saveChallans(getChallans().filter(function (c) { return c.id !== id; }));
  apiDeleteChallan(id);
  renderChallans();
  showNotification("Challan deleted!", "success");
}

function printChallan(id) {
  var c = getChallans().find(function (x) { return x.id === id; });
  if (!c) return;
  function esc(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
  var win = window.open("", "_blank");
  if (!win) { alert("Popup blocked! Please allow popups to print."); return; }
  win.document.write('<!DOCTYPE html><html><head><title>Challan - ' + esc(c.challanNo) + '</title>' +
    '<style>@page{size:A4 portrait;margin:14mm;}body{font-family:Arial,sans-serif;font-size:12px;color:#111;}h2{margin:0 0 6px 0;}table{width:100%;border-collapse:collapse;margin:12px 0;}th,td{border:1px solid #111;padding:7px 9px;}th{background:#f1f5f9;text-align:left;}.sigs{display:flex;justify-content:space-between;margin-top:44px;font-weight:700;}</style>' +
    '</head><body>' +
    '<h2>MTS DECOR &mdash; SITE DELIVERY / MATERIAL CHALLAN</h2>' +
    '<p><b>Challan No:</b> ' + esc(c.challanNo) + ' &nbsp;|&nbsp; <b>Date:</b> ' + esc(c.date) + ' &nbsp;|&nbsp; <b>Status:</b> ' + esc(c.status) + '</p>' +
    '<table>' +
      '<tr><th style="width:30%;">Supplier / Party Name</th><td><b>' + esc(c.partyName) + '</b></td></tr>' +
      '<tr><th>Vehicle Number</th><td>' + esc(c.vehicleNo || "-") + '</td></tr>' +
      '<tr><th>Material / Item</th><td>' + esc(c.material) + '</td></tr>' +
      '<tr><th>Quantity / Unit</th><td>' + esc(c.quantity || "-") + '</td></tr>' +
      '<tr><th>Amount</th><td><b>&#8377;' + (Number(c.amount) || 0) + '</b></td></tr>' +
      '<tr><th>Remarks</th><td>' + esc(c.note || "-") + '</td></tr>' +
    '</table>' +
    (c.photo ? '<div style="margin-top:12px;"><b>Challan Photo:</b><br/><img src="' + c.photo + '" style="max-width:340px;max-height:340px;margin-top:6px;border:1px solid #111;"/></div>' : '') +
    '<div class="sigs"><span>Supplier / Driver Sign: ___________________</span><span>Site Incharge Sign: ___________________</span></div>' +
    '</body></html>');
  win.document.close();
  win.focus();
  setTimeout(function () { win.print(); }, 300);
}

function printLabourAdvances(mode) {
  var viewEl  = document.getElementById("viewAdvanceLabour");
  var monthEl = document.getElementById("viewAdvanceMonth");
  var month   = monthEl ? monthEl.value : "";
  var allAdv  = getAdvances();
  var labours = getAllLabours();

  function esc(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  var sectionsHtml = "";
  var grandTotal = 0;

  if (mode === "single") {
    var labourId = viewEl ? viewEl.value : "";
    if (!labourId) {
      showNotification("Please select a labour first to print their advance slip.", "error");
      return;
    }
    var l = getLabourById(labourId);
    if (!l) {
      showNotification("Labour not found.", "error");
      return;
    }
    var list = allAdv.filter(function (a) {
      if (a.labourId !== labourId) return false;
      if (month && String(a.date || "").indexOf(month) !== 0) return false;
      return true;
    }).sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });

    if (list.length === 0) {
      showNotification("No advances found for " + l.name + (month ? " in " + month : "") + ".", "info");
      return;
    }

    var total = 0;
    var rows = list.map(function (a, i) {
      var amt = Number(a.amount) || 0;
      total += amt;
      return '<tr>' +
        '<td align="center">' + (i + 1) + '</td>' +
        '<td>' + esc(a.date) + '</td>' +
        '<td>' + esc(a.paymentMode || "Cash") + '</td>' +
        '<td>' + esc(a.utrNumber || "-") + '</td>' +
        '<td align="right">&#8377;' + amt + '</td>' +
        '<td>' + esc(a.note || "-") + '</td>' +
      '</tr>';
    }).join("");

    sectionsHtml =
      '<div class="slip-header">' +
        '<h2>ADVANCE (KHARCHA) STATEMENT</h2>' +
        '<p><b>Labour Name:</b> ' + esc(l.name) + ' (' + esc(l.type) + ') &nbsp;|&nbsp; <b>ID:</b> ' + esc(l.id) + ' &nbsp;|&nbsp; <b>Mobile:</b> ' + esc(l.mobile || "-") + '</p>' +
        '<p><b>Period:</b> ' + (month ? esc(month) : "All Dates") + ' &nbsp;|&nbsp; <b>Printed On:</b> ' + todayString() + '</p>' +
      '</div>' +
      '<table>' +
        '<thead><tr><th>Sr.</th><th>Date</th><th>Mode</th><th>UTR / Ref</th><th>Amount (&#8377;)</th><th>Note</th></tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
        '<tfoot><tr><td colspan="4" align="right"><b>Total Advance</b></td><td align="right"><b>&#8377;' + total + '</b></td><td></td></tr></tfoot>' +
      '</table>';
  } else {
    var filtered = allAdv.filter(function (a) {
      if (month && String(a.date || "").indexOf(month) !== 0) return false;
      return true;
    }).sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });

    if (filtered.length === 0) {
      showNotification("No advances found" + (month ? " for " + month : "") + ".", "info");
      return;
    }

    var rowsAll = filtered.map(function (a, i) {
      var l = labours.find(function (x) { return x.id === a.labourId; });
      var amt = Number(a.amount) || 0;
      grandTotal += amt;
      return '<tr>' +
        '<td align="center">' + (i + 1) + '</td>' +
        '<td>' + esc(a.date) + '</td>' +
        '<td><b>' + esc(l ? l.name : a.labourId) + '</b></td>' +
        '<td>' + esc(l ? l.type : "-") + '</td>' +
        '<td>' + esc(a.paymentMode || "Cash") + '</td>' +
        '<td>' + esc(a.utrNumber || "-") + '</td>' +
        '<td align="right">&#8377;' + amt + '</td>' +
        '<td>' + esc(a.note || "-") + '</td>' +
      '</tr>';
    }).join("");

    sectionsHtml =
      '<div class="slip-header">' +
        '<h2>ALL LABOURS - ADVANCE (KHARCHA) REGISTER</h2>' +
        '<p><b>Period:</b> ' + (month ? esc(month) : "All Dates") + ' &nbsp;|&nbsp; <b>Total Entries:</b> ' + filtered.length + ' &nbsp;|&nbsp; <b>Printed On:</b> ' + todayString() + '</p>' +
      '</div>' +
      '<table>' +
        '<thead><tr><th>Sr.</th><th>Date</th><th>Labour Name</th><th>Type</th><th>Mode</th><th>UTR / Ref</th><th>Amount (&#8377;)</th><th>Note</th></tr></thead>' +
        '<tbody>' + rowsAll + '</tbody>' +
        '<tfoot><tr><td colspan="6" align="right"><b>Grand Total</b></td><td align="right"><b>&#8377;' + grandTotal + '</b></td><td></td></tr></tfoot>' +
      '</table>';
  }

  var printWin = window.open("", "_blank");
  if (!printWin) { alert("Popup blocked! Please allow popups to print."); return; }

  printWin.document.write('<!DOCTYPE html><html><head><title>Labour Advance Print</title>');
  printWin.document.write('<style>' +
    '@page{size:A4 portrait;margin:12mm;}' +
    'body{font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#111;margin:0;}' +
    '.slip-header{border-bottom:2px solid #111;padding-bottom:8px;margin-bottom:14px;}' +
    '.slip-header h2{margin:0 0 6px 0;font-size:16px;}' +
    '.slip-header p{margin:3px 0;font-size:12px;}' +
    'table{width:100%;border-collapse:collapse;margin-bottom:28px;}' +
    'th,td{border:1px solid #111;padding:6px 8px;font-size:11.5px;}' +
    'th{background:#f1f5f9;text-align:left;}' +
    '.sig-row{display:flex;justify-content:space-between;margin-top:36px;font-size:12px;font-weight:700;}' +
  '</style></head><body>');
  printWin.document.write(sectionsHtml);
  printWin.document.write('<div class="sig-row"><span>Admin / Site Incharge Sign: ____________________</span><span>Labour Signature: ____________________</span></div>');
  printWin.document.write('</body></html>');
  printWin.document.close();
  printWin.focus();
  setTimeout(function () { printWin.print(); }, 300);
}

// ─── UTILITY ──────────────────────────────────────────────────────────────────
function showMsg(el, text, color) {
  if (el) {
    el.innerText   = text;
    el.style.color = color;
  }
  showNotification(text, color);
}
