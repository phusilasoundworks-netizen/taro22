import {json,cookie,normalizePhone,internalEmail,config,sb,encodeSession,originAllowed} from "./_lib/auth.js";

function logAuthFailure(stage,error){
  const detail=String(error?.message||error||"Unknown error")
    .replace(/Bearer\s+\S+/gi,"Bearer [redacted]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,"[redacted-email]")
    .replace(/\+?\d[\d\s().-]{7,}\d/g,"[redacted-number]")
    .slice(0,180);
  console.error("TARO22_AUTH_FAILURE",JSON.stringify({
    action:"login",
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
    stage="derive_identity";
    const email=await internalEmail(phone,c.hmac);
    const password=String(b.password||"");
    stage="sign_in";
    const s=await sb(c.url,c.anon,"/auth/v1/token?grant_type=password",{
      method:"POST",
      body:JSON.stringify({email,password})
    });
    return json({ok:true},200,{"Set-Cookie":cookie(encodeSession(s))});
  }catch(e){
    logAuthFailure(stage,e);
    return json({error:"เบอร์โทรศัพท์หรือรหัสผ่านไม่ถูกต้อง"},401);
  }
}
