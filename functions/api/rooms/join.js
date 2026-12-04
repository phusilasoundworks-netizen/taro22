import {json,sb,config,originAllowed} from "../_lib/auth.js";

function normalizePhone(value){
  const digits=String(value||"").replace(/\\D/g,"");
  if(digits.length===10&&digits.startsWith("0"))return "+66"+digits.slice(1);
  throw Error("กรุณากรอกเบอร์มือถือไทย 10 หลัก");
}

export async function onRequestPost({request,env}){
  if(!originAllowed(request))return json({error:"คำขอไม่ถูกต้อง"},403);
  try{
    const c=config(env);
    const body=await request.json();
    const code=String(body.room_code||"").trim();
    const name=String(body.display_name||"").trim();
    const phone=normalizePhone(body.phone);
    if(!/^\\d{4}$/.test(code))return json({error:"รหัสห้องไม่ถูกต้อง"},400);
    if(name.length<1||name.length>60)return json({error:"กรุณากรอกชื่อ 1–60 ตัวอักษร"},400);
    const rooms=await sb(c.url,c.service,"/rest/v1/rooms?select=id,room_code,status&room_code=eq."+encodeURIComponent(code)+"&limit=1",{method:"GET",bearer:c.serviceJwt});
    const room=rooms?.[0];
    if(!room)return json({error:"ไม่พบห้องนี้ กรุณาตรวจสอบลิงก์จากแม่หมอ"},404);
    if(room.status==="completed")return json({error:"ห้องนี้ปิดการใช้งานแล้ว"},409);
    const members=await sb(c.url,c.service,"/rest/v1/room_members",{method:"POST",bearer:c.serviceJwt,headers:{Prefer:"return=representation"},body:JSON.stringify({room_id:room.id,display_name:name,phone_e164:phone,role:"customer"})});
    const member=members?.[0];
    if(!member)throw Error("เข้าร่วมห้องไม่สำเร็จ");
    return json({room:{room_code:room.room_code,status:room.status},member:{id:member.id,display_name:member.display_name}},201);
  }catch(e){return json({error:e.message||"เข้าร่วมห้องไม่สำเร็จ"},400)}
}
