# QuOLab Nexus Universal Quantum API

Base URL: the deployed QuOLab Nexus quantum motor host.

## Authentication

Configure `QUOLAB_API_KEYS` on the server as a comma-separated list of high-entropy tokens. Never put tokens in Git, browser JavaScript, URLs, or public documentation. Mutating/execution endpoints fail closed with HTTP 503 when no token is configured and HTTP 401 for missing or invalid Bearer credentials.

Send credentials as:

```http
Authorization: Bearer YOUR_SERVER_SIDE_TOKEN
```

## REST v1

- `GET /v1` — service identity and capabilities.
- `GET /v1/capabilities` — protocol, runtime and execution limits.
- `GET /v1/providers` — declared framework adapters and runtime status.
- `POST /v1/execute` — execute Python through the existing Bubblewrap sandbox.

Example:

```http
POST /v1/execute
Content-Type: application/json
Authorization: Bearer YOUR_SERVER_SIDE_TOKEN

{"code":"from qiskit import QuantumCircuit\nqc = QuantumCircuit(1)\nqc.h(0)\nprint(qc)"}
```

The response contains `request_id`, `provider`, and the sandbox result. A successful HTTP response does not guarantee that the quantum runtime is available; inspect `result.success` and `GET /health`.

## MCP JSON-RPC subset

`POST /mcp` supports `tools/list` and `tools/call` with the JSON-RPC 2.0 envelope. Tools:

- `quantum.capabilities`
- `quantum.execute` (requires `arguments.code`)

This initial endpoint is a stateless JSON-RPC subset. It does **not** claim full MCP Streamable HTTP support (session management, SSE, resumability, or notifications). Use a compatible client adapter or the REST API until that transport is implemented.

## OpenAPI

FastAPI publishes the generated OpenAPI document at `/openapi.json` and interactive documentation at `/docs`.

## Current limitations

This release provides a versioned API surface, provider metadata, token authentication, REST execution, and an MCP tools bridge. It does not yet provide durable job queues, user-issued API keys, per-user quotas, provider-specific cloud QPU credentials/adapters, distributed scheduling, billing, or persistent execution history. The provider list describes supported frameworks in the sandbox; it is not a claim that remote QPU hardware is connected.

Execution remains fail-closed: if Bubblewrap or required namespaces are unavailable, code is not executed. Do not disable sandbox checks to make a deployment appear healthy.
