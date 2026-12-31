# Customer Google sign-in (draft)

Account and Contact discover the existing public Supabase Auth settings. Only Google can be offered by this draft, and only when its setting is exactly true. All other providers remain outside this UI. Existing email/password and password recovery code is unchanged.

The browser starts a single-use PKCE S256 request after site terms acceptance. The verifier stays in the initiating tab's session storage. The callback validates the attempt's origin, provider and age, removes authorization parameters from browser history, and exchanges only a valid code. Unexpected implicit tokens are discarded. Contact return is a fixed same-origin route, never an externally supplied URL.

No provider credentials, settings, redirect allowlists or email config should be changed by this PR. Google was observed enabled in public settings during the review. That alone does not establish valid client registration, consent screen, callback allowlist or successful customer login.

Before release, verify actual configured callback URLs and Google consent/login using an authorized test account. Test cancellation, existing accounts, Contact return, sign-out and email fallback. Do not copy tokens or secrets into logs, screenshots or the repository.

Local synthetic checks:
- node scripts/test-social-auth.cjs
- python scripts/google-auth-browser-regression.py (Playwright + local Chromium; BROWSER_EXECUTABLE for system Chrome)
- node scripts/test-site-policies.cjs

Reference: https://supabase.com/docs/guides/auth/sessions/pkce-flow and https://supabase.com/docs/guides/auth/social-sign-in/auth-google
