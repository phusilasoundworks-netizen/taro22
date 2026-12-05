import { json, originAllowed, getAdminSession, db, randomHex, sha256, verifyTotp } from "./_lib.js";

export async function onRequestPost({ request, env }) {
  if (!originAllowed(request)) return json({ error: "คำขอไม่ถูกต้อง" }, 403);
  try {
    const admin = await getAdminSession(request, env);
    if (!admin || !admin.totp_enabled) return json({ error: "กรุณาเข้าสู่ระบบใหม่" }, 401);
    const body = await request.json();
    const step = await verifyTotp(
      await (async () => {
        const { decryptSecret } = await import("./_lib.js");
        return decryptSecret(admin.totp_secret_ciphertext, env);
      })(),
      body.code,
      admin.last_totp_step
    );
    if (!step) return json({ error: "รหัส Google Authenticator ไม่ถูกต้องหรือถูกใช้แล้ว กรุณารอรหัสใหม่" }, 401);

    const updated = await db(env, "platform_admin_auth?id=eq.true&last_totp_step=lt." + step, {
      method: "PATCH",
      body: JSON.stringify({ last_totp_step: step, updated_at: new Date().toISOString() })
    });
    if (!updated?.length) return json({ error: "รหัสนี้ถูกใช้แล้ว กรุณารอรหัสใหม่" }, 409);

    const codes = Array.from({ length: 10 }, () => randomHex(6).toUpperCase().match(/.{1,4}/g).join("-"));
    const hashes = await Promise.all(codes.map(sha256));
    const inserted = await db(env, "platform_admin_recovery_codes", {
      method: "POST",
      body: JSON.stringify(hashes.map(code_hash => ({ code_hash })))
    });
    if (!inserted || inserted.length !== 10) throw new Error("Recovery code insert did not return ten rows");

    const keep = inserted.map(row => row.id).join(",");
    await db(env, "platform_admin_recovery_codes?id=not.in.(" + keep + ")", {
      method: "DELETE",
      headers: { Prefer: "return=minimal" }
    });
    return json({ ok: true, recoveryCodes: codes, warning: "รหัสชุดเดิมถูกยกเลิกแล้ว รหัสชุดใหม่นี้แสดงครั้งเดียว" });
  } catch (e) {
    console.error("TARO22_ADMIN_RECOVERY_ROTATE_FAILURE", String(e?.message || e).slice(0, 200));
    return json({ error: "ออก Recovery Codes ใหม่ไม่สำเร็จ" }, 500);
  }
}
