import { json, originAllowed, getAdminSession, db } from "./_lib.js";

const slugOk = /^[a-z0-9][a-z0-9-]{0,140}$/;
const allowedTags = new Set(["p","h1","h2","h3","h4","strong","b","em","i","u","s","ul","ol","li","blockquote","a","img","figure","figcaption","hr","br","div","span","pre","code","table","thead","tbody","tr","th","td"]);
const voidTags = new Set(["img","hr","br"]);
function cleanHtml(input) {
  const source = String(input || "").slice(0, 500000);
  return source.replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|iframe|object|embed|form|input|button|textarea|select|svg|math|video|audio|link|meta|base)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<(script|style|iframe|object|embed|form|input|button|textarea|select|svg|math|video|audio|link|meta|base)\b[^>]*\/?\s*>/gi, "")
    .replace(/<\/?([a-z0-9-]+)([^>]*)>/gi, (full, rawTag, rawAttrs) => {
      const tag=rawTag.toLowerCase();
      if(!allowedTags.has(tag)) return "";
      if(full.startsWith("</")) return voidTags.has(tag)?"":"</"+tag+">";
      const attrs=[];
      const re=/([a-zA-Z-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'=<>]+))/g;
      let m;
      while((m=re.exec(rawAttrs))){
        const name=m[1].toLowerCase(), value=m[3]??m[4]??m[5]??"";
        if(name.startsWith("on")||name==="style"||name==="srcdoc") continue;
        if(["class","title","alt","width","height"].includes(name)) attrs.push(name+'="'+value.replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;")+'"');
        else if(name==="href"&&tag==="a"&&/^(https?:|mailto:|\/|#)/i.test(value)) attrs.push('href="'+value.replace(/&/g,"&amp;").replace(/"/g,"&quot;")+'"');
        else if(name==="src"&&tag==="img"&&/^https:\/\//i.test(value)) attrs.push('src="'+value.replace(/&/g,"&amp;").replace(/"/g,"&quot;")+'"');
        else if(name==="target"&&tag==="a"&&value==="_blank") {attrs.push('target="_blank"');attrs.push('rel="noopener noreferrer"');}
      }
      return "<"+tag+(attrs.length?" "+attrs.join(" "):"")+(voidTags.has(tag)?">":">");
    });
}
function textValue(v,max){return String(v||"").trim().slice(0,max);}
export async function onRequestGet({request,env}) {
  try {
    if(!await getAdminSession(request,env)) return json({error:"กรุณาเข้าสู่ระบบใหม่"},401);
    const [articles,categories]=await Promise.all([
      db(env,"blog_articles?select=*,blog_categories(id,name,slug)&order=updated_at.desc"),
      db(env,"blog_categories?select=*&order=sort_order.asc,name.asc")
    ]);
    return json({articles:articles||[],categories:categories||[]});
  } catch(e) { console.error("TARO22_BLOG_READ_FAILURE",String(e?.message||e).slice(0,180)); return json({error:"โหลดบทความไม่สำเร็จ"},500); }
}
export async function onRequestPost({request,env}) {
  if(!originAllowed(request)) return json({error:"คำขอไม่ถูกต้อง"},403);
  try {
    if(!await getAdminSession(request,env)) return json({error:"กรุณาเข้าสู่ระบบใหม่"},401);
    const b=await request.json();
    if(b.action==="save_category") {
      const name=textValue(b.name,100),slug=textValue(b.slug,141).toLowerCase();
      if(!name||!/^[a-z0-9][a-z0-9-]{0,100}$/.test(slug)) return json({error:"ชื่อหรือ URL หมวดหมู่ไม่ถูกต้อง"},400);
      const payload={name,slug,description:textValue(b.description,500)||null,sort_order:Math.max(0,Math.min(10000,Number(b.sort_order)||0)),updated_at:new Date().toISOString()};
      const rows=b.id?await db(env,"blog_categories?id=eq."+encodeURIComponent(b.id),{method:"PATCH",body:JSON.stringify(payload)}):await db(env,"blog_categories",{method:"POST",body:JSON.stringify(payload)});
      if(!rows?.[0]) throw new Error("category save returned no row");
      return json({ok:true,category:rows[0]});
    }
    if(b.action==="save_article") {
      const title=textValue(b.title,220),slug=textValue(b.slug,141).toLowerCase();
      if(!title||!slugOk.test(slug)) return json({error:"ชื่อบทความหรือ URL ไม่ถูกต้อง"},400);
      const status=b.publish===true?"published":"draft",html=cleanHtml(b.content_html);
      const payload={title,slug,category_id:b.category_id||null,excerpt:textValue(b.excerpt,1000)||null,content_html:html,status,seo_title:textValue(b.seo_title,220)||null,seo_description:textValue(b.seo_description,500)||null,cover_image_url:/^https:\/\//i.test(String(b.cover_image_url||""))?String(b.cover_image_url).slice(0,2000):null,published_at:status==="published"?(b.published_at||new Date().toISOString()):null,updated_at:new Date().toISOString()};
      const rows=b.id?await db(env,"blog_articles?id=eq."+encodeURIComponent(b.id),{method:"PATCH",body:JSON.stringify(payload)}):await db(env,"blog_articles",{method:"POST",body:JSON.stringify(payload)});
      if(!rows?.[0]) throw new Error("article save returned no row");
      return json({ok:true,article:rows[0]});
    }
    return json({error:"ไม่รู้จักคำสั่งนี้"},400);
  } catch(e) { console.error("TARO22_BLOG_WRITE_FAILURE",String(e?.message||e).slice(0,200)); return json({error:"บันทึกไม่สำเร็จ กรุณาตรวจสอบข้อมูลและลองอีกครั้ง"},500); }
}
