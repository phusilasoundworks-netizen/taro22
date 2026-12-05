
async function broadcast(c,topic,event,payload){
  const r=await fetch(c.url+"/realtime/v1/api/broadcast",{method:"POST",headers:{"apikey":c.service,"content-type":"application/json"},body:JSON.stringify({messages:[{topic,event,payload,private:false}]})});
  if(!r.ok)throw Error("ส่งสัญญาณ Realtime ไม่สำเร็จ");
}
import {json,sessionFor,currentUser,sb,config,originAllowed} from "../_lib/auth.js";

export async function onRequestPost({request,env}){
  if(!originAllowed(request))return json({error:"คำขอไม่ถูกต้อง"},403);
  try{
    const body=await request.json(),code=String(body.room_code||"").trim();
    if(!/^\d{4}$/.test(code))return json({error:"รหัสห้องไม่ถูกต้อง"},400);
    const c=config(env);
    if(body.action==="status"){
      const a=await sessionFor(request,env);if(a.error)return a.error;
      const u=await currentUser(a.c,a.s);
      const rooms=await sb(a.c.url,a.c.service,"/rest/v1/rooms?select=id,room_code,shuffle_count,shuffle_mode,shuffle_started_at&room_code=eq."+encodeURIComponent(code)+"&mother_id=eq."+encodeURIComponent(u.id)+"&limit=1",{method:"GET",bearer:a.c.serviceJwt});
      if(!rooms?.[0])return json({error:"ไม่พบห้องนี้ หรือคุณไม่มีสิทธิ์ดูสถานะ"},404);
      return json({...rooms[0],supabase_url:a.c.url,supabase_anon_key:a.c.anon});
    }
    const memberId=String(body.member_id||"").trim(),mode=body.mode==="riffle"?"riffle":"ritual";
    if(!memberId)return json({error:"ไม่พบข้อมูลผู้เล่น"},400);
    const rooms=await sb(c.url,c.service,"/rest/v1/rooms?select=id,room_code&room_code=eq."+encodeURIComponent(code)+"&limit=1",{method:"GET",bearer:c.serviceJwt});
    const room=rooms?.[0];if(!room)return json({error:"ไม่พบห้องนี้"},404);
    const members=await sb(c.url,c.service,"/rest/v1/room_members?select=id&room_id=eq."+encodeURIComponent(room.id)+"&id=eq."+encodeURIComponent(memberId)+"&role=eq.guest&limit=1",{method:"GET",bearer:c.serviceJwt});
    if(!members?.length)return json({error:"ไม่พบสิทธิ์ผู้เล่นในห้องนี้"},403);
    const current=await sb(c.url,c.service,"/rest/v1/rooms?select=shuffle_count&id=eq."+encodeURIComponent(room.id)+"&limit=1",{method:"GET",bearer:c.serviceJwt});
    const count=(Number(current?.[0]?.shuffle_count)||0)+1;
    const rows=await sb(c.url,c.service,"/rest/v1/rooms?id=eq."+encodeURIComponent(room.id),{method:"PATCH",bearer:c.serviceJwt,headers:{Prefer:"return=representation"},body:JSON.stringify({shuffle_count:count,shuffle_mode:mode,shuffle_started_at:new Date().toISOString()})});
    const startedAt=rows?.[0]?.shuffle_started_at||null;
    await broadcast(c,"room:"+room.id,"shuffle:start",{room_code:code,shuffle_count:count,shuffle_mode:mode,shuffle_started_at:startedAt});
    return json({ok:true,shuffle_count:count,shuffle_mode:mode,shuffle_started_at:startedAt});
  }catch(e){return json({error:e.message||"ดำเนินการไม่สำเร็จ"},400)}
}
