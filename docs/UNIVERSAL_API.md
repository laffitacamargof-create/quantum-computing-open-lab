# QuOLab Nexus Universal API

## Canonical architecture

The canonical external integration gateway is the Supabase Edge Function `quolab-nexus-mcp` in project QCOL2 (`rtkcfbnoqbivylejhspv`). Do not create a parallel MCP gateway or bypass its user-session and OAuth-client permission checks.

The system is split into independently deployed services:

1. **Client and ecosystem UI** — GitHub Pages.
2. **Identity and data plane** — Supabase Auth, Postgres, RLS, private schemas and Vault-backed connector secrets.
3. **External agent gateway** — `quolab-nexus-mcp`, MCP JSON-RPC plus REST compatibility routes.
4. **AI gateway** — `quolab-nexus-ai`, authenticated model routing and provider fallback.
5. **Scientific execution plane** — Python FastAPI service (`app.py`) and fail-closed Bubblewrap worker (`quolab_execution_sandbox.py`).

## MCP and REST entry points

Base MCP URL:

```
https://rtkcfbnoqbivylejhspv.supabase.co/functions/v1/quolab-nexus-mcp
```

- MCP JSON-RPC: POST to the base URL.
- REST compatibility: `/api/v1/...` beneath the same function URL.
- Protected-resource metadata: `/.well-known/oauth-protected-resource` beneath the base URL.
- REST methods include ecosystem discovery, runtime status and execution, resource discovery, connectors, circuit/notebook CRUD and execution, Puzzle apps, project resource search, activity, workspaces, artifacts, sharing and App Studio drafts.

The MCP gateway implements protocol negotiation, initialization, ping, tool discovery/calls, resource discovery/read, OAuth client permission filtering and REST compatibility. It currently declares 50 tools. It is a stateless HTTP JSON-RPC implementation; do not advertise session resumption, server-initiated notifications or a full SSE streaming transport unless those are separately implemented and verified.

## Authentication and authorization

- External clients authenticate through a signed-in QuOLab user session.
- The gateway rejects anonymous sessions and requires an active `nexus_user_profiles` record.
- OAuth clients receive explicit per-client grants for `read`, `write`, `execute`, `connectors`, `share` and `operator`.
- The database permission helper checks signed-in status, active account status and client-specific grants. RLS remains enabled on user data.
- Runtime execution forwards the user access token to the Python service. The runtime source now independently validates the token against Supabase Auth, checks `nexus_user_profiles.account_status = active`, and calls `nexus_oauth_client_has_permission('execute')` before accepting execution. The runtime health endpoint reports degraded readiness if identity configuration is absent.
- Configure runtime secrets server-side: `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (or `SUPABASE_ANON_KEY`). Never expose a service-role key in browser code.

## Runtime execution

The MCP runtime tools are `quolab.runtime.status` and `quolab.runtime.execute_python`. The MCP function reads `QUOLAB_RUNTIME_URL`, checks `/health`, and forwards authenticated code to `/run`. The deployed MCP gateway now refuses execution unless the runtime health payload proves Supabase identity configuration, signed-in/active-user enforcement, OAuth execute permission enforcement, and Bubblewrap sandbox readiness (`security_ready = true`).

The Python runtime:
- accepts up to 20 KB of Python source;
- limits concurrent executions to two;
- applies a 15-second worker timeout and OS resource limits;
- rejects unsafe AST constructs and unapproved imports;
- requires Bubblewrap isolation and fails closed rather than executing without a sandbox;
- applies a per-process user limit of 30 executions/minute.

The latest GitHub source adds independent Supabase token/profile validation, CORS support for the Authorization header, readiness checks for identity configuration, and unit-test coverage. These are committed source changes; they are not proof that a production runtime host has already deployed the new version.

## AI gateway

The AI gateway supports Gemini, Groq, DeepSeek, OpenRouter and up to 12 additional OpenAI-compatible providers through server-side configuration. Provider order is configurable.

The deployed AI gateway now:
- rejects anonymous sessions and requires an active user profile, consistent with the MCP gateway;
- skips providers while they are in a temporary cooldown after rate-limit, authentication or server failures;
- clears a provider cooldown after success;
- does not retry HTTP 413 across every provider, because oversized prompts are not fixed by provider rotation.

Cooldown state is in-memory per Edge Function isolate, not a durable cross-region circuit breaker. The gateway still has a per-isolate rate counter; durable per-user billing/quota accounting remains future work.

## Database and security

The QCOL2 project is active and includes migrations for user profiles, connector vault, secure identity, active-user access checks, workspaces, artifacts, sharing, connector assignments, OAuth client permissions and RLS hardening. Eight RLS linter warnings about anonymous access are produced for authenticated-role policies; the inspected policies call `nexus_oauth_client_has_permission`, which explicitly rejects anonymous JWTs and requires an active user profile. Do not weaken this helper to silence a linter warning.

## Deployment and remaining verification

The Python runtime needs a reachable Docker host with Bubblewrap namespace support and the two Supabase identity variables. The MCP gateway returns `runtime_not_configured` when `QUOLAB_RUNTIME_URL` is absent. Confirm the configured value and call `quolab.runtime.status` using an authenticated user session before claiming end-to-end execution.

No QuOLab-specific Hugging Face runtime deployment was found in the connected account. An attempt to create a dedicated Space returned HTTP 402, so no Space was created and the unrelated Control System 240 Space was left untouched.

Still outstanding for a fully production-complete platform:
- deploy the updated Python runtime to a host that supports Bubblewrap namespaces;
- configure `QUOLAB_RUNTIME_URL`, `SUPABASE_URL` and the publishable/anon key in that host's secret settings;
- execute live authenticated runtime and circuit smoke tests;
- implement durable job queue/worker processing, persistent usage accounting and cross-instance quotas;
- add automated integration tests for MCP OAuth flows and each high-impact tool;
- verify production AI provider secrets and live failover behavior.

## Deployment smoke test

After the Docker host is deployed and its Supabase environment variables are set, run the authenticated Qiskit check from a trusted local shell:

```bash
export QUOLAB_RUNTIME_URL="https://YOUR-RUNTIME-HOST"
export SUPABASE_ACCESS_TOKEN="YOUR-USER-ACCESS-TOKEN"
python scripts/smoke_test_runtime.py
```

The script checks readiness, then submits a one-qubit Hadamard circuit. It never prints the access token.

## API reference

- Generated OpenAPI document for FastAPI runtime: `/openapi.json`.
- FastAPI interactive documentation: `/docs`.
- Runtime health/readiness: `/health`.
- Runtime execution: `POST /run` (Bearer user access token required).
- Gradio-compatible execution: `POST /run/predict` (Bearer user access token required).
