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
  setElVal("transferDate",  today);
  setElVal("summaryMonth",  month);
  setElVal("transferMonth", month);

  try { refreshAllAdminViews(); } catch (e) { console.error(e); }

  syncFromBackend(function (status) {
    var statusEl = document.getElementById("dbStatus");
    if (statusEl) statusEl.innerText = status.label;
    try { refreshAllAdminViews(); } catch (e) { console.error(e); }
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

  var labours = getActiveLabours();
  if (totalEl)  totalEl.innerText  = labours.length;
  if (mistryEl) mistryEl.innerText = labours.filter(function (l) { return l.type === "Mistry"; }).length;
  if (helperEl) helperEl.innerText = labours.filter(function (l) { return l.type === "Helper"; }).length;

  if (paidEl) {
    var totalPaid = getTransfers()
      .filter(function (t) { return t.status === "Completed"; })
      .reduce(function (s, t) { return s + Number(t.amount || 0); }, 0);
    paidEl.innerText = totalPaid;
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
      ? '<img src="' + l.photo + '" alt="" style="width:36px;height:36px;object-fit:cover;border-radius:8px;border:1px solid #cbd5e1;vertical-align:middle;margin-right:8px;"/>'
      : '';

    return '<tr>' +
      '<td>' + (i + 1) + '</td>' +
      '<td><div style="display:flex;align-items:center;">' + photoThumb + '<div><b>' + l.name + '</b><br/><small>' + (l.address || "") + '</small></div></div></td>' +
      '<td>' + l.type + '</td>' +
      '<td>&#8377;' + l.dailyWage + '</td>' +
      '<td>' + (l.mobile || "-") + '</td>' +
      '<td>' + (l.paymentMode || "Cash") + '</td>' +
      '<td>' + upiText + '</td>' +
      '<td>' + bankText + '</td>' +
      '<td>' + l.status + '</td>' +
      '<td>' +
        '<button onclick="openEdit(\'' + l.id + '\')">Edit</button> ' +
        '<button onclick="toggleStatus(\'' + l.id + '\')">' + (l.status === "Active" ? "Deactivate" : "Activate") + '</button> ' +
        '<button onclick="deleteLabour(\'' + l.id + '\')">Delete</button>' +
      '</td>' +
    '</tr>';
  }).join("");
}

// ─── EDIT LABOUR ──────────────────────────────────────────────────────────────
function openEdit(id) {
  var l = getLabourById(id);
  if (!l) return;
  var b = l.bankDetails || {};

  setElVal("editId",          l.id);
  setElVal("editName",        l.name);
  setElVal("editType",        l.type);
  setElVal("editWage",        l.dailyWage);
  setElVal("editMobile",      l.mobile  || "");
  setElVal("editAddress",     l.address || "");
  setElVal("editJoining",     l.joining || "");
  setElVal("editAadhar",      l.aadhar  || "");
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
    editSec.scrollIntoView();
  }
}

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
    var editSec = document.getElementById("editSection");
    if (editSec) editSec.style.display = "none";
  }, 800);
}

function cancelEdit() {
  stopLabourCamera();
  stopPhoneCameraPoll();
  var editSec = document.getElementById("editSection");
  if (editSec) editSec.style.display = "none";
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
  var txEl   = document.getElementById("transferLabour");
  var fTxEl  = document.getElementById("filterTransferLabour");

  if (advEl)  advEl.innerHTML  = '<option value="">-- Select --</option>' + opts;
  if (viewEl) viewEl.innerHTML = '<option value="">-- Select Labour --</option>' + opts;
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
    return '<tr><td>' + (i+1) + '</td><td>' + a.date + '</td><td>' + (a.paymentMode || "Cash") + '</td><td>' + (a.utrNumber || "-") + '</td><td>&#8377;' + a.amount + '</td><td>' + (a.note || "-") + '</td></tr>';
  }).join("");

  div.innerHTML = '<br/><table border="1" cellpadding="6" cellspacing="0">' +
    '<thead><tr><th>Sr.</th><th>Date</th><th>Mode</th><th>UTR / Ref</th><th>Amount (&#8377;)</th><th>Note</th></tr></thead>' +
    '<tbody>' + rows + '</tbody>' +
    '<tfoot><tr><td colspan="4"><b>Total</b></td><td><b>&#8377;' + total + '</b></td><td></td></tr></tfoot>' +
    '</table>';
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
