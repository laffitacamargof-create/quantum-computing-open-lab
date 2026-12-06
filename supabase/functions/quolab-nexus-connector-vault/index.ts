import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = (origin: string) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});
const allowedOrigin = (origin: string) =>
  origin === "https://laffitacamargof-create.github.io" ||
  /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin);

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") || "";
  if (req.method === "OPTIONS") {
    if (!allowedOrigin(origin)) return new Response(null, { status: 403 });
    return new Response("ok", { headers: corsHeaders(origin) });
  }
  const reply = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders(origin), "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" });
  if (!allowedOrigin(origin)) return reply(403, { error: "origin_not_allowed" });

  const auth = req.headers.get("authorization") || "";
  const token = auth.match(/^Bearer\s+(.+)$/i)?.[1] || "";
  const apikey = req.headers.get("apikey") || "";
  if (!token || !apikey) return reply(401, { error: "user_session_required" });

  const url = (Deno.env.get("SUPABASE_URL") || "").replace(/\/$/, "");
  const publicKey = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || Deno.env.get("SUPABASE_ANON_KEY") || "";
  const serviceKey = Deno.env.get("QUOLAB_NEXUS_SECRET_KEY") || Deno.env.get("QUOLAB_SERVICE_ROLE_KEY") || "";
  if (!url || !publicKey || !serviceKey) return reply(503, { error: "vault_backend_not_configured" });

  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (raw.length > 4096) return reply(413, { error: "payload_too_large" });
    body = JSON.parse(raw);
  } catch (_) { return reply(400, { error: "invalid_json" }); }
  const connectorId = String(body.connector_id || "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(connectorId)) {
    return reply(400, { error: "invalid_connector_id" });
  }

  const userResponse = await fetch(url + "/auth/v1/user", {
    headers: { apikey: publicKey, Authorization: "Bearer " + token },
  });
  if (!userResponse.ok) return reply(401, { error: "invalid_user_session" });
  const user = await userResponse.json();
  if (!user?.id || user.is_anonymous === true) return reply(403, { error: "registered_user_required" });

  const ownResponse = await fetch(url + "/rest/v1/nexus_user_api_connections?id=eq." +
    encodeURIComponent(connectorId) + "&select=id,user_id,secret_ref&limit=1", {
      headers: { apikey: publicKey, Authorization: "Bearer " + token },
    });
  if (!ownResponse.ok) return reply(403, { error: "connector_access_denied" });
  const rows = await ownResponse.json();
  if (!Array.isArray(rows) || !rows[0] || rows[0].user_id !== user.id || !rows[0].secret_ref) {
    return reply(404, { error: "connector_secret_not_found" });
  }

  const db = createClient(url, serviceKey, { auth: { persistSession:false, autoRefreshToken:false } });
  const { data: secret, error } = await db.rpc("nexus_get_connector_secret", {
    p_connector_id: connectorId, p_owner_id: user.id,
  });
  if (error) return reply(503, { error: "vault_read_failed" });
  if (typeof secret !== "string" || !secret.length) return reply(404, { error: "connector_secret_empty" });
  return reply(200, { secret });
});