import { json, originAllowed, getAdmin, getChallenge, setAdminSession, setChallenge, clearFailures, failAttempt, isLocked, decryptSecret, verifyTotp, db, sha256 } from "./_lib.js";
export async function onRequestPost({ request, env }) {
  if (!originAllowed(request)) return json({ error: "คำขอไม่ถูกต้อง" }, 403);
  try {
    const admin = await getAdmin(env);
    const challenge = await getChallenge(request, env);
    if (!admin || !challenge || challenge.stage !== "totp" || Number(challenge.ver) !== Number(admin.session_version)) return json({ error: "ขั้นตอนยืนยันหมดอายุ กรุณาเข้าสู่ระบบใหม่" }, 401);
    if (isLocked(admin)) return json({ error: "ล็อกอินชั่วคราว กรุณารอ 15 นาที" }, 429);
    const body = await request.json();

    // A recovery code is a one-time lost-phone recovery path. Consume it, revoke
    // all remaining codes and old sessions, then force a fresh Authenticator setup.
    if (body.recoveryCode) {
      const hash = await sha256(String(body.recoveryCode).trim().toUpperCase());
      const rows = await db(env, "platform_admin_recovery_codes?code_hash=eq." + hash + "&used_at=is.null&select=id");
      if (!rows?.length) {
        await failAttempt(env, admin);
        return json({ error: "Recovery Code ไม่ถูกต้องหรือถูกใช้แล้ว" }, 401);
      }
      const consumed = await db(env, "platform_admin_recovery_codes?id=eq." + rows[0].id + "&used_at=is.null", { method: "PATCH", body: JSON.stringify({ used_at: new Date().toISOString() }) });
      if (!consumed?.length) return json({ error: "Recovery Code นี้ถูกใช้ไปแล้ว" }, 409);
      const nextVersion = Number(admin.session_version) + 1;
      await db(env, "platform_admin_auth?id=eq.true", { method: "PATCH", body: JSON.stringify({
        totp_secret_ciphertext: null,
        pending_totp_secret_ciphertext: null,
        totp_enabled: false,
        last_totp_step: 0,
        failed_attempts: 0,
        locked_until: null,
        session_version: nextVersion,
        updated_at: new Date().toISOString()
      }) });
      await db(env, "platform_admin_recovery_codes", { method: "DELETE", headers: { Prefer: "return=minimal" } });
      const setupCookie = await setChallenge({ stage: "setup", ver: nextVersion }, env);
      return json({ ok: true, next: "/admin/enroll.html", message: "ใช้ Recovery Code สำเร็จ กรุณาลงทะเบียน Authenticator เครื่องใหม่" }, 200, { "Set-Cookie": setupCookie });
    }

    const secret = await decryptSecret(admin.totp_secret_ciphertext, env);
    const step = await verifyTotp(secret, body.code, admin.last_totp_step);
    if (!step) {
      await failAttempt(env, admin);
      return json({ error: "รหัสยืนยันไม่ถูกต้อง" }, 401);
    }
    const updated = await db(env, "platform_admin_auth?id=eq.true&last_totp_step=lt." + step, { method: "PATCH", body: JSON.stringify({ last_totp_step: step, failed_attempts: 0, locked_until: null, updated_at: new Date().toISOString() }) });
    if (!updated?.length) return json({ error: "รหัสนี้ถูกใช้แล้ว กรุณารอรหัสถัดไป" }, 409);
    await clearFailures(env);
    return json({ ok: true }, 200, { "Set-Cookie": await setAdminSession(admin, env) });
  } catch (e) { return json({ error: "ยืนยันตัวตนไม่สำเร็จ" }, 500); }
}
