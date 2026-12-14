# Customer remembered sign-in

Veyrion customer accounts can opt in to **Keep me signed in on this device**. Without opting in, the site keeps the existing tab-only sign-in and inactivity policy. Admin authentication is separate and unchanged.

## Before deployment

- The Pages project build root/output is `client` / `.`. Its advanced-mode `client/_worker.js` serves only `/_session/customer` under `client/_routes.json`. This intentionally avoids the existing Render proxy route `/api/*`. All other traffic remains static.
- Create a secret named `VEYRION_CUSTOMER_SESSION_KEY` in the Cloudflare Pages runtime bindings: 32 cryptographically random bytes encoded as unpadded base64url. Use unrelated values for preview and production; do not commit, log, or send the value in chat and do not reuse another secret. Rotating this key signs out existing remembered browsers, without changing their passwords.
- If the binding is missing, the endpoint declines persistence; the customer can still sign in for the current tab. The opt-in is not offered on insecure origins or browsers without Web Locks, which are used to serialize refreshes across tabs.

## Behavior and verification

- The encrypted, host-only cookie is `Secure`, `HttpOnly`, and `SameSite=Strict`. The server stops accepting its fixed expiry after seven days; using it does not extend the deadline. The refresh token is behind the first-party worker, never persisted in JavaScript-readable local storage. Local storage contains only a random paired marker and expiry. Short-lived access tokens continue to be tab-scoped; pre-existing tab-only flows are unchanged.
- Requests validate their exact origin, use a custom same-origin header, and are not cached. Logout removes the marker/cookie and asks Supabase to revoke the remembered session; already-issued access tokens can remain valid until their Supabase expiry. Password reset uses the existing recovery path and removes the current browser's remembered state after success.
- Run `node scripts/test-customer-session.mjs` for mocked worker coverage. In a protected preview with separate test credentials, verify: no opt-in leaves the normal tab-only experience; opt-in restores from a browser restart; logout clears the cookie; a provider outage does not clear a valid remembered cookie; invalid or expired state does not restore. Check no real customer accounts, reset email or production Supabase config while previewing.
