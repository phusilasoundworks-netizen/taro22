import { json, originAllowed, db, getAdmin, randomHex, passwordHash, setChallenge } from "./_lib.js";
export async function onRequestPost({ request, env }) {
  if (!originAllowed(request)) return json({ error: "คำขอไม่ถูกต้อง" }, 403);
  try {
    if (!env.TARO22_ADMIN_RECOVERY_KEY) return json({ error: "ยังไม่ได้ตั้งค่า Emergency Recovery Secret ใน Cloudflare" }, 503);
    const body = await request.json();
    if (String(body.recoveryKey || "") !== env.TARO22_ADMIN_RECOVERY_KEY) return json({ error: "Recovery Key ไม่ถูกต้อง" }, 403);
    const admin = await getAdmin(env);
    if (!admin) return json({ error: "ยังไม่มีบัญชีเจ้าของระบบ" }, 404);
    const username = String(body.username || "").trim();
    const password = String(body.password || "");
    if (!/^[a-zA-Z0-9._-]{4,40}$/.test(username) || password.length < 14 || password.length > 128) return json({ error: "Username หรือ Password ไม่ผ่านเงื่อนไขความปลอดภัย" }, 400);
    const salt = randomHex(16);
    const hash = await passwordHash(password, salt);
    const nextVersion = Number(admin.session_version) + 1;
    await db(env, "platform_admin_auth?id=eq.true", { method: "PATCH", body: JSON.stringify({ username, password_salt: salt, password_hash: hash, totp_secret_ciphertext: null, pending_totp_secret_ciphertext: null, totp_enabled: false, last_totp_step: 0, failed_attempts: 0, locked_until: null, session_version: nextVersion, updated_at: new Date().toISOString() }) });
    await db(env, "platform_admin_recovery_codes", { method: "DELETE", headers: { Prefer: "return=minimal" } });
    const setupCookie = await setChallenge({ stage: "setup", ver: nextVersion }, env);
    return json({ ok: true, next: "/admin/enroll.html", message: "รีเซ็ตบัญชีแล้ว กรุณาตั้งค่า Authenticator ใหม่" }, 200, { "Set-Cookie": setupCookie });
  } catch (e) { return json({ error: "กู้คืนบัญชีไม่สำเร็จ" }, 500); }
}
