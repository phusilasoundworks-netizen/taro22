import {json,sessionFor,currentUser,sb,originAllowed} from "./_lib/auth.js";

export async function onRequestPost({request,env}) {
  if (!originAllowed(request)) return json({error:"คำขอไม่ถูกต้อง"},403);
  const a=await sessionFor(request,env);
  if(a.error)return a.error;
  try {
    const u=await currentUser(a.c,a.s);
    const form=await request.formData();
    const file=form.get("avatar");
    if(!file || typeof file.arrayBuffer!=="function") return json({error:"กรุณาเลือกรูปภาพ"},400);
    const allowed={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"};
    if(!allowed[file.type]) return json({error:"รองรับไฟล์ JPG, PNG และ WEBP เท่านั้น"},415);
    if(file.size<1 || file.size>3*1024*1024) return json({error:"รูปภาพต้องมีขนาดไม่เกิน 3 MB"},413);
    const path=u.id+"/avatar."+allowed[file.type];
    const bytes=await file.arrayBuffer();
    const upload=await fetch(a.c.url+"/storage/v1/object/mother-avatars/"+path,{
      method:"POST",
      headers:{
        apikey:a.c.service,
        Authorization:"Bearer "+a.c.serviceJwt,
        "Content-Type":file.type,
        "x-upsert":"true",
        "cache-control":"3600"
      },
      body:bytes
    });
    if(!upload.ok) throw Error("ไม่สามารถอัปโหลดรูปภาพไปยังพื้นที่จัดเก็บได้");
    const avatar_url=a.c.url+"/storage/v1/object/public/mother-avatars/"+path+"?v="+Date.now();
    const rows=await sb(a.c.url,a.c.service,"/rest/v1/mother_profiles?user_id=eq."+encodeURIComponent(u.id),{
      method:"PATCH",bearer:a.c.serviceJwt,
      headers:{Prefer:"return=representation"},
      body:JSON.stringify({avatar_url})
    });
    if(!rows?.length) throw Error("ไม่พบโปรไฟล์แม่หมอ");
    return json({avatar_url},200,a.set?{"Set-Cookie":a.set}:{});
  } catch(e) {
    return json({error:e.message||"อัปโหลดรูปภาพไม่สำเร็จ"},400);
  }
}
