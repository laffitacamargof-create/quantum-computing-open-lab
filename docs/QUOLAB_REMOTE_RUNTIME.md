# QuOLab Nexus — Remote quantum runtime contract

## Purpose
This service is the remote execution boundary for Python/Qiskit and the supported scientific stack. It is independent of the browser UI and of the optional small operational model.

## Current implementation
- FastAPI service in `app.py`, containerized by the repository Dockerfile.
- OS isolation is mandatory. The worker uses bubblewrap and fails closed when isolation is unavailable.
- Execution endpoints: `POST /run` and compatibility endpoint `POST /run/predict`.
- Health endpoints are public and report sandbox readiness.
- Execution requires a Supabase access token. The service validates it server-side through Supabase Auth `/auth/v1/user`; it rejects anonymous sessions and never trusts a client-supplied user ID.
- Per-user in-process rate limit: 30 execution requests per 60-second window; global concurrent execution limit: 2.
- Request and code size limits are enforced before execution.
- The runtime does not receive or expose Supabase service-role credentials.

## Required deployment configuration
Set these environment variables in the runtime host's secret manager:
- `SUPABASE_URL`: HTTPS URL of the active QuOLab Supabase project.
- `SUPABASE_PUBLISHABLE_KEY` or legacy `SUPABASE_ANON_KEY`: publishable key used only to call Supabase Auth.
- `QUOLAB_ALLOWED_ORIGINS`: comma-separated exact browser origins.

Never place access tokens, publishable keys, or server secrets in source control. Do not enable anonymous execution as a deployment workaround.

## API contract
`POST /run`:
```http
Authorization: Bearer <Supabase user access token>
Content-Type: application/json
X-QuOLab-Request-Id: <caller-generated correlation ID>
```
```json
{"code":"from qiskit import QuantumCircuit\nqc = QuantumCircuit(1)\nprint(qc)"}
```
A successful result is the sandbox execution result, with the request correlation ID attached. Errors use HTTP status codes: 400 invalid/unsafe code, 401 missing/invalid/anonymous identity, 413 oversized request, 429 rate or concurrency limit, and 503 unavailable identity configuration/provider.

## MCP and REST integration
The hosted MCP function exposes `quolab.runtime.status` and `quolab.runtime.execute_python`. The REST facade exposes `GET /api/v1/runtime/status` and `POST /api/v1/runtime/execute`; the JavaScript client SDK includes `runtimeStatus()` and `executePython(code, requestId)`. The MCP/REST layer forwards the authenticated user's Supabase access token to the runtime over HTTPS. The runtime independently validates that token with Supabase Auth and enforces its own rate limit and sandbox policy. No service-role key is forwarded to the runtime or to the client.

## Operational limitations before production
The current rate limiter and concurrency semaphore are process-local; they are not a distributed quota or queue. The synchronous API does not yet provide durable job records, cross-worker cancellation, idempotency persistence, or artifact storage. Those require a shared job coordinator and durable store before multi-instance production scaling. A container image passing CI is not the same as a deployed runtime. Deployment must be performed on the selected host with secrets configured, then verified using an authenticated user session and a real Qiskit job.

## Optional small-model operator

A separate FastAPI planner lives in `operator_service/app.py`. The OCI bootstrap is configured to deploy it beside the runtime at `/v1/operate`, with a dedicated service-to-service bearer key; the VM itself has not yet been provisioned. The operator is deliberately model-unconfigured by default. Its health endpoint reports `unconfigured`, and the MCP host deterministically uses direct large-model execution when the operator is absent or unavailable.

When configured, the operator calls an HTTPS OpenAI-compatible chat-completions endpoint using `QUOLAB_OPERATOR_MODEL_BASE_URL`, `QUOLAB_OPERATOR_MODEL_NAME`, and `QUOLAB_OPERATOR_MODEL_API_KEY`. The service key is `QUOLAB_OPERATOR_API_KEY`. It receives only the caller's bounded tool catalog and redacted context, validates every proposed step against the supplied JSON schemas, and returns a plan. It has no execution authority, no Supabase credentials, and no user JWT. For external MCP clients, the MCP host validates and executes the plan sequentially. For native QNexusAi, the authenticated MCP route returns a bounded browser plan and the trusted QNexusAi shell validates and executes it through the existing module adapter. Operator failure never changes the selected large-model provider.

No small model is deployed or connected. Later activation requires only setting the model endpoint, model identifier and provider credential on the OCI operator service; no code change or database migration should be required.


## OCI Always Free deployment package

A repeatable Oracle Linux 9 / Podman / Caddy deployment is provided in [deploy/oci/README.md](../deploy/oci/README.md). It creates a free-tier ARM VM, builds the isolated runtime and operator image, serves HTTPS through Caddy and outputs the runtime URL. The VM has not yet been provisioned; after provisioning, set `QUOLAB_RUNTIME_URL`, `QUOLAB_OPERATOR_URL` and `QUOLAB_OPERATOR_API_KEY` as Supabase Edge Function secrets, then run the authenticated runtime smoke tests.
