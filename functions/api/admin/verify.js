import { json, originAllowed, getAdmin, getChallenge, setAdminSession, clearFailures, failAttempt, isLocked, decryptSecret, verifyTotp, db, sha256, clearCookie } from "./_lib.js";
export async function onRequestPost({ request, env }) {
  if (!originAllowed(request)) return json({ error: "คำขอไม่ถูกต้อง" }, 403);
  try {
    const admin = await getAdmin(env);
    const challenge = await getChallenge(request, env);
    if (!admin || !challenge || challenge.stage !== "totp" || Number(challenge.ver) !== Number(admin.session_version)) return json({ error: "ขั้นตอนยืนยันหมดอายุ กรุณาเข้าสู่ระบบใหม่" }, 401);
    if (isLocked(admin)) return json({ error: "ล็อกอินชั่วคราว กรุณารอ 15 นาที" }, 429);
    const body = await request.json();
    let step = null;
    if (body.recoveryCode) {
      const hash = await sha256(String(body.recoveryCode).trim().toUpperCase());
      const rows = await db(env, "platform_admin_recovery_codes?code_hash=eq." + hash + "&used_at=is.null&select=id");
      if (rows?.length) {
        await db(env, "platform_admin_recovery_codes?id=eq." + rows[0].id + "&used_at=is.null", { method: "PATCH", body: JSON.stringify({ used_at: new Date().toISOString() }) });
        step = Number(admin.last_totp_step || 0) + 1;
      }
    } else {
      const secret = await decryptSecret(admin.totp_secret_ciphertext, env);
      step = await verifyTotp(secret, body.code, admin.last_totp_step);
    }
    if (!step) {
      await failAttempt(env, admin);
      return json({ error: "รหัสยืนยันไม่ถูกต้อง" }, 401);
    }
    if (!body.recoveryCode) {
      const updated = await db(env, "platform_admin_auth?id=eq.true&last_totp_step=lt." + step, { method: "PATCH", body: JSON.stringify({ last_totp_step: step, failed_attempts: 0, locked_until: null, updated_at: new Date().toISOString() }) });
      if (!updated?.length) return json({ error: "รหัสนี้ถูกใช้แล้ว กรุณารอรหัสถัดไป" }, 409);
    } else {
      await clearFailures(env);
    }
    return json({ ok: true }, 200, { "Set-Cookie": await setAdminSession(admin, env) + ", " + clearCookie("taro22_admin_challenge") });
  } catch (e) { return json({ error: "ยืนยันตัวตนไม่สำเร็จ" }, 500); }
}
