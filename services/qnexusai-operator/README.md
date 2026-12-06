# QNexusAi optional small operator

This service implements the planner-only side of the two-model architecture. It never executes ecosystem tools and never receives the user's Supabase access token or connector secrets. The authenticated MCP gateway is the only execution authority.

## Configuration

- `OPERATOR_SERVICE_API_KEY`: random server-to-server bearer key shared only with the MCP Edge Function secret `QUOLAB_OPERATOR_API_KEY`.
- `OPERATOR_MODEL_BASE_URL`: HTTPS OpenAI-compatible API base URL (for example a provider's `/v1` endpoint).
- `OPERATOR_MODEL_API_KEY`: API key for the operator model provider.
- `OPERATOR_MODEL`: exact model identifier.
- `PORT`: optional, defaults to 8080.

The model is intentionally not bundled or downloaded. Configure it only after the gateway and service have passed tests.

## Routes

- `GET /operator-health`: reports readiness and protocol version without exposing configuration values.
- `POST /v1/operate`: requires the service bearer key; validates the v1 request; asks the configured OpenAI-compatible model for a bounded JSON plan; validates request ID, plan ID, step IDs, allowed tool names and payload limits before returning it.

## Safety

- No browser, shell, Python, arbitrary URL or direct MCP tool execution.
- The service returns plans only. MCP revalidates permissions and tool schemas before execution.
- Request context must already be redacted by the gateway. The service never receives user access tokens.
- A model/provider failure is a gateway fallback to direct large-model execution.
- The in-memory service has no durable queue. Durable job lifecycle belongs to the private Supabase queue migration and a separately deployed worker integration.

## Run

```sh
deno task check
deno task start
```

Container deployment can use the included Dockerfile. Keep all credentials in the host secret manager.

## Before connecting a model

See [QNexusAi pre-connection readiness](../../docs/QNEXUSAI_PRECONNECTION_READINESS.md) for the exact secret names, activation sequence and outstanding non-production validation. The `.env.example` file contains placeholders only.
