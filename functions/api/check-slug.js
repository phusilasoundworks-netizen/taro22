import {json,config,sb} from "./_lib/auth.js";

export async function onRequestGet({request,env}){
  try{
    const url=new URL(request.url);
    const slug=String(url.searchParams.get("slug")||"").trim();
    if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)||slug.length<3||slug.length>30){
      return json({available:false,valid:false,error:"ใช้ a-z, 0-9 และขีดกลาง ความยาว 3–30 ตัว"},200);
    }
    const c=config(env);
    const rows=await sb(c.url,c.service,"/rest/v1/mother_profiles?select=slug&slug=eq."+encodeURIComponent(slug)+"&limit=1",{method:"GET",bearer:c.serviceJwt});
    return json({available:rows.length===0,valid:true});
  }catch(e){
    console.error("TARO22 check-slug failed:",e?.message||e);
    return json({available:false,valid:true,check_error:true,error:"ตรวจสอบฐานข้อมูลไม่สำเร็จ ("+String(e?.message||"server error").slice(0,140)+")"},503);
  }
}
