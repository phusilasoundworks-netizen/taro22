# TARO22 Admin Security — Setup Guide

## What is included

- A single platform-owner account. Mother accounts cannot access or become platform admins.
- Username + password, followed by Google Authenticator (TOTP).
- Ten one-time recovery codes; only SHA-256 hashes are stored.
- TOTP secret encrypted at rest with AES-GCM using a Cloudflare secret.
- Eight-hour signed admin session cookie; the server checks the current session version.
- Failed-login throttling and temporary lockout.
- Emergency reset using a separate Cloudflare secret. Reset invalidates prior sessions, TOTP and recovery codes.
- Admin and API paths are excluded from search indexing.

The admin dashboard is currently an authenticated foundation. The content editing interface and public-page rendering from CMS records are a later implementation step; the existing public pages remain static for now.

## Apply Supabase migrations

Run these files in Supabase SQL Editor, in this order:

1. `supabase/migrations/202612060002_platform_admin_security.sql`
2. `supabase/migrations/202612060003_public_cms_schema.sql`

These migrations create tables with RLS enabled and deny direct access to `anon` and `authenticated`. Cloudflare Pages Functions use the existing server-side service-role credentials.

## Add Cloudflare Pages secrets

In Cloudflare Dashboard:

1. Open **Workers & Pages** → select the TARO22 Pages project.
2. Open **Settings** → **Variables and Secrets**.
3. Add the following as **Secrets** (not plain text variables):

| Secret name | Purpose |
|---|---|
| `TARO22_ADMIN_BOOTSTRAP_TOKEN` | One-time first-owner setup gate |
| `TARO22_ADMIN_SESSION_SECRET` | Signs login challenge and admin session cookies |
| `TARO22_ADMIN_ENCRYPTION_KEY` | Encrypts TOTP secret at rest; must be 32 bytes encoded as base64url |
| `TARO22_ADMIN_RECOVERY_KEY` | Emergency recovery key if phone and recovery codes are both lost |

Generate independent random values. Do not reuse the same value for different secrets. Example with OpenSSL:

- Bootstrap token: `openssl rand -hex 32`
- Session secret: `openssl rand -hex 32`
- Emergency recovery key: `openssl rand -hex 32`
- Encryption key: `openssl rand -base64 32` then convert to base64url by replacing `+` with `-`, `/` with `_`, and removing trailing `=`.

Do not send these values in chat, commit them to GitHub, or place them in browser code. Keep the Emergency Recovery Key in a separate secure password manager or offline record.

The existing Supabase secrets must also be configured for Pages Functions: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and (if used by the current project) `SUPABASE_SERVICE_ROLE_JWT`.

After adding or changing secrets, trigger a new Pages deployment so the Functions receive them.

## First-time owner setup

1. After the deployment is ready, open `https://taro22.com/admin/setup.html`.
2. Enter the Bootstrap Token, choose a unique username, and create a strong password of at least 14 characters.
3. The setup flow redirects to `/admin/enroll.html`.
4. Open Google Authenticator → Add a code → Enter a setup key. Use the displayed Setup Key and account label. Keep the key private.
5. Enter the current six-digit code to enable 2FA.
6. Save all ten Recovery Codes in a password manager and preferably keep an offline copy. Each code works once.
7. Open `https://taro22.com/admin/` and sign in with username/password, then the six-digit Authenticator code.

The Bootstrap Token is only used for first-time setup. Once the owner row exists, the setup API refuses another registration.

## If the phone is lost

- If Recovery Codes are available: sign in with username/password, then use one unused Recovery Code instead of the Authenticator code. The system consumes that code, invalidates the remaining codes and old sessions, disables the lost Authenticator, and forces enrollment of the new phone. Save the newly issued ten Recovery Codes.
- If both phone and recovery codes are lost: open `/admin/recovery.html`, enter the Emergency Recovery Key, and set a new username/password. This disables the old TOTP secret, deletes all recovery codes and invalidates prior sessions. Then enroll a new Authenticator and save the newly issued recovery codes.

The Emergency Recovery Key is effectively a master key. Anyone who obtains it can reset the platform-owner account. Store it separately from the phone and Recovery Codes.

## Important limitations before production use

- The current recovery flow resets credentials and requires re-enrollment; it is not a self-service email recovery flow.
- The dashboard is only a protected landing page at this stage. CMS editing screens, content APIs, audit events for every edit, and SEO-aware server rendering still need to be built.
- Test first on a preview/staging deployment before using the production domain.
- Do not publish legal pages as legally approved solely because the CMS tables exist; the current privacy and terms drafts still need review and a real support contact.
