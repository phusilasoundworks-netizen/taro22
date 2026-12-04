import {json,sessionFor,currentUser,sb,config,originAllowed} from "../_lib/auth.js";


async function broadcast(c,topic,event,payload){
  const r=await fetch(c.url+"/realtime/v1/api/broadcast",{method:"POST",headers:{"apikey":c.service,"content-type":"application/json"},body:JSON.stringify({messages:[{topic,event,payload,private:false}]})});
  if(!r.ok)throw Error("ส่งสัญญาณ Realtime ไม่สำเร็จ");
}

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
    if(!/^\d{4}$/.test(code))return json({error:"รหัสห้องไม่ถูกต้อง"},400);
    const c=config(env),room=await getRoom(c,code);
    if(!room)return json({error:"ไม่พบห้องนี้"},404);
    if(body.action==="status"){
      const a=await sessionFor(request,env);
      if(a.error)return a.error;
      const user=await currentUser(a.c,a.s);
      if(room.mother_id!==user.id)return json({error:"คุณไม่มีสิทธิ์ดูข้อมูลห้องนี้"},403);
      const events=await getEvents(c,room.id);
      return json({room_code:code,room_id:room.id,status:room.status,supabase_url:c.url,supabase_anon_key:c.anon,selections:(events||[]).map(e=>({card_id:e.card_id,position:e.position,created_at:e.created_at})),updated_at:events?.length?events[events.length-1].created_at:null},200,a.set?{"Set-Cookie":a.set}:{});
    }
    if(body.action!=="save"&&body.action!=="begin")return json({error:"ไม่รู้จักคำสั่งนี้"},400);
    const memberId=String(body.member_id||"");
    if(!/^[0-9a-f-]{36}$/i.test(memberId))return json({error:"ไม่พบข้อมูลผู้เข้าร่วมห้อง"},401);
    const members=await sb(c.url,c.service,"/rest/v1/room_members?select=id,room_id,role&id=eq."+encodeURIComponent(memberId)+"&room_id=eq."+encodeURIComponent(room.id)+"&role=eq.guest&limit=1",{method:"GET",bearer:c.serviceJwt});
    if(!members?.length)return json({error:"ไม่มีสิทธิ์ส่งผลการเลือกในห้องนี้"},403);
    if(room.status==="completed")return json({error:"ห้องนี้ปิดการใช้งานแล้ว"},409);
    if(body.action==="begin"){
      await sb(c.url,c.service,"/rest/v1/rooms?id=eq."+encodeURIComponent(room.id),{method:"PATCH",bearer:c.serviceJwt,headers:{Prefer:"return=minimal"},body:JSON.stringify({status:"selecting"})});
      await broadcast(c,"room:"+room.id,"selection:begin",{status:"selecting",room_code:code});
      return json({ok:true,status:"selecting",room_id:room.id});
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
    const snapshot=rows.map((row,index)=>({cardId:row.card_id,tablePosition:row.position,selectionOrder:index+1}));
    await broadcast(c,"room:"+room.id,"selection:update",{room_code:code,selections:snapshot,total:snapshot.length,updated_at:new Date().toISOString()});
    return json({ok:true,total:rows.length,selections:snapshot});
  }catch(e){return json({error:e.message||"ไม่สามารถซิงก์ข้อมูลการเลือกไพ่ได้"},400)}
}