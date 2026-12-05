const enc = new TextEncoder();
const ADMIN_COOKIE = "taro22_admin";
const CHALLENGE_COOKIE = "taro22_admin_challenge";
const MAX_FAILURES = 5;
const LOCK_MINUTES = 15;

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }
  });
}
export function originAllowed(request) {
  const origin = request.headers.get("Origin");
  return !!origin && origin === new URL(request.url).origin;
}
export function cookie(name, value, maxAge) {
  return name + "=" + value + "; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=" + maxAge;
}
export function clearCookie(name) { return cookie(name, "", 0); }
function readCookie(request, name) {
  const item = (request.headers.get("Cookie") || "").split(";").map(x => x.trim()).find(x => x.startsWith(name + "="));
  return item ? item.slice(name.length + 1) : "";
}
function b64url(bytes) {
  let raw = "";
  for (const b of bytes) raw += String.fromCharCode(b);
  return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function fromB64url(value) {
  const raw = atob(value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
async function hmac(value, secret) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(value)));
}
async function signPayload(payload, secret) {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  return body + "." + b64url(await hmac(body, secret));
}
async function readSigned(value, secret) {
  try {
    const [body, signature] = value.split(".");
    if (!body || !signature) return null;
    const expected = await hmac(body, secret);
    const actual = fromB64url(signature);
    if (actual.length !== expected.length || !actual.every((v, i) => v === expected[i])) return null;
    const data = JSON.parse(new TextDecoder().decode(fromB64url(body)));
    if (!data.exp || data.exp < Math.floor(Date.now() / 1000)) return null;
    return data;
  } catch { return null; }
}
export async function setChallenge(payload, env) {
  return cookie(CHALLENGE_COOKIE, await signPayload({ ...payload, exp: Math.floor(Date.now()/1000) + 1800 }, required(env, "TARO22_ADMIN_SESSION_SECRET")), 1800);
}
export async function getChallenge(request, env) {
  return readSigned(readCookie(request, CHALLENGE_COOKIE), required(env, "TARO22_ADMIN_SESSION_SECRET"));
}
export async function setAdminSession(admin, env) {
  const value = await signPayload({
    sub: "platform-owner",
    ver: Number(admin.session_version),
    exp: Math.floor(Date.now()/1000) + 8 * 60 * 60
  }, required(env, "TARO22_ADMIN_SESSION_SECRET"));
  return cookie(ADMIN_COOKIE, value, 28800);
}
export async function getAdminSession(request, env) {
  const token = await readSigned(readCookie(request, ADMIN_COOKIE), required(env, "TARO22_ADMIN_SESSION_SECRET"));
  if (!token || token.sub !== "platform-owner") return null;
  const admin = await getAdmin(env);
  if (!admin || Number(admin.session_version) !== Number(token.ver) || !admin.totp_enabled) return null;
  return admin;
}
export function clearAdminCookies() {
  return [clearCookie(ADMIN_COOKIE), clearCookie(CHALLENGE_COOKIE)];
}
function required(env, key) {
  if (!env[key]) throw new Error("Missing Cloudflare secret: " + key);
  return env[key];
}
export async function db(env, path, options = {}) {
  const url = required(env, "SUPABASE_URL").replace(/\/$/, "");
  const key = required(env, "SUPABASE_SERVICE_ROLE_KEY");
  const headers = { apikey: key, Authorization: "Bearer " + (env.SUPABASE_SERVICE_ROLE_JWT || key), "content-type": "application/json", Prefer: "return=representation", ...(options.headers || {}) };
  const response = await fetch(url + "/rest/v1/" + path, { ...options, headers });
  const body = await response.text();
  let data = null;
  try { data = body ? JSON.parse(body) : null; } catch { data = body; }
  if (!response.ok) {
    const detail = data && typeof data === "object"
      ? [data.code, data.message, data.details, data.hint].filter(Boolean).join(" | ")
      : String(data || "");
    throw new Error("Supabase REST " + response.status + (detail ? ": " + detail : ""));
  }
  return data;
}
export async function getAdmin(env) {
  const rows = await db(env, "platform_admin_auth?id=eq.true&select=*");
  return rows?.[0] || null;
}
export async function sha256(value) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(value)))].map(x => x.toString(16).padStart(2, "0")).join("");
}
export function randomHex(bytes = 24) {
  return [...crypto.getRandomValues(new Uint8Array(bytes))].map(x => x.toString(16).padStart(2, "0")).join("");
}
export async function passwordHash(password, salt) {
  const material = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: enc.encode(salt), iterations: 100000, hash: "SHA-256" }, material, 256);
  return [...new Uint8Array(bits)].map(x => x.toString(16).padStart(2, "0")).join("");
}
export async function encryptSecret(secret, env) {
  const raw = fromB64url(required(env, "TARO22_ADMIN_ENCRYPTION_KEY"));
  if (raw.length !== 32) throw new Error("TARO22_ADMIN_ENCRYPTION_KEY must be base64url-encoded 32 bytes");
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(secret)));
  return b64url(new Uint8Array([...iv, ...ciphertext]));
}
export async function decryptSecret(value, env) {
  const raw = fromB64url(required(env, "TARO22_ADMIN_ENCRYPTION_KEY"));
  if (raw.length !== 32) throw new Error("Invalid encryption key");
  const bytes = fromB64url(value);
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12) }, key, bytes.slice(12));
  return new TextDecoder().decode(plain);
}
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32(bytes) {
  let bits = 0, value = 0, out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += BASE32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}
function decodeBase32(value) {
  let bits = 0, buffer = 0; const out = [];
  for (const char of value.toUpperCase().replace(/=+$/,"").replace(/\s/g,"")) {
    const index = BASE32.indexOf(char);
    if (index < 0) throw new Error("Invalid TOTP secret");
    buffer = (buffer << 5) | index; bits += 5;
    if (bits >= 8) { out.push((buffer >>> (bits - 8)) & 255); bits -= 8; }
  }
  return new Uint8Array(out);
}
export async function totp(secret, step) {
  const key = await crypto.subtle.importKey("raw", decodeBase32(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const counter = new Uint8Array(8);
  let n = BigInt(step);
  for (let i = 7; i >= 0; i--) { counter[i] = Number(n & 255n); n >>= 8n; }
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, counter));
  const offset = digest[digest.length - 1] & 15;
  const binary = ((digest[offset] & 127) << 24) | ((digest[offset+1] & 255) << 16) | ((digest[offset+2] & 255) << 8) | (digest[offset+3] & 255);
  return String(binary % 1000000).padStart(6, "0");
}
export async function verifyTotp(secret, code, lastStep = 0) {
  if (!/^\d{6}$/.test(String(code || ""))) return null;
  const current = Math.floor(Date.now() / 30000);
  for (const step of [current, current - 1, current + 1]) {
    if (step > Number(lastStep) && await totp(secret, step) === String(code)) return step;
  }
  return null;
}
export async function failAttempt(env, admin) {
  const failures = Number(admin.failed_attempts || 0) + 1;
  const lockedUntil = failures >= MAX_FAILURES ? new Date(Date.now() + LOCK_MINUTES * 60000).toISOString() : null;
  await db(env, "platform_admin_auth?id=eq.true", { method: "PATCH", body: JSON.stringify({ failed_attempts: failures >= MAX_FAILURES ? 0 : failures, locked_until: lockedUntil, updated_at: new Date().toISOString() }) });
}
export async function clearFailures(env) {
  await db(env, "platform_admin_auth?id=eq.true", { method: "PATCH", body: JSON.stringify({ failed_attempts: 0, locked_until: null, updated_at: new Date().toISOString() }) });
}
export function isLocked(admin) { return !!admin.locked_until && new Date(admin.locked_until).getTime() > Date.now(); }
