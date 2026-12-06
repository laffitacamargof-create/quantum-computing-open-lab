# QNexusAi two-model operator protocol

Status: implementation contract for the independent `qnexusai-architecture-completion` branch. It does not install or enable the small model.

## Roles and trust boundary

- **Large reasoner:** selected through the existing AI connector / `quolab-nexus-ai` gateway. It performs domain reasoning, physics, mathematics, programming, planning and final correctness review.
- **Small operator:** optional pluggable service. It translates a bounded goal into a short list of tool calls. It is not the domain reasoner and has no independent credentials or execution authority.
- **MCP gateway:** the only execution authority. It authenticates the signed-in user, checks active-account status and OAuth-client permission, validates each proposed tool and arguments against the live MCP tool schema, executes sequentially, records audit data and returns results.
- **Ecosystem client:** displays results and refreshes module state. A receipt, dispatch or navigation is not proof of task completion.

## Request / plan / execution

Protocol version: `1.0.0`.

1. The gateway creates a unique `request_id`, redacts secrets from context and sends the operator only the allowlisted tool definitions and bounded context.
2. The operator returns `status: planned`, the same `request_id`, a unique `plan_id`, and 1–20 ordered steps. Each step has a unique `step_id`, a tool name, JSON-object arguments, purpose and a verification hint.
3. The gateway rejects mismatched request IDs, unknown tools, duplicate step IDs, malformed arguments, excessive payloads, and steps outside the caller's allowed tool set. It then validates each argument object against that tool's JSON schema.
4. The gateway executes one step at a time under the original authenticated user's identity. It stops at the first failure and never silently replays completed steps.
5. Results include per-step status and evidence references where available. The large reasoner receives the results, checks the original acceptance criteria and decides whether a correction is needed.
6. Only the large reasoner can declare the overall user task complete after checking fresh application state or real execution output.

## Failure and recovery

- Operator absent, unconfigured, unhealthy, timeout, invalid response or invalid plan: return `direct_large_model`; the large reasoner uses the same MCP tools directly.
- Partial execution: preserve completed-step results, stop at the first failure and continue from the first uncompleted step only after the large reasoner reviews the partial result.
- Tool execution failure: return a stable error code and sanitized detail; do not turn a failed tool result into success.
- Model provider failure: existing AI gateway provider fallback remains independent from operator availability.
- Destructive, publish, share, credential and other high-impact operations retain existing user confirmation and permission rules.

## Limits and security

- Goal: 12,000 characters; context: 24 KB; at most 64 gateway-authorized advertised tools; at most 20 steps; each arguments object: 64 KB.
- Secrets, tokens, passwords, API keys, credentials, authorization headers, cookies and sessions are redacted before context leaves the gateway.
- The operator never receives Supabase service-role keys, user access tokens or connector secrets.
- The operator's service key authenticates the gateway-to-operator service call only; it is not forwarded to tools or user-facing clients.
- All tools are reauthorized at execution time. A tool's presence in a model-generated plan is not permission.
- The operator cannot choose arbitrary URLs, arbitrary JavaScript, shell commands or tool names outside the supplied catalog.
- The operator is not a replacement for the scientific runtime sandbox. Python/Qiskit execution remains in the isolated runtime and must fail closed when sandbox readiness is false.

## Implemented source in this branch

- `supabase/functions/_shared/qnexusai-operator-contract.ts`: dependency-free v1 request/plan validation, context redaction, bounded 64-tool gateway catalog and explicit cancellation outcome.
- `services/qnexusai-operator/index.ts`: one shared model-backed planner endpoint. It has no tool execution credentials and cannot execute actions.
- `supabase/functions/quolab-nexus-mcp/index.ts`: native browser planning adapter plus curated external MCP task/collaboration adapter. External goals are mapped to the live internal catalog by the trusted gateway; external clients do not provide internal tool names or schemas.
- `supabase/migrations/20261206090000_qnexusai_durable_operator_jobs.sql`: branch-only durable job, step, usage and collaboration-event schema with ownership-scoped service-role RPCs.
- `supabase/migrations/qnexusai-durable-operator-jobs.test.ts`: static checks for SQL delimiters, RLS and RPC authorization. Deno workflow also type-checks the MCP gateway and operator service and runs contract tests.

The first-party browser path and external MCP path use the same operator service/model endpoint, while their execution adapters differ where necessary: native browser actions are applied through the authenticated browser bridge; external remote actions are executed through the authenticated MCP gateway. The operator itself never executes tools.

## Verified gaps before production activation

- The currently deployed MCP already exposes `quolab.operator.status`, `quolab.operator.plan` and `quolab.operator.execute`. Its execute path already preflights all steps and executes through the existing authenticated `callTool` path.
- The currently deployed operator protocol is legacy `catalog_version: 0.2.0`; it does not yet require the v1 protocol version, matching request ID, unique step IDs or evidence objects. Do not claim the v1 contract is active until the gateway and operator service are upgraded together.
- The deployed MCP source is available in Supabase but is not present at `supabase/functions/quolab-nexus-mcp/index.ts` in the repository branch. It must be exported into version control before safe source-level integration and deployment.
- Operator endpoint and service-key presence, health, and small-model configuration have not been confirmed. No secrets were read or displayed.
- No durable job queue, cross-instance idempotency store or persistent usage ledger has been verified. The current edge-function process executes a plan sequentially in one request. Long-running work must not be represented as durable or resumable.
- The external MCP gateway is stateless HTTP JSON-RPC plus REST compatibility. Do not claim resumable sessions or full SSE support.

## Activation sequence

1. Version-control the exact deployed MCP source and its deployment configuration.
2. Add v1 request/plan validation to the MCP gateway while retaining legacy v0.2.0 compatibility during a bounded migration window.
3. Upgrade the operator service to echo request IDs and issue stable step IDs.
4. Add durable job and idempotency storage, per-user quotas, cancellation and status polling.
5. Run schema, authorization, timeout, duplicate-request, partial-failure and end-to-end tests on a non-production Supabase branch.
6. Deploy only after the branch tests pass and an authorized production deployment is explicitly approved.
7. Install/configure the small model last; its absence must continue to produce safe direct-large-model fallback.
