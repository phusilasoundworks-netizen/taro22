const COOKIE = "taro22_session";
const enc = new TextEncoder();
export function json(data,status=200,headers={}){return new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store",...headers}})}
export function cookie(v,max=2592000){return COOKIE+"="+v+"; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age="+max}
export function clearCookie(){return cookie("",0)}
export function readCookie(req){const x=(req.headers.get("Cookie")||"").split(";").map(v=>v.trim()).find(v=>v.startsWith(COOKIE+"="));if(!x)return null;try{return JSON.parse(atob(x.slice(COOKIE.length+1).replace(/-/g,"+").replace(/_/g,"/")))}catch{return null}}
export function encodeSession(s){const b=enc.encode(JSON.stringify({access_token:s.access_token,refresh_token:s.refresh_token,expires_at:Math.floor(Date.now()/1000)+(s.expires_in||3600)}));let x="";b.forEach(v=>x+=String.fromCharCode(v));return btoa(x).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"")}
export function normalizePhone(v){const d=String(v||"").replace(/\D/g,"");if(d.length===10&&d[0]==="0")return "+66"+d.slice(1);if(d.length===11&&d.startsWith("66"))return "+"+d;throw Error("กรุณากรอกเบอร์มือถือไทย 10 หลักให้ถูกต้อง")}
export async function internalEmail(phone,secret){const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);const sig=new Uint8Array(await crypto.subtle.sign("HMAC",key,enc.encode(phone)));return "p-"+[...sig].map(b=>b.toString(16).padStart(2,"0")).join("")+"@phone.taro22.invalid"}
export function config(e){for(const k of ["SUPABASE_URL","SUPABASE_ANON_KEY","SUPABASE_SERVICE_ROLE_KEY","SUPABASE_SERVICE_ROLE_JWT","TARO22_PHONE_HMAC_SECRET"])if(!e[k])throw Error("Missing server configuration");return{url:e.SUPABASE_URL.replace(/\/$/,""),anon:e.SUPABASE_ANON_KEY,service:e.SUPABASE_SERVICE_ROLE_KEY,serviceJwt:e.SUPABASE_SERVICE_ROLE_JWT,hmac:e.TARO22_PHONE_HMAC_SECRET}}
export async function sb(url,key,path,o={}){
  const {bearer,...init}=o;
  const headers={apikey:key,"content-type":"application/json",...(init.headers||{})};
  // New sb_publishable_ / sb_secret_ keys are opaque API keys, not JWTs.
  // Send them only in apikey. Authorization is reserved for a user JWT,
  // or for a legacy anon/service_role JWT when using legacy keys.
  if(bearer)headers.Authorization="Bearer "+bearer;
  else if(!key.startsWith("sb_"))headers.Authorization="Bearer "+key;
  const r=await fetch(url+path,{...init,headers});
  const t=await r.text();
  let d;
  try{d=t?JSON.parse(t):null}catch{d=t}
  if(!r.ok)throw Error((d&&(d.msg||d.message||d.error_description||d.error))||"Supabase error");
  return d;
}
export async function sessionFor(req,env){const c=config(env);let s=readCookie(req);if(!s?.refresh_token)return{error:json({error:"กรุณาเข้าสู่ระบบอีกครั้ง"},401,{"Set-Cookie":clearCookie()})};let set=null;if(!s.access_token||s.expires_at<Math.floor(Date.now()/1000)+30){try{s=await sb(c.url,c.anon,"/auth/v1/token?grant_type=refresh_token",{method:"POST",body:JSON.stringify({refresh_token:s.refresh_token})});set=cookie(encodeSession(s))}catch{return{error:json({error:"เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่"},401,{"Set-Cookie":clearCookie()})}}}return{c,s,set}}
export async function currentUser(c,s){return sb(c.url,c.anon,"/auth/v1/user",{method:"GET",bearer:s.access_token})}
export function originAllowed(request){const origin=request.headers.get("Origin");return !!origin&&origin===new URL(request.url).origin}