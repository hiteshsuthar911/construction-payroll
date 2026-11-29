/**
 * clerk-auth.js
 * Clerk-only authentication controller for Construction Payroll.
 * Initializes Clerk JS using the publishable key from /api/clerk-config,
 * mounts Sign-In, Sign-Up, and UserButton controls, and gates all portals.
 */

(function () {
  var adminSubpageInitialized = false;
  var signInMounted = false;
  var userButtonMounted = false;

  function applyAuthState() {
    if (!window.Clerk) return;
    renderClerkAuthBar();

    var isSignedIn = !!window.Clerk.user;
    var hasAdminDash = !!document.getElementById("adminDashboard");
    var hasSupDash = !!document.getElementById("supDashboard");
    var isAdminSubpage = !hasAdminDash && !hasSupDash && typeof initAdminPageData === "function";
    var signInContainer = document.getElementById("clerkSignInContainer");

    if (isSignedIn) {
      if (signInContainer && signInMounted && typeof window.Clerk.unmountSignIn === "function") {
        try { window.Clerk.unmountSignIn(signInContainer); } catch (e) {}
        signInMounted = false;
      }
      if (hasAdminDash && typeof showAdminDashboard === "function") {
        showAdminDashboard();
      }
      if (hasSupDash && typeof showSupDashboard === "function") {
        showSupDashboard();
      }
      if (isAdminSubpage && !adminSubpageInitialized) {
        adminSubpageInitialized = true;
        initAdminPageData();
      }
    } else {
      if (hasAdminDash && typeof hideAdminDashboard === "function") {
        hideAdminDashboard();
      }
      if (hasSupDash && typeof hideSupDashboard === "function") {
        hideSupDashboard();
      }
      if (signInContainer && !signInMounted && typeof window.Clerk.mountSignIn === "function") {
        signInContainer.innerHTML = "";
        signInMounted = true;
        try {
          window.Clerk.mountSignIn(signInContainer);
        } catch (err) {
          signInMounted = false;
          signInContainer.innerHTML = "<p style='color:#b91c1c;'>Could not mount Clerk Sign-In: " + (err && err.message ? err.message : "Unknown error") + "</p>";
        }
      }
      if (isAdminSubpage) {
        window.location.href = "admin.html";
      }
    }
  }

  function showClerkLoadError(msg) {
    var signInContainer = document.getElementById("clerkSignInContainer");
    if (signInContainer) {
      signInContainer.innerHTML = "<p style='color:#b91c1c; text-align:center;'>" + msg + "</p>";
    }
    var bar = document.getElementById("clerkAuthBar");
    if (bar) {
      bar.innerHTML = "<small style='color:#b91c1c;'>" + msg + "</small>";
    }
  }

  function getClerkFrontendApi(pk) {
    try {
      var parts = pk.split("_");
      if (parts.length >= 3) {
        var decoded = atob(parts.slice(2).join("_"));
        return decoded.replace(/\$$/, "");
      }
    } catch (e) {}
    return "lucky-kitten-7463.clerk.accounts.dev";
  }

  function loadScript(src, attrs, onLoad, onError) {
    var s = document.createElement("script");
    s.async = false;
    s.crossOrigin = "anonymous";
    s.type = "text/javascript";
    if (attrs) {
      Object.keys(attrs).forEach(function (k) { s.setAttribute(k, attrs[k]); });
    }
    s.src = src;
    s.onload = onLoad;
    s.onerror = onError;
    document.head.appendChild(s);
  }

  function initClerkUI() {
    var signInContainer = document.getElementById("clerkSignInContainer");
    if (signInContainer && !signInContainer.innerHTML.trim()) {
      signInContainer.innerHTML = "<p style='color:#64748b;'>Loading Clerk Sign-In...</p>";
    }

    fetch("/api/clerk-config")
      .then(function (r) { return r.json(); })
      .then(function (cfg) {
        if (!cfg || !cfg.publishableKey) {
          showClerkLoadError("Clerk keys missing on server. Add CLERK_PUBLISHABLE_KEY &amp; CLERK_SECRET_KEY in Environment Variables.");
          return;
        }

        var fapi = getClerkFrontendApi(cfg.publishableKey);
        var uiUrl = "https://" + fapi + "/npm/@clerk/ui@1/dist/ui.browser.js";
        var clerkUrl = "https://" + fapi + "/npm/@clerk/clerk-js@6/dist/clerk.browser.js";

        loadScript(
          uiUrl,
          null,
          function () {
            loadScript(
              clerkUrl,
              { "data-clerk-publishable-key": cfg.publishableKey },
              function () {
                if (!window.Clerk) {
                  showClerkLoadError("Clerk failed to initialize.");
                  return;
                }
                var loadOpts = window.__internal_ClerkUICtor
                  ? { ui: { ClerkUI: window.__internal_ClerkUICtor } }
                  : undefined;
                window.Clerk.load(loadOpts)
                  .then(function () {
                    applyAuthState();
                    if (typeof window.Clerk.addListener === "function") {
                      window.Clerk.addListener(function () {
                        applyAuthState();
                      });
                    }
                  })
                  .catch(function (err) {
                    showClerkLoadError("Clerk load error: " + (err && err.message ? err.message : "Unknown error"));
                  });
              },
              function () { showClerkLoadError("Failed to load Clerk JS."); }
            );
          },
          function () { showClerkLoadError("Failed to load Clerk UI bundle."); }
        );
      })
      .catch(function () {
        showClerkLoadError("Unable to reach /api/clerk-config.");
      });
  }

  function renderClerkAuthBar() {
    var bar = document.getElementById("clerkAuthBar");
    if (!bar || !window.Clerk) return;

    if (window.Clerk.user) {
      if (userButtonMounted && bar.querySelector("[data-clerk-user-btn]")) return;
      bar.innerHTML = "";

      var wrap = document.createElement("div");
      wrap.style.display = "inline-flex";
      wrap.style.alignItems = "center";
      wrap.style.gap = "10px";

      var nameSpan = document.createElement("span");
      var u = window.Clerk.user;
      var label = u.fullName || (u.primaryEmailAddress && u.primaryEmailAddress.emailAddress) || "Signed in";
      nameSpan.innerText = "Clerk Account: " + label;

      var userBtnEl = document.createElement("div");
      userBtnEl.setAttribute("data-clerk-user-btn", "1");
      wrap.appendChild(nameSpan);
      wrap.appendChild(userBtnEl);
      bar.appendChild(wrap);

      userButtonMounted = true;
      window.Clerk.mountUserButton(userBtnEl);
    } else {
      userButtonMounted = false;
      bar.innerHTML = "";
      var signInBtn = document.createElement("button");
      signInBtn.type = "button";
      signInBtn.innerText = "Sign In with Clerk";
      signInBtn.onclick = function () { window.Clerk.openSignIn(); };

      var signUpBtn = document.createElement("button");
      signUpBtn.type = "button";
      signUpBtn.innerText = "Sign Up";
      signUpBtn.onclick = function () { window.Clerk.openSignUp(); };

      bar.appendChild(signInBtn);
      bar.appendChild(document.createTextNode(" "));
      bar.appendChild(signUpBtn);
    }
  }

  window.openClerkSignIn = function () {
    if (window.Clerk) {
      window.Clerk.openSignIn();
    } else {
      alert("Clerk is still loading. Please wait a moment and try again.");
    }
  };

  window.openClerkSignUp = function () {
    if (window.Clerk) {
      window.Clerk.openSignUp();
    } else {
      alert("Clerk is still loading. Please wait a moment and try again.");
    }
  };

  window.clerkSignOut = function (redirectUrl) {
    if (window.Clerk) {
      window.Clerk.signOut().then(function () {
        userButtonMounted = false;
        signInMounted = false;
        if (redirectUrl && !document.getElementById("loginSection")) {
          window.location.href = redirectUrl;
        } else {
          applyAuthState();
        }
      });
    } else if (redirectUrl) {
      window.location.href = redirectUrl;
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initClerkUI);
  } else {
    initClerkUI();
  }
})();
