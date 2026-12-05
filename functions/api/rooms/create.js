import {json,sessionFor,currentUser,sb,originAllowed} from "../_lib/auth.js";

function randomCode(){
  const a=new Uint32Array(1);crypto.getRandomValues(a);
  return String(a[0]%10000).padStart(4,"0");
}
async function sha256(value){
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
export async function onRequestPost({request,env}){
  if(!originAllowed(request))return json({error:"คำขอไม่ถูกต้อง"},403);
  const a=await sessionFor(request,env);
  if(a.error)return a.error;
  try{
    const u=await currentUser(a.c,a.s);
    const p=await sb(a.c.url,a.c.anon,"/rest/v1/mother_profiles?select=user_id&user_id=eq."+encodeURIComponent(u.id),{method:"GET",bearer:a.s.access_token});
    if(!p?.length)return json({error:"กรุณาสร้างโปรไฟล์แม่หมอก่อน"},409);
    const cat=await sb(a.c.url,a.c.anon,"/rest/v1/mother_service_categories?select=category_key&mother_id=eq."+encodeURIComponent(u.id)+"&category_key=eq.tarot22&is_enabled=eq.true",{method:"GET",bearer:a.s.access_token});
    if(!cat?.length)return json({error:"กรุณาเปิดใช้งานหมวดไพ่ยิปซี 22 ใบก่อน"},409);
    const hostToken=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
    const host_token_hash=await sha256(hostToken);
    let created=null;
    for(let i=0;i<5&&!created;i++){
      const room_code=randomCode();
      try{
        const rows=await sb(a.c.url,a.c.service,"/rest/v1/rooms",{method:"POST",bearer:a.c.serviceJwt,headers:{Prefer:"return=representation"},body:JSON.stringify({mother_id:u.id,room_code,status:"waiting",host_token_hash})});
        created=rows?.[0]||null;
      }catch(e){if(i===4)throw e}
    }
    if(!created)throw Error("สร้างห้องไม่สำเร็จ กรุณาลองอีกครั้ง");
    return json({room:{id:created.id,room_code:created.room_code,status:created.status,category:"tarot22"},host_token:hostToken},201,a.set?{"Set-Cookie":a.set}:{});
  }catch(e){return json({error:e.message||"สร้างห้องดูดวงไม่สำเร็จ"},400)}
}
