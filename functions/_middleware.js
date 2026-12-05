import { db } from "./api/admin/_lib.js";

const pageSlugs = new Map([
  ["/about.html", "about"], ["/services.html", "services"], ["/guide.html", "guide"],
  ["/privacy.html", "privacy"], ["/terms.html", "terms"]
]);
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[ch]));
}
function renderBlock(block) {
  if (!block || typeof block !== "object") return "";
  if (block.type === "heading") return "<h2>" + escapeHtml(block.text) + "</h2>";
  if (block.type === "paragraph") return "<p>" + escapeHtml(block.text) + "</p>";
  if (block.type === "notice") return '<div class="notice">' + escapeHtml(block.text) + "</div>";
  if (block.type === "list" && Array.isArray(block.items)) {
    return "<ul>" + block.items.map(item => "<li>" + escapeHtml(item) + "</li>").join("") + "</ul>";
  }
  return "";
}
function renderContent(blocks) {
  return Array.isArray(blocks) ? blocks.slice(0, 150).map(renderBlock).join("") : "";
}
export async function onRequest({ request, env, next }) {
  const url = new URL(request.url);
  const slug = pageSlugs.get(url.pathname);
  if (!slug || request.method !== "GET") return next();
  const response = await next();
  if (!response.ok || !response.headers.get("content-type")?.includes("text/html")) return response;
  try {
    const rows = await db(env, "public_pages?slug=eq." + encodeURIComponent(slug) + "&status=eq.published&select=slug,title,description,content_json,seo_title,seo_description,canonical_path,updated_at&limit=1");
    const page = rows?.[0];
    if (!page) return response;
    const [faqRows, navRows] = await Promise.all([
      slug === "guide" ? db(env, "public_faqs?is_published=eq.true&select=question,answer_json&order=sort_order.asc") : Promise.resolve([]),
      db(env, "public_navigation?is_visible=eq.true&select=label,href&order=sort_order.asc")
    ]);
    let html = await response.text();
    const title = escapeHtml(page.seo_title || page.title || "TARO22");
    const description = escapeHtml(page.seo_description || page.description || "");
    const faqHtml = faqRows?.length
      ? "<h2>คำถามที่พบบ่อย</h2>" + faqRows.map(f => "<h3>" + escapeHtml(f.question) + "</h3>" + renderContent(f.answer_json)).join("")
      : "";
    html = html.replace(/<title>[^<]*<\\/title>/i, "<title>" + title + "</title>");
    html = html.replace(/<meta name="description" content="[^"]*">/i, '<meta name="description" content="' + description + '">');
    html = html.replace(/<meta property="og:title" content="[^"]*">/i, '<meta property="og:title" content="' + title + '">');
    html = html.replace(/<meta property="og:description" content="[^"]*">/i, '<meta property="og:description" content="' + description + '">');
    html = html.replace(/<meta property="og:url" content="[^"]*">/i, '<meta property="og:url" content="https://taro22.com' + escapeHtml(page.canonical_path || url.pathname) + '">');
    html = html.replace(/<article class="content">[\\s\\S]*?<\\/article>/i, '<article class="content">' + renderContent(page.content_json) + faqHtml + "</article>");
    if (Array.isArray(navRows) && navRows.length) {
      const nav = "<nav>" + navRows.map(item => '<a href="' + escapeHtml(item.href) + '">' + escapeHtml(item.label) + "</a>").join("") + "</nav>";
      html = html.replace(/<nav>[\\s\\S]*?<\\/nav>/i, nav);
    }
    const headers = new Headers(response.headers);
    headers.set("content-type", "text/html; charset=utf-8");
    headers.set("cache-control", "public, max-age=60, s-maxage=300");
    headers.set("last-modified", new Date(page.updated_at || Date.now()).toUTCString());
    return new Response(html, { status: response.status, statusText: response.statusText, headers });
  } catch (error) {
    console.error("TARO22_CMS_RENDER_FAILURE", String(error?.message || error).slice(0, 180));
    return response;
  }
}
