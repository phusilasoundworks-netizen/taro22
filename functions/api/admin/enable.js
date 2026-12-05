import { json, originAllowed, getAdmin, db, decryptSecret, verifyTotp, randomHex, sha256, getChallenge } from "./_lib.js";
export async function onRequestPost({ request, env }) {
  if (!originAllowed(request)) return json({ error: "คำขอไม่ถูกต้อง" }, 403);
  try {
    const admin = await getAdmin(env);
    const challenge = await getChallenge(request, env);
    if (!admin || admin.totp_enabled || !admin.pending_totp_secret_ciphertext || !challenge || challenge.stage !== "setup" || Number(challenge.ver) !== Number(admin.session_version)) return json({ error: "ไม่พบขั้นตอนตั้งค่าที่ได้รับอนุญาต" }, 403);
    const secret = await decryptSecret(admin.pending_totp_secret_ciphertext, env);
    const step = await verifyTotp(secret, (await request.json()).code, admin.last_totp_step);
    if (!step) return json({ error: "รหัสไม่ถูกต้องหรือหมดอายุ ลองรหัสใหม่จากแอป" }, 401);
    const codes = Array.from({ length: 10 }, () => randomHex(6).toUpperCase().match(/.{1,4}/g).join("-"));
    const hashes = await Promise.all(codes.map(sha256));
    await db(env, "platform_admin_auth?id=eq.true", { method: "PATCH", body: JSON.stringify({ totp_secret_ciphertext: admin.pending_totp_secret_ciphertext, pending_totp_secret_ciphertext: null, totp_enabled: true, last_totp_step: step, failed_attempts: 0, locked_until: null, updated_at: new Date().toISOString() }) });
    await db(env, "platform_admin_recovery_codes", { method: "DELETE", headers: { Prefer: "return=minimal" } });
    await db(env, "platform_admin_recovery_codes", { method: "POST", body: JSON.stringify(hashes.map(code_hash => ({ code_hash }))) });
    return json({ ok: true, recoveryCodes: codes, warning: "แสดงรหัสสำรองครั้งนี้ครั้งเดียว ให้บันทึกไว้นอกเครื่อง" });
  } catch (e) { return json({ error: "เปิดใช้ Authenticator ไม่สำเร็จ" }, 500); }
}
