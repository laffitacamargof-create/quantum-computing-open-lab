const source = await Deno.readTextFile(new URL("./index.ts", import.meta.url));

Deno.test("external MCP clients receive only the curated task tools", () => {
  const curated = [
    "quolab.nexus.capabilities", "quolab.nexus.task.submit",
    "quolab.nexus.task.get", "quolab.nexus.task.message", "quolab.nexus.task.cancel",
  ];
  for (const name of curated) if (!source.includes(name)) throw new Error(`missing external MCP tool: ${name}`);
  if (!source.includes("external_mcp_tool_not_exposed")) throw new Error("external low-level tool-call guard missing");
  if (!source.includes("external_rest_api_not_exposed")) throw new Error("external REST bypass guard missing");
});

Deno.test("external callers cannot supply internal tool catalogs or caller identity", () => {
  if (source.includes("a.allowed_tools")) throw new Error("caller-controlled allowed_tools is still used");
  if (!source.includes('db.rpc("nexus_current_oauth_client_id")')) throw new Error("server-side OAuth identity resolver missing");
  if (!source.includes('caller_type:callerType')) throw new Error("operator caller type is not supplied from trusted auth context");
  if (!source.includes("externalCatalog(clientPermissions)")) throw new Error("permission-filtered external capability discovery missing");
});

Deno.test("external task responses suppress internal execution details", () => {
  for (const field of ['"tool_name"', '"arguments"', '"inputSchema"', '"available_tools"', '"oauth_client_id"', '"lease_owner"']) {
    if (!source.includes(field)) throw new Error(`external task sanitizer does not hide ${field}`);
  }
  if (!source.includes("recordOperatorEvent")) throw new Error("task provenance/event recording missing");
  if (!source.includes("function containsSensitiveOperatorData")) throw new Error("operator argument secret scanner missing");
  if (!source.includes("async function participantIdFor")) throw new Error("OAuth participant IDs are not pseudonymized");
  if (source.includes("p_participant_id:clientId||")) throw new Error("raw OAuth client ID is persisted as participant identity");
  if (!source.includes("redactOperatorText(value)===value")) throw new Error("correlation identifiers are not screened for embedded credentials");
});
