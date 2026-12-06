# QuOLab Nexus API for external AI systems

The canonical integration point is the existing Supabase Edge Function `quolab-nexus-mcp`. No parallel MCP gateway is introduced.

## Endpoint

`https://rtkcfbnoqbivylejhspv.supabase.co/functions/v1/quolab-nexus-mcp`

- MCP JSON-RPC: `POST /`
- REST compatibility: `/api/v1/<resource>`
- Protected-resource metadata: `/.well-known/oauth-protected-resource`

## Authentication

External AI clients act on behalf of a signed-in QuOLab user. Send that user's QuOLab access token as `Authorization: Bearer <access-token>` on every request. Anonymous sessions are rejected. The account must be active. OAuth-registered clients additionally require an explicit grant for the operation class: `read`, `write`, `execute`, `connectors`, `share` or `operator`.

Never put bearer tokens in query parameters. Never pass the QuOLab token through to an upstream provider. Upstream connector credentials are resolved server-side and remain separate from the incoming QuOLab token.

## MCP lifecycle

Use the standard MCP initialization and tool discovery sequence. The gateway exposes ecosystem tools and resources and filters tools according to the authenticated OAuth client's grants. It is stateless HTTP JSON-RPC; session resumption, server-initiated notifications and full SSE are not supported unless a future release explicitly adds them.

## Operator tools

- `quolab.operator.status`: readiness check; never returns service credentials.
- `quolab.operator.plan`: optional small-operator plan proposal.
- `quolab.operator.execute`: validates a proposed plan and invokes only tools allowed to the authenticated user. The large model must review results and verify the requested outcome.

If the operator is offline, the gateway returns direct mode and the external large model may call the same allowed ecosystem tools itself. This fallback does not change the selected large model.

## REST route families

The existing gateway exposes ecosystem discovery, runtime status/execution, resources, connectors, connector assignment proposals, circuit and notebook artifacts, Puzzle apps, App Studio drafts, project resources, activity, workspaces, artifact sharing and OAuth client management. Discover exact schemas through MCP `tools/list`; do not infer request fields from route names.

## Security and operational constraints

- Tool calls are checked against user identity, account status and OAuth-client permissions.
- User-owned records remain subject to RLS and ownership checks.
- Connector secrets are stored through the existing Vault-backed server-side path.
- Runtime execution requires a signed-in active user, execute permission and a healthy isolated sandbox.
- Runtime execution is blocked when the health response does not prove Bubblewrap sandbox readiness.
- Operator context is bounded and secret-redacted; tool schemas are revalidated by the gateway before execution.
- Rate limiting currently includes in-memory per-isolate limits; it is not a durable cross-instance quota system.
- Provider cooldowns are in-memory per AI gateway isolate; they are not a durable distributed circuit breaker.

## Compatibility and deployment status

This document describes the currently deployed gateway contract. The stricter v1 operator contract in `QNEXUSAI_OPERATOR_PROTOCOL.md` is branch source only and is not active in production. The deployed MCP function's source is not yet mirrored in this repository, so deployment must wait until source parity is established and tests pass.
