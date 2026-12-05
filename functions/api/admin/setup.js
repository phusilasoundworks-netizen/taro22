import { json, originAllowed, db, getAdmin, randomHex, passwordHash, setChallenge } from "./_lib.js";
export async function onRequestPost({ request, env }) {
  if (!originAllowed(request)) return json({ error: "คำขอไม่ถูกต้อง" }, 403);
  try {
    if (!env.TARO22_ADMIN_BOOTSTRAP_TOKEN) return json({ error: "ยังไม่ได้ตั้งค่า Bootstrap Secret ใน Cloudflare" }, 503);
    const body = await request.json();
    if (String(body.bootstrapToken || "") !== env.TARO22_ADMIN_BOOTSTRAP_TOKEN) return json({ error: "Bootstrap Token ไม่ถูกต้อง" }, 403);
    if (await getAdmin(env)) return json({ error: "ระบบตั้งค่าเจ้าของแล้ว ไม่สามารถสมัครซ้ำได้" }, 409);
    const username = String(body.username || "").trim();
    const password = String(body.password || "");
    if (!/^[a-zA-Z0-9._-]{4,40}$/.test(username)) return json({ error: "Username ต้องมี 4–40 ตัว ใช้ a-z, 0-9, จุด ขีด หรือขีดล่าง" }, 400);
    if (password.length < 14 || password.length > 128) return json({ error: "Password ต้องมีอย่างน้อย 14 ตัวอักษร" }, 400);
    const salt = randomHex(16);
    const hash = await passwordHash(password, salt);
    const rows = await db(env, "platform_admin_auth", { method: "POST", body: JSON.stringify({ id: true, username, password_salt: salt, password_hash: hash, totp_enabled: false }) });
    const created = rows?.[0];
    if (!created) return json({ error: "สร้างบัญชีไม่สำเร็จ" }, 500);
    const challenge = await setChallenge({ stage: "setup", ver: Number(created.session_version) }, env);
    return json({ ok: true, next: "/admin/enroll.html", message: "สร้างบัญชีเจ้าของแล้ว กรุณาตั้งค่า Authenticator" }, 201, { "Set-Cookie": challenge });
  } catch (e) { return json({ error: "ตั้งค่าบัญชีไม่สำเร็จ" }, 500); }
}
