import {json,cookie,normalizePhone,internalEmail,config,sb,encodeSession,originAllowed} from "./_lib/auth.js";

function logAuthFailure(stage,error){
  const detail=String(error?.message||error||"Unknown error")
    .replace(/Bearer\s+\S+/gi,"Bearer [redacted]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,"[redacted-email]")
    .replace(/\+?\d[\d\s().-]{7,}\d/g,"[redacted-number]")
    .slice(0,180);
  console.error("TARO22_AUTH_FAILURE",JSON.stringify({
    action:"signup",
    stage,
    error_name:String(error?.name||"Error").slice(0,40),
    error_detail:detail
  }));
}

export async function onRequestPost({request,env}){
  if(!originAllowed(request))return json({error:"คำขอไม่ถูกต้อง"},403);
  let stage="configuration";
  try{
    const c=config(env);
    stage="request";
    const b=await request.json();
    const phone=normalizePhone(b.phone);
    const password=String(b.password||"");
    if(password.length<8||password.length>72)return json({error:"รหัสผ่านต้องมี 8–72 ตัวอักษร"},400);
    stage="derive_identity";
    const email=await internalEmail(phone,c.hmac);
    stage="create_auth_user";
    const user=await sb(c.url,c.service,"/auth/v1/admin/users",{
      method:"POST",
      bearer:c.serviceJwt,
      body:JSON.stringify({email,password,email_confirm:true,app_metadata:{account_type:"mother",phone_e164:phone}})
    });
    stage="create_session";
    const s=await sb(c.url,c.anon,"/auth/v1/token?grant_type=password",{
      method:"POST",
      body:JSON.stringify({email,password})
    });
    return json({ok:true,user_id:user.id},200,{"Set-Cookie":cookie(encodeSession(s))});
  }catch(e){
    logAuthFailure(stage,e);
    const m=String(e?.message||"");
    if(/already been registered|already exists|duplicate/i.test(m))return json({error:"เบอร์โทรศัพท์นี้มีบัญชีแล้ว กรุณาเข้าสู่ระบบ"},409);
    if(m.includes("กรุณากรอกเบอร์"))return json({error:m},400);
    return json({error:"สมัครบัญชีไม่สำเร็จ กรุณาตรวจสอบข้อมูลแล้วลองใหม่"},400);
  }
}
