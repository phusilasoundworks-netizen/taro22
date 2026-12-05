import { json, originAllowed, getAdminSession, db } from "./_lib.js";

const allowedStatuses = new Set(["draft", "published", "archived"]);
const allowedSlugs = new Set(["about", "services", "guide", "privacy", "terms"]);

function parseJson(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "string") return JSON.parse(value);
  return value;
}
function validBlocks(value) {
  if (!Array.isArray(value) || value.length > 150) return false;
  return value.every(block => block && typeof block === "object" &&
    ["heading", "paragraph", "list", "notice"].includes(block.type) &&
    (typeof block.text === "string" || (block.type === "list" && Array.isArray(block.items))) &&
    JSON.stringify(block).length <= 12000);
}
async function snapshot(env, entityType, entityId, action, snapshot) {
  await db(env, "content_revisions", { method: "POST", body: JSON.stringify({
    entity_type: entityType, entity_id: entityId || null, action, snapshot_json: snapshot, actor: "platform-owner"
  }) });
}

export async function onRequestGet({ request, env }) {
  try {
    const admin = await getAdminSession(request, env);
    if (!admin) return json({ error: "กรุณาเข้าสู่ระบบใหม่" }, 401);
    const [pages, faqs, settings, legal, navigation] = await Promise.all([
      db(env, "public_pages?select=*&order=updated_at.desc"),
      db(env, "public_faqs?select=*&order=sort_order.asc"),
      db(env, "site_settings?select=*&limit=1"),
      db(env, "legal_documents?select=*&order=document_type.asc,version.desc"),
      db(env, "public_navigation?select=*&order=sort_order.asc")
    ]);
    return json({ pages: pages || [], faqs: faqs || [], settings: settings?.[0] || null, legal: legal || [], navigation: navigation || [] });
  } catch (e) {
    console.error("TARO22_ADMIN_CONTENT_READ_FAILURE", String(e?.message || e).slice(0, 200));
    return json({ error: "โหลดข้อมูล CMS ไม่สำเร็จ" }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!originAllowed(request)) return json({ error: "คำขอไม่ถูกต้อง" }, 403);
  try {
    const admin = await getAdminSession(request, env);
    if (!admin) return json({ error: "กรุณาเข้าสู่ระบบใหม่" }, 401);
    const body = await request.json();
    if (body.action === "save_page") {
      const slug = String(body.slug || "").trim().toLowerCase();
      const title = String(body.title || "").trim();
      const description = String(body.description || "").trim();
      const seoTitle = String(body.seo_title || "").trim();
      const seoDescription = String(body.seo_description || "").trim();
      const blocks = parseJson(body.content_json, []);
      if (!/^[a-z0-9][a-z0-9-]{0,100}$/.test(slug) || !title || title.length > 180 || description.length > 500 || !validBlocks(blocks)) {
        return json({ error: "ข้อมูลหน้าเว็บไม่ถูกต้อง ตรวจชื่อหน้าและรูปแบบ Content JSON" }, 400);
      }
      const status = body.publish === true ? "published" : "draft";
      const payload = { slug, title, description, content_json: blocks, status, seo_title: seoTitle || null, seo_description: seoDescription || null, canonical_path: "/" + slug + ".html", published_at: status === "published" ? new Date().toISOString() : null, updated_at: new Date().toISOString() };
      let rows;
      if (body.id) {
        rows = await db(env, "public_pages?id=eq." + encodeURIComponent(body.id), { method: "PATCH", body: JSON.stringify(payload) });
      } else {
        rows = await db(env, "public_pages", { method: "POST", body: JSON.stringify(payload) });
      }
      const page = rows?.[0];
      if (!page) throw new Error("CMS page save returned no row");
      await snapshot(env, "public_pages", page.id, status === "published" ? "publish" : "update", page);
      return json({ ok: true, page });
    }
    if (body.action === "save_faq") {
      const question = String(body.question || "").trim();
      const answer = parseJson(body.answer_json, []);
      if (!question || question.length > 500 || !validBlocks(answer)) return json({ error: "ข้อมูล FAQ ไม่ถูกต้อง" }, 400);
      const payload = { question, answer_json: answer, sort_order: Math.max(0, Math.min(10000, Number(body.sort_order) || 0)), is_published: body.publish === true, updated_at: new Date().toISOString() };
      const rows = body.id
        ? await db(env, "public_faqs?id=eq." + encodeURIComponent(body.id), { method: "PATCH", body: JSON.stringify(payload) })
        : await db(env, "public_faqs", { method: "POST", body: JSON.stringify(payload) });
      if (!rows?.[0]) throw new Error("FAQ save returned no row");
      await snapshot(env, "public_faqs", rows[0].id, "update", rows[0]);
      return json({ ok: true, faq: rows[0] });
    }
    if (body.action === "save_navigation") {
      const label = String(body.label || "").trim();
      const href = String(body.href || "").trim();
      if (!label || label.length > 80 || !/^\/[a-zA-Z0-9/_-]*$/.test(href) || href.startsWith("//")) return json({ error: "ข้อมูลเมนูไม่ถูกต้อง" }, 400);
      const payload = { label, href, sort_order: Math.max(0, Math.min(10000, Number(body.sort_order) || 0)), is_visible: body.is_visible === true, updated_at: new Date().toISOString() };
      const rows = body.id
        ? await db(env, "public_navigation?id=eq." + encodeURIComponent(body.id), { method: "PATCH", body: JSON.stringify(payload) })
        : await db(env, "public_navigation", { method: "POST", body: JSON.stringify(payload) });
      if (!rows?.[0]) throw new Error("Navigation save returned no row");
      await snapshot(env, "public_pages", null, "navigation_update", rows[0]);
      return json({ ok: true, navigation: rows[0] });
    }
    if (body.action === "save_settings") {
      const payload = {
        id: true,
        site_name: String(body.site_name || "TARO22").slice(0, 100),
        canonical_origin: "https://taro22.com",
        support_email: String(body.support_email || "").slice(0, 254) || null,
        support_url: String(body.support_url || "").slice(0, 500) || null,
        default_meta_title: String(body.default_meta_title || "").slice(0, 180) || null,
        default_meta_description: String(body.default_meta_description || "").slice(0, 500) || null,
        updated_at: new Date().toISOString()
      };
      const rows = await db(env, "site_settings?on_conflict=id", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=representation" }, body: JSON.stringify(payload) });
      await snapshot(env, "site_settings", null, "update", rows?.[0] || payload);
      return json({ ok: true, settings: rows?.[0] || payload });
    }
    return json({ error: "ไม่รู้จักคำสั่งนี้" }, 400);
  } catch (e) {
    console.error("TARO22_ADMIN_CONTENT_WRITE_FAILURE", String(e?.message || e).slice(0, 220));
    return json({ error: "บันทึกข้อมูลไม่สำเร็จ กรุณาตรวจสอบข้อมูลและลองอีกครั้ง" }, 500);
  }
}
