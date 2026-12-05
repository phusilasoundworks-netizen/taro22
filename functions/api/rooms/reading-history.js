import {json,sessionFor,currentUser,sb,originAllowed} from "../_lib/auth.js";
export async function onRequestGet({request,env}){
  const origin=request.headers.get("Origin");
  if(origin&&origin!==new URL(request.url).origin)return json({error:"คำขอไม่ถูกต้อง"},403);
  const a=await sessionFor(request,env);if(a.error)return a.error;
  try{
    const user=await currentUser(a.c,a.s),url=new URL(request.url),requestedLimit=Number(url.searchParams.get("limit")||30),limit=Number.isFinite(requestedLimit)?Math.min(100,Math.max(1,Math.floor(requestedLimit))):30;
    const rows=await sb(a.c.url,a.c.service,"/rest/v1/tarot_readings?select=id,room_code,reference_code,mother_name,customer_name,main_cards,reserve_cards_remaining,revealed_cards,completed_at,status&mother_id=eq."+encodeURIComponent(user.id)+"&order=completed_at.desc&limit="+limit,{method:"GET",bearer:a.c.serviceJwt});
    return json({readings:rows||[]},200,a.set?{"Set-Cookie":a.set}:{});
  }catch(e){return json({error:e.message||"โหลดประวัติการทำนายไม่สำเร็จ"},400)}
}
