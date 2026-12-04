# TARO22 Mother Account — Phase 1

This branch adds the database foundation only. It does not enable Phone Auth or SMS.

## Account design decision

The registration UI will ask for a Thai mobile number and password. Supabase Auth will own password hashing and sessions. Because this project is not enabling Supabase Phone Auth/SMS in the initial phase, the backend will map the normalized phone number to a non-deliverable internal Auth email using a server-only HMAC secret. The mapping must remain stable; never change `TARO22_PHONE_HMAC_SECRET` after accounts exist.

The internal Auth email is not a recovery email and must never be shown to the user. The optional recovery email is a separate profile field and must be verified through a real email challenge before it can be used for recovery.

## Database migration

Run `supabase/migrations/202612040001_mother_profiles.sql` once in Supabase SQL Editor after reviewing it. It creates `mother_profiles`, owner-only RLS policies, an immutable phone/slug guard, and a public-safe view. It does not alter `cards`, `rooms`, `room_members`, or `reading_events`.

## Security requirements for the next backend step

- Never expose the Supabase service-role key or HMAC secret in browser code.
- Implement signup/login through Cloudflare Pages Functions only.
- Normalize Thai phone numbers to E.164 before hashing.
- Use HMAC-SHA-256 with `TARO22_PHONE_HMAC_SECRET` to derive the internal Auth email.
- Create Auth users server-side with email already confirmed (the internal address is not a mailbox), then create the profile with the service-role key.
- Set secure, HttpOnly, SameSite=Lax session cookies; do not put service-role credentials in the client.
- Add rate limiting and generic login errors before production.
- Do not implement password recovery by phone until a phone verification method exists. Recovery email remains unusable until verified.
- The first deployment must remain on a preview branch until signup, login, logout, profile edits, uniqueness, and account recovery behavior are tested.

## Cloudflare Pages secrets required for the backend phase

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (secret)
- `TARO22_PHONE_HMAC_SECRET` (secret; generate a long random value and keep it permanently)
