import {json,sessionFor,currentUser,sb,originAllowed} from "../_lib/auth.js";

export async function onRequestPost({request,env}){
  if(!originAllowed(request))return json({error:"คำขอไม่ถูกต้อง"},403);
  const a=await sessionFor(request,env);
  if(a.error)return a.error;
  try{
    const u=await currentUser(a.c,a.s);
    const body=await request.json();
    const code=String(body.room_code||"").trim();
    if(!/^\d{4}$/.test(code))return json({error:"รหัสห้องไม่ถูกต้อง"},400);
    const rooms=await sb(a.c.url,a.c.service,"/rest/v1/rooms?select=id,room_code,status,created_at&room_code=eq."+encodeURIComponent(code)+"&mother_id=eq."+encodeURIComponent(u.id)+"&limit=1",{method:"GET",bearer:a.c.serviceJwt});
    const room=rooms?.[0];
    if(!room)return json({error:"ไม่พบห้องนี้ หรือคุณไม่มีสิทธิ์ดูสถานะ"},404);
    const members=await sb(a.c.url,a.c.service,"/rest/v1/room_members?select=display_name,role,joined_at&room_id=eq."+encodeURIComponent(room.id)+"&role=eq.guest&joined_at=gt."+encodeURIComponent(room.created_at)+"&order=joined_at.asc&limit=1",{method:"GET",bearer:a.c.serviceJwt});
    const customer=members?.[0]||null;
    return json({room_code:room.room_code,status:room.status,joined:!!customer,customer_name:customer?.display_name||null});
  }catch(e){return json({error:e.message||"ตรวจสอบสถานะห้องไม่สำเร็จ"},400)}
}
