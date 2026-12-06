# QNexusAi pre-connection readiness checklist

This checklist prepares the single small operator for a later model connection. It does not install, download, select or configure a model and does not deploy anything.

## Code and contract

- [x] One shared planner service for native QNexusAi and external MCP tasks.
- [x] Versioned request/plan contract with caller identity, request IDs, bounded context, tool allowlist and step IDs.
- [x] Gateway-side schema validation, per-step permission recheck, idempotency and result evidence.
- [x] External MCP facade with capability discovery, submit/status/message/follow-up/cancel.
- [x] External callers cannot send internal tool names, schemas, tool lists, user IDs or caller type.
- [x] Free-text credential redaction, argument secret scanning and pseudonymous participant provenance.
- [x] Task and event storage migration is branch-only; private tables use RLS and service-role-only RPCs.
- [x] Deno CI type-checks the operator service and MCP gateway and passes contract/security tests (run 111).\n- [x] The SQL migration is applied and exercised against an ephemeral PostgreSQL 16 instance, including queue lifecycle, step evidence, task events, client isolation and cancellation (run 111).

## Deployment configuration required later

Operator host secrets (set only in the operator host's secret manager):

- `OPERATOR_SERVICE_API_KEY`: random secret with at least 32 characters.
- `OPERATOR_MODEL_BASE_URL`: HTTPS OpenAI-compatible API base URL.
- `OPERATOR_MODEL_API_KEY`: provider credential.
- `OPERATOR_MODEL`: exact model identifier.
- `PORT`: optional, defaults to 8080.

Supabase Edge Function secrets (set only after operator host is ready):

- `QUOLAB_OPERATOR_URL`: HTTPS base URL of the operator host, without `/v1/operate`.
- `QUOLAB_OPERATOR_API_KEY`: same service-to-service key as `OPERATOR_SERVICE_API_KEY`.

Never put these values in Git, frontend JavaScript, MCP tool arguments, logs or model context. The example file contains placeholders only.

## Checks still required before connecting a model

- [ ] Review and apply the migration only on a non-production Supabase branch/project; run security/performance advisors.
- [ ] Run the MCP OAuth flow with at least two independent MCP clients and verify that each receives only its granted capabilities.
- [ ] Run a full collaborative round trip: external submit → operator plan → gateway execution → evidence → external review/correction → follow-up execution.
- [ ] Verify cancellation and lease expiry under concurrent requests.
- [ ] Decide whether a separately hosted background worker is required. The current queue is durable and lease-managed, but processing is synchronous in the gateway request; it is not a background worker service.
- [ ] Confirm the operator health endpoint reports `ready` after secrets and provider settings are installed.
- [ ] Only after all checks pass, connect the small model as the final activation step.

## Explicitly not done

- No operator model selected or installed.
- No operator host deployed.
- No Supabase Edge Function deployed.
- No production migration applied.
- No production version or GitHub Pages deployment changed.
