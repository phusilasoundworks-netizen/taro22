import {json,sessionFor,currentUser,sb,originAllowed} from "./_lib/auth.js";
const fields=["bank_name","bank_account_name","bank_account_number","promptpay_number","payment_instructions"];
function clean(v,max){const s=String(v??"").trim();return s?s.slice(0,max):null;}
export async function onRequestGet({request,env}){
 const a=await sessionFor(request,env);if(a.error)return a.error;
 try{const u=await currentUser(a.c,a.s);const rows=await sb(a.c.url,a.c.anon,"/rest/v1/mother_payment_settings?select=bank_name,bank_account_name,bank_account_number,promptpay_number,qr_image_url,payment_instructions,updated_at&mother_id=eq."+encodeURIComponent(u.id),{method:"GET",bearer:a.s.access_token});return json({payment:rows?.[0]||null},200,a.set?{"Set-Cookie":a.set}:{})}catch{return json({error:"ไม่สามารถโหลดบัญชีรับเงินได้"},400)}
}
export async function onRequestPut({request,env}){
 if(!originAllowed(request))return json({error:"คำขอไม่ถูกต้อง"},403);const a=await sessionFor(request,env);if(a.error)return a.error;
 try{const u=await currentUser(a.c,a.s),b=await request.json(),d={mother_id:u.id};for(const k of fields)if(Object.hasOwn(b,k))d[k]=clean(b[k],k==="payment_instructions"?500:k==="bank_account_number"?40:k==="promptpay_number"?30:k==="bank_name"?80:120);if(!Object.keys(d).some(k=>fields.includes(k)))return json({error:"ไม่มีข้อมูลที่บันทึก"},400);if(d.promptpay_number&&!/^[0-9-]{10,20}$/.test(d.promptpay_number))return json({error:"กรุณาตรวจสอบหมายเลขพร้อมเพย์"},400);if(d.bank_account_number&&!/^[0-9-]{6,40}$/.test(d.bank_account_number))return json({error:"กรุณาตรวจสอบเลขบัญชีธนาคาร"},400);const rows=await sb(a.c.url,a.c.service,"/rest/v1/mother_payment_settings?on_conflict=mother_id",{method:"POST",bearer:a.c.serviceJwt,headers:{Prefer:"resolution=merge-duplicates,return=representation"},body:JSON.stringify(d)});return json({payment:rows?.[0]||null},200,a.set?{"Set-Cookie":a.set}:{})}catch(e){return json({error:e.message||"บันทึกบัญชีรับเงินไม่สำเร็จ"},400)}
}
