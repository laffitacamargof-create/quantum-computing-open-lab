const assert = require("node:assert/strict");

const base = (process.env.QUOLAB_MCP_URL || "https://rtkcfbnoqbivylejhspv.supabase.co/functions/v1/quolab-nexus-mcp").replace(/\/$/, "");
const token = process.env.QUOLAB_MCP_TEST_ACCESS_TOKEN || "";

async function main() {
  const origin = "https://laffitacamargof-create.github.io";
  const metadata = await fetch(base + "/.well-known/oauth-protected-resource", { headers: { Origin: origin } });
  assert.equal(metadata.status, 200, "MCP protected-resource metadata must be publicly discoverable");
  const metadataBody = await metadata.json();
  assert.equal(metadataBody.resource, base);
  assert.ok(Array.isArray(metadataBody.authorization_servers) && metadataBody.authorization_servers.length === 1);
  const unauthRest = await fetch(base + "/api/v1/ecosystem", { headers: { Origin: origin } });
  assert.equal(unauthRest.status, 401, "REST facade must reject unauthenticated requests");
  assert.match(unauthRest.headers.get("www-authenticate") || "", /resource_metadata=/, "REST auth challenge must advertise OAuth discovery");

  const unauthMcp = await fetch(base, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} })
  });
  assert.equal(unauthMcp.status, 401, "MCP endpoint must reject unauthenticated requests");
  assert.match(unauthMcp.headers.get("www-authenticate") || "", /resource_metadata=/, "MCP auth challenge must advertise OAuth discovery");

  const preflight = await fetch(base + "/api/v1/ecosystem", {
    method: "OPTIONS",
    headers: { Origin: origin, "Access-Control-Request-Method": "GET" }
  });
  assert.equal(preflight.status, 204, "approved browser origin must pass CORS preflight");

  if (token) {
    const headers = { Authorization: "Bearer " + token, "Content-Type": "application/json", Origin: origin };
    const tools = await fetch(base, {
      method: "POST",
      headers,
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} })
    });
    assert.equal(tools.status, 200, "valid user JWT must reach MCP tools/list");
    const payload = await tools.json();
    assert.equal(payload.id, 2);
    assert.ok(Array.isArray(payload.result?.tools), "MCP tools/list must return a tools array");
    for (const required of ["quolab.workspace.create", "quolab.app.create_draft", "quolab.connectors.list", "quolab.agent.activity.list"]) {
      assert.ok(payload.result.tools.some(tool => tool.name === required), "missing tool: " + required);
    }

    const resources = await fetch(base + "/api/v1/resources/status", { headers });
    assert.equal(resources.status, 200, "authenticated REST resource status must work");
    const status = await resources.json();
    assert.ok(status && typeof status === "object");
  } else {
    console.log("No QUOLAB_MCP_TEST_ACCESS_TOKEN supplied; authenticated MCP calls skipped.");
  }
  console.log("QuOLab live MCP smoke checks passed.");
}

main().catch(error => { console.error(error); process.exitCode = 1; });
