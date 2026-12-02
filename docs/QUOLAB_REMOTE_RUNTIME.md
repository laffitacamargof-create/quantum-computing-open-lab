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

## Small-model boundary
No small model is deployed or connected by this runtime. The runtime executes validated code submitted by the authenticated caller; it does not plan tasks or choose model providers.


## OCI Always Free deployment package

A repeatable Oracle Linux 9 / Podman / Caddy deployment is provided in [deploy/oci/README.md](../deploy/oci/README.md). It creates a free-tier ARM VM, builds the isolated runtime image, serves HTTPS through Caddy and outputs the runtime URL. The VM has not yet been provisioned; after provisioning, set the resulting URL as the Supabase Edge Function secret `QUOLAB_RUNTIME_URL` and run the authenticated runtime smoke tests.
