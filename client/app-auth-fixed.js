/* ============================================================
   VEYRION — APP.JS
   Canvas, Terminal, Estimator, GSAP, Cursor, Form, Nav, Clock
   ============================================================ */

(function () {
  "use strict";


  /* ---- API base (GitHub Pages -> Render backend, or relative on Render) ---- */
  var RENDER_BACKEND = 'https://veyrion-studio.onrender.com';
  var API_BASE = (location.hostname.indexOf('github.io') !== -1) ? RENDER_BACKEND : '';

  /* ---- guards ---- */
  var hasGSAP = typeof gsap !== "undefined";
  var hasST = hasGSAP && typeof ScrollTrigger !== "undefined";
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var coarse = window.matchMedia("(pointer: coarse)").matches;
  var SUPABASE_URL = "https://dhqtzbagyvsoooyjqauh.supabase.co";
  var SUPABASE_PUBLIC_KEY = "sb_publishable_1zqs825S2m9GA1lIgTkzIA_IYdxO7p6";
  var AUTH_SESSION_KEY = "veyrion.auth.session.v1";
  var AUTH_IDLE_LIMIT = 30 * 60 * 1000;
  var currentAccessToken = "";
  var accountProfileToken = "";
  var lastAuthActivity = Date.now();
  var lastActivityWrite = 0;

  function authHeaders(headers) {
    headers = headers || {};
    if (currentAccessToken) headers.Authorization = "Bearer " + currentAccessToken;
    return headers;
  }
  function authRequest(path, body, token) {
    var headers = { apikey:SUPABASE_PUBLIC_KEY, "Content-Type":"application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    return fetch(SUPABASE_URL + path, { method:"POST", headers:headers, body:JSON.stringify(body || {}), cache:"no-store" })
      .then(function(response){ return response.json().catch(function(){return {};}).then(function(data){ if(!response.ok) throw new Error(data.msg || data.message || data.error_description || data.error || "Account request failed."); return data; }); });
  }
  function setCustomerSession(data) {
    var session = data && data.session ? data.session : data;
    if (!session || !session.access_token) return false;
    var stored = { access_token:session.access_token, refresh_token:session.refresh_token || "", expires_at:session.expires_at || (Math.floor(Date.now()/1000) + (session.expires_in || 3600)) };
    currentAccessToken = stored.access_token;
    stored.last_activity = Date.now(); lastAuthActivity = stored.last_activity;
    try { sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(stored)); } catch (_) {}
    updateAuthNav(); return true;
  }
  function clearCustomerSession() {
    currentAccessToken = "";
    try { sessionStorage.removeItem(AUTH_SESSION_KEY); } catch (_) {}
    updateAuthNav();
  }
  function restoreCustomerSession() {
    var stored;
    try { stored = JSON.parse(sessionStorage.getItem(AUTH_SESSION_KEY) || "null"); } catch (_) { stored = null; }
    if (!stored || !stored.access_token) { updateAuthNav(); return; }
    if (stored.last_activity && Date.now() - stored.last_activity > AUTH_IDLE_LIMIT) { authRequest("/auth/v1/logout", {}, stored.access_token).catch(function () {}).finally(clearCustomerSession); return; }
    lastAuthActivity = stored.last_activity || Date.now();
    if (stored.expires_at > Math.floor(Date.now()/1000) + 60) { currentAccessToken = stored.access_token; updateAuthNav(); return; }
    if (!stored.refresh_token) { clearCustomerSession(); return; }
    authRequest("/auth/v1/token?grant_type=refresh_token", {refresh_token:stored.refresh_token})
      .then(setCustomerSession).catch(clearCustomerSession);
  }
  function setupAuthThemeUI() {
    var modal = $("#auth-modal");
    var card = modal && $(".auth-modal__card", modal);
    if (!card) return;
    var toolbar = $(".auth-modal__toolbar", card);
    if (!toolbar) {
      toolbar = document.createElement("div");
      toolbar.className = "auth-modal__toolbar";
      card.insertBefore(toolbar, card.firstChild);
    }
    var left = $(".auth-modal__toolbar-left", toolbar);
    if (!left) {
      left = document.createElement("div");
      left.className = "auth-modal__toolbar-left";
      toolbar.insertBefore(left, toolbar.firstChild);
    }
    var trigger = $("#auth-theme-trigger", toolbar);
    if (!trigger) {
      trigger = document.createElement("button");
      trigger.type = "button";
      trigger.className = "auth-theme__trigger";
      trigger.id = "auth-theme-trigger";
      trigger.setAttribute("aria-haspopup", "true");
      trigger.setAttribute("aria-expanded", "false");
      trigger.innerHTML = '<span class="auth-theme__trigger-icon" aria-hidden="true"></span><span class="auth-theme__trigger-label">Appearance</span>';
      left.insertBefore(trigger, left.firstChild);
    }
    var mode = $("#auth-modal-mode", card);
    if (mode && mode.parentNode !== left) left.appendChild(mode);
    var close = $(".auth-modal__close", card);
    if (close && close.parentNode !== toolbar) toolbar.appendChild(close);
    var menu = $("#auth-theme-menu", toolbar);
    if (!menu) {
      menu = document.createElement("div");
      menu.className = "auth-theme__menu";
      menu.id = "auth-theme-menu";
      menu.hidden = true;
      menu.setAttribute("aria-label", "Choose an appearance");
      var themes = [
        ["dark","Dark"],["light","Light"],["oled","OLED"],["midnight","Midnight"],
        ["forest","Forest"],["ocean","Ocean"],["sand","Sand"],["rose","Rose"],
        ["slate","Slate"],["system","System"]
      ];
      themes.forEach(function(item) {
        var option = document.createElement("button");
        option.type = "button";
        option.className = "auth-theme__option";
        option.dataset.theme = item[0];
        option.innerHTML = '<span class="auth-theme__swatch auth-theme__swatch--' + item[0] + '" aria-hidden="true"></span><span>' + item[1] + '</span><span class="auth-theme__check" aria-hidden="true">✓</span>';
        menu.appendChild(option);
      });
      toolbar.appendChild(menu);
    }
    if (!trigger.dataset.themeBound) {
      trigger.dataset.themeBound = "true";
      trigger.addEventListener("click", function(event) {
        event.stopPropagation();
        menu.hidden = !menu.hidden;
        trigger.setAttribute("aria-expanded", String(!menu.hidden));
      });
    }
    if (!menu.dataset.themeBound) {
      menu.dataset.themeBound = "true";
      menu.addEventListener("click", function(event) {
        var option = event.target.closest("[data-theme]");
        if (!option) return;
        applyAuthTheme(option.dataset.theme);
        menu.hidden = true;
        trigger.setAttribute("aria-expanded", "false");
      });
    }
    if (!toolbar.dataset.themeOutsideBound) {
      toolbar.dataset.themeOutsideBound = "true";
      document.addEventListener("click", function(event) {
        if (!toolbar.contains(event.target)) {
          menu.hidden = true;
          trigger.setAttribute("aria-expanded", "false");
        }
      });
      document.addEventListener("keydown", function(event) {
        if (event.key === "Escape" && !menu.hidden) {
          menu.hidden = true;
          trigger.setAttribute("aria-expanded", "false");
          trigger.focus();
        }
      });
    }
    var saved = "";
    try { saved = localStorage.getItem("veyrion.auth.theme") || ""; } catch (_) {}
    if (!saved) {
      var match = document.cookie.match(/(?:^|; )veyrion_auth_theme=([^;]+)/);
      if (match) { try { saved = decodeURIComponent(match[1]); } catch (_) {} }
    }
    applyAuthTheme(saved || "dark");
  }

  function applyAuthTheme(theme) {
    var allowed = ["dark","light","oled","midnight","forest","ocean","sand","rose","slate","system"];
    if (allowed.indexOf(theme) === -1) theme = "dark";
    var card = $("#auth-modal .auth-modal__card");
    if (!card) return;
    card.dataset.theme = theme;
    var icons = {
      dark:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.2 15.1A8.6 8.6 0 0 1 8.9 3.8 8.8 8.8 0 1 0 20.2 15.1Z"/></svg>',
      light:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></svg>',
      oled:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3"/></svg>',
      midnight:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 1.7 6.3L20 10l-6.3 1.7L12 18l-1.7-6.3L4 10l6.3-1.7L12 2Z"/><path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z"/></svg>',
      forest:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 4C11 4 5 7 5 14a6 6 0 0 0 6 6c7 0 9-7 9-16Z"/><path d="M3 21c4-6 8-9 14-13"/></svg>',
      ocean:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 8c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2M2 14c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2M2 20c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2"/></svg>',
      sand:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M3 20h18M5 16h14"/></svg>',
      rose:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12c-5-7 2-10 4-6 5-1 6 6-1 7 7 2 4 9-1 7-3 5-9 1-6-4-6-3-2-9 4-4Z"/><circle cx="12" cy="12" r="2"/></svg>',
      slate:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18h12a4 4 0 0 0 .4-8A6.5 6.5 0 0 0 6 9a4.5 4.5 0 0 0 0 9Z"/></svg>',
      system:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18V3Z"/><circle cx="12" cy="12" r="9"/></svg>'
    };
    var trigger = $("#auth-theme-trigger");
    if (trigger) {
      trigger.querySelector(".auth-theme__trigger-icon").innerHTML = icons[theme];
      trigger.title = "Appearance: " + theme.charAt(0).toUpperCase() + theme.slice(1);
      trigger.setAttribute("aria-label", "Appearance: " + theme + ". Choose another theme.");
    }
    var menu = $("#auth-theme-menu");
    if (menu) Array.prototype.forEach.call(menu.querySelectorAll("[data-theme]"), function(option) {
      option.setAttribute("aria-pressed", String(option.dataset.theme === theme));
    });
    try { localStorage.setItem("veyrion.auth.theme", theme); } catch (_) {}
    try { document.cookie = "veyrion_auth_theme=" + encodeURIComponent(theme) + "; Max-Age=31536000; Path=/; SameSite=Lax; Secure"; } catch (_) {}
  }

  function ensureAuthUI() {
    if (!$("#auth-modal")) {
      var modal = document.createElement("div");
      modal.className = "auth-modal"; modal.id = "auth-modal"; modal.hidden = true;
      modal.innerHTML = '<div class="auth-modal__backdrop" data-auth-close></div><section class="auth-modal__card" role="dialog" aria-modal="true" aria-labelledby="auth-modal-title"><button class="auth-modal__close" type="button" data-auth-close aria-label="Close">×</button><p class="section__label" id="auth-modal-mode">ACCOUNT ACCESS</p><h2 id="auth-modal-title">Welcome back.</h2><p class="auth-modal__sub" id="auth-modal-sub">Sign in to continue.</p><form id="auth-login-form" class="auth-form"><div class="field"><label for="auth-email">Email</label><input id="auth-email" type="email" autocomplete="email" required></div><div class="field"><label for="auth-password">Password</label><input id="auth-password" type="password" autocomplete="current-password" required></div><button class="btn btn--primary" type="submit">Sign in</button><p class="auth-error" id="auth-login-error" role="alert"></p><button class="auth-switch auth-forgot" id="auth-forgot-password" type="button">Forgot your password?</button></form><form id="auth-signup-form" class="auth-form" hidden><div class="field"><label for="auth-name">Name</label><input id="auth-name" type="text" autocomplete="name" minlength="2" required></div><div class="field"><label for="auth-signup-email">Email</label><input id="auth-signup-email" type="email" autocomplete="email" required></div><div class="field"><label for="auth-company">Company</label><input id="auth-company" type="text" autocomplete="organization" placeholder="Optional"></div><div class="field"><label for="auth-signup-password">Password</label><input id="auth-signup-password" type="password" autocomplete="new-password" minlength="14" required><p class="field-help">At least 14 characters.</p></div><button class="btn btn--primary" type="submit">Create account</button><p class="auth-error" id="auth-signup-error" role="status"></p></form><button class="auth-switch" id="auth-switch" type="button">Need an account? Create one</button><p class="auth-modal__note">Your account keeps enquiries and call requests attached to you.</p></section>';
      document.body.appendChild(modal);
    }
    if (window.VeyrionTheme) window.VeyrionTheme.apply(window.VeyrionTheme.get(), false);
    var headerRight = $(".header__right");
    if (headerRight && !$(".header__account", headerRight)) {
      var accountLink = document.createElement("a");
      accountLink.className = "header__account";
      accountLink.href = "account.html";
      accountLink.setAttribute("aria-label", "Your account");
      accountLink.title = "Your account";
      accountLink.innerHTML = '<svg class="account-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7.8" r="3.25"></circle><path d="M4.7 20c.7-3.7 3.55-5.85 7.3-5.85s6.6 2.15 7.3 5.85"></path></svg><span class="account-label">Your account</span>';
      headerRight.appendChild(accountLink);
    }
    /* Authentication is accessed through the single account entry point. */
    var mobile = $("#mobile-menu");
    var duplicateAuthNav = $("#auth-nav");
    if (duplicateAuthNav) duplicateAuthNav.remove();
    var duplicateMobileAuth = $(".mobile-nav__account", mobile || document);
    if (duplicateMobileAuth) duplicateMobileAuth.remove();
    var navItems = [
      ["Home", "index.html"],
      ["About", "about.html"],
      ["Backend", "backend.html"],
      ["Frontend", "frontend.html"],
      ["SaaS", "saas.html"],
      ["Games", "games.html"],
      ["Security", "security.html"],
      ["Services", "services.html"],
      ["Case Studies", "case-studies.html"],
      ["Process", "process.html"],
      ["Blog", "blog.html"],
      ["Contact", "contact.html"]
    ];
    var currentPage = location.pathname.split('/').pop() || 'index.html';
    var headerNav = $(".header__nav");
    if (headerNav) {
      headerNav.textContent = "";
      navItems.forEach(function(item) {
        var link = document.createElement("a");
        link.href = item[1];
        link.textContent = item[0];
        if (item[1] === currentPage) {
          link.classList.add("is-active");
          link.setAttribute("aria-current", "page");
        }
        headerNav.appendChild(link);
      });
    }
    if (mobile) {
      var mobileAccount = $(".mobile-nav__account", mobile);
      $$(".mobile-nav a", mobile).forEach(function(link) {
        link.parentNode.removeChild(link);
      });
      navItems.forEach(function(item) {
        var link = document.createElement("a");
        link.href = item[1];
        link.textContent = item[0];
        if (item[1] === currentPage) {
          link.classList.add("is-active");
          link.setAttribute("aria-current", "page");
        }
        mobile.insertBefore(link, mobileAccount || null);
      });
    }
  }
  var SOCIAL_AUTH_PENDING_KEY = "veyrion.auth.pkce.v1";
  var SOCIAL_AUTH_PROVIDERS = [
    ["google", "Google"]
  ];
  var socialSettingsRequest = null;
  var socialSettingsExpiresAt = 0;
  var googleEnabled = false;

  function socialAuthNotice(message) {
    var status = $("#auth-social-status");
    if (status) { status.textContent = message || ""; status.hidden = !message; }
  }

  function socialAuthBase64(bytes) {
    return btoa(String.fromCharCode.apply(null, new Uint8Array(bytes)))
      .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  async function startSocialSignIn(provider, controls) {
    if (provider !== "google" || !googleEnabled || Date.now() >= socialSettingsExpiresAt) {
      showEnabledSocialProviders();
      return;
    }
    if (!window.VeyrionPolicies || !window.VeyrionPolicies.hasAccepted()) return;
    if (controls.dataset.busy === "true") return;
    controls.dataset.busy = "true";
    controls.querySelectorAll("button").forEach(function(button) { button.disabled = true; });
    socialAuthNotice("");
    try {
      var verifier = socialAuthBase64(window.crypto.getRandomValues(new Uint8Array(32)));
      var digest = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
      var authorize = new URL("/auth/v1/authorize", SUPABASE_URL);
      authorize.searchParams.set("provider", provider);
      authorize.searchParams.set("redirect_to", location.origin + "/account");
      authorize.searchParams.set("code_challenge", socialAuthBase64(digest));
      authorize.searchParams.set("code_challenge_method", "s256");
      sessionStorage.setItem(SOCIAL_AUTH_PENDING_KEY, JSON.stringify({
        verifier: verifier,
        provider: provider,
        origin: location.origin,
        startedAt: Date.now(),
        fromContact: /^\/contact(?:\.html)?\/?$/.test(location.pathname)
      }));
      location.assign(authorize.href);
    } catch (_) {
      try { sessionStorage.removeItem(SOCIAL_AUTH_PENDING_KEY); } catch (_) {}
      controls.dataset.busy = "false";
      controls.querySelectorAll("button").forEach(function(button) { button.disabled = false; });
      socialAuthNotice("Could not start social sign-in. Please try again or continue with email.");
    }
  }

  function showEnabledSocialProviders() {
    if (!/^\/(?:account|contact)(?:\.html)?\/?$/.test(location.pathname)) return;
    var switcher = $("#auth-switch");
    if (!switcher || socialSettingsRequest || Date.now() < socialSettingsExpiresAt) return;
    googleEnabled = false;
    var existing = $("#auth-social-options");
    if (existing) existing.hidden = true;
    socialSettingsRequest = fetch(SUPABASE_URL + "/auth/v1/settings", {
      headers: { apikey: SUPABASE_PUBLIC_KEY }, cache: "no-store"
    }).then(function(response) {
      if (!response.ok) throw new Error("Sign-in settings unavailable");
      return response.json();
    }).then(function(settings) {
      var enabled = SOCIAL_AUTH_PROVIDERS.filter(function(provider) {
        return settings && settings.external && settings.external[provider[0]] === true;
      });
      googleEnabled = enabled.length === 1;
      var region = $("#auth-social-options");
      if (!region && enabled.length) {
        region = document.createElement("section");
        region.id = "auth-social-options";
        region.className = "auth-form";
        region.setAttribute("aria-label", "Continue with an existing account");
        switcher.parentNode.insertBefore(region, switcher);
      }
      if (region) {
        var title = document.createElement("p");
        title.className = "auth-modal__note";
        title.textContent = "Or continue with";
        var controls = document.createElement("div");
        controls.style.display = "grid";
        controls.style.gridTemplateColumns = "repeat(auto-fit, minmax(min(100%, 8.5rem), 1fr))";
        controls.style.gap = ".5rem";
        enabled.forEach(function(provider) {
          var button = document.createElement("button");
          button.type = "button";
          button.className = "btn btn--quiet";
          button.textContent = provider[1];
          button.setAttribute("aria-label", "Continue with " + provider[1]);
          button.addEventListener("click", function() { startSocialSignIn(provider[0], controls); });
          controls.appendChild(button);
        });
        var notice = document.createElement("p");
        notice.id = "auth-social-status";
        notice.className = "auth-error";
        notice.setAttribute("role", "status");
        notice.hidden = true;
        region.replaceChildren(title, controls, notice);
        region.hidden = enabled.length === 0;
      }
      socialSettingsExpiresAt = Date.now() + 60000;
    }).catch(function() {
      googleEnabled = false;
      // Fail closed; email login stays usable if provider discovery is unavailable.
    }).finally(function() { socialSettingsRequest = null; });
  }

  function handleSocialAuthReturn() {
    if (!/^\/account(?:\.html)?\/?$/.test(location.pathname)) return false;
    var callback = new URL(location.href);
    var fragment = new URLSearchParams(callback.hash.slice(1));
    var code = callback.searchParams.get("code");
    var duplicateCode = callback.searchParams.getAll("code").length > 1;
    var failed = callback.searchParams.has("error") || callback.searchParams.has("error_code") ||
      fragment.has("error") || fragment.has("error_code");
    var unexpectedTokens = fragment.has("access_token") || fragment.has("refresh_token") || callback.searchParams.has("access_token") || callback.searchParams.has("refresh_token");
    if (!code && !failed && !unexpectedTokens) return false;
    var attempt;
    try { attempt = JSON.parse(sessionStorage.getItem(SOCIAL_AUTH_PENDING_KEY) || "null"); } catch (_) {}
    try { sessionStorage.removeItem(SOCIAL_AUTH_PENDING_KEY); } catch (_) {}
    ["code", "error", "error_code", "error_description", "sb_flow_id", "access_token", "refresh_token", "provider_token", "provider_refresh_token", "expires_in", "expires_at", "token_type"].forEach(function(key) {
      callback.searchParams.delete(key);
      fragment.delete(key);
    });
    if (callback.hash.indexOf("=") !== -1) callback.hash = fragment.toString();
    window.history.replaceState(window.history.state, "", callback.pathname + callback.search + callback.hash);
    function showFailedReturn() {
      restoreCustomerSession();
      openAuth("login");
      $("#auth-login-error").textContent = "Social sign-in didn’t finish. Try again or continue with email.";
    }
    var age = attempt ? Date.now() - attempt.startedAt : NaN;
    if (!attempt || attempt.provider !== "google" || attempt.origin !== location.origin ||
        !window.VeyrionPolicies || !window.VeyrionPolicies.hasAccepted() ||
        failed || unexpectedTokens || duplicateCode || !code || !/^[A-Za-z0-9_-]{43}$/.test(attempt.verifier || "") ||
        !Number.isFinite(age) || age < 0 || age > 15 * 60 * 1000) {
      showFailedReturn();
      return true;
    }
    authRequest("/auth/v1/token?grant_type=pkce", {auth_code: code, code_verifier: attempt.verifier})
      .then(function(session) {
        if (!setCustomerSession(session)) throw new Error("Missing session");
        closeAuth();
        if (attempt.fromContact === true) location.replace("/contact");
      }).catch(showFailedReturn);
    return true;
  }

  function openAuth(mode) {
    var modal = $("#auth-modal"); if (!modal) return;
    var signup = mode === "signup";
    $("#auth-login-form").hidden = signup; $("#auth-signup-form").hidden = !signup;
    $("#auth-modal-mode").textContent = signup ? "CREATE ACCOUNT" : "ACCOUNT ACCESS";
    $("#auth-modal-title").textContent = signup ? "A better way to work starts here." : "Welcome back.";
    $("#auth-modal-sub").textContent = signup ? "Create an account to send a project brief or request a call." : "Sign in to continue to your project workspace.";
    $("#auth-switch").textContent = signup ? "Already have an account? Sign in" : "New to Veyrion? Create an account";
    $("#auth-login-error").textContent = ""; $("#auth-login-error").classList.remove("is-success"); $("#auth-signup-error").textContent = "";
    modal.hidden = false; document.body.classList.add("auth-open");
    showEnabledSocialProviders();
    window.setTimeout(function(){ (signup ? $("#auth-name") : $("#auth-email")).focus(); },40);
  }
  window.veyrionOpenAuth = openAuth;
  function closeAuth() { var modal=$("#auth-modal"); if(modal) modal.hidden=true; document.body.classList.remove("auth-open"); }
  function loadAccountProfile() {
    var panel = $("#account-member");
    if (!panel || !currentAccessToken || accountProfileToken === currentAccessToken) return;
    var requestToken = currentAccessToken;
    accountProfileToken = requestToken;
    var nameNode = $("#account-user-name");
    var emailNode = $("#account-user-email");
    var companyNode = $("#account-user-company");
    var createdNode = $("#account-created-at");
    var messageNode = $("#account-profile-message");
    if (messageNode) messageNode.textContent = "Loading your account details…";
    fetch(SUPABASE_URL + "/auth/v1/user", {
      method: "GET",
      headers: { apikey: SUPABASE_PUBLIC_KEY, Authorization: "Bearer " + requestToken },
      cache: "no-store"
    }).then(function(response) {
      return response.json().catch(function(){ return {}; }).then(function(data) {
        if (!response.ok) {
          var error = new Error(data.msg || data.message || "Your account details could not be loaded.");
          error.status = response.status;
          throw error;
        }
        return data;
      });
    }).then(function(user) {
      if (requestToken !== currentAccessToken || !user || !user.id) return;
      var metadata = user.user_metadata || {};
      if (nameNode) nameNode.textContent = metadata.full_name || metadata.name || (user.email || "Veyrion member").split("@")[0];
      if (emailNode) emailNode.textContent = user.email || "Email unavailable";
      if (companyNode) companyNode.textContent = metadata.company || "Not added";
      if (createdNode) {
        var created = user.created_at ? new Date(user.created_at) : null;
        createdNode.textContent = created && !Number.isNaN(created.getTime()) ? created.toLocaleDateString(undefined, {year:"numeric",month:"long",day:"numeric"}) : "—";
      }
      if (messageNode) messageNode.textContent = "Your account is active. Your enquiries and call requests stay connected to this profile.";
    }).catch(function(error) {
      if (requestToken !== currentAccessToken) return;
      accountProfileToken = "";
      if (error.status === 401) {
        clearCustomerSession();
        return;
      }
      if (messageNode) messageNode.textContent = "We could not load your details just now. Refresh the page to try again.";
    });
  }
  function updateAuthNav() {
    var signedIn = Boolean(currentAccessToken);
    ["[data-auth-open]","[data-auth-signup]"].forEach(function(sel){ $$(sel).forEach(function(el){el.hidden=signedIn;}); });
    $$("[data-auth-logout]").forEach(function(el){el.hidden=!signedIn;});
    $$(".header__account").forEach(function(el) {
      el.classList.toggle("is-authenticated", signedIn);
      el.setAttribute("aria-label", signedIn ? "Your account, signed in" : "Your account");
    });
    var guestPanel = $("#account-guest");
    var memberPanel = $("#account-member");
    if (guestPanel) guestPanel.hidden = signedIn;
    if (memberPanel) {
      memberPanel.hidden = !signedIn;
      if (signedIn) loadAccountProfile();
    }
    if (!signedIn) accountProfileToken = "";
  }
  function requireCustomerAuth() { if (currentAccessToken) return true; openAuth("login"); return false; }
  function initAuthInactivity() {
    var markActivity = function () {
      if (!currentAccessToken) return;
      lastAuthActivity = Date.now();
      if (Date.now() - lastActivityWrite < 60000) return;
      lastActivityWrite = Date.now();
      try {
        var stored = JSON.parse(sessionStorage.getItem(AUTH_SESSION_KEY) || "null");
        if (stored) { stored.last_activity = lastAuthActivity; sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(stored)); }
      } catch (_) {}
    };
    ["pointerdown", "keydown", "touchstart", "scroll"].forEach(function (name) {
      document.addEventListener(name, markActivity, { passive:true });
    });
    window.setInterval(function () {
      if (!currentAccessToken || Date.now() - lastAuthActivity < AUTH_IDLE_LIMIT) return;
      var token = currentAccessToken;
      authRequest("/auth/v1/logout", {}, token).catch(function () {}).finally(clearCustomerSession);
    }, 30000);
  }

  function initCustomerAuth() {
    if (window.__veyrionAuthReady) return;
    ensureAuthUI(); window.veyrionOpenAuth = openAuth;
    if (!handleSocialAuthReturn()) restoreCustomerSession();
    $$("[data-auth-open]").forEach(function(el){el.addEventListener("click",function(){openAuth("login");});});
    $$("[data-auth-signup]").forEach(function(el){el.addEventListener("click",function(){openAuth("signup");});});
    ["#auth-logout","[data-auth-logout]"].forEach(function(sel){$$(sel).forEach(function(el){el.addEventListener("click",function(){authRequest("/auth/v1/logout",{},currentAccessToken).catch(function(){}).finally(function(){clearCustomerSession();closeAuth();});});});});
    $$("#auth-modal [data-auth-close]").forEach(function(el){el.addEventListener("click",closeAuth);});
    $("#auth-switch").addEventListener("click",function(){openAuth($("#auth-signup-form").hidden?"signup":"login");});
    var forgotButton = $("#auth-forgot-password");
    if (forgotButton) forgotButton.addEventListener("click",function(){
      var email = $("#auth-email").value.trim();
      var error = $("#auth-login-error");
      error.classList.remove("is-success");
      if (!email || !$("#auth-email").validity.valid) { error.textContent = "Enter a valid email address first."; $("#auth-email").focus(); return; }
      error.textContent = ""; forgotButton.disabled = true; forgotButton.textContent = "Sending reset link…";
      var redirect = location.origin + "/reset-password.html";
      authRequest("/auth/v1/recover?redirect_to=" + encodeURIComponent(redirect), {email:email})
        .then(function(){ error.textContent = "If an account exists for this email, a password reset link has been sent. Check your inbox."; error.classList.add("is-success"); })
        .catch(function(err){ error.textContent = "We could not request a reset link just now. Please try again later."; })
        .finally(function(){ forgotButton.disabled = false; forgotButton.textContent = "Forgot your password?"; });
    });

    $("#auth-login-form").addEventListener("submit",function(event){
      event.preventDefault(); var button=$("button[type=submit]",event.currentTarget); var error=$("#auth-login-error"); error.textContent=""; if(button){button.disabled=true;button.textContent="Signing in…";}
      var email = $("#auth-email").value.trim();
      var password = $("#auth-password").value;
      function finishLogin(data) {
        if (!setCustomerSession(data)) throw new Error("No session was returned. Please try again.");
        closeAuth();
      }
      authRequest("/auth/v1/token?grant_type=password",{email:email,password:password})
        .then(finishLogin)
        .catch(function(err){
          if (!/invalid login credentials/i.test(err.message || "")) throw err;
          return fetch(RENDER_BACKEND + "/api/v1/auth/login", {
            method:"POST", headers:{"Content-Type":"application/json"},
            body:JSON.stringify({email:email,password:password}), cache:"no-store"
          }).then(function(response){
            return response.json().catch(function(){return {};}).then(function(payload){
              if (!response.ok) {
                if (response.status === 401) throw new Error("Invalid email or password.");
                throw new Error("We could not verify your previous account. Please try again shortly.");
              }
              return payload;
            });
          }).then(function(payload){
            var legacyUser = payload && payload.data && payload.data.user || {};
            var redirect = "/auth/v1/signup?redirect_to=" + encodeURIComponent(location.origin + "/");
            return authRequest(redirect, {
              email:email, password:password,
              data:{full_name:legacyUser.name || email.split("@")[0],company:legacyUser.company || ""}
            });
          }).then(function(data){
            if (!setCustomerSession(data)) throw new Error("Your previous account was verified, but automatic migration could not finish. Contact support.");
            closeAuth();
          });
        })
        .catch(function(err){error.textContent=err.message||"We could not sign you in.";})
        .finally(function(){if(button){button.disabled=false;button.textContent="Sign in";}});
    });
    $("#auth-signup-form").addEventListener("submit",function(event){
      event.preventDefault(); var button=$("button[type=submit]",event.currentTarget); var error=$("#auth-signup-error"); error.textContent=""; if(button){button.disabled=true;button.textContent="Creating account…";}
      var redirect="/auth/v1/signup?redirect_to="+encodeURIComponent(location.origin+"/");
      authRequest(redirect,{email:$("#auth-signup-email").value.trim(),password:$("#auth-signup-password").value,data:{full_name:$("#auth-name").value.trim(),company:$("#auth-company").value.trim()}})
        .then(function(data){if(!setCustomerSession(data))throw new Error("Your account was created. Please sign in to continue.");closeAuth();})
        .catch(function(err){error.textContent=err.message||"We could not create your account.";})
        .finally(function(){if(button){button.disabled=false;button.textContent="Create account";}});
    });
    document.addEventListener("keydown",function(event){if(event.key==="Escape" && !$("#auth-modal").hidden)closeAuth();});
    window.__veyrionAuthReady = true;
  }

  var $ = function (s, p) { return (p || document).querySelector(s); };
  var $$ = function (s, p) { return Array.prototype.slice.call((p || document).querySelectorAll(s)); };

  /* ============================================================
     PAGE LOADER
     ============================================================ */
  function initLoader() {
    var loader = $(".page-loader");
    if (!loader) return;
    document.body.classList.add("is-loading");
    window.addEventListener("load", function () {
      setTimeout(function () {
        loader.classList.add("is-hidden");
        document.body.classList.remove("is-loading");
      }, 400);
    });
    setTimeout(function () {
      loader.classList.add("is-hidden");
      document.body.classList.remove("is-loading");
    }, 3000);
  }

  /* ============================================================
     SCROLL PROGRESS
     ============================================================ */
  function initScrollProgress() {
    var bar = $(".scroll-progress");
    if (!bar) return;
    var ticking = false;
    window.addEventListener("scroll", function () {
      if (!ticking) {
        requestAnimationFrame(function () {
          var h = document.documentElement;
          var pct = h.scrollTop / (h.scrollHeight - h.clientHeight);
          bar.style.transform = "scaleX(" + Math.min(pct, 1) + ")";
          ticking = false;
        });
        ticking = true;
      }
    }, { passive: true });
  }

  /* ============================================================
     BACK TO TOP
     ============================================================ */
  function initBackToTop() {
    var btn = $("#back-to-top");
    if (!btn) return;
    var ticking = false;
    window.addEventListener("scroll", function () {
      if (!ticking) {
        requestAnimationFrame(function () {
          btn.classList.toggle("is-visible", window.scrollY > 600);
          ticking = false;
        });
        ticking = true;
      }
    }, { passive: true });
    btn.addEventListener("click", function () {
      window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
    });
  }

  /* ============================================================
     MOBILE NAV
     ============================================================ */
  function initMobileNav() {
    var toggle = $(".header__toggle");
    var menu = $("#mobile-menu");
    if (!toggle || !menu) return;

    /* Keep the mobile navigation identical across every page. */
    menu.innerHTML = [
      '<button type="button" class="mobile-nav__close" aria-label="Close menu">&times;</button>',
      '<div class="mobile-nav__eyebrow">VEYRION / MENU</div>',
      '<nav aria-label="Mobile navigation">',
      '<a href="index.html">Home</a>',
      '<a href="services.html">Services</a>',
      '<a href="case-studies.html">Work</a>',
      '<a href="about.html">About</a>',
      '<a href="blog.html">Blog</a>',
      '<a href="contact.html">Contact</a>',
      '</nav>'
    ].join("");

    var closeBtn = $(".mobile-nav__close", menu);
    var previousFocus = null;

    function openMenu() {
      if (!menu.hidden) return;
      previousFocus = document.activeElement;
      menu.hidden = false;
      document.body.classList.add("mobile-nav-open");
      toggle.setAttribute("aria-expanded", "true");
      toggle.setAttribute("aria-label", "Close menu");
      if (closeBtn) closeBtn.focus();
    }

    function closeMenu(restoreFocus) {
      if (menu.hidden) return;
      menu.hidden = true;
      document.body.classList.remove("mobile-nav-open");
      toggle.setAttribute("aria-expanded", "false");
      toggle.setAttribute("aria-label", "Open menu");
      if (restoreFocus !== false && previousFocus && typeof previousFocus.focus === "function") {
        previousFocus.focus();
      } else {
        toggle.focus();
      }
    }

    toggle.addEventListener("click", function () {
      if (menu.hidden) openMenu();
      else closeMenu();
    });

    if (closeBtn) closeBtn.addEventListener("click", function () {
      closeMenu();
    });

    $$("a", menu).forEach(function (a) {
      a.addEventListener("click", function () {
        closeMenu(false);
      });
    });

    document.addEventListener("keydown", function (e) {
      if (menu.hidden) return;

      if (e.key === "Escape") {
        e.preventDefault();
        closeMenu();
        return;
      }

      if (e.key === "Tab") {
        var focusables = $$("a, button", menu);
        if (!focusables.length) return;
        var first = focusables[0];
        var last = focusables[focusables.length - 1];

        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    });

    window.addEventListener("resize", function () {
      if (window.innerWidth > 1100 && !menu.hidden) closeMenu(false);
    }, { passive: true });
  }

  /* ============================================================
     SMOOTH SCROLL
     ============================================================ */
  function initSmoothScroll() {
    $$('a[href^="#"]').forEach(function (a) {
      a.addEventListener("click", function (e) {
        var id = a.getAttribute("href");
        if (!id || id === "#") return;
        var target = $(id);
        if (!target) return;
        e.preventDefault();
        var rect = target.getBoundingClientRect();
        var top = rect.top + window.pageYOffset - (document.querySelector(".atlas-index") ? 124 : 72);
        window.scrollTo({ top: top, behavior: reduceMotion ? "auto" : "smooth" });
        history.pushState(null, "", id);
      });
    });
  }

  /* ============================================================
     CUSTOM CURSOR
     ============================================================ */
  function initCursor() {
    if (coarse || reduceMotion) return;
    document.body.classList.add("has-custom-cursor");
    var dot = $(".cursor-dot");
    var ring = $(".cursor-ring");
    if (!dot || !ring) return;
    var mx = 0, my = 0, rx = 0, ry = 0;
    window.addEventListener("mousemove", function (e) { mx = e.clientX; my = e.clientY; }, { passive: true });
    function loop() {
      rx += (mx - rx) * 0.15;
      ry += (my - ry) * 0.15;
      dot.style.left = mx + "px";
      dot.style.top = my + "px";
      ring.style.left = rx + "px";
      ring.style.top = ry + "px";
      requestAnimationFrame(loop);
    }
    loop();
    document.addEventListener("mouseover", function (e) {
      var hot = e.target.closest("a, button, input, select, textarea, [role=button]");
      ring.classList.toggle("is-hot", !!hot);
    });
  }

  /* ============================================================
     CANVAS — grid + node network with mouse attraction
     ============================================================ */
  function initCanvas() {
    if (reduceMotion) return;
    var canvas = $("#hero-canvas");
    if (!canvas) return;
    var ctx = canvas.getContext("2d");
    if (!ctx) { canvas.style.display = "none"; return; }

    var nodes = [];
    var count = 70;
    var mouse = { x: -1000, y: -1000 };
    var dpr = window.devicePixelRatio || 1;
    var w, h, raf;
    var time = 0;

    function resize() {
      var rect = canvas.parentElement.getBoundingClientRect();
      w = rect.width;
      h = rect.height;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = w + "px";
      canvas.style.height = h + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function createNodes() {
      nodes = [];
      for (var i = 0; i < count; i++) {
        nodes.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 0.25,
          vy: (Math.random() - 0.5) * 0.25,
          r: Math.random() * 1.8 + 0.4,
          pulse: Math.random() * Math.PI * 2
        });
      }
    }

    function draw() {
      time += 0.005;
      ctx.clearRect(0, 0, w, h);

      /* subtle grid */
      ctx.strokeStyle = "rgba(255,255,255,0.018)";
      ctx.lineWidth = 0.5;
      var gridSize = 80;
      for (var gx = 0; gx < w; gx += gridSize) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (var gy = 0; gy < h; gy += gridSize) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }

      /* update positions */
      for (var i = 0; i < nodes.length; i++) {
        var n = nodes[i];
        n.x += n.vx;
        n.y += n.vy;
        n.pulse += 0.02;
        if (n.x < 0 || n.x > w) n.vx *= -1;
        if (n.y < 0 || n.y > h) n.vy *= -1;

        /* mouse attraction (gentle pull) */
        var dx = mouse.x - n.x;
        var dy = mouse.y - n.y;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 200 && dist > 10) {
          var force = (200 - dist) / 200 * 0.08;
          n.x += (dx / dist) * force;
          n.y += (dy / dist) * force;
        }
      }

      /* draw edges */
      for (var i = 0; i < nodes.length; i++) {
        for (var j = i + 1; j < nodes.length; j++) {
          var dx = nodes[i].x - nodes[j].x;
          var dy = nodes[i].y - nodes[j].y;
          var dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < 160) {
            var alpha = (1 - dist / 160) * 0.35;
            /* mouse proximity brightens edges */
            var midX = (nodes[i].x + nodes[j].x) / 2;
            var midY = (nodes[i].y + nodes[j].y) / 2;
            var mDist = Math.sqrt((midX - mouse.x) * (midX - mouse.x) + (midY - mouse.y) * (midY - mouse.y));
            if (mDist < 200) alpha += (1 - mDist / 200) * 0.2;

            ctx.strokeStyle = "rgba(255,255,255," + alpha + ")";
            ctx.lineWidth = 0.5;
            ctx.beginPath();
            ctx.moveTo(nodes[i].x, nodes[i].y);
            ctx.lineTo(nodes[j].x, nodes[j].y);
            ctx.stroke();
          }
        }
      }

      /* draw nodes with pulse */
      for (var i = 0; i < nodes.length; i++) {
        var n = nodes[i];
        var pulseAlpha = 0.2 + Math.sin(n.pulse) * 0.1;
        var pulseR = n.r + Math.sin(n.pulse) * 0.3;

        /* node glow near mouse */
        var mDist = Math.sqrt((n.x - mouse.x) * (n.x - mouse.x) + (n.y - mouse.y) * (n.y - mouse.y));
        if (mDist < 150) {
          var glow = (1 - mDist / 150) * 0.15;
          ctx.fillStyle = "rgba(16,185,129," + glow + ")";
          ctx.beginPath();
          ctx.arc(n.x, n.y, pulseR + 6, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = "rgba(255,255,255," + pulseAlpha + ")";
        ctx.beginPath();
        ctx.arc(n.x, n.y, pulseR, 0, Math.PI * 2);
        ctx.fill();
      }

      raf = requestAnimationFrame(draw);
    }

    resize();
    createNodes();
    draw();

    window.addEventListener("resize", function () { resize(); createNodes(); }, { passive: true });
    canvas.parentElement.addEventListener("mousemove", function (e) {
      var rect = canvas.parentElement.getBoundingClientRect();
      mouse.x = e.clientX - rect.left;
      mouse.y = e.clientY - rect.top;
    }, { passive: true });
    canvas.parentElement.addEventListener("mouseleave", function () { mouse.x = -1000; mouse.y = -1000; }, { passive: true });

    /* pause offscreen */
    var hero = $("#hero");
    if (hero && typeof IntersectionObserver !== "undefined") {
      var obs = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            if (!raf) draw();
          } else {
            cancelAnimationFrame(raf);
            raf = null;
          }
        });
      }, { threshold: 0.1 });
      obs.observe(hero);
    }
  }

  /* ============================================================
     TERMINAL — with typewriter startup
     ============================================================ */
  function initTerminal() {
    var log = $("#terminal-log");
    var form = $("#terminal-form");
    var input = $("#terminal-input");
    var chips = $$(".chip");
    if (!log || !form || !input) return;

    var history = [];
    var historyIdx = -1;

    var commands = {
      "--show-stack": function () {
        return [
          '<span class="t-key">languages</span>    Rust, Go, C++, TypeScript, Python',
          '<span class="t-key">data</span>          PostgreSQL, Redis, Kafka, ClickHouse',
          '<span class="t-key">infra</span>         Kubernetes, Terraform, Docker',
          '<span class="t-key">protocols</span>     gRPC, GraphQL, REST',
          '<span class="t-key">observability</span> OpenTelemetry, Grafana, PagerDuty'
        ].join("\n");
      },
      "--benchmarks": function () {
        return [
          '<span class="t-key">p50_latency</span>   <span class="t-num">38ms</span>',
          '<span class="t-key">p99_latency</span>   <span class="t-num">142ms</span>',
          '<span class="t-key">throughput</span>    <span class="t-num">24,000 ops/sec</span> sustained',
          '<span class="t-key">uptime</span>        <span class="t-num">99.99%</span> across 147 systems',
          '<span class="t-key">mttr</span>          <span class="t-num">&lt;4 min</span> median',
          '<span class="t-key">deploy_freq</span>   <span class="t-num">daily</span> per service'
        ].join("\n");
      },
      "--architecture": function () {
        return [
          '<span class="t-dim">L6</span> Client        Interfaces, consoles, portals',
          '<span class="t-dim">L5</span> API           Versioned contracts, auth, rate limits',
          '<span class="t-dim">L4</span> Orchestration Workflows, sagas, schedulers',
          '<span class="t-dim">L3</span> Services      Domain boundaries, SLAs',
          '<span class="t-dim">L2</span> Data          Stores, streams, schemas',
          '<span class="t-dim">L1</span> Infrastructure  Compute, network, secrets'
        ].join("\n");
      },
      "--security": function () {
        return [
          '<span class="t-key">zero_trust</span>     every request authenticated, no implicit trust',
          '<span class="t-key">secrets</span>        injected at runtime, never in code or logs',
          '<span class="t-key">audit</span>          immutable log of every write operation',
          '<span class="t-key">rotation</span>       automated key rotation, zero-downtime',
          '<span class="t-key">encryption</span>     at rest (AES-256) + in transit (TLS 1.3)'
        ].join("\n");
      },
      "--contact": function () {
        return '<span class="t-str">Contact via form</span>  \u2014  2 business day response  \u2014  Bucharest, remote-first';
      },
      "help": function () {
        return "available commands:\n  --show-stack\n  --benchmarks\n  --architecture\n  --security\n  --contact\n  clear";
      },
      "clear": function () {
        log.innerHTML = "";
        return null;
      }
    };

    function stamp() {
      var d = new Date();
      var hh = String(d.getHours()).padStart(2, "0");
      var mm = String(d.getMinutes()).padStart(2, "0");
      var ss = String(d.getSeconds()).padStart(2, "0");
      return '<span class="t-dim">[' + hh + ":" + mm + ":" + ss + ']</span> ';
    }

    function run(cmd) {
      var trimmed = cmd.trim();
      if (!trimmed) return;
      history.push(trimmed);
      historyIdx = history.length;

      log.innerHTML += stamp() + '<span class="t-prompt">&gt;</span> ' + escaped(trimmed) + "\n";

      var fn = commands[trimmed.toLowerCase()];
      if (fn) {
        var out = fn();
        if (out !== null) log.innerHTML += out + "\n";
      } else {
        log.innerHTML += '<span class="t-dim">unknown command: ' + escaped(trimmed) + '  (try "help")</span>\n';
      }
      log.scrollTop = log.scrollHeight;
    }

    function escaped(s) {
      return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    }

    form.dataset.startedAt = String(Date.now());
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      run(input.value);
      input.value = "";
    });

    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowUp") {
        e.preventDefault();
        if (historyIdx > 0) { historyIdx--; input.value = history[historyIdx]; }
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        if (historyIdx < history.length - 1) { historyIdx++; input.value = history[historyIdx]; }
        else { historyIdx = history.length; input.value = ""; }
      } else if (e.key === "Escape") {
        input.value = "";
        input.blur();
      }
    });

    chips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        var cmd = chip.getAttribute("data-cmd");
        if (cmd) {
          chips.forEach(function (c) { c.classList.remove("is-active"); });
          chip.classList.add("is-active");
          run(cmd);
          input.focus();
        }
      });
    });

    /* typewriter startup */
    var lines = [
      '<span class="t-str">VEYRION ARCHITECTURE CONSOLE</span>',
      'System ready. 147 systems online.',
      'Type a command or click a chip below.',
      'Type <span class="t-dim">"help"</span> for available commands.',
      ''
    ];
    var lineIdx = 0;
    function typeLine() {
      if (lineIdx >= lines.length) return;
      log.innerHTML += stamp() + lines[lineIdx] + "\n";
      log.scrollTop = log.scrollHeight;
      lineIdx++;
      setTimeout(typeLine, reduceMotion ? 0 : 120);
    }
    typeLine();
  }

  /* ============================================================
     ARCHITECTURE DIAGRAM
     ============================================================ */
  function initArchDiagram() {
    var diagram = $("#arch-diagram");
    if (!diagram) return;
    var layers = $$(".arch-layer", diagram);
    var detail = $("#arch-detail");
    if (!detail) return;

    var data = {
      "L6": { label: "L6 / CLIENT", title: "Interfaces, operator consoles, partner portals", body: "Browser and native clients talk only to versioned APIs. No direct datastore access. Offline-tolerant where the domain requires it." },
      "L5": { label: "L5 / API", title: "Versioned contracts, auth, rate limits", body: "Every external contract is versioned. Breaking changes ship behind a new path. Auth is a gateway concern, not a per-service afterthought." },
      "L4": { label: "L4 / ORCHESTRATION", title: "Workflows, sagas, schedulers, compensation", body: "Long-running work is a workflow with a name, a history, and a compensating action. Cron jobs are not an architecture." },
      "L3": { label: "L3 / SERVICES", title: "Domain services with explicit boundaries", body: "Services own a domain. They do not reach into each other's tables. Failures are isolated; latency budgets are explicit." },
      "L2": { label: "L2 / DATA", title: "Stores, streams, caches, schemas", body: "Data is modeled once. Streams carry facts. Caches are disposable. Migrations are forward-only and reversible in rehearsal." },
      "L1": { label: "L1 / INFRASTRUCTURE", title: "Compute, network, secrets, observability", body: "Infrastructure is code. Secrets are injected, never baked. Telemetry is a product requirement, not a dashboard you add later." }
    };

    layers.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var key = btn.getAttribute("data-layer");
        var d = data[key];
        if (!d) return;
        layers.forEach(function (l) {
          l.classList.remove("is-active");
          l.classList.add("is-dimmed");
          l.setAttribute("aria-pressed", "false");
        });
        btn.classList.remove("is-dimmed");
        btn.classList.add("is-active");
        btn.setAttribute("aria-pressed", "true");
        detail.innerHTML =
          '<span class="arch__detail-label">' + d.label + '</span>' +
          '<h3 class="arch__detail-title">' + d.title + '</h3>' +
          '<p class="arch__detail-body">' + d.body + '</p>';
      });
    });
  }

  /* ============================================================
     ESTIMATOR
     ============================================================ */
  function initEstimator() {
    var form = $("#estimator");
    if (!form) return;
    var typeScore = {"Website or web app":2,"Backend / API":2,"Automation":2,"Game / interactive project":3,"Other":2};
    var cxScore = {"Small prototype":1,"Several connected features":2,"Not sure yet":1};
    var timeScore = {"Flexible":1,"A few weeks":1,"A few months":2,"To be discussed":1};
    var ratingLabels = ["","Small","Focused","Moderate","Broad","Needs discussion"];
    function update() {
      var t=typeScore[$("#est-type").value]||2, c=cxScore[$("#est-cx").value]||1, tm=timeScore[$("#est-time").value]||1;
      var modelVal=$("#est-model").value, total=t+c+tm, rating=Math.min(5,Math.max(1,Math.round(total/2)));
      var scope=total<=4?"A small prototype or one focused feature.":total<=6?"A project with a few connected features.":"A broader project that needs careful scoping.";
      var timeText=$("#est-time").value+". This is a preference, not a commitment.";
      var modelText=modelVal==="Independent build"?"Independent build, subject to availability.":modelVal==="Collaborative work"?"Collaborative work, with responsibilities agreed first.":"Review and guidance, if the topic fits.";
      var a=$("#est-scope"),b=$("#est-window"),cLabel=$("#est-rating-label"),m=$("#est-model-out"),bars=$$(".estimator__rating-bar");
      if(a)a.textContent=scope;if(b)b.textContent=timeText;if(cLabel)cLabel.textContent=ratingLabels[rating];if(m)m.textContent=modelText;
      bars.forEach(function(bar,i){bar.classList.toggle("is-filled",i<rating);});
    }
    $$(".estimator__select",form).forEach(function(sel){sel.addEventListener("change",update);});update();
  }

  /* ============================================================
     BENTO CARD TILT
     ============================================================ */
  function initBentoTilt() {
    if (coarse || reduceMotion) return;
    $$(".bento-card").forEach(function (card) {
      card.addEventListener("mousemove", function (e) {
        var rect = card.getBoundingClientRect();
        var x = ((e.clientX - rect.left) / rect.width) * 100;
        var y = ((e.clientY - rect.top) / rect.height) * 100;
        card.style.setProperty("--mouse-x", x + "%");
        card.style.setProperty("--mouse-y", y + "%");
      });
    });
  }

  /* ============================================================
     CONTACT FORM
     ============================================================ */
  function initContactForm() {
    var form = $("#contact-form");
    var success = $("#form-success");
    if (!form || !success) return;

    var dateInput = form.elements.preferredDate;
    var timeInput = form.elements.preferredTime;
    var timezoneInput = form.elements.timezone;
    var errorBox = $("#form-error", form);
    form.dataset.startedAt = String(Date.now());

    // Only select a value backed by an existing, named option.
    var service = new URLSearchParams(location.search).get("service");
    var serviceSelect = form.elements.type;
    if (service && serviceSelect && form.getAttribute("action") === "/api/v1/contact") {
      var serviceOption = Array.from(serviceSelect.options).find(function (opt) { return opt.dataset.service === service; });
      if (serviceOption) serviceSelect.value = serviceOption.value;
    }

    if (timezoneInput) {
      try { timezoneInput.value = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; }
      catch (_) { timezoneInput.value = "UTC"; }
    }
    if (dateInput) {
      var now = new Date();
      dateInput.min = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!requireCustomerAuth()) return;
      $$(".is-invalid", form).forEach(function (n) { n.classList.remove("is-invalid"); });
      $$(".field-error", form).forEach(function (n) { n.textContent = ""; });
      if (errorBox) { errorBox.hidden = true; errorBox.textContent = ""; }

      var name = form.elements.name;
      var phone = form.elements.phone;
      var callback = phone ? phone.value.trim() : "";
      var company = form.elements.company;
      var type = form.elements.type;
      var brief = form.elements.brief;
      var firstBad = null;

      function fail(el, msg) {
        el.classList.add("is-invalid");
        var err = el.parentElement.querySelector(".field-error");
        if (err) err.textContent = msg;
        if (!firstBad) firstBad = el;
      }

      if (!name.value.trim() || name.value.trim().length < 2) fail(name, "Enter your name.");
      if (callback && (!/^\+?[0-9 ()-]+$/.test(callback) || !/^\d{7,15}$/.test(callback.replace(/\D/g, "")))) {
        fail(phone, "Enter a valid phone number or leave this blank.");
      }
      if (company.value.trim().length === 1) fail(company, "Enter at least 2 characters or leave this blank.");
      if (!type.value) fail(type, "Select a service.");
      var isBooking = Boolean(dateInput && timeInput);
      if (isBooking && !dateInput.value) fail(dateInput, "Choose a preferred date.");
      if (isBooking && !timeInput.value) fail(timeInput, "Choose a preferred time.");
      if (!brief.value.trim()) fail(brief, "Tell us what you need.");

      if (firstBad) { firstBad.focus(); return; }

      var submitBtn = form.querySelector("button[type=submit]");
      var originalLabel = submitBtn ? submitBtn.textContent : "";
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "Sending request..."; }

      var payload = {
        name: name.value.trim(),
        phone: callback,
        company: company.value.trim(),
        type: type.value,
        brief: brief.value.trim(),
        website: form.elements.website ? form.elements.website.value : ""
      };
      if (isBooking) {
        payload.preferredDate = dateInput.value;
        payload.preferredTime = timeInput.value;
        payload.timezone = timezoneInput && timezoneInput.value ? timezoneInput.value : "UTC";
      }

      fetch(API_BASE + (isBooking ? "/api/v1/bookings" : "/api/v1/contact"), {
        method: "POST",
        headers: authHeaders({ "Content-Type": "application/json", "X-Form-Started-At": String(form.dataset.startedAt || Date.now()) }),
        body: JSON.stringify(payload)
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok || !data.success) {
            if (res.status === 401) { clearCustomerSession(); openAuth("login"); }
            throw new Error((data.error && data.error.message) || data.message || "We could not send your request. Please try again.");
          }
          return data;
        });
      }).then(function (data) {
        var pending = data.notification === "pending";
        var pendingNote = $("#form-notification-pending", success);
        if (pendingNote) pendingNote.hidden = !pending;
        form.hidden = true;
        success.hidden = false;
        var heading = success.querySelector("h3");
        if (heading) {
          if (pending && pendingNote) heading.setAttribute("aria-describedby", pendingNote.id);
          else heading.removeAttribute("aria-describedby");
          heading.setAttribute("tabindex", "-1");
          heading.focus();
        }
      }).catch(function (err) {
        if (errorBox) {
          errorBox.textContent = err.message || "Something went wrong. Please try again.";
          errorBox.hidden = false;
        }
      }).finally(function () {
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = originalLabel; }
      });
    });

    var resetBtn = $("[data-reset-form]");
    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        success.hidden = true;
        form.hidden = false;
        form.reset();
        form.dataset.startedAt = String(Date.now());
        if (timezoneInput) {
          try { timezoneInput.value = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; }
          catch (_) { timezoneInput.value = "UTC"; }
        }
        if (errorBox) { errorBox.hidden = true; errorBox.textContent = ""; }
        form.elements.name.focus();
      });
    }

    $$(".field input, .field textarea, .field select", form).forEach(function (el) {
      el.addEventListener("input", function () {
        el.classList.remove("is-invalid");
        var err = el.parentElement.querySelector(".field-error");
        if (err) err.textContent = "";
        if (errorBox) { errorBox.hidden = true; errorBox.textContent = ""; }
      });
    });
  }

  /* ============================================================
     COPY EMAIL
     ============================================================ */
  function initCopyEmail() {
    var btn = $("#copy-email");
    if (!btn) return;
    btn.addEventListener("click", function () {
      window.location.href = "mailto:contact@veyrionstudios.com";
    });
  }

  /* ============================================================
     STUDIO CLOCK
     ============================================================ */
  function initClock() {
    var el = $("#studio-clock");
    if (!el) return;
    var CITY = "Local time";
    var TZ = "Europe/Bucharest";
    var fmt = null;
    try {
      fmt = new Intl.DateTimeFormat("en-US", {
        hour: "2-digit", minute: "2-digit", second: "2-digit",
        hour12: false, timeZone: TZ, timeZoneName: "short"
      });
    } catch (_) { return; }

    function tick() {
      var parts = {};
      fmt.formatToParts(new Date()).forEach(function (p) { parts[p.type] = p.value; });
      el.textContent = CITY + " \u00B7 " + parts.hour + ":" + parts.minute + ":" + parts.second + " \u00B7 " + parts.timeZoneName;
    }
    tick();
    setInterval(tick, 1000);
  }

  /* ============================================================
     GSAP — scroll reveals + parallax + stagger
     ============================================================ */
  function initScrollReveals() {
    if (!hasST || reduceMotion) return;
    gsap.registerPlugin(ScrollTrigger);

    /* section inner children stagger */
    $$(".section__inner").forEach(function (el) {
      gsap.from(el.children, {
        opacity: 0, y: 24, duration: 0.6, stagger: 0.04,
        ease: "power2.out",
        scrollTrigger: { trigger: el, start: "top 85%", once: true }
      });
    });

    /* bento cards stagger */
    var bentoCards = $$(".bento-card");
    if (bentoCards.length) {
      gsap.from(bentoCards, {
        opacity: 0, y: 30, duration: 0.5, stagger: 0.07,
        ease: "power2.out",
        scrollTrigger: { trigger: ".bento", start: "top 80%", once: true }
      });
    }

    /* build cards stagger */
    var buildCards = $$(".build");
    if (buildCards.length) {
      gsap.from(buildCards, {
        opacity: 0, y: 24, duration: 0.5, stagger: 0.08,
        ease: "power2.out",
        scrollTrigger: { trigger: ".builds-grid", start: "top 80%", once: true }
      });
    }

    /* timeline steps stagger */
    var steps = $$(".timeline-step");
    if (steps.length) {
      gsap.from(steps, {
        opacity: 0, x: -16, duration: 0.4, stagger: 0.06,
        ease: "power2.out",
        scrollTrigger: { trigger: ".timeline", start: "top 80%", once: true }
      });
    }

    /* principles stagger */
    var principles = $$(".principle");
    if (principles.length) {
      gsap.from(principles, {
        opacity: 0, y: 20, duration: 0.5, stagger: 0.08,
        ease: "power2.out",
        scrollTrigger: { trigger: ".principles-grid", start: "top 80%", once: true }
      });
    }

    /* arch layers stagger */
    var archLayers = $$(".arch-layer");
    if (archLayers.length) {
      gsap.from(archLayers, {
        opacity: 0, x: -12, duration: 0.35, stagger: 0.04,
        ease: "power2.out",
        scrollTrigger: { trigger: ".arch", start: "top 80%", once: true }
      });
    }
  }

  /* ============================================================
     HERO GSAP ENTRANCE — coordinated sequence
     ============================================================ */
  function initHeroAnimation() {
    if (!hasGSAP || reduceMotion) return;
    var tl = gsap.timeline({ delay: 0.4 });
    tl.from(".hero__eyebrow", { opacity: 0, y: 12, duration: 0.4, ease: "power3.out" })
      .from(".hero__title span", { opacity: 0, y: 20, duration: 0.45, stagger: 0.08, ease: "power3.out" }, "-=0.15")
      .from(".hero__body", { opacity: 0, y: 12, duration: 0.4, ease: "power2.out" }, "-=0.15")
      .from(".hero__actions", { opacity: 0, y: 10, duration: 0.35, ease: "power2.out" }, "-=0.1")
      .from(".hero__metrics li", { opacity: 0, y: 10, duration: 0.3, stagger: 0.05, ease: "power2.out" }, "-=0.15")
      .from(".terminal", { opacity: 0, y: 16, duration: 0.5, ease: "power2.out" }, "-=0.2");
  }

  /* ============================================================
     KEYBOARD SHORTCUTS
     ============================================================ */
  function initKeyboard() {
    document.addEventListener("keydown", function (e) {
      if (e.key === "/" && document.activeElement.tagName !== "INPUT" && document.activeElement.tagName !== "TEXTAREA") {
        e.preventDefault();
        var ti = $("#terminal-input");
        if (ti) ti.focus();
      }
    });
  }

  /* ============================================================
     DOCS SEARCH
     ============================================================ */
  function initDocsSearch() {
    var nav = $(".docs-nav");
    if (!nav) return;
    var links = $$(".docs-nav__link", nav);
    var sections = $$(".docs-section");
    if (!links.length || !sections.length) return;

    /* filter on click */
    links.forEach(function (link) {
      link.addEventListener("click", function () {
        links.forEach(function (l) { l.classList.remove("is-active"); });
        link.classList.add("is-active");
      });
    });

    /* highlight on scroll */
    var ticking = false;
    window.addEventListener("scroll", function () {
      if (!ticking) {
        requestAnimationFrame(function () {
          var scrollY = window.scrollY + 100;
          for (var i = sections.length - 1; i >= 0; i--) {
            if (sections[i].offsetTop <= scrollY) {
              links.forEach(function (l) { l.classList.remove("is-active"); });
              var target = $(".docs-nav__link[href='#" + sections[i].id + "']");
              if (target) target.classList.add("is-active");
              break;
            }
          }
          ticking = false;
        });
        ticking = true;
      }
    }, { passive: true });
  }

  /* ============================================================
     READING PROGRESS (blog)
     ============================================================ */
  function initReadingProgress() {
    var bar = $(".scroll-progress");
    if (!bar || !$(".blog-card")) return;
    /* reuse scroll progress for blog pages */
  }

  /* ============================================================
     STATUS DASHBOARD
     ============================================================ */
  function initStatusDashboard() {
    var dash = $(".status-dash");
    if (!dash) return;
    /* dashboard is static, just animate in */
    if (!hasST || reduceMotion) return;
    var cards = $$(".status-card", dash);
    gsap.from(cards, {
      opacity: 0, y: 16, duration: 0.4, stagger: 0.06,
      ease: "power2.out",
      scrollTrigger: { trigger: dash, start: "top 85%", once: true }
    });
  }

  /* ============================================================
     CINEMATIC SYSTEM STUDY / INTERACTION
     ============================================================ */
  function initCinematicExperience() {
    var art = $(".hero-art");
    var orbit = $("[data-hero-orbit]");
    if (!art || !orbit || reduceMotion) return;

    var frame = 0;
    var targetX = 0, targetY = 0;
    var currentX = 0, currentY = 0;
    var finePointer = window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches;

    function renderTilt() {
      frame = 0;
      currentX += (targetX - currentX) * 0.085;
      currentY += (targetY - currentY) * 0.085;
      art.style.setProperty("--scene-y", (currentX * 5.5).toFixed(2) + "deg");
      art.style.setProperty("--scene-x", (-currentY * 4.5).toFixed(2) + "deg");
      if (Math.abs(targetX - currentX) > 0.002 || Math.abs(targetY - currentY) > 0.002) frame = requestAnimationFrame(renderTilt);
    }

    if (finePointer) {
      art.addEventListener("pointermove", function (event) {
        var rect = art.getBoundingClientRect();
        targetX = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
        targetY = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
        if (!frame) frame = requestAnimationFrame(renderTilt);
      }, { passive:true });
      art.addEventListener("pointerleave", function () {
        targetX = 0; targetY = 0;
        if (!frame) frame = requestAnimationFrame(renderTilt);
      }, { passive:true });
    }

    /* Hero rotation is owned by touch/pointer drag in experience.js. */
  }



  /* ============================================================
     POINTER INTERACTIONS / motion layer 02
     ============================================================ */
  function initSpatialInteractions() {
    if (reduceMotion) return;
    var fine = window.matchMedia && window.matchMedia('(hover:hover) and (pointer:fine)').matches;
    if (fine) {
      $$('.bento-card, .build, .principle').forEach(function (card) {
        card.addEventListener('pointermove', function (event) {
          var r = card.getBoundingClientRect();
          var x = (event.clientX - r.left) / r.width;
          var y = (event.clientY - r.top) / r.height;
          card.style.setProperty('--pointer-x', (x * 100) + '%');
          card.style.setProperty('--pointer-y', (y * 100) + '%');
          card.style.setProperty('--mouse-x', (x * 100) + '%');
          card.style.setProperty('--mouse-y', (y * 100) + '%');
          if (card.classList.contains('bento-card')) {
            card.style.transform = 'translateY(-4px)';
          }
        }, { passive:true });
        card.addEventListener('pointerleave', function () { card.style.transform = ''; }, { passive:true });
      });
      $$('.btn, .footer__nav a').forEach(function (el) {
        el.addEventListener('pointermove', function (event) {
          var r = el.getBoundingClientRect();
          var dx = (event.clientX - r.left - r.width/2) / r.width;
          var dy = (event.clientY - r.top - r.height/2) / r.height;
          el.style.transform = 'translate(' + (dx*7).toFixed(1) + 'px,' + (dy*5).toFixed(1) + 'px)';
        }, { passive:true });
        el.addEventListener('pointerleave', function () { el.style.transform = ''; }, { passive:true });
      });
    }
    if (hasGSAP && hasST) {
      gsap.utils.toArray('.section__label').forEach(function (label) {
        gsap.fromTo(label, { opacity:0, x:-24, letterSpacing:'0.24em' }, {
          opacity:1, x:0, letterSpacing:'0.08em', duration:.8, ease:'power3.out',
          scrollTrigger:{ trigger:label, start:'top 88%', once:true }
        });
      });
      gsap.utils.toArray('.service-item').forEach(function (item, index) {
        gsap.from(item, { opacity:0, x:index%2 ? 22 : -22, duration:.7, ease:'power3.out',
          scrollTrigger:{ trigger:item, start:'top 92%', once:true } });
      });
      gsap.utils.toArray('.timeline-step').forEach(function (step) {
        gsap.fromTo(step, { x:-18, opacity:.35 }, { x:0, opacity:1, ease:'none',
          scrollTrigger:{ trigger:step, start:'top 88%', end:'top 52%', scrub:.7 } });
      });
      var art = $('.hero-art');
      if (art) gsap.to(art, { yPercent:10, ease:'none', scrollTrigger:{ trigger:'.hero', start:'top top', end:'bottom top', scrub:1.2 } });
    }
  }

  /* ============================================================
     INIT
     ============================================================ */

  function loadSharedAtlasExperience(){document.querySelectorAll('[data-veyrion-atlas],.atlas-checker').forEach(function(el){el.remove();});var l=document.createElement('link');l.rel='stylesheet';l.href='/atlas.css?v=20261118-4';document.head.appendChild(l);var s=document.createElement('script');s.src='/atlas.js?v=20261118-4';s.async=false;s.onerror=function(){console.error('[VEYRION] Atlas module failed to load.');};document.body.appendChild(s);}

  function safe(fn) { try { fn(); } catch (e) { /* keep optional page enhancements isolated */ } }

  function initializeVeyrionApp() {
    safe(initCustomerAuth);
    /* Shared Atlas replaces the legacy floating-panel initializer. */
    safe(loadSharedAtlasExperience);
    safe(initAuthInactivity);
    safe(initLoader);
    safe(initScrollProgress);
    safe(initBackToTop);
    safe(initMobileNav);
    safe(initSmoothScroll);
    safe(initCursor);
    safe(initCanvas);
    safe(initTerminal);
    safe(initArchDiagram);
    safe(initEstimator);
    safe(initBentoTilt);
    safe(initContactForm);
    safe(initCopyEmail);
    safe(initClock);
    safe(initScrollReveals);
    safe(initHeroAnimation);
    safe(initCinematicExperience);
    safe(initKeyboard);
    safe(initDocsSearch);
    safe(initReadingProgress);
    safe(initStatusDashboard);
    if (typeof initPremiumInteractions === "function") safe(initPremiumInteractions);
    if (typeof initSpatialInteractions === "function") safe(initSpatialInteractions);
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeVeyrionApp, { once: true });
  } else {
    initializeVeyrionApp();
  }
  window.addEventListener("load", function() { safe(initCustomerAuth); }, { once: true });
  setTimeout(function() { safe(initCustomerAuth); }, 800);

})();


/* Load owner-published content and visual overrides on public pages. */
(function(){['/live-site.js','/site-content.js'].forEach(function(src){var s=document.createElement('script');s.src=src;s.defer=true;document.head.appendChild(s);});})();
