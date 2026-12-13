# Veyrion customer social sign-in

Veyrion uses the existing Supabase Auth project. Account and Contact show only providers enabled in Supabase; email/password and legacy password login are unchanged.

## Configure providers

- In [Supabase Auth providers](https://supabase.com/dashboard/project/dhqtzbagyvsoooyjqauh/auth/providers), enable Google, GitHub, GitLab, Facebook, Microsoft (Azure), or Discord only after registering a Veyrion OAuth app at that provider.
- The provider-side callback is `https://dhqtzbagyvsoooyjqauh.supabase.co/auth/v1/callback`. For Supabase URL Configuration, allow `https://veyrionstudios.com/account` and `https://www.veyrionstudios.com/account` if the www host serves Account rather than redirecting to the apex. Future staging hosts should be explicitly allowlisted, not wildcarded.
- Keep provider client secrets in Supabase, never in the browser bundle, repository, or chat. Configure the provider's consent screen, permissions and publishing status before offering it to customer accounts. Microsoft requests its required email scope.

## Production acceptance checks

Enable and verify one provider at a time. In a clean browser, test first login, cancel and retry, existing verified-email account, Contact return, sign-out, and email/password fallback. Confirm the customer can reach their Account and a signed-in Contact enquiry still works. If any provider fails, switch it off in Supabase; the site hides it automatically. Supabase handles any identity linking; the app never merges identities or grants roles based on profile metadata.

Run the local contract checks with `node scripts/test-social-auth.cjs`. These test provider gating, the PKCE challenge and callback flow, the Contact return, and cancellation; they do not prove a provider has been registered.
