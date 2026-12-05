import { json, getAdminSession, originAllowed } from "./_lib.js";
export async function onRequestGet({ request, env }) {
  try {
    const admin = await getAdminSession(request, env);
    if (!admin) return json({ authenticated: false }, 401);
    return json({ authenticated: true, username: admin.username });
  } catch { return json({ authenticated: false }, 401); }
}
