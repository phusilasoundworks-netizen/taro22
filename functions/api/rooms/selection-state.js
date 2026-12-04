import {json,sessionFor,currentUser,sb,config,originAllowed} from "../_lib/auth.js";

async function getRoom(c,code){
  const rows=await sb(c.url,c.service,"/rest/v1/rooms?select=id,room_code,mother_id,status,created_at&room_code=eq."+encodeURIComponent(code)+"&limit=1",{method:"GET",bearer:c.serviceJwt});
  return rows?.[0]||null;
}
async function getEvents(c,roomId){
  return sb(c.url,c.service,"/rest/v1/reading_events?select=card_id,position,sequence_no,created_at&room_id=eq."+encodeURIComponent(roomId)+"&sequence_no=lte.10&order=sequence_no.asc",{method:"GET",bearer:c.serviceJwt});
}
export async function onRequestPost({request,env}){
  if(!originAllowed(request))return json({error:"คำขอไม่ถูกต้อง"},403);
  try{
    const body=await request.json(),code=String(body.room_code||"").trim();
    if(!/^\\d{4}$/.test(code))return json({error:"รหัสห้องไม่ถูกต้อง"},400);
    const c=config(env),room=await getRoom(c,code);
    if(!room)return json({error:"ไม่พบห้องนี้"},404);
    if(body.action==="status"){
      const a=await sessionFor(request,env);
      if(a.error)return a.error;
      const user=await currentUser(a.c,a.s);
      if(room.mother_id!==user.id)return json({error:"คุณไม่มีสิทธิ์ดูข้อมูลห้องนี้"},403);
      const events=await getEvents(c,room.id);
      return json({room_code:code,status:room.status,selections:(events||[]).map(e=>({card_id:e.card_id,position:e.position,created_at:e.created_at})),updated_at:events?.length?events[events.length-1].created_at:null},200,a.set?{"Set-Cookie":a.set}:{});
    }
    if(body.action!=="save"&&body.action!=="begin")return json({error:"ไม่รู้จักคำสั่งนี้"},400);
    const memberId=String(body.member_id||"");
    if(!/^[0-9a-f-]{36}$/i.test(memberId))return json({error:"ไม่พบข้อมูลผู้เข้าร่วมห้อง"},401);
    const members=await sb(c.url,c.service,"/rest/v1/room_members?select=id,room_id,role&id=eq."+encodeURIComponent(memberId)+"&room_id=eq."+encodeURIComponent(room.id)+"&role=eq.guest&limit=1",{method:"GET",bearer:c.serviceJwt});
    if(!members?.length)return json({error:"ไม่มีสิทธิ์ส่งผลการเลือกในห้องนี้"},403);
    if(room.status==="completed")return json({error:"ห้องนี้ปิดการใช้งานแล้ว"},409);
    if(body.action==="begin"){
      await sb(c.url,c.service,"/rest/v1/rooms?id=eq."+encodeURIComponent(room.id),{method:"PATCH",bearer:c.serviceJwt,headers:{Prefer:"return=minimal"},body:JSON.stringify({status:"selecting"})});
      return json({ok:true,status:"selecting"});
    }
    const input=Array.isArray(body.selections)?body.selections:[];
    if(input.length>10)return json({error:"เลือกไพ่ได้ไม่เกิน 10 ใบ"},400);
    const seen=new Set(),rows=[];
    for(let i=0;i<input.length;i++){
      const cardId=Number(input[i]?.card_id),position=i+1;
      if(!Number.isInteger(cardId)||cardId<0||cardId>21||seen.has(cardId))return json({error:"ข้อมูลไพ่ไม่ถูกต้อง"},400);
      seen.add(cardId);rows.push({room_id:room.id,card_id:cardId,position,sequence_no:position});
    }
    await sb(c.url,c.service,"/rest/v1/reading_events?room_id=eq."+encodeURIComponent(room.id)+"&sequence_no=lte.10",{method:"DELETE",bearer:c.serviceJwt,headers:{Prefer:"return=minimal"}});
    if(rows.length)await sb(c.url,c.service,"/rest/v1/reading_events",{method:"POST",bearer:c.serviceJwt,headers:{Prefer:"return=minimal"},body:JSON.stringify(rows)});
    return json({ok:true,total:rows.length});
  }catch(e){return json({error:e.message||"ไม่สามารถซิงก์ข้อมูลการเลือกไพ่ได้"},400)}
}