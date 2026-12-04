import {json,sessionFor,currentUser,sb,config,originAllowed} from "../_lib/auth.js";

async function broadcast(c,topic,event,payload){
  const r=await fetch(c.url+"/realtime/v1/api/broadcast",{
    method:"POST",
    headers:{"apikey":c.service,"content-type":"application/json"},
    body:JSON.stringify({messages:[{topic,event,payload,private:false}]})
  });
  if(!r.ok)throw Error("ส่งสัญญาณ Realtime ไม่สำเร็จ");
}

async function getRoom(c,code){
  const rows=await sb(c.url,c.service,"/rest/v1/rooms?select=id,room_code,mother_id,status,created_at&room_code=eq."+encodeURIComponent(code)+"&limit=1",{method:"GET",bearer:c.serviceJwt});
  return rows?.[0]||null;
}

async function getSelections(c,roomId){
  return sb(c.url,c.service,
    "/rest/v1/room_selections?select=card_id,selection_order,table_position,created_at&room_id=eq."+encodeURIComponent(roomId)+"&order=selection_order.asc",
    {method:"GET",bearer:c.serviceJwt});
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
      const rows=await getSelections(c,room.id);
      return json({
        room_code:code,room_id:room.id,status:room.status,
        supabase_url:c.url,supabase_anon_key:c.anon,
        selections:(rows||[]).map(row=>({
          card_id:row.card_id,position:row.selection_order,
          selection_order:row.selection_order,table_position:row.table_position,
          created_at:row.created_at
        })),
        updated_at:rows?.length?rows[rows.length-1].created_at:null
      },200,a.set?{"Set-Cookie":a.set}:{});
    }

    if(body.action!=="save"&&body.action!=="begin"&&body.action!=="confirm")return json({error:"ไม่รู้จักคำสั่งนี้"},400);
    const memberId=String(body.member_id||"");
    if(!/^[0-9a-f-]{36}$/i.test(memberId))return json({error:"ไม่พบข้อมูลผู้เข้าร่วมห้อง"},401);
    const members=await sb(c.url,c.service,
      "/rest/v1/room_members?select=id,room_id,role&id=eq."+encodeURIComponent(memberId)+"&room_id=eq."+encodeURIComponent(room.id)+"&role=eq.guest&limit=1",
      {method:"GET",bearer:c.serviceJwt});
    if(!members?.length)return json({error:"ไม่มีสิทธิ์ส่งผลการเลือกในห้องนี้"},403);
    if(room.status==="completed")return json({error:"ห้องนี้ปิดการใช้งานแล้ว"},409);

    if(body.action==="confirm"){
      const saved=await getSelections(c,room.id);
      if(!saved||saved.length!==10)return json({error:"กรุณาเลือกไพ่ให้ครบ 10 ใบก่อนยืนยัน"},409);
      await broadcast(c,"room:"+room.id,"selection:confirmed",{room_code:code,total:10,confirmed_at:new Date().toISOString()});
      return json({ok:true,confirmed:true,room_id:room.id});
    }

    if(body.action==="begin"){
      await sb(c.url,c.service,"/rest/v1/rooms?id=eq."+encodeURIComponent(room.id),{
        method:"PATCH",bearer:c.serviceJwt,headers:{Prefer:"return=minimal"},
        body:JSON.stringify({status:"selecting"})
      });
      await broadcast(c,"room:"+room.id,"selection:begin",{status:"selecting",room_code:code});
      return json({ok:true,status:"selecting",room_id:room.id});
    }

    const input=Array.isArray(body.selections)?body.selections:[];
    if(input.length>10)return json({error:"เลือกไพ่ได้ไม่เกิน 10 ใบ"},400);
    const seen=new Set(),rows=[];
    for(let i=0;i<input.length;i++){
      const cardId=Number(input[i]?.card_id);
      if(!Number.isInteger(cardId)||cardId<0||cardId>21||seen.has(cardId))
        return json({error:"ข้อมูลไพ่ไม่ถูกต้อง"},400);
      seen.add(cardId);
      rows.push({card_id:cardId,position:i+1});
    }

    // The database function replaces the full selection atomically.
    await sb(c.url,c.service,"/rest/v1/rpc/replace_room_selections",{
      method:"POST",bearer:c.serviceJwt,
      body:JSON.stringify({p_room_id:room.id,p_member_id:memberId,p_selections:rows})
    });

    const snapshot=rows.map((row,index)=>({
      cardId:row.card_id,tablePosition:row.card_id+1,selectionOrder:index+1
    }));
    await broadcast(c,"room:"+room.id,"selection:update",{
      room_code:code,selections:snapshot,total:snapshot.length,
      updated_at:new Date().toISOString()
    });
    return json({ok:true,total:rows.length,selections:snapshot});
  }catch(e){
    return json({error:e.message||"ไม่สามารถซิงก์ข้อมูลการเลือกไพ่ได้"},400);
  }
}
