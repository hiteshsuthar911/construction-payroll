/**
 * clerk-auth.js
 * Clerk-only authentication controller for Construction Payroll.
 * Initializes Clerk JS using the publishable key from /api/clerk-config,
 * mounts Sign-In, Sign-Up, and UserButton controls, and gates all portals.
 */

(function () {
  var adminSubpageInitialized = false;

  function applyAuthState() {
    if (!window.Clerk) return;
    renderClerkAuthBar();

    var isSignedIn = !!window.Clerk.user;
    var hasAdminDash = !!document.getElementById("adminDashboard");
    var hasSupDash = !!document.getElementById("supDashboard");
    var isAdminSubpage = !hasAdminDash && !hasSupDash && typeof initAdminPageData === "function";
    var signInContainer = document.getElementById("clerkSignInContainer");

    if (isSignedIn) {
      if (signInContainer && typeof window.Clerk.unmountSignIn === "function") {
        try { window.Clerk.unmountSignIn(signInContainer); } catch (e) {}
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
      if (signInContainer && typeof window.Clerk.mountSignIn === "function") {
        signInContainer.innerHTML = "";
        window.Clerk.mountSignIn(signInContainer);
      }
      if (isAdminSubpage) {
        window.location.href = "admin.html";
      }
    }
  }

  function initClerkUI() {
    fetch("/api/clerk-config")
      .then(function (r) { return r.json(); })
      .then(function (cfg) {
        if (!cfg || !cfg.publishableKey) {
          var bar = document.getElementById("clerkAuthBar");
          if (bar) {
            bar.innerHTML = "<small style='color:#b91c1c;'>Clerk keys missing on server. Add CLERK_PUBLISHABLE_KEY &amp; CLERK_SECRET_KEY in Environment Variables.</small>";
          }
          return;
        }

        var script = document.createElement("script");
        script.async = true;
        script.crossOrigin = "anonymous";
        script.setAttribute("data-clerk-publishable-key", cfg.publishableKey);
        script.src = "https://cdn.jsdelivr.net/npm/@clerk/clerk-js@6/dist/clerk.browser.js";

        script.onload = function () {
          if (!window.Clerk) return;
          window.Clerk.load().then(function () {
            applyAuthState();
            if (typeof window.Clerk.addListener === "function") {
              window.Clerk.addListener(function () {
                applyAuthState();
              });
            }
          });
        };

        document.head.appendChild(script);
      })
      .catch(function () {});
  }

  function renderClerkAuthBar() {
    var bar = document.getElementById("clerkAuthBar");
    if (!bar || !window.Clerk) return;

    bar.innerHTML = "";
    if (window.Clerk.user) {
      var wrap = document.createElement("div");
      wrap.style.display = "inline-flex";
      wrap.style.alignItems = "center";
      wrap.style.gap = "10px";

      var nameSpan = document.createElement("span");
      var u = window.Clerk.user;
      var label = u.fullName || (u.primaryEmailAddress && u.primaryEmailAddress.emailAddress) || "Signed in";
      nameSpan.innerText = "Clerk Account: " + label;

      var userBtnEl = document.createElement("div");
      wrap.appendChild(nameSpan);
      wrap.appendChild(userBtnEl);
      bar.appendChild(wrap);

      window.Clerk.mountUserButton(userBtnEl);
    } else {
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
      alert("Clerk is still loading. Make sure the Node server is running.");
    }
  };

  window.openClerkSignUp = function () {
    if (window.Clerk) {
      window.Clerk.openSignUp();
    } else {
      alert("Clerk is still loading. Make sure the Node server is running.");
    }
  };

  window.clerkSignOut = function (redirectUrl) {
    if (window.Clerk) {
      window.Clerk.signOut().then(function () {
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
