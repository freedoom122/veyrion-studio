/* Veyrion: first-visit policy information and customer-action gate. */
(function () {
  "use strict";
  if (window.VeyrionPolicies) return;
  var version = "2026-12-13";
  var key = "veyrion.siteTerms";
  var memory = null;
  var retention = 180 * 24 * 60 * 60 * 1000;
  var dialog, reason, previousFocus;
  var legal = /^\/(?:terms|privacy|cookies)(?:\.html)?\/?$/i.test(location.pathname);
  var accountControl = "[data-auth-open],[data-auth-signup],#auth-social-options button";
  var accountForms = "#auth-login-form,#auth-signup-form,#contact-form,form[action='/api/v1/contact'],form[action='/api/v1/bookings']";

  function read() {
    var saved = memory;
    try {
      var value = localStorage.getItem(key);
      if (value) saved = JSON.parse(value);
    } catch (_) {}
    if (saved && saved.version === version && /^(accepted|browse)$/.test(saved.choice)) {
      var age = Date.now() - Date.parse(saved.chosenAt);
      if (age >= 0 && age < retention) return saved;
    }
    memory = null;
    if (saved) { try { localStorage.removeItem(key); } catch (_) {} }
    return null;
  }
  function accepted() {
    var saved = read();
    return !!saved && saved.choice === "accepted";
  }
  function save(choice) {
    memory = { version: version, choice: choice, chosenAt: new Date().toISOString() };
    try { localStorage.setItem(key, JSON.stringify(memory)); } catch (_) {}
    if (typeof dialog.close === "function" && dialog.open) dialog.close();
    else {
      dialog.removeAttribute("open");
      dialog.classList.remove("v-policy--fallback");
      restoreFocus();
    }
  }
  function restoreFocus() {
    if (previousFocus && previousFocus.isConnected && typeof previousFocus.focus === "function") {
      previousFocus.focus();
    }
  }
  function build() {
    if (dialog) return;
    dialog = document.createElement("dialog");
    dialog.id = "veyrion-policy-dialog";
    dialog.className = "v-policy";
    dialog.setAttribute("aria-labelledby", "v-policy-title");
    dialog.setAttribute("aria-describedby", "v-policy-summary");
    dialog.innerHTML =
      '<div class="v-policy__body">' +
      '<p class="v-policy__kicker">VEYRION / SITE POLICIES</p>' +
      '<h2 id="v-policy-title" tabindex="-1">Before you continue.</h2>' +
      '<p id="v-policy-summary">Read the site policies below. Accept the Terms of Service to sign in, create an account, send an enquiry, or request a call.</p>' +
      '<nav class="v-policy__links" aria-label="Site policies">' +
      '<a href="/terms">Terms of Service <span aria-hidden="true">↗</span></a>' +
      '<a href="/privacy">Privacy Policy <span aria-hidden="true">↗</span></a>' +
      '<a href="/cookies">Cookie Policy <span aria-hidden="true">↗</span></a></nav>' +
      '<p class="v-policy__note">The privacy and cookie policies explain how the site works. Accepting the terms does not turn on optional tracking.</p>' +
      '<p class="v-policy__reason" role="status" hidden></p>' +
      '<div class="v-policy__actions">' +
      '<button class="v-policy__button" type="button" data-choice="browse">Browse only</button>' +
      '<button class="v-policy__button v-policy__button--primary" type="button" data-choice="accepted">Accept site terms</button>' +
      '</div></div>';
    reason = dialog.querySelector(".v-policy__reason");
    dialog.addEventListener("click", function (event) {
      var button = event.target.closest("[data-choice]");
      if (button) save(button.dataset.choice);
    });
    dialog.addEventListener("cancel", function (event) {
      event.preventDefault();
      save("browse");
    });
    dialog.addEventListener("close", restoreFocus);
    document.body.appendChild(dialog);
  }
  function review(blocked) {
    build();
    reason.hidden = !blocked;
    reason.textContent = blocked ? "Accept the site terms to use this feature, or keep browsing without account features." : "";
    if (!dialog.open) {
      previousFocus = document.activeElement;
      if (typeof dialog.showModal === "function") dialog.showModal();
      else {
        dialog.setAttribute("open", "");
        dialog.classList.add("v-policy--fallback");
      }
      dialog.querySelector("h2").focus();
    }
  }

  window.VeyrionPolicies = { hasAccepted: accepted, review: review };
  function block(event) {
    if (accepted()) return;
    var target = event.target;
    if (!target || typeof target.closest !== "function") return;
    var hit = event.type === "submit" ? target.matches(accountForms) : target.closest(accountControl);
    if (!hit) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    review(true);
  }
  document.addEventListener("click", block, true);
  document.addEventListener("submit", block, true);
  function init() {
    var footer = document.querySelector(".footer__nav") || document.querySelector(".legal-nav");
    if (footer && !footer.querySelector("[data-policy-review]")) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "v-policy-review";
      button.setAttribute("data-policy-review", "");
      button.textContent = "Site policies";
      button.addEventListener("click", function () { review(false); });
      footer.appendChild(button);
    }
    if (!legal && !read()) review(false);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();