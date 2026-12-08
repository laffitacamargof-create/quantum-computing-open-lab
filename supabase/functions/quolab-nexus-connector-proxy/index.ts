import { createClient } from "npm:@supabase/supabase-js@2";

const allowedOrigin=(origin:string)=>origin==="https://laffitacamargof-create.github.io"||/^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin);
const cors=(origin:string)=>({"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"});
const rateBuckets=new Map<string,{startedAt:number;count:number}>();
function withinRateLimit(userId:string){
 const now=Date.now(),current=rateBuckets.get(userId);
 if(!current||now-current.startedAt>=60_000){rateBuckets.set(userId,{startedAt:now,count:1});return true;}
 if(current.count>=60)return false;
 current.count++;return true;
}
const privateHost=(host:string)=>host==="localhost"||host.endsWith(".local")||host==="metadata.google.internal"||host.startsWith("[")||host.includes(":")||/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host)||/^172\.(1[6-9]|2\d|3[01])\./.test(host)||/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host)||/^198\.(18|19)\./.test(host)||/^203\.0\.113\./.test(host);

Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("origin")||"";
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{...cors(origin),"Content-Type":"application/json","Cache-Control":"no-store"}});
 if(req.method==="OPTIONS"){if(!allowedOrigin(origin))return new Response(null,{status:403});return new Response("ok",{headers:cors(origin)});}
 if(req.method!=="POST")return reply(405,{error:"method_not_allowed"});
 if(!allowedOrigin(origin))return reply(403,{error:"origin_not_allowed"});
 const token=(req.headers.get("authorization")||"").match(/^Bearer\s+(.+)$/i)?.[1]||"";
 const publicKey=req.headers.get("apikey")||"";
 if(!token||!publicKey)return reply(401,{error:"user_session_required"});
 const url=(Deno.env.get("SUPABASE_URL")||"").replace(/\/$/,"");
 const anon=Deno.env.get("SUPABASE_PUBLISHABLE_KEY")||Deno.env.get("SUPABASE_ANON_KEY")||"";
 const service=Deno.env.get("QUOLAB_NEXUS_SECRET_KEY")||Deno.env.get("QUOLAB_SERVICE_ROLE_KEY")||"";
 if(!url||!anon||!service)return reply(503,{error:"proxy_not_configured"});
 let payload:Record<string,unknown>;
 try{const raw=await req.text();if(raw.length>600000)return reply(413,{error:"payload_too_large"});payload=JSON.parse(raw);}catch(_){return reply(400,{error:"invalid_json"});}
 const slot=String(payload.resource_kind||"");
 const moduleId=String(payload.module_id||"");
 const method=String(payload.method||"GET").toUpperCase();
 if(!["cpu","qpu","storage"].includes(slot)||!["architect","architect-pro","quantum-puzzle","quantum-app","quantum-app-studio"].includes(moduleId))return reply(400,{error:"invalid_route"});
 if(!["GET","HEAD","POST","PUT","PATCH","DELETE"].includes(method))return reply(405,{error:"method_not_allowed"});
 const userRes=await fetch(url+"/auth/v1/user",{headers:{apikey:anon,Authorization:"Bearer "+token}});
 if(!userRes.ok)return reply(401,{error:"invalid_user_session"});
 const user=await userRes.json();
 if(!user?.id)return reply(401,{error:"invalid_user_session"});
 if(!withinRateLimit(String(user.id)))return reply(429,{error:"rate_limit_exceeded",retry_after_seconds:60});

 // An explicit per-tool assignment always wins; this proxy is only for empty slots.
 const ownRouteRes=await fetch(url+"/rest/v1/nexus_connector_routes?owner_id=eq."+encodeURIComponent(user.id)+"&module_id=eq."+encodeURIComponent(moduleId)+"&resource_kind=eq."+slot+"&select=connector_ids&limit=1",{headers:{apikey:anon,Authorization:"Bearer "+token}});
 if(!ownRouteRes.ok)return reply(403,{error:"tool_route_access_denied"});
 const ownRoutes=await ownRouteRes.json();
 if(Array.isArray(ownRoutes)&&ownRoutes[0]&&Array.isArray(ownRoutes[0].connector_ids)&&ownRoutes[0].connector_ids.length>0)return reply(409,{error:"tool_connector_already_assigned"});

 // Guest JWTs cannot read the Founder table directly under RLS. Resolve it
 // inside this Edge Function with the server credential, never in the browser.
 const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:route,error:routeError}=await db.from("nexus_founder_connector_routes")
  .select("resource_kind,connector_id,revision,updated_by,endpoint_url,auth_type,display_name,config")
  .eq("resource_kind",slot).maybeSingle();
 if(routeError)return reply(503,{error:"founder_route_read_failed"});
 if(!route)return reply(404,{error:"founder_route_not_configured"});

 let connector:any=null;
 let isSystemDefault=false;
 let connectorId="";
 if(route.connector_id){
  const {data,error:connectorError}=await db.from("nexus_user_api_connections")
   .select("id,user_id,service_kind,provider,endpoint_url,auth_type,config,enabled,secret_ref")
   .eq("id",route.connector_id).maybeSingle();
  if(connectorError||!data||data.enabled!==true||data.service_kind!==slot)return reply(503,{error:"founder_connector_unavailable"});
  if(!route.updated_by||data.user_id!==route.updated_by)return reply(403,{error:"founder_connector_owner_invalid"});
  connector=data;connectorId=String(data.id);
 }else if(slot==="cpu"&&route.endpoint_url){
  let parsed:URL;
  try{parsed=new URL(route.endpoint_url);}catch(_){return reply(400,{error:"invalid_founder_endpoint"});}
  if(parsed.protocol!=="https:"||parsed.hostname.toLowerCase()!=="francilaffita1027-qcol-motor.hf.space"||(route.auth_type||"none")!=="none")
   return reply(403,{error:"founder_default_endpoint_not_allowed"});
  connector={
   id:"system-default-cpu",user_id:null,service_kind:"cpu",provider:"huggingface_space",
   endpoint_url:parsed.href.replace(/\/$/,""),auth_type:"none",config:route.config||{},
   enabled:true,secret_ref:null
  };
  connectorId="system-default-cpu";isSystemDefault=true;
 }else{
  return reply(404,{error:"founder_route_not_configured"});
 }
 if(!connector||connector.enabled!==true||connector.service_kind!==slot)return reply(503,{error:"founder_connector_unavailable"});
 const authType=String(connector.auth_type||"none");
 if(!["none","bearer","oauth","api_key","basic"].includes(authType))return reply(503,{error:"founder_auth_type_unsupported"});
 let secret="";
 if(authType!=="none"){
  if(!connector.secret_ref)return reply(503,{error:"founder_credential_unavailable"});
  const {data:secretValue,error:secretError}=await db.rpc("nexus_get_connector_secret",{p_connector_id:connector.id,p_owner_id:connector.user_id});
  if(secretError||typeof secretValue!=="string"||!secretValue.length)return reply(503,{error:"founder_credential_unavailable"});
  secret=secretValue;
 }

 let base:URL;
 try{base=new URL(connector.endpoint_url);}catch(_){return reply(400,{error:"invalid_founder_endpoint"});}
 if(base.protocol!=="https:"||privateHost(base.hostname.toLowerCase()))return reply(403,{error:"founder_endpoint_not_allowed"});
 if(isSystemDefault&&base.hostname.toLowerCase()!=="francilaffita1027-qcol-motor.hf.space")return reply(403,{error:"founder_default_endpoint_not_allowed"});
 const rawPath=String(payload.path||(slot==="cpu"?"/run":""));
 if(rawPath.length>1000||/[\r\n]/.test(rawPath)||/^([a-z]+:)?\/\//i.test(rawPath)||rawPath.split(/[?#]/)[0].split("/").includes(".."))return reply(400,{error:"invalid_path"});
 const basePath=base.pathname.replace(/\/+$/,"")||"/";
 const relativePath=rawPath.replace(/^\/+/, "");
 const target=new URL(relativePath,base.origin+basePath+(basePath.endsWith("/")?"":"/"));
 if(target.origin!==base.origin||!(target.pathname===basePath||target.pathname.startsWith(basePath.replace(/\/$/,"")+"/")))return reply(403,{error:"connector_path_scope_denied"});

 const headers:Record<string,string>={"Accept":"application/json"};
 const supplied=payload.headers&&typeof payload.headers==="object"?payload.headers as Record<string,unknown>:{};
 for(const [key,value] of Object.entries(supplied)){if(/^(accept|content-type|x-requested-with)$/i.test(key)&&typeof value==="string"&&value.length<200)headers[key]=value;}
 const config=connector.config&&typeof connector.config==="object"?connector.config as Record<string,unknown>:{};
 if(authType==="bearer"||authType==="oauth")headers.Authorization="Bearer "+secret;
 else if(authType==="api_key"){const keyHeader=String(config.headerName||"X-API-Key");if(!/^[A-Za-z0-9-]{1,64}$/.test(keyHeader))return reply(400,{error:"invalid_api_key_header"});headers[keyHeader]=secret;}
 else if(authType==="basic"){try{const pair=JSON.parse(secret);headers.Authorization="Basic "+btoa(String(pair.user||"")+":"+String(pair.pass||""));}catch(_){return reply(503,{error:"founder_basic_credential_invalid"});}}
 let body:BodyInit|undefined;
 if(!["GET","HEAD"].includes(method)&&payload.body!==undefined&&payload.body!==null){body=typeof payload.body==="string"?payload.body:JSON.stringify(payload.body);if(String(body).length>500000)return reply(413,{error:"request_body_too_large"});if(!headers["Content-Type"])headers["Content-Type"]="application/json";}
 try{
  const response=await fetch(target.href,{method,headers,body,redirect:"error",signal:AbortSignal.timeout(Math.max(1000,Math.min(Number(payload.timeout)||30000,45000)))});
  const text=await response.text();
  if(text.length>1000000)return reply(502,{error:"upstream_response_too_large"});
  return reply(200,{status:response.status,headers:Object.fromEntries(response.headers.entries()),text,source:"founder",connector:connectorId,system_default:isSystemDefault});
 }catch(error){return reply(502,{error:String(error&&error.message||error)});}
});
