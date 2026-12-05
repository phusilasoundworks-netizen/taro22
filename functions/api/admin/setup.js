import { json, originAllowed, db, getAdmin, randomHex, passwordHash, setChallenge } from "./_lib.js";
export async function onRequestPost({ request, env }) {
  if (!originAllowed(request)) return json({ error: "คำขอไม่ถูกต้อง" }, 403);
  let stage = "configuration";
  try {
    if (!env.TARO22_ADMIN_BOOTSTRAP_TOKEN) throw new Error("Missing TARO22_ADMIN_BOOTSTRAP_TOKEN");
    if (!env.TARO22_ADMIN_SESSION_SECRET) throw new Error("Missing TARO22_ADMIN_SESSION_SECRET");
    stage = "request";
    const body = await request.json();
    if (String(body.bootstrapToken || "") !== env.TARO22_ADMIN_BOOTSTRAP_TOKEN) return json({ error: "Bootstrap Token ไม่ถูกต้อง" }, 403);
    stage = "check_existing_admin";
    const existing = await getAdmin(env);
    const username = String(body.username || "").trim();
    const password = String(body.password || "");
    if (existing) {
      if (existing.totp_enabled) return json({ error: "ระบบตั้งค่าเจ้าของแล้ว ไม่สามารถสมัครซ้ำได้" }, 409);
      if (username !== existing.username || password.length < 14 || await passwordHash(password, existing.password_salt) !== existing.password_hash) {
        return json({ error: "Username หรือ Password ไม่ถูกต้องสำหรับดำเนินการตั้งค่าต่อ" }, 401);
      }
      stage = "resume_setup_challenge";
      const challenge = await setChallenge({ stage: "setup", ver: Number(existing.session_version) }, env);
      return json({ ok: true, next: "/admin/enroll.html", message: "ดำเนินการตั้งค่า Authenticator ต่อได้" }, 200, { "Set-Cookie": challenge });
    }
    if (!/^[a-zA-Z0-9._-]{4,40}$/.test(username)) return json({ error: "Username ต้องมี 4–40 ตัว ใช้ a-z, 0-9, จุด ขีด หรือขีดล่าง" }, 400);
    if (password.length < 14 || password.length > 128) return json({ error: "Password ต้องมีอย่างน้อย 14 ตัวอักษร" }, 400);
    stage = "hash_password";
    const salt = randomHex(16);
    const hash = await passwordHash(password, salt);
    stage = "insert_admin";
    const rows = await db(env, "platform_admin_auth", { method: "POST", body: JSON.stringify({ id: true, username, password_salt: salt, password_hash: hash, totp_enabled: false }) });
    const created = rows?.[0];
    if (!created) throw new Error("Insert returned no representation; verify Supabase REST grants and Prefer return=representation");
    stage = "create_setup_challenge";
    const challenge = await setChallenge({ stage: "setup", ver: Number(created.session_version) }, env);
    return json({ ok: true, next: "/admin/enroll.html", message: "สร้างบัญชีเจ้าของแล้ว กรุณาตั้งค่า Authenticator" }, 201, { "Set-Cookie": challenge });
  } catch (e) {
    const detail = String(e?.message || e || "Unknown error").replace(/Bearer\s+\S+/gi, "Bearer [redacted]").slice(0, 220);
    console.error("TARO22_ADMIN_SETUP_FAILURE", JSON.stringify({ stage, name: String(e?.name || "Error").slice(0, 50), detail }));
    return json({ error: "ตั้งค่าบัญชีไม่สำเร็จ", reference: "TARO22_ADMIN_SETUP_FAILURE", stage, diagnostic: detail }, 500);
  }
}
