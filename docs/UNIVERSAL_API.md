# QuOLab Nexus Universal API — implementation map

The authoritative external integration gateway is the Supabase Edge Function `quolab-nexus-mcp` in the QCOL2 project (`rtkcfbnoqbivylejhspv`). Do not create a second MCP endpoint or bypass its user-session and OAuth-client authorization model.

## Existing interfaces

- MCP JSON-RPC endpoint: `/functions/v1/quolab-nexus-mcp`
- REST compatibility routes: `/functions/v1/quolab-nexus-mcp/api/v1/...`
- OAuth protected-resource metadata: `/.well-known/oauth-protected-resource` below the MCP function URL
- MCP tools, resources, protocol-version negotiation and OAuth client permission checks are implemented by the Edge Function.
- Runtime execution is delegated to the separate Python service through `QUOLAB_RUNTIME_URL`; the MCP function forwards the authenticated user access token to that service.

## Existing capability areas

The deployed function currently declares 50 tools covering ecosystem discovery, runtime, circuit research, operator, saved circuits and notebooks, connectors, Puzzle apps, projects, activity, workspaces, sharing, App Studio drafts, OAuth client permissions, and guarded browser operations.

## Deployment topology

1. Static browser client: GitHub Pages.
2. Identity, OAuth authorization and data: Supabase Auth + Postgres/RLS.
3. External integration gateway: `quolab-nexus-mcp` Edge Function.
4. AI model gateway: `quolab-nexus-ai` Edge Function.
5. Isolated scientific execution: Docker/FastAPI service (`app.py`, `quolab_execution_sandbox.py`) deployed separately.

## Known verification gap

The Edge Function's runtime tools require `QUOLAB_RUNTIME_URL` to point to a deployed host with working Bubblewrap namespaces. The function source explicitly returns `runtime_not_configured` when that setting is absent. A source-level declaration is not evidence of a healthy remote runtime. Verify the runtime endpoint with an authenticated user session before claiming end-to-end quantum execution.

## Security model

External MCP clients must authenticate with a signed-in QuOLab user session and receive explicit per-client grants. Permissions are separated into read, write, execute, connectors, share and operator. OAuth client administration is first-party-only. Keep service-role and runtime secrets server-side; do not replace this model with a shared public API token.
