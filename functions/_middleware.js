import { db, getAdminSession, getChallenge } from "./api/admin/_lib.js";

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
  if (request.method === "GET" && (url.pathname === "/admin" || url.pathname.startsWith("/admin/"))) {
    const isLogin = url.pathname === "/admin" || url.pathname === "/admin/" || url.pathname === "/admin/index.html";
    const isSetup = url.pathname === "/admin/setup.html";
    const isEnroll = url.pathname === "/admin/enroll.html";
    let session = null;
    try { session = await getAdminSession(request, env); } catch {}
    if (isLogin && session) return Response.redirect(new URL("/admin/dashboard.html", url.origin), 302);
    if (isLogin || isSetup) return next();
    if (isEnroll) {
      let challenge = null;
      try { challenge = await getChallenge(request, env); } catch {}
      if (challenge?.stage === "setup") return next();
      return Response.redirect(new URL("/admin/", url.origin), 302);
    }
    if (!session) return Response.redirect(new URL("/admin/", url.origin), 302);
  }
  if (request.method === "GET" && (url.pathname === "/blog.html" || /^\/blog\/[a-z0-9][a-z0-9-]{0,140}\/?$/.test(url.pathname))) {
    const articleMatch = url.pathname.match(/^\/blog\/([a-z0-9][a-z0-9-]{0,140})\/?$/);
    const assetRequest = articleMatch ? new Request(new URL("/blog.html", url.origin), { method: "GET", headers: request.headers }) : request;
    const response = await next(assetRequest);
    if (!response.ok || !response.headers.get("content-type")?.includes("text/html")) return response;
    try {
      let html = await response.text();
      let root = "";
      let title = "บทความ TARO22";
      let description = "บทความและความรู้จาก TARO22";
      let canonical = "https://taro22.com/blog.html";
      if (articleMatch) {
        const slug = articleMatch[1];
        const rows = await db(env, "blog_articles?slug=eq." + encodeURIComponent(slug) + "&status=eq.published&select=*,blog_categories(name,slug)&limit=1");
        const article = rows?.[0];
        if (!article) return new Response("ไม่พบบทความที่ต้องการ", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
        title = escapeHtml(article.seo_title || article.title);
        description = escapeHtml(article.seo_description || article.excerpt || "บทความจาก TARO22");
        canonical = "https://taro22.com/blog/" + article.slug;
        const cover = article.cover_image_url ? '<img class="blog-cover" src="' + escapeHtml(article.cover_image_url) + '" alt="' + escapeHtml(article.title) + '">' : "";
        const category = article.blog_categories?.name ? '<div class="blog-meta">' + escapeHtml(article.blog_categories.name) + '</div>' : "";
        root = '<article class="blog-article"><a href="/blog.html">← บทความทั้งหมด</a>' + category + '<h1>' + escapeHtml(article.title) + '</h1>' + (article.published_at ? '<div class="blog-meta">' + new Date(article.published_at).toLocaleDateString("th-TH") + '</div>' : '') + cover + (article.excerpt ? '<p class="lead">' + escapeHtml(article.excerpt) + '</p>' : '') + (article.content_html || "") + '</article>';
      } else {
        const [articles, categories] = await Promise.all([
          db(env, "blog_articles?status=eq.published&select=title,slug,excerpt,cover_image_url,published_at,blog_categories(name)&order=published_at.desc"),
          db(env, "blog_categories?select=id,name,slug&order=sort_order.asc")
        ]);
        title = "บทความ TARO22 | ความรู้และเรื่องราว";
        root = '<h1>บทความ TARO22</h1><p>ความรู้และเรื่องราวเกี่ยวกับ TARO22</p>';
        if (categories?.length) root += '<div class="blog-meta">' + categories.map(c => '<a href="/blog.html?category=' + encodeURIComponent(c.slug) + '">' + escapeHtml(c.name) + '</a>').join(' · ') + '</div>';
        const selectedCategory = url.searchParams.get("category");
        const filtered = (articles || []).filter(a => !selectedCategory || a.blog_categories?.slug === selectedCategory);
        root += '<div class="blog-list">' + filtered.map(a => '<a class="blog-card" href="/blog/' + encodeURIComponent(a.slug) + '">' + (a.cover_image_url ? '<img class="blog-cover" src="' + escapeHtml(a.cover_image_url) + '" alt="' + escapeHtml(a.title) + '">' : '') + '<div class="blog-meta">' + escapeHtml(a.blog_categories?.name || "บทความ") + '</div><h2>' + escapeHtml(a.title) + '</h2><p>' + escapeHtml(a.excerpt || "") + '</p></a>').join("") + '</div>';
        if (!filtered.length) root += '<p>ยังไม่มีบทความในหมวดหมู่นี้</p>';
      }
      html = html.replace(/<title>[^<]*<\/title>/i, "<title>" + title + "</title>");
      html = html.replace(/<meta name="description" content="[^"]*">/i, '<meta name="description" content="' + description + '">');
      html = html.replace(/<link rel="canonical" href="[^"]*">/i, '<link rel="canonical" href="' + canonical + '">');
      html = html.replace("<!--BLOG_CONTENT-->", root);
      const headers = new Headers(response.headers);
      headers.set("content-type", "text/html; charset=utf-8");
      headers.set("cache-control", "public, max-age=60, s-maxage=300");
      return new Response(html, { status: 200, headers });
    } catch (error) {
      console.error("TARO22_BLOG_RENDER_FAILURE", String(error?.message || error).slice(0, 180));
      return response;
    }
  }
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
    html = html.replace(/<title>[^<]*<\/title>/i, "<title>" + title + "</title>");
    html = html.replace(/<meta name="description" content="[^"]*">/i, '<meta name="description" content="' + description + '">');
    html = html.replace(/<meta property="og:title" content="[^"]*">/i, '<meta property="og:title" content="' + title + '">');
    html = html.replace(/<meta property="og:description" content="[^"]*">/i, '<meta property="og:description" content="' + description + '">');
    html = html.replace(/<meta property="og:url" content="[^"]*">/i, '<meta property="og:url" content="https://taro22.com' + escapeHtml(page.canonical_path || url.pathname) + '">');
    html = html.replace(/<article class="content">[\s\S]*?<\/article>/i, '<article class="content">' + renderContent(page.content_json) + faqHtml + "</article>");
    if (Array.isArray(navRows) && navRows.length) {
      const nav = "<nav>" + navRows.map(item => '<a href="' + escapeHtml(item.href) + '">' + escapeHtml(item.label) + "</a>").join("") + "</nav>";
      html = html.replace(/<nav>[\s\S]*?<\/nav>/i, nav);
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
