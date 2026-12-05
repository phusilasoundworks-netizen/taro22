import { json, originAllowed, getAdmin, db, randomHex, base32, encryptSecret, getChallenge } from "./_lib.js";
export async function onRequestPost({ request, env }) {
  if (!originAllowed(request)) return json({ error: "คำขอไม่ถูกต้อง" }, 403);
  try {
    const admin = await getAdmin(env);
    const challenge = await getChallenge(request, env);
    if (!admin || admin.totp_enabled || !challenge || challenge.stage !== "setup" || Number(challenge.ver) !== Number(admin.session_version)) return json({ error: "กรุณาเริ่มการตั้งค่าจากหน้า Setup ด้วย Bootstrap Token ก่อน" }, 403);
    const secret = base32(crypto.getRandomValues(new Uint8Array(20)));
    const encrypted = await encryptSecret(secret, env);
    await db(env, "platform_admin_auth?id=eq.true", { method: "PATCH", body: JSON.stringify({ pending_totp_secret_ciphertext: encrypted, updated_at: new Date().toISOString() }) });
    const issuer = "TARO22 Admin";
    const uri = "otpauth://totp/" + encodeURIComponent(issuer + ":" + admin.username) + "?secret=" + secret + "&issuer=" + encodeURIComponent(issuer) + "&algorithm=SHA1&digits=6&period=30";
    const refreshedChallenge = await import("./_lib.js").then(m => m.setChallenge({ stage: "setup", ver: Number(admin.session_version) }, env));
    return json({ ok: true, secret, uri, account: admin.username }, 200, { "Set-Cookie": refreshedChallenge });
  } catch (e) { return json({ error: "สร้าง Authenticator ไม่สำเร็จ ตรวจสอบ Cloudflare Secrets" }, 500); }
}
