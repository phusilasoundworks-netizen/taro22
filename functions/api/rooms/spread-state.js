import {json,sessionFor,currentUser,sb,config,originAllowed} from "../_lib/auth.js";

async function broadcast(c,roomId,event,payload){
  const r=await fetch(c.url+"/realtime/v1/api/broadcast",{method:"POST",headers:{"apikey":c.service,"content-type":"application/json"},body:JSON.stringify({messages:[{topic:"room:"+roomId,event,payload,private:false}]})});
  if(!r.ok)throw Error("ส่งสัญญาณ Realtime ไม่สำเร็จ");
}
async function roomByCode(c,code){
  const rows=await sb(c.url,c.service,"/rest/v1/rooms?select=id,room_code,mother_id,status&room_code=eq."+encodeURIComponent(code)+"&limit=1",{method:"GET",bearer:c.serviceJwt});
  return rows?.[0]||null;
}
async function loadState(c,room){
  let rows=await sb(c.url,c.service,"/rest/v1/room_spreads?select=*&room_id=eq."+encodeURIComponent(room.id)+"&limit=1",{method:"GET",bearer:c.serviceJwt});
  if(rows?.[0]){
    const current=rows[0];
    // The ten selected main cards are already laid out. Start the main-card reading
    // immediately; "placing" is reserved only for a deliberate follow-up draw.
    if(current.phase==="placing" && !current.return_to_reading){
      const updated=await sb(c.url,c.service,"/rest/v1/room_spreads?room_id=eq."+encodeURIComponent(room.id),{method:"PATCH",bearer:c.serviceJwt,headers:{Prefer:"return=minimal"},body:JSON.stringify({phase:"reading",target_position:null,updated_at:new Date().toISOString()})});
      current.phase="reading";
      current.target_position=null;
    }
    return current;
  }
  const selected=await sb(c.url,c.service,"/rest/v1/room_selections?select=card_id,selection_order&room_id=eq."+encodeURIComponent(room.id)+"&order=selection_order.asc",{method:"GET",bearer:c.serviceJwt});
  if(!selected||selected.length!==10)throw Error("ยังไม่มีไพ่หลักครบ 10 ใบจากการเลือกของลูกค้า");
  const ids=selected.map(x=>Number(x.card_id));
  const main=selected.map((x,i)=>({position:i+1,card_id:Number(x.card_id),extras:[]}));
  const reserve=Array.from({length:22},(_,i)=>i).filter(id=>!ids.includes(id));
  rows=await sb(c.url,c.service,"/rest/v1/room_spreads",{method:"POST",bearer:c.serviceJwt,headers:{Prefer:"resolution=ignore-duplicates,return=representation"},body:JSON.stringify({room_id:room.id,main_cards:main,reserve_cards:reserve,target_position:null,phase:"reading",revealed_cards:[]})});
  if(rows?.[0])return rows[0];
  const again=await sb(c.url,c.service,"/rest/v1/room_spreads?select=*&room_id=eq."+encodeURIComponent(room.id)+"&limit=1",{method:"GET",bearer:c.serviceJwt});
  return again?.[0]||null;
}
function publicState(state,role){
  const opened=new Set(Array.isArray(state.revealed_cards)?state.revealed_cards:[]);
  return {
    ...state,
    main_cards:(state.main_cards||[]).map(card=>({
      position:card.position,
      card_id:role==="mother"||opened.has("main:"+card.position+":-1")||Number(state.explain_position)===Number(card.position)?card.card_id:null,
      extras:(card.extras||[]).map((extra,index)=>({card_id:role==="mother"||opened.has("extra:"+card.position+":"+index)||Number(state.explain_position)===Number(card.position)?extra.card_id:null}))
    })),
    reserve_cards:(state.reserve_cards||[]).map((_,index)=>index)
  };
}
async function authorize(request,env,c,room,body){
  if(body.role==="mother"){
    const a=await sessionFor(request,env);if(a.error)return {error:a.error};
    const u=await currentUser(a.c,a.s);
    if(u.id!==room.mother_id)return {error:json({error:"คุณไม่มีสิทธิ์ควบคุมห้องนี้"},403)};
    return {role:"mother",headers:a.set?{"Set-Cookie":a.set}:{}};
  }
  const memberId=String(body.member_id||"");
  if(!/^[0-9a-f-]{36}$/i.test(memberId))return {error:json({error:"ไม่พบข้อมูลผู้เข้าร่วมห้อง"},401)};
  const members=await sb(c.url,c.service,"/rest/v1/room_members?select=id&room_id=eq."+encodeURIComponent(room.id)+"&id=eq."+encodeURIComponent(memberId)+"&role=eq.guest&limit=1",{method:"GET",bearer:c.serviceJwt});
  if(!members?.length)return {error:json({error:"ไม่มีสิทธิ์ในห้องนี้"},403)};
  return {role:"guest",memberId};
}
export async function onRequestPost({request,env}){
  if(!originAllowed(request))return json({error:"คำขอไม่ถูกต้อง"},403);
  try{
    const body=await request.json(),code=String(body.room_code||"").trim();
    if(!/^\d{4}$/.test(code))return json({error:"รหัสห้องไม่ถูกต้อง"},400);
    const c=config(env),room=await roomByCode(c,code);
    if(!room)return json({error:"ไม่พบห้องนี้"},404);
    const auth=await authorize(request,env,c,room,body);if(auth.error)return auth.error;
    let state=await loadState(c,room);if(!state)throw Error("เตรียมหน้าไพ่ไม่สำเร็จ");
    if(body.action==="status")return json({room_id:room.id,room_code:code,role:auth.role,state:publicState(state,auth.role),supabase_url:c.url,supabase_anon_key:c.anon},200,auth.headers||{});
    if(auth.role==="mother"){
      if(body.action==="target"){
        if(state.phase!=="placing" || state.return_to_reading)throw Error("ตอนนี้ไม่สามารถเลือกตำแหน่งในช่วงนี้ได้");
        if(state.reserve_cards.length<=2)throw Error("เหลือไพ่สำรอง 2 ใบสุดท้ายแล้ว เริ่มอ่านไพ่ได้เลย");
        const pos=Number(body.position);if(!Number.isInteger(pos)||pos<1||pos>10)throw Error("ตำแหน่งไพ่ไม่ถูกต้อง");
        state.target_position=pos;
      }else if(body.action==="start-reading"){
        if(state.phase!=="placing" || state.target_position || state.return_to_reading)throw Error("ยังจัดวางไพ่ไม่เสร็จ");
        state.phase="reading";
      }else if(body.action==="add-extra"){
        if(state.phase!=="reading")throw Error("ต้องอยู่ในช่วงอธิบายไพ่ก่อนจึงจะจับไพ่เพิ่มได้");
        if(state.reserve_cards.length<=2)throw Error("เหลือไพ่สำรอง 2 ใบสุดท้าย สงวนไว้และไม่สามารถจับเพิ่มได้");
        const pos=Number(body.position);if(!Number.isInteger(pos)||pos<1||pos>10)throw Error("ตำแหน่งไพ่ไม่ถูกต้อง");
        if(!(state.revealed_cards||[]).includes("main:"+pos+":-1"))throw Error("ต้องเปิดไพ่หลักตำแหน่งนี้ก่อน");
        state.phase="placing";state.target_position=pos;state.return_to_reading=true;state.explain_position=null;
      }else if(body.action==="explain"){
        if(state.phase!=="reading")throw Error("ยังไม่อยู่ในช่วงอธิบายไพ่");
        const pos=Number(body.position);if(!Number.isInteger(pos)||pos<1||pos>10)throw Error("ตำแหน่งไพ่ไม่ถูกต้อง");
        if(!(state.revealed_cards||[]).includes("main:"+pos+":-1"))throw Error("ต้องเปิดไพ่หลักตำแหน่งนี้ก่อน");
        state.explain_position=pos;
      }else if(body.action==="close-explain"){
        state.explain_position=null;
      }else if(body.action==="finish-reading"){
        if(state.phase!=="reading")throw Error("ยังไม่อยู่ในช่วงอ่านไพ่");
        const opened=new Set(Array.isArray(state.revealed_cards)?state.revealed_cards:[]);
        for(let pos=1;pos<=10;pos++)if(!opened.has("main:"+pos+":-1"))throw Error("กรุณาเปิดไพ่หลักให้ครบทั้ง 10 ใบก่อนจบการทำนาย");
        const members=await sb(c.url,c.service,"/rest/v1/room_members?select=display_name&room_id=eq."+encodeURIComponent(room.id)+"&role=eq.guest&order=joined_at.desc&limit=1",{method:"GET",bearer:c.serviceJwt});
        const customer=members?.[0]||null;
        const mothers=await sb(c.url,c.service,"/rest/v1/mother_profiles?select=display_name&user_id=eq."+encodeURIComponent(room.mother_id)+"&limit=1",{method:"GET",bearer:c.serviceJwt});
        const motherProfile=mothers?.[0]||null;
        const completedAt=new Date().toISOString();
        const record={
          room_id:room.id,room_code:room.room_code,reference_code:"T22-"+room.room_code+"-"+completedAt.slice(0,10).replace(/-/g,"")+"-"+room.id.slice(-6).toUpperCase(),mother_id:room.mother_id,
          mother_name:motherProfile?.display_name||null,mother_phone_e164:motherProfile?.phone_e164||null,
          customer_name:customer?.display_name||null,customer_phone_e164:customer?.phone_e164||null,
          main_cards:state.main_cards,reserve_cards_remaining:state.reserve_cards,
          revealed_cards:state.revealed_cards||[],reading_snapshot:state,
          completed_at:completedAt,status:"completed"
        };
        await sb(c.url,c.service,"/rest/v1/tarot_readings?on_conflict=room_id",{method:"POST",bearer:c.serviceJwt,headers:{Prefer:"resolution=merge-duplicates,return=minimal"},body:JSON.stringify(record)});
        await sb(c.url,c.service,"/rest/v1/rooms?id=eq."+encodeURIComponent(room.id),{method:"PATCH",bearer:c.serviceJwt,headers:{Prefer:"return=minimal"},body:JSON.stringify({status:"completed",completed_at:completedAt,purge_after:new Date(Date.parse(completedAt)+24*60*60*1000).toISOString()})});
        state.phase="completed";state.target_position=null;state.explain_position=null;state.completed_at=completedAt;state.reference_code=record.reference_code;
      }else if(body.action==="reveal"){
        if(state.phase==="placing" && state.reserve_cards.length)throw Error("กรุณาวางไพ่เสริมให้ครบก่อนเริ่มเปิดไพ่");
        const type=body.card_type==="extra"?"extra":"main",pos=Number(body.position),index=type==="extra"?Number(body.extra_index):-1;
        if(!Number.isInteger(pos)||pos<1||pos>10)throw Error("ตำแหน่งไพ่ไม่ถูกต้อง");
        const card=state.main_cards.find(x=>Number(x.position)===pos);if(!card)throw Error("ไม่พบไพ่ตำแหน่งนี้");
        const target=type==="main"?card:card.extras?.[index];
        if(!target)throw Error("ไม่พบไพ่เสริมใบนี้");
        const key=type+":"+pos+":"+index;
        const opened=Array.isArray(state.revealed_cards)?state.revealed_cards:[];
        if(type==="main"){let next=1;while(next<=10&&opened.includes("main:"+next+":-1"))next++;if(pos!==next)throw Error("กรุณาเปิดไพ่ตามลำดับ ตำแหน่งถัดไปคือ "+next);}else throw Error("ตอนนี้เปิดไพ่หลักตามลำดับให้ครบ 10 ใบก่อน");
        if(opened.includes(key))throw Error("ไพ่ใบนี้เปิดไปแล้ว");
        state.revealed_cards=[...opened,key];state.phase="reading";state.target_position=null;state.explain_position=null;
      }else throw Error("คำสั่งแม่หมอไม่ถูกต้อง");
    }else{
      if(body.action!=="pick")throw Error("ลูกค้าสามารถเลือกไพ่สำรองได้เท่านั้น");
      if(state.phase!=="placing")throw Error("หมดช่วงเลือกไพ่แล้ว");
      if(state.reserve_cards.length<=2)throw Error("เหลือไพ่สำรอง 2 ใบสุดท้าย สงวนไว้และไม่สามารถเลือกได้");
      if(!state.target_position)throw Error("รอแม่หมอเลือกตำแหน่งก่อน");
      const index=Number(body.card_index);
      if(!Number.isInteger(index)||index<0||index>=state.reserve_cards.length)throw Error("ไพ่ใบนี้ไม่อยู่ในแถวไพ่สำรองแล้ว");
      const id=state.reserve_cards[index];
      const target=state.main_cards.find(x=>Number(x.position)===Number(state.target_position));
      if(!target)throw Error("ไม่พบตำแหน่งที่แม่หมอเลือก");
      const extraIndex=(target.extras||[]).length;
      target.extras=[...(target.extras||[]),{card_id:id}];
      // During a follow-up draw in the reading phase, the new card is revealed to both people immediately.
      // The selected reserve card is now face-up for both participants.
      const opened=Array.isArray(state.revealed_cards)?state.revealed_cards:[];
      const extraKey="extra:"+target.position+":"+extraIndex;
      if(!opened.includes(extraKey))state.revealed_cards=[...opened,extraKey];
      state.reserve_cards=state.reserve_cards.filter(x=>x!==id);
      state.target_position=null;
      if(state.return_to_reading){state.phase="reading";state.return_to_reading=false;}else if(state.reserve_cards.length===0)state.phase="reading";
    }
    state.updated_at=new Date().toISOString();
    await sb(c.url,c.service,"/rest/v1/room_spreads?room_id=eq."+encodeURIComponent(room.id),{method:"PATCH",bearer:c.serviceJwt,headers:{Prefer:"return=minimal"},body:JSON.stringify({main_cards:state.main_cards,reserve_cards:state.reserve_cards,target_position:state.target_position,phase:state.phase,revealed_cards:state.revealed_cards,explain_position:state.explain_position,return_to_reading:state.return_to_reading,completed_at:state.completed_at||null,reference_code:state.reference_code||null,updated_at:state.updated_at})});
    await broadcast(c,room.id,"spread:update",{updated_at:state.updated_at,actor:auth.role});
    if(auth.role==="mother"&&body.action==="close-explain")await broadcast(c,room.id,"explain:close",{at:state.updated_at});
    return json({ok:true,state:publicState(state,auth.role)},200,auth.headers||{});
  }catch(e){return json({error:e.message||"อัปเดตหน้าไพ่ไม่สำเร็จ"},400)}
}
