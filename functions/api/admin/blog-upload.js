import { json, originAllowed, getAdminSession } from "./_lib.js";

const MAX_BYTES = 8 * 1024 * 1024;
const TYPES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif"
};
function validImage(bytes, type) {
  if (type === "image/jpeg") return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === "image/png") return bytes.length > 8 && [137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v);
  if (type === "image/webp") return bytes.length > 12 && String.fromCharCode(...bytes.slice(0,4)) === "RIFF" && String.fromCharCode(...bytes.slice(8,12)) === "WEBP";
  if (type === "image/avif") return bytes.length > 12 && String.fromCharCode(...bytes.slice(4,8)) === "ftyp" && /avif|avis/.test(String.fromCharCode(...bytes.slice(8,16)));
  return false;
}
export async function onRequestPost({request,env}) {
  if (!originAllowed(request)) return json({error:"คำขอไม่ถูกต้อง"},403);
  try {
    if (!await getAdminSession(request,env)) return json({error:"กรุณาเข้าสู่ระบบใหม่"},401);
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return json({error:"กรุณาเลือกไฟล์รูปภาพ"},400);
    if (!TYPES[file.type]) return json({error:"รองรับเฉพาะ JPG, PNG, WebP และ AVIF"},415);
    if (file.size < 1 || file.size > MAX_BYTES) return json({error:"รูปภาพต้องมีขนาดไม่เกิน 8 MB"},413);
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!validImage(bytes,file.type)) return json({error:"ชนิดไฟล์ไม่ตรงกับข้อมูลภาพ กรุณาเลือกไฟล์รูปภาพใหม่"},415);
    const now = new Date();
    const path = "blog/" + now.getUTCFullYear() + "/" + String(now.getUTCMonth()+1).padStart(2,"0") + "/" + crypto.randomUUID() + "." + TYPES[file.type];
    const base = String(env.SUPABASE_URL || "").replace(/\/$/,"");
    const key = env.SUPABASE_SERVICE_ROLE_KEY;
    if (!base || !key) throw new Error("Storage configuration missing");
    const uploaded = await fetch(base + "/storage/v1/object/blog-media/" + path, {
      method:"POST",
      headers:{
        apikey:key,
        Authorization:"Bearer " + (env.SUPABASE_SERVICE_ROLE_JWT || key),
        "Content-Type":file.type,
        "Cache-Control":"public, max-age=31536000, immutable",
        "x-upsert":"false"
      },
      body:bytes
    });
    if (!uploaded.ok) {
      const detail = await uploaded.text();
      console.error("TARO22_BLOG_UPLOAD_FAILURE",uploaded.status,detail.slice(0,180));
      return json({error:"อัปโหลดไม่สำเร็จ กรุณาลองใหม่"},502);
    }
    const publicUrl = base + "/storage/v1/object/public/blog-media/" + path;
    return json({ok:true,url:publicUrl,path,mime_type:file.type,size:file.size});
  } catch(e) {
    console.error("TARO22_BLOG_UPLOAD_ERROR",String(e?.message||e).slice(0,180));
    return json({error:"เกิดข้อผิดพลาดระหว่างอัปโหลดรูปภาพ"},500);
  }
}
