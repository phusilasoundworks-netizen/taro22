import { json, originAllowed, getAdmin, passwordHash, failAttempt, clearFailures, isLocked, setChallenge } from "./_lib.js";
export async function onRequestPost({ request, env }) {
  if (!originAllowed(request)) return json({ error: "คำขอไม่ถูกต้อง" }, 403);
  try {
    const admin = await getAdmin(env);
    if (!admin || !admin.totp_enabled) return json({ error: "ระบบเจ้าของยังตั้งค่าไม่เสร็จ" }, 503);
    if (isLocked(admin)) return json({ error: "ล็อกอินชั่วคราว กรุณารอ 15 นาที" }, 429);
    const body = await request.json();
    const username = String(body.username || "");
    const password = String(body.password || "");
    const hash = await passwordHash(password, admin.password_salt);
    if (username !== admin.username || hash !== admin.password_hash) {
      await failAttempt(env, admin);
      return json({ error: "Username หรือ Password ไม่ถูกต้อง" }, 401);
    }
    await clearFailures(env);
    const challenge = await setChallenge({ stage: "totp", ver: Number(admin.session_version) }, env);
    return json({ ok: true, next: "totp" }, 200, { "Set-Cookie": challenge });
  } catch (e) { return json({ error: "เข้าสู่ระบบไม่สำเร็จ" }, 500); }
}
