import { createClient } from "npm:@supabase/supabase-js@2";
const allowed=(o:string)=>o==="https://laffitacamargof-create.github.io"||/^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(o);
const cors=(o:string)=>({"Access-Control-Allow-Origin":o,"Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"});
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("origin")||"";
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{...cors(origin),"Content-Type":"application/json","Cache-Control":"no-store"}});
 if(req.method==="OPTIONS"){if(!allowed(origin))return new Response(null,{status:403});return new Response("ok",{headers:cors(origin)});}
 if(req.method!=="POST")return reply(405,{error:"method_not_allowed"});
 if(!allowed(origin))return reply(403,{error:"origin_not_allowed"});
 const token=(req.headers.get("authorization")||"").match(/^Bearer\s+(.+)$/i)?.[1]||"";
 const publicKey=req.headers.get("apikey")||"";
 if(!token||!publicKey)return reply(401,{error:"user_session_required"});
 const url=(Deno.env.get("SUPABASE_URL")||"").replace(/\/$/,"");
 const anon=Deno.env.get("SUPABASE_PUBLISHABLE_KEY")||Deno.env.get("SUPABASE_ANON_KEY")||"";
 const service=Deno.env.get("QUOLAB_NEXUS_SECRET_KEY")||Deno.env.get("QUOLAB_SERVICE_ROLE_KEY")||"";
 if(!url||!anon||!service)return reply(503,{error:"founder_routes_backend_not_configured"});
 let body:Record<string,unknown>;
 try{const raw=await req.text();if(raw.length>8192)return reply(413,{error:"payload_too_large"});body=JSON.parse(raw);}catch(_){return reply(400,{error:"invalid_json"});}
 const userResponse=await fetch(url+"/auth/v1/user",{headers:{apikey:anon,Authorization:"Bearer "+token}});
 if(!userResponse.ok)return reply(401,{error:"invalid_user_session"});
 const user=await userResponse.json();
 if(!user?.id)return reply(403,{error:"guest_session_required"});
 const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const action=String(body.action||"list");
 if(action==="list"){
  const {data,error}=await db.from("nexus_founder_connector_routes")
   .select("resource_kind,connector_id,revision,updated_at,endpoint_url,auth_type,display_name,config")
   .order("resource_kind");
  if(error)return reply(503,{error:"founder_routes_read_failed"});
  const routes=(data||[]).map((route:any)=>({...route,system_default:!route.connector_id&&!!route.endpoint_url}));
  return reply(200,{routes});
 }
 if(action==="resolve"){
  const slot=String(body.resource_kind||"");
  if(!["cpu","qpu","storage"].includes(slot))return reply(400,{error:"invalid_founder_slot"});
  const {data:route,error:routeError}=await db.from("nexus_founder_connector_routes")
   .select("resource_kind,connector_id,revision,endpoint_url,auth_type,display_name,config")
   .eq("resource_kind",slot).maybeSingle();
  if(routeError)return reply(503,{error:"founder_route_read_failed"});
  if(!route)return reply(404,{error:"founder_route_not_configured"});
  if(route.connector_id){
   const {data:connector,error:connectorError}=await db.from("nexus_user_api_connections")
    .select("id,user_id,service_kind,provider,endpoint_url,model,auth_type,display_name,enabled,config")
    .eq("id",route.connector_id).eq("service_kind",slot).maybeSingle();
   if(connectorError)return reply(503,{error:"founder_connector_read_failed"});
   if(!connector||connector.enabled!==true)return reply(404,{error:"founder_connector_missing_or_disabled"});
   return reply(200,{connector:{...connector,system_default:false,route_revision:Number(route.revision||0)},route:{...route,system_default:false}});
  }
  if(slot==="cpu"&&route.endpoint_url){
   let endpoint:URL;
   try{endpoint=new URL(route.endpoint_url);}catch(_){return reply(503,{error:"founder_default_endpoint_invalid"});}
   if(endpoint.protocol!=="https:"||endpoint.hostname.toLowerCase()!=="francilaffita1027-qcol-motor.hf.space"||route.auth_type!=="none")
    return reply(403,{error:"founder_default_endpoint_not_allowed"});
   const connector={
    id:"system-default-cpu",user_id:null,service_kind:"cpu",provider:"huggingface_space",
    endpoint_url:endpoint.href.replace(/\/$/,""),model:null,auth_type:"none",
    display_name:route.display_name||"QCOL Motor · Founder CPU",enabled:true,
    config:route.config||{},system_default:true,route_revision:Number(route.revision||0)
   };
   return reply(200,{connector,route:{...route,system_default:true}});
  }
  return reply(404,{error:"founder_route_not_configured"});
 }
 if(action!=="set")return reply(400,{error:"invalid_action"});
 const key=String(body.founder_key||"");
 const slot=String(body.resource_kind||"");
 const id=body.connector_id===null||body.connector_id===""?null:String(body.connector_id);
 const revision=Number(body.expected_revision||0);
 if(key.length<16||key.length>512||!["cpu","qpu","storage"].includes(slot)||!Number.isInteger(revision)||revision<0)return reply(400,{error:"invalid_founder_route"});
 if(id&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return reply(400,{error:"invalid_connector_id"});
 const {data:founder,error:founderError}=await db.rpc("repo_is_founder",{p_key:key});
 if(founderError||founder!==true)return reply(403,{error:"founder_authorization_required"});
 const {data,error}=await db.rpc("nexus_set_founder_connector_route",{
  p_resource_kind:slot,p_connector_id:id,p_expected_revision:revision,p_owner_id:user.id,p_founder_key:key
 });
 if(error)return reply(error.code==="40001"?409:400,{error:error.message||"founder_route_save_failed",details:error.details||null});
 return reply(200,{route:data});
});
