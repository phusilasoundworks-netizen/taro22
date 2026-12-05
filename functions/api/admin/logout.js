import { json, originAllowed, clearCookie } from "./_lib.js";
export async function onRequestPost({ request }) {
  if (!originAllowed(request)) return json({ error: "คำขอไม่ถูกต้อง" }, 403);
  return json({ ok: true }, 200, { "Set-Cookie": [clearCookie("taro22_admin"), clearCookie("taro22_admin_challenge")].join(", ") });
}
